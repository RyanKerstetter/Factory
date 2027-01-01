import {
  PET_FIRST_MODE,
  PLAYER_HALF_SIZE,
  WALK_SPEED,
  PET_SLOT,
  petOf,
  stopsOnTile,
  SUB,
  tileOfUnits,
  TPS,
  type Inventory,
  type IsSolid,
  type PetActKind,
  type PetDef,
  type PetInfo,
  type PetMode,
  type PlayerPosition,
  fromBoat,
  HULLS,
  type BoatPose,
} from '@factory/shared'
import type { Dropped } from '../combat/drops.ts'
import { CreatureSet, type Creature } from './creatures.ts'
import { pursue, type Path } from './steering.ts'

// Pets (see data/creatures/pets.json and the shared pets.ts): the one in a player's pet slot is out, at their side, as
// long as it is there. Like the animals and monsters, pets are the server's alone: pages are sent where each is with
// the players' positions, and what each is (PetInfo) whenever that changes.
//
// A pet keeps near its owner: within its `wander` of them it is left be; once it is further off (its owner having
// walked on), it comes back towards them, walking round what is in its way (or flying straight over it), until it is
// within its `settle` of them, and stops there, left be again: slower than they walk just past its `settle`, faster
// further off (see `followSpeed`), so it keeps pace behind them while they walk on. Fallen more than its `teleport`
// behind, or stuck (no nearer for its `stuck`), it jumps to them; and when its owner is knocked out, or goes back to
// the spawn or their bed, it jumps to them where they wake.
//
// It fights for its owner as its mode has it (set from the menu over it, see PET_MODES): aggressive, it goes for any
// monster (a bee only once the bees are angry) or hunting animal within its `range` of its owner; defensive, for anything
// after its owner (within its `leash` of them); neutral, for anything its owner has hurt, or that has gone for its
// owner, in the last NEUTRAL_MEMORY ticks. It gives up whatever gets further than its `leash` from its owner, and
// what it cannot get any nearer to for its `stuck` (leaving that alone for IGNORE_TICKS). How it fights is its
// `style` (see pets.ts): rushing straight in, or stalking (waiting off out of reach, then darting in to bite). Its
// hits are its owner's, as far as what it hits is concerned: what it hurts goes for its owner. Nothing hurts a pet,
// and a pet is no body: it goes through creatures and players.
//
// Petted (from the menu), it comes to its owner and is petted there for PETTED_TICKS, leaving off whatever it was after.

// How long a neutral pet remembers what its owner hurt, and what went for its owner.
const NEUTRAL_MEMORY = 10 * TPS
// How long being petted takes; how long a hit (a bite) is drawn; how long jumping to its owner takes, landing.
const PETTED_TICKS = 2 * TPS
const ATTACK_TICKS = Math.round(0.3 * TPS)
const JUMP_TICKS = Math.round(0.45 * TPS)
// A pet looks round for something to fight every LOOK_EVERY ticks.
const LOOK_EVERY = 5
// How long a pet leaves alone something it could not get at.
const IGNORE_TICKS = 5 * TPS
// A stalker darts in for no longer than this before it gives the bite up and backs off; and backs off for no longer.
const DART_TICKS = 2 * TPS
const BACK_TICKS = Math.round(1.5 * TPS)
// It comes up to its owner to be petted, to within PETTING_GAP of their side (units), and leaves off being petted if
// they walk PETTED_REACH further off than that.
const PETTING_GAP = Math.round(SUB / 5)
const PETTED_REACH = SUB
// Riding a boat, how far to the side of its owner (units, across the deck) it sits.
const BOAT_SEAT = Math.round(SUB * 0.45)
// Coming back to its owner, never slower than this much of a player's speed (so it gets there).
const SLOWEST = 0.25

// Something a pet can fight, as the room has it: a mob (an animal or a monster), where it is (units), how far its body
// reaches, the player it is after (0 for none), the last attack it made on a player (on whom, when), and whether it is
// hostile (a monster, but for bees not yet angry; a hunting animal).
export type Foe = { id: number; x: number; y: number; halfSize: number; after: number; attacked?: { player: number; at: number }; hostile: boolean }
export type FoeSet = { all: () => Iterable<Foe>; get: (id: number) => Foe | undefined }

// A set of creatures as the pets see them, each one as `foe` has it (see Mobs.foe).
export function foeSet<C extends Creature>(set: CreatureSet<C>, foe: (creature: C) => Foe): FoeSet {
  return {
    all: () => set.list().map(foe),
    get: (id) => {
      const creature = set.get(id)
      return creature ? foe(creature) : undefined
    },
  }
}

// What the pets need from the room on a tick.
export type PetContext = {
  tick: number
  players: ReadonlyArray<{ id: number; position: PlayerPosition; inventory: Inventory }>
  // What a pet that walks cannot walk into.
  blocked: IsSolid
  foes: FoeSet
  // A pet's hit on a creature, for its owner: knocked back `knockback` units from `from` (and what it drops, if that
  // kills it, on the ground).
  hurt: (id: number, damage: number, from: PlayerPosition, knockback: number, owner: number) => void
  // Poison on a creature, for a pet's owner (see CreatureSet.afflict).
  poison: (id: number, perSecond: number, ticks: number, owner: number) => void
  // The boat a player is aboard (where it is now, and where on it they stand: units from its middle, along its own
  // axes), if they are aboard one.
  aboard?: (player: number) => { boat: number; pose: BoatPose; at: { x: number; y: number } } | undefined
}

export type Pet = Creature & {
  def: PetDef & { armor: number; unclump: number }
  kind: string
  owner: number
  mode: PetMode
  // When it can hit again.
  readyAt: number
  // Riding a boat with its owner: which, and where on its deck it sits (units from its middle, along its own axes).
  riding?: { boat: number; x: number; y: number }
  target?: number
  act?: { k: PetActKind; at: number; until: number; angle: number }
  // A stalker's: waiting off, darting in, or backing off, until when.
  stalk?: { phase: 'wait' | 'in' | 'out'; until: number }
  // Asked to be petted: on its way to its owner.
  toPet?: boolean
  // Coming back to its owner (having got further than its `wander` from them), until it is within its `settle`.
  following?: boolean
  // How near it has got to where it is going lately (units), when it last got nearer, and to what (its owner: 0; else
  // what it is after).
  nearest: number
  nearerAt: number
  goal: string
  // What it could not get at, left alone until.
  ignoring?: { id: number; until: number }
  path?: Path
}

// How fast a pet comes back to its owner (units a tick), `off` units further than its `settle` from them: as fast as a
// player walks at its `catchUp`, slower nearer and faster further in proportion, between SLOWEST and its `fastest`
// times that.
export function followSpeed(def: PetDef, off: number): number {
  const times = Math.min(def.fastest, Math.max(SLOWEST, off / Math.max(1, def.catchUp)))
  return Math.max(1, Math.round(WALK_SPEED * times))
}

export class Pets extends CreatureSet<Pet> {
  // The mode each player's pet is in, kept for their next one (by player ID).
  private readonly modes = new Map<number, PetMode>()
  // What each player has hurt lately: by player ID, the creature (its set and ID) and when.
  private readonly struckBy = new Map<number, Map<number, number>>()

  // Nothing hurts a pet.
  damage(): Dropped | undefined {
    return undefined
  }

  info(pet: Pet): PetInfo {
    return {
      id: pet.id,
      kind: pet.kind,
      owner: pet.owner,
      mode: pet.mode,
      ...(pet.act ? { act: { k: pet.act.k, at: pet.act.at, ticks: pet.act.until - pet.act.at, angle: Math.round(pet.act.angle * 100) / 100 } } : {}),
    }
  }

  // A player's pet, if they have one out.
  of(owner: number): Pet | undefined {
    for (const pet of this.all.values()) if (pet.owner === owner) return pet
    return undefined
  }

  // A player's attack hurt a creature (for a neutral pet: see NEUTRAL_MEMORY).
  struck(owner: number, id: number, tick: number): void {
    let struck = this.struckBy.get(owner)
    if (!struck) this.struckBy.set(owner, (struck = new Map()))
    for (const [key, at] of struck) if (tick - at > NEUTRAL_MEMORY) struck.delete(key)
    struck.set(id, tick)
  }

  // From the menu over a player's pet: its mode, or "pet" (it comes to them to be petted). Gives whether they have one.
  command(owner: number, act: PetMode | 'pet'): boolean {
    const pet = this.of(owner)
    if (!pet) return false
    pet.target = undefined
    pet.stalk = undefined
    if (act === 'pet') {
      pet.toPet = true
      return true
    }
    pet.mode = act
    this.modes.set(owner, act)
    return true
  }

  // A player woke up somewhere else (knocked out, or back to the spawn or their bed): their pet jumps to them there,
  // leaving off whatever it was after.
  ownerMoved(owner: number, to: PlayerPosition, tick: number, blocked: IsSolid): void {
    const pet = this.of(owner)
    if (pet) this.jumpTo(pet, to, tick, blocked)
  }

  // ---- each tick

  step(context: PetContext): void {
    const { tick } = context
    this.tickNow = tick
    // Each player's pet is out while it is in their pet slot (a new one when it changes); a pet whose owner has gone
    // goes with them.
    const owners = new Map(context.players.map((player) => [player.id, player]))
    for (const pet of this.list()) {
      const owner = owners.get(pet.owner)
      const slot = owner?.inventory.slots[PET_SLOT]
      if (!owner || !slot || slot.count <= 0 || petOf(slot.item)?.kind !== pet.kind) this.remove(pet.id)
    }
    for (const player of context.players) {
      const slot = player.inventory.slots[PET_SLOT]
      const def = slot && slot.count > 0 ? petOf(slot.item) : undefined
      if (def && !this.of(player.id)) this.spawnFor(player.id, def, player.position, tick, context.blocked)
    }
    for (const id of [...this.struckBy.keys()]) if (!owners.has(id)) this.struckBy.delete(id)
    for (const pet of this.list()) this.stepPet(context, pet, owners.get(pet.owner)!.position)
  }

  private spawnFor(owner: number, def: PetDef, at: PlayerPosition, tick: number, blocked: IsSolid): void {
    const pet: Pet = {
      id: this.nextId++,
      def: { ...def, armor: 0, unclump: 0 },
      kind: def.kind,
      owner,
      mode: this.modes.get(owner) ?? PET_FIRST_MODE,
      x: at.x,
      y: at.y,
      vx: 0,
      vy: 0,
      stunnedUntil: 0,
      readyAt: 0,
      nearest: 0,
      nearerAt: tick,
      goal: '',
    }
    this.add(pet)
    this.jumpTo(pet, at, tick, blocked)
  }

  private stepPet(context: PetContext, pet: Pet, owner: PlayerPosition): void {
    const { tick } = context
    if (pet.act && tick >= pet.act.until) pet.act = undefined
    // Its owner aboard a boat: it rides with them, sitting on the deck beside where they stood as they came aboard (and
    // fighting nothing meanwhile); they step off, and it jumps off to them.
    const ride = context.aboard?.(pet.owner)
    if (ride) {
      if (pet.riding?.boat !== ride.boat) {
        const { deck } = HULLS[ride.pose.kind]
        const side = ride.at.x > 0 ? -1 : 1
        const onDeck = (at: number, edge: number): number => {
          const most = Math.max(0, edge - pet.def.halfSize)
          return Math.max(-most, Math.min(most, at))
        }
        pet.riding = { boat: ride.boat, x: onDeck(ride.at.x + side * BOAT_SEAT, deck.x), y: onDeck(ride.at.y, deck.y) }
      }
      const on = fromBoat(ride.pose, pet.riding)
      pet.x = on.x
      pet.y = on.y
      pet.vx = 0
      pet.vy = 0
      pet.path = undefined
      pet.target = undefined
      pet.stalk = undefined
      pet.following = false
      if (pet.act?.k === 'crouch' || pet.act?.k === 'attack') pet.act = undefined
      return
    }
    if (pet.riding) {
      pet.riding = undefined
      return this.jumpTo(pet, owner, tick, context.blocked)
    }
    // Landing from a jump: it stands till it is down.
    if (pet.act?.k === 'jump') return
    const away = Math.hypot(owner.x - pet.x, owner.y - pet.y)
    if (away > pet.def.teleport) return this.jumpTo(pet, owner, tick, context.blocked)
    // Being petted: it sits by its owner, facing them, till it is done (or they walk off).
    const close = PLAYER_HALF_SIZE + pet.def.halfSize + PETTING_GAP
    if (pet.act?.k === 'petted') {
      if (away > close + PETTED_REACH) pet.act = undefined
      else {
        pet.act.angle = Math.atan2(owner.y - pet.y, owner.x - pet.x)
        return
      }
    }
    if (pet.toPet) {
      pet.following = false
      if (away <= close + SUB / 8) {
        pet.toPet = false
        pet.act = { k: 'petted', at: tick, until: tick + PETTED_TICKS, angle: Math.atan2(owner.y - pet.y, owner.x - pet.x) }
        return
      }
      if (this.goTo(context, pet, owner.x, owner.y, pet.def.speed, close, 'owner')) return this.jumpTo(pet, owner, tick, context.blocked)
      return
    }
    const foe = this.foeFor(context, pet, owner)
    if (!foe) {
      pet.target = undefined
      pet.stalk = undefined
      if (pet.act?.k === 'crouch') pet.act = undefined
      // Further than its `wander` from its owner: it comes back towards them until it is within its `settle`, and
      // stops there.
      if (away > pet.def.wander) pet.following = true
      if (!pet.following) return
      // (Keeping up a little way behind them while they walk on is not being stuck.)
      if (
        this.goTo(
          context,
          pet,
          owner.x,
          owner.y,
          followSpeed(pet.def, Math.max(0, away - pet.def.settle)),
          pet.def.settle,
          'owner',
          2 * pet.def.catchUp + SUB / 2,
        )
      )
        return this.jumpTo(pet, owner, tick, context.blocked)
      if (Math.hypot(owner.x - pet.x, owner.y - pet.y) <= pet.def.settle + SUB / 8) pet.following = false
      return
    }
    pet.following = false
    // Where it is going, by name (see `goTo`).
    const key = `mob:${foe.id}`
    // What it cannot get at, it leaves alone a while.
    const giveUp = (): void => {
      pet.ignoring = { id: foe.id, until: tick + IGNORE_TICKS }
      pet.target = undefined
      pet.stalk = undefined
    }
    const reach = pet.def.halfSize + foe.halfSize + pet.def.reach
    const distance = Math.hypot(foe.x - pet.x, foe.y - pet.y)
    const angle = Math.atan2(foe.y - pet.y, foe.x - pet.x)
    const hit = (): void => {
      context.hurt(foe.id, pet.def.damage, { x: pet.x, y: pet.y }, pet.def.knockback, pet.owner)
      if (pet.def.poison) context.poison(foe.id, pet.def.poison.perSecond, pet.def.poison.ticks, pet.owner)
      pet.readyAt = tick + pet.def.cooldown
      pet.act = { k: 'attack', at: tick, until: tick + ATTACK_TICKS, angle }
    }
    // Whether it is in reach of it now (after any step this tick: so one chasing something on the move hits it as soon
    // as it gets there, rather than finding it a step off again by the next tick).
    const inReach = (): boolean => Math.hypot(foe.x - pet.x, foe.y - pet.y) <= reach + SUB / 16
    const stalk = pet.def.stalk
    if (!stalk) {
      // Rushing: straight at it, hitting it whenever it is near enough.
      if (distance > reach && this.goTo(context, pet, foe.x, foe.y, pet.def.speed, Math.max(1, reach - SUB / 8), key)) return giveUp()
      if (inReach() && tick >= pet.readyAt) hit()
      return
    }
    // Stalking: waiting off, out of its reach (crouched), then darting in to bite, and backing off again.
    const state = (pet.stalk ??= { phase: 'wait', until: tick + stalk.wait })
    const off = { x: foe.x - Math.cos(angle) * stalk.distance, y: foe.y - Math.sin(angle) * stalk.distance }
    if (state.phase === 'in') {
      if (distance > reach) {
        if (tick >= state.until) {
          pet.stalk = { phase: 'out', until: tick + BACK_TICKS }
          return
        }
        if (this.goTo(context, pet, foe.x, foe.y, Math.round(pet.def.speed * stalk.dash), Math.max(1, reach - SUB / 8), key)) return giveUp()
        if (!inReach()) return
      }
      if (tick >= pet.readyAt) hit()
      pet.stalk = { phase: 'out', until: tick + BACK_TICKS }
      return
    }
    if (state.phase === 'out') {
      const there = this.goTo(context, pet, off.x, off.y, pet.def.speed, SUB / 3, `${key}:off`)
      if (Math.hypot(off.x - pet.x, off.y - pet.y) <= SUB / 2 || tick >= state.until || there) pet.stalk = { phase: 'wait', until: tick + stalk.wait }
      return
    }
    // Waiting, crouched, at its distance (following it about), until its wait is over and it can bite again.
    this.goTo(context, pet, off.x, off.y, pet.def.speed, SUB / 3, `${key}:off`)
    pet.act = { k: 'crouch', at: pet.act?.k === 'crouch' ? pet.act.at : tick, until: tick + 2, angle }
    if (tick >= state.until && tick >= pet.readyAt) {
      pet.act = undefined
      pet.stalk = { phase: 'in', until: tick + DART_TICKS }
    }
  }

  // What a pet is after: what it was, while that is still there, within its leash of its owner and still what its mode
  // has it go for; else (every LOOK_EVERY ticks) the one nearest its owner that its mode has it go for.
  private foeFor(context: PetContext, pet: Pet, owner: PlayerPosition): Foe | undefined {
    const { tick } = context
    if (pet.ignoring && tick >= pet.ignoring.until) pet.ignoring = undefined
    const fromOwner = (foe: Foe): number => Math.hypot(foe.x - owner.x, foe.y - owner.y)
    if (pet.target !== undefined) {
      const foe = context.foes.get(pet.target)
      if (foe && fromOwner(foe) <= pet.def.leash && this.wants(pet, foe, tick)) return foe
      pet.target = undefined
      pet.stalk = undefined
    }
    if ((tick + pet.id) % LOOK_EVERY !== 0) return undefined
    let best: Foe | undefined
    let bestDistance = Number.POSITIVE_INFINITY
    const reach = pet.mode === 'aggressive' ? pet.def.range : pet.def.leash
    for (const foe of context.foes.all()) {
      const distance = fromOwner(foe)
      if (distance > reach || distance >= bestDistance) continue
      if (pet.ignoring?.id === foe.id) continue
      if (!this.wants(pet, foe, tick)) continue
      best = foe
      bestDistance = distance
    }
    if (best) pet.target = best.id
    return best
  }

  // Whether a pet's mode has it go for a creature.
  private wants(pet: Pet, foe: Foe, tick: number): boolean {
    if (pet.mode === 'aggressive') return foe.hostile
    if (pet.mode === 'defensive') return foe.after === pet.owner
    const struck = this.struckBy.get(pet.owner)?.get(foe.id)
    if (struck !== undefined && tick - struck <= NEUTRAL_MEMORY) return true
    return foe.attacked !== undefined && foe.attacked.player === pet.owner && tick - foe.attacked.at <= NEUTRAL_MEMORY
  }

  // A pet on its way to a point, at `speed` units a tick, to within `near` of it: flying straight there over everything,
  // or walking round what is in its way. `goal` names where it is going; gives whether it is stuck: no nearer to it for
  // its `stuck` (but for while it is within `slack` of it, as near as it means to keep).
  private goTo(context: PetContext, pet: Pet, x: number, y: number, speed: number, near: number, goal: string, slack = SUB / 4): boolean {
    const { tick } = context
    const distance = Math.hypot(x - pet.x, y - pet.y)
    if (pet.def.flies) {
      if (distance > near) {
        const step = Math.min(speed, distance - near)
        pet.x = Math.round(pet.x + ((x - pet.x) / distance) * step)
        pet.y = Math.round(pet.y + ((y - pet.y) / distance) * step)
      }
    } else pursue(pet, pet.def.halfSize, Math.round(x), Math.round(y), speed, near, context.blocked, tick)
    // Getting no nearer: stuck (a pet that is already there is not).
    if (goal !== pet.goal) {
      pet.goal = goal
      pet.nearest = distance
      pet.nearerAt = tick
    }
    const now = Math.hypot(x - pet.x, y - pet.y)
    if (now <= near + slack || now < pet.nearest - SUB / 4) {
      pet.nearest = Math.min(pet.nearest, now)
      pet.nearerAt = tick
    }
    return tick - pet.nearerAt > pet.def.stuck
  }

  // A pet jumps to its owner (or where they are going): it lands beside them, on open ground for one that walks.
  private jumpTo(pet: Pet, to: PlayerPosition, tick: number, blocked: IsSolid): void {
    const out = Math.min(pet.def.wander, SUB)
    let spot = { x: to.x, y: to.y }
    for (let turn = 0; turn < 8; turn++) {
      const angle = Math.PI / 2 + turn * (Math.PI / 4) + pet.id
      const x = Math.round(to.x + Math.cos(angle) * out)
      const y = Math.round(to.y + Math.sin(angle) * out)
      if (pet.def.flies || !stopsOnTile(blocked(tileOfUnits(x), tileOfUnits(y)))) {
        spot = { x, y }
        break
      }
    }
    pet.x = spot.x
    pet.y = spot.y
    pet.vx = 0
    pet.vy = 0
    pet.path = undefined
    pet.target = undefined
    pet.stalk = undefined
    pet.following = false
    pet.goal = ''
    pet.nearerAt = tick
    pet.act = { k: 'jump', at: tick, until: tick + JUMP_TICKS, angle: Math.atan2(to.y - spot.y, to.x - spot.x) }
  }
}
