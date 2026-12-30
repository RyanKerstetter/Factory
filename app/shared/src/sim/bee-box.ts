import { BEE_BOX, BEES, HONEYCOMB, QUEEN_BEE, WORKER_BEE } from '../creatures/bees.ts'
import { CHUNK_SIZE } from '../core/constants.ts'
import { itemId, stackLimit } from '../items/items.ts'
import { cloneInventory, setSlot } from '../items/inventory.ts'
import { getCrop } from '../world/crops.ts'
import { chunkOfTile, chunksAround } from '../core/geometry.ts'
import { cropIsGrown, entityToState, withNumbers, type BeeBoxEntity, type Entity, type EntityState, type HiveEntity, type PlotEntity } from './entity.ts'
import type { FactoryWorld } from './factory-world.ts'

// The bees' homes, as the room (which runs the bees: see its bees.ts) and the page (which shows a bee box's panel) both
// see them: the colony in one, what a bee box makes next, and the sunflowers near one.

// Where a colony lives: a wild hive, which counts its bees in its numbers, or a bee box, which has them in its slots.
export type BeeHome = HiveEntity | BeeBoxEntity
export function isBeeHome(entity: Entity | undefined): entity is BeeHome {
  return entity?.kind === 'hive' || entity?.kind === 'beebox'
}

// A colony: whether its queen is in, how many workers live there (in it, or out and about), and its honeycombs.
export type Colony = { queen: boolean; workers: number; honey: number }
export function colonyOf(home: BeeHome): Colony {
  if (home.kind === 'hive') return { queen: home.queen === 1, workers: home.bees, honey: home.honey }
  const { slots } = home.inv
  return { queen: slots[BEE_BOX.queen].count > 0, workers: slots[BEE_BOX.workers].count, honey: slots[BEE_BOX.honeycomb].count }
}

// A home with its colony changed, for a `set` event.
export function withColony(home: BeeHome, changes: Partial<Colony>): EntityState {
  const { queen, workers, honey } = { ...colonyOf(home), ...changes }
  if (home.kind === 'hive') return withNumbers(home, { queen: queen ? 1 : 0, bees: workers, honey })
  const inv = cloneInventory(home.inv)
  setSlot(inv.slots[BEE_BOX.queen], QUEEN_BEE, queen ? 1 : 0)
  setSlot(inv.slots[BEE_BOX.workers], WORKER_BEE, workers)
  setSlot(inv.slots[BEE_BOX.honeycomb], HONEYCOMB, honey)
  return entityToState({ ...home, inv })
}

// How many more workers, and how many more honeycombs, a home has room for.
export function roomInHome(home: BeeHome): { workers: number; honey: number } {
  const { workers, honey } = colonyOf(home)
  if (home.kind === 'hive') return { workers: Infinity, honey: BEES.honeyMost - honey }
  return { workers: BEES.boxWorkers - workers, honey: stackLimit(HONEYCOMB, home.inv.stack) - honey }
}

// What the next flower brought to a bee box makes: with its queen in it, another worker while there is room for one;
// without her, or full of workers, a honeycomb; nothing with no worker in it, or no room for what it would make.
export function boxMakes(box: BeeBoxEntity): 'worker' | 'honeycomb' | undefined {
  const { queen, workers } = colonyOf(box)
  const room = roomInHome(box)
  if (workers === 0) return undefined
  if (queen && room.workers > 0) return 'worker'
  return room.honey > 0 ? 'honeycomb' : undefined
}

// A sunflower a bee can gather from: a wild one, or one grown in farmland.
const SUNFLOWER = itemId('sunflower')
export function isBeeFlower(entity: Entity | undefined): entity is Entity {
  if (entity?.kind === 'sunflower') return true
  return entity?.kind === 'plot' && getCrop(entity.crop)?.produce === SUNFLOWER && cropIsGrown(entity)
}

// The sunflowers within BEES.forageRadius tiles of a home, in ID order.
export function flowersNear(world: FactoryWorld, home: { x: number; y: number }): Entity[] {
  const radius = BEES.forageRadius
  const found: Entity[] = []
  for (const chunk of chunksAround(chunkOfTile(home.x, home.y), Math.ceil(radius / CHUNK_SIZE))) {
    for (const entity of world.chunk(chunk)?.entities ?? []) {
      if ((entity.x - home.x) ** 2 + (entity.y - home.y) ** 2 <= radius * radius && isBeeFlower(entity)) found.push(entity)
    }
  }
  return found.sort((a, b) => a.id - b.id)
}

// Farmland with its crop back to a seedling, as a bee that has used its flower up leaves it, for a `set` event.
export function regrowing(plot: PlotEntity): EntityState {
  return withNumbers(plot, { growth: 0 })
}
