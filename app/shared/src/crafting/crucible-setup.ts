import { failIn, fieldsOf, onlyFields, wholeField } from '../core/data-check.ts'
import type { ItemId } from '../core/item-id.ts'

// The crucible, from data/machines.json ("crucible"). What a crucible holds is what its item carries (see
// item-data.ts), so it keeps it wherever it goes; the rules (what melts, and casting) are in crucible.ts.

// From data/machines.json, "crucible": the empty crucible (`item`, which must not stack: each holds its own); how many
// ingots' worth it holds (`slots`); what melts in it (`metals`: each metal by the ingot it casts into, and the items
// that melt into it: chunks and ingots, and what the anvil makes of them, rods, plates and gears; an alloy's own items
// too, which melt back into it by themselves); how many ingots' worth each is (`worth`: 1 if not given; a plate is two
// ingots, a gear four); and the alloys (`alloys`: each by its ingot, and how much of each metal goes into it, by the
// metals' ingots: bronze is 3 copper to 1 tin). Its `heat` and `seconds` (melting in the kiln) are read in crucible.ts.
export type CrucibleSetup = {
  item: ItemId
  slots: number
  melts: ReadonlyMap<ItemId, ItemId>
  // How many ingots' worth each item that melts is, if more than one.
  worth: ReadonlyMap<ItemId, number>
  alloys: ReadonlyArray<{ ingot: ItemId; of: ReadonlyMap<ItemId, number> }>
}

// What the setup needs of each item (see ItemDef in items.ts).
type CrucibleItem = { readonly id: ItemId; readonly key: string; readonly stack?: number }

export function crucibleSetup(items: readonly CrucibleItem[], data: unknown): CrucibleSetup {
  const fail = failIn('data/machines.json, crucible')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['item', 'slots', 'metals', 'worth', 'alloys', 'heat', 'seconds'], fail)
  const byKey = new Map(items.map((item) => [item.key, item]))
  const item = (key: unknown, where: string): CrucibleItem =>
    (typeof key === 'string' ? byKey.get(key) : undefined) ?? fail(`${where}there is no item "${String(key)}"`)
  const base = item(raw.item, '"item": ')
  if (base.stack !== 1) fail(`"item": ${base.key} must not stack ("stack": 1 in items.json), as each crucible holds its own`)
  const slots = wholeField(raw, 'slots', fail, 1)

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
  const worth = new Map<ItemId, number>()
  const worthRaw = fieldsOf(raw.worth ?? {}, '"worth"', fail)
  for (const key of Object.keys(worthRaw)) {
    const melt = item(key, '"worth": ').id
    if (!melts.has(melt)) fail(`"worth": ${key} does not melt (it is in none of "metals")`)
    const ingots = wholeField(worthRaw, key, fail, 1)
    if (ingots > slots) fail(`"worth": ${key} is worth more than a crucible holds`)
    if (ingots > 1) worth.set(melt, ingots)
  }
  const metals = new Set(melts.values())
  const alloys = Object.entries(fieldsOf(raw.alloys ?? {}, '"alloys"', fail)).map(([ingotKey, mix]) => {
    // (Its ingot can be in "metals" too: its own items, melting back into it by themselves.)
    const ingot = item(ingotKey, '"alloys": ').id
    const parts = fieldsOf(mix, `"alloys": ${ingotKey}`, fail)
    const of = new Map<ItemId, number>()
    for (const metalKey of Object.keys(parts)) {
      const metal = item(metalKey, `"alloys": ${ingotKey}: `).id
      if (!metals.has(metal) || metal === ingot) fail(`"alloys": ${ingotKey}: ${metalKey} is not one of "metals"`)
      of.set(metal, wholeField(parts, metalKey, fail, 1))
    }
    if (of.size < 2) fail(`"alloys": ${ingotKey} must mix two metals or more`)
    return { ingot, of }
  })
  return { item: base.id, slots, melts, worth, alloys }
}
