import { floorDiv, stopsOnTile, SUB, type IsSolid, type PlayerPosition } from '@factory/shared'
import { nearestPlayer } from './creatures.ts'
import { stepToward, type Walker } from './steering.ts'

// Hunting players, as every creature that hunts them does it: the hostile animals (wolves and scarabs: see
// animal-hunting.ts), the monsters (skeletons, goblins, mummies: see monsters.ts) and the bees (whose stings are blows
// like the rest: see bees.ts). Each kind has its own rules for whom it goes for, whom it calls onto them, when it gives
// them up and how it fights; what they all do is here:
// - looking round (every WATCH_EVERY ticks, see creatures.ts): after someone, it keeps after them or gives them up;
//   after nobody, it goes for the nearest player it notices (`lookRound`, by its kind's LookRules);
// - going for someone (or hurt by them), it calls others onto them (`callOthers`): a pack, each one called calling the
//   rest in turn, or only those that hear the first;
// - its pack keeps together round whoever they are after (`flockPlace`);
// - it strikes with a plain walk-up blow, wound up and then thrown forward into (`stepBlow`).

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

// Of a pack after the same player, those within this far of them (units) count as round them already (see
// `flockPlace`).
const FLOCK_NEAR = 6 * SUB
// How far off its place in the pack (radians) one that is already close enough to strike lets itself be.
const FLOCK_LOOSE = 0.6

// Where one of a pack goes to strike its prey: `out` units from them, on its own side of them, but `flock` of the way
// (0 to 1) round to the side the rest of its pack (those after the same player, near them) stands on, on the whole; so
// they bunch together in front of a player and do not ring them. Straight at them, where that would be into something
// solid. `off`: how far round from where it stands that is (radians).
export function flockPlace<H extends Hunter>(
  hunter: H,
  prey: PlayerPosition,
  pack: readonly H[],
  flock: number,
  out: number,
  blocked: IsSolid,
): PlayerPosition & { off: number } {
  const own = Math.atan2(hunter.y - prey.y, hunter.x - prey.x)
  let sx = 0
  let sy = 0
  for (const other of pack) {
    const dx = other.x - prey.x
    const dy = other.y - prey.y
    const away = Math.hypot(dx, dy)
    if (other === hunter || other.target !== hunter.target || away < 1 || away > FLOCK_NEAR) continue
    sx += dx / away
    sy += dy / away
  }
  if (flock <= 0 || Math.hypot(sx, sy) < 0.1) return { x: prey.x, y: prey.y, off: 0 }
  const off = Math.atan2(sy * Math.cos(own) - sx * Math.sin(own), sx * Math.cos(own) + sy * Math.sin(own)) * flock
  const x = Math.round(prey.x + Math.cos(own + off) * out)
  const y = Math.round(prey.y + Math.sin(own + off) * out)
  return stopsOnTile(blocked(floorDiv(x, SUB), floorDiv(y, SUB))) ? { x: prey.x, y: prey.y, off: 0 } : { x, y, off }
}

// Whether one close enough to strike is so far round from the rest of its pack that it goes to them while it waits.
export const strays = (place: { off: number }): boolean => Math.abs(place.off) > FLOCK_LOOSE

// How long before a plain blow lands its creature throws itself forward into it (ticks: see `stepBlow`), and how much
// further than its reach it still lands (units), so what is seen to touch does.
const LUNGE_TICKS = 3
const BLOW_MARGIN = Math.round(0.2 * SUB)
// A plain walk-up blow's windup: when it began and ends, and the way it faces (for the pages to draw it).
export type Windup = { at: number; until: number; angle: number }
// What makes plain walk-up blows: when it can begin the next, and the windup it is in, if it is.
export type Blows = { readyAt: number; windup?: Windup }

// A tick of a plain walk-up blow (a mummy's or a goblin's blow, a bee's sting, a wolf's or a scarab's bite, an angry
// bull's butt), from `blows` at `target`, which it reaches from `reach` away. Ready (its `cooldown` after the last),
// and close enough to reach them with its `lunge`, it begins its `windup` (`begin`; with none, it `land`s at once),
// standing; just before the end of that it throws itself forward at them, that lunge far, kept out of what is
// `blocked`; and then it `land`s on them if they are in its reach, else (they got away in time) it `miss`es. Either way
// it is ready again `cooldown` after. Otherwise nothing. A hit during the windup calls it off (see each kind's
// `damage`).
export function stepBlow(
  blows: Blows & Walker,
  half: number,
  tick: number,
  attack: { windup: number; cooldown: number; lunge?: number },
  target: PlayerPosition,
  reach: number,
  blocked: IsSolid,
): 'begin' | 'land' | 'miss' | undefined {
  const lunge = attack.lunge ?? 0
  const away = (): number => Math.hypot(target.x - blows.x, target.y - blows.y)
  const angle = Math.atan2(target.y - blows.y, target.x - blows.x)
  if (blows.windup) {
    if (lunge > 0 && blows.windup.until - tick < LUNGE_TICKS) {
      blows.windup.angle = angle
      stepToward(blows, half, target.x, target.y, Math.ceil(lunge / LUNGE_TICKS), Math.round(reach * 0.85), blocked)
    }
    if (tick < blows.windup.until) return undefined
    blows.windup = undefined
    blows.readyAt = tick + attack.cooldown
    return away() <= reach + BLOW_MARGIN ? 'land' : 'miss'
  }
  if (tick < blows.readyAt || away() > strikesFrom(reach, lunge) + 1) return undefined
  if (attack.windup > 0) {
    blows.windup = { at: tick, until: tick + attack.windup, angle }
    return 'begin'
  }
  blows.readyAt = tick + attack.cooldown
  return 'land'
}

// How near its prey something with a plain blow comes to strike (units): close enough to reach them with most of its
// lunge.
export const strikesFrom = (reach: number, lunge = 0): number => reach + Math.round(lunge * 0.8)

// A creature hit in the middle of anything else is ready to strike back once it is over its stun, and its `recoil`
// after, give or take a moment (`some`, 0 to 1), so a pack hit together does not strike back as one.
const RECOIL_SPREAD = 4
export function readyAfterHit(hunter: { stunnedUntil: number }, tick: number, recoil: number, some: number): number {
  return Math.max(tick, hunter.stunnedUntil) + recoil + Math.floor(some * RECOIL_SPREAD)
}
