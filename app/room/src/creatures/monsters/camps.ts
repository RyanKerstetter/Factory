import {
  CAMP_KINDS,
  CAMPS,
  CAMP_ROCKS,
  campFrostgrassSpots,
  campFrostgrass,
  campRockSpots,
  chunkOfTile,
  floorDiv,
  groundBlocks,
  monsterDef,
  SUB,
  tileMiddle,
  type CampKind,
  type Entity,
  type FactoryWorld,
  type IsSolid,
  type MonsterDef,
  type PlayerPosition,
  type Rng,
  type Terrain,
} from '@factory/shared'
import type { Monster } from '../mob.ts'

// The camps: one round each skeletons' tent, goblins' lean-to and mummies' tomb standing in the world (see `isCampKind`:
// the seed grows them, and a camp made or spawned can be put down in its own land). Each keeps the monsters its kind
// has in data/camps.json (see CAMPS), first put CAMP_POST tiles out from what keeps it. One that is killed comes back
// its camp's `respawnSeconds` later, once a player is within CAMP_ACTIVE tiles of the camp and none is within
// CAMP_UNSEEN tiles (so they never appear in front of anyone); and as one comes back, the camp's rocks that have been
// broken come back too, and its frostgrass that was picked (see `refillRocks`). Broken, what keeps a camp is gone, and so is the camp: its monsters still
// standing stay, but none comes back. Looked after every CAMP_EVERY ticks.
const CAMP_POST = 2.2
// A camp's middle, where its monsters keep to (its fire), is this many tiles in front of (south of) what keeps it, which
// stands in the way.
const CAMP_FRONT = 2
const CAMP_ACTIVE = 64
const CAMP_UNSEEN = 14

// A camp: what keeps it (its ID, kind and tile), its middle (units: the fire, CAMP_FRONT tiles in front of what keeps
// it), how far round it they patrol (tiles), how long one killed takes to come back (ticks), and its places (each with
// the monster that keeps it).
type Camp = {
  id: number
  kind: CampKind
  tileX: number
  tileY: number
  x: number
  y: number
  patrol: number
  respawn: number
  // Each place round it and the monster in it (0 while it waits to come back); `extra`, one still standing from before
  // the camp's numbers were rolled again, fewer, which nothing takes the place of once it is gone (see `rollPlaces`).
  places: Array<{ id: number; respawnAt: number; def: MonsterDef; extra?: boolean }>
}

// What keeping the camps needs of the monsters (the room's Monsters gives it: see monsters.ts): whether one is still
// there, every monster (none stands where a rock comes back), and a new one put at its post.
export type CampKeepers = {
  has(id: number): boolean
  list(): Monster[]
  spawn(def: MonsterDef, x: number, y: number, options: { post: { camp: number; slot: number } }): Monster
}

// What keeping the camps needs of the tick (a MonsterContext gives it).
export type CampContext = {
  tick: number
  seed: number
  world: FactoryWorld
  terrain: Terrain
  players: ReadonlyArray<{ position: PlayerPosition }>
  isGrown: (chunk: number) => boolean
  addRock?: (kind: 'rock' | 'tin-rock' | 'copper-rock' | 'frostgrass', x: number, y: number) => void
}

// The camps the monsters keep, by the ID of what keeps each. Their rolls use the monsters' own random numbers, handed in,
// so they fall in the same order as ever among the monsters' others.
export class Camps {
  private readonly camps = new Map<number, Camp>()

  constructor(
    private readonly keepers: CampKeepers,
    private readonly rng: Rng,
  ) {}

  // The camps' middles (units), for tests and the debug view.
  middles(): ReadonlyArray<{ x: number; y: number }> {
    return [...this.camps.values()]
  }

  // How far round a camp its monsters patrol (tiles), if the camp is still kept.
  patrolOf(camp: number): number | undefined {
    return this.camps.get(camp)?.patrol
  }

  // Each camp keeps its monsters: a place whose one was killed waits its camp's `respawn` (`respawnSeconds` in
  // data/camps.json), then gets a new one, once a player is near enough for it to matter and
  // none near enough to see it appear; and with it the camp's rocks that were broken come back. A camp is kept for as
  // long as what keeps it stands.
  tend(context: CampContext, blocked: IsSolid): void {
    const standing = new Set<number>()
    for (const kind of CAMP_KINDS) {
      for (const entity of context.world.ofKind(kind)) {
        standing.add(entity.id)
        if (!this.camps.has(entity.id)) this.camps.set(entity.id, this.makeCamp(entity))
      }
    }
    for (const id of [...this.camps.keys()]) if (!standing.has(id)) this.camps.delete(id)
    for (const camp of [...this.camps.values()].sort((a, b) => a.id - b.id)) {
      const near = (radius: number): boolean =>
        context.players.some((player) => Math.hypot(player.position.x - camp.x, player.position.y - camp.y) <= radius * SUB)
      // One gone that was left over from before the numbers were rolled again: nothing takes its place.
      camp.places = camp.places.filter((place) => !place.extra || this.keepers.has(place.id))
      let due: number[] = []
      for (const [slot, place] of camp.places.entries()) {
        if (place.id !== 0) {
          if (this.keepers.has(place.id)) continue
          place.id = 0
          place.respawnAt = context.tick + camp.respawn
        }
        if (context.tick < place.respawnAt || !near(CAMP_ACTIVE) || near(CAMP_UNSEEN)) continue
        if (!context.isGrown(chunkOfTile(camp.tileX, camp.tileY))) continue
        due.push(slot)
      }
      // Coming back: how many of each kind keep it is rolled again (see `rollPlaces`), those still standing kept on, and
      // every place left empty filled now. The rocks first (on their own spots, clear of anyone), then the monsters
      // (clear of the rocks).
      if (due.length > 0) {
        this.rollPlaces(camp, context.tick)
        due = camp.places.flatMap((place, slot) => (place.id === 0 ? [slot] : []))
        this.refillRocks(context, camp)
      }
      for (const slot of due) {
        const place = camp.places[slot]
        // Its post on the ring round the camp (or a little round from it, where that is in the way).
        let spot: { x: number; y: number } | undefined
        for (let turn = 0; turn < 8 && !spot; turn++) {
          const angle = (slot / camp.places.length) * Math.PI * 2 + camp.id + turn * 0.4
          const x = Math.round(camp.x + Math.cos(angle) * CAMP_POST * SUB)
          const y = Math.round(camp.y + Math.sin(angle) * CAMP_POST * SUB)
          if (blocked(floorDiv(x, SUB), floorDiv(y, SUB)) === false) spot = { x, y }
        }
        if (!spot) continue
        const guard = this.keepers.spawn(place.def, spot.x, spot.y, { post: { camp: camp.id, slot } })
        // It keeps to the camp as a whole: it patrols round it, and chases a player no further than its leash from it.
        guard.fight.homeX = camp.x
        guard.fight.homeY = camp.y
        place.id = guard.id
      }
    }
  }

  // A camp round what keeps it, its places as many as it rolls (see `campRoll`).
  private makeCamp(keeper: Entity): Camp {
    const { x, y } = keeper
    const kind = keeper.kind as CampKind
    const def = CAMPS[kind]
    return {
      id: keeper.id,
      kind,
      tileX: x,
      tileY: y,
      ...tileMiddle(x, y + CAMP_FRONT),
      patrol: def.patrolRadius,
      respawn: def.respawn,
      places: this.campRoll(kind).map((place) => ({ id: 0, respawnAt: 0, def: place })),
    }
  }

  // How many of each kind keep a camp, rolled afresh each time (each kind `min` to `max`, see CAMPS): the first
  // kind's places round the ring, and the others' spread evenly between them.
  private campRoll(kind: CampKind): MonsterDef[] {
    const counts = CAMPS[kind].monsters.map((monster) => ({
      def: monsterDef(monster.kind),
      count: monster.min + this.rng.nextInt(monster.max - monster.min + 1),
    }))
    const [first, ...rest] = counts
    const others = rest.flatMap(({ def: other, count }) => Array.from({ length: count }, () => other))
    const total = first.count + others.length
    const defs = Array.from({ length: total }, () => first.def)
    others.forEach((other, i) => (defs[Math.floor(((i + 0.5) * total) / others.length)] = other))
    return defs
  }

  // A camp's numbers rolled again as it comes back (see `campRoll`): each of those still standing keeps a place of its
  // kind, the rest of the places are empty and filled at once; one still standing that the new numbers have no room
  // for stays on (`extra`), but nothing takes its place once it is gone.
  private rollPlaces(camp: Camp, tick: number): void {
    const standing = camp.places.filter((place) => place.id !== 0 && this.keepers.has(place.id))
    const places: Camp['places'] = this.campRoll(camp.kind).map((def) => {
      const kept = standing.findIndex((place) => place.def === def)
      if (kept < 0) return { id: 0, respawnAt: tick, def }
      const [place] = standing.splice(kept, 1)
      return { id: place.id, respawnAt: 0, def }
    })
    for (const place of standing) places.push({ id: place.id, respawnAt: 0, def: place.def, extra: true })
    camp.places = places
  }

  // A camp's rocks (see CAMP_ROCKS and campRockSpots in world-gen.ts) and its frostgrass (see `frostgrass` in
  // data/camps.json and campFrostgrassSpots), each put back on its spot if it was broken or picked: where that is open
  // ground, with nothing on it and nobody standing there.
  private refillRocks(context: CampContext, camp: Camp): void {
    const add = context.addRock
    if (!add) return
    const { rock, count } = CAMP_ROCKS[camp.kind]
    const refill = (kind: 'rock' | 'tin-rock' | 'copper-rock' | 'frostgrass', spots: ReadonlyArray<{ x: number; y: number }>): void => {
      for (const spot of spots) {
        if (context.world.entityAt(spot.x, spot.y) || context.world.floorAt(spot.x, spot.y) || groundBlocks(context.terrain, spot.x, spot.y)) continue
        const middle = tileMiddle(spot.x, spot.y)
        const on = (at: { x: number; y: number }): boolean => Math.abs(at.x - middle.x) < SUB && Math.abs(at.y - middle.y) < SUB
        if (this.keepers.list().some(on) || context.players.some((player) => on(player.position))) continue
        add(kind, spot.x, spot.y)
      }
    }
    refill(rock, campRockSpots(context.seed, camp.tileX, camp.tileY, count))
    // (Frostgrass only by a camp in the snow: see campFrostgrass.)
    refill(
      'frostgrass',
      campFrostgrassSpots(context.seed, camp.tileX, camp.tileY, count, campFrostgrass(context.terrain, { kind: camp.kind, x: camp.tileX, y: camp.tileY })),
    )
  }
}
