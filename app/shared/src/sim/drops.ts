import { SUB } from '../core/constants.ts'
import { chunkOfTile, floorDiv } from '../core/geometry.ts'
import { hashData, type ItemData } from '../items/item-data.ts'
import type { Hasher } from '../core/hash.ts'
import type { ItemId } from '../core/item-id.ts'

// An item lying on the ground: what it is, how many, where (in units, anywhere in a tile, not on a grid), the tick it
// landed on, and what it carries (see item-data.ts). Drops belong to the chunk they lie in, like buildings, but any
// number can share a tile. The simulation never moves or changes them; only the server does, with world events (a
// plant dropping something, a player picking it up), so every copy of a chunk has the same ones.
export type Drop = { id: number; item: ItemId; count: number; x: number; y: number; born: number; data?: ItemData }

// A drop as it is sent (a copy of it, so what is sent is not changed after).
export type DropState = Drop

export function dropToState(drop: Drop): DropState {
  const { id, item, count, x, y, born, data } = drop
  return { id, item, count, x, y, born, ...(data ? { data } : {}) }
}

export function dropFromState(state: DropState): Drop {
  return dropToState(state)
}

export function chunkOfDrop(drop: { x: number; y: number }): number {
  return chunkOfTile(floorDiv(drop.x, SUB), floorDiv(drop.y, SUB))
}

export function hashDrop(hasher: Hasher, drop: Drop): void {
  hasher.int(drop.id).int(drop.item).int(drop.count).int(drop.x).int(drop.y).int(drop.born)
  hashData(hasher, drop.data)
}
