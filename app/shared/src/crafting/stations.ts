import stationsData from '../../../../data/stations.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, secondsField, textField, wholeField, type Fail, type Fields } from '../core/data-check.ts'
import { countIn, fitsIn, inventoryTotals, putIn, takeIn, type Inventory } from '../items/inventory.ts'
import { getItem, itemFromKey, ITEMS, matches, matchesOf, TOOL_KINDS, type Match, type ToolKind } from '../items/items.ts'
import { LIQUID_NONE, LIQUID_STEAM, LIQUIDS } from './machines.ts'
import { PLAYER_CRAFT_SPEED, RECIPES } from './recipes.ts'
import { type ItemId } from '../core/item-id.ts'

// Work stations, from data/stations.json: the stump and the workbench, which work the same way (and are the same kind
// of building in the simulation: see entity.ts). Each has a slot for a tool, slots for what it works from, and one for
// what comes out (STATION_LAYOUT). The player picks a recipe and presses Craft: enough for one more (or five, or all)
// goes in from their inventory, and the tool the recipe needs goes into the tool slot (taking the place of any other
// tool there, which goes back to the player); then it makes the recipe every `seconds`, again and again while what is
// in it is enough, but only while a player stays at it (the server runs it: see the room's server-machines.ts). A tool
// is not used up, and a full bucket (a bucket of honey) is only emptied: the empty bucket is left where it was (see
// `stationMake`).
//
// A new station is a kind here (STATION_KINDS, STATION_LAYOUT), its recipes in stations.json, and a building that is
// one (see BUILDINGS and entity.ts).
export const STATION_KINDS = ['stump', 'workbench', 'carpenter', 'pottery', 'anvil', 'alchemy-table'] as const
export type StationKind = (typeof STATION_KINDS)[number]

export function isStationKind(kind: string): kind is StationKind {
  return (STATION_KINDS as readonly string[]).includes(kind)
}

export type StationRecipe = {
  // Its number: its place in its station's list plus one (what a `work` command names, and what a station working on it
  // keeps; 0 is none). A station's list is its own recipes, then those of the stations it includes.
  number: number
  category: string
  // The tool it needs in the station's tool slot, if any: a kind of tool, of at least `tier` (1, any of it, if the data
  // gives none: see `tier` in items.json).
  tool?: ToolKind
  tier?: number
  // What it takes: items, or "#tag" for any item with the tag ("#cooked meat").
  inputs: ReadonlyArray<readonly [Match, number]>
  // A bucket of a liquid it takes besides (its number in LIQUIDS), out of the station's own tank (see STATION_TANKS).
  liquid?: number
  output: ItemId
  count: number
  // How long one takes, in ticks.
  ticks: number
  // How far up the stations it first comes: 0 made by hand, then one more for each station that includes another (the
  // stump 1, the workbench 2). A station's book shows what it has from the smaller stations first, and what is new at
  // it last.
  level: number
}

// Which slot of each station is which: its tool slot (the alchemy table has none: none of its recipes takes a tool),
// the slots it works from (four, shown two by two: room for a breakfast sandwich's four things), and the one what it
// makes goes to. (The numbers are as they are so saves from when they had fewer input slots still load: the new ones
// came at the end.)
export type StationLayout = { tool?: number; inputs: readonly number[]; output: number; slots: number }
export const STATION_LAYOUT: Readonly<Record<StationKind, StationLayout>> = {
  stump: { tool: 0, inputs: [1, 3, 4, 5], output: 2, slots: 6 },
  workbench: { tool: 4, inputs: [0, 1, 2, 5], output: 3, slots: 6 },
  carpenter: { tool: 0, inputs: [1, 2, 3, 4], output: 5, slots: 6 },
  pottery: { tool: 0, inputs: [1, 2, 3, 4], output: 5, slots: 6 },
  anvil: { tool: 0, inputs: [1, 2, 3, 4], output: 5, slots: 6 },
  'alchemy-table': { inputs: [0, 1, 2, 3], output: 4, slots: 5 },
}

// The stations that keep a liquid (the alchemy table), and how many buckets of it each holds (a station's `tank` in
// data/stations.json): one liquid at a time, any a bucket holds, poured in (and drawn back out) with a bucket (see
// tanks.ts). What it holds is the station's `liquid` (its number in LIQUIDS) and `amount`.
export const STATION_TANKS: Readonly<Partial<Record<StationKind, number>>> = (() => {
  const tanks: Partial<Record<StationKind, number>> = {}
  for (const [station, entry] of Object.entries(stationsData as Record<string, unknown>)) {
    if (!isStationKind(station)) continue
    const raw = fieldsOf(entry, 'it', failIn(`data/stations.json, ${station}`))
    if (raw.tank !== undefined) tanks[station] = wholeField(raw, 'tank', failIn(`data/stations.json, ${station}`), 1)
  }
  return tanks
})()
export type StationTank = { liquid: number; amount: number }

export const STATION_RECIPES: Readonly<Record<StationKind, readonly StationRecipe[]>> = parseStations(stationsData)

// A station in data/stations.json is `{ "speed": n, "includes": [other stations], "recipes": [...] }`. It makes its own
// recipes, and everything the stations it includes make too (each recipe it has no recipe of its own for the same
// output of), after its own, so a bigger station can always do what a smaller one does: the stump includes "player"
// (what is made by hand, see recipes.ts), and the workbench includes the stump (and so the player's too). Includes can
// chain, but not go round in a circle. The carpenter's bench includes nothing: it makes what is built of planks and
// stone (fences, walls, doors, floors) and furniture, and those are made nowhere else; the pottery station includes
// nothing either: it shapes clay (unfired bricks, fire clay, unfired crucibles); nor does the anvil, which works metal.
//
// `tool` (a station's own, beside its recipes) is a tool every one of its recipes needs, besides any a recipe names
// itself: the anvil's hammer. A recipe with `"tool": false` needs none, the station's own or any other (the hammer
// itself, made at the anvil).
//
// `speed` is how quick a station is at what it gets from others: a recipe it declares itself takes its own `seconds`,
// but one it includes takes `seconds` × the speed of the station that declared it ÷ its own speed. The player is 1, the
// stump 2 and the workbench 3, so a stump recipe of 3 s takes 2 s at the workbench, and a hand recipe of 6 s takes 3 s
// at the stump and 2 s at the workbench.
type Includable = StationKind | 'player'
function parseStations(data: unknown): Record<StationKind, StationRecipe[]> {
  if (typeof data !== 'object' || data === null) throw new Error('data/stations.json must be an object of stations.')
  const own: Record<StationKind, StationRecipe[]> = { stump: [], workbench: [], carpenter: [], pottery: [], anvil: [], 'alchemy-table': [] }
  const includes: Record<StationKind, Includable[]> = { stump: [], workbench: [], carpenter: [], pottery: [], anvil: [], 'alchemy-table': [] }
  const speed: Record<Includable, number> = { player: PLAYER_CRAFT_SPEED, stump: 1, workbench: 1, carpenter: 1, pottery: 1, anvil: 1, 'alchemy-table': 1 }
  for (const [station, entry] of Object.entries(data)) {
    // The player's recipes are read in recipes.ts. (The machines' are in data/machines.json: see machine-data.ts.)
    if (station === 'player') continue
    const fail = failIn(`data/stations.json, ${station}`)
    if (!isStationKind(station)) fail('there is no station of that name')
    const kind = station as StationKind
    const shaped = fieldsOf(entry, 'it', fail)
    onlyFields(shaped, ['speed', 'includes', 'recipes', 'tool', 'tank'], fail)
    if (!Array.isArray(shaped.recipes)) fail('"recipes" must be a list of recipes')
    speed[kind] = wholeField(shaped, 'speed', fail, 1)
    const always = shaped.tool === undefined ? undefined : toolOf(shaped.tool, fail)
    const named = shaped.includes ?? []
    if (!Array.isArray(named) || named.some((other) => typeof other !== 'string' || (other !== 'player' && !isStationKind(other)) || other === station)) {
      fail('"includes" must be a list of other stations (or "player")')
    }
    includes[kind] = named as Includable[]
    own[kind] = (shaped.recipes as unknown[]).map((raw, index) => parseRecipe(kind, raw, index, always))
  }
  // The player's recipes as a station's.
  const player: StationRecipe[] = RECIPES.map((recipe) => ({
    number: recipe.number,
    category: recipe.category,
    inputs: recipe.inputs,
    output: recipe.output,
    count: recipe.count,
    ticks: recipe.ticks,
    level: 0,
  }))
  // A station's recipes, each taking as long as it takes there.
  const resolve = (kind: Includable, seen: readonly Includable[]): StationRecipe[] => {
    if (seen.includes(kind)) throw new Error(`data/stations.json: "includes" goes round in a circle through ${kind}`)
    if (kind === 'player') return player
    const included = includes[kind].map((other) => [other, resolve(other, [...seen, kind])] as const)
    // Its own recipes come one level above the highest of what it includes.
    const level = 1 + Math.max(-1, ...included.flatMap(([, recipes]) => recipes.map((recipe) => recipe.level)))
    const list = own[kind].map((recipe) => ({ ...recipe, level }))
    const room = STATION_LAYOUT[kind].inputs.length
    for (const [other, recipes] of included) {
      for (const recipe of recipes) {
        if (list.some((mine) => mine.output === recipe.output)) continue
        if (recipe.inputs.length > room)
          throw new Error(`data/stations.json: ${kind} includes ${other}, but a recipe of it takes more kinds of input than ${kind} has slots`)
        const ticks = Math.max(1, Math.round((recipe.ticks * speed[other]) / speed[kind]))
        list.push({ ...recipe, number: list.length + 1, ticks })
      }
    }
    return list
  }
  return {
    stump: resolve('stump', []),
    workbench: resolve('workbench', []),
    carpenter: resolve('carpenter', []),
    pottery: resolve('pottery', []),
    anvil: resolve('anvil', []),
    'alchemy-table': resolve('alchemy-table', []),
  }
}

// A tool kind named in the data.
function toolOf(value: unknown, fail: Fail): ToolKind {
  return (TOOL_KINDS as readonly unknown[]).includes(value) ? (value as ToolKind) : fail(`"tool" must be one of ${TOOL_KINDS.join(', ')}, or left out`)
}

// Whether an item is the tool a recipe needs: of its kind, and of its `tier` or better.
export function fitsTool(recipe: StationRecipe, item: ItemId): boolean {
  const def = getItem(item)
  return recipe.tool !== undefined && def.tool === recipe.tool && (def.tier ?? 1) >= (recipe.tier ?? 1)
}

// A station's recipe; `always` is the tool every recipe of the station needs (the anvil's hammer), if one does.
function parseRecipe(station: StationKind, entry: unknown, index: number, always?: ToolKind): StationRecipe {
  const fail: Fail = failIn(`data/stations.json, ${station} recipe ${index + 1}`)
  const raw: Fields = fieldsOf(entry, 'it', fail)
  onlyFields(raw, ['category', 'tool', 'tier', 'inputs', 'liquid', 'output', 'count', 'seconds'], fail)
  const liquid = raw.liquid === undefined ? LIQUID_NONE : LIQUIDS.indexOf(String(raw.liquid))
  if (raw.liquid !== undefined && (liquid <= LIQUID_NONE || liquid === LIQUID_STEAM))
    fail(`"liquid" must be one a bucket holds (${LIQUIDS.slice(1, LIQUID_STEAM).join(', ')})`)
  if (liquid !== LIQUID_NONE && !STATION_TANKS[station]) fail(`a ${station} has no tank for a "liquid"`)
  const noTool = raw.tool === false
  const named = raw.tool === undefined || noTool ? undefined : toolOf(raw.tool, fail)
  if (raw.tier !== undefined && named === undefined) fail('only a recipe that needs a "tool" has a "tier"')
  const tier = raw.tier === undefined ? undefined : wholeField(raw, 'tier', fail, 1)
  if (named && always && named !== always) fail(`every ${station} recipe needs a ${always}: it cannot need a ${named} as well`)
  const tool = noTool ? undefined : (named ?? always)
  if (tool && STATION_LAYOUT[station].tool === undefined) fail(`a ${station} has no tool slot for a "tool"`)
  const inputs = matchesOf(raw.inputs, fail)
  if (inputs.length === 0) fail('"inputs" must name at least one thing')
  const room = STATION_LAYOUT[station].inputs.length
  if (inputs.length > room) fail(`a ${station} recipe takes at most ${room} kinds of input`)
  return {
    number: index + 1,
    category: textField(raw, 'category', fail, 'Recipes'),
    ...(tool !== undefined ? { tool } : {}),
    ...(tier !== undefined && tier > 1 ? { tier } : {}),
    inputs,
    ...(liquid !== LIQUID_NONE ? { liquid } : {}),
    output: itemFromKey(raw.output, fail),
    count: wholeField(raw, 'count', fail, 1, 1),
    ticks: secondsField(raw, 'seconds', fail),
    // Set once it is known what the station includes (see parseStations).
    level: 0,
  }
}

// A station's recipe's ingredients as they are taken from the player (pressing Craft puts them in): an item as it is,
// and "any of a kind" ("#cooked meat") as one kind of it only, so they fit the station's few input slots (a breakfast
// sandwich takes all four: steak and chicken both would leave no room for the egg). That kind is the one already in
// the station, if the player has some of it; else the one the player has most of. Each as [item, how many for one]
// (still the "#tag", if the player has none of it). Only the player's ordinary slots count (see `ordinary`).
export function oneKindEach(
  kind: StationKind,
  station: Inventory,
  player: Inventory,
  inputs: ReadonlyArray<readonly [Match, number]>,
): Array<readonly [Match, number]> {
  return inputs.map(([match, need]) => {
    if (typeof match !== 'string') return [match, need] as const
    const there = STATION_LAYOUT[kind].inputs
      .map((slot) => station.slots[slot])
      .find((slot) => slot && slot.count > 0 && slot.data === undefined && matches(match, slot.item))
    const mine = inventoryTotals(ordinary(player)).filter(({ item, data }) => data === undefined && matches(match, item))
    const kept = there ? mine.find(({ item }) => item === there.item) : undefined
    const most = mine.reduce<{ item: ItemId; count: number } | undefined>((best, one) => (!best || one.count > best.count ? one : best), undefined)
    const chosen = kept ?? most
    return chosen ? ([chosen.item, need] as const) : ([match, need] as const)
  })
}

// How many of what an ingredient names are in a station's input slots.
export function stationHas(kind: StationKind, inv: Inventory, match: Match): number {
  return countIn(inv, STATION_LAYOUT[kind].inputs, (held) => matches(match, held))
}

// How many of what an ingredient names are in an inventory's ordinary slots (see `ordinary`).
export function countMatching(inv: Inventory, match: Match): number {
  const plain = ordinary(inv)
  return countIn(plain, [...plain.slots.keys()], (held) => matches(match, held))
}

// An inventory's ordinary slots only: not a player's potion, ammunition, armour or trash slots, which what goes into a
// station is never taken from (see `transferItems` in entity.ts), so nothing there counts towards a recipe.
function ordinary(inv: Inventory): Inventory {
  return { ...inv, slots: inv.slots.filter((slot) => slot.only === undefined) }
}

// Whether a station's tank has the bucket of liquid a recipe takes (or it takes none).
export function tankHolds(tank: StationTank | undefined, recipe: Pick<StationRecipe, 'liquid'>): boolean {
  return !recipe.liquid || (tank !== undefined && tank.liquid === recipe.liquid && tank.amount >= 1)
}

// Whether a station has the tool a recipe needs (if it needs one) in its tool slot.
export function stationHasTool(kind: StationKind, inv: Inventory, recipe: StationRecipe): boolean {
  if (!recipe.tool) return true
  const at = STATION_LAYOUT[kind].tool
  if (at === undefined) return false
  const slot = inv.slots[at]
  return slot !== undefined && slot.count > 0 && fitsTool(recipe, slot.item)
}

// Whether a station can make one of a recipe now: its tool, enough of each input, and room for what it makes.
export function stationCan(kind: StationKind, inv: Inventory, recipe: StationRecipe, tank?: StationTank): boolean {
  return (
    stationHasTool(kind, inv, recipe) &&
    tankHolds(tank, recipe) &&
    recipe.inputs.every(([item, need]) => stationHas(kind, inv, item) >= need) &&
    fitsIn(inv, STATION_LAYOUT[kind].output, recipe.output, recipe.count)
  )
}

// Takes one recipe's inputs out of a station's input slots (and the bucket of liquid it takes out of its tank) and puts
// what it makes in its output slot. A full bucket (a tool) is emptied, not used up: the empty bucket is left in its slot.
export function stationMake(kind: StationKind, inv: Inventory, recipe: StationRecipe, tank?: StationTank): void {
  const layout = STATION_LAYOUT[kind]
  if (recipe.liquid && tank) {
    tank.amount = Math.max(0, tank.amount - 1)
    if (tank.amount === 0) tank.liquid = LIQUID_NONE
  }
  for (const [match, need] of recipe.inputs) {
    let left = need
    for (const index of layout.inputs) {
      const slot = inv.slots[index]
      if (left === 0) break
      if (!slot || slot.count === 0 || !matches(match, slot.item) || !emptiesToBucket(slot.item)) continue
      // (A bucket does not stack: each is one, emptied where it is.)
      const emptied = Math.min(left, slot.count)
      if (emptied < slot.count) continue
      slot.item = EMPTY_BUCKET
      left -= emptied
    }
    if (left > 0) takeIn(inv, layout.inputs, (held) => matches(match, held), left)
  }
  putIn(inv, layout.output, recipe.output, recipe.count)
}

// The empty bucket, and whether an item is a full bucket that a recipe empties (a tool: not a liquid that is an item
// of its own).
const EMPTY_BUCKET: ItemId = ITEMS.find((item) => item.bucket === 'empty')?.id ?? 0
function emptiesToBucket(item: ItemId): boolean {
  const def = getItem(item)
  return EMPTY_BUCKET !== 0 && def.category === 'tool' && def.bucket !== undefined && def.bucket !== 'empty'
}

// Which slots of a station an item put in by hand goes to: a tool to the tool slot (one), at a station with one;
// anything else to the input slots (the stump only takes what one of its recipes works from); nothing goes into the output slot by hand.
export function stationSlotsFor(kind: StationKind, item: ItemId): { slots: readonly number[]; limit?: number } | undefined {
  const layout = STATION_LAYOUT[kind]
  if (getItem(item).tool && layout.tool !== undefined) return { slots: [layout.tool], limit: 1 }
  if (kind === 'stump' && !STATION_RECIPES.stump.some((recipe) => recipe.inputs.some(([input]) => matches(input, item)))) return undefined
  return { slots: layout.inputs }
}

// How many of what an ingredient names a player has to hand for a recipe: in their inventory, and already in the
// station's `slots`.
export function haveForStation(player: Inventory, station: Inventory, match: Match, slots: readonly number[]): number {
  return countMatching(player, match) + countIn(station, slots, (held) => matches(match, held))
}
