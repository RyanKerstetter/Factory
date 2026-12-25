import { TPS } from '../core/constants.ts'
import { fieldsOf, numberField, onlyFields, secondsField, textField, wholeField, type Fail } from '../core/data-check.ts'
import { countIn, fitsIn, putIn, takeFromSlot, takeIn, type Inventory } from '../items/inventory.ts'
import type { FireKind } from '../buildings/buildings.ts'
import type { ItemData } from '../items/item-data.ts'
import { getItem, itemFromKey, itemId, ITEMS, matches, matchesOf, matchName, type ItemId, type Match } from '../items/items.ts'
import { machineEntry, machineFail, machineList, type MachineEntry } from './machine-data.ts'
import { hashInts } from '../core/rng.ts'
import { meltRecipe } from './crucible.ts'

// The campfire (and the oven and the kiln), the barrel, the drying rack and stacks of bricks: what they do each tick, in
// the simulation (so the same everywhere).

// ---- heat

// Heat goes from 0 to HEAT_MAX. A lit campfire climbs HEAT_RISE a tick towards the heat its fuel can reach (`fuel.heat`
// in items.json: charcoal burns hotter than wood), and falls HEAT_FALL a tick when it is out or burning something
// cooler. Barrels and drying racks take heat from a campfire beside them (all of it), or one tile further (half). From
// a fire in their own chunk they take it every tick; from one over a chunk's edge (`border`), the server works it out
// every BORDER_HEAT_EVERY ticks and sends it, rounded down to BORDER_HEAT_STEP, when it changes (a page may not have the
// other chunk to work it out from).
export const HEAT_MAX = 1000
const HEAT_RISE = 2
const HEAT_FALL = 1
export const BORDER_HEAT_STEP = 25
export const BORDER_HEAT_EVERY = 10

// What a building beside a fire gets of its heat, by how far it is (in tiles, the larger of across and down).
export function heatFrom(fireHeat: number, distance: number): number {
  if (distance <= 1) return fireHeat
  if (distance === 2) return Math.floor(fireHeat / 2)
  return 0
}

// ---- the campfire, and the oven

// What a fire cooks, from data/machines.json: the campfire's list is "fire"; the oven is a station of its own, "oven",
// `{ "speed": 2, "includes": ["fire"], "recipes": [...] }`: its own recipes and everything a campfire cooks besides. The
// kiln is one too, "kiln", which includes "bricks" (the firing of bricks). As with the work stations (see stations.ts),
// a fire's own recipes take their own `seconds`, and those it includes take theirs ÷ its `speed` (the campfire and a
// stack of bricks are speed 1). One `input` at a time in its cook slot becomes `into`, once the fire is at least
// `heat`, taking `ticks` at that heat (quicker the hotter it is); `inputCount` (`need`) of the input at a time, if more
// than one (two logs for a charcoal), waiting until that many are in. `oven`: an oven's own (only an oven cooks it). `smoke`: it makes nothing, but
// burns away into smoke (leaves), and the fire smokes while it cooks (see `isSmoking`: it calms angry bees). What
// needs more heat than logs give (the kiln's firing) needs charcoal. `intoData`: what what it makes carries (the molten
// metal in a crucible the kiln melts: see `meltRecipe` in crucible.ts).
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

// What a fire of a kind cooks (an oven its own recipes first, then the campfire's; a kiln its own; a bronze heater
// nothing: it only heats).
export function fireRecipes(kind: FireKind): readonly FireRecipe[] {
  return kind === 'oven' ? OVEN_RECIPES : kind === 'kiln' ? KILN_RECIPES : kind === 'heater' ? [] : CAMPFIRE_RECIPES
}

// What a fire of a kind cooks an item (carrying `data`, or plain) into, if it can: a plain one by its recipes; a crucible
// holding something, only in a kiln, if it is a mix that melts (see crucible.ts).
export function cookingOf(item: ItemId, kind: FireKind, data?: ItemData): FireRecipe | undefined {
  if (data) return kind === 'kiln' ? meltRecipe({ item, data }) : undefined
  return fireRecipes(kind).find((recipe) => recipe.input === item)
}

// Its slots: fuel; something to cook; what it has cooked; the charcoal its logs leave.
export const CAMPFIRE_FUEL = 0
export const CAMPFIRE_COOK = 1
export const CAMPFIRE_COOKED = 2
export const CAMPFIRE_CHARCOAL = 3
export const CAMPFIRE_SLOTS = 4
// Each log burnt leaves charcoal one time in CHARCOAL_ODDS.
const CHARCOAL_ODDS = 4
const LOG = itemId('oak-log')
const CHARCOAL = itemId('charcoal')
// How long a fuel burns, by the heat it burns at: a fire keeps only the heat of what it is burning (`target`), so that is
// how its flame tells how much is left (see `burnFraction`). Two fuels that burn at one heat count as the longer-burning.
const BURN_TICKS = new Map<number, number>()
for (const item of ITEMS) if (item.fuel) BURN_TICKS.set(item.fuel.heat, Math.max(BURN_TICKS.get(item.fuel.heat) ?? 0, item.fuel.ticks))

// How many times as long as in a campfire fuel lasts in a fire of a kind: in a bronze heater, its `fuelLasts`
// ("heater" in data/machines.json); in every other fire, as long.
export const HEATER_FUEL_LASTS: number = (() => {
  const fail = machineFail('heater')
  const raw = fieldsOf(machineEntry('heater') ?? { fuelLasts: 1 }, 'it', fail)
  onlyFields(raw, ['fuelLasts'], fail)
  const lasts = numberField(raw, 'fuelLasts', fail, 0, 1)
  return lasts > 0 ? lasts : fail('"fuelLasts" must be above 0')
})()
export function fuelLasts(kind: FireKind): number {
  return kind === 'heater' ? HEATER_FUEL_LASTS : 1
}

export type Campfire = {
  id: number
  kind: FireKind
  inv: Inventory
  // Whether it is alight; the ticks left of what it is burning, and the heat that can reach; its heat now; how far it
  // is through cooking (in heat-ticks); how many logs it has burnt (for picking which leave charcoal).
  lit: number
  burn: number
  target: number
  heat: number
  cook: number
  burnt: number
}

// How much is left of what a campfire is burning, 1 when it has just caught to 0 when it is burnt out (each fuel burns
// at a heat of its own, so its target heat says which it is).
export function burnFraction(fire: Pick<Campfire, 'kind' | 'burn' | 'target'>): number {
  if (fire.burn <= 0) return 0
  const ticks = BURN_TICKS.get(fire.target)
  return ticks ? Math.min(1, fire.burn / Math.round(ticks * fuelLasts(fire.kind))) : 1
}

// Whether a fire is burning: alight, or put out with what it had already caught still burning away. Putting a fire out
// only stops it taking more fuel: what it is burning burns on to the end (keeping it hot), and lit again meanwhile, it
// takes no more until that is done.
export function isBurning(fire: Pick<Campfire, 'lit' | 'burn'>): boolean {
  return fire.lit !== 0 || fire.burn > 0
}

export function stepCampfire(fire: Campfire): void {
  if (fire.lit && fire.burn <= 0) {
    const fuel = fire.inv.slots[CAMPFIRE_FUEL]
    const def = fuel.count > 0 ? getItem(fuel.item) : undefined
    if (def?.fuel) {
      takeFromSlot(fire.inv, CAMPFIRE_FUEL, 1)
      fire.burn = Math.round(def.fuel.ticks * fuelLasts(fire.kind))
      fire.target = def.fuel.heat
      if (def.id === LOG) {
        fire.burnt++
        if (hashInts(fire.id, fire.burnt, 77) % CHARCOAL_ODDS === 0) putIn(fire.inv, CAMPFIRE_CHARCOAL, CHARCOAL, 1)
      }
    } else {
      fire.lit = 0
      fire.target = 0
    }
  }
  // What it caught burns on, put out or not; burnt out while put out, it has nothing to keep it hot.
  if (fire.burn > 0) {
    fire.burn--
    if (fire.burn === 0 && !fire.lit) fire.target = 0
  }
  const burning = isBurning(fire)
  if (burning && fire.heat < fire.target) fire.heat = Math.min(fire.target, fire.heat + HEAT_RISE)
  else if (fire.heat > (burning ? fire.target : 0)) fire.heat = Math.max(burning ? fire.target : 0, fire.heat - HEAT_FALL)

  // Cooking: the fire has to be hot enough, and the hotter it is the quicker it goes.
  const raw = fire.inv.slots[CAMPFIRE_COOK]
  const cooks = raw.count > 0 ? cookingOf(raw.item, fire.kind, raw.data) : undefined
  if (!cooks || raw.count < cooks.need || fire.heat < cooks.heat || (!cooks.smoke && !fitsIn(fire.inv, CAMPFIRE_COOKED, cooks.into, 1, cooks.intoData))) {
    if (!cooks) fire.cook = 0
    return
  }
  fire.cook += fire.heat
  if (fire.cook < cooks.heat * cooks.ticks) return
  fire.cook = 0
  takeFromSlot(fire.inv, CAMPFIRE_COOK, cooks.need)
  if (!cooks.smoke) putIn(fire.inv, CAMPFIRE_COOKED, cooks.into, 1, cooks.intoData)
}

// Whether a fire is smoking: hot enough to be cooking something that goes up in smoke (leaves). The same on the server
// (bees within BEES.smokeRadius of it calm down) and the page (it draws the smoke).
export function isSmoking(fire: Pick<Campfire, 'kind' | 'inv' | 'heat'>): boolean {
  const raw = fire.inv.slots[CAMPFIRE_COOK]
  const cooks = raw && raw.count > 0 ? cookingOf(raw.item, fire.kind, raw.data) : undefined
  return cooks !== undefined && cooks.smoke && fire.heat >= cooks.heat
}

// How far through cooking what is on it the fire is, 0 to 1.
export function cookFraction(fire: Campfire): number {
  const raw = fire.inv.slots[CAMPFIRE_COOK]
  const cooks = raw.count > 0 ? cookingOf(raw.item, fire.kind, raw.data) : undefined
  return cooks ? Math.min(1, fire.cook / (cooks.heat * cooks.ticks)) : 0
}

// ---- the drying rack

// Its slots: one thing drying; what it has dried.
export const RACK_INPUT = 0
export const RACK_OUTPUT = 1
export const RACK_SLOTS = 2

// What a drying rack dries, from data/machines.json ("rack"): one `input` at a time becomes `output`, taking `seconds`
// cold, and as fast again for every `heatDouble` of heat from a campfire beside it.
export type RackRecipe = { index: number; input: ItemId; output: ItemId; ticks: number; heatDouble: number }

// A barrel's recipes, from data/machines.json ("barrel"). The first whose ingredients are in it (its liquid, and at
// least one of each solid) is what it works on, once it has all it needs (and is sealed, if the recipe says so):
// - `sealed`: whether it has to be sealed (true unless it says false); `dry`: whether it needs no liquid in it at all;
// - `liquid`: the liquid it needs (by name: what a bucket item holds, see `bucket` in items.json), at least
//   `liquidMin` buckets of it (or `liquidUse`);
// - `solids`: how many of each solid it takes ("#tag" for any item with that tag); `perBucket`: as many of each for
//   every bucket of liquid in it; `liquidPerSolid`: instead, it works on every one of its (first) solid in it at once,
//   using this many buckets of the liquid for each (and not starting without enough for them all), and makes `count`
//   for each;
// - `heat`: how hot it has to be kept, by a campfire beside it;
// - what it makes: `output` (`count` of it) into its out slot; the liquid turned into `liquidInto`; `liquidUse` buckets
//   of the liquid used up; `liquidOut`: instead of an item, `count` buckets of this liquid, made from its solids alone
//   (only in a barrel with no other liquid in it, and room for them: meat into blood);
// - `seconds`: how long it takes.
export type BarrelRecipe = {
  // Its number: its place in the list plus one (0 is none: see `process`).
  number: number
  category: string
  liquid: number
  liquidMin: number
  liquidUse: number
  liquidInto: number
  liquidOut: number
  liquidPerSolid: number
  sealed: boolean
  dry: boolean
  solids: ReadonlyArray<readonly [Match, number]>
  perBucket: ReadonlyArray<readonly [Match, number]>
  heat: number
  output: ItemId
  count: number
  ticks: number
}

// The liquids: what the bucket items hold (see `bucket` in items.json), in the order they first come there, and then
// steam, which no bucket holds (only a boiler makes it, and pipes carry it: see steam.ts and pipes.ts). A barrel keeps
// its liquid as its number here (0 for none), and so does a pipe's network.
export const LIQUIDS: readonly string[] = ['', ...new Set(ITEMS.flatMap((item) => (item.bucket && item.bucket !== 'empty' ? [item.bucket] : []))), 'steam']
export const LIQUID_NONE = 0

// A building's tank of liquid (a building's `tanks`: see its record in sim/entity.ts; what is done with them is tanks.ts):
// - which liquid it keeps (its number in LIQUIDS): one of its own (a boiler's water), or ANY_LIQUID, whichever one a
//   bucket holds (not steam, which no bucket holds), kept as the building's `liquid` while there is any;
// - the field of the building its buckets are kept in (`field`); none for a well, which never runs dry (the server gives
//   the pipes drawing on it a bucket every WELL_PIPE_TICKS);
// - how many buckets it holds (`holds`);
// - which ways liquid goes in and out of it: piped in (`pipeIn`) or out (`pipeOut`), poured in from a bucket
//   (`pourIn`) or drawn out into an empty one (`drawOut`). Nothing touches a tank any other way: no pipe takes a
//   boiler's water back out, or a loom's steam.
export const ANY_LIQUID = -1
export type Tank = {
  liquid: number
  field?: 'water' | 'steam' | 'amount'
  holds: number
  pipeIn: boolean
  pipeOut: boolean
  pourIn: boolean
  drawOut: boolean
}
type Ways = Partial<Pick<Tank, 'pipeIn' | 'pipeOut' | 'pourIn' | 'drawOut'>>
export function tankFor(liquid: number, field: Tank['field'], holds: number, ways: Ways): Tank {
  return {
    liquid,
    ...(field ? { field } : {}),
    holds,
    pipeIn: ways.pipeIn === true,
    pipeOut: ways.pipeOut === true,
    pourIn: ways.pourIn === true,
    drawOut: ways.drawOut === true,
  }
}
export const LIQUID_WATER = LIQUIDS.indexOf('water')
export const LIQUID_TANNIN = LIQUIDS.indexOf('tannin')
export const LIQUID_STEAM = LIQUIDS.indexOf('steam')

// The bucket that holds a liquid, and the liquid a bucket holds (0 for an empty one, or anything else).
export function bucketFor(liquid: number): ItemId {
  return ITEMS.find((item) => item.bucket === LIQUIDS[liquid])?.id ?? 0
}
export function liquidIn(item: ItemId): number {
  const bucket = getItem(item).bucket
  return bucket && bucket !== 'empty' ? LIQUIDS.indexOf(bucket) : 0
}

// A list of fire recipes, numbered on from `first` (so the campfire's and the oven's own never share a number).
function fireList(list: unknown[], station: MachineEntry, first: number, oven: boolean): FireRecipe[] {
  return list.map((entry, i) => {
    const fail = machineFail(station, `recipe ${i + 1}`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, ['input', 'inputCount', 'output', 'smoke', 'heat', 'seconds'], fail)
    const smoke = raw.smoke === true
    if (smoke && raw.output !== undefined) fail('a "smoke" recipe makes nothing: no "output"')
    return {
      index: first + i,
      input: itemFromKey(raw.input, fail),
      need: wholeField(raw, 'inputCount', fail, 1, 1),
      into: smoke ? 0 : itemFromKey(raw.output, fail),
      heat: wholeField(raw, 'heat', fail),
      ticks: secondsField(raw, 'seconds', fail),
      oven,
      smoke,
    }
  })
}
const CAMPFIRE_RECIPES: readonly FireRecipe[] = fireList(machineList('fire'), 'fire', 0, false)
// A fire that is a station of its own (the oven, the kiln): its own recipes, numbered on from `first`, and all it cooks.
// It can include "fire" (everything a campfire cooks) and "bricks" (the firing of bricks, as one recipe: an unfired brick
// into a brick, at its heat; see "stacks of bricks" below), each taking its `seconds` ÷ the fire's `speed` (1 if left out).
function fireStation(name: 'oven' | 'kiln', first: number): { own: FireRecipe[]; all: FireRecipe[] } {
  const fail = machineFail(name)
  const raw = fieldsOf(machineEntry(name) ?? { recipes: [] }, 'it', fail)
  onlyFields(raw, ['speed', 'includes', 'recipes'], fail)
  const speed = numberField(raw, 'speed', fail, 0, 1)
  if (speed <= 0) fail('"speed" must be above 0')
  const includes = (raw.includes ?? []) as unknown[]
  if (!Array.isArray(includes) || !includes.every((one) => one === 'fire' || one === 'bricks'))
    fail('"includes" can only name "fire" and "bricks", or be left out')
  if (!Array.isArray(raw.recipes)) fail('"recipes" must be a list of recipes')
  const own = fireList(raw.recipes as unknown[], name, first, name === 'oven')
  // Its own first, then those it includes that it has no recipe of its own for.
  const included: FireRecipe[] = []
  if (includes.includes('fire')) included.push(...CAMPFIRE_RECIPES)
  if (includes.includes('bricks')) included.push(BRICKS_RECIPE)
  const quicker = included
    .filter((recipe) => !own.some((mine) => mine.input === recipe.input))
    .map((recipe) => ({ ...recipe, ticks: Math.max(1, Math.round(recipe.ticks / speed)) }))
  return { own, all: [...own, ...quicker] }
}

export const RACK_RECIPES: readonly RackRecipe[] = machineList('rack').map((entry, index) => {
  const fail = machineFail('rack', `recipe ${index + 1}`)
  const raw = fieldsOf(entry, 'it', fail)
  onlyFields(raw, ['input', 'output', 'seconds', 'heatDouble'], fail)
  return {
    index,
    input: itemFromKey(raw.input, fail),
    output: itemFromKey(raw.output, fail),
    ticks: secondsField(raw, 'seconds', fail),
    heatDouble: wholeField(raw, 'heatDouble', fail, 1, 100),
  }
})

const BARREL_FIELDS = [
  'category',
  'liquid',
  'liquidMin',
  'liquidUse',
  'liquidInto',
  'liquidOut',
  'liquidPerSolid',
  'sealed',
  'dry',
  'solids',
  'perBucket',
  'heat',
  'output',
  'count',
  'seconds',
]

export const BARREL_RECIPES: readonly BarrelRecipe[] = machineList('barrel').map((entry, index): BarrelRecipe => {
  const fail = machineFail('barrel', `recipe ${index + 1}`)
  const raw = fieldsOf(entry, 'it', fail)
  onlyFields(raw, BARREL_FIELDS, fail)
  const liquidUse = wholeField(raw, 'liquidUse', fail, 0, 0)
  const recipe: BarrelRecipe = {
    number: index + 1,
    category: textField(raw, 'category', fail, 'Sealed'),
    liquid: liquidOf(raw.liquid, fail),
    liquidMin: wholeField(raw, 'liquidMin', fail, 1, Math.max(1, liquidUse)),
    liquidUse,
    liquidInto: liquidOf(raw.liquidInto, fail),
    liquidOut: liquidOf(raw.liquidOut, fail),
    liquidPerSolid: wholeField(raw, 'liquidPerSolid', fail, 0, 0),
    sealed: raw.sealed !== false,
    dry: raw.dry === true,
    solids: matchesOf(raw.solids, fail),
    perBucket: matchesOf(raw.perBucket, fail),
    heat: wholeField(raw, 'heat', fail, 0, 0),
    output: raw.output === undefined ? 0 : itemFromKey(raw.output, fail),
    count: wholeField(raw, 'count', fail, 1, 1),
    ticks: secondsField(raw, 'seconds', fail),
  }
  if (recipe.liquid === 0 && (recipe.perBucket.length > 0 || recipe.liquidInto || recipe.liquidUse)) fail('only a recipe with a "liquid" can use buckets of it')
  if (recipe.liquid === 0 && recipe.solids.length === 0) fail('it needs something to work on')
  if (recipe.liquidPerSolid > 0 && (recipe.liquid === 0 || recipe.solids.length === 0)) fail('"liquidPerSolid" needs a "liquid" and a solid')
  if (recipe.dry && recipe.liquid !== 0) fail('a "dry" recipe cannot need a liquid')
  if (recipe.liquidOut && (recipe.liquid !== 0 || recipe.output || recipe.dry))
    fail('a "liquidOut" recipe makes its liquid from solids alone: no "liquid", "output" or "dry"')
  return recipe
})

// ---- stacks of bricks

// Unfired bricks put down stack up on their tile, in one slot, up to `most` (a right click with another adds it), and
// fire into bricks beside a fire at least `heat` hot (more than logs give: a campfire, an oven or a kiln on charcoal,
// on any of the eight tiles round it): in `seconds`, beside any of them alike. The whole stack fires at once, and a brick added
// starts it over; with no such fire beside it, it waits, keeping how far it had got. From data/machines.json
// ("bricks").
export const BRICKS_SLOT = 0
export const BRICKS_SLOTS = 1
export type BrickFiring = { input: ItemId; output: ItemId; ticks: number; most: number; heat: number }
export const BRICK_FIRING: BrickFiring = (() => {
  const fail = machineFail('bricks')
  const raw = fieldsOf(machineEntry('bricks'), 'it', fail)
  onlyFields(raw, ['input', 'output', 'seconds', 'most', 'heat'], fail)
  return {
    input: itemFromKey(raw.input, fail),
    output: itemFromKey(raw.output, fail),
    ticks: secondsField(raw, 'seconds', fail),
    most: wholeField(raw, 'most', fail, 1),
    heat: wholeField(raw, 'heat', fail, 1),
  }
})()

// `speed`: how fast it fires now (0: not at all; 1 beside a fire hot enough), from the fires in its own
// chunk each tick, or over a chunk's edge (`border`, which the server sends).
export type Bricks = { inv: Inventory; progress: number; speed: number }

// The firing of bricks as a fire's recipe, for a fire that includes "bricks" (the kiln): numbered after every fire's own.
const BRICKS_RECIPE: FireRecipe = {
  index: 1_000,
  input: BRICK_FIRING.input,
  need: 1,
  into: BRICK_FIRING.output,
  heat: BRICK_FIRING.heat,
  ticks: BRICK_FIRING.ticks,
  oven: false,
  smoke: false,
}
const OVEN = fireStation('oven', CAMPFIRE_RECIPES.length)
const OVEN_RECIPES: readonly FireRecipe[] = OVEN.all
const KILN_RECIPES: readonly FireRecipe[] = fireStation('kiln', CAMPFIRE_RECIPES.length + OVEN.own.length).all

// How fast a fire this far away (in tiles, the larger of across and down) fires bricks: only beside them, and only
// while it is hot enough.
export function firingSpeed(fire: Pick<Campfire, 'heat'>, distance: number): number {
  return distance > 1 || fire.heat < BRICK_FIRING.heat ? 0 : 1
}

// Why a stack of bricks will not take an item put on it (a right click holding it), or undefined if it will: only
// unfired bricks, on unfired bricks, up to `most`.
export function bricksRefusal(stack: Pick<Bricks, 'inv'>, item: ItemId): 'notUnfiredBrick' | 'bricksFired' | 'stackFull' | undefined {
  if (item !== BRICK_FIRING.input) return 'notUnfiredBrick'
  const slot = stack.inv.slots[BRICKS_SLOT]
  if (slot.count > 0 && slot.item !== BRICK_FIRING.input) return 'bricksFired'
  return slot.count >= BRICK_FIRING.most ? 'stackFull' : undefined
}

// Whether a stack of bricks has fired.
export function bricksFired(stack: Pick<Bricks, 'inv'>): boolean {
  const slot = stack.inv.slots[BRICKS_SLOT]
  return slot.count > 0 && slot.item === BRICK_FIRING.output
}

export function stepBricks(stack: Bricks): void {
  const slot = stack.inv.slots[BRICKS_SLOT]
  if (slot.count === 0 || slot.item !== BRICK_FIRING.input) {
    stack.progress = 0
    return
  }
  stack.progress += stack.speed
  if (stack.progress < BRICK_FIRING.ticks) return
  stack.progress = 0
  slot.item = BRICK_FIRING.output
}

// A liquid by its name (0 for none), failing for one no bucket holds.
function liquidOf(name: unknown, fail: Fail): number {
  if (name === undefined) return 0
  const found = LIQUIDS.indexOf(name as string)
  return found > 0 ? found : fail(`there is no liquid "${String(name)}" (a liquid is what a bucket item holds)`)
}

// A number of ticks as seconds for the player: to at most two decimals (1.33, 2, 0.8).
export function secondsText(ticks: number): string {
  return `${Math.round((ticks / TPS) * 100) / 100}`
}

// How a barrel recipe goes, for the player, in a few words: whether it works on everything in the barrel at once (one
// timer for the whole lot, `batch`) or makes one at a time (a timer each), and how often.
export function barrelHow(recipe: BarrelRecipe): { batch: boolean; text: string } {
  const batch = recipe.liquidPerSolid > 0 || recipe.liquidInto > 0
  return { batch, text: `${batch ? 'All' : '1'} every ${secondsText(recipe.ticks)} seconds` }
}

export type Rack = { inv: Inventory; progress: number; heat: number }

// The recipe a rack dries an item with.
export function rackRecipe(item: ItemId): RackRecipe | undefined {
  return RACK_RECIPES.find((recipe) => recipe.input === item)
}

// Why a rack will not take an item hung on it (a right click holding it), or undefined if it will: it takes one thing
// that dries (a hide) at a time, only while nothing is on it, drying or dried.
export function rackRefusal(rack: Rack, item: ItemId): 'notDryable' | 'rackFull' | undefined {
  if (!rackRecipe(item)) return 'notDryable'
  return rack.inv.slots[RACK_INPUT].count > 0 || rack.inv.slots[RACK_OUTPUT].count > 0 ? 'rackFull' : undefined
}

export function stepRack(rack: Rack): void {
  const hide = rack.inv.slots[RACK_INPUT]
  const recipe = hide.count > 0 ? rackRecipe(hide.item) : undefined
  if (!recipe || !fitsIn(rack.inv, RACK_OUTPUT, recipe.output)) {
    rack.progress = 0
    return
  }
  rack.progress += 100 + Math.floor((rack.heat * 100) / recipe.heatDouble)
  if (rack.progress < 100 * recipe.ticks) return
  rack.progress = 0
  takeFromSlot(rack.inv, RACK_INPUT, 1)
  putIn(rack.inv, RACK_OUTPUT, recipe.output, 1)
}

// ---- the barrel

// It holds up to BARREL_CAPACITY buckets of one liquid, and solids in one slot, with another for what it makes.
export const BARREL_SOLIDS: readonly number[] = [0]
export const BARREL_OUTPUT = 1
export const BARREL_SLOTS = 2
export const BARREL_CAPACITY = 8

// `process` is the recipe it is working on, plus one (0 for none).
export type Barrel = { inv: Inventory; liquid: number; amount: number; sealed: number; process: number; progress: number; heat: number }

function solidsOf(barrel: Barrel, match: Match): number {
  return countIn(barrel.inv, BARREL_SOLIDS, (item) => matches(match, item))
}

// What a barrel would be working on (the recipe), whether it is (`ready`), and if not, why not, in words for its panel
// (`reason`; left empty with `words` false, as each tick of the simulation asks).
export function barrelPlan(barrel: Barrel, words = true): { recipe?: BarrelRecipe; ready: boolean; reason: string } {
  const say = (text: () => string): string => (words ? text() : '')
  const recipe = BARREL_RECIPES.find(
    (candidate) =>
      (candidate.liquid === 0 || (barrel.liquid === candidate.liquid && barrel.amount > 0)) &&
      (!candidate.dry || barrel.amount === 0) &&
      (!candidate.liquidOut || barrel.amount === 0 || barrel.liquid === candidate.liquidOut) &&
      [...candidate.solids, ...candidate.perBucket].every(([match]) => solidsOf(barrel, match) > 0),
  )
  if (!recipe) return { ready: false, reason: say(() => 'Nothing to work on: see the recipes at the side.') }
  const notStarted = (why: () => string): { recipe: BarrelRecipe; ready: boolean; reason: string } => ({
    recipe,
    ready: false,
    reason: say(() => `Not started: ${why()}`),
  })
  const lots = batchOf(barrel, recipe)
  if (recipe.liquidPerSolid > 0) {
    if (barrel.amount < lots * recipe.liquidPerSolid)
      return notStarted(() => `${lots} need ${lots * recipe.liquidPerSolid} buckets of ${LIQUIDS[recipe.liquid]}.`)
  } else if (recipe.liquid && barrel.amount < recipe.liquidMin) {
    return notStarted(() => `it needs ${recipe.liquidMin} buckets of ${LIQUIDS[recipe.liquid]} (${barrel.amount} in).`)
  }
  for (const [match, need] of recipe.solids) {
    const have = solidsOf(barrel, match)
    if (have < need) return notStarted(() => `it needs ${need} ${matchName(match, need > 1)} (${have} in).`)
  }
  for (const [match, per] of recipe.perBucket) {
    const have = solidsOf(barrel, match)
    const need = per * barrel.amount
    if (have < need) return notStarted(() => `${barrel.amount} buckets of ${LIQUIDS[recipe.liquid]} need ${need} ${matchName(match, need > 1)} (${have} in).`)
  }
  // Room for all it makes: `count` for each lot it works on.
  if (recipe.output && !fitsIn(barrel.inv, BARREL_OUTPUT, recipe.output, recipe.count * lots)) return notStarted(() => 'take out what it made first.')
  if (recipe.liquidOut && barrel.amount + recipe.count > BARREL_CAPACITY)
    return notStarted(() => `it is full of ${LIQUIDS[recipe.liquidOut]}: draw some off first.`)
  if (recipe.sealed && !barrel.sealed) return notStarted(() => 'seal the barrel to start.')
  if (barrel.heat < recipe.heat)
    return { recipe, ready: false, reason: say(() => `Not hot enough: put it beside a lit campfire (heat ${barrel.heat}/${recipe.heat}).`) }
  return {
    recipe,
    ready: true,
    reason: say(() => `Making ${recipe.output ? getItem(recipe.output).name.toLowerCase() : LIQUIDS[recipe.liquidOut || recipe.liquidInto]}…`),
  }
}

// How many lots a `liquidPerSolid` recipe works on at once: every one of its first solid in the barrel.
function batchOf(barrel: Barrel, recipe: BarrelRecipe): number {
  return recipe.liquidPerSolid > 0 ? Math.floor(solidsOf(barrel, recipe.solids[0][0]) / recipe.solids[0][1]) : 1
}

// What a barrel is working on, as a number: its recipe's (plus one; 0 for none), and, for a recipe that works on all of
// a solid at once, how many lots (so putting more in starts it again).
function processCode(barrel: Barrel, recipe: BarrelRecipe | undefined): number {
  return recipe ? recipe.number + 1000 * (recipe.liquidPerSolid > 0 ? batchOf(barrel, recipe) : 0) : 0
}

export function stepBarrel(barrel: Barrel): void {
  const plan = barrelPlan(barrel, false)
  const code = processCode(barrel, plan.recipe)
  if (barrel.process !== code) {
    barrel.process = code
    barrel.progress = 0
  }
  if (!plan.ready || !plan.recipe) return
  const recipe = plan.recipe
  barrel.progress++
  if (barrel.progress < recipe.ticks) return
  barrel.progress = 0
  const lots = batchOf(barrel, recipe)
  for (const [match, need] of recipe.solids) takeIn(barrel.inv, BARREL_SOLIDS, (item) => matches(match, item), need * lots)
  for (const [match, per] of recipe.perBucket) takeIn(barrel.inv, BARREL_SOLIDS, (item) => matches(match, item), per * barrel.amount)
  if (recipe.output) putIn(barrel.inv, BARREL_OUTPUT, recipe.output, recipe.count * lots)
  if (recipe.liquidInto) barrel.liquid = recipe.liquidInto
  if (recipe.liquidOut) {
    barrel.liquid = recipe.liquidOut
    barrel.amount = Math.min(BARREL_CAPACITY, barrel.amount + recipe.count * lots)
  }
  const used = recipe.liquidPerSolid > 0 ? recipe.liquidPerSolid * lots : recipe.liquidUse
  if (used) {
    barrel.amount = Math.max(0, barrel.amount - used)
    if (barrel.amount === 0) barrel.liquid = LIQUID_NONE
  }
}

export function barrelFraction(barrel: Barrel): number {
  const recipe = BARREL_RECIPES[(barrel.process % 1000) - 1]
  return recipe ? Math.min(1, barrel.progress / recipe.ticks) : 0
}
