import stationsData from '../../../data/stations.json' with { type: 'json' }
import type { BuildingKind } from './buildings.ts'
import { failIn, fieldsOf, onlyFields, secondsField, textField, wholeField, type Fail, type Fields } from './data-check.ts'
import { countIn, fitsIn, putIn, takeIn, type Inventory } from './inventory.ts'
import { itemFromKey, matches, matchesOf, type ItemId, type Match } from './items.ts'
import { LIQUID_NONE, LIQUID_STEAM, LIQUID_WATER } from './machines.ts'

// Steam: the bronze boiler boils water into it, and the mechanical loom works on it (see buildings.ts). What each does
// every tick is here, in the simulation, so every page that simulates its chunk does the same. Water is piped into a
// boiler (or poured in by the bucket) and steam out of it, and steam into a loom, by the pipes' networks, which only the
// server runs (see pipes.ts and the server's pipes.ts): each bucket that goes in or out reaches the pages as a result in
// phase B (`pipeFlow`). What pipes may put into and take out of each building is its tanks' say (see TANKS). The bronze
// heater beside a boiler is a fire like a campfire (see machines.ts), whose fuel lasts longer.

const stationLists = stationsData as Record<string, unknown>

// ---- the boiler

// From data/stations.json ("boiler"): it holds up to `water` buckets of water and `steam` buckets of steam, and while
// it is at least `heat` hot (from a fire beside it, as a barrel gets its heat: a bronze heater), it boils a bucket of its
// water into a bucket of steam every `seconds`.
export type BoilerSetup = { heat: number; ticks: number; water: number; steam: number }
export const BOILER: BoilerSetup = (() => {
  const fail = failIn('data/stations.json, boiler')
  const raw = fieldsOf(stationLists.boiler, 'it', fail)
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

// What a loom makes, from data/stations.json ("loom": `steam`, how many buckets of steam it holds, and its `recipes`):
// each takes its `inputs` (items, or "#tag" for any item with the tag) and `steam` buckets of steam, and makes `count`
// of `output` in `seconds`. The player picks one and presses Craft (what it takes for one more goes in from their
// inventory, as at a station); then it makes it again and again, by itself, while what is in it is enough and it has the
// steam, whoever is there or not.
export type LoomRecipe = {
  index: number
  category: string
  inputs: ReadonlyArray<readonly [Match, number]>
  output: ItemId
  count: number
  ticks: number
  steam: number
}

export const LOOM: { steam: number; recipes: readonly LoomRecipe[] } = (() => {
  const fail = failIn('data/stations.json, loom')
  const raw = fieldsOf(stationLists.loom, 'it', fail)
  onlyFields(raw, ['steam', 'recipes'], fail)
  if (!Array.isArray(raw.recipes)) fail('"recipes" must be a list of recipes')
  return { steam: wholeField(raw, 'steam', fail, 1), recipes: (raw.recipes as unknown[]).map(loomRecipe) }
})()
export const LOOM_RECIPES: readonly LoomRecipe[] = LOOM.recipes

function loomRecipe(entry: unknown, index: number): LoomRecipe {
  const fail: Fail = failIn(`data/stations.json, loom recipe ${index + 1}`)
  const raw: Fields = fieldsOf(entry, 'it', fail)
  onlyFields(raw, ['category', 'inputs', 'output', 'count', 'seconds', 'steam'], fail)
  const inputs = matchesOf(raw.inputs, fail)
  if (inputs.length === 0) fail('"inputs" must name at least one thing')
  if (inputs.length > LOOM_INPUTS.length) fail(`a loom recipe takes at most ${LOOM_INPUTS.length} kinds of input`)
  const steam = wholeField(raw, 'steam', fail, 0, 1)
  return {
    index,
    category: textField(raw, 'category', fail, 'Recipes'),
    inputs,
    output: itemFromKey(raw.output, fail),
    count: wholeField(raw, 'count', fail, 1, 1),
    ticks: secondsField(raw, 'seconds', fail),
    steam,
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
// output slot full of something else; waiting for steam).
export type LoomState = 'weaving' | 'noRecipe' | 'lacking' | 'full' | 'noSteam'
export function loomState(loom: Loom): LoomState {
  const recipe = LOOM_RECIPES[loom.recipe - 1]
  if (!recipe) return 'noRecipe'
  if (!recipe.inputs.every(([match, need]) => loomHas(loom.inv, match) >= need)) return 'lacking'
  if (!fitsIn(loom.inv, LOOM_OUTPUT, recipe.output, recipe.count)) return 'full'
  if (loom.steam < recipe.steam) return 'noSteam'
  return 'weaving'
}

// A tick of a loom: it works on its recipe while it can, and makes it (using its steam) when the time is up. Waiting
// for steam, it keeps how far it had got; without what it takes, or room for what it makes, it starts over.
export function stepLoom(loom: Loom): void {
  const state = loomState(loom)
  if (state === 'noSteam') return
  if (state !== 'weaving') {
    loom.progress = 0
    return
  }
  const recipe = LOOM_RECIPES[loom.recipe - 1]
  loom.progress++
  if (loom.progress < recipe.ticks) return
  loom.progress = 0
  for (const [match, need] of recipe.inputs) takeIn(loom.inv, LOOM_INPUTS, (held) => matches(match, held), need)
  putIn(loom.inv, LOOM_OUTPUT, recipe.output, recipe.count)
  loom.steam -= recipe.steam
}

// Whether a loom takes an item put in by hand: only what one of its recipes works from.
export function loomTakes(item: ItemId): boolean {
  return LOOM_RECIPES.some((recipe) => recipe.inputs.some(([match]) => matches(match, item)))
}

// ---- tanks: the liquids pipes (and buckets) can put in and take out

// A building's liquids, as pipes see them: each kept in a tank, which says which liquid it is, the field of the building
// it is kept in and how many buckets it holds, whether a pipe can put it in (`into`; and a bucket of it be poured in by
// hand, `buckets`), and whether a pipe can take it out (`out`). A pipe touches nothing else: no pipe ever takes a boiler's
// water out, or a loom's steam. A well's tank keeps nothing (no `field`): it never runs dry, and gives the pipes drawing
// on it a bucket every WELL_PIPE_TICKS (see the server's pipes.ts).
export type Tank = { liquid: number; field?: 'water' | 'steam'; holds: number; into: boolean; out: boolean; buckets?: boolean }

const TANKS: Partial<Record<BuildingKind, readonly Tank[]>> = {
  // A well: fresh water out, as much as is drawn.
  well: [{ liquid: LIQUID_WATER, holds: 0, into: false, out: true }],
  // A boiler: fresh water in (piped, or poured in by the bucket), kept until it boils; its steam out.
  boiler: [
    { liquid: LIQUID_WATER, field: 'water', holds: BOILER.water, into: true, out: false, buckets: true },
    { liquid: LIQUID_STEAM, field: 'steam', holds: BOILER.steam, into: false, out: true },
  ],
  // A loom: steam in, used up as it weaves.
  loom: [{ liquid: LIQUID_STEAM, field: 'steam', holds: LOOM.steam, into: true, out: false }],
}

// A kind of building's tanks (none for most).
export function tanksOf(kind: BuildingKind | undefined): readonly Tank[] {
  return (kind && TANKS[kind]) || []
}

// A building as far as its tanks go.
type Piped = { kind: BuildingKind; water?: number; steam?: number }

// How many buckets are in a building's tank.
function amountIn(entity: Piped, tank: Tank): number {
  return tank.field ? (entity[tank.field] ?? 0) : 0
}

// Whether a building has room for a bucket of a liquid piped into it: into a tank pipes fill (a boiler's water, a
// loom's steam).
export function pipeTakes(entity: Piped, liquid: number): boolean {
  return tanksOf(entity.kind).some((tank) => tank.into && tank.liquid === liquid && tank.field !== undefined && amountIn(entity, tank) < tank.holds)
}

// The liquid a building has a bucket of to give a pipe (0 for none): out of a tank pipes drain (a boiler's steam). A
// well's water is the server's to give, at its own pace.
export function pipeGives(entity: Piped): number {
  return tanksOf(entity.kind).find((tank) => tank.out && tank.field !== undefined && amountIn(entity, tank) > 0)?.liquid ?? LIQUID_NONE
}

// A bucket (`delta` of them: 1 in, -1 out) of a liquid piped into or out of a building, or poured in by hand: what the
// server's network did in phase B, done the same on every page (see `pipe` in protocol.ts). Only ever into a tank pipes
// fill, or out of one they drain; anything else is left as it is.
export function pipeFlow(entity: Piped, liquid: number, delta: number): void {
  const tank = tanksOf(entity.kind).find((tank) => tank.liquid === liquid && (delta > 0 ? tank.into : tank.out))
  if (!tank?.field) return
  entity[tank.field] = Math.max(0, Math.min(tank.holds, amountIn(entity, tank) + delta))
}

// Whether buckets can be poured into a kind of building by hand (a boiler: fresh water).
export function takesBuckets(kind: BuildingKind | undefined): boolean {
  return tanksOf(kind).some((tank) => tank.buckets)
}

// Why a bucket of a liquid cannot be poured into a building by hand (it takes none of that liquid by the bucket, or has
// no room for more), or undefined if it can (`pipeFlow` puts it in).
export function pourRefusal(entity: Piped, liquid: number): 'wrongLiquid' | 'tankFull' | undefined {
  const tank = tanksOf(entity.kind).find((tank) => tank.buckets && tank.liquid === liquid)
  if (!tank) return 'wrongLiquid'
  return amountIn(entity, tank) >= tank.holds ? 'tankFull' : undefined
}
