import { failIn, fieldsOf, onlyFields, wholeField } from './data-check.ts'
import type { ItemDef, ItemId } from './items.ts'

// The crucible's items. A crucible holds what it holds as part of the item it is: the empty crucible (in items.json),
// and one more item for every mix of metal that can be in it, worked out here from data/stations.json ("crucible"), so
// a crucible keeps what is in it wherever it goes (in a chest, in the kiln, on the ground, in a save) with nothing more
// than an item number. Each is the empty crucible's item with a number from FIRST_VARIANT_ID on, a key that says what
// it holds (a save keeps items by key), and `crucible`: what it holds. The rules (what melts, and casting) are in
// crucible.ts.

// What a crucible holds: up to `slots` things that melt (each one ingot's worth of its metal), by item number from the
// lowest; or, melted, `amount` ingots' worth of molten metal (`molten`: the ingot it casts into).
export type CrucibleHolds = { contents: readonly ItemId[]; molten: ItemId; amount: number }

// From data/stations.json, "crucible": the empty crucible (`item`, which must not stack); how many things it holds
// (`slots`, each one of an item); what melts in it (`metals`: each metal by the ingot it casts into, and the items that
// are one ingot's worth of it); and the alloys (`alloys`: each by its ingot, and how much of each metal goes into it,
// by the metals' ingots: bronze is 3 copper to 1 tin). Its `heat` and `seconds` (melting in the kiln) are read in
// crucible.ts.
export type CrucibleSetup = {
  item: ItemId
  slots: number
  melts: ReadonlyMap<ItemId, ItemId>
  alloys: ReadonlyArray<{ ingot: ItemId; of: ReadonlyMap<ItemId, number> }>
}

// The crucibles that hold something are numbered from here on: no item in items.json may have a number this high.
export const FIRST_VARIANT_ID = 1000
const MOST_SLOTS = 8

export function crucibleItems(items: readonly ItemDef[], data: unknown): { setup: CrucibleSetup; empty: ItemDef; variants: ItemDef[] } {
  const fail = failIn('data/stations.json, crucible')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['item', 'slots', 'metals', 'alloys', 'heat', 'seconds'], fail)
  const byKey = new Map(items.map((item) => [item.key, item]))
  const item = (key: unknown, where: string): ItemDef => (typeof key === 'string' ? byKey.get(key) : undefined) ?? fail(`${where}there is no item "${String(key)}"`)
  const base = item(raw.item, '"item": ')
  if (base.stack !== 1) fail(`"item": ${base.key} must not stack ("stack": 1 in items.json), as each crucible holds its own`)
  const slots = wholeField(raw, 'slots', fail, 1)
  if (slots > MOST_SLOTS) fail(`"slots" can be at most ${MOST_SLOTS}`)

  const melts = new Map<ItemId, ItemId>()
  for (const [ingotKey, list] of Object.entries(fieldsOf(raw.metals, '"metals"', fail))) {
    const ingot = item(ingotKey, '"metals": ').id
    if (!Array.isArray(list) || list.length === 0) fail(`"metals": ${ingotKey} must be a list of the items that melt into it`)
    for (const key of list as unknown[]) {
      const melt = item(key, `"metals": ${ingotKey}: `).id
      if (melts.has(melt)) fail(`"metals": ${String(key)} is in two metals`)
      melts.set(melt, ingot)
    }
  }
  if (melts.size === 0) fail('"metals" must name a metal or more')
  const metals = new Set(melts.values())
  const alloys = Object.entries(fieldsOf(raw.alloys ?? {}, '"alloys"', fail)).map(([ingotKey, mix]) => {
    const ingot = item(ingotKey, '"alloys": ').id
    if (metals.has(ingot)) fail(`"alloys": ${ingotKey} is a metal of its own`)
    const parts = fieldsOf(mix, `"alloys": ${ingotKey}`, fail)
    const of = new Map<ItemId, number>()
    for (const metalKey of Object.keys(parts)) {
      const metal = item(metalKey, `"alloys": ${ingotKey}: `).id
      if (!metals.has(metal)) fail(`"alloys": ${ingotKey}: ${metalKey} is not one of "metals"`)
      of.set(metal, wholeField(parts, metalKey, fail, 1))
    }
    if (of.size < 2) fail(`"alloys": ${ingotKey} must mix two metals or more`)
    return { ingot, of }
  })

  let next = FIRST_VARIANT_ID
  const holding = (key: string, name: string, holds: CrucibleHolds): ItemDef => ({ ...base, id: next++, key, name, variantOf: base.id, crucible: holds })
  const variants: ItemDef[] = []
  // Every mix of what melts, one to `slots` of them, each in item order.
  const meltable = [...melts.keys()].sort((a, b) => a - b)
  const keyOf = (id: ItemId): string => items.find((one) => one.id === id)!.key
  const grow = (mix: ItemId[], from: number): void => {
    if (mix.length > 0) {
      const counts = [...new Set(mix)].map((id) => `${mix.filter((one) => one === id).length}-${keyOf(id)}`)
      variants.push(holding(`${base.key}-with-${counts.join('-and-')}`, base.name, { contents: mix, molten: 0, amount: 0 }))
    }
    if (mix.length === slots) return
    for (let i = from; i < meltable.length; i++) grow([...mix, meltable[i]], i)
  }
  grow([], 0)
  // Every metal and alloy, molten, one to `slots` ingots' worth.
  for (const ingot of [...metals, ...alloys.map((alloy) => alloy.ingot)]) {
    const metal = items.find((one) => one.id === ingot)!
    const metalName = metal.name.replace(/\s+ingot$/i, '').toLowerCase()
    for (let amount = 1; amount <= slots; amount++) {
      variants.push(holding(`${base.key}-of-${amount}-molten-${metal.key}`, `${base.name} of molten ${metalName}`, { contents: [], molten: ingot, amount }))
    }
  }
  return { setup: { item: base.id, slots, melts, alloys }, empty: { ...base, crucible: { contents: [], molten: 0, amount: 0 } }, variants }
}
