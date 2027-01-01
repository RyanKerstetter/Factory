import * as THREE from 'three'
import { Canvas } from './brushes.ts'
import { PIXELS_PER_TILE_3D as TILE } from './ground-textures.ts'
import { withTileLight } from './tile-light.ts'

// Things painted as the ground is: every face of them has a picture, in pixels the size of the ground's (or finer: see
// Fill's `fine`), drawn in code (see brushes.ts). Every picture is on one sheet, and everything painted has the one
// surface, so a model painted all over is one mesh and one draw call (a PaintedModel).
//
// A face shows a Painting in one of two ways: `fit` to it, the whole picture once (a chest's front); or going on over
// and over at the size its pixels are, from wherever on it is asked for (a board's grain, a wall's courses of stone by
// where the wall is in the world). Its edges can be lit and shaded a pixel wide, by which way they lie.

// ---- the sheet of pictures

export type Painting = { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Drawn = Painting & { draw: (on: Canvas) => void }

const SHEET = 1024
const paintings: Drawn[] = []
// Where the next picture goes: along a shelf as deep as its deepest.
const shelf = { x: 0, y: 0, deep: 0 }
let drawnSoFar = 0
let sheet: THREE.DataTexture | undefined

// A part of a picture, as one of its own.
export const partOf = ({ x, y }: Painting, left: number, top: number, width: number, height: number): Painting => ({ x: x + left, y: y + top, width, height })

// A picture of a size in pixels, drawn the first time anything painted is.
export function painting(width: number, height: number, draw: (on: Canvas) => void): Painting {
  if (shelf.x + width > SHEET) Object.assign(shelf, { x: 0, y: shelf.y + shelf.deep, deep: 0 })
  if (shelf.y + height > SHEET) throw new Error('no room left on the sheet of paintings')
  const made: Drawn = { x: shelf.x, y: shelf.y, width, height, draw }
  shelf.x += width
  shelf.deep = Math.max(shelf.deep, height)
  paintings.push(made)
  return made
}

// A picture drawn for a model as it is made (see rounds.ts): one the same as another drawn before is that one again.
const drawnBefore = new Map<string, Painting>()
export function drawnOnce(width: number, height: number, draw: (on: Canvas) => void): Painting {
  const own = new Canvas(width, height)
  draw(own)
  let [a, b] = [2166136261, 5381]
  for (const color of own.pixels) {
    a = Math.imul(a ^ color, 16777619)
    b = (Math.imul(b, 33) + color) | 0
  }
  const key = `${width}|${height}|${a}|${b}`
  let made = drawnBefore.get(key)
  if (!made) drawnBefore.set(key, (made = painting(width, height, (on) => on.pixels.set(own.pixels))))
  return made
}

// (Handed to the renderer when it first draws anything painted; from then on, kept up with what is painted: see
// `geometry`.)
function sheetOfPaintings(): THREE.DataTexture {
  if (!sheet) {
    sheet = new THREE.DataTexture(new Uint8Array(SHEET * SHEET * 4), SHEET, SHEET, THREE.RGBAFormat)
    sheet.colorSpace = THREE.SRGBColorSpace
  }
  if (drawnSoFar === paintings.length) return sheet
  const pixels = new Uint32Array((sheet.image.data as Uint8Array).buffer)
  for (; drawnSoFar < paintings.length; drawnSoFar++) {
    const { x, y, width, height, draw } = paintings[drawnSoFar]
    const on = new Canvas(width, height)
    draw(on)
    for (let row = 0; row < height; row++) pixels.set(on.pixels.subarray(row * width, (row + 1) * width), (y + row) * SHEET + x)
  }
  sheet.needsUpdate = true
  return sheet
}

// ---- the surface

const VERTEX_DECLARE = `
attribute vec2 paintAt;
attribute vec4 paintArea;
attribute vec4 paintEdge;
varying vec2 vPaintAt;
varying vec4 vPaintArea;
varying vec4 vPaintEdge;
void main() {
  vPaintAt = paintAt;
  vPaintArea = paintArea;
  vPaintEdge = paintEdge;`
const FRAGMENT_DECLARE = `
uniform sampler2D paintSheet;
uniform vec4 paintInto;
varying vec2 vPaintAt;
varying vec4 vPaintArea;
varying vec4 vPaintEdge;
// A pixel of the picture a face shows: across and down it over and over, or (its size that way below 0) once, its last
// pixels going on.
vec4 paintPixel( vec4 area, vec2 at ) {
  vec2 size = abs( area.zw );
  return texelFetch( paintSheet, ivec2( area.xy + mix( mod( at, size ), clamp( at, vec2( 0.0 ), size - 1.0 ), step( area.zw, vec2( 0.0 ) ) ) ), 0 );
}
void main() {`
// (Pixels stay sharp, their edges smoothed over just the one pixel of the screen they cross, as the ground's are.)
const FRAGMENT_COLOR = `
{
  vec4 area = floor( vPaintArea + 0.5 );
  vec2 corner = floor( vPaintAt + 0.5 );
  vec2 past = clamp( ( vPaintAt - corner ) / max( fwidth( vPaintAt ), vec2( 0.0001 ) ) + 0.5, 0.0, 1.0 );
  vec4 paint = mix(
    mix( paintPixel( area, corner - 1.0 ), paintPixel( area, corner + vec2( 0.0, -1.0 ) ), past.x ),
    mix( paintPixel( area, corner + vec2( -1.0, 0.0 ) ), paintPixel( area, corner ), past.x ),
    past.y );
  if ( paint.a < 0.5 ) discard;
  vec4 edge = clamp( ( 1.0 - vPaintEdge ) / max( fwidth( vPaintEdge ), vec4( 0.0001 ) ) + 0.5, 0.0, 1.0 );
  vec3 color = vColor * paint.rgb / paint.a;
  color *= mix( vec3( 1.0 ), vec3( 1.42, 1.36, 1.24 ), max( edge.x, edge.y ) );
  color *= mix( vec3( 1.0 ), vec3( 0.5, 0.49, 0.56 ), max( edge.z, edge.w ) );
  diffuseColor.rgb = mix( color, paintInto.rgb, paintInto.a );
}`

// How a painted thing is drawn otherwise than plainly: its colours taken towards another (`into`, by `mix`), glowing
// a little (`emissive`), or seen through (`opacity`).
export type PaintedAs = { into?: THREE.Color; mix?: number; emissive?: number; opacity?: number }
const surfaces = new Map<string, THREE.MeshStandardMaterial>()
export function paintedSurface({ into, mix = 0, emissive = 0, opacity = 1 }: PaintedAs = {}): THREE.MeshStandardMaterial {
  const key = `${into?.getHexString() ?? ''}|${mix}|${emissive}|${opacity}`
  const kept = surfaces.get(key)
  if (kept) return kept
  const made = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    shadowSide: THREE.DoubleSide,
    emissive,
    ...(opacity < 1 && { transparent: true, opacity, depthWrite: false }),
  })
  const towards = new THREE.Vector4(into?.r ?? 0, into?.g ?? 0, into?.b ?? 0, into ? mix : 0)
  made.userData.painted = true
  made.customProgramCacheKey = () => 'painted'
  made.onBeforeCompile = (shader) => {
    shader.uniforms.paintSheet = { value: sheetOfPaintings() }
    shader.uniforms.paintInto = { value: towards }
    shader.vertexShader = shader.vertexShader.replace('void main() {', VERTEX_DECLARE)
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', FRAGMENT_DECLARE).replace('#include <color_fragment>', FRAGMENT_COLOR)
    withTileLight(shader)
  }
  surfaces.set(key, made)
  return made
}

// The shadow of what is painted with gaps in it (leaves, a row of wheat): only of the pixels that are there.
let gappyShadow: THREE.MeshDepthMaterial | undefined
function shadowWithGaps(): THREE.MeshDepthMaterial {
  if (gappyShadow) return gappyShadow
  gappyShadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  gappyShadow.customProgramCacheKey = () => 'painted shadow'
  gappyShadow.onBeforeCompile = (shader) => {
    shader.uniforms.paintSheet = { value: sheetOfPaintings() }
    shader.uniforms.paintInto = { value: new THREE.Vector4() }
    shader.vertexShader = shader.vertexShader.replace('void main() {', VERTEX_DECLARE)
    shader.fragmentShader = shader.fragmentShader.replace(
      'void main() {',
      `${FRAGMENT_DECLARE}\n  if ( paintPixel( floor( vPaintArea + 0.5 ), floor( vPaintAt ) ).a < 0.5 ) discard;`,
    )
  }
  return gappyShadow
}

// Painted flames: glowing, not lit, each a picture of `frames` side by side shown in turn, on a beat of its own.
const FLAME_BEATS = 9
const flameTime = { value: 0 }
let flames: THREE.MeshBasicMaterial | undefined
export function flicker(now: number): void {
  flameTime.value = Math.floor((now / 1000) * FLAME_BEATS) % 5040
}
export function flameMesh(at: Vector, size: readonly [number, number], show: Painting, frames: number, beat: number): THREE.Mesh {
  if (!flames) {
    flames = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    flames.userData.painted = true
    flames.customProgramCacheKey = () => 'painted flames'
    flames.onBeforeCompile = (shader) => {
      shader.uniforms.paintSheet = { value: sheetOfPaintings() }
      shader.uniforms.flameTime = flameTime
      shader.vertexShader = shader.vertexShader.replace('void main() {', VERTEX_DECLARE)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          'void main() {',
          'uniform sampler2D paintSheet;\nuniform float flameTime;\nvarying vec2 vPaintAt;\nvarying vec4 vPaintArea;\nvarying vec4 vPaintEdge;\nvoid main() {',
        )
        .replace(
          '#include <color_fragment>',
          `
          vec4 area = floor( vPaintArea + 0.5 );
          float frame = mod( flameTime + floor( vPaintEdge.y + 0.5 ), floor( vPaintEdge.x + 0.5 ) );
          vec4 paint = texelFetch( paintSheet, ivec2( area.xy + vec2( frame * area.z, 0.0 ) + clamp( floor( vPaintAt ), vec2( 0.0 ), area.zw - 1.0 ) ), 0 );
          if ( paint.a < 0.5 ) discard;
          diffuseColor.rgb = paint.rgb;`,
        )
    }
  }
  const [half, high] = [size[0] / 2, size[1]]
  // (Leaning back a little, to face the view, which looks north and down.)
  const back = -0.35 * high
  const model = new PaintedModel()
  const wide = show.width / frames
  model.quad(
    [
      [at[0] - half, at[1] + high, at[2] + back],
      [at[0] + half, at[1] + high, at[2] + back],
      [at[0] + half, at[1], at[2]],
      [at[0] - half, at[1], at[2]],
    ],
    1,
    1,
    {
      show: { ...show, width: wide },
      fit: true,
    },
  )
  const shape = model.geometry()
  const area = shape.getAttribute('paintArea')
  const edge = shape.getAttribute('paintEdge')
  for (let i = 0; i < area.count; i++) {
    area.setXYZW(i, show.x, show.y, wide, show.height)
    edge.setXYZW(i, frames, beat, 0, 0)
  }
  return new THREE.Mesh(shape, flames)
}

export const isPainted = (material: THREE.Material): boolean => material.userData.painted === true

// ---- models

// What a face shows: a painting, `fit` to it (or only `down` it, going on across it) or from the pixel `from` on; `tint`: its colours times this one (a
// board a little darker than the next; or the colour of what is painted in greys: see `greys`); `fine`: how many of its
// pixels there are to one of the ground's; `mirror`: a picture fitted to it, turned left to right; `hangs`: it runs down
// whatever it is on (fur, cloth), however that lies (see paint-over.ts).
export type Fill = {
  show: Painting
  fit?: boolean | 'down'
  from?: readonly [number, number]
  tint?: THREE.ColorRepresentation
  fine?: number
  mirror?: boolean
  hangs?: boolean
}
// Which edges of a face are lit (its left and top) or dark (its right and bottom), as it is seen: all, none, or each.
// (`fitting`: those it is big enough to have: see `box`.)
type Edges = boolean | readonly [left: boolean, top: boolean, right: boolean, bottom: boolean]
type Vector = readonly [number, number, number]
type Pixel = readonly [number, number]
export type BoxFaces = Partial<Record<'top' | 'south' | 'north' | 'east' | 'west' | 'bottom', Fill>>

// Too few pixels across for both of its edges to be lit and shaded.
const NARROW = 2.4
// How far a card leans back (radians), and how far out of its picture a dome's rim is, so its flat sides cut none off.
const LEAN = 0.6
const OUT = 1.04
// Farther than any edge is lit from.
const FAR = 1000
const NO_TURN: Vector = [0, 0, 0]

export class PaintedModel {
  // Whether its pictures have gaps in them, which its shadow has too.
  gappy = false
  private readonly positions: number[] = []
  private readonly normals: number[] = []
  private readonly colors: number[] = []
  private readonly ats: number[] = []
  private readonly areas: number[] = []
  private readonly edges: number[] = []
  private readonly color = new THREE.Color()
  private readonly place = new THREE.Matrix4()
  private readonly point = new THREE.Vector3()
  private readonly turn = new THREE.Quaternion()

  // A flat face: its corners (top left, top right, bottom right, bottom left, as its picture is seen), and how big it is
  // in the ground's pixels.
  quad(corners: readonly [Vector, Vector, Vector, Vector], across: number, down: number, fill: Fill, edges: Edges = false, along = false): void {
    const { show, fit = false, from = [0, 0], fine = 1, mirror = false } = fill
    const [wide, high] = [across * fine, down * fine]
    const lit = edges === true ? [true, true, true, true] : edges === false ? [false, false, false, false] : edges
    const [a, b, c] = corners.map((corner) => new THREE.Vector3(...corner))
    const normal = a.clone().sub(b).cross(c.clone().sub(b)).normalize()
    this.color.set(fill.tint ?? 0xffffff)
    for (const k of [0, 3, 2, 0, 2, 1]) {
      const [u, v] = [k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0]
      this.positions.push(...corners[k])
      this.normals.push(normal.x, normal.y, normal.z)
      this.colors.push(this.color.r, this.color.g, this.color.b)
      // (`along`: the picture turned, so what runs across it runs down the face.)
      const [pu, pv, pw, ph] = along ? [v, u, high, wide] : [u, v, wide, high]
      this.ats.push(fit === true ? (mirror ? 1 - pu : pu) * show.width : from[0] + pu * pw, fit ? pv * show.height : from[1] + pv * ph)
      this.areas.push(show.x, show.y, fit === true ? -show.width : show.width, fit ? -show.height : show.height)
      this.edges.push(lit[0] ? u * wide : FAR, lit[1] ? v * high : FAR, lit[2] ? (1 - u) * wide : FAR, lit[3] ? (1 - v) * high : FAR)
    }
  }

  // A box, by its middle and its size (tiles), turned about its middle: `fill` on every face but its bottom, or a fill
  // for each. `grain`: which way what is painted on it runs, x, y or z; the faces across that show `ends` (if given).
  box(
    at: Vector,
    size: Vector,
    fill: Fill | BoxFaces,
    {
      turn = NO_TURN,
      facing,
      grain = 'x',
      ends,
      edges = true,
    }: { turn?: Vector; facing?: THREE.Quaternion; grain?: 'x' | 'y' | 'z'; ends?: Fill; edges?: Edges | 'fitting' } = {},
  ): this {
    const every = 'show' in fill ? fill : undefined
    const each = every ? undefined : (fill as BoxFaces)
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2]
    this.place.compose(new THREE.Vector3(...at), facing ?? this.turn.setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1))
    for (const { side, corners, across, down, through } of FACES) {
      const shown = each ? each[side] : side === 'bottom' ? undefined : grain === through ? (ends ?? every) : every
      if (!shown) continue
      const placed = corners.map(([x, y, z]) => this.placed([x * hx, y * hy, z * hz])) as [Vector, Vector, Vector, Vector]
      const [wide, high] = [size[AXES[across]] * TILE, size[AXES[down]] * TILE]
      const narrow = NARROW / (shown.fine ?? 1)
      const lit: Edges = edges === 'fitting' ? [wide > narrow, high > narrow, wide > narrow, high > narrow] : edges
      this.quad(placed, wide, high, shown, lit, grain === down)
    }
    return this
  }

  // Any shape (its size and place as a box's), each of its triangles showing `fill` as it lies flattest: by the two
  // ways it runs most along, in the shape's own terms. `round`: about its upright, so a post's picture goes round it.
  // `bothSides`: seen from behind too.
  shape(
    shape: THREE.BufferGeometry,
    at: Vector,
    size: Vector,
    fill: Fill,
    {
      turn = NO_TURN,
      facing,
      round = false,
      ends,
      bothSides = false,
    }: { turn?: Vector; facing?: THREE.Quaternion; round?: boolean; ends?: Fill; bothSides?: boolean } = {},
  ): this {
    const source = shape.index ? shape.toNonIndexed() : shape
    const position = source.getAttribute('position')
    this.place.compose(new THREE.Vector3(...at), facing ?? this.turn.setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1))
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const [normal, side] = [new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < position.count; i += 3) {
      corners.forEach((corner, k) => corner.fromBufferAttribute(position, i + k).multiply(this.point.set(...size)))
      normal.copy(corners[2]).sub(corners[1]).cross(side.copy(corners[0]).sub(corners[1])).normalize()
      const [nx, ny, nz] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
      const flat = ny > nx && ny > nz
      const shown = round && ny > 0.8 && ends ? ends : fill
      const { show, from = [0, 0], fine = 1 } = shown
      this.color.set(shown.tint ?? 0xffffff)
      // (Round it: how far, by the angle, kept from jumping back within a triangle.)
      const middle = Math.atan2(corners[0].z + corners[1].z + corners[2].z, corners[0].x + corners[1].x + corners[2].x)
      const reach = (size[0] + size[2]) / 4
      normal.applyQuaternion(facing ?? this.turn)
      // (Turned inside out, by a size less than nothing one way, its corners go the other way round.)
      const inside = size[0] * size[1] * size[2] < 0
      // (Seen from behind, it is lit as what faces that way.)
      const [front, back] = [inside ? [2, 1, 0] : [0, 1, 2], inside ? [0, 1, 2] : [2, 1, 0]]
      if (inside) normal.negate()
      for (const [n, k] of (bothSides ? [...front, ...back] : front).entries()) {
        if (n === 3) normal.negate()
        const corner = corners[k]
        let [u, v] = flat ? [corner.x, corner.z] : nx > nz ? [corner.z, -corner.y] : [corner.x, -corner.y]
        if (round && !flat) {
          const off = Math.atan2(corner.z, corner.x) - middle
          ;[u, v] = [-corner.y, (middle + Math.atan2(Math.sin(off), Math.cos(off))) * reach]
        }
        this.positions.push(...this.placed([corner.x, corner.y, corner.z]))
        this.normals.push(normal.x, normal.y, normal.z)
        this.colors.push(this.color.r, this.color.g, this.color.b)
        this.ats.push(from[0] + (u + 4) * TILE * fine, from[1] + (v + 4) * TILE * fine)
        this.areas.push(show.x, show.y, show.width, show.height)
        this.edges.push(FAR, FAR, FAR, FAR)
      }
    }
    if (source !== shape) source.dispose()
    return this
  }

  // One triangle, each corner of it at a pixel of its picture. `lit`: as if it looked this way, however it lies.
  triangle(corners: readonly [Vector, Vector, Vector], pixels: readonly [Pixel, Pixel, Pixel], { show, tint }: Fill, lit?: Vector): this {
    const [a, b, c] = corners.map((corner) => new THREE.Vector3(...corner))
    const normal = lit ? a.set(...lit) : c.clone().sub(b).cross(a.clone().sub(b)).normalize()
    this.color.set(tint ?? 0xffffff)
    corners.forEach((corner, k) => {
      this.positions.push(...corner)
      this.normals.push(normal.x, normal.y, normal.z)
      this.colors.push(this.color.r, this.color.g, this.color.b)
      this.ats.push(...pixels[k])
      this.areas.push(show.x, show.y, -show.width, -show.height)
      this.edges.push(FAR, FAR, FAR, FAR)
    })
    return this
  }

  // A flat disc facing up (its middle and how far it is across), its picture fitted to the square round it.
  disc(at: Vector, across: number, fill: Fill, sides = 12): this {
    const { show, tint } = fill
    this.color.set(tint ?? 0xffffff)
    const rim = (k: number): [number, number] => [Math.cos((k / sides) * Math.PI * 2) / 2, Math.sin((k / sides) * Math.PI * 2) / 2]
    for (let k = 0; k < sides; k++) {
      for (const [x, z] of [[0, 0], rim(k + 1), rim(k)] as const) {
        this.positions.push(at[0] + x * across, at[1], at[2] + z * across)
        this.normals.push(0, 1, 0)
        this.colors.push(this.color.r, this.color.g, this.color.b)
        this.ats.push((x + 0.5) * show.width, (z + 0.5) * show.height)
        this.areas.push(show.x, show.y, -show.width, -show.height)
        this.edges.push(FAR, FAR, FAR, FAR)
      }
    }
    return this
  }

  // A picture stood up on its foot (the middle of it at `at`), `wide` by `high` pixels, leaning back a little so it faces
  // the view, which looks north and down.
  card(at: Vector, wide: number, high: number, fill: Fill, lean = LEAN): this {
    const [half, up] = [wide / TILE / 2, high / TILE]
    const [y, z] = [at[1] + up * Math.cos(lean), at[2] - up * Math.sin(lean)]
    this.quad(
      [
        [at[0] - half, y, z],
        [at[0] + half, y, z],
        [at[0] + half, at[1], at[2]],
        [at[0] - half, at[1], at[2]],
      ],
      wide,
      high,
      fill,
    )
    return this
  }

  // A shallow dome, its middle at `at` and its rim `drop` lower, its picture laid over it from above, as big as the
  // picture is in pixels.
  dome(at: Vector, drop: number, { show, tint }: Fill, sides = 10): this {
    this.color.set(tint ?? 0xffffff)
    const radius = show.width / TILE / 2
    const rim = (k: number): [number, number] => [Math.cos((k / sides) * Math.PI * 2), Math.sin((k / sides) * Math.PI * 2)]
    for (let k = 0; k < sides; k++) {
      const [a, b] = [rim(k + 1), rim(k)]
      // (Its rim as far out as the picture's corners would be missed otherwise.)
      const points = [[0, 0], a, b].map(([x, z]) => [x * radius * OUT, z * radius * OUT] as const)
      const pixels = points.map(([x, z]) => [(x + radius) * TILE, (z + radius) * TILE] as const)
      const corners = points.map(([x, z], n) => [at[0] + x, at[1] - (n ? drop : 0), at[2] + z] as const)
      this.triangle(corners as unknown as [Vector, Vector, Vector], pixels as unknown as [Pixel, Pixel, Pixel], { show, tint })
    }
    return this
  }

  // A ring of flat sides round an upright, between two circles (how high each is, and how far it is across), seen from
  // outside, or (`inside`) from within: its picture goes round it, `round` of the ground's pixels in all, from its top to
  // its foot. `lit`: its upper edge lit and its lower one dark.
  ring(
    at: Vector,
    top: readonly [height: number, across: number],
    foot: readonly [height: number, across: number],
    round: number,
    fill: Fill,
    { sides = 12, inside = false, lit = false }: { sides?: number; inside?: boolean; lit?: boolean } = {},
  ): this {
    const point = (k: number, [height, across]: readonly [number, number]): Vector => {
      const turn = (k / sides) * Math.PI * 2
      return [at[0] + (Math.cos(turn) * across) / 2, at[1] + height, at[2] + (Math.sin(turn) * across) / 2]
    }
    const [u, v] = fill.from ?? [0, 0]
    const down = Math.hypot(top[0] - foot[0], (top[1] - foot[1]) / 2) * TILE
    for (let k = 0; k < sides; k++) {
      const [left, right] = inside ? [k, k + 1] : [k + 1, k]
      const shown = { ...fill, from: [u + (sides - 1 - k) * (round / sides) * (fill.fine ?? 1), v] as const }
      this.quad([point(left, top), point(right, top), point(right, foot), point(left, foot)], round / sides, down, shown, lit && [false, true, false, true])
    }
    return this
  }

  // A round stick from one point to another, `thick` across.
  stick(from: Vector, to: Vector, thick: number, fill: Fill, ends?: Fill, sides = 6): this {
    const [start, end] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
    const along = end.clone().sub(start)
    const facing = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize())
    const middle = start.add(end).multiplyScalar(0.5)
    return this.shape(roundPost(sides), [middle.x, middle.y, middle.z], [thick, along.length(), thick], fill, { facing, round: true, ends })
  }

  private placed(at: Vector): Vector {
    this.point.set(...at).applyMatrix4(this.place)
    return [this.point.x, this.point.y, this.point.z]
  }

  // Another painted model, put in this one as `place` says.
  with(other: PaintedModel, place: THREE.Matrix4): this {
    const turn = new THREE.Matrix3().getNormalMatrix(place)
    for (let i = 0; i < other.positions.length; i += 3) {
      this.point.fromArray(other.positions, i).applyMatrix4(place)
      this.positions.push(this.point.x, this.point.y, this.point.z)
      this.point.fromArray(other.normals, i).applyMatrix3(turn).normalize()
      this.normals.push(this.point.x, this.point.y, this.point.z)
    }
    for (const [to, from] of [
      [this.colors, other.colors],
      [this.ats, other.ats],
      [this.areas, other.areas],
      [this.edges, other.edges],
    ] as const)
      for (const value of from) to.push(value)
    this.gappy ||= other.gappy
    return this
  }

  // What has been painted, as one shape, and as a mesh of it.
  geometry(): THREE.BufferGeometry {
    // (Its pictures may be new, and the sheet already drawn from.)
    if (sheet) sheetOfPaintings()
    const made = new THREE.BufferGeometry()
    for (const [name, values, size] of [
      ['position', this.positions, 3],
      ['normal', this.normals, 3],
      ['color', this.colors, 3],
      ['paintAt', this.ats, 2],
      ['paintArea', this.areas, 4],
      ['paintEdge', this.edges, 4],
    ] as const)
      made.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
    // (Its own, to let go of with the model: see `unbake` in bake.ts.)
    made.userData.baked = true
    return made
  }
  mesh(gappy = this.gappy): THREE.Mesh {
    const mesh = paintedMesh(this.geometry())
    if (gappy) mesh.customDepthMaterial = shadowWithGaps()
    return mesh
  }
}
export function paintedMesh(shape: THREE.BufferGeometry): THREE.Mesh {
  const mesh = new THREE.Mesh(shape, paintedSurface())
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// For what grows or lies low on the ground, where a shadow only muddies its outline.
export function shadowless(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = false
  return mesh
}

const posts = new Map<number, THREE.BufferGeometry>()
function roundPost(sides: number): THREE.BufferGeometry {
  let made = posts.get(sides)
  if (!made) posts.set(sides, (made = new THREE.CylinderGeometry(0.5, 0.5, 1, sides).toNonIndexed()))
  return made
}

const AXES = { x: 0, y: 1, z: 2 } as const
// A box's faces: the corners of each, as its picture is seen on it (top left, top right, bottom right, bottom left);
// which way it runs across and down, and through it.
const FACES = [
  {
    side: 'top',
    across: 'x',
    down: 'z',
    through: 'y',
    corners: [
      [-1, 1, -1],
      [1, 1, -1],
      [1, 1, 1],
      [-1, 1, 1],
    ],
  },
  {
    side: 'south',
    across: 'x',
    down: 'y',
    through: 'z',
    corners: [
      [-1, 1, 1],
      [1, 1, 1],
      [1, -1, 1],
      [-1, -1, 1],
    ],
  },
  {
    side: 'north',
    across: 'x',
    down: 'y',
    through: 'z',
    corners: [
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, -1],
      [1, -1, -1],
    ],
  },
  {
    side: 'east',
    across: 'z',
    down: 'y',
    through: 'x',
    corners: [
      [1, 1, 1],
      [1, 1, -1],
      [1, -1, -1],
      [1, -1, 1],
    ],
  },
  {
    side: 'west',
    across: 'z',
    down: 'y',
    through: 'x',
    corners: [
      [-1, 1, -1],
      [-1, 1, 1],
      [-1, -1, 1],
      [-1, -1, -1],
    ],
  },
  {
    side: 'bottom',
    across: 'x',
    down: 'z',
    through: 'y',
    corners: [
      [-1, -1, 1],
      [1, -1, 1],
      [1, -1, -1],
      [-1, -1, -1],
    ],
  },
] as const
