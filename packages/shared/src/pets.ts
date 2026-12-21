import petsData from '../../../data/pets.json' with { type: 'json' }
import { SUB } from './constants.ts'
import { failIn, fieldsOf, numberField, onlyFields, secondsField, speedField, ticksField, tilesField, type Fail } from './data-check.ts'
import { getItem, itemByKey, NO_ITEM, type ItemId } from './items.ts'

// Pets, from data/pets.json (where to tweak them), each by the key of the item that is the pet: put in the player's pet
// slot (see PET_SLOT), the pet is out, at their side; taken out, it is gone. A pet follows its owner about, and fights
// for them (see the server's pets.ts): it never takes any harm.
//
// - `flies`: whether it flies (over and through everything) or walks (round what is in its way, like a monster);
// - `speed`: how fast it goes (tiles a second), and `size` how big it is drawn (tiles, its height about);
// - `style`: how it fights: "rush", straight at what it is after, hitting it whenever it is near enough; or "stalk",
//   keeping `stalk.distance` tiles off (out of its reach), waiting there `stalk.wait` seconds, then darting in (at
//   `stalk.dash` times its speed) to bite once, and backing off again;
// - `damage`: what each hit does (before the armour of what it hits), every `cooldown` seconds at most, from `reach`
//   tiles away (past the two bodies' edges), knocking what it hits `knockback` tiles back;
// - `poison` (none has it now): every hit also poisons what it hits, `perSecond` health a second (through any armour)
//   for `seconds` (a new hit starts it over);
// - `wander`: how far from its owner it may go (tiles) when it is after nothing: within it, it is left be; further off,
//   it comes back towards them until it is within its `settle` of them (tiles), and stops there; `catchUp`: how far
//   past its `settle` (tiles) it goes as fast as a player walks: nearer it goes slower, further faster (as much faster
//   as it is further), up to `fastest` times as fast (and never slower than a quarter as fast), so it keeps pace behind
//   an owner who walks on; `range`: how far round its owner it
//   looks for something to fight (as its mode has it, see PET_MODES); `leash`: how far from its owner it chases
//   something before it gives it up; `teleport`: how far it can fall behind its owner before it jumps to them; `stuck`:
//   how long (seconds) it can go without getting any nearer to its owner, while it is behind, before it jumps to them.
export type PetStyle = 'rush' | 'stalk'
export type PetDef = {
  kind: string
  item: ItemId
  flies: boolean
  // Units a tick.
  speed: number
  // Tiles (drawn), and how far its body reaches from its middle (units).
  size: number
  halfSize: number
  style: PetStyle
  damage: number
  // Ticks.
  cooldown: number
  // Units.
  reach: number
  knockback: number
  poison?: { perSecond: number; ticks: number }
  // A stalker's: how far off it waits (units), how long (ticks), and how many times its speed it darts in at.
  stalk?: { distance: number; wait: number; dash: number }
  // Units.
  wander: number
  settle: number
  // Units, and times a player's speed.
  catchUp: number
  fastest: number
  range: number
  leash: number
  teleport: number
  // Ticks.
  stuck: number
}

// What a pet does, set by its owner from the menu over it (held right click): `aggressive`, it goes for any monster or
// hunting animal near its owner (within its `range`); `defensive`, for anything after its owner; `neutral`, for
// anything its owner has hurt, or that has gone for its owner, lately. And "pet" (not a mode): its owner pets it.
export const PET_MODES = ['aggressive', 'defensive', 'neutral'] as const
export type PetMode = (typeof PET_MODES)[number]
// A pet's mode when it first comes out.
export const PET_FIRST_MODE: PetMode = 'defensive'

// What a pet is doing, for the pages to draw: hitting (biting) what it is after, being petted, jumping to its owner,
// crouched waiting to dart in (a stalker), each from tick `at` for `ticks` ticks, facing `angle`.
export type PetActKind = 'attack' | 'petted' | 'jump' | 'crouch'
export type PetInfo = {
  id: number
  kind: string
  owner: number
  mode: PetMode
  act?: { k: PetActKind; at: number; ticks: number; angle: number }
}
// Where a pet is: [ID, x, y] in units.
export type PetPosition = [number, number, number]

const PET_FIELDS = ['flies', 'speed', 'size', 'style', 'damage', 'cooldown', 'reach', 'knockback', 'poison', 'stalk', 'wander', 'settle', 'catchUp', 'fastest', 'range', 'leash', 'teleport', 'stuck']

export const PETS: ReadonlyMap<string, PetDef> = parsePets(petsData)

function parsePets(data: unknown): Map<string, PetDef> {
  const all = fieldsOf(data, 'data/pets.json', failIn('data/pets.json'))
  const pets = new Map<string, PetDef>()
  for (const [kind, entry] of Object.entries(all)) {
    const fail: Fail = failIn(`data/pets.json, ${kind}`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, PET_FIELDS, fail)
    const item = itemByKey(kind)
    if (!item) fail('there is no item of that key (the pet is that item)')
    if (typeof raw.flies !== 'boolean') fail('"flies" must be true or false')
    const style = raw.style as PetStyle
    if (style !== 'rush' && style !== 'stalk') fail('"style" must be "rush" or "stalk"')
    if ((style === 'stalk') !== (raw.stalk !== undefined)) fail('a "stalk" pet needs a "stalk", and only it has one')
    let poison: PetDef['poison']
    if (raw.poison !== undefined) {
      const p = fieldsOf(raw.poison, '"poison"', fail)
      onlyFields(p, ['perSecond', 'seconds'], fail, '"poison": ')
      poison = { perSecond: numberField(p, 'perSecond', fail), ticks: secondsField(p, 'seconds', fail) }
    }
    let stalk: PetDef['stalk']
    if (raw.stalk !== undefined) {
      const s = fieldsOf(raw.stalk, '"stalk"', fail)
      onlyFields(s, ['distance', 'wait', 'dash'], fail, '"stalk": ')
      stalk = { distance: tilesField(s, 'distance', fail), wait: ticksField(s, 'wait', fail), dash: numberField(s, 'dash', fail, 1) }
    }
    const size = numberField(raw, 'size', fail, 0.1)
    pets.set(kind, {
      kind,
      item: item!.id,
      flies: raw.flies as boolean,
      speed: speedField(raw, 'speed', fail),
      size,
      halfSize: Math.round(size * 0.3 * SUB),
      style,
      damage: numberField(raw, 'damage', fail),
      cooldown: secondsField(raw, 'cooldown', fail),
      reach: tilesField(raw, 'reach', fail, 0),
      knockback: tilesField(raw, 'knockback', fail, 0),
      ...(poison ? { poison } : {}),
      ...(stalk ? { stalk } : {}),
      wander: tilesField(raw, 'wander', fail),
      settle: tilesField(raw, 'settle', fail),
      catchUp: tilesField(raw, 'catchUp', fail),
      fastest: numberField(raw, 'fastest', fail, 1),
      range: tilesField(raw, 'range', fail),
      leash: tilesField(raw, 'leash', fail),
      teleport: tilesField(raw, 'teleport', fail),
      stuck: secondsField(raw, 'stuck', fail),
    })
  }
  return pets
}

// The pet an item is, if it is one.
export function petOf(item: ItemId): PetDef | undefined {
  return item === NO_ITEM ? undefined : PETS.get(getItem(item).key)
}

// Whether an item is a pet (it goes in the pet slot).
export function isPet(item: ItemId): boolean {
  return petOf(item) !== undefined
}

// A pet by its kind (its item's key).
export function petDef(kind: string): PetDef {
  const def = PETS.get(kind)
  if (!def) throw new Error(`no pet ${kind}`)
  return def
}
