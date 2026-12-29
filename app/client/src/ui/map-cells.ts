import { CHUNK_SIZE, type BuildingKind } from '@factory/shared'

// What of the map (see map-view.ts) is painted again as the world changes, apart from the page it is painted on.

export const CELL = 4
export const CHUNK_CELLS = CHUNK_SIZE / CELL

// The cells of a chunk (by their place in it) where what stands on them is not what it was: all of them, if what stood
// there is not known (the chunk has just been loaded).
export function changedCells(before: ReadonlyMap<number, BuildingKind> | undefined, now: ReadonlyMap<number, BuildingKind>): ReadonlySet<number> | 'all' {
  if (!before) return 'all'
  const cells = new Set<number>()
  const note = (tile: number): void => void cells.add(Math.floor((tile % CHUNK_SIZE) / CELL) + Math.floor(tile / CHUNK_SIZE / CELL) * CHUNK_CELLS)
  for (const [tile, kind] of now) if (before.get(tile) !== kind) note(tile)
  for (const tile of before.keys()) if (!now.has(tile)) note(tile)
  return cells
}
