import accessoriesData from '../../../../data/items/accessories.json' with { type: 'json' }
import ammoData from '../../../../data/items/ammo.json' with { type: 'json' }
import armorData from '../../../../data/items/armor.json' with { type: 'json' }
import foodData from '../../../../data/items/food.json' with { type: 'json' }
import fuelData from '../../../../data/items/fuel.json' with { type: 'json' }
import itemsData from '../../../../data/items/items.json' with { type: 'json' }
import lunchboxData from '../../../../data/items/lunchbox.json' with { type: 'json' }
import { crucibleSetup, type CrucibleSetup } from '../crafting/crucible-setup.ts'
import { machineEntry } from '../crafting/machine-data.ts'
import { METAL_PALETTES } from './metals.ts'
import { failIn, fieldsOf, flagField, numberField, onlyFields, secondsField, textField, wholeField, type Fail, type Fields } from '../core/data-check.ts'
import { isBuildingKind, type BuildingKind } from '../buildings/kinds.ts'
import type { ItemId } from '../core/item-id.ts'

// The items in the game, each known by its number (see item-id.ts).

export type ItemDef = {
  id: ItemId
  // How data files and the code name it (lower-case letters, digits and dashes).
  key: string
  name: string
  // The colour of its stand-in picture, until it has one (see the client's ui/icons.ts).
  color: number
  // What sort of thing it is (plants' items come from punching plants; minerals from rocks and the ground; tools are
  // crafted), which the cheat panel groups them by.
  category: ItemCategory
  // What it becomes when placed on the ground with a left click, if anything: an acorn is planted as a sapling.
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
  // Burnt in a fire (data/items/fuel.json): how hot it can get the fire (see machines.ts), and how long one lasts, in
  // ticks. (What a fire cooks is in data/recipes/fire.json.)
  fuel?: { heat: number; ticks: number }
  // A bucket: "empty", or the liquid in it (see LIQUIDS in machines.ts).
  bucket?: string
  // Armour: the slot it is worn in, its insulation (each piece worn adds its own: see INSULATION_WARMTH in cold.ts), and
  // how much less damage each hit does to them (see `damageAfterArmor`).
  armor?: { slot: ArmorSlot; insulation: number; defense: number }
  // An accessory (data/items/accessories.json), while it is worn in an accessory slot: how much less damage each hit
  // does to its wearer, on top of their armour, and how much health it gives them back a second (see
  // `wornAccessories`).
  accessory?: { armor: number; regen: number }
  // Ammunition (data/items/ammo.json): what it does to what it hits, besides hurting it: poisons it, `perSecond` health
  // a second (through any armour) for `ticks`.
  ammo?: { poison?: { perSecond: number; ticks: number } }
  // Food (see data/items/food.json): how much health eating one gives back at once (`heals`); or what it does for a
  // while (`effect`: see FoodEffect, as a potion, tagged "potion", does); or how much it hurts (`hurts`: it is not
  // eaten if that would kill), and whether it gives truesight (the far islands' fog lifts for whoever eats it: see
  // `isFoggedAt`), and with it how much more health its eater has at most, for good (`maxHealth`: see
  // `playerMaxHealth` in armor-sets.ts).
  heals?: number
  effect?: FoodEffect
  hurts?: number
  truesight?: boolean
  maxHealth?: number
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
const CATEGORIES = ['plant', 'mineral', 'tool', 'weapon', 'food', 'material', 'animal', 'structure', 'armor', 'projectile', 'pet', 'accessory'] as const
export type ItemCategory = (typeof CATEGORIES)[number]
// (A hammer is what an anvil works with, in its tool slot; a wrench sets a pipe's ends: see pipes.ts; a spade digs up
// the top of the ground: see bugs.ts; the building hammer is all that takes down what was built, and the camps: see
// `resourceDamage` in weapons.ts.)
export const TOOL_KINDS = ['axe', 'pickaxe', 'knife', 'mortar', 'hammer', 'wrench', 'spade', 'building-hammer'] as const
export type ToolKind = (typeof TOOL_KINDS)[number]

// Every item, from data/items/items.json. An item's number is its place in the file (the first is 1), worked out alike
// by the server and every page; a save keeps what items it holds by key (see the room's save.ts), so items can be
// added, moved or taken out between saving and loading. In the file a colour is written "#rrggbb".
//
// What each item is lives in data/items/items.json; the numbers to tune live beside others of their kind, by item key:
// data/items/food.json (how much a food heals; what a fire cooks is in data/recipes/fire.json), data/items/armor.json
// (its slot, insulation and defense), data/items/accessories.json (what an accessory does while worn),
// data/items/ammo.json (what ammunition does to what it hits) and data/items/fuel.json (what burns in a fire: how hot,
// and for how long). (Weapons are data/items/weapons.json, read in weapons.ts.) They are put onto their items before
// the items are read, so each is checked as part of its item.
const ITEM_FIELDS = ['key', 'name', 'category', 'color', 'places', 'tool', 'tier', 'stack', 'tags', 'crop', 'icon', 'metal', 'bucket']
const STAT_FILES = [
  { file: 'food.json', data: foodData as Record<string, unknown>, fields: ['heals', 'regen', 'armor', 'poison', 'seconds', 'hurts', 'truesight', 'maxHealth'] },
  { file: 'armor.json', data: armorData as Record<string, unknown>, fields: ['slot', 'insulation', 'defense'] },
  { file: 'accessories.json', data: accessoriesData as Record<string, unknown>, fields: ['armor', 'regen'] },
  { file: 'ammo.json', data: ammoData as Record<string, unknown>, fields: ['poison', 'seconds'] },
  { file: 'fuel.json', data: fuelData as Record<string, unknown>, fields: ['heat', 'seconds'] },
] as const

// Every item, from data/items/items.json.
export const ITEMS: readonly ItemDef[] = parseItems(itemsData)
// The crucible, from data/recipes/crucible.json (see crucible-setup.ts; its rules are in crucible.ts).
export const CRUCIBLE_SETUP: CrucibleSetup = crucibleSetup(ITEMS, machineEntry('crucible'))

const byId = new Map(ITEMS.map((item) => [item.id, item]))
const byKey = new Map(ITEMS.map((item) => [item.key, item]))

// The lunchbox, from data/items/lunchbox.json: its item (the empty lunchbox, which must not stack: each holds
// its own) and how many slots it has (each a stack of food). What is in one is what its item carries (see lunchbox.ts).
export const LUNCHBOX_SETUP: { item: ItemId; slots: number } = lunchboxSetup(lunchboxData)

function lunchboxSetup(data: unknown): { item: ItemId; slots: number } {
  const fail = failIn('data/items/lunchbox.json')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['item', 'slots'], fail)
  const base = (typeof raw.item === 'string' ? byKey.get(raw.item) : undefined) ?? fail(`"item": there is no item "${String(raw.item)}"`)
  if (base.stack !== 1) fail(`"item": ${base.key} must not stack ("stack": 1 in items.json), as each lunchbox holds its own`)
  return { item: base.id, slots: wholeField(raw, 'slots', fail, 1) }
}

function parseItems(data: unknown): ItemDef[] {
  if (!Array.isArray(data)) throw new Error('data/items/items.json must be a list of items.')
  const keys = new Set(data.map((raw: Record<string, unknown>) => raw?.key))
  for (const { file, data: stats, fields } of STAT_FILES) {
    for (const [key, entry] of Object.entries(stats)) {
      const fail = failIn(`data/items/${file}, ${key}`)
      if (!keys.has(key)) fail('there is no item of that key in data/items/items.json')
      onlyFields(fieldsOf(entry, 'it', fail), fields, fail)
    }
  }
  const seenKeys = new Set<string>()
  const items = data.map((entry: unknown, index): ItemDef => {
    const label = typeof (entry as Fields)?.key === 'string' ? ` (${(entry as Fields).key})` : ''
    const fail = failIn(`data/items/items.json, item ${index + 1}${label}`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, ITEM_FIELDS, fail)
    const key = textField(raw, 'key', fail)
    if (!/^[a-z0-9-]+$/.test(key)) fail('"key" must be lower-case letters, digits and dashes')
    if (seenKeys.has(key)) fail(`"key" ${key} is used twice`)
    const id = index + 1
    seenKeys.add(key)
    // Its food, armour, what it does as an accessory or ammunition, and how it burns, from their own files.
    const food = foodData[key as keyof typeof foodData] as Fields | undefined
    const armor = armorData[key as keyof typeof armorData] as Fields | undefined
    const accessory = accessoriesData[key as keyof typeof accessoriesData] as Fields | undefined
    const ammo = ammoData[key as keyof typeof ammoData] as Fields | undefined
    const fuel = fuelData[key as keyof typeof fuelData] as Fields | undefined
    const color = textField(raw, 'color', fail)
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) fail('"color" must look like "#a1b2c3"')
    const category = raw.category as ItemCategory
    if (!CATEGORIES.includes(category)) fail(`"category" must be one of ${CATEGORIES.join(', ')}`)
    const { places, tool, crop, icon, metal, bucket, tags = [] } = raw
    if (metal !== undefined && (typeof metal !== 'string' || !METAL_PALETTES.has(metal)))
      fail(`"metal" must be one of the metals in res/icons/materials/metals/metals.json (${[...METAL_PALETTES.keys()].join(', ')})`)
    if (metal !== undefined && icon === undefined) fail('"metal" paints its "icon" (a base picture): it needs one')
    if (places !== undefined && !isBuildingKind(places)) fail(`"places" ${String(places)} is not a building`)
    if (tool !== undefined && !TOOL_KINDS.includes(tool as ToolKind)) fail(`"tool" must be one of ${TOOL_KINDS.join(', ')}`)
    if (raw.tier !== undefined && tool === undefined) fail('only a tool has a "tier"')
    if (raw.tier !== undefined && !(Number.isInteger(raw.tier) && (raw.tier as number) >= 1)) fail('"tier" must be a whole number, 1 or more')
    if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) fail('"tags" must be a list of words')
    if (crop !== undefined && typeof crop !== 'string') fail('"crop" must be the key of a crop')
    if (icon !== undefined && (typeof icon !== 'string' || !icon.endsWith('.png'))) fail('"icon" must be a .png path under res/')
    if (bucket !== undefined && typeof bucket !== 'string') fail('"bucket" must be "empty" or the name of the liquid it holds')
    if (armor && !ARMOR_SLOTS.includes(armor.slot as ArmorSlot)) fail(`"slot" (armor.json) must be one of ${ARMOR_SLOTS.join(', ')}`)
    if (accessory && category !== 'accessory') fail('(accessories.json) is only for accessories ("category": "accessory")')
    if (ammo && !(tags as string[]).includes('ammo')) fail('(ammo.json) is only for ammunition (tagged "ammo")')
    if (ammo && (ammo.poison === undefined) !== (ammo.seconds === undefined)) fail('(ammo.json) "poison" goes with "seconds", how long it lasts')
    return {
      id,
      key,
      name: textField(raw, 'name', fail),
      color: Number.parseInt(color.slice(1), 16),
      category,
      ...(places !== undefined ? { places: places as BuildingKind } : {}),
      ...(tool !== undefined ? { tool: tool as ToolKind, tier: (raw.tier as number | undefined) ?? 1 } : {}),
      ...(raw.stack !== undefined ? { stack: wholeField(raw, 'stack', fail, 1) } : {}),
      tags: tags as string[],
      ...(crop !== undefined ? { crop: crop as string } : {}),
      ...(icon !== undefined ? { icon: icon as string } : {}),
      ...(metal !== undefined ? { metal: metal as string } : {}),
      ...(fuel ? { fuel: { heat: wholeField(fuel, 'heat', fail), ticks: secondsField(fuel, 'seconds', fail) } } : {}),
      ...(bucket !== undefined ? { bucket: bucket as string } : {}),
      ...(armor
        ? {
            armor: {
              slot: armor.slot as ArmorSlot,
              insulation: wholeField(armor, 'insulation', fail),
              defense: wholeField(armor, 'defense', fail, 0, 0),
            },
          }
        : {}),
      ...(accessory ? { accessory: { armor: wholeField(accessory, 'armor', fail, 0, 0), regen: numberField(accessory, 'regen', fail, 0, 0) } } : {}),
      ...(ammo
        ? { ammo: ammo.poison === undefined ? {} : { poison: { perSecond: numberField(ammo, 'poison', fail, 0), ticks: secondsField(ammo, 'seconds', fail) } } }
        : {}),
      ...(food?.heals !== undefined ? { heals: wholeField(food, 'heals', fail, 1) } : {}),
      ...(food ? effectOf(food, fail) : {}),
      ...(food?.hurts !== undefined ? { hurts: wholeField(food, 'hurts', fail, 1) } : {}),
      ...(food && flagField(food, 'truesight', fail, false) ? { truesight: true } : {}),
      ...(food?.maxHealth !== undefined
        ? {
            maxHealth:
              food.truesight === true ? wholeField(food, 'maxHealth', fail, 1) : fail('"maxHealth" (food.json) is only for a food that gives truesight'),
          }
        : {}),
    }
  })
  return items
}

// What a food does for a while (data/items/food.json): one of `regen`, `armor` or `poison` (how much a second, or of
// armour), for `seconds`; nothing if it has none of them.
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
  const item = byId.get(id)
  if (!item) throw new Error(`There is no item ${id}.`)
  return item
}

// Whether a number is an item (NO_ITEM is not): what a page sends is checked with it, since `getItem` throws.
export function isItemId(id: number): boolean {
  return byId.has(id)
}

// How many of an item fit in one slot of an inventory whose stacks are `stack`: its own `stack`, if it has one.
export function stackLimit(id: ItemId, stack: number): number {
  return byId.get(id)?.stack ?? stack
}

export function itemByKey(key: string): ItemDef | undefined {
  return byKey.get(key)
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
