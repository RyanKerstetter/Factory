import { SUB } from '../core/constants.ts'
import { floorDiv } from '../core/geometry.ts'
import type { FactoryWorld } from '../sim/factory-world.ts'
import type { Terrain } from './terrain.ts'
import { groundBlocks, waterAt } from './world-gen.ts'

// Piers: a deck on posts put down on shallow water, a tile at a time (see `checkTile` in commands.ts), kept with the
// floors, under what stands on it. A tile of water with a pier over it is ground to all that walks, is built or lies
// about, and is no water to a boat, a bucket or a bobber: so what asks about water that a pier could be over asks here.

// Whether a tile has a pier over it.
export function pierAt(world: FactoryWorld, x: number, y: number): boolean {
  return world.floorAt(x, y)?.kind === 'pier'
}

// Whether a tile is water with no pier over it.
export function openWaterAt(world: FactoryWorld, terrain: Terrain, x: number, y: number): boolean {
  return waterAt(terrain, x, y) && !pierAt(world, x, y)
}

// A pier's boards are narrower than its tile (PIER_WIDTH, tiles), and reach out over the rest of it to the piers and the
// land beside it. Which way they do is a mask: a bit for each side (1 north, 2 east, 4 south, 8 west, as a floor's), and
// one for each corner between two of those that is pier or land too (PIER_CORNERS), so a block of piers is one wide deck.
export const PIER_WIDTH = 0.7
export const PIER_CORNERS = [
  { bit: 16, dx: 1, dy: -1 },
  { bit: 32, dx: 1, dy: 1 },
  { bit: 64, dx: -1, dy: 1 },
  { bit: 128, dx: -1, dy: -1 },
] as const
const PIER_SIDES = [
  { bit: 1, dx: 0, dy: -1 },
  { bit: 2, dx: 1, dy: 0 },
  { bit: 4, dx: 0, dy: 1 },
  { bit: 8, dx: -1, dy: 0 },
] as const

export function pierMask(world: FactoryWorld, terrain: Terrain, x: number, y: number): number {
  const joins = (dx: number, dy: number): boolean => !openWaterAt(world, terrain, x + dx, y + dy)
  let mask = 0
  for (const { bit, dx, dy } of PIER_SIDES) if (joins(dx, dy)) mask |= bit
  for (const { bit, dx, dy } of PIER_CORNERS) if (joins(dx, 0) && joins(0, dy) && joins(dx, dy)) mask |= bit
  return mask
}

// Whether a pier has boards over a ninth of its tile: its middle (0, 0), or the strip out to a side or a corner (`dx` and
// `dy` -1, 0 or 1).
export function pierCovers(mask: number, dx: number, dy: number): boolean {
  if (dx === 0 && dy === 0) return true
  return [...PIER_SIDES, ...PIER_CORNERS].some((way) => way.dx === dx && way.dy === dy && (mask & way.bit) !== 0)
}

// Whether a boat can float over a point (units): over water, with no pier's boards there. (The rest of a pier's tile is
// water to it, so it lies right up against the boards.)
export function floatsAt(world: FactoryWorld, terrain: Terrain, x: number, y: number): boolean {
  const [tx, ty] = [floorDiv(x, SUB), floorDiv(y, SUB)]
  if (!waterAt(terrain, tx, ty)) return false
  if (!pierAt(world, tx, ty)) return true
  const half = (PIER_WIDTH / 2) * SUB
  const third = (from: number): number => (Math.abs(from) <= half ? 0 : Math.sign(from))
  return !pierCovers(pierMask(world, terrain, tx, ty), third(x - (tx + 0.5) * SUB), third(y - (ty + 0.5) * SUB))
}

// Whether the ground of a tile stops anyone walking onto it (see `groundBlocks`), with no pier to walk on over it.
export function groundStops(world: FactoryWorld, terrain: Terrain, x: number, y: number): boolean {
  return groundBlocks(terrain, x, y) && !pierAt(world, x, y)
}
