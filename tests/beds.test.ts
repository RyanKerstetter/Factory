import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import { countOf, getItem, itemId, PUNCH_COOLDOWN_TICKS, RECIPES, STATION_RECIPES, SUB } from '../packages/shared/src/index.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// Bare ground, a player at the spawn with what was asked for (slot by slot).
function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { dropsOnGround: false, wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Sleeper')
  run(room, [client], 5)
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

test('a straw mat (of straw and rope) is made by hand, and a bed (of planks and sheets) at the carpenter’s bench', () => {
  const keys = (recipe: { inputs: ReadonlyArray<readonly [number | string, number]> } | undefined) =>
    recipe?.inputs.map(([item]) => (typeof item === 'number' ? getItem(item).key : item)).sort()
  assert.deepEqual(keys(RECIPES.find((one) => one.output === itemId('straw-mat'))), ['rope', 'straw'])
  assert.ok(!STATION_RECIPES.carpenter.some((one) => one.output === itemId('straw-mat')), 'not at the carpenter’s bench')
  const inputs = (key: string) =>
    STATION_RECIPES.carpenter
      .find((one) => one.output === itemId(key))
      ?.inputs.map(([item]) => (typeof item === 'number' ? getItem(item).key : item))
      .sort()
  assert.deepEqual(inputs('bed'), ['oak-plank', 'sheet'])
})

for (const [key, kind, code] of [
  ['straw-mat', 'straw-mat', 'MAT'],
  ['bed', 'wood-bed', 'WOODBED'],
] as const) {
  test(`a ${key} is slept in as a sleeping bag is: the player wakes up there, until it is gone`, () => {
    const { room, client } = arena(code, { [key]: 1 })
    client.command({ k: 'place', x: 2, y: 0, slot: 0 })
    run(room, [client], 3)
    const bed = room.world.entityAt(2, 0)!
    assert.equal(bed.kind, kind)
    client.command({ k: 'sleep', id: bed.id })
    run(room, [client], 3)
    assert.ok(client.results.at(-1)?.ok, 'slept in')
    client.player.position = center(40, 40)
    client.command({ k: 'respawn', at: 'bed' })
    run(room, [client], 2)
    assert.deepEqual(client.player.position, center(2, 0), 'back at it')
    // Gone: no bed to go back to.
    room.world.removeEntity(bed.id)
    client.command({ k: 'respawn', at: 'bed' })
    run(room, [client], 2)
    assert.equal(client.results.at(-1)?.why, 'noBed')
  })
}

test('broken with an axe, a straw mat comes apart (nothing comes back), and a bed is given back', () => {
  const { room, client } = arena('BREAKBEDS', { 'straw-mat': 1, bed: 1, axe: 1 })
  client.command({ k: 'place', x: 2, y: 0, slot: slotOf(client, 'straw-mat') })
  client.command({ k: 'place', x: 3, y: 0, slot: slotOf(client, 'bed') })
  run(room, [client], 3)
  const mat = room.world.entityAt(2, 0)!
  const bed = room.world.entityAt(3, 0)!
  assert.deepEqual([mat.kind, bed.kind], ['straw-mat', 'wood-bed'])
  hitDown(room, client, mat.id, slotOf(client, 'axe'))
  hitDown(room, client, bed.id, slotOf(client, 'axe'))
  assert.equal(room.world.entity(mat.id), undefined, 'the mat is down')
  assert.equal(room.world.entity(bed.id), undefined, 'the bed is down')
  assert.equal(countOf(client.player.inventory, itemId('straw-mat')), 0, 'the mat is not given back')
  assert.equal(countOf(client.player.inventory, itemId('bed')), 1, 'the bed is')
  assert.deepEqual(differingChunks(room, client), [])
})

test('the carpenter’s bench has its walls in a section of their own, its floors in another, and the armour stand with the chest, the target dummy and the bed', () => {
  const section = (key: string): string | undefined => STATION_RECIPES.carpenter.find((one) => one.output === itemId(key))?.category
  const walls = section('wood-wall')
  const floors = section('wood-floor')
  const kept = section('chest')
  for (const key of ['wood-door', 'stone-wall', 'brick-wall']) assert.equal(section(key), walls, key)
  assert.equal(section('stone-floor'), floors)
  for (const key of ['target-dummy', 'armor-stand', 'bed']) assert.equal(section(key), kept, key)
  assert.equal(new Set([walls, floors, kept, section('table')]).size, 4, 'four sections apart')
})
