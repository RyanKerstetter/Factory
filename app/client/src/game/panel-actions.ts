import { SUB } from '@factory/shared'
import type { PanelHandlers } from '../ui/inventory-view.ts'
import type { WaystoneHandlers } from '../ui/waystone-view.ts'
import type { Game } from './context.ts'
import { CRUCIBLE_PANEL } from './buildings/crucible.ts'
import { LUNCHBOX_PANEL } from './buildings/lunchbox.ts'
import type { GameParts } from './parts.ts'
import type { Travel } from './buildings/waystones.ts'

// What the player does in the inventory panels (see ui/inventory-view.ts): sent to the server, with its sound. What goes
// into or out of a crucible or lunchbox the player holds goes by its own command (see crucible.ts and lunchbox.ts: their
// panels are no buildings), and crafting by Crafting.
export function panelActions(game: Game, parts: Pick<GameParts, 'crafting' | 'crucible' | 'lunchbox'>): PanelHandlers {
  const { open, selection, send, sounds, view } = game
  const { crafting, crucible, lunchbox } = parts
  return {
    take: (id, item, max, slot) => {
      if (id === CRUCIBLE_PANEL) return crucible.take(item, max)
      if (id === LUNCHBOX_PANEL) return lunchbox.take(item, max)
      send({ k: 'take', id, item, max, ...(slot !== undefined ? { slot } : {}) })
      sounds.play('move')
    },
    put: (id, item, max, slot) => {
      if (id === CRUCIBLE_PANEL) return slot === undefined ? undefined : crucible.put(slot, max)
      if (id === LUNCHBOX_PANEL) return slot === undefined ? undefined : lunchbox.put(slot, max)
      send({ k: 'put', id, item, max, ...(slot !== undefined ? { slot } : {}) })
      sounds.play('move')
    },
    chest: (id, action) => {
      send({ k: 'chest', id, action })
      sounds.play('pickup')
    },
    rename: (id, chestName) => send({ k: 'rename', id, name: chestName }),
    teleport: (to) => {
      send({ k: 'teleport', to })
    },
    give: (item, count) => {
      send({ k: 'give', item, count })
      sounds.play('pickup')
    },
    slot: (from, to, count) => {
      // Into the open crucible, or out of it (it has no slots of its own to move between).
      if (to.id === CRUCIBLE_PANEL && from.id === 0) return crucible.put(from.i, count)
      if (from.id === CRUCIBLE_PANEL && to.id === 0) return crucible.takeAt(from.i)
      if (from.id === CRUCIBLE_PANEL || to.id === CRUCIBLE_PANEL) return
      // Into the open lunchbox (onto the slot it is dropped on), or out of it (nor does it move things between its own).
      if (to.id === LUNCHBOX_PANEL && from.id === 0) return lunchbox.put(from.i, count, to.i)
      if (from.id === LUNCHBOX_PANEL && to.id === 0) return lunchbox.takeAt(from.i, count)
      if (from.id === LUNCHBOX_PANEL || to.id === LUNCHBOX_PANEL) return
      send({ k: 'slot', from, to, count })
      sounds.play('move')
    },
    drop: (from, count, screen) => {
      if (from.id === CRUCIBLE_PANEL || from.id === LUNCHBOX_PANEL) return
      // Only let go over the world: over the hotbar, the map or anything else on the page, nothing is dropped.
      if (document.elementFromPoint(screen.x, screen.y) !== view.canvas) return
      const rect = view.canvas.getBoundingClientRect()
      const at = view.pick({ x: screen.x - rect.left, y: screen.y - rect.top })
      send({ k: 'drop', from, count, x: Math.round(at.x * SUB), y: Math.round(at.y * SUB) })
    },
    craft: (recipe, times) => crafting.byHand(recipe, times),
    cancelCraft: (recipe, times) => crafting.cancelByHand(recipe, times),
    press: (id, buttonId) => crafting.pressMachine(id, buttonId),
    recipe: (id, number, times) => crafting.machineRecipe(id, number, times),
    select: (slot) => {
      selection.slot = slot
    },
    close: () => open.close(),
  }
}

// What the player does in a waystone's panel (see ui/waystone-view.ts): renaming it, or setting off for another.
export function waystoneActions(game: Game, travel: Travel): WaystoneHandlers {
  const { open, send } = game
  return {
    rename: (id, waystoneName) => send({ k: 'rename', id, name: waystoneName }),
    // Picking where to go sets off, and the panel closes.
    travel: (from, to) => {
      travel.go(from, to)
      open.close()
    },
    close: () => open.close(),
  }
}
