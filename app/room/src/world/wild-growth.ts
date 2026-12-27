import {
  biomeAt,
  BUILDINGS,
  canGrowAt,
  chunkCoords,
  chunkOfTile,
  CHUNK_SIZE,
  createEntity,
  entityToState,
  isInsideWorld,
  NO_ITEM,
  playerOverlapsTile,
  tileKey,
  TPS,
  waterAt,
  type BuildingKind,
  type Entity,
  type FactoryWorld,
  type ItemId,
  type PlayerPosition,
  type Rng,
  type Terrain,
  type WorldEvent,
} from '@factory/shared'
import type { ChunkGrowth } from './chunk-growth.ts'

// What grows back by itself.
//
// Grass spreads: every GRASS_SPREAD_TICKS, each chunk someone is near grows a tuft beside one it has (or, with none,
// anywhere in it), up to GRASS_MAX_PER_CHUNK tufts. Animals graze it away; this brings it back.
// Berry bushes come back too, slowly, so a world can never run out of them: every BERRY_SPREAD_TICKS, each chunk
// someone is near (with fewer than BERRY_MAX_PER_CHUNK bushes) grows a berry sprout beside a bush it has, in a patch of
// fewer than BERRY_PATCH_MAX; or, with none, somewhere in it. The sprout grows into a bush over its random ticks.
// Neither grows within WILD_KEEP_CLEAR tiles of anything a player has put down (or in the spawn's clearing, or where
// its biome does not grow it), so farms and bases are not overgrown, unless it spreads from one already there: one a
// player planted (a grass seed in a pen, berries by a base), or that was there first. Both go on in chunks a player
// has built in while nobody is near (see `builtChunks` in game-room.ts), so a pen's grass grows back while its farmer
// is away.
const GRASS_SPREAD_TICKS = 15 * TPS
const GRASS_MAX_PER_CHUNK = 40
// A patch of grass (tufts touching, corners too) stops spreading once it is this big.
const GRASS_PATCH_MAX = 15
const BERRY_SPREAD_TICKS = 60 * TPS
const BERRY_MAX_PER_CHUNK = 12
const BERRY_PATCH_MAX = 5
const WILD_KEEP_CLEAR = 4
// Clay dug up on a river bank, the desert's sand, and the flint lying in the forest, come back on the same spot,
// slowly: its `regrows` (in buildings.ts) after it is found gone (looked for every REGROW_CHECK_TICKS, wherever the
// seed grew it, near anyone or not), once nothing stands on the spot. (When it went is not saved: after the world is
// loaded, what is gone comes back that long after.)
const REGROW_CHECK_TICKS = 5 * TPS
const NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
]

// What the wild needs from the room on a tick.
export type WildContext = {
  tick: number
  world: FactoryWorld
  terrain: Terrain
  emit(event: WorldEvent): void
  nextEntityId(): number
  // The chunks grass and bushes spread in: those someone is near, and those someone has built in.
  chunks(): Iterable<number>
  // Where every player is (nothing comes back on a spot someone stands on).
  players: ReadonlyArray<{ position: PlayerPosition }>
}

export class WildGrowth {
  // Where the seed grew clay, sand and flint in each chunk (and what lies loose: flint), and since when each spot of it
  // has been bare (by `tileKey`).
  private readonly regrowable = new Map<number, Array<{ x: number; y: number; kind: BuildingKind; item: ItemId }>>()
  readonly gone = new Map<number, number>()

  // `rng`: the room's own random numbers for what it does by itself (shared with digging: see digging.ts).
  constructor(
    private readonly growth: ChunkGrowth,
    private readonly rng: Rng,
  ) {}

  step(context: WildContext): void {
    // In a world where nothing grows (see GameRoomOptions), nothing grows back either.
    if (!this.growth.grows) return
    const { tick } = context
    if (tick % GRASS_SPREAD_TICKS === 0) this.spread(context, ['grass'], 'grass', GRASS_MAX_PER_CHUNK, GRASS_PATCH_MAX)
    if (tick % BERRY_SPREAD_TICKS === 0) this.spread(context, ['bush', 'sprout'], 'sprout', BERRY_MAX_PER_CHUNK, BERRY_PATCH_MAX)
    if (tick % REGROW_CHECK_TICKS === 0) this.regrowSpots(context)
  }

  // Clay, sand and flint come back (see their `regrows` in buildings.ts): on each spot the seed grew one on, in every
  // chunk grown, once it has been gone that long and nothing (a building, a floor, anyone) is on the spot.
  private regrowSpots({ tick, world, emit, nextEntityId, players }: WildContext): void {
    for (const chunk of this.growth.grownChunks()) {
      let spots = this.regrowable.get(chunk)
      if (!spots) {
        spots = this.growth
          .generatedOf(chunk)
          .entities.filter((state) => BUILDINGS[state.kind].regrows !== undefined)
          .map((state) => ({ x: state.x, y: state.y, kind: state.kind, item: 'item' in state ? state.item : NO_ITEM }))
        this.regrowable.set(chunk, spots)
      }
      for (const spot of spots) {
        const key = tileKey(spot.x, spot.y)
        const there = world.entityAt(spot.x, spot.y)
        if (there?.kind === spot.kind && ('item' in there ? there.item : NO_ITEM) === spot.item) {
          this.gone.delete(key)
          continue
        }
        const since = this.gone.get(key)
        if (since === undefined) {
          this.gone.set(key, tick)
          continue
        }
        if (tick - since < BUILDINGS[spot.kind].regrows! || there || world.floorAt(spot.x, spot.y)) continue
        if (players.some((player) => playerOverlapsTile(player.position, spot.x, spot.y))) continue
        this.gone.delete(key)
        emit({ t: 'add', entity: entityToState(createEntity(nextEntityId(), spot.kind, spot.x, spot.y, 0, spot.item)) })
      }
    }
  }

  // In each chunk someone is near with fewer than `max` of `kinds`, one more (as `grows`): beside one it has, or with
  // none, anywhere in it. Not on water, in the clearing round the spawn, or near anything a player put down; and, with a
  // `patch` size, not beside one that is already in a patch that big.
  private spread(
    { world, terrain, emit, nextEntityId, chunks }: WildContext,
    kinds: readonly BuildingKind[],
    grows: BuildingKind,
    max: number,
    patch: number,
  ): void {
    const clearing = this.growth.rates.spawnClearing
    const near = (x: number, y: number, radius: number, test: (entity: Entity) => boolean): number => {
      let found = 0
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const entity = world.entityAt(x + dx, y + dy)
          if (entity && test(entity)) found++
        }
      }
      return found
    }
    const built = (entity: Entity): boolean => !BUILDINGS[entity.kind].natural
    const inClearing = (x: number, y: number): boolean => Math.abs(x) <= clearing && Math.abs(y) <= clearing
    for (const chunk of [...new Set(chunks())].sort((a, b) => a - b)) {
      const wild = (world.chunk(chunk)?.entities ?? []).filter((entity) => kinds.includes(entity.kind))
      if (wild.length >= max) continue
      let x: number
      let y: number
      // Spreading from one in a farm or a base (planted, or there first): it grows on there.
      let tended = false
      if (wild.length > 0) {
        const from = wild[this.rng.nextInt(wild.length)]
        const [dx, dy] = NEIGHBOURS[this.rng.nextInt(NEIGHBOURS.length)]
        x = from.x + dx
        y = from.y + dy
        if (patch > 0 && patchSize(world, from.x, from.y, kinds, patch) >= patch) continue
        tended = inClearing(from.x, from.y) || near(from.x, from.y, WILD_KEEP_CLEAR, built) > 0
      } else {
        const { cx, cy } = chunkCoords(chunk)
        x = cx * CHUNK_SIZE + this.rng.nextInt(CHUNK_SIZE)
        y = cy * CHUNK_SIZE + this.rng.nextInt(CHUNK_SIZE)
      }
      // Nothing grows up through a floor.
      if (!isInsideWorld(x, y) || chunkOfTile(x, y) !== chunk || world.entityAt(x, y) || world.floorAt(x, y) || waterAt(terrain, x, y)) continue
      // Never onto sand, or the mountains' rock and snow, however it came to be there.
      if (!canGrowAt(terrain, x, y)) continue
      if (!tended) {
        if (inClearing(x, y)) continue
        if (!biomeAt(terrain, x, y)?.regrows.includes(grows === 'grass' ? 'grass' : 'bush')) continue
        if (near(x, y, WILD_KEEP_CLEAR, built) > 0) continue
      }
      emit({ t: 'add', entity: entityToState(createEntity(nextEntityId(), grows, x, y, 0, NO_ITEM)) })
    }
  }
}

// How many of `kinds` are in the patch a tile is in (touching, corners too), counting up to `limit`.
function patchSize(world: FactoryWorld, x: number, y: number, kinds: readonly BuildingKind[], limit: number): number {
  const seen = new Set<string>([`${x},${y}`])
  const queue: Array<[number, number]> = [[x, y]]
  for (let i = 0; i < queue.length && seen.size < limit; i++) {
    const [px, py] = queue[i]
    for (const [dx, dy] of NEIGHBOURS) {
      const key = `${px + dx},${py + dy}`
      if (seen.has(key)) continue
      const entity = world.entityAt(px + dx, py + dy)
      if (!entity || !kinds.includes(entity.kind)) continue
      seen.add(key)
      queue.push([px + dx, py + dy])
    }
  }
  return Math.min(seen.size, limit)
}
