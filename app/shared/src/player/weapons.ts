import weaponsData from '../../../../data/items/weapons.json' with { type: 'json' }
import { BUILDINGS } from '../buildings/buildings.ts'
import { AMMO_SLOT, SUB, TPS } from '../core/constants.ts'
import {
  degreesField,
  failIn,
  fieldsOf,
  flagField,
  numberField,
  onlyFields,
  secondsField,
  speedField,
  ticksField,
  tilesField,
  type Fail,
  type Fields,
} from '../core/data-check.ts'
import { floorDiv, tileMiddle, type PlayerPosition } from '../core/geometry.ts'
import { dungeonBlocks } from '../world/dungeon.ts'
import { isHittable, type Entity } from '../sim/entity.ts'
import type { FactoryWorld } from '../sim/factory-world.ts'
import { PUSH_MAX, PUSH_STEP } from './movement.ts'
import { countTakeable, type Inventory } from '../items/inventory.ts'
import { getItem, itemByKey, itemFromKey } from '../items/items.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'

// Weapons, from data/items/weapons.json (where to tweak them): what a player attacks with, by what is in the picked
// hotbar slot (an item with an entry there), or their fists ("hand") with anything else, or with nothing picked (Q). In
// the file, by item key, distances are in tiles, times in seconds and angles in degrees; here, units, ticks and
// radians. An attack is the left click, aimed at the mouse; the right click never attacks (it is for using things).
//
// A weapon has:
// - `name`: what it is called (bare hands only: a weapon item is called what the item is).
// - `harvest`: what each of its hits does to a plant, a rock or something put down: an axe to trees and what was put
//   down, a pickaxe to rocks, anything to a bush (see `resourceDamage`).
// - `ammo`: what a "shot" uses up (an arrow, a sling stone, a bolt), or a list of what it can (a bow: arrows, or poison
//   arrows): the one in the ammo slot if it is one of them, else the first of them the player has (see `ammoFor`).
// - `catches`: a bug net's: what its swing covers that can be caught (a bug, a bee) is caught instead of hurt.
// - `combo`: its attacks, one after the other: click, click, click. Each is an attack of its own (the fields below), so
//   each has its own look, reach, damage and timing; the last is the finisher. As many as you like; one is a weapon
//   with no combo (the same attack again and again).
// - `comboWindow`: how long (seconds) after the next attack of the combo could be made it still can be. Later than
//   that, after the last one, or after a charged attack or another weapon's, the combo starts again from the first.
// - `charged`: what it does with the button held down and let go (left out: nothing; holding goes on attacking).
//
// Each attack:
// - `style`: "jab" (a punch), "swing", "thrust", "strike" (brought down from overhead), "row" (an oar: a stroke pulled
//   in towards the player, which aboard a boat pushes the boat: see the room's boats.ts), "shot" (one of the weapon's
//   `ammo` flies) or "cast" (a staff: its `projectile` flies, which is only drawn: none is used up, and none lands).
// - `side`: "right" (if not given) or "left": which side a swing comes from, or which fist a jab is.
// - `damage`: what each hit takes off a creature, before its armour (see `damageAfterArmor`).
// What it reaches (everything in it is hit: every creature, and every plant, rock and building):
// - `range`, and one of: `arc`, how wide a swing is (degrees; 360 is all round); `width`, for a straight strip `range`
//   long and this wide; or `radius`, for a strike: a circle this big, `range` ahead.
// - a shot or a cast: `range`, how far it flies at most, and `speed`, tiles a second.
// When (all in seconds):
// - `windup`: from the button to the hit (or to when it flies). 0 is at once.
// - `swing`: how long the weapon takes to come through and settle. Only drawn: it does not change when anything
//   happens.
// - `chain`: from the hit to when the next attack of the combo can be made. (Of the last one it means nothing.)
// - `endLag`: from the hit to when the player can walk again (if not given: until the next can be made).
// - `cooldown`: from the hit to when an attack that is not the next of the combo can be made: starting the combo over,
//   or attacking with something else. The finisher's is the enemies' chance to hit back.
// How it moves the player:
// - `lunge`: how far (tiles) it carries them forward, quick at first and easing to a stop (it stops short at whatever
//   is in the way); `lungeTime`: how long it takes (LUNGE_SECONDS if not given); `lungeHit`: how far through it the hit
//   comes, 0 (as it starts) to 1 (at its end, if not given). It is timed for the hit to come at its `windup`; if the
//   windup is shorter than that, the hit waits for the lunge.
// What a hit does to what it hits (but a boss, which only takes the damage):
// - `stun`: how long (seconds) it can do nothing, whatever it was in the middle of being called off. For a combo to
//   hold them it has to be longer than the `chain` and the next attack's `windup`.
// - `knockback`: how far (tiles) it is pushed the way the attack goes (away from the middle, for one that goes all
//   round).
// - `gather`: how much of the way (0 to 1) it is pulled in to the line the attack is aimed along, so a crowd is drawn
//   together for the next hit (0 if not given).
//
// A weapon's `charged` attack goes when the button has been held for its `charge` (seconds; CHARGE_TICKS if not given)
// and is let go. By its `kind`:
//   - "slam": a long, narrow strip, `range` long and `width` wide;
//   - "strike": a big strike, `radius` across, `range` ahead;
//   - "spin": round and round `spins` times (SPIN_TICKS each), hitting everything within `range` on each turn;
//   - "dash": the player dashes `range` tiles the way it is aimed, hitting everything `width` wide along the way;
//   - "rush": the player dashes to the spot aimed at (at most `range` away), through whatever is in the way, and swipes
//     all round where they stop, `radius` across;
//   - "leap": the player launches up into the air and comes down on the spot aimed at (at most `range` away) `air`
//     seconds later, hitting everything within `radius` of where they land;
//   - "throw": the weapon itself flies `range` tiles at `speed`, and sticks in the ground where it comes down, to be
//     knocked loose and picked up again;
//   - "shot": the ammo flies `range` tiles at `speed` (it was drawn while the button was held, so its `windup` is
//     usually 0); with `pierce`, through every creature (and player) on its way, hurting each once;
//   - "blast": its `projectile` comes down from high above on the spot aimed at (at most `range` away), `delay` seconds
//     later, hurting every creature within `radius` of it.
//   Besides those, any has `damage`, `windup`, `cooldown`, `swing`, `stun`, `knockback` and `gather`, as above, and a
//   slam, a strike or a spin `lunge`, `lungeTime`, `lungeHit` and `endLag`. Nothing hurts the player on the way of a
//   dash, a rush or a leap.
export type AttackStyle = 'jab' | 'swing' | 'thrust' | 'strike' | 'shot' | 'row' | 'cast'
export type Side = 'right' | 'left'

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

// What a hit does to what it hits, besides its damage: how far it is pushed (units), how much of the way it is pulled
// in to the line aimed along (0 to 1), and how long it is stunned (ticks).
export type HitForce = { knockback: number; gather: number; stun: number }

// What every attack has, plain or charged (each as above, in units and ticks; `swingMs` in milliseconds).
type AttackBase = HitForce & {
  damage: number
  range: number
  speed: number
  windup: number
  swingMs: number
  cooldown: number
  endLag: number
  lunge: number
  lungeTicks: number
  lungeHit: number
  projectile?: ItemId
}

export type ChargedAttack = AttackBase & {
  kind: ChargedKind
  // A melee one's reach (a rush's or a leap's: all round where the player stops).
  area?: AttackArea
  // A shot that goes through what it hits (see `pierce`).
  pierce?: boolean
  // A leap's: how long the player is in the air (ticks).
  air?: number
  // How many times it hits (a spin's turns), SPIN_TICKS apart.
  hits: number
  // How long the attack button has to be held for it, in ticks (its `charge`, or CHARGE_TICKS).
  charge: number
  // A blast's: how far round it it hurts (units), and how long it takes to come down (ticks).
  radius?: number
  delay?: number
}

// One of a weapon's plain attacks.
type Attack = AttackBase & {
  style: AttackStyle
  side: Side
  arc: number
  // Above 0, the attack is a straight strip this wide (in units) instead of an arc.
  width: number
  // A strike's reach round the spot it lands on (units).
  radius: number
  chain: number
}

// How long the attack button has to be held for a charged attack that does not say (its `charge`), in ticks (half a
// second).
export const CHARGE_TICKS = 15
// What an attack that does not say has: its knockback (units; a melee attack's, and a shot's or a cast's), its stun and
// its lunge's time (seconds).
export const HIT_KNOCKBACK = Math.round(0.45 * SUB)
export const SHOT_KNOCKBACK = Math.round(0.3 * SUB)
const STUN_SECONDS = 0.3
export const LUNGE_SECONDS = 0.1
// How long a swing takes to come through and settle, if its weapon does not say (seconds): most attacks'; a slam's,
// a big strike's or a leap's coming down, slower and heavier; and an oar's stroke.
export const SWING_SECONDS = 0.28
export const SLAM_SECONDS = 0.42
export const ROW_SECONDS = 0.45
// How long each turn of a spin takes, in ticks.
export const SPIN_TICKS = 8
// A dash goes its `range` over DASH_TICKS.
export const DASH_TICKS = 6

// What a weapon has of its own, whichever of its attacks it is making.
type WeaponSelf = {
  key: string
  name: string
  harvest: number
  ammo?: readonly ItemId[]
  catches?: boolean
  charged?: ChargedAttack
}

// A weapon as one of its plain attacks makes it: the weapon's own fields with that attack's (the first of its combo's,
// as WEAPONS has it). `combo` is all of them, each a weapon like this.
export type Weapon = WeaponSelf & Attack & { combo?: Combo }

// A weapon's combo: each step is the weapon as that attack makes it, and `window` how many ticks after the next step
// can first be made it can still be made (its `comboWindow`).
export type Combo = { window: number; steps: readonly Weapon[] }

// Where a player is in a combo: the step they last made, with which weapon (its key), and from when and until when the
// next step can be made (`at` and `until`: ticks on the server, page time on the page).
export type ComboState = { key: string; step: number; at: number; until: number }

const STYLES: readonly AttackStyle[] = ['jab', 'swing', 'thrust', 'strike', 'shot', 'row', 'cast']
const SIDES: readonly Side[] = ['right', 'left']
const WEAPON_FIELDS = ['name', 'harvest', 'ammo', 'catches', 'comboWindow', 'combo', 'charged']
const HIT_FIELDS = ['damage', 'windup', 'swing', 'cooldown', 'knockback', 'gather', 'stun']
const LUNGE_FIELDS = ['lunge', 'lungeTime', 'lungeHit', 'endLag']
const ATTACK_FIELDS = ['style', 'side', ...HIT_FIELDS, ...LUNGE_FIELDS, 'range', 'arc', 'width', 'radius', 'speed', 'projectile', 'chain']
// The fields of each kind of charged attack, besides `kind`, `charge` and HIT_FIELDS.
const CHARGED_FIELDS: Readonly<Record<ChargedKind, readonly string[]>> = {
  spin: ['range', 'spins', ...LUNGE_FIELDS],
  strike: ['range', 'radius', ...LUNGE_FIELDS],
  dash: ['range', 'width'],
  slam: ['range', 'width', ...LUNGE_FIELDS],
  throw: ['speed', 'range'],
  shot: ['speed', 'range', 'pierce'],
  blast: ['projectile', 'range', 'radius', 'delay'],
  rush: ['range', 'radius'],
  leap: ['range', 'radius', 'air'],
}

export const WEAPONS: ReadonlyMap<string, Weapon> = parseWeapons(weaponsData)

// Every attack a weapon has: each of its combo's, and its charged one.
function attacksOf(weapon: Weapon): AttackBase[] {
  return [...(weapon.combo?.steps ?? [weapon]), ...(weapon.charged ? [weapon.charged] : [])]
}

// The fastest attacking again and again can carry a player forward (units a second): each attack's lunge (and a tick's
// rounding, as a push is a whole number of PUSH_STEPs) over the soonest the next can come. The server lets a player
// push themselves at least this fast (see PUSH_REFILL in server-player.ts), so it never holds back a lunge the page has
// made.
export const FASTEST_LUNGING = Math.max(
  0,
  ...[...WEAPONS.values()].flatMap(attacksOf).map((attack) => {
    const next = 'chain' in attack ? Math.min((attack as Attack).chain, attack.cooldown) : attack.cooldown
    return Math.ceil(((attack.lunge + attack.lungeTicks * PUSH_STEP) * TPS) / Math.max(1, hitOf(attack) + next))
  }),
)

function parseWeapons(data: unknown): Map<string, Weapon> {
  if (typeof data !== 'object' || data === null) throw new Error('data/items/weapons.json must be an object of weapons.')
  const weapons = new Map<string, Weapon>()
  for (const [key, entry] of Object.entries(data)) {
    const fail: Fail = failIn(`data/items/weapons.json, ${key}`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, WEAPON_FIELDS, fail)
    if (key !== 'hand' && !itemByKey(key)) fail('there is no item of that key')
    const ammo = raw.ammo === undefined ? undefined : ammoOf(raw.ammo, fail)
    if (!Array.isArray(raw.combo) || raw.combo.length === 0) fail('"combo" must be a list of attacks, one or more')
    const attack = (value: unknown, what: string): Attack => {
      const within: Fail = (problem) => fail(`${what}: ${problem}`)
      return attackOf(fieldsOf(value, 'it', within), ammo, within)
    }
    const attacks = (raw.combo as unknown[]).map((value, i) => attack(value, `"combo", attack ${i + 1}`))
    if (ammo !== undefined && attacks.some((one) => one.style !== 'shot')) fail('a weapon with "ammo" only has attacks that are a "shot"')
    if (attacks.length === 1 && raw.comboWindow !== undefined) fail('"comboWindow" is for a combo of more than one attack')
    const charged = raw.charged === undefined ? undefined : chargedOf(fieldsOf(raw.charged, '"charged"', fail), attacks[0].style, fail)
    const item = itemByKey(key)
    const self: WeaponSelf = {
      key,
      // Bare hands are no item, so they need a name of their own.
      name: typeof raw.name === 'string' ? raw.name : item ? item.name : fail('"name" must be given: it is no item'),
      harvest: numberField(raw, 'harvest', fail),
      ...(ammo !== undefined ? { ammo } : {}),
      ...(charged ? { charged } : {}),
      ...(flagField(raw, 'catches', fail, false) ? { catches: true } : {}),
    }
    weapons.set(key, {
      ...self,
      ...attacks[0],
      ...(attacks.length > 1 ? { combo: { window: ticksField(raw, 'comboWindow', fail), steps: attacks.map((one) => ({ ...self, ...one })) } } : {}),
    })
  }
  if (!weapons.has('hand')) throw new Error('data/items/weapons.json needs a "hand" weapon: what a player hits with bare-handed.')
  return weapons
}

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

// What every attack has, from its entry (`flies`: what it lets fly does the hitting; `swing`: how long its swing takes
// if it does not say, seconds).
function baseOf(raw: Fields, flies: boolean, swing: number, fail: Fail): AttackBase {
  const lunge = tilesField(raw, 'lunge', fail, 0)
  const lungeTicks = secondsField(raw, 'lungeTime', fail, LUNGE_SECONDS)
  // (Its first tick is its longest: see `lungeSteps`.)
  if (lunge > (PUSH_MAX * (lungeTicks + 1)) / 2) fail(`"lunge" is too far for its "lungeTime" (${lungeTicks / TPS} s): give it longer`)
  const lungeHit = numberField(raw, 'lungeHit', fail, 0, 1)
  if (lungeHit > 1) fail('"lungeHit" must be 0 (as the lunge starts) to 1 (at its end)')
  const gather = numberField(raw, 'gather', fail, 0, 0)
  if (gather > 1) fail('"gather" must be 0 (not at all) to 1 (all the way)')
  return {
    damage: numberField(raw, 'damage', fail),
    range: tilesField(raw, 'range', fail, 0),
    speed: speedField(raw, 'speed', fail, 0),
    windup: ticksField(raw, 'windup', fail, 0),
    swingMs: Math.round(numberField(raw, 'swing', fail, 0, swing) * 1000),
    cooldown: secondsField(raw, 'cooldown', fail),
    endLag: ticksField(raw, 'endLag', fail, 0),
    lunge,
    lungeTicks,
    lungeHit,
    knockback: raw.knockback === undefined ? (flies ? SHOT_KNOCKBACK : HIT_KNOCKBACK) : tilesField(raw, 'knockback', fail),
    gather,
    stun: ticksField(raw, 'stun', fail, STUN_SECONDS),
    ...(raw.projectile !== undefined ? { projectile: itemFromKey(raw.projectile, fail) } : {}),
  }
}

// One of a weapon's plain attacks, from its entry (`ammo` is the weapon's).
function attackOf(raw: Fields, ammo: readonly ItemId[] | undefined, fail: Fail): Attack {
  onlyFields(raw, ATTACK_FIELDS, fail)
  const style = raw.style as AttackStyle
  if (!STYLES.includes(style)) fail(`"style" must be one of ${STYLES.join(', ')}`)
  const side = (raw.side ?? 'right') as Side
  if (!SIDES.includes(side)) fail(`"side" must be ${SIDES.join(' or ')}`)
  if (style === 'shot' && ammo === undefined) fail('a "shot" needs its weapon to have "ammo"')
  const flies = style === 'shot' || style === 'cast'
  const above = (field: string, why: string): void => {
    if (!(typeof raw[field] === 'number' && raw[field] > 0)) fail(`a "${style}" needs a "${field}": ${why}`)
  }
  if (flies) {
    above('range', 'how far it flies at most')
    above('speed', 'how fast it flies')
  }
  if (style === 'strike') above('radius', 'how big a circle it hits')
  if ((style === 'cast') !== (raw.projectile !== undefined)) fail('a "cast" needs a "projectile", and only it has one')
  const base = baseOf(raw, flies, style === 'row' ? ROW_SECONDS : SWING_SECONDS, fail)
  const chain = raw.chain === undefined ? base.cooldown : secondsField(raw, 'chain', fail)
  return {
    ...base,
    style,
    side,
    arc: degreesField(raw, 'arc', fail, 90),
    width: tilesField(raw, 'width', fail, 0),
    radius: tilesField(raw, 'radius', fail, 0),
    chain,
    endLag: raw.endLag === undefined ? (raw.chain === undefined ? 0 : chain) : base.endLag,
  }
}

// A step of a weapon's combo: the weapon as that attack makes it (the weapon itself, with no combo).
export function comboStep(weapon: Weapon, step: number): Weapon {
  const steps = weapon.combo?.steps
  return steps ? steps[((step % steps.length) + steps.length) % steps.length] : weapon
}

// Which step of a weapon's combo its next plain attack, made at `time`, is: the one after the `last` made, if that was
// with this weapon, was not the last step, and `time` is not past its `until`; else the first (starting over, after the
// cooldown: see `chainTicks`).
export function nextComboStep(weapon: Weapon, last: ComboState | undefined, time: number): number {
  const steps = weapon.combo?.steps
  if (!steps || !last || last.key !== weapon.key || time > last.until || last.step + 1 >= steps.length) return 0
  return last.step + 1
}

// A weapon's charged attack, from its "charged" in weapons.json.
function chargedOf(raw: Fields, style: AttackStyle, fail: Fail): ChargedAttack {
  const kind = raw.kind as ChargedKind
  if (!Object.hasOwn(CHARGED_FIELDS, kind)) fail(`"charged.kind" must be one of ${Object.keys(CHARGED_FIELDS).join(', ')}`)
  onlyFields(raw, ['kind', 'charge', ...HIT_FIELDS, ...CHARGED_FIELDS[kind]], fail, '"charged": ')
  if ((kind === 'shot') !== (style === 'shot')) fail('a "shot" weapon charges a "shot", and only it does')
  const { flies, overhead } = CHARGED_TRAITS[kind]
  const tiles = (field: string): number => tilesField(raw, field, fail)
  const base = {
    ...baseOf(raw, flies, overhead ? SLAM_SECONDS : kind === 'dash' ? SWING_SECONDS / 2 : SWING_SECONDS, fail),
    kind,
    range: tiles('range'),
    charge: secondsField(raw, 'charge', fail, CHARGE_TICKS / TPS),
    hits: 1,
  }
  switch (kind) {
    case 'spin':
      return { ...base, area: { kind: 'cone', range: base.range, arc: Math.PI * 2 }, hits: Math.round(numberField(raw, 'spins', fail, 1)) }
    case 'strike':
      return { ...base, area: { kind: 'circle', distance: base.range, radius: tiles('radius') } }
    case 'dash':
    case 'slam':
      return { ...base, area: { kind: 'band', length: base.range, width: tiles('width') } }
    case 'throw':
      return { ...base, speed: speedField(raw, 'speed', fail) }
    case 'shot':
      return { ...base, speed: speedField(raw, 'speed', fail), ...(flagField(raw, 'pierce', fail, false) ? { pierce: true } : {}) }
    case 'rush':
      // All round where the player stops (a circle about them: `distance` 0).
      return { ...base, area: { kind: 'circle', distance: 0, radius: tiles('radius') } }
    case 'leap':
      return { ...base, area: { kind: 'circle', distance: 0, radius: tiles('radius') }, air: secondsField(raw, 'air', fail) }
    case 'blast':
      if (raw.projectile === undefined) fail('"charged": a "blast" needs a "projectile"')
      return { ...base, radius: tiles('radius'), delay: secondsField(raw, 'delay', fail) }
  }
}

// What a weapon's plain attack covers (nothing for a shot or a cast: what it shoots does the hitting).
export function plainArea(weapon: Weapon): AttackArea | undefined {
  if (weapon.style === 'shot' || weapon.style === 'cast') return undefined
  if (weapon.style === 'strike') return { kind: 'circle', distance: weapon.range, radius: weapon.radius }
  if (weapon.width > 0) return { kind: 'band', length: weapon.range, width: weapon.width }
  return { kind: 'cone', range: weapon.range, arc: weapon.arc }
}

// How a hit of an attack covering `area`, made from `origin` along `facing`, moves what it hits at `target`: along the
// way it is aimed, and in towards that line by its `gather`; or, for one that goes all round, straight out from its
// middle.
export function shoveOf(
  area: AttackArea,
  origin: { x: number; y: number },
  facing: number,
  target: { x: number; y: number },
  force: HitForce,
): { x: number; y: number } {
  const dx = target.x - origin.x
  const dy = target.y - origin.y
  const allRound = area.kind === 'circle' ? area.distance === 0 : area.kind === 'cone' && area.arc >= Math.PI * 1.5
  if (allRound) {
    const away = Math.hypot(dx, dy) || 1
    return { x: (dx / away) * force.knockback, y: (dy / away) * force.knockback }
  }
  const ux = Math.cos(facing)
  const uy = Math.sin(facing)
  // How far off the line it is, to the line's right.
  const side = -dx * uy + dy * ux
  const pull = -side * force.gather
  return { x: ux * force.knockback - uy * pull, y: uy * force.knockback + ux * pull }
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

// How a player steps as they attack: its `lunge`, in units, over how many ticks, quick at first and easing to a stop;
// nothing for an attack with none, which they make standing. A dash goes its range, and a rush or a leap to the spot
// aimed at, `aim` units away, but no further than its range (a rush over DASH_TICKS, a leap over its time in the air),
// all at one speed (`even`). `hit`: how many ticks into it the hit comes.
export type Lunge = { distance: number; ticks: number; hit: number; even: boolean }
export function lungeOf(weapon: Weapon, charged: boolean, aim = Number.POSITIVE_INFINITY): Lunge | undefined {
  const attack: AttackBase = (charged ? weapon.charged : undefined) ?? weapon
  const kind = charged ? weapon.charged?.kind : undefined
  if (kind === 'dash') return { distance: attack.range, ticks: DASH_TICKS, hit: 0, even: true }
  if (weapon.charged && chargedIs(kind, 'travels')) {
    const ticks = travelTicks(weapon.charged)
    return { distance: Math.round(Math.max(0, Math.min(attack.range, aim))), ticks, hit: ticks, even: true }
  }
  if (attack.lunge <= 0) return undefined
  return { distance: attack.lunge, ticks: attack.lungeTicks, hit: Math.round(attack.lungeHit * attack.lungeTicks), even: false }
}

// How far each tick of a lunge `distance` long over `ticks` ticks goes (units), adding up to all of it: all the same
// (`even`), or each less than the one before.
export function lungeSteps(distance: number, ticks: number, even: boolean): number[] {
  const whole = (ticks * (ticks + 1)) / 2
  return Array.from({ length: ticks }, (_, i) => (even ? distance / ticks : (distance * (ticks - i)) / whole))
}

// When an attack does what it does, in ticks from the button (basic, or charged): the hit (or the shot flying off) at
// `hit`, and the player's step forward from `start`, so its own hit comes then. An attack hits at the end of its
// windup, or, with a lunge that takes longer to get to its hit, once it has; a rush or a leap once the player is there.
// `drawn`: how long (ticks) the weapon had been drawn back already, the button held down, which is not waited for again
// (but for SWINGS_IN, so it is seen to come round; a lunge not over by then goes on after the hit). The page and the
// server both go by it.
export function attackTiming(weapon: Weapon, charged: boolean, drawn = 0): { start: number; hit: number } {
  const attack: AttackBase = (charged ? weapon.charged : undefined) ?? weapon
  const lunge = lungeOf(weapon, charged)
  const sooner = (hit: number): number => Math.max(Math.min(hit, SWINGS_IN), hit - drawn)
  if (!lunge) return { start: sooner(attack.windup), hit: sooner(attack.windup) }
  if (lunge.even) return { start: attack.windup, hit: attack.windup + lunge.hit }
  const hit = sooner(Math.max(attack.windup, lunge.hit))
  return { start: Math.max(0, hit - lunge.hit), hit }
}
const SWINGS_IN = 2
// (The hit of an attack by itself, for a lunge of its own: see FASTEST_LUNGING.)
function hitOf(attack: AttackBase): number {
  return Math.max(attack.windup, attack.lunge > 0 ? Math.round(attack.lungeHit * attack.lungeTicks) : 0)
}

// How long a rush or a leap takes the player to get where it goes, in ticks (0 for any other attack): the hit all round
// comes once they are there. However near the spot aimed at, it takes as long (a rush DASH_TICKS, a leap its time in the
// air), and never so little that its whole range would be a step longer than a tick's push can be (PUSH_MAX): so the
// pages that see someone else's (who know only which way it went) know when it lands.
export function travelTicks(attack: ChargedAttack): number {
  if (attack.kind !== 'rush' && attack.kind !== 'leap') return 0
  return Math.max(attack.kind === 'rush' ? DASH_TICKS : (attack.air ?? DASH_TICKS), Math.ceil(attack.range / PUSH_MAX))
}

// How many ticks an attack keeps its player from the next (plain, or charged): until its hit, and its cooldown after.
// The next step of a combo can come sooner (see `chainTicks`). The server holds the player to it, and the page waits as
// long, so it never shows an attack the server would refuse as too soon.
export function attackTicks(weapon: Weapon, charged: boolean): number {
  return attackTiming(weapon, charged).hit + ((charged ? weapon.charged : undefined) ?? weapon).cooldown
}

// How many ticks after a step of a combo is made the next can be: its `chain` after its hit.
export function chainTicks(step: Weapon): number {
  return attackTiming(step, false).hit + step.chain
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
