import stationsData from '../../../../data/stations.json' with { type: 'json' }
import { STACK_SIZE } from '../core/constants.ts'
import { failIn, fieldsOf, onlyFields, secondsField, textField, wholeField, type Fail, type Fields } from '../core/data-check.ts'
import { cloneInventory, countIn, fitsIn, inventoryTotals, putIn, setSlot, takeIn, type Inventory } from '../items/inventory.ts'
import { getItem, itemFromKey, ITEMS, matches, matchesOf, stackLimit, TOOL_KINDS, type Match, type ToolKind } from '../items/items.ts'
import { ALTAR_RECIPES } from './altar.ts'
import { LIQUID_NONE, LIQUID_STEAM, LIQUIDS } from './machines.ts'
import { PLAYER_CRAFT_SPEED, RECIPES } from './recipes.ts'
import { type ItemId } from '../core/item-id.ts'

// Work stations, from data/stations.json: the stump and the oak workbench, which work the same way (and are the same
// kind of building in the simulation: see entity.ts). Each has a slot for a tool, slots for what it works from, and one
// for what comes out (STATION_LAYOUT). The player picks a recipe and presses Craft: enough for one more (or five, or
// all) goes in from their inventory, and the tool the recipe needs goes into the tool slot (taking the place of any
// other tool there, which goes back to the player); then it makes the recipe every `seconds`, again and again for as
// long as what is in it is enough, whether anyone stays at it or not.
// A tool is not used up, and a full bucket (a bucket of honey) is only emptied: the empty bucket is left where it was
// (see `stationMake`).
//
// The disassembly table works the same way, but each of its recipes takes one thing apart into several (`products`),
// which come out into its four output slots.
//
// A new station is a kind here (STATION_KINDS, STATION_LAYOUT), its recipes in stations.json, and a building that is
// one (see BUILDINGS and entity.ts).
export const STATION_KINDS = ['stump', 'oak-workbench', 'carpenter', 'pottery', 'anvil', 'alchemy-table', 'disassembly-table'] as const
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
  // What it makes, and how many. One that takes something apart (the disassembly table's) makes `products` instead,
  // each of several things (into the output slots), and its `output` is what it takes apart (one: its only input),
  // which names it and is its picture in the book.
  output: ItemId
  count: number
  products?: ReadonlyArray<readonly [ItemId, number]>
  // How long one takes, in ticks.
  ticks: number
  // How far up the stations it first comes: 0 made by hand, then one more for each station that includes another (the
  // stump 1, the oak workbench 2). A station's book shows what it has from the smaller stations first, and what is new
  // at it last.
  level: number
}

// Which slot of each station is which: its tool slot (the alchemy table and the disassembly table have none: none of
// their recipes takes a tool), the slots it works from (four, shown two by two: room for a breakfast sandwich's four
// things; the disassembly table's one), the one what it makes goes to (`output`), and every slot what it makes goes
// to (`outputs`: that one, or the disassembly table's four). (The numbers are as they are so saves from when they had
// fewer input slots still load: the new ones came at the end.)
export type StationLayout = { tool?: number; inputs: readonly number[]; output: number; outputs: readonly number[]; slots: number }
export const STATION_LAYOUT: Readonly<Record<StationKind, StationLayout>> = {
  stump: { tool: 0, inputs: [1, 3, 4, 5], output: 2, outputs: [2], slots: 6 },
  'oak-workbench': { tool: 4, inputs: [0, 1, 2, 5], output: 3, outputs: [3], slots: 6 },
  carpenter: { tool: 0, inputs: [1, 2, 3, 4], output: 5, outputs: [5], slots: 6 },
  pottery: { tool: 0, inputs: [1, 2, 3, 4], output: 5, outputs: [5], slots: 6 },
  anvil: { tool: 0, inputs: [1, 2, 3, 4], output: 5, outputs: [5], slots: 6 },
  'alchemy-table': { inputs: [0, 1, 2, 3], output: 4, outputs: [4], slots: 5 },
  'disassembly-table': { inputs: [0], output: 1, outputs: [1, 2, 3, 4], slots: 5 },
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
// (what is made by hand, see recipes.ts), and the oak workbench includes the stump (and so the player's too). Includes
// can chain, but not go round in a circle. The carpenter's bench includes nothing: it makes what is built of planks and
// stone (fences, walls, doors, floors) and furniture, and those are made nowhere else; the pottery station includes
// nothing either: it shapes clay (unfired bricks, fire clay, unfired crucibles); nor does the anvil, which works metal.
//
// `tool` (a station's own, beside its recipes) is a tool every one of its recipes needs, besides any a recipe names
// itself: the anvil's hammer. A recipe with `"tool": false` needs none, the station's own or any other (the hammer
// itself, made at the anvil).
//
// `speed` is how quick a station is at what it gets from others: a recipe it declares itself takes its own `seconds`,
// but one it includes takes `seconds` × the speed of the station that declared it ÷ its own speed. The player is 1, the
// stump 2 and the oak workbench 3, so a stump recipe of 3 s takes 2 s at the oak workbench, and a hand recipe of 6 s
// takes 3 s at the stump and 2 s at the oak workbench.
type Includable = StationKind | 'player'
function parseStations(data: unknown): Record<StationKind, StationRecipe[]> {
  if (typeof data !== 'object' || data === null) throw new Error('data/stations.json must be an object of stations.')
  const own = Object.fromEntries(STATION_KINDS.map((kind) => [kind, []])) as unknown as Record<StationKind, StationRecipe[]>
  const includes = Object.fromEntries(STATION_KINDS.map((kind) => [kind, []])) as unknown as Record<StationKind, Includable[]>
  const speed = { player: PLAYER_CRAFT_SPEED, ...Object.fromEntries(STATION_KINDS.map((kind) => [kind, 1])) } as Record<Includable, number>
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
  const all = Object.fromEntries(STATION_KINDS.map((kind) => [kind, resolve(kind, [])])) as Record<StationKind, StationRecipe[]>
  const table = all['disassembly-table']
  for (const recipe of takenApart(all, table)) table.push({ ...recipe, number: table.length + 1 })
  for (const kind of STATION_KINDS) {
    for (const recipe of all[kind]) {
      const problem = whyNeverMade(kind, recipe)
      if (problem) throw new Error(`data/stations.json, ${kind}: its recipe for ${getItem(recipe.output).key} ${problem}`)
    }
  }
  return all
}

// Why a station could never make a recipe, for what fits in its slots: it makes more of a thing at once than an output
// slot holds, or takes more than all its input slots do. (Undefined: it can.)
export function whyNeverMade(kind: StationKind, recipe: StationRecipe): string | undefined {
  const holds = (match: Match): number => Math.max(...ITEMS.filter((item) => matches(match, item.id)).map((item) => stackLimit(item.id, STACK_SIZE)))
  const tooMany = stationProducts(recipe).find(([item, count]) => count > holds(item))
  if (tooMany) return `makes ${tooMany[1]} ${getItem(tooMany[0]).key} at once, and a slot holds ${holds(tooMany[0])}`
  const room = STATION_LAYOUT[kind].inputs.length
  const slots = recipe.inputs.reduce((sum, [match, need]) => sum + Math.ceil(need / holds(match)), 0)
  return slots > room ? `takes ${slots} slots of things, and it has ${room}` : undefined
}

// The disassembly table's recipes besides its own in the data: every weapon and piece of armour made one at a time
// (not ammunition, made in batches: one taken apart would give more than it took) taken apart for half of each item
// that made it, rounded up. What made it is what first makes it at a station (the table's `own` aside), or else at
// the altar, with what goes on the altar itself; not a liquid it took, nor "any of a kind" ("#cooked meat").
function takenApart(stations: Readonly<Record<StationKind, readonly StationRecipe[]>>, own: readonly StationRecipe[]): StationRecipe[] {
  const made = new Map<ItemId, { inputs: ReadonlyArray<readonly [Match, number]>; ticks: number }>()
  for (const kind of STATION_KINDS) {
    if (kind === 'disassembly-table') continue
    for (const recipe of stations[kind]) {
      if (!made.has(recipe.output)) made.set(recipe.output, { inputs: recipe.count === 1 ? recipe.inputs : [], ticks: recipe.ticks })
    }
  }
  for (const ritual of ALTAR_RECIPES) {
    if (made.has(ritual.output) || ritual.count !== 1) continue
    made.set(ritual.output, {
      inputs: [...ritual.inputs, ...(ritual.onAltar ? [[ritual.onAltar.item, ritual.onAltar.count] as const] : [])],
      ticks: ritual.ticks,
    })
  }
  const room = STATION_LAYOUT['disassembly-table'].outputs.length
  const recipes: StationRecipe[] = []
  for (const [item, { inputs, ticks }] of made) {
    const def = getItem(item)
    if ((def.category !== 'weapon' && def.category !== 'armor') || def.tags.includes('ammo') || own.some((recipe) => recipe.output === item)) continue
    const products = inputs.flatMap(([match, need]) => (typeof match === 'number' ? [[match, Math.ceil(need / 2)] as const] : []))
    if (products.length === 0) continue
    if (products.length > room) throw new Error(`data: ${def.key} is made of more kinds of thing than the disassembly table has output slots`)
    recipes.push({
      number: 0,
      category: def.category === 'armor' ? 'Armour' : 'Weapons',
      inputs: [[item, 1]],
      output: item,
      count: 1,
      products,
      ticks,
      level: 0,
    })
  }
  return recipes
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
  onlyFields(raw, ['category', 'tool', 'tier', 'inputs', 'liquid', 'output', 'count', 'products', 'seconds'], fail)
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
  // One that takes something apart: one of one thing in, and what it gives (each kind into an output slot).
  const apart = raw.products !== undefined
  if (apart && (raw.output !== undefined || raw.count !== undefined)) fail('a recipe makes an "output", or "products" (taking something apart), not both')
  if (apart && (inputs.length !== 1 || typeof inputs[0][0] !== 'number' || inputs[0][1] !== 1)) fail('one that takes something apart takes one of one thing')
  const products = apart ? (matchesOf(raw.products, (problem) => fail(`"products": ${problem}`)) as Array<readonly [ItemId, number]>) : undefined
  if (products?.some(([match]) => typeof match !== 'number')) fail('"products" are items, not "any of a kind"')
  const outputs = STATION_LAYOUT[station].outputs.length
  if (products && (products.length === 0 || products.length > outputs)) fail(`"products" must be 1 to ${outputs} kinds of thing (a ${station}'s output slots)`)
  return {
    number: index + 1,
    category: textField(raw, 'category', fail, 'Recipes'),
    ...(tool !== undefined ? { tool } : {}),
    ...(tier !== undefined && tier > 1 ? { tier } : {}),
    inputs,
    ...(liquid !== LIQUID_NONE ? { liquid } : {}),
    output: products ? (inputs[0][0] as ItemId) : itemFromKey(raw.output, fail),
    count: products ? 1 : wholeField(raw, 'count', fail, 1, 1),
    ...(products ? { products } : {}),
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
// `slots`: the station's input slots (or a loom's).
export function oneKindEach(
  slots: readonly number[],
  station: Inventory,
  player: Inventory,
  inputs: ReadonlyArray<readonly [Match, number]>,
): Array<readonly [Match, number]> {
  return inputs.map(([match, need]) => {
    if (typeof match !== 'string') return [match, need] as const
    const there = slots.map((slot) => station.slots[slot]).find((slot) => slot && slot.count > 0 && slot.data === undefined && matches(match, slot.item))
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

// What a recipe makes: its `products` (one that takes something apart), or else its output.
export function stationProducts(recipe: StationRecipe): ReadonlyArray<readonly [ItemId, number]> {
  return recipe.products ?? [[recipe.output, recipe.count]]
}

// Puts what a recipe makes into a station's output slots, if all of it fits (else nothing): each kind whole into one
// slot, one with that in it already if it has room, or else an empty one. (`apply` false: only whether it would fit.)
function putProducts(kind: StationKind, inv: Inventory, recipe: StationRecipe, apply: boolean): boolean {
  const slots = STATION_LAYOUT[kind].outputs
  const trial = cloneInventory(inv)
  for (const [item, count] of stationProducts(recipe)) {
    const into =
      slots.find((index) => trial.slots[index].count > 0 && fitsIn(trial, index, item, count)) ?? slots.find((index) => fitsIn(trial, index, item, count))
    if (into === undefined) return false
    putIn(trial, into, item, count)
  }
  if (apply) for (const index of slots) setSlot(inv.slots[index], trial.slots[index].item, trial.slots[index].count, trial.slots[index].data)
  return true
}

// Whether all of what a recipe makes fits in a station's output slots now.
export function stationHasRoom(kind: StationKind, inv: Inventory, recipe: StationRecipe): boolean {
  return putProducts(kind, inv, recipe, false)
}

// Whether a station can make one of a recipe now: its tool, enough of each input, and room for what it makes.
export function stationCan(kind: StationKind, inv: Inventory, recipe: StationRecipe, tank?: StationTank): boolean {
  return (
    stationHasTool(kind, inv, recipe) &&
    tankHolds(tank, recipe) &&
    recipe.inputs.every(([item, need]) => stationHas(kind, inv, item) >= need) &&
    stationHasRoom(kind, inv, recipe)
  )
}

// Takes one recipe's inputs out of a station's input slots (and the bucket of liquid it takes out of its tank) and puts
// what it makes in its output slots (see `putProducts`). A full bucket (a tool) is emptied, not used up: the empty
// bucket is left in its slot.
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
  putProducts(kind, inv, recipe, true)
}

// A work station's numbers, as its step works on them (see StationEntity in sim/entity.ts): one with a tank (see
// STATION_TANKS) has what is in it as its `liquid` and `amount`.
export type Station = { kind: StationKind; inv: Inventory; recipe: number; progress: number; active: number; liquid?: number; amount?: number }

// A tick of a work station, in lockstep: set working by Craft (`active`), it makes the recipe picked again and again
// while what is in it is enough, whether anyone is there or not; out of what it takes, or of room for what it makes, or
// its tool taken out, it stops and starts over.
export function stepStation(station: Station): void {
  if (station.active === 0) return
  const recipe = STATION_RECIPES[station.kind][station.recipe - 1]
  const tank = STATION_TANKS[station.kind] ? (station as Station & StationTank) : undefined
  if (!recipe || !stationCan(station.kind, station.inv, recipe, tank)) {
    station.active = 0
    station.progress = 0
    return
  }
  station.progress++
  if (station.progress < recipe.ticks) return
  station.progress = 0
  stationMake(station.kind, station.inv, recipe, tank)
}

// The empty bucket, and whether an item is a full bucket that a recipe empties (a tool: not a liquid that is an item
// of its own).
const EMPTY_BUCKET: ItemId = ITEMS.find((item) => item.bucket === 'empty')?.id ?? 0
function emptiesToBucket(item: ItemId): boolean {
  const def = getItem(item)
  return EMPTY_BUCKET !== 0 && def.category === 'tool' && def.bucket !== undefined && def.bucket !== 'empty'
}

// Which slots of a station an item put in by hand goes to: a tool to the tool slot (one), at a station with one;
// anything else to the input slots (the stump only takes what one of its recipes works from); nothing goes into the
// output slot by hand.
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
