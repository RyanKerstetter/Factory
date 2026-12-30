import { TPS } from '../core/constants.ts'
import { fieldsOf, onlyFields, secondsField, wholeField } from '../core/data-check.ts'
import { fitsIn, putIn, takeFromSlot, type Inventory } from '../items/inventory.ts'
import { itemFromKey, matches, matchesOf, type Match } from '../items/items.ts'
import { machineFail, machineRecipes } from './machine-data.ts'
import { LIQUIDS } from './machines.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'

// The altar's rituals. An altar draws what a ritual takes from the pedestals round it (in the 5 × 5 square on it,
// ALTAR_REACH tiles each way) and the liquid it takes from the barrels there. The player picks a ritual at the altar
// and presses Craft: if everything is there, the server takes it all at once (so nothing can be taken back halfway) and
// writes down on the altar what came from where (its offerings), and the altar works through the ritual on its own,
// `seconds` long, putting what it makes in its slot at the end (a ritual only starts with room there for it: the same
// item, or nothing). When the burst at the end is over, the server starts the same ritual again, for as long as the
// pedestals and barrels round it hold what it takes and there is room on the altar. The server alone runs an altar (see
// the room's server-machines.ts). The offerings are only for showing it: the page draws each pedestal's item drawn in
// to the altar on a beam, one after another, then the liquid from each barrel, and the burst at the end (see
// ritual-effects.ts in the client).
//
// The rituals are data/recipes/altar.json: `inputs` (items, or "#tag" for any item with the tag), `liquids` (by
// name, as a bucket item holds it, and how many buckets), what it makes (`output`, `count`), and `seconds`; and what
// must be on the altar itself (`onAltar`: an item and how many, such as a lich core), in its own slot (ALTAR_CORE),
// apart from the slot what it makes goes in (0). That stays there through the ritual and is used up at its end; taking
// it out before then stops the ritual, and what it took goes back where it came from (see `stopRitual` in the room's
// rituals.ts). (Taking things apart is the disassembly table's: see stations.ts.)

export const ALTAR_REACH = 2
// The altar's own slot for what a ritual takes from the altar itself (a lich core); its slot 0 is what it makes.
export const ALTAR_CORE = 1
// How long the altar glows after a ritual (ticks), for the burst at its end.
export const ALTAR_GLOW_TICKS = Math.round(1.5 * TPS)

export type AltarRecipe = {
  // Its number: its place in the list plus one (what a `work` command at an altar names, and what an altar performing it
  // keeps; 0 is none).
  number: number
  inputs: ReadonlyArray<readonly [Match, number]>
  // Each liquid (its number in LIQUIDS) and how many buckets of it.
  liquids: ReadonlyArray<readonly [number, number]>
  // What it makes, and how many.
  output: ItemId
  count: number
  ticks: number
  onAltar?: { item: ItemId; count: number }
}

export const ALTAR_RECIPES: readonly AltarRecipe[] = machineRecipes('altar').map((entry, index): AltarRecipe => {
  const fail = machineFail('altar', `ritual ${index + 1}`)
  const raw = fieldsOf(entry, 'it', fail)
  onlyFields(raw, ['onAltar', 'inputs', 'liquids', 'output', 'count', 'seconds'], fail)
  const onAltarRaw = raw.onAltar === undefined ? undefined : fieldsOf(raw.onAltar, '"onAltar"', fail)
  const onAltarKeys = onAltarRaw ? Object.keys(onAltarRaw) : []
  if (onAltarRaw && onAltarKeys.length !== 1) fail('"onAltar" names one item, and how many')
  const onAltar = onAltarRaw ? { item: itemFromKey(onAltarKeys[0], fail), count: wholeField(onAltarRaw, onAltarKeys[0], fail, 1) } : undefined
  const liquidsRaw = raw.liquids === undefined ? {} : fieldsOf(raw.liquids, '"liquids"', fail)
  const liquids = Object.keys(liquidsRaw).map((name) => {
    const liquid = LIQUIDS.indexOf(name)
    if (liquid <= 0) fail(`there is no liquid "${name}" (a liquid is what a bucket item holds)`)
    return [liquid, wholeField(liquidsRaw, name, fail, 1)] as const
  })
  const inputs = raw.inputs === undefined ? [] : matchesOf(raw.inputs, fail)
  if (inputs.length === 0 && liquids.length === 0 && !onAltar) fail('it needs something to take')
  return {
    number: index + 1,
    inputs,
    liquids,
    output: itemFromKey(raw.output, fail),
    count: wholeField(raw, 'count', fail, 1, 1),
    ticks: secondsField(raw, 'seconds', fail),
    ...(onAltar ? { onAltar } : {}),
  }
})

// What goes in the altar's own slot (ALTAR_CORE): what some ritual takes from the altar itself.
export const ALTAR_CORE_ITEMS: ReadonlySet<ItemId> = new Set(ALTAR_RECIPES.flatMap((recipe) => (recipe.onAltar ? [recipe.onAltar.item] : [])))

// Whether the altar's own slot holds what a ritual takes from it (always, for one that takes nothing from it).
export function altarHasCore(altar: Pick<Altar, 'inv'>, recipe: AltarRecipe): boolean {
  if (!recipe.onAltar) return true
  const slot = altar.inv.slots[ALTAR_CORE]
  return slot !== undefined && slot.item === recipe.onAltar.item && slot.count >= recipe.onAltar.count
}

// ---- the offerings

// What a ritual took, and from where: kept on the altar as a flat list of numbers, OFFERING_SIZE to each: where it came
// from (across and down from the altar), what (an item's number, or minus a liquid's), and how many (buckets, for a
// liquid).
export const OFFERING_SIZE = 4
export type Offering = { dx: number; dy: number; item: ItemId; liquid: number; count: number }

export function offeringsOf(flat: readonly number[]): Offering[] {
  const list: Offering[] = []
  for (let i = 0; i + OFFERING_SIZE <= flat.length; i += OFFERING_SIZE) {
    const [dx, dy, what, count] = flat.slice(i, i + OFFERING_SIZE)
    if (count <= 0 || what === 0) continue
    list.push({ dx, dy, item: what > 0 ? what : 0, liquid: what < 0 ? -what : 0, count })
  }
  return list
}

export function flatOfferings(list: readonly Offering[]): number[] {
  return list.flatMap((offering) => [offering.dx, offering.dy, offering.liquid ? -offering.liquid : offering.item, offering.count])
}

// ---- what is round an altar

// What the altar sees of a building round it (only pedestals and barrels count).
export type AltarNeighbour = { id: number; kind: string; inv?: Inventory; liquid?: number; amount?: number }
export type AltarSurroundings = {
  // Each pedestal with something on it: what, and how many.
  pedestals: ReadonlyArray<{ id: number; dx: number; dy: number; item: ItemId; count: number }>
  // Each barrel with a liquid in it: which, and how many buckets.
  barrels: ReadonlyArray<{ id: number; dx: number; dy: number; liquid: number; amount: number }>
}

// The tiles round an altar a ritual draws on, in the order it does: round the altar clockwise, from the north (nearer
// first where two are in a line).
const ALTAR_SPOTS = ((): ReadonlyArray<{ dx: number; dy: number }> => {
  const spots: Array<{ dx: number; dy: number }> = []
  for (let dy = -ALTAR_REACH; dy <= ALTAR_REACH; dy++) for (let dx = -ALTAR_REACH; dx <= ALTAR_REACH; dx++) if (dx !== 0 || dy !== 0) spots.push({ dx, dy })
  const turn = (spot: { dx: number; dy: number }): number => (Math.atan2(spot.dx, -spot.dy) + Math.PI * 2) % (Math.PI * 2)
  return spots.sort((a, b) => turn(a) - turn(b) || Math.max(Math.abs(a.dx), Math.abs(a.dy)) - Math.max(Math.abs(b.dx), Math.abs(b.dy)))
})()

// The pedestals and barrels round an altar at x, y, in the order a ritual draws on them.
export function altarSurroundings(x: number, y: number, at: (x: number, y: number) => AltarNeighbour | undefined): AltarSurroundings {
  const pedestals: Array<AltarSurroundings['pedestals'][number]> = []
  const barrels: Array<AltarSurroundings['barrels'][number]> = []
  for (const { dx, dy } of ALTAR_SPOTS) {
    const there = at(x + dx, y + dy)
    if (there?.kind === 'pedestal' && there.inv) {
      // (Not what carries something, a crucible holding metal, a lunchbox holding food: a ritual never takes it.)
      const slot = there.inv.slots[0]
      if (slot && slot.count > 0 && slot.data === undefined) pedestals.push({ id: there.id, dx, dy, item: slot.item, count: slot.count })
    } else if (there?.kind === 'barrel' && there.liquid && there.amount) {
      barrels.push({ id: there.id, dx, dy, liquid: there.liquid, amount: there.amount })
    }
  }
  return { pedestals, barrels }
}

// How many of what an ingredient names are on the pedestals round an altar.
export function altarHas(around: AltarSurroundings, match: Match): number {
  return around.pedestals.reduce((sum, pedestal) => sum + (matches(match, pedestal.item) ? pedestal.count : 0), 0)
}

// How many buckets of a liquid are in the barrels round an altar.
export function altarHasLiquid(around: AltarSurroundings, liquid: number): number {
  return around.barrels.reduce((sum, barrel) => sum + (barrel.liquid === liquid ? barrel.amount : 0), 0)
}

// What a ritual would take from each pedestal and barrel round the altar (each with the building's ID), in the order
// they go round it, or undefined if they do not hold it all.
export function planRitual(recipe: AltarRecipe, around: AltarSurroundings): Array<Offering & { id: number }> | undefined {
  const left = new Map<number, number>()
  const taken: Array<Offering & { id: number; order: number }> = []
  for (const [match, need] of recipe.inputs) {
    let wanted = need
    around.pedestals.forEach((pedestal, order) => {
      if (wanted === 0 || !matches(match, pedestal.item)) return
      const count = Math.min(wanted, left.get(pedestal.id) ?? pedestal.count)
      if (count <= 0) return
      left.set(pedestal.id, (left.get(pedestal.id) ?? pedestal.count) - count)
      wanted -= count
      taken.push({ id: pedestal.id, dx: pedestal.dx, dy: pedestal.dy, item: pedestal.item, liquid: 0, count, order })
    })
    if (wanted > 0) return undefined
  }
  for (const [liquid, need] of recipe.liquids) {
    let wanted = need
    around.barrels.forEach((barrel, order) => {
      if (wanted === 0 || barrel.liquid !== liquid) return
      const count = Math.min(wanted, left.get(barrel.id) ?? barrel.amount)
      if (count <= 0) return
      left.set(barrel.id, (left.get(barrel.id) ?? barrel.amount) - count)
      wanted -= count
      taken.push({ id: barrel.id, dx: barrel.dx, dy: barrel.dy, item: 0, liquid, count, order: 1000 + order })
    })
    if (wanted > 0) return undefined
  }
  // The items first, round the altar, then the liquids.
  return taken.sort((a, b) => a.order - b.order).map(({ order: _order, ...offering }) => offering)
}

// ---- the ritual, tick by tick

export type Altar = { inv: Inventory; recipe: number; progress: number; glow: number; offerings: number[] }

// Whether an altar is in the middle of a ritual (it takes and gives nothing then).
export function altarBusy(altar: Pick<Altar, 'recipe'>): boolean {
  return altar.recipe !== 0
}

// Whether there is room on an altar for what a ritual makes.
export function altarRoomFor(altar: Pick<Altar, 'inv'>, recipe: AltarRecipe): boolean {
  return recipe.output === NO_ITEM || fitsIn(altar.inv, 0, recipe.output, recipe.count)
}

// The end of an altar's ritual (see the room's server-machines.ts): what it makes goes into its slot, what it takes
// from the altar itself (a lich core) is used up, and the altar glows for the burst. (A ritual no longer in the data
// makes nothing.)
export function finishRitual(altar: Altar): void {
  const recipe = ALTAR_RECIPES[altar.recipe - 1]
  if (recipe && recipe.output !== NO_ITEM) putIn(altar.inv, 0, recipe.output, recipe.count)
  if (recipe?.onAltar) takeFromSlot(altar.inv, ALTAR_CORE, recipe.onAltar.count)
  altar.recipe = 0
  altar.progress = 0
  altar.offerings = []
  altar.glow = ALTAR_GLOW_TICKS
}

// How far through its ritual an altar is, 0 to 1.
export function ritualFraction(altar: Pick<Altar, 'recipe' | 'progress'>): number {
  const recipe = ALTAR_RECIPES[altar.recipe - 1]
  return recipe ? Math.min(1, altar.progress / recipe.ticks) : 0
}
