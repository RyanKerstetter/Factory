import {
  ANIMALS,
  BUILDINGS,
  chunkOfTile,
  fenceBoxes,
  wallBoxes,
  isWallKind,
  fenceMask,
  gateBoxes,
  gateIsOpen,
  isInsideWorld,
  graveyardBoxes,
  groundBlocks,
  boundsOf,
  biomeSiteAt,
  tileOfUnits,
  type BiomeSite,
  getItem,
  HUNGER_MAX,
  moveBox,
  overlapsSolid,
  PLAYER_REACH,
  Rng,
  setSlot,
  SUB,
  TPS,
  type AnimalDef,
  type AnimalInfo,
  type Entity,
  type FactoryWorld,
  type Inventory,
  type IsSolid,
  type ItemId,
  type PlayerPosition,
  type Sex,
  type Terrain,
  type WorldEvent,
} from '@factory/shared'
import type { z } from 'zod'
import type { AnimalSaveSchema } from '../../save/save-schema.ts'
import { boundStat, growTicks, isAdult, onRope, type Animal, type Goal, isAnimal } from '../mob.ts'
import { AnimalHunting } from './animal-hunting.ts'
import { AnimalRopes } from './animal-ropes.ts'
import type { Body } from '../bodies.ts'
import type { CommandContext, CommandOutcome } from '../../commands/command-context.ts'
import type { Dropped } from '../../combat/drops.ts'
import { looksNow, type HitEffects } from '../creatures.ts'
import type { MobStore } from '../mobs.ts'
import { HerdLife } from './herd-life.ts'
import type { Foe } from '../pets.ts'
import { followTo, stepToward } from '../steering.ts'

// The animals: chickens and deer in the forest, wolves in the mountains, cows on the meadow, spiders in the desert (see
// data/mobs), run by the server only (the skeletons and the frost lich are monsters: see monsters.ts). They are not part of the factory's
// simulation, so nothing here has to come out the same on every page; pages are sent where the animals are with the
// players' positions and what each one is (AnimalInfo) on the log. Their random numbers come from the room's seed, so
// a test sees the same animals do the same things.
//
// What one is is animal.ts's; what it does is in three parts, each with what it needs of the rest of them (a Herd):
// its life with its herd (herd-life.ts), hunting (animal-hunting.ts) and ropes (animal-ropes.ts). Here they are kept,
// saved, spawned, moved, hit, and run each tick.
//
// What an animal does, picked again every second or so (see HerdLife.decide), most pressing first:
// - (watching all the while, see `watch`) a skittish one (a deer) runs from any player who comes near, and its herd with
//   it; a hostile one (a wolf) goes for a player who comes onto its ground or hurts it, and its pack with
//   it, and bites them until they are knocked out or have got far enough away (see `hunt` in its file in data/mobs). A pack that
//   flanks (wolves) spreads out round its prey and darts in from different sides, falling back between bites;
// - just hit: run from whoever hit it, for FLEE_TICKS (and a stunned one stands, and a knocked one slides);
// - led on a rope: a slow, aimless wander, and the rope does the rest (see AnimalRopes.pull);
// - an adult that is well fed and ready: find a well-fed adult of the other sex and breed (a baby is born between them);
// - not well fed and getting hungry (half of `hungryAt`): eat what it likes from a feed trough nearby, which leaves it
//   well fed for `wellFedMinutes`. Grass never makes an animal well fed: only a feed trough does;
// - hungry (`hungryAt` or more): go to the nearest tuft of grass within `grassRadius` tiles and graze it away;
//   a little hungry (half of that): nibble a tuft only if one is right beside it;
// - away from the others of its kind: go back to them (not one that lives alone, a spider);
// - otherwise: wander a little, or stand.
// And, whatever it is doing, a spider spins a cobweb round itself now and then (see HerdLife.spin).
// The numbers (how fast it gets hungry, and so on) are each kind's `life` in its file in data/mobs.

// A walk that gets nowhere for this many ticks is given up.
const STUCK_TICKS = 30
// Food an animal could not get to is let be for this long (see `moveToward`).
const SHUN_TICKS = 20 * TPS

// Spawning. Each biome keeps a population of each kind that lives there (`population` in its file in data/mobs, for its size):
// when the world is made, it is filled to that; then every POPULATE_EVERY ticks, each biome a player is on is counted,
// and each kind short of it gets a herd POPULATE_CHANCE percent of the time, on its open ground at least SPAWN_AWAY
// tiles from every player (POPULATE_TRIES tries at a spot). A fifth of a wild herd are babies.
const POPULATE_EVERY = 30 * TPS
const POPULATE_CHANCE = 50
const POPULATE_TRIES = 20
const SPAWN_AWAY = 40
const WILD_BABIES = 20

// The animals, saved (see save.ts): each as its kind's key and what it is, and what the herd keeps between ticks. What
// each is doing, sliding or running from is not kept (it starts again standing), nor ropes players hold (players come
// back as new players, so a rope is put back in its leader's things: see GameRoom); one tied to a fence stays tied.
export type AnimalSave = z.infer<typeof AnimalSaveSchema>

// What the animals need from the room on a tick.
export type AnimalContext = {
  world: FactoryWorld
  seed: number
  // The land (water, and which biome is where).
  terrain: Terrain
  tick: number
  emit: (event: WorldEvent) => void
  // A new building's ID (a spider's cobweb).
  nextEntityId: () => number
  // Drops `count` of an item on the ground round a point.
  drop: (middle: PlayerPosition, salt: number, item: ItemId, count: number) => void
  // The players, whose positions the ropes pull on.
  // `rope`: how fast a rope is pulling them along (units a tick), while one is (see AnimalRopes.pull).
  players: ReadonlyArray<{ id: number; position: PlayerPosition; inventory: Inventory; rope?: { x: number; y: number }; aboard?: unknown }>
  // Whether a chunk has been grown yet; animals keep to ground that has.
  isGrown: (chunk: number) => boolean
  // Whether the animals in a chunk are run this tick: near a player, or where a player has built something (a farm keeps
  // going while they are away). Elsewhere they wait as they are.
  isActive: (chunk: number) => boolean
  // What players cannot walk into, for where a rope pulls a player.
  solidForPlayers: IsSolid
  // Hurts a player (bitten), from a point, pushing them `knockback` units away.
  hurtPlayer: (id: number, damage: number, from: PlayerPosition, knockback: number) => void
}

// What the parts of what an animal does (herd-life.ts, animal-hunting.ts, animal-ropes.ts) have of the rest of them:
// every animal (by ID, and in ID order), the animals' random numbers, the tick being run, what an animal cannot walk
// into, walking somewhere (straight, or round what is in the way), giving up what it is doing, and a new one.
export type Herd = {
  get(id: number): Animal | undefined
  list(): Animal[]
  readonly rng: Rng
  random(): number
  tick(): number
  blockedFor(animal: Animal, context: AnimalContext): IsSolid
  moveToward(context: AnimalContext, animal: Animal, x: number, y: number, pace: number, near: number): boolean
  pursue(context: AnimalContext, animal: Animal, x: number, y: number, pace: number, near: number): boolean
  giveUp(animal: Animal): void
  spawn(def: AnimalDef, x: number, y: number, options: { sex?: Sex; stats?: number[]; baby?: boolean }): Animal
}

export class Animals {
  private readonly rng: Rng
  private lastSpawn = 0
  // What animals cannot walk into on the tick being run: one for those that go through open gates, one for those that
  // do not (see `blockedFor`), made once a tick.
  private blocking?: { context: AnimalContext; throughGates: IsSolid; notThroughGates: IsSolid }
  // What they do (see each).
  private readonly life: HerdLife
  private readonly hunting: AnimalHunting
  private readonly ropes: AnimalRopes

  // `wild`: whether herds turn up by themselves (see `populate`).
  constructor(
    private readonly store: MobStore,
    seed: number,
    private readonly wild = true,
  ) {
    this.rng = new Rng((seed ^ 0x5eed_a11) >>> 0)
    const herd: Herd = {
      get: (id) => this.get(id),
      list: () => this.list(),
      rng: this.rng,
      random: () => this.random(),
      tick: () => this.store.tick(),
      blockedFor: (animal, context) => this.blockedFor(animal, context),
      moveToward: (context, animal, x, y, pace, near) => this.moveToward(context, animal, x, y, pace, near),
      pursue: (context, animal, x, y, pace, near) => this.pursue(context, animal, x, y, pace, near),
      giveUp: (animal) => this.giveUp(animal),
      spawn: (def, x, y, options) => this.spawn(def, x, y, options),
    }
    this.life = new HerdLife(herd)
    this.hunting = new AnimalHunting(herd)
    this.ropes = new AnimalRopes(herd)
  }

  // The animals, in ID order (as the set keeps them), and one by its ID (undefined if it is gone, or no animal).
  list(): Animal[] {
    return this.store.list().filter(isAnimal)
  }

  get(id: number): Animal | undefined {
    const mob = this.store.get(id)
    return mob && isAnimal(mob) ? mob : undefined
  }

  // Takes one away (let go, cleared away): not killed, it drops nothing.
  remove(id: number): void {
    if (this.get(id)) this.store.remove(id)
  }

  // ---- saving them

  toSave(): AnimalSave {
    return {
      nextId: this.store.nextId(),
      rng: this.rng.state,
      lastSpawn: this.lastSpawn,
      statKeys: Object.fromEntries(ANIMALS.map((def) => [def.kind, def.life.stats.map((stat) => stat.key)])),
      animals: this.list().map((animal) => ({
        id: animal.id,
        kind: animal.def.kind,
        x: animal.x,
        y: animal.y,
        sex: animal.life.sex,
        stats: [...animal.life.stats],
        age: animal.life.age,
        hp: animal.hp,
        hunger: animal.life.hunger,
        fedUntil: animal.life.fedUntil,
        breedReadyAt: animal.life.breedReadyAt,
        nextLayAt: animal.life.nextLayAt,
        milk: animal.life.milk,
        nextMilkAt: animal.life.nextMilkAt,
        wild: animal.life.wild,
        ...(animal.life.pack !== 0 ? { pack: animal.life.pack } : {}),
        ...(animal.life.post !== 0 ? { post: animal.life.post } : {}),
        ...(animal.life.webs?.length ? { webs: [...animal.life.webs] } : {}),
        ...(animal.life.home ? { home: [animal.life.home.x, animal.life.home.y] as [number, number] } : {}),
      })),
    }
  }

  // Puts saved animals in (in place of any there are). An animal of a kind the game no longer has is left out.
  loadSave(saved: AnimalSave): void {
    for (const animal of this.list()) this.store.remove(animal.id)
    this.store.setNextId(saved.nextId)
    this.rng.state = saved.rng >>> 0
    this.lastSpawn = saved.lastSpawn
    // In ID order, as they are kept (see CreatureSet.all).
    for (const animal of [...saved.animals].sort((a, b) => a.id - b.id)) {
      const def = ANIMALS.find((candidate) => candidate.kind === animal.kind)
      if (!def) continue
      // Each stat by its name: stats the kind has gained since are its base, and ones it has lost are dropped.
      const keys = saved.statKeys[animal.kind] ?? []
      const stats = def.life.stats.map((stat) => animal.stats[keys.indexOf(stat.key)] ?? stat.base)
      this.store.add({
        id: animal.id,
        def,
        x: animal.x,
        y: animal.y,
        hp: animal.hp,
        maxHp: def.hp,
        vx: 0,
        vy: 0,
        stunnedUntil: 0,
        target: 0,
        readyAt: 0,
        life: {
          sex: animal.sex,
          stats,
          age: animal.age,
          hunger: animal.hunger,
          fedUntil: animal.fedUntil,
          breedReadyAt: animal.breedReadyAt,
          nextLayAt: animal.nextLayAt,
          milk: animal.milk,
          nextMilkAt: animal.nextMilkAt,
          wild: animal.wild,
          ...(animal.home ? { home: { x: animal.home[0], y: animal.home[1] } } : {}),
          ...(animal.webs ? { webs: animal.webs } : {}),
          pack: animal.pack ?? 0,
          leader: 0,
          post: animal.post ?? 0,
          goal: { k: 'idle' },
          decideAt: 0,
          stuck: 0,
          fleeUntil: 0,
        },
        hunt: {},
      })
    }
  }

  // ---- reading them

  info(animal: Animal): AnimalInfo {
    return {
      id: animal.id,
      kind: animal.def.kind,
      sex: animal.life.sex,
      stats: animal.life.stats,
      growth: Math.min(100, Math.floor((animal.life.age * 100) / growTicks(animal))),
      hp: animal.hp,
      maxHp: animal.maxHp,
      hunger: Math.floor((animal.life.hunger * 100) / HUNGER_MAX),
      fed: animal.life.fedUntil > this.store.tick(),
      leader: animal.life.leader,
      ...(animal.life.post !== 0 ? { post: animal.life.post } : {}),
      milk: animal.life.milk,
      doing: this.doing(animal),
      ...(animal.target !== 0 ? { angry: true } : {}),
      ...(animal.hunt.roll
        ? {
            act: {
              k: animal.hunt.roll.k,
              angle: Math.round(animal.hunt.roll.angle * 100) / 100,
              ticks: animal.hunt.roll.until - animal.hunt.roll.at,
              at: animal.hunt.roll.at,
            },
          }
        : {}),
      ...(!animal.hunt.roll && animal.windup
        ? {
            act: {
              k: 'windup' as const,
              angle: Math.round(animal.windup.angle * 100) / 100,
              ticks: animal.windup.until - animal.windup.at,
              at: animal.windup.at,
            },
          }
        : {}),
      ...(animal.struckAt !== undefined ? { struck: animal.struckAt } : {}),
      ...(this.store.effectKinds(animal) ? { effects: this.store.effectKinds(animal) } : {}),
      ...(animal.poisoned ? { poisoned: true } : {}),
    }
  }

  // What it is doing, in a few words.
  private doing(animal: Animal): string {
    if (animal.stunnedUntil > this.store.tick()) return 'stunned'
    if (animal.life.fleeUntil > this.store.tick()) return 'running away'
    if (animal.hunt.roll) return animal.hunt.roll.k === 'curl' ? 'curling up to roll' : 'rolling'
    if (animal.hunt.guarding) return 'charging'
    if (animal.target !== 0) return 'hunting'
    if (animal.life.leader !== 0) return 'being led'
    if (animal.life.post !== 0) return 'tied up'
    switch (animal.life.goal.k) {
      case 'idle':
        return 'standing'
      case 'walk':
        return 'walking'
      case 'graze':
        return animal.life.goal.eating > 0 ? 'grazing' : 'going to grass'
      case 'feed':
        return 'going to the feed trough'
      case 'mate':
        return 'going to its mate'
      case 'hunt':
        return 'hunting'
      case 'guard':
        return 'charging'
    }
  }

  // An animal as a pet sees it, to fight (see Foe): a hunting one is hostile, and its last bite (or roll) at the player
  // it is after is its attack on them.
  foe(animal: Animal): Foe {
    return {
      id: animal.id,
      x: animal.x,
      y: animal.y,
      halfSize: animal.def.halfSize,
      after: animal.target,
      ...(animal.target !== 0 && (animal.struckAt !== undefined || animal.hunt.roll)
        ? { attacked: { player: animal.target, at: animal.hunt.roll?.at ?? animal.struckAt ?? 0 } }
        : {}),
      hostile: animal.def.hunt !== undefined,
    }
  }

  // ---- making them

  // A new animal. Without `stats`, it is a wild one: each stat its base, give or take its spread.
  spawn(def: AnimalDef, x: number, y: number, options: { sex?: Sex; stats?: number[]; baby?: boolean } = {}): Animal {
    const stats = options.stats ?? def.life.stats.map((stat) => boundStat(stat.base + (this.random() * 2 - 1) * stat.spread, stat))
    // (Its sex is drawn before its hunger.)
    const animal: Animal = {
      id: this.store.newId(),
      def,
      x,
      y,
      hp: def.hp,
      maxHp: def.hp,
      vx: 0,
      vy: 0,
      stunnedUntil: 0,
      target: 0,
      readyAt: 0,
      life: {
        sex: options.sex ?? (this.rng.nextInt(2) === 0 ? 'f' : 'm'),
        stats,
        age: 0,
        hunger: this.rng.nextInt(400),
        fedUntil: 0,
        breedReadyAt: 0,
        nextLayAt: 0,
        milk: 0,
        nextMilkAt: 0,
        leader: 0,
        post: 0,
        wild: options.stats === undefined,
        goal: { k: 'idle' },
        decideAt: 0,
        stuck: 0,
        fleeUntil: 0,
        pack: 0,
        ...(def.life.home ? { home: { x, y } } : {}),
      },
      hunt: {},
    }
    if (!options.baby) animal.life.age = growTicks(animal)
    return this.store.add(animal)
  }

  // A herd of a kind round a point (units), on tiles it can stand on. Gives how many there are. A pack of hunters is
  // one pack, and none turns up within its `territory` of a wolf of another pack of its kind (see `hunt`).
  spawnHerd(context: AnimalContext, def: AnimalDef, x: number, y: number): number {
    const territory = def.hunt?.territory
    if (territory !== undefined) {
      for (const other of this.list()) {
        if (other.def === def && Math.hypot(other.x - x, other.y - y) < territory) return 0
      }
    }
    let pack = 0
    // One that lives alone turns up alone.
    const count = def.life.solitary ? 1 : def.life.herd[0] + this.rng.nextInt(def.life.herd[1] - def.life.herd[0] + 1)
    let made = 0
    for (let n = 0; n < count; n++) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const px = x + Math.round((this.random() * 2 - 1) * 2 * SUB)
        const py = y + Math.round((this.random() * 2 - 1) * 2 * SUB)
        if (overlapsSolid({ x: px, y: py }, this.blockedFor({ life: { leader: 0 } }, context), def.halfSize)) continue
        // The first two are one of each, so a herd can breed (one alone is either).
        const sex: Sex | undefined = count < 2 ? undefined : n === 0 ? 'f' : n === 1 ? 'm' : undefined
        const baby = n >= 2 && this.rng.nextInt(100) < WILD_BABIES
        const spawned = this.spawn(def, px, py, { ...(sex ? { sex } : {}), baby })
        if (baby) spawned.life.age = this.rng.nextInt(growTicks(spawned))
        if (territory !== undefined) {
          pack ||= spawned.id
          spawned.life.pack = pack
        }
        made++
        break
      }
    }
    return made
  }

  // ---- each tick

  step(context: AnimalContext): void {
    const { tick } = context
    this.life.onTick(context)
    const stepped: Animal[] = []
    for (const animal of this.list()) {
      // Only where something is going on (see `isActive`): elsewhere it waits as it is, unless it is on a rope.
      if (!onRope(animal) && !context.isActive(chunkOfTile(tileOfUnits(animal.x), tileOfUnits(animal.y)))) continue
      stepped.push(animal)
      this.life.live(context, animal)
      this.store.slide(animal, this.blockedFor(animal, context))
      if (animal.stunnedUntil > tick) continue
      if (looksNow(animal, tick)) this.watch(context, animal)
      if (tick >= animal.life.decideAt) this.life.decide(context, animal)
      this.act(context, animal)
    }
    // Ones of a kind crowding together spread apart a little (not one rolling).
    this.store.unclump(
      stepped.filter((animal) => animal.hunt.roll?.k !== 'roll' && this.store.has(animal.id)),
      (animal) => this.blockedFor(animal, context),
    )
    this.ropes.pull(context)
    if (this.wild && tick - this.lastSpawn >= POPULATE_EVERY) {
      this.lastSpawn = tick
      this.populate(context)
    }
  }

  // Watching for players: a skittish animal runs from a player who comes near, and its herd with it (see HerdLife.watch);
  // a hostile one goes for a player who comes near (see AnimalHunting.watch).
  private watch(context: AnimalContext, animal: Animal): void {
    const { def } = animal
    // A skittish one runs even on a rope (and drags whoever holds it); anything else on a rope just follows.
    if (onRope(animal) && def.life.temper !== 'skittish') return
    if (def.life.temper === 'skittish' && def.life.fleeRadius > 0) {
      this.life.watch(context, animal)
      return
    }
    this.hunting.watch(context, animal)
  }

  // What it is doing goes on: a hunt (see animal-hunting.ts), or anything else (see herd-life.ts).
  private act(context: AnimalContext, animal: Animal): void {
    const goal = animal.life.goal
    if (goal.k === 'hunt') this.hunting.chase(context, animal)
    else if (goal.k === 'guard') this.hunting.guard(context, animal)
    else this.life.act(context, animal, goal)
  }

  // A player has been knocked out: every hunter after them stops, and goes back to what it was doing.
  forgetPlayer(playerId: number): void {
    this.hunting.forgetPlayer(playerId)
  }

  // Goes towards a point like `moveToward`, but round what is in the way (see `followTo` in steering.ts). Gives whether
  // it is within `near` of the point.
  private pursue(context: AnimalContext, animal: Animal, x: number, y: number, pace: number, near: number): boolean {
    return followTo(
      animal,
      x,
      y,
      near,
      this.blockedFor(animal, context),
      context.tick,
      (tx, ty, within) => this.moveToward(context, animal, tx, ty, pace, within),
      animal.def.halfSize,
    )
  }

  private giveUp(animal: Animal): void {
    animal.life.goal = { k: 'idle' }
    animal.life.decideAt = Math.min(animal.life.decideAt, this.store.tick() + 10)
  }

  // Walks towards a point at `pace` times the animal's speed. Gives whether it is within `near` of it. A walk that
  // gets nowhere for STUCK_TICKS is given up (and food it could not get to, grass through a fence, is let be for
  // SHUN_TICKS, so it does not walk into the fence after it again and again).
  private moveToward(context: AnimalContext, animal: Animal, x: number, y: number, pace: number, near: number): boolean {
    const speed = Math.max(1, Math.round(animal.def.speed * pace * (isAdult(animal) ? 1 : 0.8)))
    const was = { x: animal.x, y: animal.y }
    if (stepToward(animal, animal.def.halfSize, x, y, speed, near, this.blockedFor(animal, context))) {
      animal.life.stuck = 0
      return true
    }
    if (animal.x !== was.x || animal.y !== was.y) animal.life.stuck = 0
    else if (++animal.life.stuck >= STUCK_TICKS) {
      animal.life.stuck = 0
      const food = animal.life.goal.k === 'graze' ? animal.life.goal.grass : animal.life.goal.k === 'feed' ? animal.life.goal.feeder : 0
      if (food !== 0) animal.life.shunned = { id: food, until: context.tick + SHUN_TICKS }
      this.giveUp(animal)
    }
    return false
  }

  // What an animal cannot walk into: anything that blocks animals (a fence's post and rails; a gate's rail, and, open,
  // the gate itself unless it is being led through on a rope or is going for food), and ground that has not been grown
  // yet. So animals do not wander out through a gate left open.
  blockedFor(animal: { life: { leader: number; goal?: Goal } }, context: AnimalContext): IsSolid {
    const { leader, goal } = animal.life
    const throughGates = leader !== 0 || goal?.k === 'graze' || goal?.k === 'feed' || goal?.k === 'hunt'
    if (this.blocking?.context !== context) {
      const kindAt = (x: number, y: number): Entity['kind'] | undefined => context.world.entityAt(x, y)?.kind
      const players = context.players.map((player) => player.position)
      const blocks =
        (through: boolean): IsSolid =>
        (x, y) => {
          if (!isInsideWorld(x, y) || !context.isGrown(chunkOfTile(x, y)) || groundBlocks(context.terrain, x, y)) return true
          const grave = graveyardBoxes(context.terrain, x, y)
          if (grave) return grave
          const entity = context.world.entityAt(x, y)
          if (!entity || !BUILDINGS[entity.kind].blocksAnimals) return false
          if (entity.kind === 'fence') return fenceBoxes(fenceMask(kindAt, x, y))
          if (isWallKind(entity.kind)) return wallBoxes(fenceMask(kindAt, x, y))
          if (entity.kind === 'gate' || entity.kind === 'wood-door')
            return gateIsOpen(entity, players) ? !through : gateBoxes(fenceMask(kindAt, x, y), entity.kind)
          // A solid building stands in the way with its own shape (a barrel's round, a tree's trunk).
          return boundsOf(entity.kind, entity.dir) ?? true
        }
      this.blocking = { context, throughGates: blocks(true), notThroughGates: blocks(false) }
    }
    return throughGates ? this.blocking.throughGates : this.blocking.notThroughGates
  }

  // Each animal as a body, to be kept from standing on any other body (see bodies.ts): pushed, it is kept out of what
  // it cannot walk into.
  // Only those that are run (see `isActive`): the rest stand still, and so cannot be on top of each other.
  bodies(context: AnimalContext): Body[] {
    // (One rolling goes through whoever is in its way.)
    const run = this.list().filter(
      (animal) => animal.hunt.roll?.k !== 'roll' && (onRope(animal) || context.isActive(chunkOfTile(tileOfUnits(animal.x), tileOfUnits(animal.y)))),
    )
    return run.map((animal) => ({
      x: animal.x,
      y: animal.y,
      half: animal.def.halfSize,
      mass: animal.def.mass,
      move: (dx, dy) => {
        Object.assign(animal, moveBox(animal, dx, dy, animal.def.halfSize, this.blockedFor(animal, context)))
        return { x: animal.x, y: animal.y }
      },
    }))
  }

  // ---- what players do to them

  // An animal is hurt: it loses `amount` hp, is knocked back (`knockback` units, away from `from`) and stunned (`stun`
  // ticks), and runs from `from` (a skittish one's herd with it); a hostile one goes for the player who hurt it (`by`),
  // with its pack, instead. Gives what it drops if that killed it (a grown one: its meat, about as much as its meat
  // stat, and the rest, as in its file in data/mobs; a baby nothing; and the rope, if it was on one), or undefined if it lives.
  damage(id: number, amount: number, from: PlayerPosition, tick: number, effects: HitEffects = {}, by = 0): Dropped | undefined {
    const animal = this.get(id)
    if (!animal) return undefined
    animal.life.hurtAt = tick
    this.store.takeBlow(animal, amount, from, tick, effects)
    // Drawing back to bite, a hit stops the bite (poison working on it does not).
    if (!effects.quiet) animal.windup = undefined
    // Poison working on it: nothing more to it than the health lost.
    if (animal.hp > 0 && effects.quiet) return undefined
    if (animal.hp > 0) {
      // A hostile one (or a bull called) goes for whoever hurt it; anything else runs.
      if (!this.hunting.hurt(animal, tick, by)) this.life.runFrom(animal, from, tick, effects.stun ?? 0)
      return undefined
    }
    const drops: Array<[string, number]> = []
    if (onRope(animal)) drops.push(['rope', 1])
    if (isAdult(animal)) {
      for (const drop of animal.def.drops) {
        const key = getItem(drop.item).key
        if (drop.stat !== undefined) drops.push([key, Math.max(1, Math.round(animal.life.stats[drop.stat] + this.random() - 0.5))])
        else drops.push([key, drop.min + this.rng.nextInt(drop.max - drop.min + 1)])
      }
    }
    return drops
  }

  // Using something on an animal: a rope puts it on a lead, or takes the player's own lead off again (see
  // AnimalRopes.lead); otherwise a cow with milk is milked.
  interact(context: CommandContext, id: number, slot: number): CommandOutcome {
    const animal = this.get(id)
    const { player } = context
    if (!animal) return { ok: false, why: 'animalGone' }
    if (Math.hypot(player.position.x - animal.x, player.position.y - animal.y) > PLAYER_REACH) return { ok: false, why: 'reach' }
    const led = this.ropes.lead(context, animal, slot)
    if (led) return led
    const held = player.inventory.slots[slot]
    // Milking fills the empty bucket in hand (it becomes a bucket of milk), one bucket a time: she keeps the rest of
    // her milk for the next.
    if (animal.def.life.milk !== undefined && held && held.count > 0 && getItem(held.item).bucket === 'empty') {
      if (animal.life.milk === 0 || !isAdult(animal) || animal.life.sex !== 'f') return { ok: false, why: 'noMilk' }
      animal.life.milk--
      setSlot(held, animal.def.life.milk, 1)
      return { ok: true }
    }
    return { ok: false, why: 'nothingToDo' }
  }

  // Ties an animal to a fence (see AnimalRopes.tie).
  tie(context: CommandContext, id: number, fence: { id: number; x: number; y: number }): CommandOutcome {
    return this.ropes.tie(context, id, fence)
  }

  // The animal tied to a fence (its entity ID), if one is.
  tiedTo(fence: number): Animal | undefined {
    return this.ropes.tiedTo(fence)
  }

  // Unties the animal tied to a fence, giving the rope to the player (or dropping it, if they have no room).
  untie(context: CommandContext, fence: number): boolean {
    return this.ropes.untie(context, fence)
  }

  // ---- spawning

  // Keeps each island stocked (see POPULATE_EVERY): in each biome a player is on (or, `everywhere`, every biome, all
  // at once: when the world is made), each kind that lives there with fewer wild ones in it than its `population` asks
  // for gets a herd, now and then (POPULATE_CHANCE; `everywhere`, until it has enough), on open ground of the biome
  // well away from every player (SPAWN_AWAY), so herds are never seen turning up. The kind furthest short goes first.
  populate(context: AnimalContext, everywhere = false): void {
    if (!this.wild) return
    for (const site of context.terrain.sites) {
      if (
        !everywhere &&
        !context.players.some((player) => biomeSiteAt(context.terrain, tileOfUnits(player.position.x), tileOfUnits(player.position.y)) === site)
      )
        continue
      const area = Math.PI * site.radius * site.radius
      const short = ANIMALS.filter((def) => def.life.population > 0 && def.life.biomes.includes(site.biome.key))
        .map((def) => ({ def, wanted: Math.round((def.life.population * area) / 10_000), have: this.wildIn(context, def, site) }))
        .filter((kind) => kind.have < kind.wanted)
        .sort((a, b) => a.have / a.wanted - b.have / b.wanted)
      for (const kind of short) {
        if (!everywhere) {
          if (this.random() * 100 >= POPULATE_CHANCE) continue
          this.herdIn(context, kind.def, site)
          continue
        }
        // At the start, herds until there are enough (or no room is found for one).
        while (kind.have < kind.wanted) {
          const made = this.herdIn(context, kind.def, site)
          if (made === 0) break
          kind.have += made
        }
      }
    }
  }

  // How many wild ones of a kind are in a biome.
  private wildIn(context: AnimalContext, def: AnimalDef, site: BiomeSite): number {
    let count = 0
    for (const animal of this.list()) {
      if (animal.life.wild && animal.def === def && biomeSiteAt(context.terrain, tileOfUnits(animal.x), tileOfUnits(animal.y)) === site) count++
    }
    return count
  }

  // A herd of a kind somewhere in a biome: a tile of it, grown, open, and SPAWN_AWAY tiles from every player (a few
  // tries). Gives how many there are (0 if no place would do).
  private herdIn(context: AnimalContext, def: AnimalDef, site: BiomeSite): number {
    for (let attempt = 0; attempt < POPULATE_TRIES; attempt++) {
      const angle = this.random() * Math.PI * 2
      const reach = Math.sqrt(this.random()) * site.radius
      const tileX = Math.floor(site.x + Math.cos(angle) * reach)
      const tileY = Math.floor(site.y + Math.sin(angle) * reach)
      if (biomeSiteAt(context.terrain, tileX, tileY) !== site || !context.isGrown(chunkOfTile(tileX, tileY))) continue
      const x = tileX * SUB + SUB / 2
      const y = tileY * SUB + SUB / 2
      if (context.players.some((player) => Math.hypot(player.position.x - x, player.position.y - y) < SPAWN_AWAY * SUB)) continue
      if (overlapsSolid({ x, y }, this.blockedFor({ life: { leader: 0 } }, context), def.halfSize)) continue
      const made = this.spawnHerd(context, def, x, y)
      if (made > 0) return made
    }
    return 0
  }

  private random(): number {
    return this.rng.nextU32() / 0x1_0000_0000
  }
}
