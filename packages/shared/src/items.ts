import armorData from '../../../data/armor.json' with { type: 'json' }
import foodData from '../../../data/food.json' with { type: 'json' }
import itemsData from '../../../data/items.json' with { type: 'json' }
import stationsData from '../../../data/stations.json' with { type: 'json' }
import { isBuildingKind, type BuildingKind } from './buildings.ts'
import { crucibleItems, FIRST_VARIANT_ID, type CrucibleHolds, type CrucibleSetup } from './crucible-items.ts'
import { METAL_PALETTES } from './metals.ts'
import { failIn, fieldsOf, numberField, onlyFields, secondsField, textField, wholeField, type Fail, type Fields } from './data-check.ts'

// The items in the game. In the simulation an item is its number (`ItemId`); 0 is no item.
export type ItemId = number
export const NO_ITEM: ItemId = 0

export type ItemDef = {
  id: ItemId
  // How data files and the code name it (lower-case letters, digits and dashes).
  key: string
  name: string
  // The colour of its stand-in picture, until it has one (see the client's ui/icons.ts).
  color: number
  // Ores are found in deposits and dug by miners; plants' items come from punching plants; minerals from rocks and
  // the ground; tools are crafted.
  category: ItemCategory
  // How many ticks a miner takes to dig one out of a deposit of it (ores only; 0 for anything else).
  mineTicks: number
  // How common its deposits are, relative to the other ores (0 for anything that is not an ore).
  weight: number
  // What it becomes when placed on the ground with a right click, if anything: an acorn is planted as a sapling.
  places?: BuildingKind
  // The kind of tool it is, if it is one: what it can chop, break or cut (see `resourceDamage` in weapons.ts), and the
  // tool a station recipe can ask for (see stations.ts); and, a tool, how good a one of its kind it is (`tier`: 1, the
  // makeshift ones, if not given; a bronze one 2), a recipe asking for one at least so good.
  tool?: ToolKind
  tier?: number
  // The most that fit in one slot, in place of an inventory's usual stack (STACK_SIZE): fewer (a tool does not stack)
  // or more (arrows).
  stack?: number
  // Words that group items, such as "seed" or "meat": what an animal eats can be named by one (see animals.ts).
  tags: readonly string[]
  // The crop it grows into when planted in farmland, by the crop's key (see crops.ts), if it is a seed.
  crop?: string
  // Its picture, as a path under res/ (the client draws a stand-in in its colour where there is none).
  icon?: string
  // A metal's: its `icon` is a base picture, drawn in the base palette, which the client paints in this metal's colours
  // (a metal's name in res/icons/materials/metals/metals.json: see metals.ts).
  metal?: string
  // Burnt in a campfire: how hot it can get the fire (see machines.ts), and how long one lasts, in ticks. (What a fire
  // cooks is in data/stations.json, "fire".)
  fuel?: { heat: number; ticks: number }
  // A bucket: "empty", or the liquid in it (see LIQUIDS in machines.ts).
  bucket?: string
  // Armour: the slot it is worn in, how many degrees warmer it keeps its wearer (see cold.ts), and how much less damage
  // each hit does to them (see `damageAfterArmor`).
  armor?: { slot: ArmorSlot; warmth: number; defense: number }
  // Food (see data/food.json): how much health eating one gives back at once (`heals`: a potion, which goes in the
  // potion slot); or what it does for a while (`effect`: see FoodEffect); or how much it hurts (`hurts`: it is not
  // eaten if that would kill), and whether it gives truesight (the far islands' fog lifts for whoever eats it: see
  // `isFoggedAt`), and with it how much more health its eater has at most, for good (`maxHealth`: see
  // `playerMaxHealth` in armor-sets.ts).
  heals?: number
  effect?: FoodEffect
  hurts?: number
  truesight?: boolean
  maxHealth?: number
  // A crucible: what it holds (see crucible-items.ts). One that holds something is an item of its own, worked out from
  // data/stations.json (not in items.json), and `variantOf` is the empty crucible it is. So is a lunchbox that holds
  // something (see LUNCHBOX_SETUP), `variantOf` the empty lunchbox.
  crucible?: CrucibleHolds
  variantOf?: ItemId
}

// What eating a food does for a while: health back (`regen`), more armour (`armor`: its `amount` off every hit, as
// armour's `defense`), or health lost (`poison`, through any armour), `amount` a second (armour: all along) for `ticks`.
// A player has at most one of each kind on them at once.
export const EFFECT_KINDS = ['regen', 'armor', 'poison'] as const
export type EffectKind = (typeof EFFECT_KINDS)[number]
export type FoodEffect = { kind: EffectKind; amount: number; ticks: number }

export const ARMOR_SLOTS = ['head', 'body', 'feet'] as const
export type ArmorSlot = (typeof ARMOR_SLOTS)[number]

// A "projectile" is only drawn flying (a staff's icicle, the frost lich's ice, a goblin shaman's hex): never had.
const CATEGORIES = ['plant', 'mineral', 'tool', 'weapon', 'food', 'material', 'animal', 'structure', 'armor', 'projectile', 'pet'] as const
export type ItemCategory = (typeof CATEGORIES)[number]
// (A hammer is what an anvil works with, in its tool slot; a wrench sets a pipe's ends: see pipes.ts; a spade digs up
// the top of the ground: see bugs.ts; the building hammer is all that takes down what was built, and the camps: see
// `resourceDamage` in weapons.ts.)
export const TOOL_KINDS = ['axe', 'pickaxe', 'knife', 'mortar', 'hammer', 'wrench', 'blowpipe', 'spade', 'building-hammer'] as const
export type ToolKind = (typeof TOOL_KINDS)[number]

// Every item, from data/items.json. Their numbers are part of the save format and the protocol, so a new item takes
// the next number. In the file a colour is written "#rrggbb", and `mineTicks` and `weight` can be left out (0).
//
// What each item is lives in data/items.json; the numbers to tune live beside others of their kind, by item key:
// data/food.json (how much a food heals; what a fire cooks is in data/stations.json, "fire") and data/armor.json (its
// slot, warmth and defense). (Weapons are data/weapons.json, read in weapons.ts.) They are put onto their items before
// the items are read, so each is checked as part of its item.
const ITEM_FIELDS = ['id', 'key', 'name', 'category', 'color', 'mineTicks', 'weight', 'places', 'tool', 'tier', 'stack', 'tags', 'crop', 'icon', 'metal', 'fuel', 'bucket']
const STAT_FILES = [
  { file: 'food.json', data: foodData as Record<string, unknown>, fields: ['heals', 'regen', 'armor', 'poison', 'seconds', 'hurts', 'truesight', 'maxHealth'] },
  { file: 'armor.json', data: armorData as Record<string, unknown>, fields: ['slot', 'warmth', 'defense'] },
] as const

const LISTED: readonly ItemDef[] = parseItems(itemsData)
const CRUCIBLES = crucibleItems(LISTED, (stationsData as Record<string, unknown>).crucible)
// Every item: those in items.json, then the crucibles that hold something (see crucible-items.ts).
export const ITEMS: readonly ItemDef[] = [...LISTED.map((item) => (item.id === CRUCIBLES.setup.item ? CRUCIBLES.empty : item)), ...CRUCIBLES.variants]
// The crucible, from data/stations.json (see crucible-items.ts; its rules are in crucible.ts).
export const CRUCIBLE_SETUP: CrucibleSetup = CRUCIBLES.setup

const byId = new Map(ITEMS.map((item) => [item.id, item]))
const byKey = new Map(ITEMS.map((item) => [item.key, item]))

// The lunchbox, from data/stations.json ("lunchbox"): its item (the empty lunchbox, which must not stack) and how many
// slots it has (each a stack of food). A lunchbox with something in it is an item of its own, each one numbered from
// FIRST_LUNCHBOX_ID on (no two the same), so that it is that one lunchbox wherever it goes (in a chest, on the ground,
// in a save): what is in each is kept by the game's room (see lunchbox.ts). Its item is made the first time it is asked
// for, the empty lunchbox's but for its number and its key (the empty one's key and its number: "lunchbox-3").
export const FIRST_LUNCHBOX_ID = 1_000_000
export const LUNCHBOX_SETUP: { item: ItemId; slots: number } = lunchboxSetup((stationsData as Record<string, unknown>).lunchbox)

function lunchboxSetup(data: unknown): { item: ItemId; slots: number } {
  const fail = failIn('data/stations.json, lunchbox')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['item', 'slots'], fail)
  const base = (typeof raw.item === 'string' ? byKey.get(raw.item) : undefined) ?? fail(`"item": there is no item "${String(raw.item)}"`)
  if (base.stack !== 1) fail(`"item": ${base.key} must not stack ("stack": 1 in items.json), as each lunchbox holds its own`)
  return { item: base.id, slots: wholeField(raw, 'slots', fail, 1) }
}

// Whether a number is one of a lunchbox that holds something (see LUNCHBOX_SETUP).
export function isLunchboxNumber(id: number): boolean {
  return Number.isSafeInteger(id) && id >= FIRST_LUNCHBOX_ID
}

// An item by its number: one listed, or a lunchbox that holds something (made now, the first time).
function lookup(id: ItemId): ItemDef | undefined {
  const item = byId.get(id)
  if (item || !isLunchboxNumber(id)) return item
  const base = byId.get(LUNCHBOX_SETUP.item)!
  const made: ItemDef = { ...base, id, key: `${base.key}-${id - FIRST_LUNCHBOX_ID}`, variantOf: base.id }
  byId.set(id, made)
  byKey.set(made.key, made)
  return made
}

function parseItems(data: unknown): ItemDef[] {
  if (!Array.isArray(data)) throw new Error('data/items.json must be a list of items.')
  const keys = new Set(data.map((raw: Record<string, unknown>) => raw?.key))
  for (const { file, data: stats, fields } of STAT_FILES) {
    for (const [key, entry] of Object.entries(stats)) {
      const fail = failIn(`data/${file}, ${key}`)
      if (!keys.has(key)) fail('there is no item of that key in data/items.json')
      onlyFields(fieldsOf(entry, 'it', fail), fields, fail)
    }
  }
  const seenIds = new Set<number>()
  const seenKeys = new Set<string>()
  const items = data.map((entry: unknown, index): ItemDef => {
    const label = typeof (entry as Fields)?.key === 'string' ? ` (${(entry as Fields).key})` : ''
    const fail = failIn(`data/items.json, item ${index + 1}${label}`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, ITEM_FIELDS, fail)
    const key = textField(raw, 'key', fail)
    if (!/^[a-z0-9-]+$/.test(key)) fail('"key" must be lower-case letters, digits and dashes')
    if (seenKeys.has(key)) fail(`"key" ${key} is used twice`)
    const id = wholeField(raw, 'id', fail, 1)
    if (id >= FIRST_VARIANT_ID) fail(`"id" must be below ${FIRST_VARIANT_ID} (the numbers from there on are the crucibles that hold something)`)
    if (seenIds.has(id)) fail(`"id" ${id} is used twice`)
    seenIds.add(id)
    seenKeys.add(key)
    // Its food and armour, from their own files.
    const food = foodData[key as keyof typeof foodData] as Fields | undefined
    const armor = armorData[key as keyof typeof armorData] as Fields | undefined
    const color = textField(raw, 'color', fail)
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) fail('"color" must look like "#a1b2c3"')
    const category = raw.category as ItemCategory
    if (!CATEGORIES.includes(category)) fail(`"category" must be one of ${CATEGORIES.join(', ')}`)
    const { places, tool, crop, icon, metal, bucket, tags = [] } = raw
    if (metal !== undefined && (typeof metal !== 'string' || !METAL_PALETTES.has(metal))) fail(`"metal" must be one of the metals in res/icons/materials/metals/metals.json (${[...METAL_PALETTES.keys()].join(', ')})`)
    if (metal !== undefined && icon === undefined) fail('"metal" paints its "icon" (a base picture): it needs one')
    if (places !== undefined && !isBuildingKind(places)) fail(`"places" ${String(places)} is not a building`)
    if (tool !== undefined && !TOOL_KINDS.includes(tool as ToolKind)) fail(`"tool" must be one of ${TOOL_KINDS.join(', ')}`)
    if (raw.tier !== undefined && tool === undefined) fail('only a tool has a "tier"')
    if (raw.tier !== undefined && !(Number.isInteger(raw.tier) && (raw.tier as number) >= 1)) fail('"tier" must be a whole number, 1 or more')
    if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) fail('"tags" must be a list of words')
    if (crop !== undefined && typeof crop !== 'string') fail('"crop" must be the key of a crop')
    if (icon !== undefined && (typeof icon !== 'string' || !icon.endsWith('.png'))) fail('"icon" must be a .png path under res/')
    if (bucket !== undefined && typeof bucket !== 'string') fail('"bucket" must be "empty" or the name of the liquid it holds')
    const fuel = raw.fuel === undefined ? undefined : fieldsOf(raw.fuel, '"fuel"', fail)
    if (fuel) onlyFields(fuel, ['heat', 'seconds'], fail, '"fuel": ')
    if (armor && !ARMOR_SLOTS.includes(armor.slot as ArmorSlot)) fail(`"slot" (armor.json) must be one of ${ARMOR_SLOTS.join(', ')}`)
    return {
      id,
      key,
      name: textField(raw, 'name', fail),
      color: Number.parseInt(color.slice(1), 16),
      category,
      mineTicks: wholeField(raw, 'mineTicks', fail, 0, 0),
      weight: wholeField(raw, 'weight', fail, 0, 0),
      ...(places !== undefined ? { places: places as BuildingKind } : {}),
      ...(tool !== undefined ? { tool: tool as ToolKind, tier: (raw.tier as number | undefined) ?? 1 } : {}),
      ...(raw.stack !== undefined ? { stack: wholeField(raw, 'stack', fail, 1) } : {}),
      tags: tags as string[],
      ...(crop !== undefined ? { crop: crop as string } : {}),
      ...(icon !== undefined ? { icon: icon as string } : {}),
      ...(metal !== undefined ? { metal: metal as string } : {}),
      ...(fuel ? { fuel: { heat: wholeField(fuel, 'heat', fail), ticks: secondsField(fuel, 'seconds', fail) } } : {}),
      ...(bucket !== undefined ? { bucket: bucket as string } : {}),
      ...(armor ? { armor: { slot: armor.slot as ArmorSlot, warmth: wholeField(armor, 'warmth', fail), defense: wholeField(armor, 'defense', fail, 0, 0) } } : {}),
      ...(food?.heals !== undefined ? { heals: wholeField(food, 'heals', fail, 1) } : {}),
      ...(food ? effectOf(food, fail) : {}),
      ...(food?.hurts !== undefined ? { hurts: wholeField(food, 'hurts', fail, 1) } : {}),
      ...(food?.truesight === true ? { truesight: true } : {}),
      ...(food?.maxHealth !== undefined ? { maxHealth: food.truesight === true ? wholeField(food, 'maxHealth', fail, 1) : fail('"maxHealth" (food.json) is only for a food that gives truesight') } : {}),
    }
  })
  return items
}

// What a food does for a while (data/food.json): one of `regen`, `armor` or `poison` (how much a second, or of armour),
// for `seconds`; nothing if it has none of them.
function effectOf(food: Fields, fail: Fail): { effect?: FoodEffect } {
  const kinds = EFFECT_KINDS.filter((kind) => food[kind] !== undefined)
  if (kinds.length > 1) fail(`(food.json) one of ${EFFECT_KINDS.join(', ')} at most`)
  if (kinds.length === 0) return food.seconds !== undefined ? fail('"seconds" (food.json) is how long its regen, armor or poison lasts: it has none') : {}
  if (food.heals !== undefined || food.hurts !== undefined) fail(`(food.json) "${kinds[0]}" and "heals" or "hurts" do not go together`)
  const amount = numberField(food, kinds[0], fail)
  if (amount <= 0) fail(`"${kinds[0]}" (food.json) must be above 0`)
  return { effect: { kind: kinds[0], amount, ticks: secondsField(food, 'seconds', fail) } }
}

// An item's number from its key in a data file, failing with a clear message if there is no such item.
export function itemFromKey(key: unknown, fail: Fail): ItemId {
  const found = typeof key === 'string' ? byKey.get(key) : undefined
  return found ? found.id : fail(`there is no item "${String(key)}"`)
}

export function getItem(id: ItemId): ItemDef {
  const item = lookup(id)
  if (!item) throw new Error(`There is no item ${id}.`)
  return item
}

// Whether a number is an item (NO_ITEM is not): what a page sends is checked with it, since `getItem` throws.
export function isItemId(id: number): boolean {
  return byId.has(id) || isLunchboxNumber(id)
}

// How many of an item fit in one slot of an inventory whose stacks are `stack`: its own `stack`, if it has one.
export function stackLimit(id: ItemId, stack: number): number {
  return lookup(id)?.stack ?? stack
}

// Items that have been renamed: the key a save made before may still have, and the key it is now (so the save keeps
// them).
const RENAMED: Readonly<Record<string, string>> = { twine: 'fiber', 'garden-plot': 'farmland', 'feed-box': 'feed-trough', steak: 'meat', 'cooked-steak': 'cooked-meat', 'copper-nugget': 'copper-chunk', 'tin-nugget': 'tin-chunk', log: 'oak-log', plank: 'oak-plank' }

export function itemByKey(key: string): ItemDef | undefined {
  const found = byKey.get(key) ?? (Object.hasOwn(RENAMED, key) ? byKey.get(RENAMED[key]) : undefined)
  if (found) return found
  // A lunchbox that holds something (see LUNCHBOX_SETUP).
  const lunchbox = new RegExp(`^${byId.get(LUNCHBOX_SETUP.item)!.key}-(\\d+)$`).exec(key)
  return lunchbox ? lookup(FIRST_LUNCHBOX_ID + Number(lunchbox[1])) : undefined
}

// An ingredient in a recipe: an item, or "#tag" for any item with that tag (a station's "#cooked meat", a barrel's
// "#organic").
export type Match = ItemId | `#${string}`

// Ingredients by item key or "#tag", and how many of each, from a data file.
export function matchesOf(value: unknown, fail: Fail): Array<readonly [Match, number]> {
  const list: Fields = fieldsOf(value ?? {}, 'ingredients', fail)
  return Object.keys(list).map((key) => {
    const match = key.startsWith('#') ? (key as Match) : itemFromKey(key, fail)
    if (typeof match === 'string' && !ITEMS.some((item) => item.tags.includes(match.slice(1)))) fail(`no item has the tag "${match.slice(1)}"`)
    return [match, wholeField(list, key, fail, 1)] as const
  })
}

// Whether an item is what an ingredient names.
export function matches(match: Match, item: ItemId): boolean {
  return typeof match === 'string' ? getItem(item).tags.includes(match.slice(1)) : match === item
}

// Words for an ingredient ("dried hide", "cooked meat things").
export function matchName(match: Match, plural = false): string {
  if (typeof match === 'string') return `${match.slice(1)} thing${plural ? 's' : ''}`
  const name = getItem(match).name.toLowerCase()
  return plural && !name.endsWith('s') ? `${name}s` : name
}

// An item's number by its key, for code that names a particular item. Throws for a key that is not an item.
export function itemId(key: string): ItemId {
  const item = byKey.get(key)
  if (!item) throw new Error(`There is no item called ${key}.`)
  return item.id
}
