import { SUB, type PlayerPosition } from '@factory/shared'
import { nearestPlayer } from './creatures.ts'

// Hunting players, as every creature that hunts them does it: the hostile animals (wolves, spiders, scarabs: see
// animal-hunting.ts), the monsters (skeletons, goblins, mummies: see monsters.ts) and the bees (whose stings are blows
// like the rest: see bees.ts). Each kind has its own rules for whom it goes for, whom it calls onto them, when it gives
// them up and how it fights; what they all do is here:
// - looking round (every WATCH_EVERY ticks, see creatures.ts): after someone, it keeps after them or gives them up;
//   after nobody, it goes for the nearest player it notices (`lookRound`, by its kind's LookRules);
// - going for someone (or hurt by them), it calls others onto them (`callOthers`): a pack, each one called calling the
//   rest in turn, or only those that hear the first;
// - it strikes with a plain walk-up blow, wound up and then going through (`stepBlow`).

// A creature that hunts players: whom it is after (0: nobody).
export type Hunter = { id: number; x: number; y: number; target: number }
// A player as a hunter sees them; and where it hunts them, on a tick.
export type Prey = { id: number; position: PlayerPosition }
export type HuntingGround = { readonly tick: number; readonly players: ReadonlyArray<Prey> }

// How a kind of hunter looks round (see `lookRound`), on what it hunts in (`C`: its context).
export type LookRules<H extends Hunter, C extends HuntingGround> = {
  // After someone: it keeps after them, or gives them up (`prey`: undefined if they have gone from the game).
  keepAfter(context: C, hunter: H, prey: C['players'][number] | undefined): void
  // After nobody: how far it looks for players (undefined: it does not look now), and whether it notices one there.
  reach(context: C, hunter: H): number | undefined
  notices(context: C, hunter: H, player: C['players'][number]): boolean
  // Noticing one, it goes for them (and calls others onto them, its own way: see `callOthers`).
  goFor(context: C, hunter: H, player: C['players'][number]): void
  // Of two noticed the same distance away, the one it goes for: the first or the last, in the order the players joined.
  ties: 'first' | 'last'
}

// A hunter looks round: after someone, it keeps after them or gives them up; else it goes for the nearest player it
// notices.
export function lookRound<H extends Hunter, C extends HuntingGround>(context: C, hunter: H, rules: LookRules<H, C>): void {
  if (hunter.target !== 0) {
    rules.keepAfter(
      context,
      hunter,
      context.players.find((player) => player.id === hunter.target),
    )
    return
  }
  const reach = rules.reach(context, hunter)
  if (reach === undefined) return
  const seen = nearestPlayer(context.players, hunter, reach, (player) => rules.notices(context, hunter, player), rules.ties)
  if (seen) rules.goFor(context, hunter, seen)
}

// A hunter that has gone for a player calls others onto them: each of `others` (in their order) that `joins` it is
// `called`; in a pack (`spreads`), each one called calls the rest in turn, those that join it joining as they would the
// first.
export function callOthers<H>(caller: H, others: () => Iterable<H>, joins: (other: H, from: H) => boolean, called: (other: H) => void, spreads: boolean): void {
  const callers = [caller]
  for (let i = 0; i < callers.length; i++) {
    const from = callers[i]
    for (const other of others()) {
      if (callers.includes(other) || !joins(other, from)) continue
      called(other)
      if (spreads) callers.push(other)
    }
  }
}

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
export function stepBlow(
  blows: Blows,
  tick: number,
  attack: { windup: number; cooldown: number },
  inReach: boolean,
  distance: number,
  reach: number,
  angle: number,
): 'begin' | 'land' | 'miss' | undefined {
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
