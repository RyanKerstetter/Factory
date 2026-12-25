import type { GameRoom, ServerPlayer } from '@factory/room'
import { inventoryToWire, itemId, setSlot, tileMiddle, waterAt } from '@factory/shared'

// The fishing check's world (see fishing.mjs): the player on the forest's east shore, at the water's edge, the sea to
// the east, at noon, a rod in slot 0 and earthworms in slot 1 (their page told of them).
export function before(room: GameRoom): void {
  room.testing.setTime(14_400)
}

export function after(room: GameRoom, player: ServerPlayer): void {
  const forest = room.terrain.sites[0]
  let x = forest.x
  while (!waterAt(room.terrain, x + 1, forest.y)) x++
  player.position = tileMiddle(x, forest.y)
  setSlot(player.inventory.slots[0], itemId('fishing-rod'), 1)
  setSlot(player.inventory.slots[1], itemId('earthworm'), 30)
  player.page.outbox.push({ k: 'pinv', tick: room.tick, inv: inventoryToWire(player.inventory) })
}
