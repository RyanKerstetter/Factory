import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { chunkOfTile, countOf, createEntity, itemId, RACK_OUTPUT, type Entity } from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

// A right click on a building is one command, `use`, and what it does is the building's own rule on the server (see
// the room's building-rules.ts); the kinds that take one are those marked `use` in buildings.ts (the room checks the two
// agree as it loads).

// A room with buildings put down beside the spawn before the player comes, on ground grown first.
function withBuildings(code: string, entities: readonly Entity[]): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { animals: false, plants: false })
  for (const entity of entities) room.growth.grow(chunkOfTile(entity.x, entity.y))
  for (const entity of entities) room.world.addEntity(entity)
  const client = new TestClient(room, 'Ruth')
  run(room, [client], 5)
  return { room, client }
}

test('a right click on a drying rack with a dried hide on it takes the hide off (onto the ground, as a hit does), and the rack stays', () => {
  const rack = createEntity(900_001, 'rack', 1, 0, 0) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }
  rack.inv.slots[RACK_OUTPUT] = { item: itemId('dried-hide'), count: 1 }
  const { room, client } = withBuildings('USERACK', [rack])
  client.command({ k: 'use', id: rack.id, slot: -1 })
  run(room, [client], 5)
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('dried-hide')), 1, 'the dried hide is theirs')
  const now = room.world.entity(rack.id) as typeof rack
  assert.equal(now.inv.slots[RACK_OUTPUT].count, 0)
  assert.equal(now.kind, 'rack')
  assert.deepEqual(differingChunks(room, client), [])
})

test('a right click on a building that takes none is turned down, and one out of reach too', () => {
  const chest = createEntity(900_002, 'chest', 1, 0, 0)
  const gate = createEntity(900_003, 'gate', 40, 0, 0)
  const { room, client } = withBuildings('USENONE', [chest, gate])
  client.command({ k: 'use', id: chest.id, slot: -1 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'nothing')
  client.command({ k: 'use', id: gate.id, slot: -1 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'reach')
})
