import type { GameRoom, ServerPlayer } from '@factory/room'
import {
  ARMOR_SLOT,
  chunkOfTile,
  createEntity,
  inventoryToWire,
  itemId,
  ITEMS,
  matches,
  PET_SLOT,
  QUEST_AREAS,
  setSlot,
  type ChestEntity,
} from '@factory/shared'

// The gear check's world (see gear.mjs): a chest at (2, 2) beside the spawn, with what the first area's last quest asks
// for in it (for the quests check: see quests.mjs), at noon; the player wearing a wolf helmet,
// leather armour and leather boots, holding an axe (hotbar slot 0), with a wolf in the pet slot, and in their
// inventory arrows, bread, a gnarled band, a straw golem and poison bolts (slots 12 to 16; their page told of it all).

export const CHEST = 61_000

export function before(room: GameRoom): void {
  room.testing.setTime(14_400)
  room.growth.grow(chunkOfTile(2, 2))
  const there = room.world.entityAt(2, 2)
  if (there) room.world.removeEntity(there.id)
  const chest = createEntity(CHEST, 'chest', 2, 2, 0) as ChestEntity
  const [{ last, quests }] = QUEST_AREAS
  quests
    .find(({ key }) => key === last)!
    .goals.forEach(({ match, count }, index) => setSlot(chest.inv.slots[index], ITEMS.find(({ id }) => matches(match, id))!.id, count))
  room.world.addEntity(chest)
}

export function after(room: GameRoom, player: ServerPlayer): void {
  const slots = player.inventory.slots
  setSlot(slots[ARMOR_SLOT], itemId('wolf-helmet'), 1)
  setSlot(slots[ARMOR_SLOT + 1], itemId('leather-armor'), 1)
  setSlot(slots[ARMOR_SLOT + 2], itemId('leather-boots'), 1)
  setSlot(slots[0], itemId('axe'), 1)
  setSlot(slots[PET_SLOT], itemId('pet-wolf'), 1)
  setSlot(slots[12], itemId('arrow'), 20)
  setSlot(slots[13], itemId('bread'), 3)
  setSlot(slots[14], itemId('gnarled-band'), 1)
  setSlot(slots[15], itemId('straw-golem'), 1)
  setSlot(slots[16], itemId('poison-bolt'), 7)
  player.page.outbox.push({ k: 'pinv', tick: room.tick, inv: inventoryToWire(player.inventory) })
}
