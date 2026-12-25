import { createInventory, isFood, type Inventory } from '../items/inventory.ts'
import type { ItemData, LunchStack, Thing } from '../items/item-data.ts'
import { getItem, LUNCHBOX_SETUP } from '../items/items.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'

// The lunchbox: a box of LUNCHBOX_SETUP.slots slots, each a stack of food, opened with a right click holding it (as the
// crucible is). The attack button, holding it, eats everything in it, from the left slot to the right (see the
// server's commands.ts). What is in it is what its item carries (see item-data.ts), so it keeps it wherever it goes; an
// empty one carries nothing.

// Whether an item is a lunchbox.
export function isLunchbox(item: ItemId): boolean {
  return item !== NO_ITEM && item === LUNCHBOX_SETUP.item
}

// Whether an item goes in a lunchbox: food (what can be eaten).
export function fitsLunchbox(item: ItemId): boolean {
  return item !== NO_ITEM && !isLunchbox(item) && isFood(item)
}

export function emptyLunchbox(): Inventory {
  return createInventory(LUNCHBOX_SETUP.slots)
}

// What is in a lunchbox, as an inventory of its slots: a copy, to change and put back as what it carries (see
// `lunchData`). Empty, for a lunchbox carrying nothing.
export function lunchOf(lunchbox: Thing): Inventory {
  const contents = emptyLunchbox()
  const stacks = lunchbox.data && 'lunch' in lunchbox.data ? lunchbox.data.lunch : []
  stacks.slice(0, contents.slots.length).forEach(([item, count], i) => {
    if (item !== NO_ITEM && count > 0) contents.slots[i] = { item, count }
  })
  return contents
}

// What a lunchbox holding `contents` carries: each slot's stack; or nothing, holding nothing (the empty lunchbox).
export function lunchData(contents: Inventory): ItemData | undefined {
  if (contents.slots.every((slot) => slot.count === 0)) return undefined
  return { lunch: contents.slots.map((slot): LunchStack => (slot.count > 0 ? [slot.item, slot.count] : [NO_ITEM, 0])) }
}

// The lines of an item's tip for what is in a lunchbox: each stack, from the left.
export function lunchboxLines(contents: Inventory): string[] {
  const filled = contents.slots.filter((slot) => slot.count > 0)
  if (filled.length === 0) return ['Empty']
  return filled.map((slot) => `${slot.count} × ${getItem(slot.item).name}`)
}
