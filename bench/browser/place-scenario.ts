import type { GameRoom, ServerPlayer } from '@factory/room'
import { chunkOfTile, createEntity, cropOfSeed, growthNeeded, inventoryToWire, itemId, FOOD_SLOT, setSlot, type Entity } from '@factory/shared'

// The placing check's world (see place.mjs), and the sitting check's (sit.mjs): the ground round the spawn cleared of
// plants and rocks, empty farmland at (3, -2), farmland with its wheat grown at (1, 0) and a chair at (-2, -4), at
// noon; the player hurt, with acorns, berries, wheat seeds and a chest in the first four hotbar slots, and berries in
// the food slot.

export const PLOT = 62_000
export const GROWN = 62_001
export const CHAIR = 62_002
// The ground cleared: every tile this far from the spawn's tile, each way.
const CLEARED = 4

export function before(room: GameRoom): void {
  room.testing.setTime(14_400)
  for (const [x, y] of [
    [-CLEARED, -CLEARED],
    [CLEARED, -CLEARED],
    [-CLEARED, CLEARED],
    [CLEARED, CLEARED],
  ])
    room.growth.grow(chunkOfTile(x, y))
  for (let y = -CLEARED; y <= CLEARED; y++) {
    for (let x = -CLEARED; x <= CLEARED; x++) {
      const there = room.world.entityAt(x, y)
      if (there) room.world.removeEntity(there.id)
    }
  }
  room.world.addEntity(createEntity(PLOT, 'plot', 3, -2, 0))
  const wheat = cropOfSeed(itemId('wheat-seed'))!
  const grown = createEntity(GROWN, 'plot', 1, 0, 0) as Extract<Entity, { kind: 'plot' }>
  grown.crop = wheat.id
  grown.growth = growthNeeded(wheat.growTicks)
  room.world.addEntity(grown)
  room.world.addEntity(createEntity(CHAIR, 'chair', -2, -4, 0))
}

export function after(room: GameRoom, player: ServerPlayer): void {
  const slots = player.inventory.slots
  setSlot(slots[0], itemId('acorn'), 12)
  setSlot(slots[1], itemId('berries'), 3)
  setSlot(slots[2], itemId('wheat-seed'), 2)
  setSlot(slots[3], itemId('chest'), 1)
  setSlot(slots[FOOD_SLOT], itemId('berries'), 2)
  player.health = 50
  player.page.outbox.push({ k: 'pinv', tick: room.tick, inv: inventoryToWire(player.inventory) })
}
