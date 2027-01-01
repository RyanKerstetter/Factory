import * as THREE from 'three'
import { blendNoise, CHUNK_SIZE, DUNGEON_TRAPS, dungeonTrapAt, tiledChance, tiledNoise, type DungeonKind, type DungeonPart } from '@factory/shared'
import { CLEAR, edgeNoise, packed, PIXELS_PER_TILE_3D as TILE, rgb, rock, stamp, SWATCH, TEXTURES } from './ground-textures.ts'
import { sharpPixels } from './sharp-pixels.ts'
import { withTileLight } from './tile-light.ts'

// The dungeons' walls, painted as the ground is (see ground-colors.ts), in the same size of pixel. A wall stands
// WALL_HEIGHT high over the floor before it, and is lower where it is seen from behind (see `wallTopAt`). It is painted
// in two parts:
// - its top, in the picture of its chunk (`paintWallTop`): the ground's sheet is raised over it (see ground.ts). Along
//   the floor it is edged with cut stones; behind them is rough rock, breaking up into the dark. Frost lies on the
//   crypt's in patches, and sand on the pyramid's.
// - its faces towards the floor (`wallFaces`), from a strip of masonry FACE_WIDTH pixels long that goes on end to end
//   with itself: courses of blocks under a row of capstones, hung with icicles in the crypt, carved in the pyramid; and
//   at its foot the frost or the sand that has gathered there, which lies on out over the floor (`heapAt`).

// A face's rows of pixels, from the top: the capstones and the dark under them, then the courses (three rows of pixels
// and the joint under them), down to a foot of FACE_FOOT rows.
const FACE_ROWS = 18
const FACE_CAP = 4
const FACE_FOOT = 2
const COURSE = 4
const COURSES = (FACE_ROWS - FACE_CAP - FACE_FOOT) / COURSE

// How high the walls stand, in tiles; and how high they are where there is floor behind them.
export const WALL_HEIGHT = 2
export const BACK_HEIGHT = 0.9
// How much higher the rock is with each tile south of the floor behind it, from the second on (see `wallTopAt`).
const RISE = 0.55

// How high the top of a tile of wall or rock (`x`, and either `edge` or the tile north of it) is along its edge `edge`:
// the line between that tile's row and the one before it. The view looks north and down, so a wall south of a floor
// stands between it and whoever is on it: there it is only BACK_HEIGHT high, and it goes up from there the further
// south it goes, no faster than it would hide more of the floor for. Over a floor to the south of it (the face the view
// sees) it is always its full height. The view sees no slope in it: only its edges to the north and south say how high
// it is. (It looks up to 4 tiles north of the edge, one south and 3 to either side.)
export function wallTopAt(x: number, edge: number, isFloor: (x: number, y: number) => boolean): number {
  if (isFloor(x, edge)) return WALL_HEIGHT
  let top = WALL_HEIGHT
  const column = (at: number): void => {
    for (let south = 0; south < 3; south++) {
      if (!isFloor(at, edge - 1 - south)) continue
      // (Level over its first tile, where its edge of cut stone is, unless there is only one more to go up over.)
      const rises = south === 1 && isFloor(at, edge + 1) ? 1 : Math.max(0, south - 1)
      top = Math.min(top, BACK_HEIGHT + rises * RISE)
      return
    }
  }
  column(x)
  // By the walls either side as well, so the corners of a room meet, and the rock breaks up into the dark past them
  // with no step in it.
  for (const way of [-1, 1]) for (let dx = way; Math.abs(dx) <= 3 && !isFloor(x + dx, edge); dx += way) column(x + dx)
  return top
}

// A wall only a tile thick has floor behind it as well as before it, so the more level the view (as it zooms in), the
// more of that floor, and of whoever stands there, its face would hide. So its lip comes down as the view levels off,
// by as much as keeps a share of its top in sight (THIN_SHOWN); looking from as high as it does zoomed out, it is as
// high as every other wall, and the lip runs straight on from one to the next. Its vertices along the lip are marked
// (`thinLip`), in the faces and in the ground's sheet, and lowered as they are drawn (`withThinLips`).
const THIN_SHOWN = 0.25
const thinLipHeight = { value: WALL_HEIGHT }
export function lookAtThinWalls(pitch: number): void {
  thinLipHeight.value = Math.min(WALL_HEIGHT, BACK_HEIGHT + (1 - THIN_SHOWN) * Math.tan(pitch))
}
export function withThinLips(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.thinLipHeight = thinLipHeight
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute float thinLip;
      uniform float thinLipHeight;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      if (thinLip > 0.5) transformed.y = min(transformed.y, thinLipHeight);`,
    )
}

// Where on a wall's face the spikes of a trap in it come out (and so where its holes are): how far to the side of the
// face's middle, and how high, in tiles (see the view's updateTraps).
export const WALL_SPIKES: ReadonlyArray<readonly [side: number, height: number]> = [
  [-0.25, 0.3],
  [0.2, 0.55],
  [0, 0.8],
]

// Each dungeon's walls: their stone from the darkest to the lightest, what lies on them (in its shade, and lit), and
// the dark beyond them.
type WallColors = { stone: readonly number[]; lies: readonly [shade: number, plain: number, lit: number]; dark: number }
const colorsOf = (stone: readonly number[], lies: readonly [number, number, number], dark: number): WallColors => ({
  stone: stone.map((hex) => packed(rgb(hex))),
  lies: [packed(rgb(lies[0])), packed(rgb(lies[1])), packed(rgb(lies[2]))],
  dark: packed(rgb(dark)),
})
const WALLS: Readonly<Record<DungeonKind, WallColors>> = {
  crypt: colorsOf([0x141d28, 0x202c3a, 0x2e3d4e, 0x3d5063, 0x4e647a, 0x647c93, 0x829bb1, 0xadc6da], [0x6d8ca8, 0x8facc5, 0xb4cce0], 0x0b1118),
  pyramid: colorsOf([0x1e1409, 0x302110, 0x46331b, 0x5e4729, 0x755938, 0x8e7046, 0xae8c58, 0xd6b980], [0x8f6d3c, 0xb48d52, 0xcda96b], 0x140e07),
}

const MASK = SWATCH - 1
const at = (x: number, y: number): number => (y & MASK) * SWATCH + (x & MASK)

// A row of cut stones, SWATCH pixels long, going on end to end with itself: for each pixel, which stone it is on, and
// how far into it from its left and from its right (the joint between two being the last pixel of the first, 0 from its
// right).
type Row = { stone: Uint8Array; left: Uint8Array; right: Uint8Array }
function rowOf(salt: number, shortest: number, longest: number): Row {
  const ends: number[] = []
  let end = 0
  while (end < SWATCH) {
    end += shortest + Math.floor(tiledChance(ends.length, 1, salt) * (longest - shortest + 1))
    // (The last goes to the strip's end, and takes in what would be too short a stone.)
    ends.push(SWATCH - end < shortest ? (end = SWATCH) : end)
  }
  const row = { stone: new Uint8Array(SWATCH), left: new Uint8Array(SWATCH), right: new Uint8Array(SWATCH) }
  let start = 0
  for (const [k, stop] of ends.entries()) {
    for (let x = start; x < stop; x++) {
      row.stone[x] = k
      row.left[x] = x - start
      row.right[x] = stop - 1 - x
    }
    start = stop
  }
  return row
}

// What every wall is painted from, drawn once, the first time it is wanted.
type Drawn = { coping: Row; core: Uint8Array; mottle: Float32Array; lies: Float32Array; heap: Uint8Array }
let drawn: Drawn | undefined
function drawing(): Drawn {
  if (drawn) return drawn
  const low = tiledNoise(26, 1, 706)
  const heap = Uint8Array.from({ length: SWATCH }, (_, x) => Math.max(0, Math.round((low[x] - 0.42) * 7 + (tiledChance(x >> 1, 4, 707) - 0.5))))
  return (drawn = {
    coping: rowOf(701, 7, 14),
    core: rock(702, 0.3),
    mottle: blendNoise([0.5, tiledNoise(34, 34, 703)], [0.5, tiledNoise(80, 80, 704)]),
    lies: blendNoise([0.7, tiledNoise(10, 12, 705)], [0.3, tiledNoise(33, 37, 708)]),
    heap,
  })
}

// How far what has gathered at the foot of a wall lies out over the floor from it (pixels), by the pixel along it.
export const heapAt = (along: number): number => drawing().heap[along & MASK]
// Its colours: in its shade, plain and lit.
export const liesColors = (look: DungeonKind): readonly [number, number, number] => WALLS[look].lies

// ---- the tops

// How deep the cut stones along a wall's edge are, in pixels.
const COPING = 5
const isFloor = (part: DungeonPart): boolean => part === 'floor'
// A tile of wall with floor before it that is low along its north edge (one only a tile thick, and the end of a thicker
// one beside it) goes all the way up within the tile, so the view sees only this many rows of pixels of its top over
// its lip. Those are the cut stones along the lip and the joint behind them, level, so they go on from one such tile to
// the next, and from the walls either side; the rest of the tile is behind the lip.
const LEVEL = COPING + 1
export const STEEP_LEVEL = LEVEL / TILE
// Behind a steep tile the rock is low only because of a floor off to its side (see wallTopAt), and further along the
// wall it is not: down at BACK_HEIGHT it is this many rows of pixels lower on the screen. So that tile is painted, row
// by row, as what lies as much further south as it is lower, and the rock goes on along the wall with no seam.
const SUNK = TILE - LEVEL
const sunkAt = (height: number): number => (SUNK * (WALL_HEIGHT - height)) / (WALL_HEIGHT - BACK_HEIGHT)
// How far the rock's edge wanders in and out where it breaks up into the dark, in pixels.
const BREAKS = 13
// Where the frost or the sand lies (the more, the less there is of it).
const LIES = 0.67
const FAR = 99

// Whether a tile of wall or rock is one that goes all the way up within itself (see LEVEL).
export const isSteep = (x: number, y: number, isFloor: (x: number, y: number) => boolean): boolean =>
  !isFloor(x, y) && isFloor(x, y + 1) && wallTopAt(x, y, isFloor) === BACK_HEIGHT

// Paints the top of a tile of wall, or of the solid rock beyond (`part`), into a chunk's picture (`width` pixels wide)
// from its pixel `left`, `top`. `partAt`: what each tile round it is.
export function paintWallTop(
  colors: Uint32Array,
  width: number,
  left: number,
  top: number,
  x: number,
  y: number,
  look: DungeonKind,
  part: DungeonPart,
  partAt: (x: number, y: number) => DungeonPart,
): void {
  const { stone, lies: laid, dark } = WALLS[look]
  const round = (ty: number): DungeonPart[][] => [-1, 0, 1].map((dy) => [-1, 0, 1].map((dx) => partAt(x + dx, ty + dy)))
  const near = round(y)
  // Deep in the rock: nothing but dark.
  const isFloorAt = (tx: number, ty: number): boolean => isFloor(partAt(tx, ty))
  const sunk = isSteep(x, y + 1, isFloorAt) && [0, 1, 2, 3].every((up) => !isFloorAt(x, y - up))
  const [sunkNorth, sunkSouth] = sunk ? [y, y + 1].map((edge) => sunkAt(wallTopAt(x, edge, isFloorAt))) : [0, 0]
  if (part === 'void' && !sunk && near.every((row) => row.every((other) => other === 'void'))) {
    for (let py = 0; py < TILE; py++) colors.fill(dark, (top + py) * width + left, (top + py) * width + left + TILE)
    return
  }
  const { coping, core, mottle, lies } = drawing()
  // (What lies on it has the look of the ground it is: snow, or sand.)
  const [drifts] = TEXTURES[look === 'crypt' ? 'snow' : 'desert']().swatches
  const { bends, teeth } = edgeNoise()
  // How far a pixel is from the nearest tile round it that is `sort` (pixels; 0 beside it).
  const from = (sort: (other: DungeonPart) => boolean, px: number, py: number, near: readonly DungeonPart[][]): number => {
    let nearest = FAR
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!sort(near[dy + 1][dx + 1])) continue
        nearest = Math.min(nearest, Math.max(dx < 0 ? px : dx > 0 ? TILE - 1 - px : 0, dy < 0 ? py : dy > 0 ? TILE - 1 - py : 0))
      }
    }
    return nearest
  }
  const isRock = (other: DungeonPart): boolean => other === 'void'
  const isWall = (other: DungeonPart): boolean => other !== 'void'
  const [west, east, north, south] = [near[1][0], near[1][2], near[0][1], near[2][1]].map(isFloor)
  // (See LEVEL: its first rows are painted as the last of any other's are.)
  const steep = isSteep(x, y, isFloorAt)
  const nearSunk = sunk ? round(y + 1) : near
  for (let row = 0; row < TILE; row++) {
    const py = steep ? TILE - LEVEL + Math.min(row, LEVEL - 1) : row
    // (Where its rock is painted from: which row, of this tile or the next south.)
    const deep = py + Math.floor(sunkNorth + ((sunkSouth - sunkNorth) * (py + 0.5)) / TILE)
    const [rockRow, rockNear] = [deep % TILE, deep < TILE ? near : nearSunk]
    const isVoid = rockNear[1][1] === 'void'
    for (let px = 0; px < TILE; px++) {
      const [wx, wy] = [x * TILE + px, y * TILE + deep]
      const i = at(wx, wy)
      const out = (top + row) * width + left + px
      const broken = (bends[i] - 0.5) * BREAKS + (teeth[i] - 0.5) * 5
      // How far into the rock it is from where it is lost in the dark.
      const into = isVoid ? 7 - from(isWall, px, rockRow, rockNear) + broken : 8 + from(isRock, px, rockRow, rockNear) + broken
      if (into < 0) {
        colors[out] = dark
        continue
      }
      const edge = part === 'wall' ? from(isFloor, px, py, near) : FAR
      // (Where a wall a tile thick ends at the floor behind it.)
      const back = steep && north && row === 0
      let tone: number
      if (edge < COPING) {
        // The cut stones along the edge: along it, by which way it runs; square at its corners.
        const across = (west && px < COPING) || (east && px >= TILE - COPING)
        const down = (north && py < COPING) || (south && py >= TILE - COPING)
        const along = across ? wy + (x & 7) * 37 : wx + (y & 7) * 53
        const corner = across === down
        const k = along & MASK
        const own = tiledChance(corner ? x & MASK : coping.stone[k], corner ? y & MASK : 3, 709)
        tone = 4 + (own > 0.6 ? 1 : 0) + (mottle[i] > 0.62 ? 1 : mottle[i] < 0.36 ? -1 : 0)
        if (!corner && coping.right[k] === 0) tone = 2
        else if (edge === 0) tone += 2
        else if (edge === COPING - 1) tone -= 1
        else if (!corner && coping.left[k] === 0) tone += 1
        else if (!corner && coping.right[k] === 1) tone -= 1
        // (A chip out of its lip.)
        if (edge === 0 && mottle[i] < 0.38) tone -= 3
      } else if (back) tone = 6
      else if (edge === COPING) tone = 1
      else tone = core[i] - 1
      if (into < 4) tone = Math.min(tone - 3, 0)
      else if (into < 9) tone -= 2
      else if (into < 13) tone -= 1
      colors[out] = stone[Math.max(0, Math.min(7, tone))]
      // What lies on it, its lower edge in its own shade (never over the lip, so where the floor ends always shows).
      const lie = lies[i] + (teeth[i] - 0.5) * 0.06
      if (lie > LIES && into > 9 && edge > 0)
        colors[out] = laid[lies[at(wx, wy + 2)] < LIES ? 0 : drifts[i] > 4 && lie > LIES + 0.03 ? 2 : drifts[i] < 4 ? 0 : 1]
    }
  }
}

// ---- the faces

// The strip of a face: as long as a swatch, FACE_ROWS pixels from its lip to its foot. (They are taller than they are
// wide, and the view looks down on them at a slant, so on the screen they come out square, as the floor's do.) In the
// picture each strip has FACE_PAD rows over and under it that go on as its edge is, so it does not run into the next
// from far off.
const FACE_PAD = 4
const FACE_BAND = FACE_ROWS + 2 * FACE_PAD
const LOOKS: readonly DungeonKind[] = ['crypt', 'pyramid']
// Each dungeon's strip twice: plain, and with the holes of a trap's spikes in it.
const FACE_HEIGHT = LOOKS.length * 2 * FACE_BAND
const bandOf = (look: DungeonKind, trapped: boolean): number => (LOOKS.indexOf(look) * 2 + (trapped ? 1 : 0)) * FACE_BAND + FACE_PAD

// What is carved in the pyramid's upper courses, in the stone's shade: "2" cut in, "7" its lit edge.
const CARVINGS = [
  stamp('2.2', '222', '.7.'),
  stamp('.2.', '2.2', '727'),
  stamp('22.2', '.7.7', '2.22'),
  stamp('2222', '2..2', '7227'),
  stamp('.22', '2..', '.77'),
]

// A face's strip: its pixels, a colour each.
export function faceStrip(look: DungeonKind, trapped: boolean): Uint32Array {
  const { stone, lies, dark } = WALLS[look]
  const { mottle, heap } = drawing()
  const out = new Uint32Array(SWATCH * FACE_ROWS)
  const salt = look === 'crypt' ? 720 : 730
  const caps = rowOf(salt, 13, 22)
  const courses = Array.from({ length: COURSES }, (_, c) => rowOf(salt + 1 + c, 8, 15))
  const foot = rowOf(salt + 8, 14, 24)
  for (let y = 0; y < FACE_ROWS; y++) {
    for (let x = 0; x < SWATCH; x++) {
      const m = mottle[at(x, y * 3 + 40)]
      const mottled = m > 0.63 ? 1 : m < 0.36 ? -1 : 0
      // The stone of a row, `deep` rows down it: its top row lit, its last dark, and the joint after it.
      const cut = (row: Row, which: number, base: number, deep: number, last: number): number => {
        if (row.right[x] === 0) return 2
        const lit = deep === 0 ? 1 : deep === last ? -1 : 0
        return base + (tiledChance(row.stone[x], which, 723) > 0.55 ? 1 : 0) + mottled + lit - (row.right[x] === 1 ? 1 : 0)
      }
      let tone: number
      const down = y - FACE_CAP
      const course = Math.floor(down / 4)
      if (y === 0) tone = 7 + Math.min(0, mottled)
      else if (y < FACE_CAP - 1) tone = cut(caps, 9, 5, y - 1, FACE_CAP - 3)
      else if (y === FACE_CAP - 1) tone = 1
      else if (course >= COURSES) tone = cut(foot, 8, 4, y - (FACE_ROWS - FACE_FOOT), FACE_FOOT - 1)
      else if (down % 4 === 3) tone = 2
      // (Darker towards the floor, and in the shade of the capstones.)
      else tone = cut(courses[course], course, course === COURSES - 1 ? 4 : 5, down % 4, 2) - (down === 0 ? 1 : 0)
      out[y * SWATCH + x] = stone[Math.max(0, Math.min(7, tone))]
    }
  }
  // Cracks, wandering down through a course or two.
  for (let n = 0; n < 9; n++) {
    let x = Math.floor(tiledChance(n, 1, salt + 9) * SWATCH)
    const start = FACE_CAP + Math.floor(tiledChance(n, 2, salt + 9) * 5)
    const end = Math.min(FACE_ROWS - 1, start + 4 + Math.floor(tiledChance(n, 3, salt + 9) * 6))
    for (let y = start; y < end; y++) {
      out[y * SWATCH + (x & MASK)] = stone[1]
      out[y * SWATCH + ((x + 1) & MASK)] = stone[6]
      const step = tiledChance(n * 31 + y, 4, salt + 9)
      x += step > 0.62 ? 1 : step < 0.3 ? -1 : 0
    }
  }
  if (look === 'pyramid') {
    // Carved: signs along the course under the capstones, and one here and there on the next.
    for (const [c, share] of [0.75, 0.25].entries()) {
      const row = courses[c]
      for (let x = 0; x < SWATCH; x++) {
        if (row.left[x] !== 0 || tiledChance(row.stone[x], c, 733) > share) continue
        const sign = CARVINGS[Math.floor(tiledChance(row.stone[x], c + 3, 733) * CARVINGS.length)]
        const start = x + Math.floor((row.right[x] - sign.width) / 2)
        sign.tones.forEach((tone, k) => {
          if (tone !== CLEAR) out[(FACE_CAP + c * 4 + Math.floor(k / sign.width)) * SWATCH + ((start + (k % sign.width)) & MASK)] = stone[tone]
        })
      }
    }
  } else {
    // Icicles, hanging in clusters from the capstones.
    for (let x = 0; x < SWATCH; x++) {
      const thick = mottle[at(x >> 1, 90)] - 0.5
      if (thick < 0) continue
      const long = Math.floor(tiledChance(x, 1, 724) * Math.min(9, 4 + thick * 30))
      for (let y = 0; y < long; y++) out[(FACE_CAP - 2 + y) * SWATCH + x] = lies[y === 0 ? 2 : y === long - 1 ? 0 : 1]
    }
  }
  // What has gathered at its foot.
  for (let x = 0; x < SWATCH; x++) {
    const high = Math.min(3, Math.ceil(heap[x] * 0.7))
    for (let up = 0; up < high; up++) out[(FACE_ROWS - 1 - up) * SWATCH + x] = lies[up === high - 1 ? 2 : 1]
  }
  if (trapped) {
    // The holes its spikes come out of, in every tile, there to be seen by whoever looks.
    for (const [side, height] of WALL_SPIKES) {
      const y = Math.round((1 - height / WALL_HEIGHT) * FACE_ROWS)
      for (let x = Math.floor((side + 0.5) * TILE) - 1; x < SWATCH; x += TILE) {
        for (const wide of [0, 1]) {
          out[y * SWATCH + x + wide] = dark
          out[(y + 1) * SWATCH + x + wide] = stone[7]
        }
      }
    }
  }
  return out
}

let material: THREE.MeshStandardMaterial | undefined
function faceMaterial(): THREE.MeshStandardMaterial {
  if (material) return material
  const pixels = new Uint32Array(SWATCH * FACE_HEIGHT)
  for (const look of LOOKS) {
    for (const trapped of [false, true]) {
      const strip = faceStrip(look, trapped)
      for (let y = -FACE_PAD; y < FACE_ROWS + FACE_PAD; y++) {
        const row = Math.max(0, Math.min(FACE_ROWS - 1, y)) * SWATCH
        pixels.set(strip.subarray(row, row + SWATCH), (bandOf(look, trapped) + y) * SWATCH)
      }
    }
  }
  const map = new THREE.DataTexture(new Uint8ClampedArray(pixels.buffer), SWATCH, FACE_HEIGHT, THREE.RGBAFormat)
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 4
  map.needsUpdate = true
  // (Seen only from the front, so one towards the floor behind it does not stand up over its wall where that is lower;
  // but every one throws its shadow, as high as the walls are.)
  material = new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0, side: THREE.FrontSide, shadowSide: THREE.DoubleSide })
  material.customProgramCacheKey = () => 'dungeon walls'
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', sharpPixels(SWATCH, FACE_HEIGHT))
    withThinLips(shader)
    withTileLight(shader)
  }
  return material
}

// The faces a wall can have: which way each looks, and its bottom corners, the left one first as it is seen from there.
const FACES = [
  { dx: 0, dy: 1, from: [0, 1], to: [1, 1] },
  { dx: 0, dy: -1, from: [1, 0], to: [0, 0] },
  { dx: 1, dy: 0, from: [1, 1], to: [1, 0] },
  { dx: -1, dy: 0, from: [0, 0], to: [0, 1] },
] as const

// The faces of a chunk's walls towards its floors (and of its walls towards the floors of the next chunk), as one mesh:
// they throw the walls' shadows too. Nothing where there are none. `wallAt`: whose wall a tile is, if it is one (or
// solid rock); `isFloor`: whether it is a dungeon's floor.
export function wallFaces(
  left: number,
  top: number,
  wallAt: (x: number, y: number) => DungeonKind | undefined,
  isFloor: (x: number, y: number) => boolean,
): THREE.Mesh | undefined {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const lips: number[] = []
  for (let y = top; y < top + CHUNK_SIZE; y++) {
    for (let x = left; x < left + CHUNK_SIZE; x++) {
      const look = wallAt(x, y)
      if (look === undefined) continue
      const trap = dungeonTrapAt(x, y)
      const holes = trap === undefined ? undefined : DUNGEON_TRAPS[trap].wall?.dir
      for (const { dx, dy, from, to } of FACES) {
        if (!isFloor(x + dx, y + dy)) continue
        const band = bandOf(look, holes !== undefined && holes.x === dx && holes.y === dy)
        // (Along the strip by where it is in the world, so it goes on from tile to tile.)
        const along = ([cx, cy]: readonly [number, number]): number => (((dx === 0 ? x : y) * TILE) & MASK) / SWATCH + ((dx === 0 ? cx : cy) * TILE) / SWATCH
        const thin = isFloor(x, y - 1) && isFloor(x, y + 1)
        for (const [bottom, up] of [
          [from, true],
          [from, false],
          [to, false],
          [from, true],
          [to, false],
          [to, true],
        ] as const) {
          positions.push(x + bottom[0], up ? WALL_HEIGHT : 0, y + bottom[1])
          normals.push(dx, 0, dy)
          uvs.push(along(bottom), (band + (up ? 0 : FACE_ROWS)) / FACE_HEIGHT)
          lips.push(thin && up ? 1 : 0)
        }
      }
    }
  }
  if (positions.length === 0) return undefined
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('thinLip', new THREE.Float32BufferAttribute(lips, 1))
  const mesh = new THREE.Mesh(geometry, faceMaterial())
  mesh.receiveShadow = true
  mesh.castShadow = true
  return mesh
}
