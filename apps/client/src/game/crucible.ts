import { CRUCIBLE_SETUP, crucibleHolds, ingotsIn, meltWorth, NO_ITEM, REFUSALS, type Inventory, type ItemId } from '../../../../packages/shared/src/index.ts'
import type { BuildingPanelView } from '../ui/inventory-view.ts'
import type { Game } from './context.ts'

// The ID the open crucible's panel goes by in the panels (it is no building: see `Crucible`).
export const CRUCIBLE_PANEL = -1

// The crucible the player holds, opened with a right click (see Use.place): its panel, with each one thing in it, and
// what goes in and comes out, by the `crucible` command (for the crucible in that slot of the player's).
export class Crucible {
  constructor(private readonly game: Game) {}

  // The panel of the crucible in the player's `slot`: its slots, each one thing in it (in item order), beside the
  // player's inventory.
  panel(slot: number, player: Inventory): BuildingPanelView {
    const contents = crucibleHolds(player.slots[slot]?.item ?? NO_ITEM)?.contents ?? []
    const slots = Array.from({ length: CRUCIBLE_SETUP.slots }, (_, i) => (i < contents.length ? { item: contents[i], count: 1 } : { item: NO_ITEM, count: 0 }))
    return { id: CRUCIBLE_PANEL, kind: 'crucible', title: 'Crucible', slots, acceptsDeposits: true, inReach: true }
  }

  // Up to `max` of what is in the player's slot `from` into the open crucible, one at a time, as many as it has room for
  // (in ingots' worth: a plate takes two, a gear four).
  put(from: number, max: number): void {
    const { hud, send, sounds } = this.game
    const open = this.game.open.crucible
    if (open === undefined || from === open) return
    const player = this.game.predictedInventory()
    const held = player.slots[from]
    const contents = crucibleHolds(player.slots[open]?.item ?? NO_ITEM)?.contents
    if (!held || held.count === 0 || !contents) return
    if (!CRUCIBLE_SETUP.melts.has(held.item)) return void hud.toast(REFUSALS.notMeltable, 'error')
    const room = Math.floor((CRUCIBLE_SETUP.slots - ingotsIn(contents)) / meltWorth(held.item))
    if (room <= 0) return void hud.toast(REFUSALS.crucibleFull, 'error')
    for (let i = 0; i < Math.min(max, held.count, room); i++) send({ k: 'crucible', slot: open, action: 'put', i: from })
    sounds.play('move')
  }

  // Up to `max` of an item out of the open crucible (a click on it).
  take(item: ItemId, max: number): void {
    const open = this.game.open.crucible
    const contents = open === undefined ? undefined : crucibleHolds(this.game.predictedInventory().slots[open]?.item ?? NO_ITEM)?.contents
    const index = contents?.indexOf(item) ?? -1
    if (open === undefined || !contents || index < 0) return
    // Each one taken out leaves the next of its kind where it was (they are kept in item order).
    const count = Math.min(max, contents.filter((one) => one === item).length)
    for (let i = 0; i < count; i++) this.game.send({ k: 'crucible', slot: open, action: 'take', i: index })
    this.game.sounds.play('move')
  }

  // The one thing at `index` in the open crucible out of it (dragged out).
  takeAt(index: number): void {
    const open = this.game.open.crucible
    if (open === undefined) return
    this.game.send({ k: 'crucible', slot: open, action: 'take', i: index })
    this.game.sounds.play('move')
  }
}
