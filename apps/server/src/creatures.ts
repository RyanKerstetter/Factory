import {
  chunkOfTile,
  damageAfterArmor,
  NO_ITEM,
  floorDiv,
  moveBox,
  SUB,
  type EffectKind,
  type IsSolid,
  type ItemId,
  type PlayerPosition,
} from '../../../packages/shared/src/index.ts'
import type { Dropped } from './commands.ts'
import { addEffect, armorFromEffects, stepEffects, type ActiveEffect } from './effects.ts'

// What the server's creatures have in common: the animals (animals.ts) and the monsters (monsters.ts) are each kept by
// a CreatureSet, which does the bookkeeping they share (looking them up, where they were for attacks judged in the
// past, knockbacks, armour, kills), and leaves what they do to their own module. Combat (combat.ts) hurts either the
// same way.

// How far back an attack can be judged against where creatures (and players) were: half a second. A page draws them a
// little in the past (REMOTE_DELAY_TICKS, plus the time their positions take to reach it), and its attack takes time to
// get here, so by the time it runs they have moved on. A page with a slower connection than this is judged against
// where they were this long ago.
export const MAX_REWIND_TICKS = 15
// A plain walk-up blow (a mummy's blow, a bee's sting, a wolf's or a scarab's bite) is begun once its target is in
// reach, and goes through at the end of its windup even if they have got out of reach since (only a hit during the
// windup stops it): it lands on them if they are within this much more than its reach (units), so not on one who
// has been taken far off meanwhile (gone into a dungeon, knocked out and back at their bed).
export const BLOW_GOES_THROUGH = 3 * SUB
// A plain walk-up blow's windup: when it began and ends, and the way it faces (for the pages to draw it).
export type Windup = { at: number; until: number; angle: number }
// What makes plain walk-up blows: when it can begin the next, and the windup it is in, if it is.
export type Blows = { readyAt: number; windup?: Windup }

// A tick of a plain walk-up blow (a wolf's or a scarab's bite, a bee's sting, a mummy's or a goblin's blow), at a
// target `distance` away, which it reaches within `reach` (`inReach`: whether it is, as its walking judges it, a
// unit's rounding either way). Ready (its `cooldown` after the last) and in reach, it begins its
// `windup` (`begin`; with none, it `land`s at once). Its windup over, it `land`s on them if they are still within its
// reach and BLOW_GOES_THROUGH (stepping out of reach does not save them: only a hit during the windup does, which calls
// it off, see each kind's `damage`), else it `miss`es; either way it is ready again `cooldown` after. Otherwise
// nothing. Whether it keeps after them while it winds up is the caller's to say.
export function stepBlow(blows: Blows, tick: number, attack: { windup: number; cooldown: number }, inReach: boolean, distance: number, reach: number, angle: number): 'begin' | 'land' | 'miss' | undefined {
  if (blows.windup) {
    if (tick < blows.windup.until) return undefined
    blows.windup = undefined
    blows.readyAt = tick + attack.cooldown
    return distance <= reach + BLOW_GOES_THROUGH ? 'land' : 'miss'
  }
  if (!inReach || tick < blows.readyAt) return undefined
  if (attack.windup > 0) {
    blows.windup = { at: tick, until: tick + attack.windup, angle }
    return 'begin'
  }
  blows.readyAt = tick + attack.cooldown
  return 'land'
}

// A knocked back creature slides, slowing by this many percent a tick (so a knockback adds up to about what it says).
const KNOCK_SLOWING = 25
// The squares (units across) creatures are sorted into to find which are near each other to unclump (see `unclump`), at
// least: wider still for a crowd with something bigger in it.
const UNCLUMP_CELL = 2 * SUB

// How a hit moves and holds what it hits: knocked back this many units, stunned for this many ticks; `pierce`, through
// any armour (poison); `quiet`, with nothing else to it (no running off, no backing off: poison working).
export type HitEffects = { knockback?: number; stun?: number; pierce?: boolean; quiet?: boolean; poison?: boolean }

// A creature an attack can reach: where it was where the attacker saw it, and how far it reaches from its middle.
export type Target = { id: number; x: number; y: number; halfSize: number }

// What attacks can hurt besides players (see combat.ts): each CreatureSet is one of these.
export type Creatures = {
  // The ones near a point (within `reach` and their own size), where they were at the end of tick `seen` (where the
  // attacker saw them), or where they are now without it.
  nearAt(point: PlayerPosition, reach: number, seen?: number): Target[]
  // Where one is now (undefined if it is gone).
  where(id: number): PlayerPosition | undefined
  // Hurts one by `amount` (less its armour), from a point, by a player (`by`): what it drops, if that killed it.
  damage(id: number, amount: number, from: PlayerPosition, tick: number, effects?: HitEffects, by?: number): Dropped | undefined
  // A bug net's swing over one: if it can be caught (a bug, a bee), it is gone, and this is the item it is caught as.
  capture?(id: number): ItemId | undefined
  // Only a bug net touches these (the bugs): every other attack goes through them.
  readonly catchOnly?: boolean
}

// Where things were at the end of each of the last MAX_REWIND_TICKS ticks (by ID), oldest first, so an attack is
// judged against where its attacker saw them.
export class PositionHistory {
  private readonly past: Array<{ tick: number; spots: Map<number, PlayerPosition> }> = []

  remember(tick: number, things: Iterable<{ id: number; x: number; y: number }>): void {
    const spots = new Map<number, PlayerPosition>()
    for (const thing of things) spots.set(thing.id, { x: thing.x, y: thing.y })
    this.past.push({ tick, spots })
    while (this.past.length > MAX_REWIND_TICKS) this.past.shift()
  }

  // Where everything was at the end of tick `seen`: nothing without `seen` (then where they are now is what counts),
  // and as far back as is remembered for a tick further back than that.
  at(seen: number | undefined): ReadonlyMap<number, PlayerPosition> | undefined {
    if (seen === undefined) return undefined
    const oldest = this.past[0]
    if (oldest && seen < oldest.tick) return oldest.spots
    return this.past.find((entry) => entry.tick === seen)?.spots
  }
}

// What every creature is, whatever else it is.
export type Creature = {
  id: number
  // Where its middle is, in units.
  x: number
  y: number
  // Being knocked back (units a tick), and stunned until.
  vx: number
  vy: number
  stunnedUntil: number
  def: { halfSize: number; armor: number; size: number; unclump: number }
  // What is working on it (poison from a pet's hit: see `poison` in pets.ts): see `afflict`.
  effects?: ActiveEffect[]
  // Whether the health it last lost was to poison (the pages draw that number in its own colour).
  poisoned?: boolean
}

export abstract class CreatureSet<C extends Creature> implements Creatures {
  // Every one, by ID. They are only ever added with a new, higher ID, so this is in ID order too.
  readonly all = new Map<number, C>()
  protected nextId = 1
  // The tick being run (or last run).
  protected tickNow = 0
  private readonly history = new PositionHistory()
  // Each one by the chunk it was in when last remembered (see `remember`), so what is near a player is found from the
  // chunks round them, not by going through every one in the world.
  private readonly byChunk = new Map<number, C[]>()
  // The ones killed on the tick being run, and the damage of the blow that killed each (pages show it, and it falling,
  // before its drops).
  private readonly killed = new Map<number, number>()
  // Those of them that poison killed.
  private readonly poisonKilled = new Set<number>()

  // Hurts one: see each kind's.
  abstract damage(id: number, amount: number, from: PlayerPosition, tick: number, effects?: HitEffects, by?: number): Dropped | undefined

  get(id: number): C | undefined {
    return this.all.get(id)
  }

  // In ID order, which is the order everything goes through them in.
  list(): C[] {
    return [...this.all.values()]
  }

  // The ones in some chunks (what a page is told of), by where they were at the end of the last tick remembered, in ID
  // order.
  inChunks(chunks: ReadonlySet<number>): C[] {
    const found: C[] = []
    for (const chunk of chunks) {
      for (const creature of this.byChunk.get(chunk) ?? []) if (this.all.has(creature.id)) found.push(creature)
    }
    return found.sort((a, b) => a.id - b.id)
  }

  where(id: number): PlayerPosition | undefined {
    const creature = this.all.get(id)
    return creature ? { x: creature.x, y: creature.y } : undefined
  }

  // Takes one away (let go, cleared away): not killed, it drops nothing.
  remove(id: number): void {
    this.all.delete(id)
  }

  // Notes where each one is at the end of `tick` (after they have moved), for attacks judged against the past.
  remember(tick: number): void {
    this.history.remember(tick, this.all.values())
    this.byChunk.clear()
    for (const creature of this.all.values()) {
      const chunk = chunkOfTile(floorDiv(creature.x, SUB), floorDiv(creature.y, SUB))
      const list = this.byChunk.get(chunk)
      if (list) list.push(creature)
      else this.byChunk.set(chunk, [creature])
    }
  }

  // The ones near a point as they were at the end of tick `seen` (where a page drew them), each where it was then; or
  // as they are now, without `seen`. One that came since is where it is now.
  nearAt(point: PlayerPosition, reach: number, seen?: number): Target[] {
    const then = this.history.at(seen)
    const found: Target[] = []
    for (const creature of this.all.values()) {
      const spot = then?.get(creature.id) ?? creature
      const halfSize = creature.def.halfSize
      if (Math.hypot(spot.x - point.x, spot.y - point.y) <= reach + halfSize) found.push({ id: creature.id, x: spot.x, y: spot.y, halfSize })
    }
    return found
  }

  // The damage of the blow that killed one on the tick being run, if it was killed (not let go or wandered off).
  killedBy(id: number): number | undefined {
    return this.killed.get(id)
  }

  // Whether poison killed one on the tick being run.
  killedByPoison(id: number): boolean {
    return this.poisonKilled.has(id)
  }

  // Forgets the tick's kills, once pages have been told of them.
  forgetKills(): void {
    this.killed.clear()
    this.poisonKilled.clear()
  }

  protected add(creature: C): C {
    this.all.set(creature.id, creature)
    return creature
  }

  // A blow lands on one: it loses `amount` less its armour (with any armour something gives it; never all of it; and
  // none of it for a blow that `pierce`s, as poison does), and, unless it is `steady` (a boss, a monster in the middle
  // of its own attack), is knocked back away from `from` and stunned. If that kills it, it is gone, noted as killed.
  // Gives the damage dealt.
  protected takeBlow(creature: C & { hp: number }, amount: number, from: PlayerPosition, tick: number, effects: HitEffects, steady = false): number {
    const dealt = effects.pierce ? Math.max(1, Math.round(amount)) : damageAfterArmor(amount, creature.def.armor + armorFromEffects(creature))
    creature.hp -= dealt
    creature.poisoned = effects.poison === true
    if (creature.hp <= 0) {
      this.all.delete(creature.id)
      this.killed.set(creature.id, dealt)
      if (effects.poison) this.poisonKilled.add(creature.id)
      return dealt
    }
    if (steady) return dealt
    if (effects.knockback) {
      const dx = creature.x - from.x
      const dy = creature.y - from.y
      const away = Math.hypot(dx, dy) || 1
      // A slide that adds up to about `knockback`, given how it slows.
      const speed = Math.round((effects.knockback * KNOCK_SLOWING) / 100)
      creature.vx = Math.round((dx / away) * speed)
      creature.vy = Math.round((dy / away) * speed)
    }
    if (effects.stun) creature.stunnedUntil = Math.max(creature.stunnedUntil, tick + effects.stun)
    return dealt
  }

  // Puts something working on one (as food does on a player: see effects.ts): poison, `amount` health a second
  // through any armour, for `ticks`, from the player `by` (0 for nobody); one of a kind at once, a new one in the
  // old one's place.
  afflict(id: number, kind: EffectKind, amount: number, ticks: number, tick: number, by = 0): void {
    const creature = this.all.get(id)
    if (!creature) return
    addEffect(creature, NO_ITEM, { kind, amount, ticks }, tick)
    const added = creature.effects?.find((effect) => effect.kind === kind)
    if (added) added.by = by
  }

  // A tick of what is working on each one: poison hurts it (`hurt`, a whole point at a time, from whom), health comes
  // back (`heal`), and what has run out wears off.
  stepEffects(tick: number, hurt: (creature: C, amount: number, by: number) => void, heal: (creature: C, amount: number) => void): void {
    for (const creature of this.list()) {
      if (!creature.effects || creature.effects.length === 0) continue
      const by = (kind: EffectKind): number => creature.effects?.find((effect) => effect.kind === kind)?.by ?? 0
      stepEffects(creature, tick, (amount) => heal(creature, amount), (amount) => {
        if (this.all.has(creature.id)) hurt(creature, amount, by('poison'))
      })
    }
  }

  // The kinds of what is working on one (for the pages: a poisoned one is drawn so).
  effectKinds(creature: C): EffectKind[] | undefined {
    return creature.effects && creature.effects.length > 0 ? creature.effects.map((effect) => effect.kind) : undefined
  }

  // Ones of the same kind (the same def) that have come closer together than a body's length (their `size`) push each
  // other apart, each away from the other, harder the closer they are, up to their `unclump` (units a tick) right on
  // top of each other; so a crowd spreads out a little by itself rather than standing in a heap. Each is kept out of
  // what it cannot walk into (`blockedFor`). Only those in `crowd` (the ones that moved this tick, and not in the
  // middle of a dash or a roll) take part. One that is stunned (just hit) is not pushed: the other moves away from it
  // by the whole push instead, so one knocked back into another of its kind is not pushed back onto whoever hit it.
  protected unclump(crowd: readonly C[], blockedFor: (creature: C) => IsSolid): void {
    // Wide enough that two of a kind closer than their size are always in squares side by side.
    let cell = UNCLUMP_CELL
    for (const creature of crowd) cell = Math.max(cell, Math.ceil(creature.def.size * SUB))
    const grid = new Map<string, C[]>()
    for (const creature of crowd) {
      if (creature.def.unclump <= 0) continue
      const key = `${floorDiv(creature.x, cell)},${floorDiv(creature.y, cell)}`
      const here = grid.get(key)
      if (here) here.push(creature)
      else grid.set(key, [creature])
    }
    const pushes = new Map<C, { x: number; y: number }>()
    const add = (creature: C, x: number, y: number): void => {
      const push = pushes.get(creature)
      if (push) {
        push.x += x
        push.y += y
      } else pushes.set(creature, { x, y })
    }
    for (const a of crowd) {
      if (a.def.unclump <= 0) continue
      const gx = floorDiv(a.x, cell)
      const gy = floorDiv(a.y, cell)
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const b of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
            if (b.id <= a.id || b.def !== a.def) continue
            const apart = a.def.size * SUB
            let ux = b.x - a.x
            let uy = b.y - a.y
            let distance = Math.hypot(ux, uy)
            if (distance >= apart) continue
            if (distance < 1) {
              // Right on top of each other: apart along a way picked from their IDs.
              const angle = a.id * 1.7 + b.id * 2.3
              ux = Math.cos(angle)
              uy = Math.sin(angle)
              distance = 1
            }
            const aHeld = a.stunnedUntil > this.tickNow
            const bHeld = b.stunnedUntil > this.tickNow
            if (aHeld && bHeld) continue
            const strength = a.def.unclump * (1 - distance / apart)
            const share = aHeld || bHeld ? 1 : 0.5
            if (!aHeld) add(a, (-ux / distance) * strength * share, (-uy / distance) * strength * share)
            if (!bHeld) add(b, (ux / distance) * strength * share, (uy / distance) * strength * share)
          }
        }
      }
    }
    for (const [creature, push] of pushes) {
      const x = Math.round(push.x)
      const y = Math.round(push.y)
      if (x !== 0 || y !== 0) Object.assign(creature, moveBox(creature, x, y, creature.def.halfSize, blockedFor(creature)))
    }
  }

  // A knocked back one slides on, slowing, kept out of what it cannot walk into.
  protected slide(creature: C, blocked: IsSolid): void {
    if (creature.vx === 0 && creature.vy === 0) return
    Object.assign(creature, moveBox(creature, creature.vx, creature.vy, creature.def.halfSize, blocked))
    creature.vx = Math.trunc((creature.vx * (100 - KNOCK_SLOWING)) / 100)
    creature.vy = Math.trunc((creature.vy * (100 - KNOCK_SLOWING)) / 100)
  }
}
