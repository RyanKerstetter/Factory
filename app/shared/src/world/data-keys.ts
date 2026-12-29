import { ALTAR_RECIPES } from '../crafting/altar.ts'
import { CROPS } from './crops.ts'
import { getItem, ITEMS } from '../items/items.ts'
import { BARREL_RECIPES, LIQUIDS } from '../crafting/machines.ts'
import { STATION_KINDS, STATION_RECIPES } from '../crafting/stations.ts'
import { LOOM_RECIPES } from '../crafting/steam.ts'
import { type ItemId } from '../core/item-id.ts'

// The lists of the game's data that the world names things in by number: the items, the liquids, the crops, and the
// recipes of each work station, of the loom, of the altar and of the barrel. A number is a place in its list plus one
// (0 is none), worked out from the data alike by the server and every page; but the data changes between a world being
// saved and loaded (items added, recipes put in another order), so a save keeps beside its numbers the key of each
// (`dataKeys`: an item's key, a liquid's name, a crop's key, a recipe's output), and a world is loaded by key, each of
// its numbers put right (see the room's save.ts, and `refs` in sim/entity.ts for which of a building's numbers name
// what).
export const KEYED_LISTS = ['items', 'liquids', 'crops', ...STATION_KINDS, 'loom', 'altar', 'barrel'] as const
export type KeyedList = (typeof KEYED_LISTS)[number]

// Each list's keys, by number (the first, for 0, empty).
export type DataKeys = { readonly [L in KeyedList]: readonly string[] }

// The keys of every list, as the data is now.
export function dataKeys(): DataKeys {
  const recipes = (outputs: readonly string[]): string[] => ['', ...numbered(outputs)]
  const stations = Object.fromEntries(STATION_KINDS.map((kind) => [kind, recipes(STATION_RECIPES[kind].map((recipe) => itemKey(recipe.output)))]))
  return {
    items: ['', ...ITEMS.map((item) => item.key)],
    liquids: [...LIQUIDS],
    crops: ['', ...CROPS.map((crop) => crop.key)],
    ...(stations as { [K in (typeof STATION_KINDS)[number]]: string[] }),
    loom: recipes(LOOM_RECIPES.map((recipe) => itemKey(recipe.output))),
    altar: recipes(ALTAR_RECIPES.map((recipe) => itemKey(recipe.output))),
    // A barrel's recipe makes an item, or else a liquid (by its name).
    barrel: recipes(BARREL_RECIPES.map((recipe) => (recipe.output ? itemKey(recipe.output) : `liquid:${LIQUIDS[recipe.liquidOut || recipe.liquidInto]}`))),
  }
}

// What each number of a list saved with `saved` keys is now: by key, and 0 for one no longer there.
export function renumbering(saved: readonly string[], now: readonly string[]): (number: number) => number {
  const at = new Map(now.map((key, number) => [key, number]))
  return (number) => (number === 0 ? 0 : (at.get(saved[number] ?? '') ?? 0))
}

function itemKey(item: ItemId): string {
  return getItem(item).key
}

// Keys made unique: the second recipe in a list making the same thing is that thing's key and "#2", and so on.
function numbered(keys: readonly string[]): string[] {
  const seen = new Map<string, number>()
  return keys.map((key) => {
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    return count === 1 ? key : `${key}#${count}`
  })
}
