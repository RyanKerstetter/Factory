import {
  BUILDINGS,
  chunkCoords,
  CHUNK_SIZE,
  createEntity,
  entityFromState,
  entityToState,
  flintInChunk,
  hashInts,
  isBuildingKind,
  isInDungeons,
  itemId,
  NO_ITEM,
  plantsInChunk,
  tileOfUnits,
  type EntityState,
  type FactoryWorld,
  type PlantGeneration,
  type Terrain,
} from '@factory/shared'
import { dropFromSave, dropToSave, entityFromSave, entityToSave, remapDrop, remapEntity, type Remaps, type WorldSave } from '../save/save.ts'

// The IDs a room gives out next: to entities, links and items on the ground. Shared (as one object) by everything in the
// room that makes one.
export type RoomIds = { entity: number; link: number; drop: number }

// What the seed grows in a chunk the first time anyone comes near it: its plants and the pieces of flint lying in the
// ground (with IDs 0, 1, 2... to be added to the chunk's block), and a checksum of them, to tell when a save is loaded
// with a world generator that grows something else there now.
export type Generated = { entities: EntityState[]; checksum: number }

// The block of IDs a chunk's first growth was given: its entities from `entity`, `plants` of them (one for each the seed
// would grow there, grown or not).
export type GrowthBlock = { entity: number; plants: number }

// The chunks' first growth: the trees, bushes and rocks the seed grows in a chunk, and the flint it lays in the ground,
// put into the world the first time anyone comes near it (or, for the islands, when the world is made). Each thing
// grown gets the next ID in a block of the chunk's own, so a save can grow them again with the same IDs and keep only
// what has changed since (see `toSave`).
export class ChunkGrowth {
  // The chunks whose plants have been grown, and the block of IDs each chunk's plants and flint were given.
  private readonly grown = new Set<number>()
  private readonly blocks = new Map<number, GrowthBlock>()
  // What the seed grows in each chunk (see `generatedIn`), worked out once (it never changes: the seed and the rates are
  // the world's), and, for saving, each thing it grew as saved, by its ID (`pristine`): so a save only compares, and
  // does not grow every chunk again.
  private readonly growth = new Map<number, Generated>()
  private readonly pristine = new Map<number, Map<number, string>>()

  // `grows`: whether anything grows in this world at all (see GameRoomOptions: a chunk is still marked grown).
  constructor(
    private readonly world: FactoryWorld,
    private readonly terrain: Terrain,
    readonly rates: PlantGeneration,
    private readonly ids: RoomIds,
    readonly grows: boolean,
  ) {}

  // Whether a chunk has had its first growth (nothing stands on ground that has not: see the pets' and animals'
  // `isGrown`).
  isGrown(chunk: number): boolean {
    return this.grown.has(chunk)
  }

  // The block of IDs a chunk was grown with, if it has been.
  blockOf(chunk: number): Readonly<GrowthBlock> | undefined {
    return this.blocks.get(chunk)
  }

  // The chunks the seed has grown something in (each with its block), in the order they were grown.
  grownChunks(): IterableIterator<number> {
    return this.blocks.keys()
  }

  // Grows a chunk's first trees, bushes and rocks, and lays its flint (see world-gen.ts), if it has not been. Nobody
  // simulates the chunk yet, so they go straight into the world and reach clients in the chunk's snapshot.
  grow(chunk: number): void {
    if (this.grown.has(chunk)) return
    this.grown.add(chunk)
    if (!this.grows) return
    // Each plant and piece of flint grown gets the next ID in a block of the chunk's own, one for each the seed would
    // grow there (one on a tile already taken is not grown, but keeps its ID).
    const grown = this.generatedOf(chunk)
    const block: GrowthBlock = { entity: this.ids.entity, plants: grown.entities.length }
    this.ids.entity += block.plants
    for (const state of grown.entities) {
      const entity = entityFromState({ ...state, id: block.entity + state.id })
      if (!this.world.entityAt(entity.x, entity.y)) this.world.addEntity(entity)
    }
    this.blocks.set(chunk, block)
  }

  // What the seed grows in a chunk, worked out the first time it is asked for (see `growth`).
  generatedOf(chunk: number): Generated {
    let grown = this.growth.get(chunk)
    if (!grown) {
      grown = generatedIn(this.terrain, chunk, this.rates)
      this.growth.set(chunk, grown)
    }
    return grown
  }

  // The chunks as a save keeps them: which have been grown, each chunk's block (with a checksum of what grew, to tell
  // on loading whether it would grow the same), and each chunk's changes.
  toSave(): Pick<WorldSave, 'grown' | 'generated' | 'chunks'> {
    return {
      grown: [...this.grown].sort((a, b) => a - b),
      generated: [...this.blocks].sort((a, b) => a[0] - b[0]).map(([chunk, block]) => [chunk, block.entity, block.plants, this.generatedOf(chunk).checksum]),
      chunks: this.changedChunks(),
    }
  }

  // Each chunk as saved: what is in it that the seed would not grow again just as it is (built, changed, or grown
  // since), the items on its ground, and the IDs of what the seed grew that is gone. A chunk nobody has touched is not
  // saved at all.
  private changedChunks(): WorldSave['chunks'] {
    const chunks = [...new Set([...this.world.chunkIds, ...this.blocks.keys()])].sort((a, b) => a - b)
    const saved: WorldSave['chunks'] = []
    for (const chunk of chunks) {
      // The dungeon's copies are never saved (see dungeons.ts): not a chunk in them, nor anything in a chunk that reaches
      // into them though its corner is outside.
      const { cx, cy } = chunkCoords(chunk)
      if (isInDungeons(cx * CHUNK_SIZE, cy * CHUNK_SIZE)) continue
      const entities = (this.world.chunk(chunk)?.entities ?? []).filter((entity) => !isInDungeons(entity.x, entity.y)).map(entityToSave)
      const drops = this.world
        .dropsInChunk(chunk)
        .filter((drop) => !isInDungeons(tileOfUnits(drop.x), tileOfUnits(drop.y)))
        .map(dropToSave)
      const pristine = this.pristineOf(chunk)
      const changed = entities.filter((saved) => pristine.get(saved.id) !== JSON.stringify(saved))
      const removed = [...pristine.keys()].filter((id) => !this.world.entity(id))
      if (changed.length === 0 && drops.length === 0 && removed.length === 0) continue
      saved.push({ chunk, entities: changed, drops, ...(removed.length > 0 ? { removed } : {}) })
    }
    return saved
  }

  // Each thing the seed grew in a chunk (with the IDs it was given there), as a save writes it, by ID: what is still
  // just so need not be saved (see `changedChunks`). None for a chunk not grown.
  private pristineOf(chunk: number): Map<number, string> {
    const known = this.pristine.get(chunk)
    if (known) return known
    const block = this.blocks.get(chunk)
    const made = new Map<number, string>()
    if (!block) return made
    for (const state of this.generatedOf(chunk).entities.slice(0, block.plants))
      made.set(block.entity + state.id, JSON.stringify(entityToSave(entityFromState({ ...state, id: block.entity + state.id }))))
    this.pristine.set(chunk, made)
    return made
  }

  // Puts a save's chunks into the world: what the seed grows in each chunk, less what was taken away and what was
  // saved changed; and what was saved. What it has to say (a chunk the world generator grows differently now than when
  // it was saved, something no longer in the game) goes in `warnings`.
  loadSave(save: WorldSave, remaps: Remaps, warnings: string[]): void {
    for (const chunk of save.grown) this.grown.add(chunk)
    const saved = new Map(save.chunks.map((chunk) => [chunk.chunk, chunk]))
    const generated = new Map(save.generated.map(([chunk, entity, plants, checksum]) => [chunk, { entity, plants, checksum }]))
    for (const chunk of [...new Set([...generated.keys(), ...saved.keys()])].sort((a, b) => a - b)) {
      const kept = saved.get(chunk)
      // A building of a kind taken out of the game since, or something loose in the ground whose item has been, is left
      // out.
      const entities = (kept?.entities ?? []).flatMap((saved) => {
        const remapped = isBuildingKind(saved.kind) ? remapEntity(saved, remaps) : undefined
        if (remapped) return [entityFromSave(remapped)]
        warnings.push(`chunk ${chunk}: a ${saved.kind} at ${saved.x},${saved.y} is no longer in the game, and is left out`)
        return []
      })
      const drops = (kept?.drops ?? []).flatMap((saved) => {
        const remapped = remapDrop(saved, remaps.items)
        return remapped ? [dropFromSave(remapped)] : []
      })
      const block = generated.get(chunk)
      if (block) {
        this.blocks.set(chunk, { entity: block.entity, plants: block.plants })
        const grown = this.generatedOf(chunk)
        // (A chunk keeps the IDs it was first grown with: one the generator grows more or fewer things in now is grown
        // with as many as it was given, and once it has been saved again, the checksum is the generator's now.)
        if (grown.checksum !== block.checksum)
          warnings.push(`chunk ${chunk} grows differently now than when it was saved (the world generator or its data changed)`)
        const gone = new Set([...(kept?.removed ?? []), ...entities.map((entity) => entity.id)])
        const taken = new Set(entities.map((entity) => `${entity.x},${entity.y}`))
        for (const state of grown.entities.slice(0, block.plants)) {
          const id = block.entity + state.id
          if (!gone.has(id) && !taken.has(`${state.x},${state.y}`)) entities.push(entityFromState({ ...state, id }))
        }
      }
      // A chunk with nothing in it (a strip of coast where nothing grew) is not held, as it was not before the save.
      if (entities.length === 0 && drops.length === 0) continue
      this.world.ensureChunk(chunk)
      for (const entity of entities) this.world.addEntity(entity)
      for (const drop of drops) this.world.addDrop(drop)
    }
  }
}

function generatedIn(terrain: Terrain, chunk: number, rates: PlantGeneration): Generated {
  const { cx, cy } = chunkCoords(chunk)
  const plants = plantsInChunk(terrain, cx, cy, rates).map((plant, i) => entityToState(createEntity(i, plant.kind, plant.x, plant.y, 0, NO_ITEM)))
  const flint = itemId('flint')
  const pieces = flintInChunk(terrain, cx, cy, rates).map(({ x, y }, i) =>
    entityToState(createEntity(plants.length + i, 'loose', tileOfUnits(x), tileOfUnits(y), 0, flint)),
  )
  const entities = [...plants, ...pieces]
  const values: number[] = [entities.length]
  for (const state of entities) values.push(BUILDINGS[state.kind].code, state.x, state.y)
  return { entities, checksum: hashInts(...values) }
}
