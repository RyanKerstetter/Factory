import { basicArea, DASH_TICKS, SPIN_TICKS, SUB, SWING_SECONDS, TICK_MS, travelTicks, type AttackArea, type ChargedKind, type Weapon } from '../../../packages/shared/src/index.ts'
import { STRIKE_DOWN, type PlayerPose, type Swish } from './render3d/frame.ts'

// How an attack looks, in tiles from where the player stands, pointing the way it is aimed: the arms' pose as it is
// made, and the swish in the air that traces exactly what it covers (the same numbers the server judges hits by, see
// weapons.ts and the server's combat.ts), so what is inside it is what gets hit. A charged attack (the button held
// down: see `charged` in weapons.ts) has its own: a spin all round, a bigger strike, a dash, a slam, a throw.

// How long a swing is drawn for, in milliseconds, once the attack has come out: each weapon's own (its `swing` in
// weapons.json, see weapons.ts), and this for what has none of its own (a throw's streak of air).
export const SWING_MS = SWING_SECONDS * 1000

// Whether a weapon is a crossbow: held level in both hands, aimed (see the `aim` pose), not drawn like a bow.
export function isCrossbow(weapon: Weapon): boolean {
  return weapon.key === 'bronze-crossbow'
}

// What a melee attack covers, basic or charged (nothing for a shot or a throw: what flies does the hitting).
export function attackArea(weapon: Weapon, charged: boolean): AttackArea | undefined {
  return charged && weapon.charged ? weapon.charged.area : basicArea(weapon)
}

// How long an attack is drawn for, from its start: a shot's windup, then the swing (or the shot let go); a spin's
// turns; a dash's run.
export function attackDurationMs(weapon: Weapon, charged = false): number {
  const kind = charged ? weapon.charged?.kind : undefined
  return windupMs(weapon, charged) + motionMs(weapon, kind)
}

// How long an attack waits before it goes (its `windup`), in milliseconds.
export function windupMs(weapon: Weapon, charged = false): number {
  return (charged && weapon.charged ? weapon.charged.windup : weapon.windup) * TICK_MS
}

// How long after it starts an attack comes out (milliseconds): once its windup is over, and a rush or a leap once the
// player is where it takes them (a dash, as it sets off). The player stands still until then (see Attacks.attack), and
// is free to move from then on, the rest of the swing following them.
export function comesOutMs(weapon: Weapon, charged = false): number {
  const kind = charged ? weapon.charged?.kind : undefined
  return windupMs(weapon, charged) + (kind === 'rush' || kind === 'leap' ? travelMs(weapon) : 0)
}

// How long a swing takes to finish once it has come out (its `swing`), at least a millisecond.
function swingMs(weapon: Weapon, charged: boolean): number {
  return Math.max(1, charged && weapon.charged ? weapon.charged.swingMs : weapon.swingMs)
}

// How long an attack's motion is drawn for, once its windup is over: a rush's dash and then its swipe all round, a
// leap's time in the air and then its slam, a dash's run and then its follow-through; anything else its swing.
function motionMs(weapon: Weapon, kind: ChargedKind | undefined): number {
  if (kind === 'spin') return weapon.charged!.hits * SPIN_TICKS * TICK_MS
  if (kind === 'dash') return DASH_TICKS * TICK_MS + swingMs(weapon, true)
  if (kind === 'rush' || kind === 'leap') return travelMs(weapon) + swingMs(weapon, true)
  return swingMs(weapon, kind !== undefined)
}

// How long a rush or a leap takes to get where it goes, in milliseconds.
function travelMs(weapon: Weapon): number {
  return weapon.charged ? travelTicks(weapon.charged) * TICK_MS : 0
}

// The pose of an attack `elapsed` milliseconds after it started: a shot is drawn back (the bow) or whirled once round
// (the sling) through its windup and then let go; a swing sweeps, a jab or thrust goes straight out, an oar is pulled
// back in from out where it is aimed, a strike comes down
// from overhead, a staff is raised through its windup and then let go at the cast. Charged: a spin turns the player
// round and round, arm out; a slam or big strike comes down slower; a dash is a thrust held out; a throw, a drawn shot
// or a staff's blast is let go.
export function attackPose(weapon: Weapon, elapsed: number, charged = false): PlayerPose {
  const kind = charged ? weapon.charged?.kind : undefined
  if (kind) {
    // Held ready through its windup, then made.
    const wait = windupMs(weapon, true)
    if (elapsed < wait) return chargePose(weapon, 1, 1)
    // A rush: dashing there, leaning in, then a swipe all the way round where it stops. A leap: up in the air, the
    // weapon raised high, then brought down hard as it lands.
    if (kind === 'rush' || kind === 'leap') {
      const there = elapsed - wait - travelMs(weapon)
      if (there < 0) return { kind: kind === 'rush' ? 'lunge' : 'leap', progress: Math.min(1, (elapsed - wait) / Math.max(1, travelMs(weapon))) }
      // (The leap's own pose brings the weapon down as it lands: from there it is held down, following through.)
      const swing = swingMs(weapon, true)
      return kind === 'rush' ? { kind: 'spin', progress: Math.min(1, there / swing), turns: 1 } : { kind: 'strike', progress: Math.min(1, STRIKE_DOWN + ((1 - STRIKE_DOWN) * there) / swing) }
    }
    const progress = Math.min(1, (elapsed - wait) / motionMs(weapon, kind))
    if (kind === 'spin') return { kind: 'spin', progress, turns: weapon.charged!.hits }
    if (kind === 'slam' || kind === 'strike') return { kind: 'strike', progress }
    if (kind === 'dash') return { kind: 'lunge', progress }
    return { kind: 'release', progress }
  }
  const windup = weapon.windup * TICK_MS
  const swing = swingMs(weapon, false)
  if (weapon.basic === 'shot') {
    if (elapsed < windup) {
      const progress = windup > 0 ? elapsed / windup : 1
      return { kind: weapon.key === 'sling' ? 'whirl' : isCrossbow(weapon) ? 'aim' : 'draw', progress }
    }
    return { kind: 'release', progress: Math.min(1, (elapsed - windup) / swing) }
  }
  if (weapon.basic === 'cast') {
    if (elapsed < windup) return { kind: 'charge', progress: windup > 0 ? elapsed / windup : 1 }
    return { kind: 'release', progress: Math.min(1, (elapsed - windup) / swing) }
  }
  // A melee attack with a windup: drawn back through it, then made.
  if (elapsed < windup) return { kind: 'charge', progress: elapsed / windup }
  const progress = Math.min(1, (elapsed - windup) / swing)
  if (weapon.basic === 'strike') return { kind: 'strike', progress }
  if (weapon.basic === 'row') return { kind: 'row', progress }
  if (weapon.basic === 'swing') return { kind: 'swing', progress, arc: weapon.arc }
  return { kind: 'thrust', progress }
}

// The pose of an attack being charged, the button held down for `held` of the `full` milliseconds it takes: a shot drawn
// back (the bow) or whirled round and round (the sling); a dash gathered for, crouched low (as a skeleton's charge);
// anything else raised back, ready to let go.
export function chargePose(weapon: Weapon, held: number, full: number): PlayerPose {
  const progress = Math.min(1, held / full)
  if (weapon.charged?.kind === 'dash' || weapon.charged?.kind === 'rush') return { kind: 'brace', progress }
  if (isCrossbow(weapon)) return { kind: 'aim', progress }
  if (weapon.basic === 'shot') return weapon.key === 'sling' ? { kind: 'whirl', progress: (held / 400) % 1 } : { kind: 'draw', progress }
  return { kind: 'charge', progress }
}

// Whether a weapon is a bow (a bow, the bone longbow, the crossbow: whatever shoots arrows or bolts), which lets fly
// with no streak of air.
function isBowWeapon(weapon: Weapon): boolean {
  return weapon.basic === 'shot' && weapon.key !== 'sling'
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
  if (kind === 'rush' || kind === 'leap') {
    const there = elapsed - windupMs(weapon, true) - travelMs(weapon)
    const reach = weapon.charged!.area?.kind === 'circle' ? weapon.charged!.area.radius / SUB : 1
    const ms = swingMs(weapon, true)
    if (there < 0 || there > ms) return undefined
    return kind === 'rush'
      ? { ...base, angle: angle + Math.PI, progress: there / ms, shape: 'arc', arc: Math.PI * 2, inner: Math.min(0.35, reach * 0.4), outer: reach }
      : { ...base, progress: there / ms, shape: 'ring', outer: reach, distance: 0 }
  }
  if (kind === 'spin') {
    const turn = SPIN_TICKS * TICK_MS
    if (elapsed > weapon.charged!.hits * turn) return undefined
    const range = (weapon.range / SUB)
    // Each turn starting from behind, coming all the way round.
    return { ...base, angle: angle + Math.PI, progress: (elapsed % turn) / turn, shape: 'arc', arc: Math.PI * 2, inner: Math.min(0.35, range * 0.4), outer: range }
  }
  if ((weapon.basic === 'shot' || weapon.basic === 'cast') && !kind) {
    const after = elapsed - weapon.windup * TICK_MS
    const swing = swingMs(weapon, false)
    if (after < 0 || after > swing) return undefined
    return { ...base, shape: 'band', outer: 1.6, width: 0.16, progress: after / swing }
  }
  // Traced once its windup is over.
  const after = elapsed - windupMs(weapon, kind !== undefined)
  if (after < 0) return undefined
  const duration = motionMs(weapon, kind)
  if (after > duration) return undefined
  const area = attackArea(weapon, kind !== undefined)
  const progress = after / duration
  // An oar's stroke: traced from its far end back in to the player, as the oar is pulled.
  if (weapon.basic === 'row' && !kind && area?.kind === 'band') {
    return { ...base, progress, shape: 'band', outer: area.length / SUB, width: area.width / SUB, pull: true }
  }
  switch (area?.kind) {
    case 'cone':
      return { ...base, progress, shape: 'arc', arc: area.arc, inner: Math.min(0.35, (area.range / SUB) * 0.4), outer: area.range / SUB }
    case 'band':
      return { ...base, progress, shape: 'band', outer: area.length / SUB, width: area.width / SUB }
    case 'circle':
      return { ...base, progress, shape: 'ring', outer: area.radius / SUB, distance: area.distance / SUB }
    default:
      return undefined
  }
}
