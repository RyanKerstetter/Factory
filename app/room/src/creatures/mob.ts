import { statIndex, TPS, type AnimalDef, type GolemActKind, type MobDef, type MonsterAct, type MonsterDef, type Sex } from '@factory/shared'
import type { Windup } from './hunting.ts'
import type { Path } from './steering.ts'

// One mob (see mobs.ts for them all): what every one is, whatever it does, and what each part of what it does keeps,
// in that part's own slot, there only if its kind does that (see its def's blocks): its life with its herd and its
// ropes (`life`: an animal) and its hunting (`hunt`), or its fighting from where it keeps (`fight`: a monster), and a
// bee's flying about (`bee`). And what the parts of what an animal does share about it (whether it is on a rope, its
// stats, whether it is grown up).

// What a worker or a queen out of its hive is about (see bees.ts).
export type BeeJob = 'out' | 'gather' | 'back' | 'chase' | 'follow' | 'seek' | 'drift'

// What a bee out of its hive is doing.
export type BeeState = {
  queen: boolean
  // Its hive (an entity ID; 0: none, its home gone), and whether it is moving in there (with its queen) rather than
  // coming home (a bee moving in is one more in the hive when it gets there).
  home: number
  joining: boolean
  // The queen it follows while it has no home (her monster ID; 0: none).
  swarm: number
  job: BeeJob
  // A worker foraging: its sunflower, until when it gathers there, and whether it has (it brings honey home).
  flower: number
  until: number
  gathered: boolean
  // A queen looking for a home: the hive she is going to (0: none found yet), and the one she left (never back to it).
  to: number
  left: number
  // Where it was angered (its leash is from there); where it drifts round. (Its sting goes by `stepBlow`, on the
  // monster: a hit during its windup stops it, see Monsters.damage.)
  fromX: number
  fromY: number
  driftX: number
  driftY: number
}
export type Goal =
  | { k: 'idle' }
  | { k: 'walk'; x: number; y: number; pace: number }
  | { k: 'graze'; grass: number; x: number; y: number; eating: number }
  | { k: 'feed'; feeder: number; x: number; y: number }
  | { k: 'mate'; partner: number }
  | { k: 'hunt' }
  | { k: 'guard' }

export type Mob = {
  id: number
  def: MobDef
  // Whether the health it last lost was to poison (see CreatureSet.takeBlow).
  poisoned?: boolean
  // Where its middle is, in units.
  x: number
  y: number
  hp: number
  // Its health when whole (a boss has more, the more players fight it: see dungeons.ts).
  maxHp: number
  // Being knocked back (units a tick), and stunned until.
  vx: number
  vy: number
  stunnedUntil: number
  // The player it is after (0 for none: a hunter's prey, an angry bull's, a monster's), and when it can strike again
  // (see `stepBlow`).
  target: number
  readyAt: number
  // Winding up a plain walk-up blow (a bite, a mummy's or a goblin's blow, a bee's sting: see `stepBlow`), from when
  // until when (a hit stops it: see each kind's `damage`); and the tick of its last blow (for the pages to show it).
  windup?: Windup
  struckAt?: number
  // The way round something in its way (tile middles, in units, next first), what it leads to, and when it was found.
  path?: Path
  life?: LifeState
  hunt?: HuntState
  fight?: FightState
  bee?: BeeState
}

// An animal (one that lives with a herd), and a monster (one that fights from where it keeps).
export type Animal = Mob & { def: AnimalDef; life: LifeState; hunt: HuntState }
export type Monster = Mob & { def: MonsterDef; fight: FightState }

export function isAnimal(mob: Mob): mob is Animal {
  return mob.life !== undefined
}
export function isMonster(mob: Mob): mob is Monster {
  return mob.fight !== undefined
}

// An animal's life with its herd (see herd-life.ts), and the ropes it is on (see animal-ropes.ts).
export type LifeState = {
  sex: Sex
  // In the order of the kind's stats (see its kind's file in data/mobs).
  stats: number[]
  // Ticks since it was born; it is grown up once this reaches its growth stat.
  age: number
  hunger: number
  fedUntil: number
  breedReadyAt: number
  nextLayAt: number
  milk: number
  nextMilkAt: number
  // Where it keeps to (units: its kind's `home`, see its file in data/mobs), until it is first led on a rope or tied up.
  home?: { x: number; y: number }
  // The player leading it on a rope, or 0.
  leader: number
  // The fence it is tied to on a rope (its entity ID), or 0: it is held there as if led, pulled back to it.
  post: number
  // While it is on a rope: which (`of`: who leads it or what it is tied to, so a new rope starts afresh), how fast the
  // rope is pulling it along (units a tick), and how far from a fence it is held (see ROPE_HELD).
  rope?: { of: string; vx: number; vy: number; reach: number }
  // Whether it is still wild: spawned by itself, and never led, fed from a feed trough or bred.
  wild: boolean
  goal: Goal
  decideAt: number
  stuck: number
  // When it was last hurt (a tick; none: not since it came), for healing (see ANIMAL_HEAL_DELAY_TICKS).
  hurtAt?: number
  // Running from a hit (or a player) until.
  fleeUntil: number
  // A hunter's pack (the ID of the first of it; 0 for an animal with no pack): it keeps with its own pack and away from
  // others of its kind.
  pack: number
  // Food it could not get to (a tuft through a fence, a feed trough out of reach), let be until `until` (see `moveToward`).
  shunned?: { id: number; until: number }
  // One that spins cobwebs (a spider): when it spins the next, and the cobwebs it has spun that still stand (their
  // IDs; see `spin`).
  nextWebAt?: number
  webs?: number[]
}

// A hunter's hunting (see animal-hunting.ts), and an angry bull's.
export type HuntState = {
  // A hunter on a chase: how far from its prey it is measured from (units), and when it last closed on them or bit them.
  chase?: { from: number; since: number }
  // A bull angered by a player hurting its herd (see `guard` in its file in data/mobs; its `target` is that player): since when,
  // and where it was then (it walks back there once it calms down).
  guarding?: { since: number; x: number; y: number }
  // A player a hunter could not get at, left alone until `until` (see UNREACHABLE_TICKS).
  ignoring?: { player: number; until: number }
  // A hostile one that was just hit: until when it backs off from its prey, not biting (its `recoil`).
  recoilUntil?: number
  // A roller (a scarab) curling up to roll (`curl`) or rolling (`roll`) at its prey: which way, from when until when,
  // and how far it rolls (units), and whom it has hit on the way.
  roll?: { k: 'curl' | 'roll'; at: number; until: number; angle: number; length: number; hit: Set<number> }
  // When a roller stops chasing and rolls (see `planRoll`).
  rollReadyAt?: number
}

// Whether an animal is on a rope: led by a player, or tied to a fence. On a rope it does not wander off, run from
// players or go after them, breed, or go away by itself.
export function onRope(animal: { life: Pick<LifeState, 'leader' | 'post'> }): boolean {
  return animal.life.leader !== 0 || animal.life.post !== 0
}

// One of its stats, by its name (0 if its kind has none of that name).
export function statOf(animal: Animal, key: string): number {
  const index = statIndex(animal.def, key)
  return index >= 0 ? animal.life.stats[index] : 0
}

// How long it takes to grow up, in ticks.
export function growTicks(animal: { def: AnimalDef; life: { stats: number[] } }): number {
  return Math.max(1, Math.round(statOf(animal as Animal, 'growth') * TPS))
}

export function isAdult(animal: Animal): boolean {
  return animal.life.age >= growTicks(animal)
}

// A stat as it is kept: within its kind's bounds for it, to two places.
export function boundStat(value: number, bounds: { min: number; max: number }): number {
  return Math.round(Math.min(bounds.max, Math.max(bounds.min, value)) * 100) / 100
}

// A monster's fighting (see this file), from where it keeps: what it does when, where it keeps, and what it is doing.
export type FightState = {
  // Where it keeps (units): it goes back there when it gives up a chase.
  homeX: number
  homeY: number
  // Since when it has not seen the player it is after, and until when it leaves players alone.
  lostSince?: number
  calmUntil: number
  // When it can charge again, and what it is doing: winding up a swing or a charge, dashing (and whom
  // it has hit on the way), recovering, or aiming (`at` when it started, `until` when it is done, `angle` which way); or
  // the golem's attacks (see golem.ts: `to` where a blow or a leap comes down, units).
  chargeReadyAt?: number
  // A goblin's next attack, picked when it is ready (see `chance` in its `throw`), kept until it has done it.
  next?: 'jab' | 'throw'
  act?: {
    k: 'swing' | 'charge' | 'dash' | 'recover' | 'aim' | 'throw' | 'slam' | GolemActKind
    at: number
    until: number
    angle: number
    hit?: Set<number>
    to?: { x: number; y: number }
  }
  // When a mummy can next slam (see `slam` in its attack).
  slamReadyAt?: number
  // A boss's spell being cast (shown on the pages; see frost-lich.ts).
  casting?: Extract<MonsterAct, { k: 'cast' }>
  // When it came (a wisp lasts its `lifetime`).
  bornAt: number
  // A camp skeleton: which camp, and which of its places. A dungeon monster: the copy's slot, and a guard its room (see
  // DungeonPost).
  post?: { camp: number; slot: number }
  dungeon?: number
  room?: number
  // A camp skeleton's patrol: where it is walking to (units), and until when it stands there once it has arrived.
  patrol?: { x: number; y: number; waitUntil?: number }
  // A boss: every player who has hurt it in this fight (by ID), each left one of its `rewards` when it falls.
  hurtBy?: Set<number>
  // The last attack it began (or blow it struck) on a player: on whom, and when (see Pets: a neutral pet goes for what
  // has gone for its owner).
  attacked?: { player: number; at: number }
}
