import { fieldsOf, onlyFields, secondsField, textField, wholeField, type Fail, type Fields } from '../core/data-check.ts'
import { countIn, fitsIn, putIn, takeIn, type Inventory } from '../items/inventory.ts'
import { itemFromKey, matches, matchesOf, type Match } from '../items/items.ts'
import { machineEntry, machineFail } from './machine-data.ts'
import { type ItemId } from '../core/item-id.ts'

// Steam: the bronze boiler boils water into it, and the mechanical loom works on it (see buildings.ts). What each does
// every tick is here, in the simulation, so every page that simulates its chunk does the same. Water is piped into a
// boiler (or poured in by the bucket) and steam out of it, and steam into a loom, by the pipes' networks, which only
// the server runs (see pipes.ts and the room's pipes.ts): each bucket that goes in or out reaches the pages as a result
// in phase B (`pipeFlow`). What pipes may put into and take out of each building is its tanks' say (see tanks.ts). The
// bronze heater beside a boiler is a fire like a campfire (see machines.ts), whose fuel lasts longer.

// ---- the boiler

// From data/buildings/machines.json ("boiler"): it holds up to `water` buckets of water and `steam` buckets of steam,
// and while it is at least `heat` hot (from a fire beside it, as a barrel gets its heat: a bronze heater), it boils a
// bucket of its water into a bucket of steam every `seconds`.
export type BoilerSetup = { heat: number; ticks: number; water: number; steam: number }
export const BOILER: BoilerSetup = (() => {
  const fail = machineFail('boiler')
  const raw = fieldsOf(machineEntry('boiler'), 'it', fail)
  onlyFields(raw, ['heat', 'seconds', 'water', 'steam'], fail)
  return {
    heat: wholeField(raw, 'heat', fail, 1),
    ticks: secondsField(raw, 'seconds', fail),
    water: wholeField(raw, 'water', fail, 1),
    steam: wholeField(raw, 'steam', fail, 1),
  }
})()

// A boiler's state: its buckets of water and of steam, how far it is through boiling the next bucket (ticks), and the
// heat it gets from a fire beside it (see Chunk.spreadHeat).
export type Boiler = { water: number; steam: number; progress: number; heat: number }

// What a boiler is doing: boiling, or why not.
export type BoilerState = 'boiling' | 'noWater' | 'cold' | 'full'
export function boilerState(boiler: Boiler): BoilerState {
  if (boiler.water <= 0) return 'noWater'
  if (boiler.steam >= BOILER.steam) return 'full'
  if (boiler.heat < BOILER.heat) return 'cold'
  return 'boiling'
}

export function stepBoiler(boiler: Boiler): void {
  if (boilerState(boiler) !== 'boiling') {
    boiler.progress = 0
    return
  }
  boiler.progress++
  if (boiler.progress < BOILER.ticks) return
  boiler.progress = 0
  boiler.water--
  boiler.steam++
}

// ---- the mechanical loom

// Its slots: four it works from (two by two, as a station's), and the one what it makes goes to.
export const LOOM_INPUTS: readonly number[] = [0, 1, 2, 3]
export const LOOM_OUTPUT = 4
export const LOOM_SLOTS = 5

// What a loom makes, from data/recipes/loom.json (`steam`, how many buckets of steam it holds; `steamSeconds`, how
// long it weaves on a bucket; and its `recipes`): each takes its `inputs` (items, or "#tag" for any item with the tag)
// and makes `count` of `output` in `seconds`. A loom weaving uses steam at a steady rate, a bucket at the start of each
// `steamSeconds` it weaves, so a recipe uses a bucket for each `steamSeconds` it takes, or part of it (its `steam`,
// worked out). The player picks one and presses Craft (what it takes for one more goes in from their inventory, as at a
// station); then it makes it again and again, by itself, while what is in it is enough and it has the steam, whoever is
// there or not.
export type LoomRecipe = {
  // Its number: its place in the list plus one (what a `work` command at a loom names, and what a loom weaving it keeps;
  // 0 is none).
  number: number
  category: string
  inputs: ReadonlyArray<readonly [Match, number]>
  output: ItemId
  count: number
  ticks: number
  steam: number
}

export const LOOM: { steam: number; steamTicks: number; recipes: readonly LoomRecipe[] } = (() => {
  const fail = machineFail('loom')
  const raw = fieldsOf(machineEntry('loom'), 'it', fail)
  onlyFields(raw, ['steam', 'steamSeconds', 'recipes'], fail)
  if (!Array.isArray(raw.recipes)) fail('"recipes" must be a list of recipes')
  const steamTicks = secondsField(raw, 'steamSeconds', fail)
  return {
    steam: wholeField(raw, 'steam', fail, 1),
    steamTicks,
    recipes: (raw.recipes as unknown[]).map((entry, index) => loomRecipe(entry, index, steamTicks)),
  }
})()
export const LOOM_RECIPES: readonly LoomRecipe[] = LOOM.recipes

function loomRecipe(entry: unknown, index: number, steamTicks: number): LoomRecipe {
  const fail: Fail = machineFail('loom', `recipe ${index + 1}`)
  const raw: Fields = fieldsOf(entry, 'it', fail)
  onlyFields(raw, ['category', 'inputs', 'output', 'count', 'seconds'], fail)
  const inputs = matchesOf(raw.inputs, fail)
  if (inputs.length === 0) fail('"inputs" must name at least one thing')
  if (inputs.length > LOOM_INPUTS.length) fail(`a loom recipe takes at most ${LOOM_INPUTS.length} kinds of input`)
  const ticks = secondsField(raw, 'seconds', fail)
  return {
    number: index + 1,
    category: textField(raw, 'category', fail, 'Recipes'),
    inputs,
    output: itemFromKey(raw.output, fail),
    count: wholeField(raw, 'count', fail, 1, 1),
    ticks,
    steam: Math.ceil(ticks / steamTicks),
  }
}

// A loom's state: its slots, the recipe picked (its index in LOOM_RECIPES, plus one; 0 for none), how many ticks into
// it it is, and its buckets of steam.
export type Loom = { inv: Inventory; recipe: number; progress: number; steam: number }

// How many of what an ingredient names are in a loom's input slots.
export function loomHas(inv: Inventory, match: Match): number {
  return countIn(inv, LOOM_INPUTS, (held) => matches(match, held))
}

// What a loom is doing with its recipe: weaving, or why not (nothing picked; not enough of what it takes in it; its
// output slot full of something else; at the start of a stretch of weaving, with no bucket of steam for it).
export type LoomState = 'weaving' | 'noRecipe' | 'lacking' | 'full' | 'noSteam'
export function loomState(loom: Loom): LoomState {
  const recipe = LOOM_RECIPES[loom.recipe - 1]
  if (!recipe) return 'noRecipe'
  if (!recipe.inputs.every(([match, need]) => loomHas(loom.inv, match) >= need)) return 'lacking'
  if (!fitsIn(loom.inv, LOOM_OUTPUT, recipe.output, recipe.count)) return 'full'
  if (loom.progress % LOOM.steamTicks === 0 && loom.steam < 1) return 'noSteam'
  return 'weaving'
}

// A tick of a loom: it works on its recipe while it can, using a bucket of steam as each stretch of LOOM.steamTicks
// starts, and makes it when the time is up. Waiting for steam, it keeps how far it had got; without what it takes, or
// room for what it makes, it starts over (the steam for the stretch it was in is spent).
export function stepLoom(loom: Loom): void {
  const state = loomState(loom)
  if (state === 'noSteam') return
  if (state !== 'weaving') {
    loom.progress = 0
    return
  }
  const recipe = LOOM_RECIPES[loom.recipe - 1]
  if (loom.progress % LOOM.steamTicks === 0) loom.steam--
  loom.progress++
  if (loom.progress < recipe.ticks) return
  loom.progress = 0
  for (const [match, need] of recipe.inputs) takeIn(loom.inv, LOOM_INPUTS, (held) => matches(match, held), need)
  putIn(loom.inv, LOOM_OUTPUT, recipe.output, recipe.count)
}

// Whether a loom takes an item put in by hand: only what one of its recipes works from.
export function loomTakes(item: ItemId): boolean {
  return LOOM_RECIPES.some((recipe) => recipe.inputs.some(([match]) => matches(match, item)))
}
