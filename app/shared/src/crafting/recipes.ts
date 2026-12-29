import stationsData from '../../../../data/stations.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, secondsField, textField, wholeField, type Fail } from '../core/data-check.ts'
import { addItems, cloneInventory, countTakeable, removeItems, setSlot, type Inventory } from '../items/inventory.ts'
import { itemFromKey } from '../items/items.ts'
import type { ItemData } from '../items/item-data.ts'
import { type ItemId } from '../core/item-id.ts'

// What a player can make by hand from their inventory: the "player" station in data/stations.json. `seconds` is how
// long one takes to make by hand, at the player's own `speed` (1), which the stations that include it make quicker (see
// `includes` and `speed` in stations.ts). A recipe's `number` is its place in the list plus one,
// and is part of the protocol (a `craft` command names it), so a new one goes at the end. In the file, items are named
// by their keys, and `count` (how many it makes) can be left out (1).
export type Recipe = { number: number; category: string; output: ItemId; count: number; inputs: ReadonlyArray<readonly [ItemId, number]>; ticks: number }

// The player's speed at making things (see `speed` in stations.ts).
const PLAYER_CRAFTING = parsePlayer(stationsData)
export const PLAYER_CRAFT_SPEED = PLAYER_CRAFTING.speed
export const RECIPES: readonly Recipe[] = PLAYER_CRAFTING.recipes

function parsePlayer(data: unknown): { speed: number; recipes: Recipe[] } {
  const fail = failIn('data/stations.json, player')
  const entry = fieldsOf(fieldsOf(data, 'data/stations.json', fail).player, 'it', fail)
  onlyFields(entry, ['speed', 'recipes'], fail)
  if (!Array.isArray(entry.recipes)) fail('"recipes" must be a list of recipes')
  const recipes = (entry.recipes as unknown[]).map((item: unknown, index): Recipe => {
    const fail = failIn(`data/stations.json, player recipe ${index + 1}`)
    const raw = fieldsOf(item, 'it', fail)
    onlyFields(raw, ['category', 'output', 'count', 'inputs', 'seconds'], fail)
    return {
      number: index + 1,
      category: textField(raw, 'category', fail, 'Other'),
      output: itemFromKey(raw.output, fail),
      count: wholeField(raw, 'count', fail, 1, 1),
      inputs: ingredientsOf(raw.inputs, fail),
      ticks: secondsField(raw, 'seconds', fail),
    }
  })
  return { speed: wholeField(entry, 'speed', fail, 1), recipes }
}

// A recipe's ingredients as a data file writes them, `{ "item key": how many }`: each item's number and how many.
export function ingredientsOf(value: unknown, fail: Fail): Array<readonly [ItemId, number]> {
  const inputs = fieldsOf(value ?? {}, '"inputs"', fail)
  const list = Object.keys(inputs).map((key) => [itemFromKey(key, fail), wholeField(inputs, key, fail, 1)] as const)
  return list.length > 0 ? list : fail('"inputs" must name at least one item')
}

export function getRecipe(number: number): Recipe | undefined {
  return RECIPES[number - 1]
}

// Whether an inventory holds what a recipe takes, where it can be taken from (not what is worn: see `countTakeable`).
export function canAfford(inventory: Inventory, recipe: Recipe): boolean {
  return recipe.inputs.every(([item, count]) => countTakeable(inventory, item) >= count)
}

// Makes a recipe in an inventory: takes what it needs and puts in what it makes, or changes nothing and says why not
// (not enough of something, or no room for what it makes once the inputs are gone).
export function craftIn(inventory: Inventory, recipe: Recipe): 'lacking' | 'full' | undefined {
  if (!canAfford(inventory, recipe)) return 'lacking'
  const after = cloneInventory(inventory)
  for (const [item, count] of recipe.inputs) if (removeItems(after, item, count) < count) return 'lacking'
  if (addItems(after, recipe.output, recipe.count) < recipe.count) return 'full'
  after.slots.forEach((slot, i) => setSlot(inventory.slots[i], slot.item, slot.count, slot.data))
  return undefined
}

// What a fire cooks, from data/machines.json: the campfire's list is "fire"; the oven is a station of its own, "oven",
// `{ "speed": 2, "includes": ["fire"], "recipes": [...] }`: its own recipes and everything a campfire cooks besides.
// The kiln is one too, "kiln", which includes "bricks" (the firing of bricks). As with the work stations (see
// stations.ts), a fire's own recipes take their own `seconds`, and those it includes take theirs ÷ its `speed` (the
// campfire and a stack of bricks are speed 1). One `input` at a time in its cook slot becomes `into`, once the fire is
// at least `heat`, taking `ticks` at that heat (quicker the hotter it is); `inputCount` (`need`) of the input at a
// time, if more than one (two logs for a charcoal), waiting until that many are in. `oven`: an oven's own (only an oven
// cooks it). `smoke`: it makes nothing, but burns away into smoke (leaves), and the fire smokes while it cooks (see
// `isSmoking`: it calms angry bees). What needs more heat than logs give (the kiln's firing) needs charcoal.
// `intoData`: what what it makes carries (the molten metal in a crucible the kiln melts: see `meltRecipe` in
// crucible.ts).
export type FireRecipe = {
  index: number
  input: ItemId
  need: number
  into: ItemId
  intoData?: ItemData
  heat: number
  ticks: number
  oven: boolean
  smoke: boolean
}
