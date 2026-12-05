import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import { boundsOf, BUILDINGS, itemId, SUB, type BuildingKind } from '../packages/shared/src/index.ts'
import { CommandSchema } from '../packages/shared/src/protocol-schemas.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

function builder(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { dropsOnGround: false, animals: false, plants: false })
  const client = new TestClient(room, 'Turner')
  run(room, [client], 5)
  client.player.position = center(3, 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

test('what is put down faces the way it was turned (R), if its kind turns; a wall, which takes its shape from what it joins, does not', () => {
  const { room, client } = builder('TURN', { chest: 1, 'armor-stand': 1, 'straw-mat': 1, 'stone-wall': 1 })
  client.command({ k: 'place', x: 2, y: 3, slot: 0, dir: 1 })
  client.command({ k: 'place', x: 3, y: 3, slot: 1, dir: 3 })
  client.command({ k: 'place', x: 4, y: 3, slot: 2, dir: 2 })
  client.command({ k: 'place', x: 5, y: 3, slot: 3, dir: 1 })
  run(room, [client], 3)
  const dirAt = (x: number, y: number) => room.world.entityAt(x, y)?.dir
  assert.deepEqual([2, 3, 4, 5].map((x) => room.world.entityAt(x, 3)?.kind), ['chest', 'armor-stand', 'straw-mat', 'stone-wall'])
  assert.deepEqual([2, 3, 4].map((x) => dirAt(x, 3)), [1, 3, 2], 'turned')
  assert.equal(dirAt(5, 3), 0, 'a wall is not turned')
  // The page sees them turned just the same; and saved and loaded (a machine too), they stay turned.
  assert.deepEqual(differingChunks(room, client), [])
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false })
  assert.deepEqual([2, 3, 4, 5].map((x) => loaded.world.entityAt(x, 3)?.dir), [1, 3, 2, 0])
})

test('every kind put down turns, but what takes its shape from what it joins, and what grows', () => {
  const joined: BuildingKind[] = ['fence', 'gate', 'wood-wall', 'wood-door', 'stone-wall', 'brick-wall', 'wood-floor', 'stone-floor', 'pipe']
  for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
    const def = BUILDINGS[kind]
    if (def.natural) assert.equal(def.rotatable, false, `${kind} grows`)
    else if (joined.includes(kind)) assert.equal(def.rotatable, false, `${kind} joins`)
    else if (def.breakable) assert.equal(def.rotatable, true, `${kind} turns`)
  }
})

test('a solid building stands in the way turned as it faces: a drying rack turned a quarter runs north to south', () => {
  const [[left, top, right, bottom]] = boundsOf('rack')!
  assert.ok(right - left > bottom - top, 'made running east to west')
  const [turned] = boundsOf('rack', 1)!
  assert.deepEqual(turned, [SUB - bottom, left, SUB - top, right])
  assert.deepEqual(boundsOf('rack', 2), boundsOf('rack'), 'half round, it stands as it was')
})

test('a place command may say which way it faces, one of the four', () => {
  assert.ok(CommandSchema.safeParse({ k: 'place', x: 1, y: 2, slot: 0, dir: 3 }).success)
  assert.ok(CommandSchema.safeParse({ k: 'place', x: 1, y: 2, slot: 0 }).success)
  assert.ok(!CommandSchema.safeParse({ k: 'place', x: 1, y: 2, slot: 0, dir: 4 }).success)
})
