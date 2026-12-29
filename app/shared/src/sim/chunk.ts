import { isFireKind, isFloorKind, type FireKind } from '../buildings/buildings.ts'
import { CHUNK_SIZE, RANDOM_TICKS_PER_CHUNK } from '../core/constants.ts'
import { localTileIndex } from '../core/geometry.ts'
import { hashInts } from '../core/rng.ts'
import { firingSpeed, heatFrom } from '../crafting/machines.ts'
import { hashEntity, isHeated, randomTick, stepEntity, stepsEachTick, type Entity } from './entity.ts'
import { Hasher } from '../core/hash.ts'

// Inserts an entity into a list kept in ID order.
function insertById(list: Entity[], entity: Entity): void {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (list[middle].id < entity.id) low = middle + 1
    else high = middle
  }
  list.splice(low, 0, entity)
}

type FireEntity = Extract<Entity, { kind: FireKind }>
function isHotFire(entity: Entity): entity is FireEntity {
  return isFireKind(entity.kind) && (entity as FireEntity).heat > 0
}

// One chunk's buildings. They are walked in order of their IDs, always, and a chunk only ever touches its own
// buildings: whatever crosses to another building goes through a port and a link (see FactoryWorld.exchange).
// A tile holds one building, and under it one floor (a wooden floor: see `isFloorKind`), kept apart, so what is on a
// tile (`at`) is never its floor (`floorAt`).
export class Chunk {
  private readonly byId = new Map<number, Entity>()
  private readonly byTile = new Map<number, Entity>()
  private readonly floorByTile = new Map<number, Entity>()
  // The buildings in ID order, which is the order everything here goes through them in.
  private ordered: Entity[] = []
  // Those of them that do something every tick (see `stepsEachTick`), in ID order too: everything else (trees, rocks,
  // fences: nearly all of a world) only changes when something is done to it, or on a random tick, so a tick costs
  // what is working, not how big the world is.
  private readonly stepped: Entity[] = []

  constructor(readonly id: number) {}

  get size(): number {
    return this.ordered.length
  }

  get entities(): readonly Entity[] {
    return this.ordered
  }

  get(id: number): Entity | undefined {
    return this.byId.get(id)
  }

  at(x: number, y: number): Entity | undefined {
    return this.byTile.get(localTileIndex(x, y))
  }

  floorAt(x: number, y: number): Entity | undefined {
    return this.floorByTile.get(localTileIndex(x, y))
  }

  // Where a building of a kind is kept by its tile: with the floors, or with what stands on tiles.
  private layer(kind: Entity['kind']): Map<number, Entity> {
    return isFloorKind(kind) ? this.floorByTile : this.byTile
  }

  add(entity: Entity): void {
    if (this.byId.has(entity.id)) throw new Error(`Chunk ${this.id} already has building ${entity.id}.`)
    const tile = localTileIndex(entity.x, entity.y)
    const layer = this.layer(entity.kind)
    if (layer.has(tile)) throw new Error(`Chunk ${this.id} already has a ${isFloorKind(entity.kind) ? 'floor' : 'building'} at ${entity.x},${entity.y}.`)
    this.byId.set(entity.id, entity)
    layer.set(tile, entity)
    insertById(this.ordered, entity)
    if (stepsEachTick(entity.kind)) insertById(this.stepped, entity)
  }

  remove(id: number): Entity | undefined {
    const entity = this.byId.get(id)
    if (!entity) return undefined
    this.byId.delete(id)
    this.layer(entity.kind).delete(localTileIndex(entity.x, entity.y))
    this.ordered.splice(this.ordered.indexOf(entity), 1)
    const stepped = this.stepped.indexOf(entity)
    if (stepped >= 0) this.stepped.splice(stepped, 1)
    return entity
  }

  // Puts `entity` in place of the one with its ID, on the same tile and in the same place in the order (a sapling that
  // has grown into a tree).
  replace(entity: Entity): void {
    const old = this.byId.get(entity.id)
    if (!old || old.x !== entity.x || old.y !== entity.y || isFloorKind(old.kind) !== isFloorKind(entity.kind))
      throw new Error(`Chunk ${this.id} cannot replace building ${entity.id}.`)
    this.byId.set(entity.id, entity)
    this.layer(entity.kind).set(localTileIndex(entity.x, entity.y), entity)
    this.ordered[this.ordered.indexOf(old)] = entity
    const stepped = this.stepped.indexOf(old)
    if (stepped >= 0) this.stepped.splice(stepped, 1)
    if (stepsEachTick(entity.kind)) insertById(this.stepped, entity)
  }

  // Phase A: every building that runs in lockstep does what it does on its own (see `step` in entity.ts), and then the
  // random ticks: RANDOM_TICKS_PER_CHUNK tiles, picked by a hash of the seed, the tick and the chunk, so every copy of
  // the chunk picks the same ones. What grows into something else (a sapling into a tree) is put in its place, and
  // `replaced` told (the world keeps its buildings by kind: see FactoryWorld).
  step(tick: number, seed: number, replaced?: (old: Entity, entity: Entity) => void): void {
    this.spreadHeat()
    for (const entity of this.stepped) stepEntity(entity)
    if (this.ordered.length === 0) return
    for (let i = 0; i < RANDOM_TICKS_PER_CHUNK; i++) {
      const entity = this.byTile.get(hashInts(seed, tick, this.id, i) % (CHUNK_SIZE * CHUNK_SIZE))
      if (!entity) continue
      const replacement = randomTick(entity)
      if (!replacement) continue
      this.replace(replacement)
      replaced?.(entity, replacement)
    }
  }

  // What takes heat (a barrel, a drying rack, a boiler) gets it from the hottest fire near it in this chunk, as it was
  // at the end of the last tick (see `heatFrom`), or from one over the chunk's edge (`border`, which the server sends).
  // A stack of bricks fires as fast as the fastest fire burning charcoal beside it lets it (see `firingSpeed`).
  private spreadHeat(): void {
    let fires: FireEntity[] | undefined
    for (const entity of this.stepped) {
      if (!isHeated(entity)) continue
      fires ??= this.stepped.filter(isHotFire)
      let heat = entity.border
      for (const fire of fires) {
        const distance = Math.max(Math.abs(fire.x - entity.x), Math.abs(fire.y - entity.y))
        heat = Math.max(heat, entity.kind === 'bricks' ? firingSpeed(fire, distance) : heatFrom(fire.heat, distance))
      }
      if (entity.kind === 'bricks') entity.speed = heat
      else entity.heat = heat
    }
  }

  hash(): number {
    const hasher = new Hasher()
    hasher.int(this.id).int(this.ordered.length)
    for (const entity of this.ordered) hashEntity(hasher, entity)
    return hasher.value
  }
}
