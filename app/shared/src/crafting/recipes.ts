import stationsData from '../../../../data/stations.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, secondsField, textField, wholeField, type Fail } from '../core/data-check.ts'
import { addItems, cloneInventory, countTakeable, removeItems, setSlot, type Inventory } from '../items/inventory.ts'
import { itemFromKey, type ItemId } from '../items/items.ts'

// What a player can make by hand from their inventory: the "player" station in data/stations.json. Made by hand it is
// made at once; `seconds` is how long it takes at the player's own `speed` (1), which the stations that include it
// make quicker (see `includes` and `speed` in stations.ts). A recipe's number (`id`) is its place in the list plus one,
// and is part of the protocol (a `craft` command names it), so a new one goes at the end. In the file, items are named
// by their keys, and `count` (how many it makes) can be left out (1).
export type Recipe = { number: number; category: string; output: ItemId; count: number; inputs: ReadonlyArray<readonly [ItemId, number]>; ticks: number }

// The player's speed at making things (see `speed` in stations.ts).
export const PLAYER_CRAFT_SPEED: number = parsePlayer(stationsData).speed
export const RECIPES: readonly Recipe[] = parsePlayer(stationsData).recipes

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
