import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import { TPS, tileKey } from '../packages/shared/src/index.ts'
import { run, TestClient } from './helpers.ts'

test('clay dug up on a river bank comes back on the same spot about 10 minutes later, not before', () => {
  const room = new GameRoom('CLAY', 11, { wildAnimals: false })
  const client = new TestClient(room, 'Potter')
  run(room, [client], 2)
  const all = [...room.world.ofKind('clay')]
  assert.ok(all.length > 0, 'clay by the rivers')
  const clay = all[0]
  const spot = { x: clay.x, y: clay.y }
  room.world.removeEntity(clay.id)
  // Noticed gone at the next look.
  run(room, [client], 5 * TPS + 1)
  const gone = (room as unknown as { regrowGone: Map<number, number> }).regrowGone
  const since = gone.get(tileKey(spot.x, spot.y))
  assert.notEqual(since, undefined, 'noticed gone')
  // Just short of 10 minutes: not yet.
  gone.set(tileKey(spot.x, spot.y), room.tick - (10 * 60 * TPS - 10 * TPS))
  run(room, [client], 5 * TPS + 1)
  assert.equal(room.world.entityAt(spot.x, spot.y), undefined, 'not back yet')
  // 10 minutes on: back where it was.
  gone.set(tileKey(spot.x, spot.y), room.tick - 10 * 60 * TPS)
  run(room, [client], 5 * TPS + 1)
  assert.equal(room.world.entityAt(spot.x, spot.y)?.kind, 'clay', 'back on its spot')
})
