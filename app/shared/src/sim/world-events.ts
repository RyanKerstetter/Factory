import { chunkOfTile } from '../core/geometry.ts'
import type { ItemData } from '../items/item-data.ts'
import { chunkOfDrop, dropFromState, type DropState } from './drops.ts'
import { addToBuilding, entityFromState, hasInventory, isHeated, takeFromBuilding, type EntityState } from './entity.ts'
import type { FactoryWorld } from './factory-world.ts'
import { linkFromState, type LinkState } from './links.ts'
import type { ItemId } from '../core/item-id.ts'

// A change to the factory made by a command, at the start of a tick. The server works out what a command does,
// writes it down as these, and applies them to its own world with `applyWorldEvent`, the same function every client
// that simulates the chunk applies them with. So a command is done by one piece of code everywhere.
export type WorldEvent =
  | { t: 'add'; entity: EntityState }
  | { t: 'remove'; id: number }
  // A building's whole state put in place of what it was (same ID, same tile): a seed planted in a plot, a station
  // started.
  | { t: 'set'; entity: EntityState }
  // Some of an item put into (`delta` above 0) or taken out of a building's slots, as a take or a put moves them (see
  // `addToBuilding`, `takeFromBuilding`), carrying `data` (or plain); taken out of `slot` first (the one clicked).
  | { t: 'inv'; id: number; item: ItemId; delta: number; data?: ItemData; slot?: number }
  // A plant or rock was hit: the hits it has left.
  | { t: 'hp'; id: number; hp: number }
  // The heat a barrel, a drying rack or a boiler gets from a fire in another chunk (see BORDER_HEAT_STEP), or how fast
  // a stack of bricks fires from one (see `firingSpeed`).
  | { t: 'border'; id: number; heat: number }
  // A tree was punched: the punches towards knocking the next stick (or bark) loose.
  | { t: 'punches'; id: number; punches: number }
  // An item landed on the ground; one was picked up (all of it); some of one was picked up, leaving `count`.
  | { t: 'dropAdd'; drop: DropState }
  | { t: 'dropRemove'; id: number }
  | { t: 'dropCount'; id: number; count: number }
  | { t: 'linkAdd'; link: LinkState }
  | { t: 'linkRemove'; id: number }

// The chunks a link's two ends are in (one, if both are in the same).
function chunksOfLink(link: { fromChunk: number; toChunk: number }): number[] {
  return link.fromChunk === link.toChunk ? [link.fromChunk] : [link.fromChunk, link.toChunk]
}

export function applyWorldEvent(world: FactoryWorld, event: WorldEvent): void {
  switch (event.t) {
    case 'add':
      world.addEntity(entityFromState(event.entity))
      return
    case 'remove':
      world.removeEntity(event.id)
      return
    case 'set':
      if (world.entity(event.entity.id)) world.replaceEntity(entityFromState(event.entity))
      return
    case 'inv': {
      const entity = world.entity(event.id)
      if (!entity || !hasInventory(entity)) return
      if (event.delta > 0) addToBuilding(entity, event.item, event.delta, event.data)
      else takeFromBuilding(entity, event.item, -event.delta, event.data, event.slot)
      return
    }
    case 'hp': {
      const entity = world.entity(event.id)
      if (entity && 'hp' in entity) entity.hp = event.hp
      return
    }
    case 'border': {
      const entity = world.entity(event.id)
      if (isHeated(entity)) entity.border = event.heat
      return
    }
    case 'punches': {
      const entity = world.entity(event.id)
      if (entity?.kind === 'tree') entity.punches = event.punches
      return
    }
    case 'dropAdd':
      world.addDrop(dropFromState(event.drop))
      return
    case 'dropRemove':
      world.removeDrop(event.id)
      return
    case 'dropCount': {
      const drop = world.drop(event.id)
      if (drop) drop.count = event.count
      return
    }
    case 'linkAdd':
      world.addLink(linkFromState(event.link))
      return
    case 'linkRemove':
      world.removeLink(event.id)
      return
  }
}

// The chunks whose copies need an event: where the building is, or both ends of a link.
export function chunksOfWorldEvent(world: FactoryWorld, event: WorldEvent): number[] {
  switch (event.t) {
    case 'add':
    case 'set':
      return [chunkOfTile(event.entity.x, event.entity.y)]
    case 'remove':
    case 'inv':
    case 'hp':
    case 'border':
    case 'punches': {
      const chunk = world.chunkOfEntity(event.id)
      return chunk === undefined ? [] : [chunk]
    }
    case 'dropAdd':
      return [chunkOfDrop(dropFromState(event.drop))]
    case 'dropRemove':
    case 'dropCount': {
      const drop = world.drop(event.id)
      return drop ? [chunkOfDrop(drop)] : []
    }
    case 'linkAdd':
      return chunksOfLink(linkFromState(event.link))
    case 'linkRemove': {
      const link = world.link(event.id)
      return link ? chunksOfLink(link) : []
    }
  }
}
