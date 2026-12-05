import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  countOf,
  FENCE_E,
  FENCE_S,
  FENCE_W,
  fenceMask,
  itemId,
  PUNCH_COOLDOWN_TICKS,
  solidIn,
  STATION_RECIPES,
  SUB,
  type Entity,
} from '../packages/shared/src/index.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// A builder near the tiles round 2, 2, carrying what was asked for (slot by slot).
function builder(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { dropsOnGround: false, animals: false, plants: false })
  const client = new TestClient(room, 'Builder')
  run(room, [client], 5)
  client.player.position = center(3, 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

const slotOf = (client: TestClient, key: string): number => client.player.inventory.slots.findIndex((held) => held.count > 0 && held.item === itemId(key))

// Hits a building with what is in a slot until it comes down (or `most` hits), as the page sends them.
function hitDown(room: GameRoom, client: TestClient, id: number, slot: number, most = 40): void {
  for (let i = 0; i < most && room.world.entity(id); i++) {
    client.command({ k: 'punch', id, slot })
    run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  }
}

test('stone and brick walls are made at the carpenter’s bench from stone and from bricks', () => {
  const inputs = (key: string) => STATION_RECIPES.carpenter.find((one) => one.output === itemId(key))?.inputs.map(([item]) => item)
  assert.deepEqual(inputs('stone-wall'), [itemId('stone')])
  assert.deepEqual(inputs('brick-wall'), [itemId('brick')])
})

test('stone and brick walls join any wall or door beside them, stand in the way as a wooden wall does, and come down only to a pickaxe', () => {
  const { room, client } = builder('MASONRY', { 'stone-wall': 2, 'brick-wall': 1, 'wood-wall': 1, 'wood-door': 1, axe: 1, pickaxe: 1 })
  for (const [key, x, y] of [['stone-wall', 2, 2], ['brick-wall', 3, 2], ['wood-wall', 4, 2], ['wood-door', 5, 2], ['stone-wall', 2, 3]] as const) {
    client.command({ k: 'place', x, y, slot: slotOf(client, key) })
    run(room, [client], 3)
  }
  const kindAt = (x: number, y: number) => room.world.entityAt(x, y)?.kind
  assert.deepEqual([2, 3, 4, 5].map((x) => kindAt(x, 2)), ['stone-wall', 'brick-wall', 'wood-wall', 'wood-door'])
  assert.equal(fenceMask(kindAt, 2, 2), FENCE_E | FENCE_S, 'the stone wall joins the brick wall and the stone wall below it')
  assert.equal(fenceMask(kindAt, 3, 2), FENCE_E | FENCE_W, 'the brick wall joins the stone wall and the wooden one')
  const solid = solidIn(room.world)
  assert.ok(solid(3, 2), 'a brick wall is in the way')
  assert.deepEqual(solid(3, 2), solid(4, 2), 'just as a wooden wall joined the same way is')
  // An axe does nothing to a brick wall; a pickaxe takes it down, and it is given back.
  const brick = room.world.entityAt(3, 2)!
  client.command({ k: 'punch', id: brick.id, slot: slotOf(client, 'axe') })
  run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  assert.equal(client.results.at(-1)?.why, 'needsPickaxe')
  hitDown(room, client, brick.id, slotOf(client, 'pickaxe'))
  assert.equal(room.world.entity(brick.id), undefined, 'down to a pickaxe')
  assert.equal(countOf(client.player.inventory, itemId('brick-wall')), 1, 'and given back')
  assert.deepEqual(differingChunks(room, client), [])
})

test('the chest, the target dummy and the armour stand are made at the carpenter’s bench, and no longer at the workbench', () => {
  for (const key of ['chest', 'target-dummy', 'armor-stand']) {
    assert.ok(STATION_RECIPES.carpenter.some((one) => one.output === itemId(key)), `${key} at the carpenter’s bench`)
    assert.ok(!STATION_RECIPES.workbench.some((one) => one.output === itemId(key)), `${key} not at the workbench`)
  }
})

test('an armour stand wears a helmet, body armour and boots, one of each in its own slot, and nothing else; broken, it gives them back', () => {
  const { room, client } = builder('STAND', { 'armor-stand': 1, 'bronze-helmet': 2, 'bronze-plate-armor': 1, 'leather-boots': 1, string: 5, axe: 1 })
  client.command({ k: 'place', x: 2, y: 2, slot: 0 })
  run(room, [client], 3)
  const stand = room.world.entityAt(2, 2)!
  assert.equal(stand.kind, 'armor-stand')
  for (const key of ['bronze-plate-armor', 'leather-boots', 'string', 'bronze-helmet']) client.command({ k: 'put', id: stand.id, item: itemId(key), max: 5 })
  run(room, [client], 3)
  const worn = (room.world.entity(stand.id) as Extract<Entity, { kind: 'armor-stand' }>).inv.slots.map((slot) => [slot.item, slot.count])
  assert.deepEqual(worn, [[itemId('bronze-helmet'), 1], [itemId('bronze-plate-armor'), 1], [itemId('leather-boots'), 1]], 'head, body, feet')
  assert.equal(countOf(client.player.inventory, itemId('bronze-helmet')), 1, 'one helmet at a time')
  assert.equal(countOf(client.player.inventory, itemId('string')), 5, 'and nothing that is not armour')
  // Taken off again, and put back.
  client.command({ k: 'take', id: stand.id, item: itemId('leather-boots'), max: 1 })
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId('leather-boots')), 1)
  client.command({ k: 'put', id: stand.id, item: itemId('leather-boots'), max: 1 })
  run(room, [client], 3)
  assert.deepEqual(differingChunks(room, client), [])
  // Saved and loaded, it still wears it all.
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false })
  assert.deepEqual((loaded.world.entity(stand.id) as Extract<Entity, { kind: 'armor-stand' }>).inv.slots.map((slot) => [slot.item, slot.count]), worn)
  // An axe takes it down, and what it wore comes back with it.
  hitDown(room, client, stand.id, slotOf(client, 'axe'))
  assert.equal(room.world.entity(stand.id), undefined)
  for (const [key, count] of [['armor-stand', 1], ['bronze-helmet', 2], ['bronze-plate-armor', 1], ['leather-boots', 1]] as const) {
    assert.equal(countOf(client.player.inventory, itemId(key)), count, key)
  }
})
