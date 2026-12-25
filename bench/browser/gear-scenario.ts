import type { GameRoom, ServerPlayer } from '@factory/room'
import { ARMOR_SLOT, chunkOfTile, createEntity, inventoryToWire, itemId, PET_SLOT, setSlot } from '@factory/shared'

// The gear check's world (see gear.mjs): a chest at (2, 2) beside the spawn, at noon; the player wearing a wolf helmet,
// leather armour and leather boots, holding an axe (hotbar slot 0), with a wolf in the pet slot (their page told of it).

export const CHEST = 61_000

export function before(room: GameRoom): void {
  room.testing.setTime(14_400)
  room.growth.grow(chunkOfTile(2, 2))
  const there = room.world.entityAt(2, 2)
  if (there) room.world.removeEntity(there.id)
  room.world.addEntity(createEntity(CHEST, 'chest', 2, 2, 0))
}

export function after(room: GameRoom, player: ServerPlayer): void {
  const slots = player.inventory.slots
  setSlot(slots[ARMOR_SLOT], itemId('wolf-helmet'), 1)
  setSlot(slots[ARMOR_SLOT + 1], itemId('leather-armor'), 1)
  setSlot(slots[ARMOR_SLOT + 2], itemId('leather-boots'), 1)
  setSlot(slots[0], itemId('axe'), 1)
  setSlot(slots[PET_SLOT], itemId('pet-wolf'), 1)
  player.page.outbox.push({ k: 'pinv', tick: room.tick, inv: inventoryToWire(player.inventory) })
}
