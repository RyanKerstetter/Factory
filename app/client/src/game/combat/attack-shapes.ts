import {
  attackTiming,
  chargedIs,
  DASH_TICKS,
  plainArea,
  smooth,
  SPIN_TICKS,
  SUB,
  TICK_MS,
  travelTicks,
  type AttackArea,
  type AttackStyle,
  type ChargedKind,
  type Weapon,
  WEAPONS,
} from '@factory/shared'
import { SPIN_ARM, STRIKE_DOWN, SWING_ROUND, type PlayerPose, type Swish } from '../../render3d/frame.ts'

// How an attack looks, in tiles from where the player stands, pointing the way it is aimed: the arms' pose as it is
// made, and the swish in the air that traces exactly what it covers (the same numbers the server judges hits by, see
// weapons.ts and the room's combat.ts), so what is inside it is what gets hit. A charged attack (the button held
// down: see `charged` in weapons.ts) has its own: a spin all round, a bigger strike, a dash, a slam, a throw.

// Whether a weapon is a crossbow: held level in both hands, aimed (see the `aim` pose), not drawn like a bow.
export function isCrossbow(weapon: Weapon): boolean {
  return weapon.key === 'bronze-crossbow'
}

// Whether a weapon is one attack over and over (a tool), rather than a combo: only its arm moves, with no windup to it.
const isPlain = (weapon: Weapon): boolean => WEAPONS.get(weapon.key)?.combo === undefined

// What a melee attack covers, plain or charged (nothing for a shot or a throw: what flies does the hitting).
export function attackArea(weapon: Weapon, charged: boolean): AttackArea | undefined {
  return charged && weapon.charged ? weapon.charged.area : plainArea(weapon)
}

// How long an attack is drawn for, from its start: until its swing starts, and then that (or the shot let go); a spin's
// turns; a dash's run.
export function attackDurationMs(weapon: Weapon, charged = false): number {
  const kind = charged ? weapon.charged?.kind : undefined
  return motionStartMs(weapon, charged) + motionMs(weapon, kind)
}

// How long an attack waits before it goes (its `windup`), in milliseconds.
export function windupMs(weapon: Weapon, charged = false): number {
  return (charged && weapon.charged ? weapon.charged.windup : weapon.windup) * TICK_MS
}

// How long after it starts an attack hits, or its shot flies (milliseconds: see `attackTiming`).
export function hitMs(weapon: Weapon, charged = false): number {
  return attackTiming(weapon, charged).hit * TICK_MS
}

// How far through its swing (0 to 1) each style of attack is drawn to hit: a swing as it comes round in front, a jab or
// a thrust at its longest, a strike as it comes down. (An oar bites as it is pulled; what flies does, as it is let go.)
const HITS_AT: Readonly<Record<AttackStyle, number>> = { swing: 0.375, jab: 0.4, thrust: 0.4, strike: STRIKE_DOWN, row: 0, shot: 0, cast: 0 }
function hitsAt(weapon: Weapon, kind: ChargedKind | undefined): number {
  if (!kind) return HITS_AT[weapon.style]
  return kind === 'slam' || kind === 'strike' ? STRIKE_DOWN : 0
}

// How long after it starts an attack's motion is drawn from (milliseconds): so far before its hit that the weapon is
// just there as it comes. Until then it is drawn back.
export function motionStartMs(weapon: Weapon, charged = false): number {
  const kind = charged ? weapon.charged?.kind : undefined
  if (kind && kind !== 'slam' && kind !== 'strike') return windupMs(weapon, true)
  return Math.max(0, hitMs(weapon, kind !== undefined) - hitsAt(weapon, kind) * swingMs(weapon, kind !== undefined))
}

// How long a swing takes from start to finish (its `swing`), at least a millisecond.
function swingMs(weapon: Weapon, charged: boolean): number {
  return Math.max(1, charged && weapon.charged ? weapon.charged.swingMs : weapon.swingMs)
}

// How long an attack's motion is drawn for, once it has started: a rush's dash and then its swipe all round, a
// leap's time in the air and then its slam, a dash's run and then its follow-through; anything else its swing.
function motionMs(weapon: Weapon, kind: ChargedKind | undefined): number {
  if (kind === 'spin') return weapon.charged!.hits * SPIN_TICKS * TICK_MS
  if (kind === 'dash') return DASH_TICKS * TICK_MS + swingMs(weapon, true)
  if (chargedIs(kind, 'travels')) return travelMs(weapon) + swingMs(weapon, true)
  return swingMs(weapon, kind !== undefined)
}

// How long a rush or a leap takes to get where it goes, in milliseconds.
function travelMs(weapon: Weapon): number {
  return weapon.charged ? travelTicks(weapon.charged) * TICK_MS : 0
}

// The pose of an attack `elapsed` milliseconds after it started: a shot is drawn back (the bow) or whirled once round
// (the sling) through its windup and then let go; a swing sweeps from its side (one that goes all round turns the
// player round with it), a jab or thrust goes straight out, an oar is pulled back in from out where it is aimed, a
// strike comes down from overhead, each drawn back first for as long as it takes to start; a staff is raised through
// its windup and then let go at the cast. Charged: a spin turns the player round and round, arm out; a slam or big
// strike comes down slower; a dash is a thrust held out; a throw, a drawn shot or a staff's blast is let go.
export function attackPose(weapon: Weapon, elapsed: number, charged = false): PlayerPose {
  const kind = charged ? weapon.charged?.kind : undefined
  if (kind === 'slam' || kind === 'strike') {
    const start = motionStartMs(weapon, true)
    return elapsed < start ? chargePose(weapon, 1, 1) : { kind: 'strike', progress: Math.min(1, (elapsed - start) / swingMs(weapon, true)), body: true }
  }
  if (kind) {
    // Held ready through its windup, then made.
    const wait = windupMs(weapon, true)
    if (elapsed < wait) return chargePose(weapon, 1, 1)
    // A rush: dashing there, leaning in, then a swipe all the way round where it stops. A leap: up in the air, the
    // weapon raised high, then brought down hard as it lands.
    if (chargedIs(kind, 'travels')) {
      const there = elapsed - wait - travelMs(weapon)
      if (there < 0) return { kind: kind === 'rush' ? 'lunge' : 'leap', progress: Math.min(1, (elapsed - wait) / Math.max(1, travelMs(weapon))) }
      // (The leap's own pose brings the weapon down as it lands: from there it is held down, following through.)
      const swing = swingMs(weapon, true)
      return kind === 'rush'
        ? { kind: 'spin', progress: roundBy(there / swing), turns: 1 }
        : { kind: 'strike', progress: Math.min(1, STRIKE_DOWN + ((1 - STRIKE_DOWN) * there) / swing), body: true }
    }
    const progress = Math.min(1, (elapsed - wait) / motionMs(weapon, kind))
    if (kind === 'spin') return { kind: 'spin', progress, turns: weapon.charged!.hits }
    if (kind === 'dash') return { kind: 'lunge', progress }
    return { kind: 'release', progress }
  }
  const windup = weapon.windup * TICK_MS
  const swing = swingMs(weapon, false)
  if (weapon.style === 'shot') {
    if (elapsed < windup) {
      const progress = windup > 0 ? elapsed / windup : 1
      return { kind: weapon.key === 'sling' ? 'whirl' : isCrossbow(weapon) ? 'aim' : 'draw', progress }
    }
    return { kind: 'release', progress: Math.min(1, (elapsed - windup) / swing) }
  }
  if (weapon.style === 'cast') {
    if (elapsed < windup) return { kind: 'charge', progress: windup > 0 ? elapsed / windup : 1 }
    return { kind: 'release', progress: Math.min(1, (elapsed - windup) / swing) }
  }
  // A melee attack: drawn back until it starts, then made.
  const start = motionStartMs(weapon)
  const progress = Math.min(1, Math.max(0, elapsed - start) / swing)
  const from = {
    ...(elapsed < start ? { wind: elapsed / start } : {}),
    ...(weapon.side === 'left' ? { left: true } : {}),
    ...(isPlain(weapon) ? {} : { body: true }),
  }
  if (weapon.style === 'strike') return { kind: 'strike', progress, ...from }
  if (weapon.style === 'row') return { kind: 'row', progress }
  if (weapon.style !== 'swing') return { kind: 'thrust', progress, ...from }
  return goesRound(weapon) && elapsed >= start ? { kind: 'spin', progress: roundBy(progress), turns: 1 } : { kind: 'swing', progress, arc: weapon.arc, ...from }
}

// How far round (0 to 1) a swing has come, `progress` of the way through it (as its swish is traced: see drawSwish in
// render3d/swings.ts).
const roundBy = (progress: number): number => smooth(Math.min(1, progress / SWING_ROUND))

// Which way a swish that goes all the way round is turned (radians), for an attack aimed at `angle`: starting where the
// spinning player's arm does.
const roundFrom = (angle: number): number => angle + SPIN_ARM - Math.PI

// Whether a swing goes all the way round its player.
const goesRound = (weapon: Weapon): boolean => weapon.style === 'swing' && weapon.width <= 0 && weapon.arc >= Math.PI * 1.9

// The pose of an attack being charged, the button held down for `held` of the `full` milliseconds it takes: a shot drawn
// back (the bow) or whirled round and round (the sling); a dash gathered for, crouched low (as a skeleton's charge);
// anything else raised back, ready to let go.
export function chargePose(weapon: Weapon, held: number, full: number): PlayerPose {
  const progress = Math.min(1, held / full)
  if (weapon.charged?.kind === 'dash' || weapon.charged?.kind === 'rush') return { kind: 'brace', progress }
  if (isCrossbow(weapon)) return { kind: 'aim', progress }
  if (weapon.style === 'shot') return weapon.key === 'sling' ? { kind: 'whirl', progress: (held / 400) % 1 } : { kind: 'draw', progress }
  return { kind: 'charge', progress }
}

// Whether a weapon is a bow (a bow, the bone longbow, the crossbow: whatever shoots arrows or bolts), which lets fly
// with no streak of air.
function isBowWeapon(weapon: Weapon): boolean {
  return weapon.style === 'shot' && weapon.key !== 'sling'
}

// The swish of an attack from x, y (tiles) aimed at `angle`, `elapsed` milliseconds after it started: exactly the shape
// a melee attack covers, traced as it goes; for a sling's shot, a staff's cast or a throw, a streak of air out from the
// hand the way it flies, as it is let go (longer for a charged one); none for a bow's. A spin traces a full circle on
// each turn.
export function attackSwish(weapon: Weapon, x: number, y: number, angle: number, elapsed: number, charged = false): Swish | undefined {
  const base = { x, y, angle, arc: 0, inner: 0, outer: 0, width: 0, distance: 0 }
  const kind = charged ? weapon.charged?.kind : undefined
  if (isBowWeapon(weapon)) return undefined
  if (kind === 'throw' || kind === 'shot') {
    const swing = swingMs(weapon, true)
    if (elapsed > swing) return undefined
    return { ...base, shape: 'band', outer: 2.6, width: 0.24, progress: elapsed / swing }
  }
  // A blast comes down from above where it was aimed (its ring on the ground shows where), with no swish.
  if (kind === 'blast') return undefined
  // A rush's swipe all the way round, or a leap's slam (a ring all round), once the player is there (x, y is where they
  // are, as they go).
  if (chargedIs(kind, 'travels')) {
    const there = elapsed - windupMs(weapon, true) - travelMs(weapon)
    const reach = weapon.charged!.area?.kind === 'circle' ? weapon.charged!.area.radius / SUB : 1
    const ms = swingMs(weapon, true)
    if (there < 0 || there > ms) return undefined
    return kind === 'rush'
      ? { ...base, angle: roundFrom(angle), progress: there / ms, shape: 'arc', arc: Math.PI * 2, inner: Math.min(0.35, reach * 0.4), outer: reach }
      : { ...base, progress: there / ms, shape: 'ring', outer: reach, distance: 0 }
  }
  if (kind === 'spin') {
    const turn = SPIN_TICKS * TICK_MS
    if (elapsed > weapon.charged!.hits * turn) return undefined
    const range = weapon.range / SUB
    // Each turn comes all the way round.
    return {
      ...base,
      angle: roundFrom(angle),
      progress: (elapsed % turn) / turn,
      shape: 'arc',
      arc: Math.PI * 2,
      inner: Math.min(0.35, range * 0.4),
      outer: range,
    }
  }
  if ((weapon.style === 'shot' || weapon.style === 'cast') && !kind) {
    const after = elapsed - weapon.windup * TICK_MS
    const swing = swingMs(weapon, false)
    if (after < 0 || after > swing) return undefined
    return { ...base, shape: 'band', outer: 1.6, width: 0.16, progress: after / swing }
  }
  // Traced as it is made; a strike's ring, from where it comes down (a tool's, from its start).
  const area = attackArea(weapon, kind !== undefined)
  const swung = motionMs(weapon, kind)
  const lands = area?.kind === 'circle' && (kind !== undefined || !isPlain(weapon)) ? hitsAt(weapon, kind) * swung : 0
  const after = elapsed - motionStartMs(weapon, kind !== undefined) - lands
  const duration = swung - lands
  if (after < 0 || after > duration) return undefined
  const progress = after / duration
  // An oar's stroke: traced from its far end back in to the player, as the oar is pulled.
  if (weapon.style === 'row' && !kind && area?.kind === 'band') {
    return { ...base, progress, shape: 'band', outer: area.length / SUB, width: area.width / SUB, pull: true }
  }
  switch (area?.kind) {
    case 'cone':
      return {
        ...base,
        angle: goesRound(weapon) ? roundFrom(angle) : angle,
        progress,
        shape: 'arc',
        arc: area.arc,
        inner: Math.min(0.35, (area.range / SUB) * 0.4),
        outer: area.range / SUB,
        ...(weapon.side === 'left' && !goesRound(weapon) ? { mirrored: true } : {}),
      }
    case 'band':
      return { ...base, progress, shape: 'band', outer: area.length / SUB, width: area.width / SUB }
    case 'circle':
      return { ...base, progress, shape: 'ring', outer: area.radius / SUB, distance: area.distance / SUB }
    default:
      return undefined
  }
}
