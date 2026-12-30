import { ACCESSORY_SLOT, ACCESSORY_SLOTS, AMMO_SLOT, ARMOR_SLOT, PET_SLOT, PLAYER_SLOTS, FOOD_SLOT, STACK_SIZE, TRASH_SLOT } from '../core/constants.ts'
import { copyValue } from '../core/info-change.ts'
import { sameData, sameKind, type ItemData } from './item-data.ts'
import { ARMOR_SLOTS, getItem, stackLimit, type ArmorSlot, type ItemDef } from './items.ts'
import { isPet } from '../creatures/pet-kinds.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'
import type { Refusal } from '../core/refusals.ts'

// An inventory is a row of slots, each holding up to a stack of one kind of item. Every change is made the same
// way on every machine (the same slots in the same order), since a chest's inventory is part of the simulation.
// A slot marked `only: 'ammo'` takes only ammunition (the player's ammunition slot), and one marked with an armour slot
// ('head', 'body', 'feet') only armour worn there; the marks are not sent, but put back on the player's inventory
// wherever one is made (see `playerInventory`). Nothing goes into a marked slot by itself but ammunition into the
// ammunition slot: armour is put on by moving it there. One marked 'trash' takes anything, but only moved there, and
// what is in it is thrown away when another kind of item is put there, or more of its kind than it has room for (see
// `moveBetween`); it does not count as had. One marked 'food' takes only food that is not a potion (see
// `fitsFoodSlot`), one marked 'pet' only a pet (see `isPet`), which nothing puts there by itself, and one marked
// 'accessory' only an accessory.
// What a slot's item carries (`data`: what a crucible or a lunchbox holds, see item-data.ts) goes with it wherever it
// goes. An item that carries something is one of a kind: it never stacks, and what goes by an item alone (counting,
// taking, adding, what a recipe takes) goes by the plain item, carrying nothing, unless it is given what it carries.
export type Slot = { item: ItemId; count: number; data?: ItemData; only?: 'ammo' | 'food' | 'trash' | 'pet' | 'accessory' | ArmorSlot }
export type Inventory = { slots: Slot[]; stack: number }

export function createInventory(size: number, stack = STACK_SIZE): Inventory {
  return { slots: Array.from({ length: size }, () => ({ item: NO_ITEM, count: 0 })), stack }
}

// Whether a slot (if there is one) holds anything.
export function isFilled(slot: Slot | undefined): slot is Slot {
  return slot !== undefined && slot.count > 0 && slot.item !== NO_ITEM
}

// Puts what a slot holds: `count` of `item`, carrying `data` (nothing, and no item, once there are none).
export function setSlot(slot: Slot, item: ItemId, count: number, data?: ItemData): void {
  if (count <= 0 || item === NO_ITEM) {
    slot.item = NO_ITEM
    slot.count = 0
    delete slot.data
    return
  }
  slot.item = item
  slot.count = count
  if (data) slot.data = data
  else delete slot.data
}

// How many of an item, carrying `data` (or nothing), fit in one slot of an inventory whose stacks are `stack`: one, if
// it carries something (one of a kind).
function limitOf(item: ItemId, stack: number, data: ItemData | undefined): number {
  return data ? 1 : stackLimit(item, stack)
}

// Whether an item is ammunition (tagged "ammo" in items.json).
export function isAmmo(item: ItemId): boolean {
  return item !== NO_ITEM && getItem(item).tags.includes('ammo')
}

// Whether an item may go in a slot.
export function fitsSlot(slot: Slot, item: ItemId): boolean {
  if (slot.only === undefined || slot.only === 'trash') return true
  if (slot.only === 'ammo') return isAmmo(item)
  if (slot.only === 'food') return fitsFoodSlot(item)
  if (slot.only === 'pet') return isPet(item)
  if (slot.only === 'accessory') return item !== NO_ITEM && getItem(item).category === 'accessory'
  return item !== NO_ITEM && getItem(item).armor?.slot === slot.only
}

// Whether an item goes into a slot by itself (picked up, crafted, taken from a chest): a plain slot, the ammunition
// slot for ammunition, or the food slot for more of what it already holds; never an armour slot.
function fillsBySelf(slot: Slot, item: ItemId): boolean {
  return slot.only === undefined || (slot.only === 'ammo' && isAmmo(item)) || (slot.only === 'food' && slot.count > 0 && slot.item === item)
}

// Whether an item can be eaten (held, with the attack button; see data/items/food.json): what heals, at once or for a
// while, what gives armour or poisons, and what hurts to eat (a truesight flesh).
export function isFood(item: ItemId): boolean {
  if (item === NO_ITEM) return false
  const def = getItem(item)
  return (def.heals ?? 0) > 0 || def.effect !== undefined || (def.hurts ?? 0) > 0
}

// Whether an item is a potion (tagged "potion" in items.json): it works for a while, and is drunk from the hand,
// whenever (no cooldown), never from the food slot.
export function isPotion(item: ItemId): boolean {
  return item !== NO_ITEM && getItem(item).tags.includes('potion')
}

// Whether eating a food starts the food cooldown, and waits for it (see FOOD_COOLDOWN_TICKS): food that works at once
// (heals, or hurts). What works for a while (a soup, a potion, a poisonous mushroom: its `effect`) is eaten whenever.
export function foodCoolsDown(item: ItemId): boolean {
  return isFood(item) && getItem(item).effect === undefined
}

// Why someone with `health` (of `most`) cannot eat a food now, if they cannot: it would knock them out, it only heals and
// they are not hurt, or the food cooldown it waits for is not over (`ready`: whether it is). The server's word, and the
// page's guess.
export function whyNotEat(food: ItemDef, health: number, most: number, ready: boolean): Refusal | undefined {
  if (food.hurts !== undefined && health <= food.hurts) return 'wouldKill'
  if (!foodCoolsDown(food.id)) return undefined
  if (food.heals && !food.hurts && health >= most) return 'fullHealth'
  return ready ? undefined : 'eatTooSoon'
}

// Whether an item goes in the food slot (eaten from there with F): any food but a potion.
export function fitsFoodSlot(item: ItemId): boolean {
  return isFood(item) && !isPotion(item)
}

// What a player wears: its insulation, every piece's added together (see INSULATION_WARMTH in cold.ts), and how much
// less damage each hit does.
export function wornArmor(inventory: Inventory): { insulation: number; defense: number } {
  let insulation = 0
  let defense = 0
  for (let i = ARMOR_SLOT; i < ARMOR_SLOT + ARMOR_SLOTS.length; i++) {
    const slot = inventory.slots[i]
    const armor = slot && slot.count > 0 ? getItem(slot.item).armor : undefined
    insulation += armor?.insulation ?? 0
    defense += armor?.defense ?? 0
  }
  return { insulation, defense }
}

// What a player's accessories give them, every kind worn in an accessory slot added together, each once (a second of
// the same kind adds nothing: see `accessory` in items.ts): armour, on top of what they wear, and health back a second.
export function wornAccessories(inventory: Inventory): { armor: number; regen: number } {
  const worn = new Set<ItemId>()
  for (let i = ACCESSORY_SLOT; i < ACCESSORY_SLOT + ACCESSORY_SLOTS; i++) {
    const slot = inventory.slots[i]
    if (slot && slot.count > 0) worn.add(slot.item)
  }
  let armor = 0
  let regen = 0
  for (const item of worn) {
    const accessory = getItem(item).accessory
    armor += accessory?.armor ?? 0
    regen += accessory?.regen ?? 0
  }
  return { armor, regen }
}

// The damage a hit does through armour: less by its defense, but never less than 1.
export function damageAfterArmor(damage: number, defense: number): number {
  return Math.max(1, Math.round(damage) - defense)
}

// A player's inventory: `from` (one sent) made PLAYER_SLOTS long, with its special slots (ammunition, armour, food...)
// marked; or an empty one. (What is in a marked slot that does not belong there, put there before its item changed,
// stays where it is: it cannot be put back in, only taken out.)
export function playerInventory(from?: Inventory): Inventory {
  const made = createInventory(PLAYER_SLOTS, from?.stack)
  from?.slots.slice(0, PLAYER_SLOTS).forEach((slot, i) => setSlot(made.slots[i], slot.item, slot.count, slot.data))
  made.slots[AMMO_SLOT].only = 'ammo'
  ARMOR_SLOTS.forEach((part, i) => (made.slots[ARMOR_SLOT + i].only = part))
  made.slots[FOOD_SLOT].only = 'food'
  made.slots[TRASH_SLOT].only = 'trash'
  made.slots[PET_SLOT].only = 'pet'
  for (let i = 0; i < ACCESSORY_SLOTS; i++) made.slots[ACCESSORY_SLOT + i].only = 'accessory'
  return made
}

// The order slots are filled in for an item: ammunition goes to the ammunition slot first; nothing goes where it
// does not fit.
function fillOrder(inventory: Inventory, item: ItemId): Slot[] {
  const fitting = inventory.slots.filter((slot) => fillsBySelf(slot, item))
  // Ammunition, and more of the food in the food slot, go to their own slot first.
  return isAmmo(item) || fitsFoodSlot(item) ? [...fitting.filter((slot) => slot.only), ...fitting.filter((slot) => !slot.only)] : fitting
}

// How many of an item (carrying `data`, or plain) an inventory holds: everywhere but the trash slot (what is worn
// counts).
export function countOf(inventory: Inventory, item: ItemId, data?: ItemData): number {
  let total = 0
  for (const slot of inventory.slots) if (slot.item === item && slot.count > 0 && slot.only !== 'trash' && sameData(slot.data, data)) total += slot.count
  return total
}

// Whether what is in a slot can be taken out by itself, to be used (crafted with, shot): any slot but the armour slots
// (what is worn is only ever moved off by hand) and the trash slot (which does not count as had).
function takenFrom(slot: Slot): boolean {
  return slot.only === undefined || slot.only === 'ammo' || slot.only === 'food'
}

// How many of an item (plain) can be taken out to be used (see `takenFrom`), which is how many `removeItems` will take.
export function countTakeable(inventory: Inventory, item: ItemId): number {
  let total = 0
  for (const slot of inventory.slots) if (slot.item === item && slot.count > 0 && slot.data === undefined && takenFrom(slot)) total += slot.count
  return total
}

// How many of `item` (carrying `data`, or plain), up to `wanted`, there is room for.
export function roomFor(inventory: Inventory, item: ItemId, wanted = Number.MAX_SAFE_INTEGER, data?: ItemData): number {
  let room = 0
  const stack = limitOf(item, inventory.stack, data)
  for (const slot of inventory.slots) {
    if (!fillsBySelf(slot, item)) continue
    if (slot.count === 0) room += stack
    else if (slot.item === item && sameData(slot.data, data)) room += Math.max(0, stack - slot.count)
    if (room >= wanted) return wanted
  }
  return room
}

// Puts up to `count` of `item` (carrying `data`, or plain) in: first on the stacks of it already there, then in the
// empty slots, both from the first slot on (ammunition from the ammunition slot on). Returns how many went in.
export function addItems(inventory: Inventory, item: ItemId, count: number, data?: ItemData): number {
  let left = count
  const stack = limitOf(item, inventory.stack, data)
  const order = fillOrder(inventory, item)
  for (const slot of order) {
    if (left === 0) break
    if (slot.item === item && slot.count > 0 && slot.count < stack && sameData(slot.data, data)) {
      const moved = Math.min(left, stack - slot.count)
      slot.count += moved
      left -= moved
    }
  }
  for (const slot of order) {
    if (left === 0) break
    if (slot.count === 0) {
      const moved = Math.min(left, stack)
      setSlot(slot, item, moved, data)
      left -= moved
    }
  }
  return count - left
}

// Takes up to `count` of `item` (carrying `data`, or plain) out, from the last slot that has it backwards (never what
// is worn, nor the trash: see `takenFrom`). Returns how many came out.
export function removeItems(inventory: Inventory, item: ItemId, count: number, data?: ItemData): number {
  let left = count
  for (let i = inventory.slots.length - 1; i >= 0 && left > 0; i--) {
    const slot = inventory.slots[i]
    if (slot.item !== item || slot.count === 0 || !takenFrom(slot) || !sameData(slot.data, data)) continue
    const moved = Math.min(left, slot.count)
    setSlot(slot, slot.item, slot.count - moved, slot.data)
    left -= moved
  }
  return count - left
}

// How many of an item (carrying `data`, or plain) a slot takes (0: it does not take it at all), by slot index.
export type SlotLimit = (index: number, item: ItemId, data?: ItemData) => number

// A player's (or any plain) inventory's slot limits: a stack, where the item fits.
export function plainLimit(inventory: Inventory): SlotLimit {
  return (index, item, data) => (inventory.slots[index] && fitsSlot(inventory.slots[index], item) ? limitOf(item, inventory.stack, data) : 0)
}

// Moves up to `count` from slot `from` of `source` to slot `to` of `target` (which may be the same inventory): onto an
// empty slot or a stack of its kind (the same item, carrying the same), as far as it fits (what does not stays where it
// was); or, moving a whole stack onto one of another kind, swapping the two, if each fits where the other was (onto the
// trash slot, what was there is thrown away instead). What each item carries goes with it. `sourceLimit` and
// `targetLimit` say what each slot takes. Returns whether anything moved.
export function moveBetween(
  source: Inventory,
  from: number,
  sourceLimit: SlotLimit,
  target: Inventory,
  to: number,
  targetLimit: SlotLimit,
  count: number,
): boolean {
  const a = source.slots[from]
  const b = target.slots[to]
  if (!a || !b || a.count === 0 || count <= 0 || (source === target && from === to)) return false
  const moving = Math.min(count, a.count)
  const room = Math.min(targetLimit(to, a.item, a.data), a.data ? 1 : Number.MAX_SAFE_INTEGER)
  if (room === 0) return false
  // Onto the trash: what was in it (another kind) is gone; of the same kind, as much of it as there is no room for
  // beside what comes (so it goes on taking the same thing, keeping only the last of it).
  if (b.only === 'trash' && b.count > 0 && !sameKind(a, b)) setSlot(b, NO_ITEM, 0)
  if (b.only === 'trash' && b.count > 0 && b.count + moving > room) setSlot(b, b.item, Math.max(0, room - moving), b.data)
  if (b.count === 0 || sameKind(a, b)) {
    const moved = Math.min(moving, room - b.count)
    if (moved <= 0) return false
    setSlot(b, a.item, b.count + moved, a.data)
    setSlot(a, a.item, a.count - moved, a.data)
    return true
  }
  // Swapping: the whole stack, and each has to fit where the other was.
  if (moving < a.count || a.count > room || b.count > sourceLimit(from, b.item, b.data)) return false
  const { item, count: had, data } = b
  setSlot(b, a.item, a.count, a.data)
  setSlot(a, item, had, data)
  return true
}

// ---- some slots of an inventory (a machine's inputs, a station's input slots)

// How many of the items `match` takes are in some slots of an inventory (plain ones only: a crucible holding metal is
// not what a recipe asking for a crucible takes).
export function countIn(inventory: Inventory, indices: readonly number[], match: (item: ItemId) => boolean): number {
  let total = 0
  for (const index of indices) {
    const slot = inventory.slots[index]
    if (slot && slot.count > 0 && slot.data === undefined && match(slot.item)) total += slot.count
  }
  return total
}

// Takes up to `count` of the (plain) items `match` takes out of some slots, in their order. Gives how many came out.
export function takeIn(inventory: Inventory, indices: readonly number[], match: (item: ItemId) => boolean, count: number): number {
  let left = count
  for (const index of indices) {
    if (left === 0) break
    const slot = inventory.slots[index]
    if (!slot || slot.count === 0 || slot.data !== undefined || !match(slot.item)) continue
    left -= takeFromSlot(inventory, index, left)
  }
  return count - left
}

// Whether `count` more of an item (carrying `data`, or plain) fit in one slot: it is empty, or holds that kind with
// room for them.
export function fitsIn(inventory: Inventory, index: number, item: ItemId, count = 1, data?: ItemData): boolean {
  const slot = inventory.slots[index]
  return (
    slot !== undefined && (slot.count === 0 || (slot.item === item && sameData(slot.data, data))) && slot.count + count <= limitOf(item, inventory.stack, data)
  )
}

// Puts `count` of an item (carrying `data`, or plain) into one slot, if they fit there (see fitsIn). Gives whether they
// did.
export function putIn(inventory: Inventory, index: number, item: ItemId, count: number, data?: ItemData): boolean {
  if (!fitsIn(inventory, index, item, count, data)) return false
  const slot = inventory.slots[index]
  setSlot(slot, item, slot.count + count, data)
  return true
}

// Takes up to `count` out of one slot. Returns how many came out.
export function takeFromSlot(inventory: Inventory, index: number, count: number): number {
  const slot = inventory.slots[index]
  if (!slot || slot.count === 0) return 0
  const taken = Math.min(count, slot.count)
  setSlot(slot, slot.item, slot.count - taken, slot.data)
  return taken
}

// The item in the first slot that has one (a plain one: nothing carrying anything goes onto a belt), which is what is
// taken out of an inventory by whatever pulls from it.
export function firstItem(inventory: Inventory): ItemId {
  for (const slot of inventory.slots) if (slot.count > 0 && slot.data === undefined) return slot.item
  return NO_ITEM
}

// Each kind of item it holds and how many, in item order: the plain ones added up by item, and each that carries
// something on its own, after the plain ones of its item (in slot order).
export function inventoryTotals(inventory: Inventory): Array<{ item: ItemId; count: number; data?: ItemData }> {
  const plain = new Map<ItemId, number>()
  const carrying: Array<{ item: ItemId; count: number; data: ItemData }> = []
  for (const slot of inventory.slots) {
    if (slot.count <= 0) continue
    if (slot.data) carrying.push({ item: slot.item, count: slot.count, data: slot.data })
    else plain.set(slot.item, (plain.get(slot.item) ?? 0) + slot.count)
  }
  const totals: Array<{ item: ItemId; count: number; data?: ItemData }> = [...plain].map(([item, count]) => ({ item, count }))
  return [...totals, ...carrying].sort((a, b) => a.item - b.item)
}

// As it is sent: the item and count of each slot in turn; and, apart, what each slot's item carries ([slot, what], for
// the slots whose item carries anything; none if no item does).
export type InventoryData = ReadonlyArray<readonly [number, ItemData]>

// What an inventory holds now, slot by slot (what each item carries copied, so it stays as it was whatever is done to
// the inventory after): to tell later whether anything in it changed (`slotsChanged`), as its page would see it.
export type SlotsCopy = ReadonlyArray<readonly [ItemId, number, ItemData | undefined]>
export function copySlots(inventory: Inventory): SlotsCopy {
  return inventory.slots.map((slot) => [slot.item, slot.count, slot.count > 0 && slot.data ? copyValue(slot.data) : undefined] as const)
}
export function slotsChanged(copy: SlotsCopy, inventory: Inventory): boolean {
  if (copy.length !== inventory.slots.length) return true
  return inventory.slots.some((slot, i) => {
    const [item, count, data] = copy[i]
    return slot.item !== item || slot.count !== count || !sameData(slot.count > 0 ? slot.data : undefined, data)
  })
}
export function inventoryToWire(inventory: Inventory): number[] {
  const wire: number[] = []
  for (const slot of inventory.slots) wire.push(slot.item, slot.count)
  return wire
}
export function inventoryDataToWire(inventory: Inventory): Array<[number, ItemData]> | undefined {
  const data: Array<[number, ItemData]> = []
  inventory.slots.forEach((slot, i) => {
    if (slot.count > 0 && slot.data) data.push([i, slot.data])
  })
  return data.length > 0 ? data : undefined
}

export function inventoryFromWire(wire: readonly number[], data?: InventoryData, stack = STACK_SIZE): Inventory {
  const slots: Slot[] = []
  for (let i = 0; i + 1 < wire.length; i += 2) {
    const count = wire[i + 1]
    slots.push({ item: count > 0 ? wire[i] : NO_ITEM, count })
  }
  for (const [index, carried] of data ?? []) {
    const slot = slots[index]
    if (slot && slot.count > 0) slot.data = carried
  }
  return { slots, stack }
}

export function cloneInventory(inventory: Inventory): Inventory {
  return { slots: inventory.slots.map((slot) => ({ ...slot })), stack: inventory.stack }
}
