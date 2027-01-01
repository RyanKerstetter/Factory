import * as THREE from 'three'
import { PIER_WIDTH, pierCovers, tiledChance } from '@factory/shared'
import { Canvas, plank, RAMPS, rowOfStones, stoneBlock, tone, type Ramp } from '../brushes.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { painting, PaintedModel, type Painting } from '../painted.ts'
import { group } from './parts.ts'

// The floors and the piers, painted in the ground's size of pixel, lying just over the ground (so whatever stands on a
// floor stands on it). A floor's picture is laid as if over the whole world rather than tile by tile, so its boards or
// stones run on from one tile to the next and no grid shows. Laid as a floor, where a floor (or a path) is beside it
// (`mask`, as a fence's: north 1, east 2, south 4, west 8) it stops at its tile's edge, meeting the next one's; on its
// other sides it reaches FLOOR_LIP past its tile, so it covers the ground a wall leaves at the edge of its tile. Laid as
// a path (`path`), it is only PATH_WIDTH wide down the middle of its tile, and out to the edge towards each floor or path
// beside it.
export const FLOOR_TOP = 0.03
const FLOOR_LIP = 2 / TILE
const PATH_WIDTH = 0.5

// A floor's picture: so many pixels across and down, going on side by side with itself.
const [WIDE, DEEP] = [128, 64]

// Boards 4 pixels wide (the last the gap to the next) and `long`, each row's ends set along from the next's, nailed down
// at both.
function boards(on: Canvas, colors: Ramp, long: number, salt: number, base: number, gap = 0): void {
  const starts = [2, 10, 6, 13]
  for (let row = 0; row < DEEP / 4; row++) {
    for (let k = 0; k < WIDE / long; k++) {
      const start = k * long + ((starts[row % 4] * long) >> 4)
      // (One over the picture's edge is drawn at both of its sides.)
      for (const x of [start, start - WIDE]) {
        plank(on, x, row * 4, long - 1, 3, colors, salt + row * 31 + k, { base })
        on.fill(x, row * 4 + 3, long, 1, tone(colors, gap))
        on.fill(x + long - 1, row * 4, 1, 4, tone(colors, gap))
        for (const nail of [x + 1, x + long - 3]) on.set(nail, row * 4 + 1, tone(colors, base - 3))
      }
    }
  }
}
const oakBoards = painting(WIDE, DEEP, (on) => boards(on, RAMPS.floorboard, 16, 901, 4, 1))
const palmBoards = painting(WIDE, DEEP, (on) => boards(on, RAMPS.palm, 32, 921, 4))
// Cut stones in rows, no two rows' joints in line, some of them cracked.
const flagstones = painting(WIDE, DEEP, (on) => {
  const { flag } = RAMPS
  on.fill(0, 0, WIDE, DEEP, tone(flag, 0))
  for (let row = 0; row < DEEP / 8; row++) {
    for (const [k, { start, length }] of rowOfStones(WIDE, 941 + row, 7, 12).entries()) {
      const salt = 941 + row * 17 + k
      stoneBlock(on, start, row * 8, length - 1, 7, flag, salt, 4)
      if (tiledChance(salt, 1, 943) < 0.8) continue
      const way = tiledChance(salt, 9, 943) > 0.5 ? 1 : -1
      let x = start + 2 + Math.floor(tiledChance(salt, 2, 943) * (length - 5))
      for (let y = 1; y < 6; y++) {
        on.set(x, row * 8 + y, tone(flag, 2))
        on.set(x + 1, row * 8 + y, tone(flag, 6))
        if (tiledChance(salt, y + 3, 943) > 0.5) x += way
      }
    }
  }
})

// A piece of a tile a floor covers (from its middle): west to east, north to south; and which of its sides are its edge
// (as a mask).
type Patch = { west: number; east: number; north: number; south: number; open: number }
function floorPatches(mask: number, path: boolean): Patch[] {
  const open = 15 & ~mask
  const lip = (side: number): number => 0.5 + (open & side ? FLOOR_LIP : 0)
  if (!path) return [{ west: -lip(8), east: lip(2), north: -lip(1), south: lip(4), open }]
  const half = PATH_WIDTH / 2
  const patches: Patch[] = [{ west: -half, east: half, north: -half, south: half, open }]
  if (mask & 1) patches.push({ west: -half, east: half, north: -0.5, south: -half, open: 10 })
  if (mask & 2) patches.push({ west: half, east: 0.5, north: -half, south: half, open: 5 })
  if (mask & 4) patches.push({ west: -half, east: half, north: half, south: 0.5, open: 10 })
  if (mask & 8) patches.push({ west: -0.5, east: -half, north: -half, south: half, open: 5 })
  return patches
}

// Lays a piece of a floor: its top, and its face towards the view where that is its edge.
function lay(made: PaintedModel, x: number, y: number, { west, east, north, south, open }: Patch, show: Painting, outlined = true, h = FLOOR_TOP): void {
  const [wide, deep] = [(east - west) * TILE, (south - north) * TILE]
  const wrapped = (at: number, size: number): number => ((at % size) + size) % size
  const from = [wrapped((x + 0.5 + west) * TILE, WIDE), wrapped((y + 0.5 + north) * TILE, DEEP)] as const
  const edge = (side: number): boolean => outlined && (open & side) !== 0
  made.quad(
    [
      [west, h, north],
      [east, h, north],
      [east, h, south],
      [west, h, south],
    ],
    wide,
    deep,
    { show, from },
    [edge(8), edge(1), edge(2), edge(4)],
  )
  if (edge(4))
    made.quad(
      [
        [west, h, south],
        [east, h, south],
        [east, 0, south],
        [west, 0, south],
      ],
      wide,
      1,
      { show, from, tint: 0x6a6470 },
    )
}
const floor =
  (show: Painting) =>
  (x: number, y: number, mask = 0, path = false): THREE.Group => {
    const made = new PaintedModel()
    for (const patch of floorPatches(mask, path)) lay(made, x, y, patch, show)
    const mesh = made.mesh()
    // (It lies on the ground: it throws no shadow to speak of.)
    mesh.castShadow = false
    return group(mesh)
  }

// A wooden floor, after its icon (icons/buildings/building/wood-floor.png): planks a quarter of a tile wide and a tile
// long, nailed at their ends.
export const woodFloor = floor(oakBoards)
// A stone floor, after its icon (icons/buildings/building/stone-floor.png): cut stones in rows half a tile deep.
export const stoneFloor = floor(flagstones)

// A pier, after its icon (icons/buildings/building/pier.png): a deck of palm boards at the ground's level, on posts down
// into the water. It is narrower than its tile, and reaches out to the piers and the land beside it (`mask`: see
// `pierMask` in the shared piers.ts), so a row of them is a jetty, and a block of them one wide deck. Its boards run on
// unbroken from one to the next; every edge has a beam along it, and each open side a post under its middle, and one at
// each corner where two of them meet, with a ring of foam where it goes into the water. Where it joins land (`mask` again,
// from its bit PIER_LAND on) it goes on a little way over it (PIER_LIP), as the water does in places, so none shows between.
export const PIER_LAND = 8
const PIER_LIP = 6 / TILE
const beamWood = painting(32, 4, (on) => plank(on, 0, 0, 32, 4, RAMPS.palm, 961, { base: 3, lit: [false, false] }))
const foam = painting(4, 4, (on) => on.fill(0, 0, 4, 4, 0xfff2e6d3))
export function pier(x: number, y: number, mask = 0): THREE.Group {
  const made = new PaintedModel()
  const half = PIER_WIDTH / 2
  const isOpen = (side: number): boolean => (mask & side) === 0
  // The tile in nine: its middle, a piece out to each side, and one at each corner.
  const cuts = [-0.5, -half, half, 0.5]
  const covered = (column: number, row: number): boolean => {
    if (column < 0 || column > 2 || row < 0 || row > 2) return true
    return pierCovers(mask, column - 1, row - 1)
  }
  const beam = 0.07
  const drop = 0.075
  // (Just under a floor's top, which may be laid on the land there.)
  const land = (side: number): boolean => ((mask >> PIER_LAND) & side) !== 0
  const lip = (west: number, east: number, north: number, south: number): void =>
    lay(made, x, y, { west, east, north, south, open: 0 }, palmBoards, false, FLOOR_TOP - 0.001)
  // (As wide as the boards are there, and round the corner between two sides of land.)
  const end = (dx: number, dz: number, side: number): number => (!pierCovers(mask, dx, dz) ? half : land(side) ? 0.5 + PIER_LIP : 0.5)
  if (land(1)) lip(-end(-1, -1, 8), end(1, -1, 2), -0.5 - PIER_LIP, -0.5)
  if (land(4)) lip(-end(-1, 1, 8), end(1, 1, 2), 0.5, 0.5 + PIER_LIP)
  if (land(8)) lip(-0.5 - PIER_LIP, -0.5, pierCovers(mask, -1, -1) ? -0.5 : -half, pierCovers(mask, -1, 1) ? 0.5 : half)
  if (land(2)) lip(0.5, 0.5 + PIER_LIP, pierCovers(mask, 1, -1) ? -0.5 : -half, pierCovers(mask, 1, 1) ? 0.5 : half)
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      if (!covered(column, row)) continue
      const [west, east, north, south] = [cuts[column], cuts[column + 1], cuts[row], cuts[row + 1]]
      lay(made, x, y, { west, east, north, south, open: 0 }, palmBoards, false)
      const rail = (px: number, pz: number, long: number, wide: number): void =>
        void made.box([px, FLOOR_TOP - drop / 2 + 0.004, pz], [long, drop, wide], { show: beamWood }, { grain: long > wide ? 'x' : 'z', edges: false })
      if (!covered(column, row - 1)) rail((west + east) / 2, north + beam / 2, east - west, beam)
      if (!covered(column, row + 1)) rail((west + east) / 2, south - beam / 2, east - west, beam)
      if (!covered(column - 1, row)) rail(west + beam / 2, (north + south) / 2, beam, south - north)
      if (!covered(column + 1, row)) rail(east - beam / 2, (north + south) / 2, beam, south - north)
    }
  }
  const post = (px: number, pz: number): void => {
    made.stick([px, -0.28, pz], [px, 0.02, pz], 0.13, { show: beamWood }, undefined, 7)
    made.stick([px, PIER_WATER, pz], [px, PIER_WATER + 0.006, pz], 0.21, { show: foam }, undefined, 9)
  }
  for (const [side, dx, dz] of [
    [1, 0, -1],
    [2, 1, 0],
    [4, 0, 1],
    [8, -1, 0],
  ] as const) {
    if (isOpen(side)) post(dx * (half - 0.05), dz * (half - 0.05))
  }
  for (const [a, b, px, pz] of [
    [1, 2, 1, -1],
    [2, 4, 1, 1],
    [4, 8, -1, 1],
    [8, 1, -1, -1],
  ] as const)
    if (isOpen(a) && isOpen(b)) post(px * (half - 0.05), pz * (half - 0.05))
  return group(made.mesh())
}
const PIER_WATER = -0.14
