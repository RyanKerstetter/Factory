import type { PlayerPosition } from '@factory/shared'
import { nearestPlayer } from './creatures.ts'

// Hunting players, as every creature that hunts them does it: the hostile animals (wolves and scarabs: see
// animal-hunting.ts), the monsters (skeletons, goblins, mummies: see monsters.ts) and the bees (see
// bees.ts). Each kind has its own rules for whom it goes for, whom it calls onto them, when it gives
// them up and how it fights; what they all do is here:
// - looking round (every WATCH_EVERY ticks, see creatures.ts): after someone, it keeps after them or gives them up;
//   after nobody, it goes for the nearest player it notices (`lookRound`, by its kind's LookRules);
// - going for someone (or hurt by them), it calls others onto them (`callOthers`): a pack, each one called calling the
//   rest in turn, or only those that hear the first;
// - it hurts them by bumping into them (`bumps`).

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

// Bumping into a player is what hurts them (a mummy, a goblin, a bee, a wolf, a scarab, an angry bull), with nothing to
// see before it: whether a hunter does so on a tick, `touching` them (within BUMP_GAP of them) and its `cooldown`
// after the last time over.
export function bumps(hunter: { readyAt: number }, tick: number, cooldown: number, touching: boolean): boolean {
  if (!touching || tick < hunter.readyAt) return false
  hunter.readyAt = tick + cooldown
  return true
}
