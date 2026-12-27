import weaponsData from '../../../../data/weapons.json' with { type: 'json' }
import { BUILDINGS } from '../buildings/buildings.ts'
import { AMMO_SLOT, SUB, TPS } from '../core/constants.ts'
import { failIn, fieldsOf, numberField, onlyFields, secondsField, speedField, ticksField, tilesField, type Fail, type Fields } from '../core/data-check.ts'
import { floorDiv, tileMiddle, type PlayerPosition } from '../core/geometry.ts'
import { dungeonBlocks } from '../world/dungeon.ts'
import { isHittable, type Entity } from '../sim/entity.ts'
import type { FactoryWorld } from '../sim/factory-world.ts'
import { PUSH_MAX, PUSH_STEP } from './movement.ts'
import { countTakeable, type Inventory } from '../items/inventory.ts'
import { getItem, itemByKey, itemFromKey } from '../items/items.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'

// Weapons, from data/weapons.json (where to tweak them): what a player attacks with, by what is in the picked hotbar
// slot (an item with an entry there), or their fists ("hand") with anything else, or with nothing picked (Q). In the
// file, by item key, distances are in tiles, times in seconds and angles in degrees; here, units, ticks and radians.
// An attack is the left click, on a cooldown every weapon shares, aimed at the mouse; the right click never attacks (it
// is for using things).
//
// A weapon itself has only:
// - `name`: what it is called (bare hands only: a weapon item is called what the item is).
// - `harvest`: what it does to a plant, a rock or something put down: an axe to trees and what was put down, a pickaxe
//   to rocks, anything to a bush (see `resourceDamage`).
// - `ammo`: what a "shot" uses up (an arrow, a sling stone, a bolt), or a list of what it can (a bow: arrows, or poison
//   arrows): the one in the ammo slot if it is one of them, else the first of them the player has (see `ammoFor`).
// - `catches`: a bug net's: what its swing covers that can be caught (a bug, a bee) is caught instead of hurt.
// - `attacks`: its plain attack, with everything about it (the fields below): a list of one.
// - `comboWindow`: a melee weapon whose plain attack chains (seconds; see below). With the top-level `comboSteps` more
//   than 1, such a weapon's plain attack is an attack sequence of that many steps, each its one attack over again (a
//   spear's stab, stab, stab): the plain attack goes through them in turn. Each step can follow the one before its
//   `chain` after it (cutting its end lag short), and until `comboWindow` seconds after; any later, after the last step,
//   or after a charged attack or an attack with anything else, it starts again from the first, which waits out the
//   cooldown of the attack before (see `nextComboStep` and `chainTicks`): so only going on with the sequence is quick,
//   and the first cannot be spammed. With `comboSteps` 1 (or no `comboWindow`), no sequence: the attack again and again.
//
// And at the top of data/weapons.json, beside the weapons:
// - `comboSteps`: how many steps the attack sequence of each weapon with a `comboWindow` has (1: none; see above).
// - `charged`: what it does held down and let go (see below).
//
// Each attack in `attacks`:
// - `damage`: what the attack does to a creature, before the creature's armour (see `damageAfterArmor`). Every hit
//   also knocks the creature back (its `knockback`) and stuns it for a moment (see the room's combat.ts).
// - `knockback`: how far (tiles) a hit knocks a creature (or another player) back: HIT_KNOCKBACK if not given (a shot's
//   or a cast's, SHOT_KNOCKBACK). A creature in the middle of its own attack is not knocked back (see the server's
//   monsters.ts). Swinging again and again at one that walks up to hit, it is knocked back at least as far as it can
//   walk (and the player lunge) before the next swing, so it is kept away.
// - `range`, `arc`: how far and how wide the attack reaches. A jab or a thrust is narrow and straight; a swing wide.
//   It hits every creature, and every plant, rock or building, inside that shape, so spacing things right clears more.
//   With `width` (tiles) instead of `arc`, it is a straight rectangle out in front, `range` long and `width` wide.
//   A "strike" is a small circle instead, `radius` across, `range` ahead (a pickaxe's point coming down).
// - `cooldown`: how long after its windup before the next attack (with anything: every weapon shares it); but the next
//   step of an attack sequence can follow sooner (see `attacks` above).
// - `windup`: how long (seconds) between the button and the attack: a melee attack lands, a shot or a cast flies
//   (the bow drawn, the sling whirled once round, the staff raised), that long after it. The player stands still through
//   it, and is free to move again the moment the attack comes out.
// - `swing`: how long (seconds) the swing takes to finish once the attack has come out (the arm sweeping on, a hammer
//   brought down and held, a bow let go): only drawn. SWING_SECONDS if not given (an oar's stroke, ROW_SECONDS).
// - `lunge`: how far (tiles) a melee attack steps the player forward as it is made (0, or left out: they stand), over
//   LUNGE_TICKS, so walking backwards and swinging is cut short.
// - `lungeHit`: how far through its lunge the hit comes out, 0 (as it starts) to 1 (at its end, if not given). A lunge
//   is LUNGE_TICKS (3) ticks, so it comes out on one of them: 0, a third, two thirds or 1.
// - `endLag`: how long (seconds) the player slides on after the lunge, braking to a stop, with no say in where they go
//   (none if not given). Attacking again cuts it short. It is only movement: it does not say when the next attack can
//   come (`cooldown`, `chain`).
// - `chain`: a step of an attack sequence's: how long (seconds) after it (after its windup) the next step can be made,
//   until the weapon's `comboWindow` after that. If not given, as soon as its lunge is over (LUNGE_TICKS), or, with no
//   lunge, its `cooldown`. (The last step's is not used: after it the sequence starts over.)
// - `basic`: "jab", "swing", "thrust" or "strike" (melee), "row" (an oar: a stroke pulled in towards the player from
//   the way it is aimed, hitting like a jab, and, aboard a raft, pushing the raft that way: see the room's rafts.ts),
//   or "shot": after its `windup` one of the weapon's `ammo` flies at `speed` tiles a second, at most `range` tiles
//   (then it comes down);
//   or "cast" (a staff): the same, but what flies is its `projectile` (an item only drawn: none is used up, and none
//   lands).
//
// A weapon's `charged` attack goes with the attack button held down for its `charge` (seconds; CHARGE_TICKS, half a
// second, if not given) and let go, by `kind`:
//   - "spin": round and round `spins` times (SPIN_TICKS each), hitting everything all round within its `range` on each
//     turn, for `damage` (no weapon has it now);
//   - "strike": a bigger strike, `radius` across, `range` ahead (no weapon has it now);
//   - "dash": the player dashes `range` tiles the way it is aimed, hitting everything `width` wide along the way (no
//     weapon has it now);
//   - "slam": a long, narrow strip, `range` long and `width` wide (the club);
//   - "throw": the weapon itself flies `range` tiles at `speed`, and sticks in the ground where it comes down, to be
//     knocked loose and picked up again (a spear);
//   - "shot": the ammo flies at `speed` instead (the bow, the sling: drawn while held, so its `windup` is usually 0),
//     at most `range` tiles (its first attack's if not given); with `pierce` (the crossbow), through every creature (and
//     player) on its way, hurting each once, rather than stopping in the first;
//   - "blast" (a staff): its `projectile` (an icicle) comes down from high above on the spot aimed at (at most `range`
//     tiles away), `delay` seconds later, hurting every creature within `radius` tiles of it;
//   - "rush" (the bronze sword): the player dashes to the spot aimed at (at most `range` tiles away) over DASH_TICKS,
//     through whatever is in the way, and where they stop, swipes all round, hitting everything within `radius`;
//   - "leap" (the bronze hammer): the player launches up into the air and comes down on the spot aimed at (at most
//     `range` tiles away) `air` seconds later, hitting everything within `radius` of where they land, and knocking each
//     `knockback` tiles away (much further than a hit does).
//   `damage` is what it does, `cooldown` how long after it before the next attack, `windup` how long after the
//   button is let go it lands (or flies), `knockback` how far its hits knock what they hurt back (as a basic attack's),
//   `swing` how long its swing takes to finish once it has come out (a slam's, a strike's or a leap's coming down
//   SLAM_SECONDS, a dash's follow-through half SWING_SECONDS, anything else's SWING_SECONDS, if not given; a spin's
//   turns take what they take), and (a spin, a strike, a slam) `lunge`, `lungeHit` and `endLag` its step forward (as a
//   plain attack's). A dash runs
//   the player its `range` instead; a rush, a dash and a leap leave the player unhurt by anything on the way.
export type BasicStyle = 'jab' | 'swing' | 'thrust' | 'strike' | 'shot' | 'row' | 'cast'

// What an attack covers, in units, from where the attacker stands, aimed along `facing`: everything within `range` and
// half of `arc` either side (a swing; an `arc` of a full turn is all round), a straight strip `length` long and `width`
// wide (a jab, a thrust, a slam, a dash), or a circle `radius` across, `distance` ahead (a strike).
export type AttackArea =
  { kind: 'cone'; range: number; arc: number } | { kind: 'band'; length: number; width: number } | { kind: 'circle'; distance: number; radius: number }

export type ChargedKind = 'spin' | 'strike' | 'dash' | 'slam' | 'throw' | 'shot' | 'blast' | 'rush' | 'leap'
// What each kind of charged attack is like, for everything that treats kinds alike (the page drawing it, the server
// making it): let go to fly off (`flies`: a throw, a shot, a blast); taking the player to the spot aimed at, the blow
// coming once they are there (`travels`: a rush, a leap); moving the player at all (`moves`: those, and a dash); brought
// down from overhead, a slower swing (`overhead`: a strike, a slam, a leap). A new kind says what it is here.
export type ChargedTraits = { flies: boolean; travels: boolean; moves: boolean; overhead: boolean }
const trait = (flies: boolean, travels: boolean, moves: boolean, overhead: boolean): ChargedTraits => ({ flies, travels, moves, overhead })
export const CHARGED_TRAITS: Readonly<Record<ChargedKind, ChargedTraits>> = {
  spin: trait(false, false, false, false),
  strike: trait(false, false, false, true),
  dash: trait(false, false, true, false),
  slam: trait(false, false, false, true),
  throw: trait(true, false, false, false),
  shot: trait(true, false, false, false),
  blast: trait(true, false, false, false),
  rush: trait(false, true, true, false),
  leap: trait(false, true, true, true),
}
// Whether a weapon's charged attack (if it is one) is of a kind with a trait.
export function chargedIs(kind: ChargedKind | undefined, what: keyof ChargedTraits): boolean {
  return kind !== undefined && CHARGED_TRAITS[kind][what]
}
export type ChargedAttack = {
  kind: ChargedKind
  damage: number
  // A melee one's reach (a rush's or a leap's: all round where the player stops).
  area?: AttackArea
  // A shot that goes through what it hits (see `pierce`).
  pierce?: boolean
  // A leap's: how long the player is in the air (ticks).
  air?: number
  // How far its hits knock what they hurt back (units), and how long its swing takes to finish once it has come out
  // (milliseconds, only drawn).
  knockback: number
  swingMs: number
  // How many times it hits (a spin's turns), SPIN_TICKS apart.
  hits: number
  // A throw's or a shot's: how fast it flies (units a tick), and how far at most (units).
  speed: number
  range: number
  cooldown: number
  // How long the attack button has to be held for it, in ticks (its `charge`, or CHARGE_TICKS); how long after it is let
  // go it lands (or flies), in ticks; and how far it steps the player forward, in units (a spin, a strike, a slam).
  charge: number
  windup: number
  lunge: number
  // A lunging one's: how far through its lunge the hit comes out, and how long the player slides on after (as a weapon's
  // `lungeHit` and `endLag`).
  lungeHit: number
  endLag: number
  // A blast's: what comes down, how far round it it hurts (units), and how long it takes to come down (ticks).
  projectile?: ItemId
  radius?: number
  delay?: number
}

// How long the attack button has to be held for a charged attack that does not say (its `charge`), in ticks (half a
// second).
export const CHARGE_TICKS = 15
// How far a hit knocks what it hurts back, if its weapon does not say (units): a melee attack's, and a shot's or a
// cast's.
export const HIT_KNOCKBACK = Math.round(0.45 * SUB)
export const SHOT_KNOCKBACK = Math.round(0.3 * SUB)
// How long a swing takes to finish once it has come out, if its weapon does not say (seconds): most attacks'; a slam's,
// a big strike's or a leap's coming down, slower and heavier; and an oar's stroke.
export const SWING_SECONDS = 0.28
export const SLAM_SECONDS = 0.42
export const ROW_SECONDS = 0.45
// How long each turn of a spin takes, in ticks.
export const SPIN_TICKS = 8
// A melee attack steps the player forward its `lunge` over LUNGE_TICKS (so walking backwards and swinging is cut
// short). A dash goes its `range` over DASH_TICKS.
export const LUNGE_TICKS = 3
export const DASH_TICKS = 6

// A weapon as its (first) plain attack makes it: the weapon's own fields with that attack's. (Each step of an attack
// sequence is one of these too, with that step's attack: see `combo`.)
export type Weapon = {
  key: string
  name: string
  // To creatures (before their armour), and to plants, rocks and what was put down.
  damage: number
  harvest: number
  range: number
  arc: number
  // Above 0, the attack is a straight rectangle this wide (in units) instead of an arc.
  width: number
  // A strike's reach round the spot it lands on (units).
  radius: number
  // How many ticks after its windup before the next attack; and, a step of an attack sequence, before the next step
  // (its `chain`: see `chainTicks`).
  cooldown: number
  chain: number
  basic: BasicStyle
  ammo?: readonly ItemId[]
  // What a cast sends flying (drawn only).
  projectile?: ItemId
  // How long after the button its attack lands (a melee attack) or flies (a shot, a cast), in ticks; how fast what it
  // shoots flies, in units a tick; and how far a melee attack steps the player forward, in units.
  windup: number
  speed: number
  lunge: number
  // A lunging one's: how far through its lunge the hit comes out (`lungeHit`, 0 as it starts to 1 at its end), and how
  // long the player slides on after it, braking to a stop, with no say in where they go (`endLag`, ticks).
  lungeHit: number
  endLag: number
  // How far its hits knock what they hurt back (units), and how long its swing takes to finish once it has come out
  // (milliseconds, only drawn).
  knockback: number
  swingMs: number
  // What it does held down and let go, if anything.
  charged?: ChargedAttack
  // A bug net (`catches`): what its swing covers that can be caught (a bug, a bee) is caught, into the player's
  // inventory, instead of hurt (see the room's combat.ts).
  catches?: boolean
  // Its attack sequence, if it has more than one plain attack (see `attacks` above).
  combo?: Combo
}

// A weapon's attack sequence: each step is the weapon as that attack makes it (its own shape, damage, lunge, cooldown),
// and `window` how many ticks after the next step can first be made it can still be made (its `comboWindow`).
export type Combo = { window: number; steps: readonly Weapon[] }

// Where a player is in an attack sequence: the step they last made, with which weapon (its key), and from when and until
// when the next step can be made (`at` and `until`: ticks on the server, page time on the page).
export type ComboState = { key: string; step: number; at: number; until: number }

const BASICS: readonly BasicStyle[] = ['jab', 'swing', 'thrust', 'strike', 'shot', 'row', 'cast']
// What a weapon has of its own, and what each of its plain attacks has.
// What data/weapons.json has at its top beside the weapons.
const WEAPON_SETTINGS = ['comboSteps']
const WEAPON_FIELDS = ['name', 'harvest', 'ammo', 'catches', 'comboWindow', 'attacks', 'charged']
const ATTACK_FIELDS = [
  'basic',
  'damage',
  'range',
  'arc',
  'width',
  'radius',
  'speed',
  'projectile',
  'windup',
  'lunge',
  'lungeHit',
  'endLag',
  'chain',
  'cooldown',
  'knockback',
  'swing',
]
// The attacks an attack sequence can be made of.
const COMBO_BASICS: readonly BasicStyle[] = ['jab', 'swing', 'thrust', 'strike']
// The fields of each kind of charged attack, besides `kind` (and `charge`, `knockback` and, but for a spin,
// `swing`, which any can have).
const CHARGED_FIELDS: Readonly<Record<ChargedKind, readonly string[]>> = {
  spin: ['damage', 'spins', 'cooldown', 'windup', 'lunge', 'lungeHit', 'endLag'],
  strike: ['damage', 'range', 'radius', 'cooldown', 'windup', 'lunge', 'lungeHit', 'endLag'],
  dash: ['damage', 'range', 'width', 'cooldown', 'windup'],
  slam: ['damage', 'range', 'width', 'cooldown', 'windup', 'lunge', 'lungeHit', 'endLag'],
  throw: ['damage', 'speed', 'range', 'cooldown', 'windup'],
  shot: ['damage', 'speed', 'range', 'pierce', 'cooldown', 'windup'],
  blast: ['projectile', 'damage', 'range', 'radius', 'delay', 'cooldown', 'windup'],
  rush: ['damage', 'range', 'radius', 'cooldown', 'windup'],
  leap: ['damage', 'range', 'radius', 'air', 'cooldown', 'windup'],
}

export const WEAPONS: ReadonlyMap<string, Weapon> = parseWeapons(weaponsData)

// The fastest attacking again and again can step a player forward (units a second): the next step of an attack
// sequence can follow once a lunge is over, so lunge after lunge pushes them on every tick, the longest lunge's tick of it (rounded up to
// a whole PUSH_STEP, as a push is). The server lets a player push themselves at least this fast (see PUSH_REFILL in
// game-room.ts), so it never holds back a lunge the page has made.
export const FASTEST_LUNGING = Math.max(
  0,
  ...[...WEAPONS.values()]
    .flatMap((weapon) => [...(weapon.combo?.steps ?? [weapon]), ...(weapon.charged ? [weapon.charged] : [])])
    .map((attack) => Math.ceil(attack.lunge / LUNGE_TICKS / PUSH_STEP) * PUSH_STEP * TPS),
)

function parseWeapons(data: unknown): Map<string, Weapon> {
  if (typeof data !== 'object' || data === null) throw new Error('data/weapons.json must be an object of weapons.')
  const settings = data as Record<string, unknown>
  const comboSteps = settings.comboSteps === undefined ? 1 : settings.comboSteps
  if (typeof comboSteps !== 'number' || !Number.isInteger(comboSteps) || comboSteps < 1)
    throw new Error('data/weapons.json: "comboSteps" must be a whole number, 1 or more.')
  const weapons = new Map<string, Weapon>()
  for (const [key, entry] of Object.entries(data)) {
    if (WEAPON_SETTINGS.includes(key)) continue
    const fail: Fail = failIn(`data/weapons.json, ${key}`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, WEAPON_FIELDS, fail)
    if (key !== 'hand' && !itemByKey(key)) fail('there is no item of that key')
    const ammo = raw.ammo === undefined ? undefined : ammoOf(raw.ammo, fail)
    if (!Array.isArray(raw.attacks) || raw.attacks.length !== 1)
      fail('"attacks" must be a list of one attack (an attack sequence is that one over again: see "comboSteps")')
    const chains = raw.comboWindow !== undefined
    const first = attackOf(
      fieldsOf((raw.attacks as unknown[])[0], 'it', (problem) => fail(`"attacks": ${problem}`)),
      ammo,
      chains,
      fail,
    )
    if (chains && !COMBO_BASICS.includes(first.basic)) fail(`only ${COMBO_BASICS.join(', ')} chain (have a "comboWindow")`)
    if (ammo !== undefined && first.basic !== 'shot') fail('only a "shot" weapon has "ammo"')
    const charged = raw.charged === undefined ? undefined : chargedOf(fieldsOf(raw.charged, '"charged"', fail), first.range, first.basic, fail)
    const item = itemByKey(key)
    const own = {
      key,
      // Bare hands are no item, so they need a name of their own.
      name: typeof raw.name === 'string' ? raw.name : item ? item.name : fail('"name" must be given: it is no item'),
      harvest: numberField(raw, 'harvest', fail),
      ...(ammo !== undefined ? { ammo } : {}),
      ...(charged ? { charged } : {}),
      ...(raw.catches === true ? { catches: true } : raw.catches !== undefined && raw.catches !== false ? fail('"catches" must be true or false') : {}),
    }
    const weapon: Weapon = { ...own, ...first }
    // Its attack sequence: its one attack, `comboSteps` times over.
    if (chains && comboSteps > 1)
      weapon.combo = { window: ticksField(raw, 'comboWindow', fail), steps: Array.from({ length: comboSteps }, () => ({ ...own, ...first })) }
    weapons.set(key, weapon)
  }
  if (!weapons.has('hand')) throw new Error('data/weapons.json needs a "hand" weapon: what a player hits with bare-handed.')
  return weapons
}

// The fields of a weapon that are its attack's (everything but what the weapon itself has).
type Attack = Omit<Weapon, 'key' | 'name' | 'harvest' | 'ammo' | 'charged' | 'catches' | 'combo'>

// A weapon's plain attack, from its entry in "attacks" (`ammo` is the weapon's; `inSequence`: it chains, having a
// "comboWindow").
// A weapon's `ammo`: one item's key, or a list of them.
function ammoOf(value: unknown, fail: Fail): readonly ItemId[] {
  const keys = Array.isArray(value) ? value : [value]
  if (keys.length === 0) fail('"ammo" must be an item, or a list of items')
  return keys.map((key) => itemFromKey(key, fail))
}

// What a "shot" weapon shoots next, of its `ammo`: what is in the ammo slot, if it shoots that, else the first of its
// ammo the player has (none: undefined).
export function ammoFor(weapon: Weapon, inventory: Inventory): ItemId | undefined {
  const kinds = weapon.ammo ?? []
  const slot = inventory.slots[AMMO_SLOT]
  if (slot && slot.count > 0 && slot.data === undefined && kinds.includes(slot.item)) return slot.item
  return kinds.find((kind) => countTakeable(inventory, kind) > 0)
}

function attackOf(raw: Fields, ammo: readonly ItemId[] | undefined, inSequence: boolean, fail: Fail): Attack {
  onlyFields(raw, ATTACK_FIELDS, fail)
  const basic = raw.basic as BasicStyle
  if (!BASICS.includes(basic)) fail(`"basic" must be one of ${BASICS.join(', ')}`)
  if (basic === 'shot' && ammo === undefined) fail('a "shot" needs its weapon to have "ammo"')
  if ((basic === 'shot' || basic === 'cast') && !(typeof raw.range === 'number' && raw.range > 0))
    fail(`a "${basic}" needs a "range": how far it flies at most`)
  const projectile = raw.projectile === undefined ? undefined : itemFromKey(raw.projectile, fail)
  if ((basic === 'cast') !== (projectile !== undefined)) fail('a "cast" needs a "projectile", and only it has one')
  if (basic === 'strike' && !(typeof raw.radius === 'number' && raw.radius > 0)) fail('a "strike" needs a "radius"')
  const lunge = tilesField(raw, 'lunge', fail, 0)
  const cooldown = secondsField(raw, 'cooldown', fail)
  if (!inSequence && raw.chain !== undefined) fail('"chain" is only for an attack that chains (its weapon has a "comboWindow")')
  return {
    basic,
    damage: numberField(raw, 'damage', fail),
    range: tilesField(raw, 'range', fail, 0),
    arc: (numberField(raw, 'arc', fail, 0, 90) * Math.PI) / 180,
    width: tilesField(raw, 'width', fail, 0),
    radius: tilesField(raw, 'radius', fail, 0),
    cooldown,
    chain: raw.chain === undefined ? (lunge > 0 ? LUNGE_TICKS : cooldown) : secondsField(raw, 'chain', fail),
    ...(projectile !== undefined ? { projectile } : {}),
    windup: ticksField(raw, 'windup', fail, 0),
    speed: speedField(raw, 'speed', fail, 0),
    lunge,
    ...lungeTiming(raw, fail),
    knockback: raw.knockback === undefined ? (basic === 'shot' || basic === 'cast' ? SHOT_KNOCKBACK : HIT_KNOCKBACK) : tilesField(raw, 'knockback', fail),
    swingMs: Math.round(numberField(raw, 'swing', fail, 0, basic === 'row' ? ROW_SECONDS : SWING_SECONDS) * 1000),
  }
}

// A lunge's timing, from an attack's `lungeHit` (0 to 1: at its end if not given) and `endLag` (seconds: none if not
// given).
function lungeTiming(raw: Fields, fail: Fail): { lungeHit: number; endLag: number } {
  const lungeHit = numberField(raw, 'lungeHit', fail, 0, 1)
  if (lungeHit > 1) fail('"lungeHit" must be 0 (as the lunge starts) to 1 (at its end)')
  return { lungeHit, endLag: ticksField(raw, 'endLag', fail, 0) }
}

// A step of a weapon's attack sequence: the weapon as that attack makes it (the weapon itself, with no sequence).
export function comboStep(weapon: Weapon, step: number): Weapon {
  const steps = weapon.combo?.steps
  return steps ? steps[((step % steps.length) + steps.length) % steps.length] : weapon
}

// Which step of a weapon's attack sequence its next plain attack, made at `time`, is: the one after the `last` made, if
// that was with this weapon, was not the last step, and `time` is not past its `until`; else the first (starting over,
// after the cooldown: see `chainTicks`).
export function nextComboStep(weapon: Weapon, last: ComboState | undefined, time: number): number {
  const steps = weapon.combo?.steps
  if (!steps || !last || last.key !== weapon.key || time > last.until || last.step + 1 >= steps.length) return 0
  return last.step + 1
}

// How many ticks after a step of an attack sequence the next step can be made: its `chain` after its windup. Starting
// the sequence over (or anything else) waits the whole cooldown (attackTicks).
export function chainTicks(step: Weapon): number {
  return step.windup + step.chain
}

// A weapon's charged attack, from its "charged" in weapons.json (`range` is the weapon's own, in units: a spin's reach).
function chargedOf(raw: Fields, range: number, basic: BasicStyle, fail: Fail): ChargedAttack {
  const kind = raw.kind as ChargedKind
  if (!Object.hasOwn(CHARGED_FIELDS, kind)) fail(`"charged.kind" must be one of ${Object.keys(CHARGED_FIELDS).join(', ')}`)
  onlyFields(raw, ['kind', 'charge', 'knockback', ...(kind === 'spin' ? [] : ['swing']), ...CHARGED_FIELDS[kind]], fail, '"charged": ')
  if ((kind === 'shot') !== (basic === 'shot')) fail('a "shot" weapon charges a "shot", and only it does')
  const tiles = (field: string): number => tilesField(raw, field, fail)
  const flies = CHARGED_TRAITS[kind].flies
  const swing = CHARGED_TRAITS[kind].overhead ? SLAM_SECONDS : kind === 'dash' ? SWING_SECONDS / 2 : SWING_SECONDS
  const lunge = raw.lunge === undefined ? 0 : tiles('lunge')
  const base = {
    kind,
    damage: numberField(raw, 'damage', fail, 1),
    cooldown: secondsField(raw, 'cooldown', fail),
    charge: secondsField(raw, 'charge', fail, CHARGE_TICKS / TPS),
    windup: ticksField(raw, 'windup', fail, 0),
    lunge,
    ...lungeTiming(raw, fail),
    knockback: raw.knockback === undefined ? (flies ? SHOT_KNOCKBACK : HIT_KNOCKBACK) : tiles('knockback'),
    swingMs: Math.round(numberField(raw, 'swing', fail, 0, swing) * 1000),
    hits: 1,
    speed: 0,
    range: 0,
  }
  const speed = (): number => speedField(raw, 'speed', fail)
  switch (kind) {
    case 'spin':
      return { ...base, area: { kind: 'cone', range, arc: Math.PI * 2 }, hits: Math.round(numberField(raw, 'spins', fail, 1)) }
    case 'strike':
      return { ...base, area: { kind: 'circle', distance: tiles('range'), radius: tiles('radius') } }
    case 'dash':
    case 'slam':
      return { ...base, area: { kind: 'band', length: tiles('range'), width: tiles('width') } }
    case 'throw':
      return { ...base, speed: speed(), range: tiles('range') }
    case 'shot':
      if (raw.pierce !== undefined && typeof raw.pierce !== 'boolean') fail('"pierce" must be true or false')
      return { ...base, speed: speed(), range: raw.range === undefined ? range : tiles('range'), ...(raw.pierce === true ? { pierce: true } : {}) }
    case 'rush':
      // All round where the player stops (a circle about them: `distance` 0).
      return { ...base, range: tiles('range'), area: { kind: 'circle', distance: 0, radius: tiles('radius') } }
    case 'leap':
      return {
        ...base,
        range: tiles('range'),
        area: { kind: 'circle', distance: 0, radius: tiles('radius') },
        air: secondsField(raw, 'air', fail),
      }
    case 'blast':
      return {
        ...base,
        range: tiles('range'),
        projectile: itemFromKey(raw.projectile, fail),
        radius: tiles('radius'),
        delay: secondsField(raw, 'delay', fail),
      }
  }
}

// What a weapon's basic attack covers (nothing for a shot or a cast: what it shoots does the hitting).
export function basicArea(weapon: Weapon): AttackArea | undefined {
  if (weapon.basic === 'shot' || weapon.basic === 'cast') return undefined
  if (weapon.basic === 'strike') return { kind: 'circle', distance: weapon.range, radius: weapon.radius }
  if (weapon.width > 0) return { kind: 'band', length: weapon.range, width: weapon.width }
  return { kind: 'cone', range: weapon.range, arc: weapon.arc }
}

// How far from the attacker an area reaches at most, in units.
export function areaReach(area: AttackArea): number {
  return area.kind === 'cone' ? area.range : area.kind === 'band' ? area.length : area.distance + area.radius
}

// Whether a point is inside an area an attack from `origin` along `facing` covers, give or take `margin` (how far the
// target reaches from its middle).
export function inArea(area: AttackArea, origin: { x: number; y: number }, facing: number, target: { x: number; y: number }, margin = 0): boolean {
  if (area.kind === 'circle') {
    const spot = strikeSpot(origin, facing, area.distance)
    return Math.hypot(target.x - spot.x, target.y - spot.y) <= area.radius + margin
  }
  if (area.kind === 'band') return inSwing(origin, facing, area.length, 0, target, margin, area.width)
  return inSwing(origin, facing, area.range, area.arc, target, margin)
}

// How a player steps as they attack: its `lunge` (a dash: its range), in units, over how many ticks; nothing for an
// attack with no lunge, which they make standing. A rush or a leap goes to the spot aimed at, `aim` units away, but no
// further than its range (a rush over DASH_TICKS, a leap over its time in the air). A lunge's `hit`: how many ticks
// into it the hit comes out (its `lungeHit` of the way through); and its `brake`: how many ticks the player slides
// on after it, slowing to a stop, with no say in where they go (its `endLag`). (A dash, a rush or a leap: neither.)
export type Lunge = { distance: number; ticks: number; hit: number; brake: number }
export function lungeOf(weapon: Weapon, charged: boolean, aim = Number.POSITIVE_INFINITY): Lunge | undefined {
  const step = (distance: number, timing: { lungeHit: number; endLag: number }): Lunge => ({
    distance,
    ticks: LUNGE_TICKS,
    hit: Math.round(timing.lungeHit * LUNGE_TICKS),
    brake: timing.endLag,
  })
  if (charged && weapon.charged) {
    const attack = weapon.charged
    if (attack.kind === 'dash') return { distance: attack.area?.kind === 'band' ? attack.area.length : 0, ticks: DASH_TICKS, hit: 0, brake: 0 }
    if (CHARGED_TRAITS[attack.kind].travels) {
      const ticks = travelTicks(attack)
      return { distance: Math.round(Math.max(0, Math.min(attack.range, aim))), ticks, hit: ticks, brake: 0 }
    }
    return attack.lunge > 0 ? step(attack.lunge, attack) : undefined
  }
  return weapon.lunge > 0 ? step(weapon.lunge, weapon) : undefined
}

// How long a rush or a leap takes the player to get where it goes, in ticks (0 for any other attack): the hit all round
// comes once they are there. However near the spot aimed at, it takes as long (a rush DASH_TICKS, a leap its time in the
// air), and never so little that its whole range would be a step longer than a tick's push can be (PUSH_MAX): so the
// pages that see someone else's (who know only which way it went) know when it lands.
export function travelTicks(attack: ChargedAttack): number {
  if (attack.kind !== 'rush' && attack.kind !== 'leap') return 0
  return Math.max(attack.kind === 'rush' ? DASH_TICKS : (attack.air ?? DASH_TICKS), Math.ceil(attack.range / PUSH_MAX))
}

// How many ticks an attack keeps its player from the next (basic, or charged): its windup, the time a rush or a leap
// takes to get there (travelTicks), and its cooldown (the next step of an attack sequence can come sooner: see `chainTicks`). The server
// holds the player to it, and the page waits as long, so it never shows an attack the server would refuse as too soon.
export function attackTicks(weapon: Weapon, charged: boolean): number {
  const attack = charged ? weapon.charged : undefined
  return attack ? attack.windup + travelTicks(attack) + attack.cooldown : weapon.windup + weapon.cooldown
}

// How many ticks something shot or thrown flies before it comes down: as long as it takes to go `range` units at
// `speed` units a tick.
export function flightTicks(range: number, speed: number): number {
  return Math.max(1, Math.ceil(range / Math.max(1, speed)))
}

// Bare fists: what a player attacks with holding nothing that is a weapon (nothing at all, or logs, seeds, a hide: any
// item that is not a weapon or a tool is punched with).
const HAND = WEAPONS.get('hand')!

// What an attack holding an item is made with: the item's weapon, if it is one; fists otherwise (and holding nothing).
export function weaponOf(item: ItemId): Weapon {
  return (item !== NO_ITEM ? WEAPONS.get(getItem(item).key) : undefined) ?? HAND
}

// The weapon in a slot of an inventory (see weaponOf; fists for the bare hand, slot -1).
export function weaponIn(inventory: Inventory, slot: number): Weapon {
  const held = inventory.slots[slot]
  return weaponOf(held && held.count > 0 ? held.item : NO_ITEM)
}

// The way from one point to another, as an angle in radians, and how far apart two angles are (0 to π).
export function angleTo(from: { x: number; y: number }, to: { x: number; y: number }): number {
  return Math.atan2(to.y - from.y, to.x - from.x)
}
export function angleBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2)
  return d > Math.PI ? Math.PI * 2 - d : d
}

// Whether a point is within an attack's reach: within `range` (plus `margin`, how far the target reaches from its
// middle) of `origin`, and within half of `arc` of the way it faces (anything right on top of the attacker counts).
// With a `width`, the reach is instead a straight rectangle out in front, `range` long and `width` wide.
export function inSwing(
  origin: { x: number; y: number },
  facing: number,
  range: number,
  arc: number,
  target: { x: number; y: number },
  margin = 0,
  width = 0,
): boolean {
  const distance = Math.hypot(target.x - origin.x, target.y - origin.y)
  if (width > 0) {
    if (distance <= margin + SUB / 4) return true
    const dx = target.x - origin.x
    const dy = target.y - origin.y
    const along = dx * Math.cos(facing) + dy * Math.sin(facing)
    const side = -dx * Math.sin(facing) + dy * Math.cos(facing)
    return along >= 0 && along <= range + margin && Math.abs(side) <= width / 2 + margin
  }
  if (distance > range + margin) return false
  if (distance <= margin + SUB / 4) return true
  return angleBetween(facing, angleTo(origin, target)) <= arc / 2 + Math.atan2(margin, Math.max(distance, 1))
}

// Where a strike `range` ahead of `origin` comes down.
export function strikeSpot(origin: { x: number; y: number }, facing: number, range: number): PlayerPosition {
  return { x: Math.round(origin.x + Math.cos(facing) * range), y: Math.round(origin.y + Math.sin(facing) * range) }
}

// Every plant, rock and building whose tile's middle is within `radius` (give or take half a tile) of a point, nearest
// first: what a strike hits.
export function tilesNear(world: FactoryWorld, middle: PlayerPosition, radius: number): Entity[] {
  return hittableAround(world, middle, radius, (tile) => Math.hypot(tile.x - middle.x, tile.y - middle.y) <= radius + SUB / 2)
}

// The plants, rocks and buildings within `reach` (units, plus a tile) of a point whose tile's middle `covered` says is
// covered, nearest the point first.
function hittableAround(world: FactoryWorld, from: PlayerPosition, reach: number, covered: (middle: PlayerPosition) => boolean): Entity[] {
  const tileX = floorDiv(from.x, SUB)
  const tileY = floorDiv(from.y, SUB)
  const tiles = Math.ceil(reach / SUB) + 1
  const found: Array<{ entity: Entity; distance: number }> = []
  for (let y = tileY - tiles; y <= tileY + tiles; y++) {
    for (let x = tileX - tiles; x <= tileX + tiles; x++) {
      // What stands on the tile, else (once nothing that can be hit is) the floor under it.
      const on = world.entityAt(x, y)
      const entity = on && isHittable(on) ? on : world.floorAt(x, y)
      if (!entity || !isHittable(entity)) continue
      const middle = tileMiddle(x, y)
      if (covered(middle)) found.push({ entity, distance: Math.hypot(middle.x - from.x, middle.y - from.y) })
    }
  }
  return found.sort((a, b) => a.distance - b.distance || a.entity.id - b.entity.id).map((entry) => entry.entity)
}

// What a melee attack covering `area` hits of the plants, rocks and buildings: in its swing or strip, or round where a
// strike lands. A swing is not stopped by what is in the way (only what flies is: see the room's combat.ts).
export function tilesHitBy(world: FactoryWorld, area: AttackArea, origin: PlayerPosition, facing: number): Entity[] {
  return area.kind === 'circle'
    ? tilesNear(world, strikeSpot(origin, facing, area.distance), area.radius)
    : area.kind === 'band'
      ? tilesIn(world, origin, facing, area.length, 0, area.width)
      : tilesIn(world, origin, facing, area.range, area.arc)
}

// Whether `to` can be seen from `from` with nothing in the way: no dungeon wall, and nothing solid (a tree, a chest, a
// rock) on any tile between them (the tiles at the two ends do not count). What a monster can see past.
export function attackClear(world: FactoryWorld, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  const fromX = floorDiv(from.x, SUB)
  const fromY = floorDiv(from.y, SUB)
  const toX = floorDiv(to.x, SUB)
  const toY = floorDiv(to.y, SUB)
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (SUB / 4)))
  for (let i = 1; i < steps; i++) {
    const x = floorDiv(Math.round(from.x + ((to.x - from.x) * i) / steps), SUB)
    const y = floorDiv(Math.round(from.y + ((to.y - from.y) * i) / steps), SUB)
    if ((x === fromX && y === fromY) || (x === toX && y === toY)) continue
    if (dungeonBlocks(x, y)) return false
    const entity = world.entityAt(x, y)
    if (entity && BUILDINGS[entity.kind].solid) return false
  }
  return true
}

// Every plant, rock and building whose tile a swing reaches (its middle, give or take half a tile), nearest first. The
// page works out the same, to show what a swing hits the moment it swings.
export function tilesIn(world: FactoryWorld, origin: PlayerPosition, facing: number, range: number, arc: number, width = 0): Entity[] {
  return hittableAround(world, origin, range, (middle) => inSwing(origin, facing, range, arc, middle, SUB / 2, width))
}
