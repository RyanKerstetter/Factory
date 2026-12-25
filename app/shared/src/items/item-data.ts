import type { Hasher } from '../core/hash.ts'

// What one item carries besides its kind (its number): what a crucible holds, what a lunchbox holds. It is kept with
// the item, on the slot it is in (and with it on the ground), so it goes wherever the item goes: into a chest or a
// kiln, onto the ground, into a save. An item carrying nothing is plain: an empty crucible, an empty lunchbox (so one
// emptied is the same as one never filled, and they count and stack as one kind). What an item carries is never
// changed where it is: whatever changes it puts new data on the slot, so an inventory copied keeps its own. An item
// that carries something is one of a kind (see `sameKind`), and never stacks.

// What a crucible holds (see crucible.ts): the things in it that melt (by item number, lowest first), or, melted,
// `amount` ingots' worth of molten metal (`molten`: the ingot it casts into).
export type CrucibleHolds = { readonly contents: readonly number[]; readonly molten: number; readonly amount: number }
// A stack in one of a lunchbox's slots (see lunchbox.ts): [item, how many], [0, 0] for an empty slot.
export type LunchStack = readonly [number, number]
export type ItemData = { readonly crucible: CrucibleHolds } | { readonly lunch: readonly LunchStack[] }

// An item and what it carries (a slot is one, with how many).
export type Thing = { readonly item: number; readonly data?: ItemData }

// What an item carries as one string ('' for nothing), the same for the same: to compare by.
export function dataKey(data: ItemData | undefined): string {
  if (!data) return ''
  if ('crucible' in data) return `c${data.crucible.molten}:${data.crucible.amount}:${data.crucible.contents.join(',')}`
  return `l${data.lunch.map(([item, count]) => `${item}x${count}`).join(',')}`
}

export function sameData(a: ItemData | undefined, b: ItemData | undefined): boolean {
  if (a === b) return true
  if (!a || !b) return false
  if ('crucible' in a) {
    if (!('crucible' in b)) return false
    const [one, other] = [a.crucible, b.crucible]
    return one.molten === other.molten && one.amount === other.amount && sameNumbers(one.contents, other.contents)
  }
  if (!('lunch' in b)) return false
  return a.lunch.length === b.lunch.length && a.lunch.every(([item, count], i) => item === b.lunch[i][0] && count === b.lunch[i][1])
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

// Whether two things are the same kind: the same item, carrying the same (or nothing).
export function sameKind(a: Thing, b: Thing): boolean {
  return a.item === b.item && sameData(a.data, b.data)
}

// What an item carries, into a hash (see Hasher), in a fixed order; nothing, for an item that carries nothing.
export function hashData(hasher: Hasher, data: ItemData | undefined): void {
  if (!data) return
  if ('crucible' in data) {
    const { contents, molten, amount } = data.crucible
    hasher.int(1).int(molten).int(amount).int(contents.length)
    for (const item of contents) hasher.int(item)
    return
  }
  hasher.int(2).int(data.lunch.length)
  for (const [item, count] of data.lunch) hasher.int(item).int(count)
}

// The item numbers in what an item carries, each through `remap` (a save's numbers made today's: see the server's
// save.ts). An item that is gone (0) is left out: of a crucible's contents (its molten metal gone, it is empty), or of
// a lunchbox's slot (empty then). Undefined, if that leaves it holding nothing (it is plain then).
export function remapData(data: ItemData, remap: (item: number) => number): ItemData | undefined {
  if ('crucible' in data) {
    const { contents, molten, amount } = data.crucible
    const metal = molten === 0 ? 0 : remap(molten)
    if (metal !== 0 && amount > 0) return { crucible: { contents: [], molten: metal, amount } }
    const kept = contents.map(remap).filter((item) => item !== 0)
    return kept.length > 0 ? { crucible: { contents: kept.sort((a, b) => a - b), molten: 0, amount: 0 } } : undefined
  }
  const lunch = data.lunch.map(([item, count]): LunchStack => {
    const now = item === 0 || count <= 0 ? 0 : remap(item)
    return now === 0 ? [0, 0] : [now, count]
  })
  return lunch.some(([, count]) => count > 0) ? { lunch } : undefined
}
