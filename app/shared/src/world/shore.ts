import { SUB } from '../core/constants.ts'
import { floorDiv } from '../core/geometry.ts'
import { blendNoise, TILED, tiledNoise } from '../core/tiled-noise.ts'
import type { Shore } from '../player/movement.ts'
import type { Terrain } from './terrain.ts'
import { TileFacts } from './tile-facts.ts'
import { waterAt } from './world-gen.ts'

// Where the water's edge is: not along its tiles' edges, but on a line that curves round their corners and wanders in
// and out, out over the first tile of water. The ground is painted by it (see the page's ground-colors.ts), and
// everything goes by it: what walks stops at it, boats float up to it, and the waves break on it. So what is seen of
// the sand is what can be walked on.
//
// How wet a point is comes from how much of the nine tiles round it is land, taken smoothly, and a wander: over 0 is
// water, and 0 and under is dry; near the line, about as many tiles from it as it says. It is worked out by the page
// and the server alike, so it is only sums and products, which come out the same everywhere.

// The pixels the ground is painted in, to a tile: the wander is kept for each.
export const SHORE_PIXELS = 16
const PIXEL = SUB / SHORE_PIXELS
// How much land there must be round a point for it to be dry, and how far that wanders: never so far that the land runs
// on past the first tile of water, nor the water in over a tile of land but at its corners.
export const DRY_FROM = 0.3
export const DRY_WANDER = 0.3

// The wander, 0 to 1, in slow bends, for each pixel (it goes on by the world's own, every TILED of them).
let bends: Float32Array | undefined
export function shoreBends(): Float32Array {
  return (bends ??= blendNoise([0.65, tiledNoise(10, 9, 505)], [0.35, tiledNoise(23, 26, 506)]))
}

// How much of a point is from the tile before its own, its own and the one after, by how far across its own it is (0 to
// 1).
export function tileShares(t: number): readonly [number, number, number] {
  return [0.5 * (1 - t) * (1 - t), 0.75 - (t - 0.5) * (t - 0.5), 0.5 * t * t]
}

// Which of the nine tiles round one are land, a bit each. The last is kept to hand: what is asked about is mostly many
// points of the same tile.
let last: { terrain: Terrain; x: number; y: number; land: number } | undefined
function landRound(terrain: Terrain, x: number, y: number): number {
  if (last && last.x === x && last.y === y && last.terrain === terrain) return last.land
  let land = 0
  for (let i = 0; i < 9; i++) if (!waterAt(terrain, x - 1 + (i % 3), y - 1 + Math.floor(i / 3))) land |= 1 << i
  last = { terrain, x, y, land }
  return land
}

// How wet a point (units) is: see above.
export function wetAt(terrain: Terrain, x: number, y: number): number {
  const tx = floorDiv(x, SUB)
  const ty = floorDiv(y, SUB)
  const round = landRound(terrain, tx, ty)
  const across = tileShares(x / SUB - tx)
  const down = tileShares(y / SUB - ty)
  let land = 0
  for (let i = 0; i < 9; i++) if (round & (1 << i)) land += across[i % 3] * down[Math.floor(i / 3)]
  // The wander there, between the pixels' middles.
  const wander = shoreBends()
  const px = x / PIXEL - 0.5
  const py = y / PIXEL - 0.5
  const left = Math.floor(px)
  const top = Math.floor(py)
  const at = (dx: number, dy: number): number => wander[((top + dy) & (TILED - 1)) * TILED + ((left + dx) & (TILED - 1))]
  const upper = at(0, 0) + (at(1, 0) - at(0, 0)) * (px - left)
  const lower = at(0, 1) + (at(1, 1) - at(0, 1)) * (px - left)
  return DRY_FROM + (upper + (lower - upper) * (py - top) - 0.5) * DRY_WANDER - land
}

// Whether the water's edge can run over a tile: with both land and water in the nine tiles round it. Kept within reach
// of the islands (see TileFacts), as everything that walks asks it; there is no shore beyond.
export function isShoreAt(terrain: Terrain, x: number, y: number): boolean {
  const box = terrain.reach
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) return false
  return SHORES.at(terrain, x, y) === 1
}
const SHORES = new TileFacts<Terrain>((terrain, x, y) => {
  const water = waterAt(terrain, x, y)
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (waterAt(terrain, x + dx, y + dy) !== water) return 1
  return 0
})

// The shore as what walks meets it on such a tile (see Shore in movement.ts): one for a world's tiles of water, one for
// its tiles of land.
const known = new WeakMap<Terrain, { water: Shore; land: Shore }>()
export function shoreOf(terrain: Terrain, water: boolean): Shore {
  let shores = known.get(terrain)
  if (!shores) {
    const wet = (x: number, y: number): number => wetAt(terrain, x, y)
    known.set(terrain, (shores = { water: { wetAt: wet, water: true }, land: { wetAt: wet, water: false } }))
  }
  return water ? shores.water : shores.land
}
