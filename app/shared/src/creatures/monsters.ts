import type { ItemId } from '../core/item-id.ts'

// What the monsters are (see mobs.ts for how each is read from its file in data/creatures/mobs, and what is in it):
// their attacks, what each is doing that the pages show, and what the pages are told of each. They are not animals
// (they do not eat, breed or grow up), and the server runs them in app/room/src/creatures/monsters/monsters.ts, sending
// where they are with the players and what they are (kind, health, what they are doing) whenever that changes.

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
  gravel: {
    chance: number
    windup: number
    between: number
    behind: number
    count: number
    arc: number
    speed: number
    range: number
    width: number
    damage: number
    item: ItemId
  }
  stomp: {
    chance: number
    windup: number
    radius: number
    damage: number
    knockback: number
    quake: { after: number; radius: number; damage: number; knockback: number }
  }
  launch: {
    chance: number
    windup: number
    count: number
    others: number
    between: number
    pause: number
    miss: number
    speed: number
    range: number
    width: number
    damage: number
    item: ItemId
  }
  laser: {
    chance: number
    windup: number
    lead: number
    clockwise: number
    outrun: number
    turn: number
    ease: number
    length: number
    width: number
    damage: number
  }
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
  | { kind: 'melee'; reach: number; windup: number; lunge: number; damage: number; cooldown: number; knockback: number; slam?: MeleeSlam; throw?: SpearThrow }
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
// spell (the frost lich: which one, see frost-lich.ts), for `ticks` from tick `at` (which also tells one such from the
// next). The golem's (see golem.ts): scooping gravel, a foot raised to stomp, the ground splitting round it after the
// stomp until the earthquake comes (`quake`), its fist to launch, its laser winding up (`angle` where the beam will
// start) or a rockfall; standing without its fist while a boulder flies (`launched`); firing its laser (`lasing`:
// `angle` where the beam started; see `laserAngle`), `way` the way it turns or will (1 clockwise as the screen shows it, -1
// the other).
export type GolemActKind = 'gravel' | 'stomp' | 'quake' | 'launch' | 'launched' | 'laser' | 'lasing' | 'rockfall'
export type LaserWay = 1 | -1
export type MonsterAct =
  | { k: 'swing' | 'charge' | 'dash' | 'aim' | 'jab' | 'throw' | 'slam' | GolemActKind; angle: number; ticks: number; at: number; way?: LaserWay }
  | { k: 'cast'; spell: LichSpell; ticks: number; at: number }

// A boss never budges (see the room's bodies.ts): the page counts it as this many times heavier than a player.
export const BOSS_MASS = 1000

// The frost lich's spells (see the room's frost-lich.ts).
export type LichSpell = 'icicles' | 'shards' | 'blizzard' | 'wisps' | 'summon'
