import * as THREE from 'three'
import { CHUNK_SIZE, chunkCoords, chunkId, floorDiv, isDeepSeaAt, tileOfKey, type Terrain } from '@factory/shared'
import { isSteep, STEEP_LEVEL, wallFaces, wallTopAt, withThinLips } from './dungeon-walls.ts'
import { groundChunk, ORE_REACH, SEA_SHELF_COLOR, type GroundKind } from './ground-colors.ts'
import type { TileBounds } from '../camera.ts'
import { sharpPixels } from './sharp-pixels.ts'
import { withTileLight } from './tile-light.ts'
import { makeWhitecaps, SEA, whitecapsOf } from './sea.ts'
import { landDistance } from './shoreline.ts'
import { wavesOf } from './waves.ts'
import { FOG_DEPTH_GLSL, FOG_RAMP, FOG_REACH, fogDepth, fogDepthAt, fogDepthTexture } from './fog-depth.ts'

// How far below the ground the water of the sea and the ponds lies, in tiles: the ground slopes down to it over the
// first tile of water by the land, under the painted waterline, so no step shows at the tiles' edges.
export const WATER_DEPTH = 0.14

const isWater = (tile: GroundKind): boolean => tile.kind === 'sea' || tile.kind === 'pond'

// The sea under the far islands' fog (for a player without truesight): the deep ocean's dark fading into the shelf's
// pale colour as the fog thickens, so the line between them does not show through the fog in steps, and that into a
// paler, misty blue nearer the island (SEA_MIST), so its coast does not show through either. It is done as the sea is
// drawn, from the chunk's fog depths (see fog-depth.ts), so it fades smoothly: in the ground's picture its pixels would
// show.
const SEA_MIST = 0xb4ccd9
const seaShelf = new THREE.Color(SEA_SHELF_COLOR)
const seaMist = new THREE.Color(SEA_MIST)

// What a chunk's sheet of ground is drawn with: its picture (`size` pixels a side), its pixels sharp; and over it, for
// a chunk the fog comes near (`fog`: its depths, and the chunk's top left tile), the sea under the fog.
function groundMaterial(map: THREE.Texture, size: number, fog?: { depths: THREE.Texture; left: number; top: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0 })
  material.userData.ownPicture = true
  if (fog) material.userData.fogDepths = fog.depths
  // (The same code for every chunk's material, or every one by the fog, so they share a program, each with its own
  // depths.)
  material.customProgramCacheKey = () => (fog ? 'ground by the fog' : 'ground')
  material.onBeforeCompile = (shader) => {
    let picture = sharpPixels(size, size)
    if (fog) {
      shader.uniforms.fogDepths = { value: fog.depths }
      shader.uniforms.fogCorner = { value: new THREE.Vector2(fog.left, fog.top) }
      shader.uniforms.seaShelf = { value: seaShelf }
      shader.uniforms.seaMist = { value: seaMist }
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec2 fogCorner;
          attribute float sea;
          varying vec2 vFogAt;
          varying float vSea;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFogAt = position.xz - fogCorner;
          vSea = sea;`,
        )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D fogDepths;
        uniform vec3 seaShelf;
        uniform vec3 seaMist;
        varying vec2 vFogAt;
        varying float vSea;
        ${FOG_DEPTH_GLSL}`,
      )
      picture += `
        {
          float inside = fogDepthIn(fogDepths, vFogAt);
          vec3 under = mix(seaShelf, seaMist, smoothstep(${(FOG_REACH - 6).toFixed(1)}, ${(FOG_REACH - 1).toFixed(1)}, inside));
          diffuseColor.rgb = mix(diffuseColor.rgb, under, vSea * smoothstep(-1.0, ${(FOG_RAMP - 1).toFixed(1)}, inside));
        }`
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', picture)
    // The tops of the dungeons' walls (all that is raised over the ground) have no shadow on them: they stand as high
    // as what throws them, but for where they are drawn lower than they are (see `wallTopAt`).
    shader.vertexShader = shader.vertexShader.replace(
      '#include <shadowmap_vertex>',
      `#ifdef USE_SHADOWMAP
        if (position.y > 0.5) worldPosition.y += 50.0;
      #endif
      #include <shadowmap_vertex>`,
    )
    withThinLips(shader)
    // The light of fires and torches, as every lit surface has (see tile-light.ts).
    withTileLight(shader)
  }
  return material
}

// The crests out on the open sea (see sea.ts).
const whitecapMaterial = makeWhitecaps()

// How long a frame may spend making the ground of chunks coming into view (see Ground.update), in ms.
const BUILD_BUDGET_MS = 4
// The two triangles of a tile's square, as its corners (top left, top right, bottom left, bottom right).
const QUAD = [0, 2, 1, 1, 2, 3] as const

// The ground: a mesh for each chunk in view, worked out from the world's terrain as it comes into view and let go of
// well after it leaves. Each chunk is one sheet, painted with its picture (see ground-colors.ts): the land level, and
// the sea and the ponds a little lower (WATER_DEPTH), and the tops of the dungeons' walls raised (see
// dungeon-walls.ts).
export class Ground {
  readonly view = new THREE.Group()
  private readonly chunks = new Map<number, THREE.Group>()
  private terrain: Terrain | undefined
  private fogged = false
  private ores: ReadonlySet<number> | undefined
  // The chunks to be painted afresh, the old one shown until then.
  private readonly stale = new Set<number>()

  // `fogged`: the far islands are under their fog (the player has no truesight), and painted so. `ores`: the tiles with ore
  // on them besides the camps' own (see WorldFrame.oreTiles).
  update(terrain: Terrain | undefined, bounds: TileBounds, fogged = false, ores?: ReadonlySet<number>): void {
    SEA.time.value = (performance.now() / 1000) % 100_000
    if (terrain !== this.terrain || fogged !== this.fogged) {
      this.terrain = terrain
      this.fogged = fogged
      for (const made of this.chunks.values()) this.drop(made)
      this.chunks.clear()
      this.stale.clear()
    }
    if (ores !== this.ores) {
      for (const key of ores ?? []) if (!this.ores?.has(key)) this.repaintRound(key)
      for (const key of this.ores ?? []) if (!ores?.has(key)) this.repaintRound(key)
      this.ores = ores
    }
    if (!terrain) return
    const left = floorDiv(bounds.left, CHUNK_SIZE)
    const right = floorDiv(bounds.right, CHUNK_SIZE)
    const top = floorDiv(bounds.top, CHUNK_SIZE)
    const bottom = floorDiv(bounds.bottom, CHUNK_SIZE)
    // New chunks nearest the middle first, for at most BUILD_BUDGET_MS a frame (but always one), so walking into new
    // ground never stalls a frame, however slow the computer. With nothing shown yet, all at once.
    const missing: Array<{ cx: number; cy: number }> = []
    for (let cy = top; cy <= bottom; cy++)
      for (let cx = left; cx <= right; cx++) if (!this.chunks.has(chunkId(cx, cy)) || this.stale.has(chunkId(cx, cy))) missing.push({ cx, cy })
    const midX = (left + right) / 2
    const midY = (top + bottom) / 2
    missing.sort((a, b) => Math.hypot(a.cx - midX, a.cy - midY) - Math.hypot(b.cx - midX, b.cy - midY))
    const all = this.chunks.size === 0
    const started = performance.now()
    for (const { cx, cy } of missing) {
      const id = chunkId(cx, cy)
      const made = buildChunk(terrain, cx, cy, fogged, ores)
      const old = this.chunks.get(id)
      if (old) this.drop(old)
      this.stale.delete(id)
      this.chunks.set(id, made)
      this.view.add(made)
      if (!all && performance.now() - started >= BUILD_BUDGET_MS) break
    }
    for (const [id, made] of this.chunks) {
      const { cx, cy } = chunkCoords(id)
      if (cx < left - 1 || cx > right + 1 || cy < top - 1 || cy > bottom + 1) {
        this.drop(made)
        this.chunks.delete(id)
        this.stale.delete(id)
      }
    }
  }

  // Has the chunks a tile's ore shows in painted afresh.
  private repaintRound(key: number): void {
    const { x, y } = tileOfKey(key)
    for (let cy = floorDiv(y - ORE_REACH, CHUNK_SIZE); cy <= floorDiv(y + ORE_REACH, CHUNK_SIZE); cy++) {
      for (let cx = floorDiv(x - ORE_REACH, CHUNK_SIZE); cx <= floorDiv(x + ORE_REACH, CHUNK_SIZE); cx++) {
        if (this.chunks.has(chunkId(cx, cy))) this.stale.add(chunkId(cx, cy))
      }
    }
  }

  private drop(made: THREE.Group): void {
    this.view.remove(made)
    made.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      part.geometry.dispose()
      // (Only its sheet's picture and material are its own: every chunk's walls, waves and whitecaps share theirs.)
      const material = part.material as THREE.MeshStandardMaterial
      if (!material.userData.ownPicture) return
      material.map?.dispose()
      ;(material.userData.fogDepths as THREE.Texture | undefined)?.dispose()
      material.dispose()
    })
  }
}

// How far over the water what lies on it is.
const ON_WATER = 0.01
// The squares a tile of the sheet is made of, from the north: from and to how far over it, and which of its edges (0 the
// north, 1 the south) each side of it is as high as.
const ONE_SQUARE = [[0, 1, 0, 1]] as const
const STEEP_SQUARES = [
  [0, STEEP_LEVEL, 0, 0],
  [STEEP_LEVEL, 1, 0, 1],
] as const

function buildChunk(terrain: Terrain, cx: number, cy: number, fogged: boolean, ores?: ReadonlySet<number>): THREE.Group {
  const ground = groundChunk(terrain, cx, cy, fogged, ores)
  const left = cx * CHUNK_SIZE
  const top = cy * CHUNK_SIZE
  const tileAt = ground.tileAt
  // How high the ground is at each corner of the chunk's tiles: down at the water where there is nothing but water
  // round it.
  const side = CHUNK_SIZE + 1
  const heights = new Float32Array(side * side)
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const [tx, ty] = [left + x, top + y]
      const wet = isWater(tileAt(tx, ty)) && isWater(tileAt(tx - 1, ty)) && isWater(tileAt(tx, ty - 1)) && isWater(tileAt(tx - 1, ty - 1))
      heights[y * side + x] = wet ? -WATER_DEPTH : 0
    }
  }
  const heightAt = (x: number, y: number): number => heights[(y - top) * side + (x - left)]
  const isDungeonFloor = (x: number, y: number): boolean => {
    const tile = tileAt(x, y)
    return tile.kind === 'dungeon' && tile.part === 'floor'
  }
  // A square for each tile (two for a dungeon's wall that goes up over part of it: see STEEP_LEVEL). Every normal is
  // straight up, even on the slopes by the water: the light on them is the light on the ground, so the squares do not
  // show.
  const isSteepWall = (x: number, y: number): boolean => tileAt(x, y).kind === 'dungeon' && isSteep(x, y, isDungeonFloor)
  let tiles = CHUNK_SIZE * CHUNK_SIZE
  for (let y = top; y < top + CHUNK_SIZE; y++) for (let x = left; x < left + CHUNK_SIZE; x++) if (isSteepWall(x, y)) tiles++
  const positions = new Float32Array(tiles * 4 * 3)
  const normals = new Float32Array(tiles * 4 * 3)
  const uvs = new Float32Array(tiles * 4 * 2)
  // (1 on the sea and the ponds, for what is done to the sea under the fog.)
  const sea = new Float32Array(tiles * 4)
  // (1 along the lip of a dungeon's wall a tile thick: see withThinLips.)
  const lips = new Float32Array(tiles * 4)
  const indices = new Uint16Array(tiles * 6)
  let vertex = 0
  let index = 0
  for (let y = 0; y < CHUNK_SIZE; y++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const tile = tileAt(left + x, top + y)
      const water = isWater(tile) ? 1 : 0
      const isWallTop = tile.kind === 'dungeon' && tile.part !== 'floor'
      // Its squares, from the north: how far over the tile each starts and stops, and the edges they are as high as.
      const squares = isWallTop && isSteepWall(left + x, top + y) ? STEEP_SQUARES : ONE_SQUARE
      const isThin = isWallTop && isDungeonFloor(left + x, top + y - 1) && isDungeonFloor(left + x, top + y + 1)
      for (const [from, to, high, low] of squares) {
        const a = vertex
        for (let corner = 0; corner < 4; corner++) {
          const dx = corner & 1
          const dy = corner >> 1 ? to : from
          const edge = top + y + (corner >> 1 ? low : high)
          positions[vertex * 3] = left + x + dx
          positions[vertex * 3 + 1] = isWallTop ? wallTopAt(left + x, edge, isDungeonFloor) : heightAt(left + x + dx, edge)
          positions[vertex * 3 + 2] = top + y + dy
          normals[vertex * 3 + 1] = 1
          uvs[vertex * 2] = (x + dx) / CHUNK_SIZE
          uvs[vertex * 2 + 1] = (y + dy) / CHUNK_SIZE
          sea[vertex] = water
          lips[vertex] = isThin && edge > top + y ? 1 : 0
          vertex++
        }
        for (const offset of QUAD) indices[index++] = a + offset
      }
    }
  }
  const sheet = new THREE.BufferGeometry()
  sheet.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  sheet.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  sheet.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  sheet.setAttribute('sea', new THREE.BufferAttribute(sea, 1))
  sheet.setAttribute('thinLip', new THREE.BufferAttribute(lips, 1))
  sheet.setIndex(new THREE.BufferAttribute(indices, 1))
  const texture = new THREE.DataTexture(ground.pixels, ground.size, ground.size, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  // (Its pixels are kept sharp by the material: see groundMaterial.)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.anisotropy = 4
  texture.needsUpdate = true
  const depth = fogged ? fogDepth(terrain, cx, cy) : undefined
  const material = groundMaterial(texture, ground.size, depth && { depths: fogDepthTexture(depth), left, top })
  const mesh = new THREE.Mesh(sheet, material)
  mesh.receiveShadow = true
  const made = new THREE.Group()
  made.add(mesh)
  const walls = wallFaces(
    left,
    top,
    (x, y) => {
      const tile = tileAt(x, y)
      return tile.kind === 'dungeon' && tile.part !== 'floor' ? tile.look : undefined
    },
    isDungeonFloor,
  )
  if (walls) made.add(walls)
  // (No waves run on in under a far island's fog: they would show through where its coast is.)
  const inFog = depth ? (x: number, y: number) => fogDepthAt(depth, x - left + 0.5, y - top + 0.5) > FOG_RAMP : () => false
  const distance = landDistance(terrain, left, top)
  const isSea = (x: number, y: number): boolean => tileAt(x, y).kind === 'sea'
  const byTheSea = (x: number, y: number): boolean =>
    isSea(x, y) || (tileAt(x, y).kind === 'land' && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => isSea(x + dx, y + dy))))
  const waves = distance && wavesOf(left, top, (x, y) => heightAt(x, y) + ON_WATER, distance, byTheSea, inFog)
  if (waves) made.add(waves)
  const whitecaps = whitecapsOf(left, top, ON_WATER - WATER_DEPTH, whitecapMaterial, distance, (x, y) => isDeepSeaAt(terrain, x, y) && !inFog(x, y))
  if (whitecaps) made.add(whitecaps)
  return made
}
