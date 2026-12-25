import {
  chunkOfTile,
  chunksAround,
  createEntity,
  entityToState,
  floorDiv,
  groundBlocks,
  HUNGER_MAX,
  isInsideWorld,
  NO_ITEM,
  SUB,
  tileOfUnits,
  TPS,
  type Entity,
  type PlayerPosition,
} from '@factory/shared'
import { boundStat, isAdult, onRope, statOf, type Animal, type Goal } from '../mob.ts'
import { nearestPlayer } from '../creatures.ts'
import type { AnimalContext, Herd } from './animal-context.ts'

// An animal's life with its herd (see animals.ts for what it does when, and each kind's `life` in its file in data/mobs
// for the numbers): growing up and getting hungry, healing, laying eggs and making milk, eating (grass, or from a feed
// trough), breeding, keeping with its herd (or to its home), wandering, and running away: a skittish one from players
// who come near, with its herd, and any from a blow. And a spider's cobwebs.

// A tuft of grass takes GRAZE_TICKS to eat; one this close (tiles) is nibbled even when the animal is only a little hungry.
const GRAZE_TICKS = 45
const NIBBLE_RADIUS = 3
// An animal that has just been hit runs from whoever hit it for FLEE_TICKS, at FLEE_PACE times its speed, FLEE_DISTANCE
// tiles.
const FLEE_TICKS = 3 * TPS
const FLEE_PACE = 1.8
const FLEE_DISTANCE = 7
// An animal hurt heals by itself, once it has gone ANIMAL_HEAL_DELAY_TICKS without being hurt: a share of its full
// health (1 / ANIMAL_HEAL_STEPS, at least a point) every ANIMAL_HEAL_EVERY_TICKS, back to whole.
const ANIMAL_HEAL_DELAY_TICKS = 10 * TPS
const ANIMAL_HEAL_EVERY_TICKS = TPS
const ANIMAL_HEAL_STEPS = 20
// How far an animal looks, in tiles: for others of its kind, a feed trough, and a mate. It stays within HERD_SPREAD of
// the middle of its herd.
const HERD_RADIUS = 10
const HERD_SPREAD = 3
const FEEDER_RADIUS = 10
const MATE_RADIUS = 8
// How far (tiles) one that keeps to a home (a spider) wanders from it before it goes back.
const HOME_KEEP = 1.5
// A pack keeps away from other packs of its kind: one of them within half its `territory` of it, it walks off away from
// them, AVOID_TILES tiles at a time.
const AVOID_TILES = 8
// How far (tiles) a skittish one runs from a player before it looks again.
const SPOOK_DISTANCE = 22

export class HerdLife {
  // Whether a tile is open land an animal can run over (not the sea or a pond, and grown), as of the last tick run:
  // for picking a way to run (see `fleeTo`).
  private open?: (x: number, y: number) => boolean

  constructor(private readonly herd: Herd) {}

  // The tick begins (before any animal is run on it).
  onTick(context: AnimalContext): void {
    this.open = (x, y) => isInsideWorld(x, y) && context.isGrown(chunkOfTile(x, y)) && !groundBlocks(context.terrain, x, y)
  }

  // A tick of its life, whatever it is doing: it grows older and hungrier, heals, lays or makes milk, and spins.
  live(context: AnimalContext, animal: Animal): void {
    const { tick } = context
    animal.life.age++
    if (tick % animal.def.life.hungerEvery === 0) animal.life.hunger = Math.min(HUNGER_MAX, animal.life.hunger + 1)
    this.heal(animal, tick)
    this.produce(context, animal)
    this.spin(context, animal)
  }

  // An animal hurt heals a little, now and then, once it has gone a while without being hurt (see ANIMAL_HEAL_DELAY_TICKS).
  private heal(animal: Animal, tick: number): void {
    if (animal.hp <= 0 || animal.hp >= animal.def.hp) return
    if (animal.life.hurtAt !== undefined && tick - animal.life.hurtAt < ANIMAL_HEAL_DELAY_TICKS) return
    if ((tick + animal.id) % ANIMAL_HEAL_EVERY_TICKS !== 0) return
    animal.hp = Math.min(animal.def.hp, animal.hp + Math.max(1, Math.ceil(animal.def.hp / ANIMAL_HEAL_STEPS)))
  }

  // Eggs and milk.
  private produce(context: AnimalContext, animal: Animal): void {
    if (!isAdult(animal) || animal.life.sex !== 'f') return
    const { def } = animal
    if (def.life.lays !== undefined) {
      const every = Math.round(statOf(animal, 'eggTime') * TPS)
      if (animal.life.nextLayAt === 0) animal.life.nextLayAt = context.tick + every
      else if (context.tick >= animal.life.nextLayAt) {
        animal.life.nextLayAt = context.tick + every
        context.drop(animal, animal.id, def.life.lays, 1)
      }
    }
    if (def.life.milk !== undefined && animal.life.milk < Math.round(statOf(animal, 'milk')) && context.tick >= animal.life.nextMilkAt) {
      if (animal.life.nextMilkAt !== 0) animal.life.milk++
      animal.life.nextMilkAt = context.tick + def.life.milkEvery
    }
  }

  // A spider spins a cobweb now and then (its kind's `webs`: about every `every`, give or take a half), on a free tile
  // of land within `radius` tiles of it, while fewer than `most` of the cobwebs it has spun still stand, wherever they
  // are (it wanders off from them): once one is broken it may spin another.
  private spin(context: AnimalContext, animal: Animal): void {
    const webs = animal.def.life.webs
    if (!webs) return
    const { tick } = context
    const next = (): number => tick + Math.round(webs.every * (0.5 + this.herd.random()))
    if (animal.life.nextWebAt === undefined) {
      animal.life.nextWebAt = next()
      return
    }
    if (tick < animal.life.nextWebAt) return
    animal.life.nextWebAt = next()
    const standing = (animal.life.webs ?? []).filter((id) => context.world.entity(id)?.kind === 'cobweb')
    animal.life.webs = standing
    if (standing.length >= webs.most) return
    const tx = tileOfUnits(animal.x)
    const ty = tileOfUnits(animal.y)
    const reach = webs.radius
    for (let attempt = 0; attempt < 8; attempt++) {
      const x = tx - reach + this.herd.rng.nextInt(reach * 2 + 1)
      const y = ty - reach + this.herd.rng.nextInt(reach * 2 + 1)
      if (!isInsideWorld(x, y) || !context.isGrown(chunkOfTile(x, y)) || context.world.entityAt(x, y) || groundBlocks(context.terrain, x, y)) continue
      const id = context.nextEntityId()
      context.emit({ t: 'add', entity: entityToState(createEntity(id, 'cobweb', x, y, 0, NO_ITEM)) })
      standing.push(id)
      return
    }
  }

  // A skittish animal (one with a `fleeRadius`) watching for players: it runs from the nearest one near, and its herd
  // with it.
  watch(context: AnimalContext, animal: Animal): void {
    const threat = nearestPlayer(context.players, animal, animal.def.life.fleeRadius, () => true, 'last')
    // Already running, with a while to go: it keeps on the way it is going.
    if (!threat || animal.life.fleeUntil > context.tick + FLEE_TICKS / 2) return
    this.spookHerd(animal, threat.position, context.tick)
  }

  // What it does next, picked again every second or so (see animals.ts for what it picks, most pressing first).
  decide(context: AnimalContext, animal: Animal): void {
    const { tick } = context
    animal.life.decideAt = tick + 20 + this.herd.rng.nextInt(30)
    // Running from a hit, hunting, or busy with something that is still going: carry on.
    if (animal.life.fleeUntil > tick || animal.target !== 0) return
    // On its way to food (not yet eating): it looks again, and goes for what it would pick now if that is something
    // else (a feed trough filled meanwhile, the grass it was after gone to another).
    if ((animal.life.goal.k === 'graze' && animal.life.goal.eating === 0) || animal.life.goal.k === 'feed') {
      const now = this.foodGoal(context, animal)
      const same = (goal: Goal): boolean =>
        (goal.k === 'graze' && animal.life.goal.k === 'graze' && goal.grass === animal.life.goal.grass) ||
        (goal.k === 'feed' && animal.life.goal.k === 'feed' && goal.feeder === animal.life.goal.feeder)
      if (now && !same(now)) animal.life.goal = now
      return
    }
    if (animal.life.goal.k === 'graze' || animal.life.goal.k === 'mate' || animal.life.goal.k === 'hunt' || animal.life.goal.k === 'guard') return
    if (onRope(animal)) {
      animal.life.goal = this.wanderGoal(animal, 1.5, 0.35)
      return
    }
    // One that keeps to a home (a spider) goes back to it whenever it is away from it, and wanders only a little way
    // round it.
    const home = animal.life.home
    if (home) {
      if (Math.hypot(home.x - animal.x, home.y - animal.y) > HOME_KEEP * SUB) {
        animal.life.goal = { k: 'walk', x: home.x, y: home.y, pace: 0.8 }
        return
      }
      animal.life.goal =
        this.herd.rng.nextInt(100) < 30
          ? {
              k: 'walk',
              x: home.x + Math.round((this.herd.random() * 2 - 1) * HOME_KEEP * SUB),
              y: home.y + Math.round((this.herd.random() * 2 - 1) * HOME_KEEP * SUB),
              pace: 0.4,
            }
          : { k: 'idle' }
      return
    }
    const fed = animal.life.fedUntil > tick
    // However many there are already: a farm can grow as big as its feed troughs keep it fed.
    if (isAdult(animal) && fed && tick >= animal.life.breedReadyAt) {
      const partner = this.nearest(animal, MATE_RADIUS, (other) => this.canMate(animal, other, tick))
      if (partner) {
        animal.life.goal = { k: 'mate', partner: partner.id }
        return
      }
    }
    const food = this.foodGoal(context, animal)
    if (food) {
      animal.life.goal = food
      return
    }
    // A hunter keeps away from other packs of its kind: one near, it walks off away from it.
    const hunt = animal.def.hunt
    if (hunt && animal.life.pack !== 0) {
      const rival = this.nearest(animal, hunt.territory / 2 / SUB, (other) => other.def === animal.def && other.life.pack !== animal.life.pack)
      if (rival) {
        const to = this.fleeTo(animal, rival, AVOID_TILES)
        animal.life.goal = { k: 'walk', x: to.x, y: to.y, pace: 0.8 }
        return
      }
    }
    const middle = this.herdMiddle(animal)
    if (middle && Math.hypot(middle.x - animal.x, middle.y - animal.y) > HERD_SPREAD * SUB) {
      const spread = 1.5 * SUB
      animal.life.goal = {
        k: 'walk',
        x: middle.x + Math.round((this.herd.random() * 2 - 1) * spread),
        y: middle.y + Math.round((this.herd.random() * 2 - 1) * spread),
        pace: 0.8,
      }
      return
    }
    animal.life.goal = this.herd.rng.nextInt(100) < 40 ? this.wanderGoal(animal, 3, 0.45) : { k: 'idle' }
  }

  // What it is doing goes on (anything but a hunt: see animal-hunting.ts): walking, grazing, eating from a feed trough,
  // going to its mate.
  act(context: AnimalContext, animal: Animal, goal: Exclude<Goal, { k: 'hunt' } | { k: 'guard' }>): void {
    switch (goal.k) {
      case 'idle':
        return
      case 'walk':
        if (this.herd.moveToward(context, animal, goal.x, goal.y, goal.pace, 0.15 * SUB)) animal.life.goal = { k: 'idle' }
        return
      case 'graze': {
        const grass = context.world.entity(goal.grass)
        if (!grass || grass.kind !== 'grass') {
          this.herd.giveUp(animal)
          return
        }
        if (!this.herd.moveToward(context, animal, goal.x, goal.y, 1, 0.35 * SUB)) return
        goal.eating++
        if (goal.eating < GRAZE_TICKS) return
        context.emit({ t: 'remove', id: grass.id })
        animal.life.hunger = Math.max(0, animal.life.hunger - animal.def.life.grassFills)
        this.herd.giveUp(animal)
        return
      }
      case 'feed': {
        const feeder = context.world.entity(goal.feeder)
        const food = feeder?.kind === 'feeder' ? feeder.inv.slots.find((slot) => slot.count > 0 && animal.def.life.foods.has(slot.item)) : undefined
        if (!feeder || !food) {
          this.herd.giveUp(animal)
          return
        }
        // A feed trough is solid, so it is eaten from beside it.
        if (!this.herd.moveToward(context, animal, goal.x, goal.y, 1, 0.6 * SUB + animal.def.halfSize)) return
        context.emit({ t: 'inv', id: feeder.id, item: food.item, delta: -1 })
        animal.life.wild = false
        animal.life.fedUntil = context.tick + animal.def.life.wellFed
        animal.life.hunger = 0
        this.herd.giveUp(animal)
        return
      }
      case 'mate': {
        const partner = this.herd.get(goal.partner)
        if (!partner || !this.canMate(animal, partner, context.tick)) {
          this.herd.giveUp(animal)
          return
        }
        if (!this.herd.moveToward(context, animal, partner.x, partner.y, 1, 0.9 * SUB)) return
        this.breed(animal, partner, context.tick)
        return
      }
    }
  }

  // An animal hit (one that does not go for whoever hit it: see AnimalHunting.hurt) runs from where the blow came
  // from: a skittish one with its herd (stunned first, for `stun` ticks), anything else by itself.
  runFrom(animal: Animal, from: PlayerPosition, tick: number, stun: number): void {
    if (animal.def.life.temper === 'skittish' && !onRope(animal)) {
      animal.life.fleeUntil = 0
      this.spookHerd(animal, from, tick)
      animal.life.fleeUntil += stun
      animal.life.decideAt = animal.life.fleeUntil
      return
    }
    animal.life.fleeUntil = tick + stun + FLEE_TICKS
    const to = this.fleeTo(animal, from, FLEE_DISTANCE)
    animal.life.goal = { k: 'walk', x: to.x, y: to.y, pace: FLEE_PACE }
    animal.life.decideAt = animal.life.fleeUntil
  }

  // Sets an animal running from a point (a little to one side or the other), and the rest of its herd near it.
  private spookHerd(animal: Animal, from: PlayerPosition, tick: number): void {
    this.spook(animal, from, tick)
    for (const other of this.herd.list()) {
      if (other === animal || other.def !== animal.def || onRope(other) || other.life.fleeUntil > tick) continue
      if (Math.hypot(other.x - animal.x, other.y - animal.y) <= HERD_RADIUS * SUB) this.spook(other, from, tick)
    }
  }

  private spook(animal: Animal, from: PlayerPosition, tick: number): void {
    const to = this.fleeTo(animal, from, SPOOK_DISTANCE, (this.herd.random() - 0.5) * 1.2)
    animal.life.fleeUntil = Math.max(animal.life.fleeUntil, tick + FLEE_TICKS)
    animal.life.goal = { k: 'walk', x: to.x, y: to.y, pace: animal.def.life.fleePace }
    animal.life.decideAt = animal.life.fleeUntil
  }

  // Where an animal runs to from a threat at `from`, up to `distance` tiles: straight away (turned by `turn`), unless
  // the land runs out that way (the sea, a pond, ground not grown yet: `open`), when it turns aside, trying a
  // sixteenth of a turn more at a time either way, and takes the way that leaves it furthest from the threat, so it
  // runs along the shore and out of a corner rather than into the water. Only the land counts: a fence is not
  // looked for, so a herd can still be penned in.
  private fleeTo(animal: Animal, from: PlayerPosition, distance: number, turn = 0): PlayerPosition {
    const base = Math.atan2(animal.y - from.y, animal.x - from.x) + turn
    const open = this.open
    const straight = { x: animal.x + Math.round(Math.cos(base) * distance * SUB), y: animal.y + Math.round(Math.sin(base) * distance * SUB) }
    if (!open) return straight
    const half = animal.def.halfSize
    // How many whole tiles it can run that way before the land runs out (its body and all).
    const runOf = (angle: number): number => {
      const ux = Math.cos(angle)
      const uy = Math.sin(angle)
      for (let step = 1; step <= distance; step++) {
        const x = animal.x + ux * (step * SUB + half)
        const y = animal.y + uy * (step * SUB + half)
        if (!open(Math.floor(x / SUB), Math.floor(y / SUB))) return step - 1
      }
      return distance
    }
    let best = straight
    let bestScore = Number.NEGATIVE_INFINITY
    for (let i = 0; i < 16; i++) {
      // 0, then a sixteenth each way, then two...
      const angle = base + (i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 === 1 ? 1 : -1) * (Math.PI / 8))
      const run = runOf(angle)
      if (run === 0) continue
      const end = { x: animal.x + Math.round(Math.cos(angle) * run * SUB), y: animal.y + Math.round(Math.sin(angle) * run * SUB) }
      // As far from the threat as it gets, and a run cut short counts for less (it would soon be stuck again).
      const score = Math.hypot(end.x - from.x, end.y - from.y) - (distance - run) * SUB * 0.5
      if (run === distance && i === 0) return end
      if (score > bestScore) {
        best = end
        bestScore = score
      }
    }
    return best
  }

  // What a hungry animal goes for, if anything. Well fed (from a feed trough), nothing: it does not graze. Else a feed trough
  // with something it eats, once it is getting hungry, wherever grass is (a chicken goes to its seed box, not the grass
  // through the fence); and with such a box in reach, it waits for that rather than eat grass (a farm's planted grass
  // is left to grow). With none: hungry, the nearest grass it can see, or, a little hungry, a tuft right beside it.
  // Never what it could not get to a moment ago (`shunned`).
  private foodGoal(context: AnimalContext, animal: Animal): Goal | undefined {
    const { life } = animal.def
    if (animal.life.fedUntil > context.tick) return undefined
    if (animal.life.hunger < life.hungryAt / 2) return undefined
    const feeder = this.nearestFeeder(context, animal)
    if (feeder) return { k: 'feed', feeder: feeder.id, x: feeder.x * SUB + SUB / 2, y: feeder.y * SUB + SUB / 2 }
    const lookFor = !animal.def.life.grazes ? 0 : animal.life.hunger >= life.hungryAt ? life.grassRadius : NIBBLE_RADIUS
    const grass = lookFor > 0 ? this.nearestGrass(context, animal, lookFor) : undefined
    if (grass) return { k: 'graze', grass: grass.id, x: grass.x * SUB + SUB / 2, y: grass.y * SUB + SUB / 2, eating: 0 }
    return undefined
  }

  // Whether an animal is letting something be for now (see `shunned`).
  private shuns(animal: Animal, id: number): boolean {
    return animal.life.shunned !== undefined && animal.life.shunned.id === id && this.herd.tick() < animal.life.shunned.until
  }

  private breed(a: Animal, b: Animal, tick: number): void {
    const def = a.def
    const stats = def.life.stats.map((statDef, i) => {
      const middle = (a.life.stats[i] + b.life.stats[i]) / 2
      return boundStat(middle + (this.herd.random() * 2 - 1) * statDef.spread * 0.3, statDef)
    })
    const baby = this.herd.spawn(def, Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2), { stats, baby: true })
    baby.life.hunger = 0
    // A pup is of its mother's pack.
    baby.life.pack = (a.life.sex === 'f' ? a : b).life.pack
    for (const parent of [a, b]) {
      parent.life.fedUntil = tick
      parent.life.breedReadyAt = tick + def.life.breedCooldown
      parent.life.goal = { k: 'idle' }
    }
  }

  private canMate(animal: Animal, other: Animal, tick: number): boolean {
    return (
      other !== animal &&
      other.def === animal.def &&
      other.life.sex !== animal.life.sex &&
      isAdult(other) &&
      other.life.fedUntil > tick &&
      tick >= other.life.breedReadyAt &&
      !onRope(other)
    )
  }

  private nearest(animal: Animal, radius: number, accept: (other: Animal) => boolean): Animal | undefined {
    let best: Animal | undefined
    let bestDistance = radius * SUB
    for (const other of this.herd.list()) {
      if (!accept(other)) continue
      const distance = Math.hypot(other.x - animal.x, other.y - animal.y)
      if (distance <= bestDistance) {
        best = other
        bestDistance = distance
      }
    }
    return best
  }

  // The middle of the rest of an animal's herd within HERD_RADIUS of it (a pack of hunters is only its own pack: it does
  // not fall in with another pack that wanders near).
  private herdMiddle(animal: Animal): PlayerPosition | undefined {
    // One that lives alone has no herd.
    if (animal.def.life.solitary) return undefined
    let x = 0
    let y = 0
    let count = 0
    for (const other of this.herd.list()) {
      if (other === animal || other.def !== animal.def) continue
      if (animal.def.hunt && other.life.pack !== animal.life.pack) continue
      if (Math.hypot(other.x - animal.x, other.y - animal.y) > HERD_RADIUS * SUB) continue
      x += other.x
      y += other.y
      count++
    }
    return count === 0 ? undefined : { x: Math.round(x / count), y: Math.round(y / count) }
  }

  private wanderGoal(animal: Animal, tiles: number, pace: number): Goal {
    return {
      k: 'walk',
      x: animal.x + Math.round((this.herd.random() * 2 - 1) * tiles * SUB),
      y: animal.y + Math.round((this.herd.random() * 2 - 1) * tiles * SUB),
      pace,
    }
  }

  // The nearest of the buildings within `radius` tiles that `accept` takes.
  private nearestEntity(context: AnimalContext, animal: Animal, radius: number, accept: (entity: Entity) => boolean): Entity | undefined {
    const tileX = floorDiv(animal.x, SUB)
    const tileY = floorDiv(animal.y, SUB)
    let best: Entity | undefined
    let bestDistance = Number.POSITIVE_INFINITY
    for (const chunk of chunksAround(chunkOfTile(tileX, tileY), 1)) {
      for (const entity of context.world.chunk(chunk)?.entities ?? []) {
        const distance = Math.hypot(entity.x - tileX, entity.y - tileY)
        if (distance > radius || distance >= bestDistance || !accept(entity)) continue
        best = entity
        bestDistance = distance
      }
    }
    return best
  }

  private nearestGrass(context: AnimalContext, animal: Animal, radius: number): Entity | undefined {
    // A tuft another animal is already making for is left to it (its own is not).
    const taken = new Set<number>()
    for (const other of this.herd.list()) if (other !== animal && other.life.goal.k === 'graze') taken.add(other.life.goal.grass)
    return this.nearestEntity(context, animal, radius, (entity) => entity.kind === 'grass' && !taken.has(entity.id) && !this.shuns(animal, entity.id))
  }

  private nearestFeeder(context: AnimalContext, animal: Animal): Entity | undefined {
    return this.nearestEntity(
      context,
      animal,
      FEEDER_RADIUS,
      (entity) =>
        entity.kind === 'feeder' && !this.shuns(animal, entity.id) && entity.inv.slots.some((slot) => slot.count > 0 && animal.def.life.foods.has(slot.item)),
    )
  }
}
