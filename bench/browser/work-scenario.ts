import type { GameRoom, ServerPlayer } from '@factory/room'
import {
  ALTAR_CORE,
  ALTAR_RECIPES,
  chunkOfTile,
  createEntity,
  inventoryToWire,
  ITEMS,
  matches,
  STACK_SIZE,
  stackLimit,
  STATION_RECIPES,
  type BuildingKind,
  type Entity,
  type ItemId,
  type Match,
} from '@factory/shared'

// The work check's world (see work.mjs and the smoke plugin in browser.mjs, which runs these in the singleplayer
// worker): an oak workbench at (2, 0), a gate at (2, 2) and an altar at (-3, -3) beside the spawn, the altar with a
// ritual's worth twice over on pedestals round it (of the rituals, the one with no liquid that takes the fewest
// things), at noon; and the player given enough for three of an oak
// workbench recipe (one with no tool, no liquid, and a time to watch).

export const OAK_WORKBENCH = 60_000
export const ALTAR = 60_001
export const GATE = 60_002

const itemFor = (match: Match): ItemId => (typeof match === 'number' ? match : ITEMS.find((item) => matches(match, item.id))!.id)

function made(id: number, kind: BuildingKind, x: number, y: number, slots: Record<number, [ItemId, number]> = {}): Entity {
  const entity = createEntity(id, kind, x, y, 0) as Entity & { inv?: { slots: Array<{ item: number; count: number }> } }
  for (const [slot, [item, count]] of Object.entries(slots)) entity.inv!.slots[Number(slot)] = { item, count }
  return entity
}

export function before(room: GameRoom): void {
  room.testing.setTime(14_400)
  const ritual = ALTAR_RECIPES.filter((one) => one.liquids.length === 0 && stackLimit(one.output, STACK_SIZE) >= 2 * one.count).sort(
    (a, b) => a.inputs.reduce((sum, [, need]) => sum + need, 0) - b.inputs.reduce((sum, [, need]) => sum + need, 0),
  )[0]!
  const altar = made(ALTAR, 'altar', -3, -3, ritual.onAltar ? { [ALTAR_CORE]: [ritual.onAltar.item, 2 * ritual.onAltar.count] } : {})
  const pedestals: Entity[] = []
  const spots: Array<[number, number]> = []
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx !== 0 || dy !== 0) spots.push([altar.x + dx, altar.y + dy])
  for (const [match, need] of ritual.inputs) {
    const item = itemFor(match)
    for (let left = 2 * need; left > 0;) {
      const count = Math.min(left, stackLimit(item, STACK_SIZE))
      const [x, y] = spots.shift()!
      pedestals.push(made(60_010 + pedestals.length, 'pedestal', x, y, { 0: [item, count] }))
      left -= count
    }
  }
  const all = [made(OAK_WORKBENCH, 'oak-workbench', 2, 0), made(GATE, 'gate', 2, 2), altar, ...pedestals]
  for (const entity of all) room.growth.grow(chunkOfTile(entity.x, entity.y))
  for (const entity of all) {
    const there = room.world.entityAt(entity.x, entity.y)
    if (there) room.world.removeEntity(there.id)
    room.world.addEntity(entity)
  }
}

export function after(room: GameRoom, player: ServerPlayer): void {
  const recipe = STATION_RECIPES['oak-workbench'].find(
    (one) => !one.tool && !one.liquid && one.ticks > 20 && stackLimit(one.output, STACK_SIZE) >= 3 * one.count,
  )!
  recipe.inputs.forEach(([match, need], slot) => (player.inventory.slots[slot] = { item: itemFor(match), count: 3 * need }))
  player.page.outbox.push({ k: 'pinv', tick: room.tick, inv: inventoryToWire(player.inventory) })
}
