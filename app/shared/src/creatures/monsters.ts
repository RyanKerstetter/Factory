import type { ItemId } from '../items/items.ts'
import type { MobInfo } from './mobs.ts'

// What the monsters are (see mobs.ts for how each is read from its file in data/mobs, and what is in it): their attacks,
// what each is doing that the pages show, and what the pages are told of each. They are not animals (they do not eat,
// breed or grow up), and the server runs them in app/room/src/creatures/monsters/monsters.ts, sending where they are with the players
// and what they are (kind, health, what they are doing) whenever that changes.

export type BladeSwing = { reach: number; arc: number; windup: number; damage: number; knockback: number }
export type BladeCharge = {
  from: number
  near: number
  windup: number
  lead: number
  distance: number
  speed: number
  width: number
  damage: number
  knockback: number
  cooldown: number
  // How likely it is to charge when it could (0 to 1): otherwise it closes in to swing instead, and does not think of
  // charging again for its `cooldown`.
  chance: number
}
// A mummy's slam (see "melee" above): units and ticks.
export type MeleeSlam = { windup: number; ahead: number; radius: number; damage: number; knockback: number; cooldown: number }
export type SpearThrow = { range: number; windup: number; lead: number; speed: number; damage: number; cooldown: number; chance: number; item: ItemId }
// The golem's attacks (see "golem" above), in units and ticks.
export type GolemAttacks = {
  closeRange: number
  firstAttack: number
  cooldown: number
  afterLeap: number
  stomp: { windup: number; radius: number; damage: number; knockback: number }
  swing: {
    windup: number
    between: number
    blows: { min: number; max: number }
    lunge: number
    reach: number
    width: number
    damage: number
    knockback: number
    sweep: { radius: number; damage: number; knockback: number }
  }
  launch: { windup: number; count: number; between: number; miss: number; speed: number; range: number; width: number; damage: number; item: ItemId }
  leap: { windup: number; air: number; lead: number; range: number; radius: number; damage: number; knockback: number }
  rockfall: {
    first: number
    every: number
    faster: number
    fastest: number
    windup: number
    waves: { min: number; max: number }
    between: number
    rocks: number
    warning: number
    radius: number
    damage: number
    item: ItemId
  }
}
export type MonsterAttack =
  | { kind: 'blade'; swing: BladeSwing; charge: BladeCharge; recover: number; cooldown: number }
  | { kind: 'bow'; range: number; aim: number; lead: number; cooldown: number; speed: number; damage: number; item: ItemId }
  | { kind: 'touch'; damage: number; lifetime: number }
  | { kind: 'melee'; reach: number; windup: number; damage: number; cooldown: number; knockback: number; slam?: MeleeSlam; throw?: SpearThrow }
  | {
      kind: 'twister'
      range: number
      aim: number
      lead: number
      cooldown: number
      speed: number
      damage: number
      width: number
      past: number
      linger: number
      item: ItemId
    }
  | {
      kind: 'lob'
      range: number
      aim: number
      lead: number
      cooldown: number
      base: number
      speed: number
      peak: number
      radius: number
      damage: number
      item: ItemId
    }
  | { kind: 'sting'; windup: number; damage: number; cooldown: number }
  | { kind: 'queen' }
  | ({ kind: 'spells' } & LichSpells)
  | ({ kind: 'golem' } & GolemAttacks)

// The frost lich's spells, in units, ticks and radians (see "spells" above).
export type LichSpells = {
  castEvery: number
  castTime: number
  firstCast: number
  closeRange: number
  blizzard: { radius: number; duration: number; every: number; damage: number }
  wisps: { perPlayer: number; over: number; clear: number; apart: number }
  icicles: { warning: number; radius: number; damage: number; extra: number; spread: number }
  shards: { count: number; arc: number; speed: number; duration: number; damage: number }
  summon: { chance: number; afterCasts: number; base: number; perExtraPlayer: number }
}

// What a monster is doing that the pages show: winding up a swing or a charge (and which way), dashing, aiming its bow
// or a spell (and which way), drawing back to jab or to throw a spear, raising its arms to slam (a mummy), or casting a
// spell (the frost lich: which one, see frost-lich.ts), for `ticks` from tick `at`
// (which also tells one such from the next). The golem's (see golem.ts): winding up a stomp, a fist to pound the ground
// (each of a swing's straight blows: `to` where it comes down, in units), its arm drawn back to sweep (a swing's
// second blow), its fist to launch, a leap (`to` where it will
// land) or a rockfall; in the air in a leap (`airborne`, `to` where it lands); standing without its fist while it
// flies (`launched`).
export type GolemActKind = 'stomp' | 'pound' | 'sweep' | 'launch' | 'launched' | 'leap' | 'airborne' | 'rockfall'
export type MonsterAct =
  | { k: 'swing' | 'charge' | 'dash' | 'aim' | 'jab' | 'throw' | 'slam' | GolemActKind; angle: number; ticks: number; at: number; to?: [number, number] }
  | { k: 'cast'; spell: LichSpell; ticks: number; at: number }

// A boss never budges (see the room's bodies.ts): the page counts it as this many times heavier than a player.
export const BOSS_MASS = 1000

// The frost lich's spells (see the room's frost-lich.ts).
export type LichSpell = 'icicles' | 'shards' | 'blizzard' | 'wisps' | 'summon'

// What a page is told about a monster (see MobInfo).
export type MonsterInfo = MobInfo & { act?: MonsterAct }
