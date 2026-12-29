import type { GameRoom, ServerPlayer } from '@factory/room'
import { inventoryToWire, RECIPES, setSlot } from '@factory/shared'

// The hand crafting check's world (see craft.mjs): the player given enough for ten each of the two hand recipes that
// take the longest, in their inventory from slot 12 on, at noon.

export function before(room: GameRoom): void {
  room.testing.setTime(14_400)
}

export function after(room: GameRoom, player: ServerPlayer): void {
  const slots = player.inventory.slots
  let slot = 12
  for (const recipe of [...RECIPES].sort((a, b) => b.ticks - a.ticks).slice(0, 2)) {
    for (const [item, need] of recipe.inputs) setSlot(slots[slot++], item, 10 * need)
  }
  player.page.outbox.push({ k: 'pinv', tick: room.tick, inv: inventoryToWire(player.inventory) })
}
