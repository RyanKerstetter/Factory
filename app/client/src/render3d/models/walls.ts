import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { mottled, plank, RAMPS, rowOfStones, tone, type Canvas, type Ramp } from '../brushes.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { painting, PaintedModel, type Fill } from '../painted.ts'
import { BRASS, IRON_BAND, RIVET } from '../stuffs.ts'
import { group } from './parts.ts'

// The walls a player builds (of wood, stone or brick) and the wooden door in them: painted as the ground is, in its size
// of pixel, and built up of blocks that stand out or lie back from one another, each a whole number of pixels as it is
// seen from above. A wall is as thick as what of it stands in the way (`wallBoxes` in fences.ts), a block in the middle
// of its tile and a stretch out to each side it joins (`mask`, as a fence's: north 1, east 2, south 4, west 8). What it is
// built of is laid as if over the whole world, so walls side by side run on unbroken.
//
// Its top is a height at every pixel of it (`Cell`), of the block that pixel is on; blocks show their sides where they
// stand over their neighbours. Its face is only built on its south side: the view looks north and down, so the others
// are never seen (they are there, flat, for the shadow it throws).

// Where a wall is over its tile, across its run, in pixels.
const FROM = 2
const TO = 14
// The patterns are this long, in pixels, going on end to end.
const LONG = 128
const PX = 1 / TILE
// How many rows of pixels a face has for each tile of its height (it is seen at a slant, so fewer than across it).
const ROWS = 11
const rowsOf = (high: number): number => Math.max(1, Math.round(high * ROWS))
const world = (at: number): number => ((at % LONG) + LONG) % LONG

// ---- what they are built of

// Blotched stuff that goes on over and over by where it is in the world.
const SWATCH = 32
// (`rough`: how much of the blotching shows.)
const blotched = (colors: Ramp, salt: number, base = 4, rough = 1): Fill => ({
  show: painting(SWATCH, SWATCH, (on) => {
    for (let y = 0; y < SWATCH; y++) for (let x = 0; x < SWATCH; x++) on.set(x, y, tone(colors, base + rough * mottled(x * 2 + salt * 7, y * 2)))
  }),
})
const woody = (colors: Ramp, salt: number, base: number): Fill => ({
  show: painting(SWATCH, SWATCH, (on) => {
    for (let x = 0; x < SWATCH; x += 4) plank(on, x, 0, SWATCH, 4, colors, salt + x, { upright: true, base, lit: [false, false] })
  }),
})
// (Lighter on top than down their sides, so each block reads as one.)
const STONE = blotched(RAMPS.slate, 1301, 4)
const STONE_TOP = blotched(RAMPS.slate, 1307, 6.2, 0.5)
const STONE_WALK = blotched(RAMPS.slate, 1308, 4.8, 0.6)
const BRICK = blotched(RAMPS.brick, 1302, 3.4, 0.7)
const BRICK_TOP = blotched(RAMPS.brick, 1309, 4.7, 0.5)
const TIMBER = woody(RAMPS.timber, 1303, 5)
const BEAM = woody(RAMPS.timber, 1310, 4)
const POST = woody(RAMPS.timber, 1304, 4)
const CUT = blotched(RAMPS.pale, 1305, 5, 0.6)
const MORTAR = blotched(RAMPS.mortar, 1306, 2)
const plain = (color: number): Fill => ({ show: painting(4, 4, (on) => on.fill(0, 0, 4, 4, color)) })
const SHADE = plain(tone(RAMPS.slate, 2))
const HOLLOW = plain(tone(RAMPS.timber, 0))
const BEAM_EDGE = plain(tone(RAMPS.timber, 2.6))

// A stuff at a pixel of the world, a block of it a little lighter or darker than the next.
const at = (fill: Fill, x: number, y: number, tint?: number): Fill => ({ ...fill, from: [world(x) % SWATCH, world(y) % SWATCH], tint: tint ?? fill.tint })
const TINTS = [0xffffff, 0xf0f0f4, 0xe0e1e8, 0xd2d3dc]
const tintOf = (k: number, salt: number): number => TINTS[Math.floor(tiledChance(k, salt, 1311) * TINTS.length)]

// A row of blocks along a wall, for every pixel of LONG: which block it is on, and where that starts and ends.
type Row = ReadonlyArray<{ k: number; start: number; end: number }>
function rowOf(salt: number, shortest: number, longest: number): Row {
  const row: Array<{ k: number; start: number; end: number }> = []
  for (const [k, { start, length }] of rowOfStones(LONG, salt, shortest, longest).entries())
    for (let n = 0; n < length; n++) row.push({ k, start, end: start + length })
  return row
}

// ---- the tops

// The block a pixel of a wall's top is on (`id`), how high that is and what it is of (its top, and its sides); and at the wall's outside, how far
// back from its edge it stops (`back`, pixels), and how far down it reaches (`foot`).
type Cell = { id: number; high: number; fill: Fill; side?: Fill; back?: number; foot?: number }
// Where a pixel is on a wall: how far from its edge; whether by a corner of it; the way the wall runs there; which side's
// edge it is by (0 north, 1 east, 2 south, 3 west); how far the wall goes on from it across and down, the shorter way (9:
// or more); and where it is on the tile, and in the world.
type Spot = { across: number; down: number; edge: number; corner: boolean; runs: boolean; side: number; x: number; y: number; wx: number; wy: number }

// Whether a pixel is on the wall, on a wall of a shape (or on past its tile's edge, where it goes on).
function onWall(mask: number, x: number, y: number): boolean {
  const [across, down] = [x >= FROM && x < TO, y >= FROM && y < TO]
  if (across && down) return true
  if (across) return (mask & (y < FROM ? 1 : 4)) !== 0
  return down && (mask & (x < FROM ? 8 : 2)) !== 0
}
// Every pixel of a tile with a wall of a shape on it, and of the ones all round it.
const WIDE = TILE + 2
const spotsOf = new Map<number, ReadonlyArray<Omit<Spot, 'wx' | 'wy' | 'corner'> | undefined>>()
function spots(mask: number): NonNullable<ReturnType<typeof spotsOf.get>> {
  let made = spotsOf.get(mask)
  if (made) return made
  made = Array.from({ length: WIDE * WIDE }, (_, k) => {
    const [x, y] = [(k % WIDE) - 1, Math.floor(k / WIDE) - 1]
    if (!onWall(mask, x, y)) return undefined
    let edge = 9
    for (let dy = -6; dy <= 6; dy++)
      for (let dx = -6; dx <= 6; dx++) if (!onWall(mask, x + dx, y + dy)) edge = Math.min(edge, Math.max(Math.abs(dx), Math.abs(dy)) - 1)
    const straight = (dx: number, dy: number): number => {
      let far = 0
      while (far < 9 && onWall(mask, x + dx * (far + 1), y + dy * (far + 1))) far++
      return far
    }
    const [across, down] = [Math.min(straight(-1, 0), straight(1, 0)), Math.min(straight(0, -1), straight(0, 1))]
    const runs = edge < 5 ? down <= across : (mask & 10) !== 0 || (mask & 5) === 0
    return { edge, across, down, runs, side: runs ? (y < TILE / 2 ? 0 : 2) : x < TILE / 2 ? 3 : 1, x, y }
  })
  spotsOf.set(mask, made)
  return made
}

type TopOf = (spot: Spot) => Cell
// Builds a wall's top over a part of its tile (from `left`, `top` to `right`, `bottom`, in pixels), the edge `deep`
// pixels of it a row of blocks.
function layTop(made: PaintedModel, mask: number, x: number, y: number, deep: number, topOf: TopOf, [left, top, right, bottom] = [0, 0, TILE, TILE]): void {
  const table = spots(mask)
  const cells = new Array<Cell | undefined>(WIDE * WIDE)
  for (let k = 0; k < cells.length; k++) {
    const spot = table[k]
    if (!spot || spot.x < left - 1 || spot.y < top - 1 || spot.x > right || spot.y > bottom) continue
    // (Beyond the part there is nothing, unless the wall goes on past its tile there.)
    if ((left > 0 && spot.x < left) || (right < TILE && spot.x >= right) || (top > 0 && spot.y < top) || (bottom < TILE && spot.y >= bottom)) continue
    cells[k] = topOf({ ...spot, corner: spot.edge < deep && spot.across < deep === spot.down < deep, wx: x * TILE + spot.x, wy: y * TILE + spot.y })
  }
  const cellAt = (px: number, py: number): Cell | undefined => cells[(py + 1) * WIDE + px + 1]
  const done = new Uint8Array(WIDE * WIDE)
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      const cell = cellAt(px, py)
      if (!cell || done[py * WIDE + px]) continue
      // The biggest piece of its block from here.
      const same = (qx: number, qy: number): boolean => cellAt(qx, qy)?.id === cell.id && !done[qy * WIDE + qx]
      let [endX, endY] = [px + 1, py + 1]
      while (endX < right && same(endX, py)) endX++
      const whole = (qy: number): boolean => {
        for (let qx = px; qx < endX; qx++) if (!same(qx, qy)) return false
        return true
      }
      while (endY < bottom && whole(endY)) endY++
      for (let qy = py; qy < endY; qy++) for (let qx = px; qx < endX; qx++) done[qy * WIDE + qx] = 1
      layBlock(made, cell, x, y, [px, py, endX, endY], cellAt)
    }
  }
}
function layBlock(
  made: PaintedModel,
  cell: Cell,
  x: number,
  y: number,
  [px, py, endX, endY]: readonly [number, number, number, number],
  cellAt: (px: number, py: number) => Cell | undefined,
): void {
  const [middleX, middleY] = [(px + endX) >> 1, (py + endY) >> 1]
  const beside = [cellAt(px - 1, middleY), cellAt(middleX, py - 1), cellAt(endX, middleY), cellAt(middleX, endY)]
  const [west, north, east, south] = beside.map((next) => (next ? 0 : (cell.back ?? 0) * PX))
  const [x0, z0, x1, z1] = [px * PX - 0.5 + west, py * PX - 0.5 + north, endX * PX - 0.5 - east, endY * PX - 0.5 - south]
  const h = cell.high
  const fill = at(cell.fill, x * TILE + px, y * TILE + py, cell.fill.tint as number | undefined)
  const [lw, ln, le, ls] = beside.map((next) => next?.id !== cell.id)
  made.quad(
    [
      [x0, h, z0],
      [x1, h, z0],
      [x1, h, z1],
      [x0, h, z1],
    ],
    endX - px,
    endY - py,
    fill,
    [lw, ln, le, ls],
  )
  // Its sides, down to what is beside it.
  const down = (next: Cell | undefined): number => (next ? next.high : (cell.foot ?? 0))
  for (let from = px; from < endX;) {
    // (Where it goes on into the next tile, down out of sight: the wall there may be of another kind, and lower.)
    const low = endY === TILE ? 0.5 : down(cellAt(from, endY))
    let to = from + 1
    while (to < endX && (endY === TILE || down(cellAt(to, endY)) === low)) to++
    if (low < h - 0.001) {
      const [a, b] = [from === px ? x0 : from * PX - 0.5, to === endX ? x1 : to * PX - 0.5]
      made.quad(
        [
          [a, h, z1],
          [b, h, z1],
          [b, low, z1],
          [a, low, z1],
        ],
        to - from,
        rowsOf(h - low),
        at(cell.side ?? cell.fill, x * TILE + from, y * TILE + endY, (cell.side ?? cell.fill).tint as number | undefined),
        [from === px && lw, false, to === endX && le, false],
      )
    }
    from = to
  }
  // (Those to the east and west only throw a shadow.)
  for (const [side, next] of [
    [x0, beside[0]],
    [x1, beside[2]],
  ] as const) {
    const low = down(next)
    if (low > h - 0.05) continue
    const [a, b] = side === x0 ? [z0, z1] : [z1, z0]
    made.quad(
      [
        [side, h, a],
        [side, h, b],
        [side, low, b],
        [side, low, a],
      ],
      endY - py,
      rowsOf(h - low),
      fill,
    )
  }
}

// ---- the faces

// A stretch of a wall's south face: from and to (pixels of its tile), whether each of those is an end of the wall (not
// where it goes on, or meets a stretch of it coming south), and the tile's place in the world.
type Run = { from: number; to: number; ends: readonly [boolean, boolean]; x: number }
const SOUTH = TO * PX - 0.5

// A block on a face: from `a` to `b` along it (pixels), from `low` to `high`, its front `back` pixels in from the wall's
// edge; its top shown as far in as `deep`. `cut`: whether each of its ends is only where the tile's edge cuts it.
function faceBlock(
  made: PaintedModel,
  x: number,
  [a, b]: readonly [number, number],
  [low, high]: readonly [number, number],
  back: number,
  deep: number,
  fill: Fill,
  cut: readonly [boolean, boolean] = [false, false],
  under = true,
): void {
  if (b <= a) return
  const [x0, x1, z, inside] = [a * PX - 0.5, b * PX - 0.5, SOUTH - back * PX, SOUTH - deep * PX]
  const on = (y: number): Fill => (fill.fit ? fill : { ...fill, from: [world(x * TILE + a) % fill.show.width, (fill.from?.[1] ?? 0) + y] })
  made.quad(
    [
      [x0, high, z],
      [x1, high, z],
      [x1, low, z],
      [x0, low, z],
    ],
    b - a,
    rowsOf(high - low),
    on(1),
    [!cut[0], deep <= back, !cut[1], under],
  )
  if (deep > back)
    made.quad(
      [
        [x0, high, inside],
        [x1, high, inside],
        [x1, high, z],
        [x0, high, z],
      ],
      b - a,
      Math.max(1, Math.round(deep - back)),
      on(0),
      [!cut[0], true, !cut[1], false],
    )
}
// The blocks of a row that a run is laid with: each from, to, which it is, and which of its ends the run cuts.
function blocksOn({ from, to, x, ends }: Run, row: Row): Array<{ a: number; b: number; k: number; cut: [boolean, boolean] }> {
  const found: Array<{ a: number; b: number; k: number; cut: [boolean, boolean] }> = []
  for (let a = from; a < to;) {
    const along = world(x * TILE + a)
    const { k, start, end } = row[along]
    const b = Math.min(to, a + end - along)
    found.push({ a, b, k, cut: [along !== start && !(a === from && ends[0]), b < a + end - along && !(b === to && ends[1])] })
    a = b
  }
  return found
}

// ---- wood

// Upright boards along each edge, no two quite level or in line, a stout post at each corner; and inside them, a
// little lower, a beam along the wall. Its face: the boards, a sill along their foot and a rail nailed across them.
const BOARD_ROWS = [0, 1, 2, 3].map((side) => rowOf(1321 + side, 3, 5))
const BOARDS_DEEP = 2
const POST_DEEP = 3
const boardHigh = (k: number, side: number): number => 0.86 + 0.04 * Math.floor(tiledChance(k, side, 1326) * 4)
const boardBack = (k: number, side: number): number => 0.5 + 0.5 * Math.floor(tiledChance(k, side, 1327) * 3)
const POST_HIGH = 1.06
const isPost = (mask: number, x: number, y: number): boolean => {
  const [west, east, north, south] = [x < FROM + POST_DEEP, x >= TO - POST_DEEP, y < FROM + POST_DEEP, y >= TO - POST_DEEP]
  return x >= FROM && x < TO && y >= FROM && y < TO && ((west && !(mask & 8)) || (east && !(mask & 2))) && ((north && !(mask & 1)) || (south && !(mask & 4)))
}
const woodTop =
  (mask: number): TopOf =>
  ({ edge, side, runs, x, y, wx, wy }) => {
    if (isPost(mask, x, y)) return { id: 8000 + (x < 8 ? 0 : 1) + (y < 8 ? 0 : 2), high: POST_HIGH, fill: { ...CUT, tint: 0xd9c3a4 }, side: POST, foot: 0 }
    if (edge < BOARDS_DEEP) {
      const { k } = BOARD_ROWS[side][world(runs ? wx : wy)]
      return {
        id: side * 1000 + k,
        high: boardHigh(k, side),
        fill: { ...CUT, tint: tintOf(k, side) },
        side: TIMBER,
        back: side === 2 ? boardBack(k, side) : boardBack(k, side) / 3,
        foot: side === 2 ? 9 : 0,
      }
    }
    // (A seam between them, no deeper than the beam: a gap there is black along the walls that run away from the view.)
    if (edge === BOARDS_DEEP) return { id: 9000, high: 0.79, fill: BEAM_EDGE }
    return { id: 9001, high: 0.8, fill: BEAM }
  }
const SILL = 0.1
const RAIL = [0.44, 0.58] as const
const rail: Fill = {
  show: painting(LONG, 4, (on) => {
    plank(on, 0, 0, LONG, 4, RAMPS.timber, 1328, { base: 5, lit: [false, false] })
    // (A nail in each board it crosses.)
    for (const { start, length } of rowOfStones(LONG, 1323, 3, 5)) on.set(start + (length >> 1), 1, tone(RAMPS.iron, 6))
  }),
}
function woodFace(made: PaintedModel, run: Run): void {
  const { x, ends } = run
  const [from, to] = [run.from + (ends[0] ? POST_DEEP : 0), run.to - (ends[1] ? POST_DEEP : 0)]
  for (const { a, b, k, cut } of blocksOn({ ...run, from, to }, BOARD_ROWS[2]))
    faceBlock(made, x, [a, b], [SILL, boardHigh(k, 2)], boardBack(k, 2), 0, { ...TIMBER, tint: tintOf(k, 2) }, cut, false)
  const on = [!ends[0], !ends[1]] as const
  faceBlock(made, x, [from, to], RAIL, 0.1, 1.5, rail, on)
  faceBlock(made, x, [from, to], [0, SILL], 0, 1.5, { ...POST, tint: 0xb0aab0 }, on)
  for (const [end, a] of [
    [ends[0], run.from],
    [ends[1], run.to - POST_DEEP],
  ] as const)
    if (end) faceBlock(made, x, [a, a + POST_DEEP], [0, POST_HIGH], 0, 0, POST)
}

// ---- stone

// Cut stones along each edge, and standing up from them a battlement at each quarter of the tile, no two quite as wide or
// as high, some worn down; between them, lower, a walk of flagstones of all lengths. Its face: two courses of rough stones, none set as deep as the next, in dark mortar, between a
// footing and the stones of the top, all of them flush with one another or a little behind.
const STONES_DEEP = 3
const COPING_FOOT = 0.74
const COURSES = [
  { low: 0.12, high: 0.4, row: rowOf(1336, 7, 12) },
  { low: 0.43, high: COPING_FOOT, row: rowOf(1337, 6, 10) },
] as const
const FLAGS = rowOf(1340, 4, 9)
// (`late`, `on`: how much later than its place it starts, and how much further on it ends.)
const inBattlement = (at: number, late = 0, on = 0): boolean => (at >= FROM + late && at < FROM + 4 + on) || (at >= TO - 4 + late && at < TO + on)
const stoneTop: TopOf = ({ edge, corner, side, runs, across, down, x, y, wx, wy }) => {
  const own = (wx >> 3) * 5 + (wy >> 3)
  // (Only along a wall: at its ends and corners they stand square.)
  const [late, on] = [Math.floor(tiledChance(own, 3, 1338) * 2), Math.floor(tiledChance(own, 4, 1338) * 2)]
  const [alongX, alongY] = [across >= 6 && down < 6, down >= 6 && across < 6]
  if (edge < 4 && inBattlement(x, alongX ? late : 0, alongX ? on : 0) && inBattlement(y, alongY ? late : 0, alongY ? on : 0)) {
    const which = (x < 8 ? 0 : 1) + (y < 8 ? 0 : 2)
    const worn = tiledChance(own, 5, 1338) < 0.2
    return {
      id: 7000 + which,
      high: worn ? 0.99 : 1.04 + 0.03 * Math.floor(tiledChance(own, 1, 1338) * 4),
      fill: { ...STONE_TOP, tint: tintOf(own, 2) },
      side: { ...STONE, tint: tintOf(own, 2) },
      foot: COPING_FOOT,
    }
  }
  if (edge < STONES_DEEP && !corner) {
    // (One between each two battlements.)
    const k = world((runs ? wx : wy) + 2) >> 3
    return {
      id: side * 1000 + k,
      high: 0.9 + 0.02 * Math.floor(tiledChance(k, side, 1339) * 3),
      fill: { ...STONE_TOP, tint: tintOf(k, side) },
      side: STONE,
      foot: COPING_FOOT,
    }
  }
  if (edge < STONES_DEEP) return { id: 7100, high: 0.94, fill: STONE_TOP, side: STONE, foot: COPING_FOOT }
  const { k } = FLAGS[world(runs ? wx : wy)]
  return { id: 7200 + k, high: 0.86 + 0.015 * Math.floor(tiledChance(k, 2, 1340) * 3), fill: { ...STONE_WALK, tint: tintOf(k, 1340) } }
}
function stoneFace(made: PaintedModel, run: Run): void {
  const { x, ends } = run
  for (const [c, { low, high, row }] of COURSES.entries()) {
    // (A cornerstone at each end of the wall, long and short in turn, standing out from the rest.)
    const quoin = c === 0 ? 6 : 4
    const [from, to] = [run.from + (ends[0] ? quoin : 0), run.to - (ends[1] ? quoin : 0)]
    for (const { a, b, k, cut } of blocksOn({ ...run, from, to }, row)) {
      const back = 0.25 * Math.floor(tiledChance(k, c, 1341) * 3)
      // (A joint of mortar after each.)
      faceBlock(made, x, [a, cut[1] ? b : b - 0.6], [low, high], back, 2.4, { ...STONE, from: [0, c * 9 + k], tint: tintOf(k, c + 4) }, cut)
    }
    if (ends[0]) faceBlock(made, x, [run.from, run.from + quoin - 0.6], [low, high], 0, 2.4, { ...STONE, from: [0, c * 7] })
    if (ends[1]) faceBlock(made, x, [run.to - quoin, run.to], [low, high], 0, 2.4, { ...STONE, from: [0, c * 5] })
  }
  faceBlock(made, x, [run.from, run.to], [0, 0.09], 0, 2.4, { ...STONE, tint: 0x9a99a6 }, [!ends[0], !ends[1]])
}

// ---- brick

// Bricks on edge across the wall along each side of it, and a row of them laid along its middle, standing over those.
// Its face: a footing, bricks in mortar set back between brick piers, and under the top a row of brick ends standing out.
const BRICKS_DEEP = 4
const brickTop: TopOf = ({ edge, corner, side, runs, x, y, wx, wy }) => {
  const along = world(runs ? wx : wy)
  if (edge < BRICKS_DEEP && corner) {
    const which = (x < 8 ? 0 : 1) + (y < 8 ? 0 : 2)
    return { id: 7000 + which, high: 0.99, fill: BRICK_TOP, side: BRICK, foot: BRICK_FOOT }
  }
  if (edge < BRICKS_DEEP) {
    const k = along >> 2
    return {
      id: side * 1000 + k,
      high: 0.9 + 0.018 * Math.floor(tiledChance(k, side, 1351) * 3),
      fill: { ...BRICK_TOP, tint: tintOf(k, side + 9) },
      side: BRICK,
      foot: BRICK_FOOT,
    }
  }
  const k = Math.floor(along / 8)
  return { id: 5000 + k, high: 1, fill: { ...BRICK_TOP, tint: tintOf(k, 14) }, side: BRICK }
}
const BRICK_FOOT = 0.76
const PANEL = [0.12, 0.66] as const
const brickPanel: Fill = {
  show: painting(LONG, 9, (on) => {
    const { brick, mortar } = RAMPS
    on.fill(0, 0, LONG, 9, tone(mortar, 2))
    for (let c = 0; c < 3; c++) layCourse(on, c * 3, 2, brick, 1352 + c, c === 0 ? 3 : 4 - (c >> 1))
  }),
  fit: 'down',
}
function layCourse(on: Canvas, y: number, deep: number, colors: Ramp, salt: number, base: number): void {
  for (const [k, { start, length }] of rowOfStones(LONG, salt, 6, 8).entries()) {
    const own = tiledChance(k, 2, salt)
    for (let x = start; x < start + length - 1; x++)
      for (let row = 0; row < deep; row++)
        on.set(
          x,
          y + row,
          tone(colors, base + (own > 0.6 ? 1 : own < 0.2 ? -1 : 0) + (row === 0 ? 1 : 0) + (x === start ? 1 : 0) + Math.min(0, mottled(x, y * 3 + salt))),
        )
  }
}
function brickFace(made: PaintedModel, run: Run): void {
  const { x, ends } = run
  const on = [!ends[0], !ends[1]] as const
  const pier = 4
  const [from, to] = [run.from + (ends[0] ? pier : 0), run.to - (ends[1] ? pier : 0)]
  if (to > from) {
    const [x0, x1, z] = [from * PX - 0.5, to * PX - 0.5, SOUTH - 1.6 * PX]
    made.quad(
      [
        [x0, PANEL[1], z],
        [x1, PANEL[1], z],
        [x1, PANEL[0], z],
        [x0, PANEL[0], z],
      ],
      to - from,
      9,
      { ...brickPanel, from: [world(x * TILE + from), 0] },
    )
    // The ends of bricks under its top, every other one of them out.
    faceBlock(made, x, [from, to], [PANEL[1], BRICK_FOOT], 1.4, 1.4, { ...BRICK, tint: 0x9a8890 }, on)
    for (let a = from; a < to; a++) {
      const along = world(x * TILE + a) % 6
      if (along >= 3 || (a > from && along > 0)) continue
      faceBlock(made, x, [a, Math.min(to, a + 3 - along)], [PANEL[1], BRICK_FOOT], 0.3, 1.6, { ...BRICK, tint: tintOf(a, 15) })
    }
  }
  for (const [end, a] of [
    [ends[0], run.from],
    [ends[1], run.to - pier],
  ] as const)
    if (end)
      for (const [k, low] of [0.12, 0.33, 0.55].entries())
        faceBlock(made, x, [a, a + pier], [low, low + 0.2], k % 2 ? 0.5 : 0.1, 1.6, { ...BRICK, from: [0, k * 5], tint: tintOf(k + a, 16) })
  faceBlock(made, x, [run.from, run.to], [0, 0.11], 0, 1.8, { ...BRICK, tint: 0xb39aa0 }, on)
}

// ---- the walls

// What a wall is built as: its top, its face; and what is behind them (`core`: how high, and of what; `edge`: where it
// shows past the uneven blocks of its top, from above).
type WallLook = {
  deep: number
  top: (mask: number) => TopOf
  face: (made: PaintedModel, run: Run) => void
  core: { high: number; back: number; fill: Fill; edge?: Fill }
}
const WOOD: WallLook = { deep: BOARDS_DEEP, top: woodTop, face: woodFace, core: { high: 0.6, back: 1.8, fill: HOLLOW, edge: BEAM_EDGE } }
const STONEWORK: WallLook = { deep: STONES_DEEP, top: () => stoneTop, face: stoneFace, core: { high: COPING_FOOT, back: 1.2, fill: SHADE } }
const BRICKWORK: WallLook = { deep: BRICKS_DEEP, top: () => brickTop, face: brickFace, core: { high: BRICK_FOOT, back: 1.7, fill: MORTAR } }

// What is inside a wall over some of its tile: seen in the joints of its face, and under its top's uneven edge; flat on
// the sides `sides` has (as a mask).
function layCore(made: PaintedModel, { core }: WallLook, [left, top, right, bottom]: readonly number[], sides: number): void {
  const [x0, x1, z0, z1] = [left * PX - 0.5, right * PX - 0.5, top * PX - 0.5, bottom * PX - 0.5 - (sides & 4 ? core.back * PX : 0)]
  const h = core.high
  const size = [((x1 - x0 + z1 - z0) / 2) * TILE, h * TILE, (z1 - z0) * TILE] as const
  const faces: Array<[number, [readonly number[], readonly number[], readonly number[], readonly number[]]]> = [
    [
      16,
      [
        [x0, h, z0],
        [x1, h, z0],
        [x1, h, z1],
        [x0, h, z1],
      ],
    ],
    [
      1,
      [
        [x1, h, z0],
        [x0, h, z0],
        [x0, 0, z0],
        [x1, 0, z0],
      ],
    ],
    [
      2,
      [
        [x1, h, z1],
        [x1, h, z0],
        [x1, 0, z0],
        [x1, 0, z1],
      ],
    ],
    [
      4,
      [
        [x0, h, z1],
        [x1, h, z1],
        [x1, 0, z1],
        [x0, 0, z1],
      ],
    ],
    [
      8,
      [
        [x0, h, z0],
        [x0, h, z1],
        [x0, 0, z1],
        [x0, 0, z0],
      ],
    ],
  ]
  for (const [side, corners] of faces)
    if (side === 16 || sides & side) made.quad(corners as never, size[0], size[1], side === 4 ? core.fill : (core.edge ?? core.fill))
}

function wall(look: WallLook, mask: number, x: number, y: number): THREE.Group {
  const made = new PaintedModel()
  const has = (side: number): boolean => (mask & side) !== 0
  layCore(made, look, [FROM, FROM, TO, TO], 15 & ~mask)
  if (has(1)) layCore(made, look, [FROM, 0, TO, FROM], 10)
  if (has(2)) layCore(made, look, [TO, FROM, TILE, TO], 5)
  if (has(4)) layCore(made, look, [FROM, TO, TO, TILE], 10)
  if (has(8)) layCore(made, look, [0, FROM, FROM, TO], 5)
  layTop(made, mask, x, y, look.deep, look.top(mask))
  // Its face: right across it, or either side of a stretch coming south.
  if (!has(4)) look.face(made, { from: has(8) ? 0 : FROM, to: has(2) ? TILE : TO, ends: [!has(8), !has(2)], x })
  else {
    if (has(8)) look.face(made, { from: 0, to: FROM, ends: [false, false], x })
    if (has(2)) look.face(made, { from: TO, to: TILE, ends: [false, false], x })
  }
  return group(made.mesh())
}
export const woodWall = (mask: number, x = 0, y = 0): THREE.Group => wall(WOOD, mask, x, y)
export const stoneWall = (mask: number, x = 0, y = 0): THREE.Group => wall(STONEWORK, mask, x, y)
export const brickWall = (mask: number, x = 0, y = 0): THREE.Group => wall(BRICKWORK, mask, x, y)

// ---- the door

// The door's face: upright planks, a batten across them near the top and the foot, hinges and a ring.
const DOOR_ROWS = 14
const doorFace = painting(TO - FROM, DOOR_ROWS, (on) => {
  const { oak, bark, brass } = RAMPS
  for (let k = 0; k < 4; k++) {
    plank(on, k * 3, 0, DOOR_ROWS, 3, oak, 881 + k, { upright: true, base: 4 + (k & 1), lit: [false, true] })
    for (let y = 0; y < DOOR_ROWS; y++) if (k > 0) on.set(k * 3, y, tone(oak, 1))
  }
  for (const y of [2, 10]) {
    plank(on, 0, y, 12, 2, bark, 885 + y, { base: 4 })
    for (let x = 0; x < 12; x++) on.set(x, y + 2, tone(oak, 2))
  }
  on.stamp(8, 5, ['.bb.', 'b..b', 'd..d', '.dd.'], { b: tone(brass, 6), d: tone(brass, 3) })
})
const planks = painting(16, 4, (on) => plank(on, 0, 0, 16, 4, RAMPS.oak, 890, { base: 6 }))

// A post at one side of a doorway, right through the wall, `wide` pixels of it along the wall: of wood, or of the wall's
// own stones or bricks, one on another, each other one standing out a little.
function jamb(made: PaintedModel, look: WallLook, [x0, x1]: readonly [number, number], across: boolean, salt: number): void {
  const thick = TO - FROM
  const put = (low: number, high: number, out: number, fill: Fill): void => {
    const [middle, wide, deep] = [((x0 + x1) / 2) * PX - 0.5, (x1 - x0) * PX, (thick + out) * PX]
    made.box([across ? middle : 0, (low + high) / 2, across ? 0 : middle], [across ? wide : deep, high - low, across ? deep : wide], fill, {
      grain: 'y',
      ends: look === WOOD ? { ...CUT, tint: 0xd9c3a4 } : fill,
    })
  }
  if (look === WOOD) return put(0, POST_HIGH, 0, POST)
  const fill = look === STONEWORK ? STONE : BRICK
  const count = look === STONEWORK ? 4 : 5
  const high = 1.04 / count
  for (let k = 0; k < count; k++)
    put(k * high, (k + 1) * high, k % 2 ? -0.8 : 0, { ...fill, from: [k * 5, k * 7], tint: k === count - 1 ? 0xffffff : tintOf(k + salt, 17) })
}

// A wooden door, after its icon (icons/buildings/building/wood-door.png), hung across x (`across`) or z and swung open
// like a gate's leaf, in a doorway between two posts, each of the wall on that side of it (`frame`: the kind of wall on
// its west or north side, then on its east or south; wood beside anything else), over a threshold the length of it.
// Nothing runs across over the doorway: it is open to the sky.
export function woodDoor(across: boolean, open: boolean, frame: readonly string[] = [], x = 0, y = 0): THREE.Group {
  const sides = new PaintedModel()
  const lookOf = (kind: string | undefined): WallLook => (kind === 'stone-wall' ? STONEWORK : kind === 'brick-wall' ? BRICKWORK : WOOD)
  jamb(sides, lookOf(frame[0]), [0, FROM], across, x + y)
  jamb(sides, lookOf(frame[1]), [TO, TILE], across, x + y + 9)
  const [width, height, thick] = [(TO - FROM) / TILE, DOOR_ROWS / TILE, 0.075]
  sides.box([0, SILL_HIGH / 2, 0], [width, SILL_HIGH, width], { top: { ...TIMBER, tint: 0xd8d2cc }, south: POST }, { grain: across ? 'z' : 'x' })
  const door = new PaintedModel().box(
    [width / 2, height / 2, 0],
    [width, height, thick],
    { south: { show: doorFace, fit: true }, north: { show: doorFace, fit: true }, top: { show: planks }, east: { show: planks }, west: { show: planks } },
    { edges: [true, false, true, false] },
  )
  // The battens standing out from it, and the iron hinges over them at the side it hangs from.
  for (const side of [-1, 1]) {
    for (const row of [2, 10]) {
      const middle = height - (row + 1) * PX
      door.box([width / 2, middle, side * (thick / 2 + 0.3 * PX)], [width, 2 * PX, 0.6 * PX], { ...POST, from: [row, 3] })
      door.box([2 * PX, middle, side * (thick / 2 + 0.7 * PX)], [4 * PX, 1.4 * PX, 0.6 * PX], IRON_BAND)
      door.box([3 * PX, middle, side * (thick / 2 + 1.1 * PX)], [0.8 * PX, 0.8 * PX, 0.4 * PX], RIVET, { edges: false })
    }
    // (The ring.)
    door.box([10 * PX, height - 7 * PX, side * (thick / 2 + 0.4 * PX)], [2 * PX, 2 * PX, 0.8 * PX], BRASS)
  }
  const leaf = door.mesh()
  leaf.position.set(across ? -width / 2 : 0, SILL_HIGH, across ? 0 : -width / 2)
  leaf.rotation.y = (across ? 0 : -Math.PI / 2) + (open ? -Math.PI / 2 : 0)
  return group(sides.mesh(), leaf)
}
// How high a doorway's threshold is: just over a floor.
const SILL_HIGH = 0.045
