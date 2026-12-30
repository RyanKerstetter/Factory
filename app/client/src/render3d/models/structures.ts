import * as THREE from 'three'
import { hashInts, PIER_WIDTH, pierCovers } from '@factory/shared'
import { box, cylinder, geometry, group, PALETTE, PALM_WOOD, part, SANDSTONE, vary } from './parts.ts'

// What is put down to build with: fences, gates, walls, doors, floors and piers.

// A fence: a post, with rails to each side it joins (`mask`: north 1, east 2, south 4, west 8); with something tied
// to it (`tied`), a rope wound round the post near its top, its end hanging down.
export function fence(mask: number, tied = false): THREE.Group {
  const made = group(part(box(), PALETTE.bark, [0, 0.38, 0], [0.16, 0.76, 0.16]))
  if (tied) {
    for (const [height, turn] of [
      [0.6, 0.15],
      [0.65, -0.1],
      [0.7, 0.2],
    ] as const) {
      made.add(part(box(), PALETTE.rope, [0, height, 0], [0.2, 0.04, 0.2], [0, turn, 0.08]))
    }
    made.add(part(box(), PALETTE.rope, [0.1, 0.62, 0.06], [0.035, 0.07, 0.035], [0, 0, 0.3]))
  }
  const rails: Array<[number, number, number]> = [
    [1, 0, -1],
    [2, 1, 0],
    [4, 0, 1],
    [8, -1, 0],
  ]
  for (const [side, dx, dz] of rails) {
    if (!(mask & side)) continue
    for (const height of [0.28, 0.55]) {
      made.add(part(box(), PALETTE.wood, [dx * 0.26, height, dz * 0.26], [dx ? 0.52 : 0.07, 0.08, dz ? 0.52 : 0.07]))
    }
  }
  return made
}

// A gate: a post at each end of its tile and a swinging leaf of planks between, across x (`across`) or z.
export function gate(across: boolean, open: boolean): THREE.Group {
  const made = new THREE.Group()
  const along = (d: number): [number, number, number] => (across ? [d, 0, 0] : [0, 0, d])
  for (const end of [-0.45, 0.45]) {
    const [px, , pz] = along(end)
    made.add(part(box(), PALETTE.bark, [px, 0.4, pz], [0.14, 0.8, 0.14]))
  }
  const leaf = new THREE.Group()
  for (const height of [0.22, 0.42, 0.62]) leaf.add(part(box(), PALETTE.woodLight, [0.42, height, 0], [0.84, 0.08, 0.06]))
  leaf.add(part(box(), PALETTE.wood, [0.42, 0.42, 0], [0.08, 0.48, 0.07], [0, 0, 0.6]))
  const [hx, , hz] = along(-0.42)
  leaf.position.set(hx, 0, hz)
  leaf.rotation.y = (across ? 0 : -Math.PI / 2) + (open ? -Math.PI / 2 : 0)
  made.add(leaf)
  return made
}

// A wooden wall: a frame clad in upright boards on both faces, as thick as what of it stands in the way (`wallBoxes` in
// fences.ts). Each board stands a little proud of or back from the ones beside it, its top a little uneven, with dark
// gaps between, over a dark sill at the foot. Seen from above it is open between its two faces down to a dark cavity, a
// narrow top beam running along it, and a post stands at each corner where two faces meet (its ends, its outside
// corners). A block in the middle of its tile, and a stretch out to each side it joins (`mask`, as a fence's), so walls
// side by side run on unbroken.
const WALL_THICK = 0.75
const WALL_HEIGHT = 0.95
// How wide a board is (as the floor's planks): a quarter of a tile. Boards lie on a grid of that, from the tile's
// edge, so a wall's pieces (its middle and its stretches out) and walls side by side all share it.
const WALL_BOARD = 0.25
// A stretch of wall from `from` to `to` along x (or, `alongZ`, z): its cavity (unless `core` is false), the boards and
// sill on the faces `faces` (-1 or 1: which side across it), and its top beam (along all of it, or
// from and to where `beam` says, or none). `tile` is the wall's tile, so its boards differ from every other wall's.
function boardWall(
  from: number,
  to: number,
  alongZ: boolean,
  faces: readonly number[],
  core = true,
  beam: boolean | readonly [number, number] = true,
  tile = { x: 0, y: 0 },
): THREE.Object3D[] {
  const at = (along: number, up: number, across: number): [number, number, number] => (alongZ ? [across, up, along] : [along, up, across])
  const length = to - from
  const middle = (from + to) / 2
  const half = WALL_THICK / 2
  const made: THREE.Object3D[] = []
  // The cavity between the faces, its dark top well down from the boards' tops.
  if (core) made.push(part(box(), PALETTE.barkDark, at(middle, (WALL_HEIGHT - 0.09) / 2, 0), at(length, WALL_HEIGHT - 0.09, WALL_THICK - 0.1)))
  if (beam) {
    const [start, stop] = beam === true ? [from, to] : beam
    made.push(part(box(), PALETTE.wallTrim, at((start + stop) / 2, WALL_HEIGHT - 0.055, 0), at(stop - start, 0.05, 0.13)))
  }
  // The browns its boards are, as the wooden floor's: from dark to a little lighter, none yellow.
  const shades = [0x8a6844, 0x7a5a3a, 0x94724c, 0x6e5034, 0x86603c, 0x9a7a54]
  const gap = 0.012
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6
  for (const face of faces) {
    // The boards on the grid, each cut to this stretch: a gap only where a board ends, not where the stretch does.
    for (let k = Math.floor(from / WALL_BOARD + 1e-6); k * WALL_BOARD < to - 1e-6; k++) {
      const start = k * WALL_BOARD
      const a = Math.max(from, start) + (near(Math.max(from, start), start) ? gap / 2 : 0)
      const b = Math.min(to, start + WALL_BOARD) - (near(Math.min(to, start + WALL_BOARD), start + WALL_BOARD) ? gap / 2 : 0)
      if (b <= a) continue
      // Each board a little different, by its place on the grid (the same in every piece of it): its colour, how far it
      // stands out, and how high its top comes.
      // Its place in the world: along the wall (the boards of tiles side by side running on), and across it.
      const board = k + Math.round(1 / WALL_BOARD) * (alongZ ? tile.y : tile.x)
      const line = alongZ ? tile.x : tile.y
      const which = Math.abs(board * 5 + face * 3)
      const depth = which % 2 === 0 ? 0.075 : 0.06
      const height = WALL_HEIGHT + ((which % 3) - 1) * 0.015
      const shade = shades[hashInts(board, face, line, 31) % shades.length]
      made.push(part(box(), shade, at((a + b) / 2, height / 2, face * (half - 0.085 + depth / 2)), at(b - a, height, depth)))
    }
    // The sill at the boards' foot.
    made.push(part(box(), PALETTE.troughDark, at(middle, 0.035, face * (half + 0.005)), at(length, 0.07, 0.04)))
  }
  return made
}
export function woodWall(mask: number, x = 0, y = 0): THREE.Group {
  const tile = { x, y }
  const half = WALL_THICK / 2
  // The middle: boards on each face that does not run on into more wall; its top beam along each way it runs on,
  // stopping inside the boards at an end (not poking out through them).
  const inside = half - 0.06
  const beamAlong = (low: number, high: number): readonly [number, number] => [mask & low ? -half : -inside, mask & high ? half : inside]
  const made = group(
    ...boardWall(
      -half,
      half,
      false,
      [mask & 1 ? 0 : -1, mask & 4 ? 0 : 1].filter((face) => face !== 0),
      true,
      (mask & 10) !== 0 || (mask & 5) === 0 ? beamAlong(8, 2) : false,
      tile,
    ),
    ...boardWall(
      -half,
      half,
      true,
      [mask & 8 ? 0 : -1, mask & 2 ? 0 : 1].filter((face) => face !== 0),
      false,
      (mask & 5) !== 0 ? beamAlong(1, 4) : false,
      tile,
    ),
  )
  // Out to each side it joins, to the tile's edge.
  if (mask & 1) made.add(...boardWall(-0.5, -half, true, [-1, 1], true, true, tile))
  if (mask & 2) made.add(...boardWall(half, 0.5, false, [-1, 1], true, true, tile))
  if (mask & 4) made.add(...boardWall(half, 0.5, true, [-1, 1], true, true, tile))
  if (mask & 8) made.add(...boardWall(-0.5, -half, false, [-1, 1], true, true, tile))
  // A post at each corner where two faces meet, set in so it stands only a little proud of the boards: [the side
  // across x, the side across z, which sides make it].
  for (const [x, z, sides] of [
    [-1, -1, 9],
    [1, -1, 3],
    [1, 1, 6],
    [-1, 1, 12],
  ] as const) {
    if (mask & sides) continue
    made.add(part(box(), PALETTE.troughDark, [x * (half - 0.035), (WALL_HEIGHT + 0.03) / 2, z * (half - 0.035)], [0.1, WALL_HEIGHT + 0.03, 0.1]))
  }
  return made
}

// A wooden door, after its icon (icons/buildings/building/wood-door.png): a door of upright planks, braced across its
// back, with an iron ring for a handle, hung across x (`across`) or z and swung open like a gate's leaf, in a doorway
// with a short stretch of wall at each side of its tile, meeting the walls beside it. Each stretch is of the wall on
// that side (`frame`: the kind of wall on its west or north side, then on its east or south): beside a stone or a brick
// wall, a stretch of that wall (its cap and parapet too) ending at the doorway in a jamb of through-stones or bricks;
// else boards, with a wooden jamb post. Nothing runs across over the doorway: it is open to the sky.
// The doorway is DOOR_WIDTH wide (its door too), with a short stretch of wall either side.
const DOOR_WIDTH = 0.78
export function woodDoor(across: boolean, open: boolean, frame: readonly string[] = [], x = 0, y = 0): THREE.Group {
  const half = DOOR_WIDTH / 2
  const made = group()
  const alongZ = !across
  const wall = WALL_THICK / 2
  const tile = { x, y }
  const looks = [masonryLook(frame[0]), masonryLook(frame[1])]
  for (const [i, side] of [
    [0, -1],
    [1, 1],
  ] as const) {
    const look = looks[i]
    const [from, to] = side < 0 ? [-0.5, -half] : [half, 0.5]
    if (!look) {
      made.add(...boardWall(from, to, alongZ, [-1, 1]))
      // A jamb post at its inside end, framing the doorway.
      const post = side * half
      made.add(
        part(
          box(),
          PALETTE.troughDark,
          across ? [post, (WALL_HEIGHT + 0.03) / 2, 0] : [0, (WALL_HEIGHT + 0.03) / 2, post],
          across ? [0.06, WALL_HEIGHT + 0.03, WALL_THICK + 0.02] : [WALL_THICK + 0.02, WALL_HEIGHT + 0.03, 0.06],
        ),
      )
      continue
    }
    // Its faces stop short of the jamb; its mortar runs on behind the jamb, nearly to the doorway. Its cap's lip out
    // over both faces, its coping and its parapet on each face, which end at the doorway (and run on at the tile's edge
    // into the next wall's).
    const mason = masonry(look, tile, made)
    const jamb = half + DOOR_JAMB[0]
    mason.stretch(side < 0 ? from : jamb, side < 0 ? -jamb : to, alongZ, [-1, 1], side < 0 ? [from, -half - 0.004] : [half + 0.004, to])
    mason.jamb(side * half, side, alongZ)
    if (alongZ) mason.lip(-wall, wall, from, to, 2 | 8)
    else mason.lip(from, to, -wall, wall, 1 | 4)
    const ends = [side > 0, side < 0] as const
    mason.coping(from, to, alongZ, ends)
    for (const face of [-1, 1]) mason.parapet(from, to, alongZ, face, ends)
  }
  // The door, hung from its hinge side: planks side by side, light and dark, a brace from batten to batten and a handle.
  const door = new THREE.Group()
  const width = DOOR_WIDTH
  const planks = 5
  for (let i = 0; i < planks; i++) {
    const at = (width / planks) * (i + 0.5)
    door.add(part(box(), i % 2 === 0 ? PALETTE.wood : PALETTE.woodLight, [at, 0.44, 0], [width / planks - 0.008, 0.86, 0.07]))
  }
  for (const height of [0.2, 0.68]) door.add(part(box(), PALETTE.barkDark, [width / 2, height, -0.045], [width - 0.04, 0.07, 0.025]))
  const across2 = width - 0.12
  door.add(part(box(), PALETTE.barkDark, [width / 2, 0.44, -0.045], [0.06, Math.hypot(across2, 0.48), 0.025], [0, 0, Math.atan2(across2, 0.48)]))
  door.add(
    part(
      geometry('doorRing', () => new THREE.TorusGeometry(0.5, 0.18, 4, 8)),
      PALETTE.iron,
      [width - 0.1, 0.46, 0.05],
      [0.07, 0.07, 0.07],
    ),
  )
  door.position.set(across ? -half : 0, 0, across ? 0 : -half)
  door.rotation.y = (across ? 0 : -Math.PI / 2) + (open ? -Math.PI / 2 : 0)
  made.add(door)
  return made
}
// How far along a doorway's jamb in a stone or brick wall comes, short and long in turn, course by course.
const DOOR_JAMB = [0.05, 0.1] as const

// A stone or a brick wall: as thick and as tall as a wooden wall (what stands in the way is the same: `wallBoxes`),
// joining the walls and doors beside it as one does (`mask`), and made up as one is, a block in the middle of its tile
// and a stretch out to each side it joins; but solid: stones or bricks laid in courses in mortar on each face, every
// other course set half a block along, quoins (corner stones, long and short in turn) up each outside corner, a cap
// along the top, and (a stone wall) a parapet round the top at its faces. The blocks lie as if over the whole world (as
// the floors' do), so walls side by side run on unbroken, and each is a little different (its colour, how far it sits
// back into the mortar). The cap is in two: a darker lip, overhanging the faces, that runs on unbroken from tile to
// tile; and on it the coping, blocks laid along the wall in rows across it, as on the world too (so they run on from
// tile to tile with no seam), the joints between them showing the lip. Where walls meet, the coping of the one running
// through (along x, unless it runs only along z) goes on over the meeting, and the other's stops against it. The
// parapet follows the faces round the top, on over each corner and stopping at the tile's edge where the wall runs on
// into the next.
type Masonry = {
  // How many courses there are under the cap, how long a block is on average and how far its joints wander (a share
  // of that), and the mortar between blocks.
  courses: number
  length: number
  jitter: number
  gap: number
  mortar: number
  // How far a block may sit back into the mortar, and its colour, by its place.
  sunk: number
  shade: (block: number, course: number, line: number) => number
  // The quoins up an outside corner: how far along each face they come, short and long in turn.
  quoin: readonly [number, number]
  // The cap: how thick (lip and coping together), how far its lip overhangs the faces and its colour; and its coping's
  // blocks: how many rows of them across the wall, how long one is on average, how far their joints wander (a share of
  // that), the joint between two, and their colours.
  cap: { thick: number; over: number; lip: number; rows: number; length: number; jitter: number; gap: number; shades: readonly number[] }
  // Battlements on the coping at each face, if it has them (a stone wall): how thick they are; a low wall all the way
  // round (`base` high: a stone under each merlon, in mortar), and on it merlons (`every` apart, as if over the world
  // from the middle of each tile, `long` long), going up to `height` over the coping, with crenels between; all of the
  // stone `color`.
  parapet?: { thick: number; base: number; height: number; every: number; long: number; color: number }
}
// A wall's tile: where its blocks lie in the world comes from it.
type WallTile = { x: number; y: number }
// What a stone or brick wall is built with, in a tile, added to `made` (see masonryWall, and woodDoor's sides):
// - `stretch`: a stretch from `from` to `to` along x (or, `alongZ`, z), its blocks on the faces `faces` (-1 or 1: which
//   side across it), and its mortar (from `core[0]` to `core[1]`, or none);
// - `lip`: the cap's lip over x0 to x1 and z0 to z1, out over the sides `sides` (as a fence's mask: north 1, east 2,
//   south 4, west 8);
// - `coping`: the cap's coping along a run from `from` to `to` along x (or z), from -`edge` to `edge` across it (a
//   little out over the faces); `ends` says which of the run's two ends is an end of the coping (not a tile's edge,
//   where the next tile's coping runs on), so no joint comes so near one that it leaves a sliver of a block;
// - `parapet`: the battlements (if it has them) along a run from `from` to `to` along x (or z), on its face on the side
//   `side` (-1 or 1), `ends` as the coping's;
// - `quoins`: the quoins up the outside corner on the sides `sx` and `sz` (-1 or 1);
// - `jamb`: a doorway's jamb at `at` along x (or z), through the wall, going back from the doorway `toward` -1 or 1.
type Mason = {
  top: number
  edge: number
  stretch: (from: number, to: number, alongZ: boolean, faces: readonly number[], core?: readonly [number, number] | false) => void
  lip: (x0: number, x1: number, z0: number, z1: number, sides: number) => void
  coping: (from: number, to: number, alongZ: boolean, ends: readonly [boolean, boolean]) => void
  parapet: (from: number, to: number, alongZ: boolean, side: number, ends: readonly [boolean, boolean]) => void
  quoins: (sx: number, sz: number) => void
  jamb: (at: number, toward: number, alongZ: boolean) => void
}
function masonry(look: Masonry, tile: WallTile, made: THREE.Group): Mason {
  const half = WALL_THICK / 2
  const top = WALL_HEIGHT - look.cap.thick
  // The top of the cap's lip, and how far out across the wall its coping comes.
  const lipTop = top + look.cap.thick * 0.45
  const edge = half + look.cap.over * 0.3
  const course = top / look.courses
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6
  const place =
    (alongZ: boolean) =>
    (along: number, up: number, across: number): [number, number, number] =>
      alongZ ? [across, up, along] : [along, up, across]
  // Where a run along x (or z) starts in the world (its tile's middle), and the line it is on (its tile's z, or x).
  const startOf = (alongZ: boolean): number => (alongZ ? tile.y : tile.x) + 0.5
  const lineOf = (alongZ: boolean): number => (alongZ ? tile.x : tile.y)
  // How high a course's blocks go, bottom to top, the mortar between them.
  const span = (c: number): readonly [number, number] => [c === 0 ? 0 : c * course + look.gap / 2, (c + 1) * course - look.gap / 2]
  // Where the joints between blocks are along a run, in the world: every `length`, every other course half a block
  // along, each wandering by `jitter` of a block; `seed` tells one row of them from another.
  const joints =
    (offset: number, seed: number) =>
    (k: number): number =>
      k * look.length + offset + (vary(k, seed, 17) - 0.5) * look.jitter * look.length
  // The blocks between joints from `from` to `to` (world), each [start, end, which], with half a gap off each end that
  // is a joint (not where the stretch merely stops).
  const blocks = (joint: (k: number) => number, from: number, to: number): Array<[number, number, number]> => {
    const found: Array<[number, number, number]> = []
    let k = Math.floor(from / look.length) - 2
    while (joint(k + 1) <= from + 1e-6) k++
    let at = from
    for (;;) {
      const next = Math.min(joint(k + 1), to)
      const a = near(at, joint(k)) ? at + look.gap / 2 : at
      const b = near(next, joint(k + 1)) ? next - look.gap / 2 : next
      if (b > a) found.push([a, b, k])
      if (next >= to - 1e-6) break
      at = next
      k++
    }
    return found
  }
  // The same, from `low` to `high` (world), blocks about `length` long with `gap` between, but leaving out any joint so
  // near an end of what is laid (`ends`: an end of it, not a tile's edge) that it would leave a sliver of a block
  // (nearer than `least`): the block before it runs on to the end.
  const laid = (
    joint: (k: number) => number,
    low: number,
    high: number,
    ends: readonly [boolean, boolean],
    length: number,
    gap: number,
    least = length * 0.4,
  ): Array<[number, number, number]> => {
    const found: Array<[number, number, number]> = []
    let k = Math.floor((low - joint(0)) / length) - 2
    while (joint(k + 1) <= low + 1e-6) k++
    // The block being laid: where it starts, which it is, and whether it starts at a joint.
    let begin = low
    let which = k
    let jointed = near(low, joint(k))
    const lay = (end: number, joined: boolean): void => {
      const a = begin + (jointed ? gap / 2 : 0)
      const b = end - (joined ? gap / 2 : 0)
      if (b > a) found.push([a, b, which])
    }
    for (k++; ; k++) {
      const next = joint(k)
      if (next >= high - 1e-6) {
        lay(high, near(next, high))
        break
      }
      if ((ends[0] && next - low < least) || (ends[1] && high - next < least)) continue
      lay(next, true)
      begin = next
      which = k
      jointed = true
    }
    return found
  }
  // Where a row of the coping is across the wall.
  const wide = (2 * edge) / look.cap.rows
  const rowSpan = (row: number): readonly [number, number] => [
    -edge + row * wide + (row > 0 ? look.cap.gap / 2 : 0),
    -edge + (row + 1) * wide - (row < look.cap.rows - 1 ? look.cap.gap / 2 : 0),
  ]
  const corner = 4001 + tile.x * 17 + tile.y * 29
  const stretch = (from: number, to: number, alongZ: boolean, faces: readonly number[], core: readonly [number, number] | false = [from, to]): void => {
    const at = place(alongZ)
    if (core) made.add(part(box(), look.mortar, at((core[0] + core[1]) / 2, top / 2, 0), at(core[1] - core[0], top, WALL_THICK - 0.06)))
    const start = startOf(alongZ)
    const line = lineOf(alongZ)
    for (const face of faces) {
      for (let c = 0; c < look.courses; c++) {
        const seed = c * 7 + (face > 0 ? 3 : 0) + line * 131
        const [low, high] = span(c)
        for (const [a, b, k] of blocks(joints((c % 2) * 0.5 * look.length, seed), start + from, start + to)) {
          const outer = half - vary(k, seed, 23) * look.sunk
          const inner = half - 0.07
          made.add(
            part(box(), look.shade(k, c, seed), at((a + b) / 2 - start, (low + high) / 2, face * ((outer + inner) / 2)), at(b - a, high - low, outer - inner)),
          )
        }
      }
    }
  }
  const lip = (x0: number, x1: number, z0: number, z1: number, sides: number): void => {
    const by = look.cap.over
    const a = x0 - (sides & 8 ? by : 0)
    const b = x1 + (sides & 2 ? by : 0)
    const c = z0 - (sides & 1 ? by : 0)
    const d = z1 + (sides & 4 ? by : 0)
    made.add(part(box(), look.cap.lip, [(a + b) / 2, (top + lipTop) / 2, (c + d) / 2], [b - a, lipTop - top, d - c]))
  }
  const coping = (from: number, to: number, alongZ: boolean, ends: readonly [boolean, boolean]): void => {
    const { cap } = look
    const at = place(alongZ)
    const start = startOf(alongZ)
    const line = lineOf(alongZ)
    for (let r = 0; r < cap.rows; r++) {
      const seed = r * 7 + line * 131 + 977
      const [c0, c1] = rowSpan(r)
      // Every other row half a block along, as the courses on the faces are.
      const joint = (k: number): number => k * cap.length + (r % 2) * 0.5 * cap.length + (vary(k, seed, 19) - 0.5) * cap.jitter * cap.length
      for (const [a, b, which] of laid(joint, start + from, start + to, ends, cap.length, cap.gap)) {
        made.add(
          part(
            box(),
            cap.shades[hashInts(which, r, seed, 53) % cap.shades.length],
            at((a + b) / 2 - start, (lipTop + WALL_HEIGHT) / 2, (c0 + c1) / 2),
            at(b - a, WALL_HEIGHT - lipTop, c1 - c0),
          ),
        )
      }
    }
  }
  const parapet = (from: number, to: number, alongZ: boolean, side: number, ends: readonly [boolean, boolean]): void => {
    if (!look.parapet) return
    const { thick, base, height, every, long, color } = look.parapet
    const at = place(alongZ)
    const start = startOf(alongZ)
    // Out at the face's edge of the coping, and in by its thickness.
    const across = side * (edge - thick / 2)
    const [low, high] = [start + from, start + to]
    // A low course of stones all the way round, and on it the merlons, one centred every `every` from the middle of each
    // tile (so on the same places in the world in every tile), with the crenels between; staggered as stones are laid,
    // a joint of the course under the middle of each merlon, so each merlon sits across two of its stones. Mortar behind
    // the joints, its top a little below the stones' (level with them, the two would fight to be seen), stopping just
    // short of an end. Each stone cut off where the parapet ends (with no joint there: the next tile's goes on); at a
    // corner, the piece of a merlon along the other face makes it whole, so it is kept however short (only a mere sliver
    // is left out). All of the one stone, so a merlon's pieces at a corner read as one.
    const sunk = base - 0.012
    const inset = (end: boolean): number => (end ? 0.004 : 0)
    made.add(
      part(
        box(),
        look.mortar,
        at((from + inset(ends[0]) + to - inset(ends[1])) / 2, WALL_HEIGHT + sunk / 2, across),
        at(to - from - inset(ends[0]) - inset(ends[1]), sunk, thick - 0.02),
      ),
    )
    for (const [a, b] of laid((k) => 0.5 + k * every, low, high, ends, every, look.gap, 0.03)) {
      made.add(part(box(), color, at((a + b) / 2 - start, WALL_HEIGHT + base / 2, across), at(b - a, base, thick)))
    }
    for (let m = Math.floor((low - 0.5) / every) - 1; 0.5 + m * every - long / 2 < high; m++) {
      const middle = 0.5 + m * every
      const begin = Math.max(low, middle - long / 2)
      const end = Math.min(high, middle + long / 2)
      if (end - begin < 0.02) continue
      made.add(part(box(), color, at((begin + end) / 2 - start, WALL_HEIGHT + (base + height) / 2, across), at(end - begin, height - base, thick)))
    }
  }
  const quoins = (sx: number, sz: number): void => {
    // A little proud of the faces: long along the face across x and short along the other in one course, the other
    // way round in the next.
    const out = half + 0.006
    for (let c = 0; c < look.courses; c++) {
      const [alongX, alongZ] = c % 2 === 0 ? [look.quoin[1], look.quoin[0]] : [look.quoin[0], look.quoin[1]]
      const [low, high] = span(c)
      made.add(
        part(box(), look.shade(c, sx * 3 + sz, corner), [sx * (out - alongX / 2), (low + high) / 2, sz * (out - alongZ / 2)], [alongX, high - low, alongZ]),
      )
    }
  }
  const jamb = (at: number, toward: number, alongZ: boolean): void => {
    // Each course a block right through the wall, a little proud of both faces, short and long in turn.
    for (let c = 0; c < look.courses; c++) {
      const length = DOOR_JAMB[c % 2 === 0 ? 1 : 0]
      const [low, high] = span(c)
      const middle = at + (toward * length) / 2
      const size: [number, number, number] = alongZ ? [WALL_THICK + 0.012, high - low, length] : [length, high - low, WALL_THICK + 0.012]
      made.add(part(box(), look.shade(c, toward, corner + 7), alongZ ? [0, (low + high) / 2, middle] : [middle, (low + high) / 2, 0], size))
    }
  }
  return { top, edge, stretch, lip, coping, parapet, quoins, jamb }
}
function masonryWall(mask: number, tile: WallTile, look: Masonry): THREE.Group {
  const made = group()
  const mason = masonry(look, tile, made)
  const half = WALL_THICK / 2
  const [north, east, south, west] = [mask & 1, mask & 2, mask & 4, mask & 8].map((side) => side !== 0)
  // The outside corners of the middle (where a face of it across x meets one across z): [x side, z side].
  const corners = (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).filter(([sx, sz]) => !(sz < 0 ? north : south) && !(sx < 0 ? west : east))
  const corner = (sx: number, sz: number): boolean => corners.some(([cx, cz]) => cx === sx && cz === sz)
  const short = look.quoin[0]
  // The middle: its faces where it does not run on (stopping short of a corner, where the quoins are), and its mortar.
  for (const sz of [-1, 1]) {
    if (!(sz < 0 ? north : south)) mason.stretch(corner(-1, sz) ? -half + short : -half, corner(1, sz) ? half - short : half, false, [sz], false)
  }
  for (const sx of [-1, 1]) {
    if (!(sx < 0 ? west : east)) mason.stretch(corner(sx, -1) ? -half + short : -half, corner(sx, 1) ? half - short : half, true, [sx], false)
  }
  made.add(part(box(), look.mortar, [0, mason.top / 2, 0], [WALL_THICK - 0.06, mason.top, WALL_THICK - 0.06]))
  // Out to each side it joins, to the tile's edge.
  if (north) mason.stretch(-0.5, -half, true, [-1, 1])
  if (east) mason.stretch(half, 0.5, false, [-1, 1])
  if (south) mason.stretch(half, 0.5, true, [-1, 1])
  if (west) mason.stretch(-0.5, -half, false, [-1, 1])
  for (const [sx, sz] of corners) mason.quoins(sx, sz)
  // The cap's lip: over the middle (out over each side it does not run on to), and over each stretch, out over both
  // its faces.
  mason.lip(-half, half, -half, half, 15 & ~mask)
  if (north) mason.lip(-half, half, -0.5, -half, 2 | 8)
  if (east) mason.lip(half, 0.5, -half, half, 1 | 4)
  if (south) mason.lip(-half, half, half, 0.5, 2 | 8)
  if (west) mason.lip(-0.5, -half, -half, half, 1 | 4)
  // Its coping: through the middle along x (unless the wall runs only along z), out to the tile's edge where it runs on
  // and a little past the face where it does not; and along each stretch the other way, stopping a joint short of that.
  const throughX = east || west || !(north || south)
  const [low, high] = throughX ? [west, east] : [north, south]
  mason.coping(low ? -0.5 : -mason.edge, high ? 0.5 : mason.edge, !throughX, [!low, !high])
  const butt = mason.edge + look.cap.gap
  if (throughX && north) mason.coping(-0.5, -butt, true, [false, true])
  if (throughX && south) mason.coping(butt, 0.5, true, [true, false])
  // Its parapet (if it has one), round the top at its faces: along x on the north (-1) and south (1) faces, on over the
  // corners (and, where the wall turns, on across the end of the parapet along z there, to its inside); and along z on
  // the west (-1) and east (1) faces, stopping against those. Each runs on to the tile's edge where the wall does.
  if (!look.parapet) return made
  const inner = mason.edge - look.parapet.thick
  for (const side of [-1, 1]) {
    if (!(side < 0 ? north : south)) mason.parapet(west ? -0.5 : -mason.edge, east ? 0.5 : mason.edge, false, side, [!west, !east])
    else {
      if (west) mason.parapet(-0.5, -inner, false, side, [false, true])
      if (east) mason.parapet(inner, 0.5, false, side, [true, false])
    }
    if (!(side < 0 ? west : east)) mason.parapet(north ? -0.5 : -inner, south ? 0.5 : inner, true, side, [!north, !south])
    else {
      if (north) mason.parapet(-0.5, -mason.edge, true, side, [false, true])
      if (south) mason.parapet(mason.edge, 0.5, true, side, [true, false])
    }
  }
  return made
}

// A stone wall: grey stones of a size a little less than a third of a tile, in four rough courses (their joints
// wandering, each stone a different grey and set a little differently), in dark mortar, under a cap of paler grey
// stones laid two abreast along it, over a darker lip; and battlements of those paler stones along both faces, a low
// wall of them all the way round with merlons standing up from it (one at the middle of each tile and a third of a tile
// either side of it, so one stands over every corner).
const STONE_WALL_SHADES = [0x8d8f94, 0x7f8287, 0x9a9ca0, 0x868a8f, 0x74777c, 0x939599]
const STONE_WALL: Masonry = {
  courses: 4,
  length: 0.3,
  jitter: 0.4,
  gap: 0.02,
  mortar: 0x55534d,
  sunk: 0.022,
  shade: (block, course, line) => STONE_WALL_SHADES[hashInts(block, course, line, 41) % STONE_WALL_SHADES.length],
  quoin: [0.15, 0.27],
  cap: {
    thick: 0.08,
    over: 0.025,
    lip: 0x6f7277,
    rows: 2,
    length: 0.34,
    jitter: 0.45,
    gap: 0.016,
    shades: [0x9a9da2, 0x8f9297, 0xa5a7ab, 0x94979b, 0x9fa1a5, 0x898c91],
  },
  parapet: { thick: 0.1, base: 0.07, height: 0.2, every: 1 / 3, long: 0.19, color: 0x9c9fa4 },
}
export function stoneWall(mask: number, x = 0, y = 0): THREE.Group {
  return masonryWall(mask, { x, y }, STONE_WALL)
}

// A brick wall: fired bricks (the reds of a stack of them, a few scorched darker), a quarter of a tile long, in nine
// even courses, every other one set half a brick along, in pale mortar, under a cap of bricks laid flat along it, six
// abreast, over a lip of darker brick; no parapet.
const BRICK_WALL_SHADES = [0xc14e2f, 0xc6592d, 0xb5462a, 0xac4020, 0xbb5230, 0x9a3a22]
const BRICK_WALL: Masonry = {
  courses: 9,
  length: 0.25,
  jitter: 0,
  gap: 0.016,
  mortar: 0xb9ab98,
  sunk: 0.01,
  shade: (block, course, line) => BRICK_WALL_SHADES[hashInts(block, course, line, 47) % BRICK_WALL_SHADES.length],
  quoin: [0.125, 0.25],
  cap: { thick: 0.07, over: 0.015, lip: 0x7e2e1c, rows: 6, length: 0.25, jitter: 0, gap: 0.012, shades: BRICK_WALL_SHADES },
}
export function brickWall(mask: number, x = 0, y = 0): THREE.Group {
  return masonryWall(mask, { x, y }, BRICK_WALL)
}

// The stone or brick wall a kind of wall is built as (none for a wooden one, or anything else).
function masonryLook(kind: string | undefined): Masonry | undefined {
  return kind === 'stone-wall' ? STONE_WALL : kind === 'brick-wall' ? BRICK_WALL : undefined
}

// The floors: boards or stones lying just over the ground (so whatever stands on a floor stands on it), in rows across
// x, laid as if over the whole world rather than tile by tile: each row's joints are at its own offset and a little
// uneven, so no two rows line up and no grid shows, and a board or stone is the same (its colour, its height) in every
// tile it crosses. Laid as a floor, where a floor (or a path) is beside it (`mask`, as a fence's: north 1, east 2,
// south 4, west 8) it stops at its tile's edge, meeting the next one's without a seam; on its other sides it reaches
// FLOOR_LIP past its tile, so it covers the ground a wall leaves at the edge of its tile. Laid as a path (`path`), it
// is only PATH_WIDTH wide down the middle of its tile, and out to the edge towards each floor or path beside it.
export const FLOOR_TOP = 0.03
const FLOOR_LIP = 0.125
const PATH_WIDTH = 0.5
// A piece of a tile a floor covers (from its middle): west to east, north to south.
type Patch = { west: number; east: number; north: number; south: number }
function floorPatches(mask: number, path: boolean): Patch[] {
  if (!path)
    return [
      {
        west: mask & 8 ? -0.5 : -0.5 - FLOOR_LIP,
        east: mask & 2 ? 0.5 : 0.5 + FLOOR_LIP,
        north: mask & 1 ? -0.5 : -0.5 - FLOOR_LIP,
        south: mask & 4 ? 0.5 : 0.5 + FLOOR_LIP,
      },
    ]
  const half = PATH_WIDTH / 2
  const patches: Patch[] = [{ west: -half, east: half, north: -half, south: half }]
  if (mask & 1) patches.push({ west: -half, east: half, north: -0.5, south: -half })
  if (mask & 2) patches.push({ west: half, east: 0.5, north: -half, south: half })
  if (mask & 4) patches.push({ west: -half, east: half, north: half, south: 0.5 })
  if (mask & 8) patches.push({ west: -0.5, east: -half, north: -half, south: half })
  return patches
}
type Deck = {
  // How wide a row is (a whole number of rows to a tile), how long a piece is on average and how much that varies
  // (a share of it), and the gap between pieces. Each row's joints are offset by `stagger` (a share of a piece, by
  // the row: the list over and over), or by chance without it.
  row: number
  length: number
  jitter: number
  gap: number
  // The gap between rows, if not `gap` (the camera, looking down from the south, sees less of a gap between rows than
  // along one).
  rowGap?: number
  stagger?: readonly number[]
  // What shows in the gaps; each piece's colour and how high its top is, by its row and its place along it.
  under: number
  color: (row: number, piece: number) => number
  top: (row: number, piece: number) => number
  // Whether each piece is nailed down at its ends.
  nails: boolean
}
function deck(x: number, y: number, mask: number, path: boolean, look: Deck): THREE.Group {
  const made = new THREE.Group()
  for (const patch of floorPatches(mask, path)) lay(made, x, y, patch, look)
  return made
}
// The boards or stones of one piece of a floor (see `deck`).
function lay(made: THREE.Group, x: number, y: number, { west, east, north, south }: Patch, look: Deck): void {
  made.add(part(box(), look.under, [(west + east) / 2, FLOOR_TOP / 2 - 0.004, (north + south) / 2], [east - west, FLOOR_TOP - 0.008, south - north]))
  // The tile's west and east edges, in the world.
  const left = x + 0.5 + west
  const right = x + 0.5 + east
  const rows = Math.round(1 / look.row)
  for (let i = -rows; i <= rows; i++) {
    const rowGap = look.rowGap ?? look.gap
    const from = Math.max(north, (i - 0.5) * look.row + rowGap / 2)
    const to = Math.min(south, (i + 0.5) * look.row - rowGap / 2)
    if (to <= from) continue
    const row = y * rows + i
    const stagger = look.stagger
    const offset = (stagger ? stagger[((row % stagger.length) + stagger.length) % stagger.length] : vary(row, 7, 11)) * look.length
    // Where the joint after piece `k` of this row is, in the world.
    const joint = (k: number): number => (k + 1) * look.length + offset + (vary(k, row, 13) - 0.5) * look.jitter * look.length
    let k = Math.floor((left - offset) / look.length) - 2
    while (joint(k) <= left) k++
    let at = left
    for (;;) {
      const next = Math.min(joint(k), right)
      // The gap at a joint, not at the tile's edge.
      const a = at === left ? at : at + look.gap / 2
      const b = next === right ? next : next - look.gap / 2
      if (b > a) {
        const height = look.top(row, k)
        made.add(part(box(), look.color(row, k), [(a + b) / 2 - x - 0.5, height / 2, (from + to) / 2], [b - a, height, to - from]))
        if (look.nails) {
          const middle = (from + to) / 2
          for (const [end, edge] of [
            [a, at !== left],
            [b, next !== right],
          ] as const) {
            if (!edge) continue
            const u = end - x - 0.5 + (end === a ? 0.03 : -0.03)
            for (const dz of [-0.055, 0.055]) made.add(part(box(), PALETTE.iron, [u, height + 0.001, middle + dz], [0.018, 0.004, 0.018]))
          }
        }
      }
      if (next >= right) break
      at = next
      k++
    }
  }
}

// A wooden floor, after its icon (icons/buildings/building/wood-floor.png): dark planks a quarter of a tile wide and a
// tile long, all alike, each row's joints staggered from the next's, each plank a little different in colour, nailed
// at its ends. (Laid as a path: see `deck`.)
export function woodFloor(x: number, y: number, mask = 0, path = false): THREE.Group {
  return deck(x, y, mask, path, {
    row: 0.25,
    length: 1,
    jitter: 0,
    gap: 0.012,
    stagger: [0.125, 0.625, 0.375, 0.875],
    under: 0x2e1e12,
    color: (row, piece) => new THREE.Color(PALETTE.wood).multiplyScalar(0.68 + vary(piece, row, 5) * 0.2).getHex(),
    top: () => FLOOR_TOP,
    nails: true,
  })
}

// A stone floor, after its icon (icons/buildings/building/stone-floor.png): square stones a third of a tile across, all
// alike, every other row set half a stone along, in dark mortar. (Laid as a path: see `deck`.)
export function stoneFloor(x: number, y: number, mask = 0, path = false): THREE.Group {
  return deck(x, y, mask, path, {
    row: 1 / 3,
    length: 1 / 3,
    jitter: 0,
    gap: 0.025,
    rowGap: 0.045,
    stagger: [0.25, 0.75],
    under: 0x4a4740,
    color: () => PALETTE.stone,
    top: () => FLOOR_TOP,
    nails: false,
  })
}

// A pier, after its icon (icons/buildings/building/pier.png): a deck of palm boards at the ground's level, on posts down
// into the water. It is narrower than its tile, and reaches out to the piers and the land beside it (`mask`: see `pierMask`
// in the shared piers.ts), so a row of them is a jetty, and a block of
// them one wide deck. Its boards run on unbroken from one to the next; every edge has a beam along it, and each open side
// a post under its middle, and one at each corner where two of them meet, with a ring of foam where it goes into the
// water.
export function pier(x: number, y: number, mask = 0): THREE.Group {
  const made = new THREE.Group()
  const half = PIER_WIDTH / 2
  const open = (side: number): boolean => (mask & side) === 0
  // The tile in nine: its middle, a piece out to each side, and one at each corner.
  const cuts = [-0.5, -half, half, 0.5]
  const covered = (column: number, row: number): boolean => {
    if (column < 0 || column > 2 || row < 0 || row > 2) return true
    return pierCovers(mask, column - 1, row - 1)
  }
  const beam = 0.07
  const drop = 0.075
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      if (!covered(column, row)) continue
      const [west, east, north, south] = [cuts[column], cuts[column + 1], cuts[row], cuts[row + 1]]
      lay(made, x, y, { west, east, north, south }, PIER_DECK)
      const rail = (px: number, pz: number, long: number, wide: number): void =>
        void made.add(part(box(), PALM_WOOD.rail, [px, FLOOR_TOP - drop / 2 + 0.004, pz], [long, drop, wide]))
      if (!covered(column, row - 1)) rail((west + east) / 2, north + beam / 2, east - west, beam)
      if (!covered(column, row + 1)) rail((west + east) / 2, south - beam / 2, east - west, beam)
      if (!covered(column - 1, row)) rail(west + beam / 2, (north + south) / 2, beam, south - north)
      if (!covered(column + 1, row)) rail(east - beam / 2, (north + south) / 2, beam, south - north)
    }
  }
  const post = (px: number, pz: number): void => {
    made.add(part(cylinder(7), PALM_WOOD.leg, [px, -0.13, pz], [0.13, 0.3, 0.13]))
    made.add(part(cylinder(9), 0xd3e6f2, [px, PIER_WATER + 0.004, pz], [0.21, 0.006, 0.21]))
  }
  for (const [side, dx, dz] of [
    [1, 0, -1],
    [2, 1, 0],
    [4, 0, 1],
    [8, -1, 0],
  ] as const) {
    if (!open(side)) continue
    post(dx * (half - 0.05), dz * (half - 0.05))
  }
  for (const [a, b, px, pz] of [
    [1, 2, 1, -1],
    [2, 4, 1, 1],
    [4, 8, -1, 1],
    [8, 1, -1, -1],
  ] as const)
    if (open(a) && open(b)) post(px * (half - 0.05), pz * (half - 0.05))
  return made
}
const PIER_WATER = -0.14
const PIER_DECK: Deck = {
  row: 0.2,
  length: 1.6,
  jitter: 0.25,
  gap: 0.014,
  under: PALM_WOOD.seam,
  color: (row, piece) => new THREE.Color(PALM_WOOD.plank).multiplyScalar(0.9 + vary(piece, row, 5) * 0.16).getHex(),
  top: () => FLOOR_TOP,
  nails: true,
}

// The ice door that seals the frost lich's hall: a slab of blue ice filling the doorway, frosted, with dark bars of
// iron frozen into it.
export function iceDoor(): THREE.Group {
  const made = group(part(box(), PALETTE.iceDeep, [0, 0.55, 0], [0.96, 1.1, 0.5]), part(box(), PALETTE.ice, [0, 0.55, 0.01], [0.86, 1.0, 0.52]))
  for (const z of [-0.3, 0, 0.3]) made.add(part(box(), PALETTE.iron, [z, 0.55, 0], [0.06, 1.1, 0.56]))
  made.add(part(box(), PALETTE.iron, [0, 0.95, 0], [0.96, 0.06, 0.56]))
  return made
}

// The pyramid's door (and what seals the way out at the back of the golem's hall): a slab of sandstone filling the
// doorway, carved with bands, a dark sun disc in the middle.
export function sandstoneDoor(): THREE.Group {
  const made = group(part(box(), SANDSTONE.dark, [0, 0.55, 0], [0.96, 1.1, 0.5]), part(box(), SANDSTONE.main, [0, 0.55, 0.01], [0.86, 1.0, 0.52]))
  for (const y of [0.22, 0.88]) made.add(part(box(), SANDSTONE.dark, [0, y, 0], [0.9, 0.06, 0.56]))
  made.add(part(cylinder(10), SANDSTONE.deep, [0, 0.55, 0], [0.3, 0.58, 0.3], [Math.PI / 2, 0, 0]))
  return made
}
