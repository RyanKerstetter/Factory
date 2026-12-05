import stationsData from '../../../data/stations.json' with { type: 'json' }
import type { CrucibleHolds } from './crucible-items.ts'
import { failIn, fieldsOf, onlyFields, secondsField, tilesField, wholeField } from './data-check.ts'
import type { Inventory } from './inventory.ts'
import { CRUCIBLE_SETUP, getItem, ITEMS, NO_ITEM, type ItemId } from './items.ts'
import type { FireRecipe } from './machines.ts'

// The crucible and the ingot mold.
//
// A crucible holds up to CRUCIBLE_SETUP.slots things that melt (copper and tin, chunks or ingots: each one ingot's worth
// of its metal), put in and taken out through its own panel (a right click holding it). Whatever it holds is part of
// the item it is (see crucible-items.ts). In a hot enough kiln (MELTING), it melts into molten metal: one metal alone
// melts into that metal, and metals together only in an alloy's mix (3 copper to 1 tin is bronze); any other mix does
// not melt at all. Molten, it cannot be opened: its metal is poured, one ingot's worth at a time, into an ingot mold put
// down on the ground (CASTING), from within CASTING.reach of it. The metal fills the mold (CASTING.fillTicks, the player
// held still), hardens (CASTING.hardenTicks), and a right click takes the ingot out, and the mold is gone.

const stationLists = stationsData as Record<string, unknown>

// The empty crucible.
export const CRUCIBLE: ItemId = CRUCIBLE_SETUP.item

// What a crucible holds, or undefined for anything that is not a crucible.
export function crucibleHolds(item: ItemId): CrucibleHolds | undefined {
  return item === NO_ITEM ? undefined : getItem(item).crucible
}

// Whether an item is a crucible with something unmelted in it; molten metal in it.
export function holdsMetal(item: ItemId): boolean {
  return (crucibleHolds(item)?.contents.length ?? 0) > 0
}
export function isMolten(item: ItemId): boolean {
  return (crucibleHolds(item)?.amount ?? 0) > 0
}

// Each crucible item by what it holds.
const holdsKey = (holds: CrucibleHolds): string => (holds.molten !== NO_ITEM ? `m${holds.molten}:${holds.amount}` : `c${holds.contents.join(',')}`)
const CRUCIBLE_BY_HOLDS = new Map(ITEMS.flatMap((item) => (item.crucible ? [[holdsKey(item.crucible), item.id] as const] : [])))
function crucibleOf(holds: CrucibleHolds): ItemId {
  const found = CRUCIBLE_BY_HOLDS.get(holdsKey(holds))
  if (found === undefined) throw new Error(`There is no crucible holding ${holdsKey(holds)}.`)
  return found
}

// The crucible with one more of an item in it, or why not.
export function crucibleWith(crucible: ItemId, item: ItemId): ItemId | 'noCrucible' | 'molten' | 'notMeltable' | 'crucibleFull' {
  const holds = crucibleHolds(crucible)
  if (!holds) return 'noCrucible'
  if (holds.amount > 0) return 'molten'
  if (!CRUCIBLE_SETUP.melts.has(item)) return 'notMeltable'
  if (holds.contents.length >= CRUCIBLE_SETUP.slots) return 'crucibleFull'
  return crucibleOf({ contents: [...holds.contents, item].sort((a, b) => a - b), molten: NO_ITEM, amount: 0 })
}

// The crucible with the thing at `index` (in item order) taken out of it, and what that is; undefined if there is
// nothing there (or it is molten, or not a crucible).
export function crucibleWithout(crucible: ItemId, index: number): { crucible: ItemId; item: ItemId } | undefined {
  const holds = crucibleHolds(crucible)
  if (!holds || holds.amount > 0 || index < 0 || index >= holds.contents.length) return undefined
  return { crucible: crucibleOf({ contents: holds.contents.filter((_, i) => i !== index), molten: NO_ITEM, amount: 0 }), item: holds.contents[index] }
}

// What a crucible's contents melt into (the ingot it casts, and how many ingots' worth), or undefined if they do not:
// one metal alone, or metals mixed as an alloy is (in the same proportions).
export function meltOf(contents: readonly ItemId[]): { molten: ItemId; amount: number } | undefined {
  if (contents.length === 0) return undefined
  const metals = new Map<ItemId, number>()
  for (const item of contents) {
    const metal = CRUCIBLE_SETUP.melts.get(item)
    if (metal === undefined) return undefined
    metals.set(metal, (metals.get(metal) ?? 0) + 1)
  }
  if (metals.size === 1) return { molten: [...metals.keys()][0], amount: contents.length }
  const total = contents.length
  for (const alloy of CRUCIBLE_SETUP.alloys) {
    if (alloy.of.size !== metals.size) continue
    const parts = [...alloy.of.values()].reduce((sum, part) => sum + part, 0)
    if ([...alloy.of].every(([metal, part]) => (metals.get(metal) ?? 0) * parts === part * total)) return { molten: alloy.ingot, amount: total }
  }
  return undefined
}

// The crucible with one ingot's worth of its molten metal poured out (the empty crucible once it is all gone), and the
// ingot it casts; undefined if nothing in it is molten.
export function pourOut(crucible: ItemId): { crucible: ItemId; ingot: ItemId } | undefined {
  const holds = crucibleHolds(crucible)
  if (!holds || holds.amount === 0) return undefined
  const left = holds.amount - 1
  return { crucible: left > 0 ? crucibleOf({ contents: [], molten: holds.molten, amount: left }) : CRUCIBLE, ingot: holds.molten }
}

// ---- melting, in the kiln

// From data/stations.json, "crucible": how hot the kiln has to be (`heat`) and how long it takes at that heat
// (`seconds`) to melt what is in a crucible.
export type Melting = { heat: number; ticks: number }
export const MELTING: Melting = (() => {
  const fail = failIn('data/stations.json, crucible')
  const raw = fieldsOf(stationLists.crucible, 'it', fail)
  return { heat: wholeField(raw, 'heat', fail, 1), ticks: secondsField(raw, 'seconds', fail) }
})()

// The number the kiln's melting goes by in its list of what it fires (after every fire recipe there is).
export const MELT_INDEX = 10_000

// How the kiln melts a crucible: what it becomes, as a fire recipe (see machines.ts), or undefined if what is in it
// does not melt (or it is no crucible with something in it).
const meltRecipes = new Map<ItemId, FireRecipe | undefined>()
export function meltRecipe(item: ItemId): FireRecipe | undefined {
  if (meltRecipes.has(item)) return meltRecipes.get(item)
  const holds = crucibleHolds(item)
  const melted = holds ? meltOf(holds.contents) : undefined
  const recipe = melted
    ? { index: MELT_INDEX, input: item, into: crucibleOf({ contents: [], ...melted }), heat: MELTING.heat, ticks: MELTING.ticks, oven: false, smoke: false }
    : undefined
  meltRecipes.set(item, recipe)
  return recipe
}

// ---- the ingot mold

// From data/stations.json, "casting": how long the metal takes to fill a mold (`fillSeconds`, the player held still)
// and then to harden (`hardenSeconds`), and how near the player has to be to pour (`reach`, in tiles, to the mold's
// middle). The mold is the item that puts one down (`"places": "mold"` in items.json).
export type Casting = { mold: ItemId; fillTicks: number; hardenTicks: number; reach: number }
export const CASTING: Casting = (() => {
  const fail = failIn('data/stations.json, casting')
  const raw = fieldsOf(stationLists.casting, 'it', fail)
  onlyFields(raw, ['fillSeconds', 'hardenSeconds', 'reach'], fail)
  return {
    mold: ITEMS.find((item) => item.places === 'mold')?.id ?? fail('no item puts down a mold ("places": "mold" in items.json)'),
    fillTicks: secondsField(raw, 'fillSeconds', fail),
    hardenTicks: secondsField(raw, 'hardenSeconds', fail),
    reach: tilesField(raw, 'reach', fail),
  }
})()

// A mold put down: its one slot (the mold, and once poured, the ingot cast in it), and the ticks since it was poured.
export const CASTING_SLOT = 0
export const CASTING_SLOTS = 1
export type Mold = { inv: Inventory; progress: number }

// Where a mold is: empty, filling, hardening, or with an ingot ready to take. `fill` and `harden` go from 0 to 1
// through each; `ingot` is what it is casting.
export type CastingStage = { stage: 'empty' | 'filling' | 'hardening' | 'done'; ingot: ItemId; fill: number; harden: number }
export function castingStage(mold: Mold): CastingStage {
  const slot = mold.inv.slots[CASTING_SLOT]
  if (slot.count === 0 || slot.item === CASTING.mold) return { stage: 'empty', ingot: NO_ITEM, fill: 0, harden: 0 }
  const ticks = Math.min(CASTING.fillTicks + CASTING.hardenTicks, mold.progress)
  const fill = Math.min(1, ticks / CASTING.fillTicks)
  const harden = Math.max(0, Math.min(1, (ticks - CASTING.fillTicks) / CASTING.hardenTicks))
  const stage = ticks < CASTING.fillTicks ? 'filling' : ticks < CASTING.fillTicks + CASTING.hardenTicks ? 'hardening' : 'done'
  return { stage, ingot: slot.item, fill, harden }
}

export function stepMold(mold: Mold): void {
  if (castingStage(mold).stage === 'empty') {
    mold.progress = 0
    return
  }
  if (mold.progress < CASTING.fillTicks + CASTING.hardenTicks) mold.progress++
}
