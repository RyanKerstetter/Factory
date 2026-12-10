import { emptyLunchbox, fitsLunchbox, inventoryFromWire, NO_ITEM, REFUSALS, type Inventory, type ItemId } from '../../../../packages/shared/src/index.ts'
import type { BuildingPanelView } from '../ui/inventory-view.ts'
import type { Game } from './context.ts'

// The ID the open lunchbox's panel goes by in the panels (it is no building: see `Lunchbox`).
export const LUNCHBOX_PANEL = -2

// What is in each lunchbox the player has had that holds something, as the server last said (it says with their
// inventory: see 'pinv'), by its item number.
const heard = new Map<ItemId, Inventory>()

// What the server says is in the lunchboxes in the player's inventory.
export function hearLunchboxes(lunch: ReadonlyArray<readonly [number, readonly number[]]> | undefined): void {
  for (const [item, wire] of lunch ?? []) heard.set(item, inventoryFromWire(wire))
}

// What is in a lunchbox, as far as the page knows (nothing, for the empty lunchbox or one it has not heard of).
export function lunchboxContents(item: ItemId): Inventory {
  return heard.get(item) ?? emptyLunchbox()
}

// The lunchbox the player holds, opened with a right click (see Use.place): its panel, with its slots, and what goes
// in and comes out, by the `lunchbox` command (for the lunchbox in that slot of the player's).
export class Lunchbox {
  constructor(private readonly game: Game) {}

  // The panel of the lunchbox in the player's `slot`.
  panel(slot: number, player: Inventory): BuildingPanelView {
    const contents = lunchboxContents(player.slots[slot]?.item ?? NO_ITEM)
    return { id: LUNCHBOX_PANEL, kind: 'lunchbox', title: 'Lunchbox', slots: contents.slots, acceptsDeposits: true, inReach: true }
  }

  // Up to `max` of what is in the player's slot `from` into the open lunchbox: into its slot `to`, if given.
  put(from: number, max: number, to?: number): void {
    const { hud, send, sounds } = this.game
    const open = this.game.open.lunchbox
    if (open === undefined || from === open) return
    const held = this.game.predictedInventory().slots[from]
    if (!held || held.count === 0) return
    if (!fitsLunchbox(held.item)) return void hud.toast(REFUSALS.notLunchFood, 'error')
    send({ k: 'lunchbox', slot: open, action: 'put', i: from, count: Math.min(max, held.count), ...(to !== undefined ? { to } : {}) })
    sounds.play('move')
  }

  // Up to `max` of an item out of the open lunchbox (a click on it): from the first of its slots holding it.
  take(item: ItemId, max: number): void {
    const open = this.game.open.lunchbox
    if (open === undefined) return
    const contents = lunchboxContents(this.game.predictedInventory().slots[open]?.item ?? NO_ITEM)
    const index = contents.slots.findIndex((slot) => slot.count > 0 && slot.item === item)
    if (index >= 0) this.takeAt(index, max)
  }

  // Up to `count` of what is in the open lunchbox's slot `index` out of it (dragged out).
  takeAt(index: number, count: number): void {
    const open = this.game.open.lunchbox
    if (open === undefined) return
    const there = lunchboxContents(this.game.predictedInventory().slots[open]?.item ?? NO_ITEM).slots[index]
    if (!there || there.count === 0) return
    this.game.send({ k: 'lunchbox', slot: open, action: 'take', i: index, count: Math.max(1, Math.min(count, there.count)) })
    this.game.sounds.play('move')
  }
}
