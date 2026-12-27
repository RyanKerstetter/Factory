import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  countOf,
  createEntity,
  FENCE_E,
  FENCE_S,
  FENCE_W,
  fenceMask,
  hpOf,
  itemId,
  PUNCH_COOLDOWN_TICKS,
  solidIn,
  STATION_RECIPES,
  SUB,
  TPS,
  type Entity,
} from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// A builder near the tiles round 2, 2, carrying what was asked for (slot by slot).
function builder(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { animals: false, plants: false })
  const client = new TestClient(room, 'Builder')
  run(room, [client], 5)
  client.player.position = center(3, 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

const slotOf = (client: TestClient, key: string): number => client.player.inventory.slots.findIndex((held) => held.count > 0 && held.item === itemId(key))

test('stone and brick walls are made at the carpenter’s bench', () => {
  for (const key of ['stone-wall', 'brick-wall'])
    assert.ok(
      STATION_RECIPES.carpenter.some((one) => one.output === itemId(key)),
      key,
    )
})

test('stone and brick walls join any wall or door beside them, stand in the way as a wooden wall does, and come down only to the building hammer', () => {
  const { room, client } = builder('MASONRY', { 'stone-wall': 2, 'brick-wall': 1, 'wood-wall': 1, 'wood-door': 1, axe: 1, pickaxe: 1, 'building-hammer': 1 })
  for (const [key, x, y] of [
    ['stone-wall', 2, 2],
    ['brick-wall', 3, 2],
    ['wood-wall', 4, 2],
    ['wood-door', 5, 2],
    ['stone-wall', 2, 3],
  ] as const) {
    client.command({ k: 'place', x, y, slot: slotOf(client, key) })
    run(room, [client], 3)
  }
  const kindAt = (x: number, y: number) => room.world.entityAt(x, y)?.kind
  assert.deepEqual(
    [2, 3, 4, 5].map((x) => kindAt(x, 2)),
    ['stone-wall', 'brick-wall', 'wood-wall', 'wood-door'],
  )
  assert.equal(fenceMask(kindAt, 2, 2), FENCE_E | FENCE_S, 'the stone wall joins the brick wall and the stone wall below it')
  assert.equal(fenceMask(kindAt, 3, 2), FENCE_E | FENCE_W, 'the brick wall joins the stone wall and the wooden one')
  const solid = solidIn(room.world)
  assert.ok(solid(3, 2), 'a brick wall is in the way')
  assert.deepEqual(solid(3, 2), solid(4, 2), 'just as a wooden wall joined the same way is')
  // An axe or a pickaxe does nothing to a brick wall; the building hammer takes it down, and it is given back.
  const brick = room.world.entityAt(3, 2)!
  for (const tool of ['axe', 'pickaxe']) {
    client.command({ k: 'punch', id: brick.id, slot: slotOf(client, tool) })
    run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
    assert.equal(client.results.at(-1)?.why, 'needsHammer', tool)
  }
  client.hammerDown(brick.id, slotOf(client, 'building-hammer'))
  assert.equal(room.world.entity(brick.id), undefined, 'down to the hammer')
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('brick-wall')), 1, 'and given back')
  assert.deepEqual(differingChunks(room, client), [])
})

test('the chest, the target dummy and the armour stand are made at the carpenter’s bench, and no longer at the oak workbench', () => {
  for (const key of ['chest', 'target-dummy', 'armor-stand']) {
    assert.ok(
      STATION_RECIPES.carpenter.some((one) => one.output === itemId(key)),
      `${key} at the carpenter’s bench`,
    )
    assert.ok(!STATION_RECIPES['oak-workbench'].some((one) => one.output === itemId(key)), `${key} not at the oak workbench`)
  }
})

test('an armour stand wears a helmet, body armour and boots, one of each in its own slot, and nothing else; broken, it gives them back', () => {
  const { room, client } = builder('STAND', {
    'armor-stand': 1,
    'bronze-helmet': 2,
    'bronze-plate-armor': 1,
    'leather-boots': 1,
    stone: 5,
    'building-hammer': 1,
  })
  client.command({ k: 'place', x: 2, y: 2, slot: 0 })
  run(room, [client], 3)
  const stand = room.world.entityAt(2, 2)!
  assert.equal(stand.kind, 'armor-stand')
  for (const key of ['bronze-plate-armor', 'leather-boots', 'stone', 'bronze-helmet']) client.command({ k: 'put', id: stand.id, item: itemId(key), max: 5 })
  run(room, [client], 3)
  const worn = (room.world.entity(stand.id) as Extract<Entity, { kind: 'armor-stand' }>).inv.slots.map((slot) => [slot.item, slot.count])
  assert.deepEqual(
    worn,
    [
      [itemId('bronze-helmet'), 1],
      [itemId('bronze-plate-armor'), 1],
      [itemId('leather-boots'), 1],
    ],
    'head, body, feet',
  )
  assert.equal(countOf(client.player.inventory, itemId('bronze-helmet')), 1, 'one helmet at a time')
  assert.equal(countOf(client.player.inventory, itemId('stone')), 5, 'and nothing that is not armour')
  // Taken off again, and put back.
  client.command({ k: 'take', id: stand.id, item: itemId('leather-boots'), max: 1 })
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId('leather-boots')), 1)
  client.command({ k: 'put', id: stand.id, item: itemId('leather-boots'), max: 1 })
  run(room, [client], 3)
  assert.deepEqual(differingChunks(room, client), [])
  // Saved and loaded, it still wears it all.
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false })
  assert.deepEqual(
    (loaded.world.entity(stand.id) as Extract<Entity, { kind: 'armor-stand' }>).inv.slots.map((slot) => [slot.item, slot.count]),
    worn,
  )
  // The building hammer takes it down, and what it wore comes back with it.
  client.hammerDown(stand.id, slotOf(client, 'building-hammer'))
  assert.equal(room.world.entity(stand.id), undefined)
  client.gather()
  for (const [key, count] of [
    ['armor-stand', 1],
    ['bronze-helmet', 2],
    ['bronze-plate-armor', 1],
    ['leather-boots', 1],
  ] as const) {
    assert.equal(countOf(client.player.inventory, itemId(key)), count, key)
  }
})

// A wall put down and hit once with the building hammer (not brought down): the builder, the room, the wall's id and
// how much hp it has whole.
function hitWall(code: string): { room: GameRoom; client: TestClient; id: number; whole: number } {
  const { room, client } = builder(code, { 'wood-wall': 1, 'building-hammer': 1 })
  client.command({ k: 'place', x: 2, y: 2, slot: slotOf(client, 'wood-wall') })
  run(room, [client], 3)
  const wall = room.world.entityAt(2, 2)!
  const whole = hpOf(wall)
  client.command({ k: 'hammer', x: 2, y: 2, slot: slotOf(client, 'building-hammer') })
  run(room, [client], 2)
  assert.ok(room.world.entity(wall.id) && hpOf(room.world.entity(wall.id)!) < whole, 'hit, and still standing')
  return { room, client, id: wall.id, whole }
}

test('a structure hit once with the building hammer heals whole again by itself, 5 seconds after the hit', () => {
  const { room, client, id, whole } = hitWall('MEND')
  run(room, [client], 4 * TPS)
  assert.ok(hpOf(room.world.entity(id)!) < whole, 'not yet, 4 seconds on')
  run(room, [client], 1.5 * TPS)
  assert.equal(hpOf(room.world.entity(id)!), whole, 'whole again, 5 seconds on')
})

test('a world loaded with a structure not whole: it heals too, as if it had just been hit', () => {
  const { room, whole } = hitWall('MENDLOAD')
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false })
  const wall = loaded.world.entityAt(2, 2)!
  assert.ok(hpOf(wall) < whole, 'saved as it was hit')
  for (let i = 0; i < 6 * TPS; i++) loaded.step()
  assert.equal(hpOf(loaded.world.entity(wall.id)!), whole, 'whole again after loading')
})

test('a world loaded with something lying loose on the ground (which has no hp) does not try to heal it', () => {
  const room = new GameRoom('MENDLOOSE', 11, { animals: false, plants: false })
  room.world.addEntity(createEntity(900_010, 'loose', 2, 2, 0, itemId('wood-spear')))
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false, plants: false })
  const client = new TestClient(loaded, 'Watcher')
  run(loaded, [client], 10 * TPS)
  assert.ok(loaded.world.entity(900_010), 'still there')
  assert.deepEqual(
    client.worldEvents.filter((event) => event.t === 'hp'),
    [],
  )
})
