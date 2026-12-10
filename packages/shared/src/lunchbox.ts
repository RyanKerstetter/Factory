import { cloneInventory, createInventory, inventoryFromWire, inventoryToWire, isFood, type Inventory } from './inventory.ts'
import { FIRST_LUNCHBOX_ID, getItem, isLunchboxNumber, LUNCHBOX_SETUP, NO_ITEM, type ItemId } from './items.ts'

// The lunchbox: a box of LUNCHBOX_SETUP.slots slots, each a stack of food, opened with a right click holding it (as the
// crucible is). The attack button, holding it, eats everything in it, from the left slot to the right (see the
// server's commands.ts). The empty lunchbox is its item in items.json; one with something in it is a lunchbox of its
// own, with its own number (see LUNCHBOX_SETUP in items.ts), and what is in it is kept here, by that number, for the
// whole world (the room keeps one of these, and saves it). Once it is emptied it is the empty lunchbox again.

// Whether an item is a lunchbox, empty or not.
export function isLunchbox(item: ItemId): boolean {
  return item !== NO_ITEM && (item === LUNCHBOX_SETUP.item || isLunchboxNumber(item))
}

// Whether an item goes in a lunchbox: food (what can be eaten).
export function fitsLunchbox(item: ItemId): boolean {
  return item !== NO_ITEM && !isLunchbox(item) && isFood(item)
}

export function emptyLunchbox(): Inventory {
  return createInventory(LUNCHBOX_SETUP.slots)
}

// What is in every lunchbox in a world that holds something, by its item number.
export class Lunchboxes {
  private readonly held = new Map<ItemId, Inventory>()
  // The number the next lunchbox to be filled is given (FIRST_LUNCHBOX_ID on).
  private next = FIRST_LUNCHBOX_ID

  // What is in a lunchbox (an empty one for the empty lunchbox, or one this world does not know).
  contents(item: ItemId): Inventory {
    const held = this.held.get(item)
    return held ? cloneInventory(held) : emptyLunchbox()
  }

  // Keeps what is now in a lunchbox, and gives the item it is with that in it: the same lunchbox; the empty one's next
  // number, filled for the first time; or, emptied, the empty lunchbox.
  store(item: ItemId, contents: Inventory): ItemId {
    const empty = contents.slots.every((slot) => slot.count === 0)
    if (empty) {
      this.held.delete(item)
      return LUNCHBOX_SETUP.item
    }
    const id = isLunchboxNumber(item) ? item : this.next++
    this.held.set(id, cloneInventory(contents))
    return id
  }

  // Every lunchbox that holds something, by number.
  entries(): Array<[ItemId, Inventory]> {
    return [...this.held].map(([id, inv]) => [id, cloneInventory(inv)])
  }

  // For a save: every lunchbox's contents (item numbers on the wire, as an inventory's are), and the next number.
  toSave(): { next: number; boxes: Array<[number, number[]]> } {
    return { next: this.next, boxes: [...this.held].map(([id, inv]) => [id, inventoryToWire(inv)]) }
  }

  // From a save, with the item numbers in it put right (`remap`: see the server's save.ts); a lunchbox whose number is
  // gone, or whose contents all are, is dropped.
  static fromSave(saved: { next: number; boxes: Array<[number, number[]]> } | undefined, remap: (id: number) => number): Lunchboxes {
    const boxes = new Lunchboxes()
    if (!saved) return boxes
    boxes.next = Math.max(FIRST_LUNCHBOX_ID, saved.next)
    for (const [savedId, wire] of saved.boxes) {
      const id = remap(savedId)
      if (!isLunchboxNumber(id)) continue
      const inv = inventoryFromWire(wire.map((value, i) => (i % 2 === 0 ? remap(value) : value)))
      // (Only food, and no more slots than a lunchbox has now.)
      const contents = emptyLunchbox()
      inv.slots.slice(0, contents.slots.length).forEach((slot, i) => {
        if (slot.count > 0 && fitsLunchbox(slot.item)) contents.slots[i] = { item: slot.item, count: slot.count }
      })
      if (contents.slots.some((slot) => slot.count > 0)) boxes.held.set(id, contents)
      boxes.next = Math.max(boxes.next, id + 1)
    }
    return boxes
  }
}

// The lines of an item's tip for what is in a lunchbox: each stack, from the left.
export function lunchboxLines(contents: Inventory): string[] {
  const filled = contents.slots.filter((slot) => slot.count > 0)
  if (filled.length === 0) return ['Empty']
  return filled.map((slot) => `${slot.count} × ${getItem(slot.item).name}`)
}
