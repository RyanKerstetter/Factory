import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { countOf, getItem, itemId, RECIPES, SLEEP_TICKS, STATION_RECIPES, SUB } from '@factory/shared'
import type { NowHandlers } from '../apps/client/src/net/factory-mirror.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// Bare ground, a player at the spawn with what was asked for (slot by slot).
function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Sleeper')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

const slotOf = (client: TestClient, key: string): number => client.player.inventory.slots.findIndex((held) => held.count > 0 && held.item === itemId(key))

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
    client.command({ k: 'use', id: bed.id, slot: -1 })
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

test('lying down in a bed puts the player on top of it, and every page is told (to show them lying there a moment)', () => {
  const { room, client } = arena('LIEDOWN', { 'straw-mat': 1 })
  const other = new TestClient(room, 'Watcher')
  const told: Array<{ id: number; x: number; y: number; ticks: number }> = []
  const handlers = (other.mirror as unknown as { callbacks: { on: NowHandlers } }).callbacks.on
  handlers.sleep = (sleep) => told.push(sleep)
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client, other], 3)
  const mat = room.world.entityAt(2, 0)!
  assert.notDeepEqual(client.player.position, center(2, 0), 'beside it to start with')
  client.command({ k: 'use', id: mat.id, slot: -1 })
  run(room, [client, other], 3)
  assert.ok(client.results.at(-1)?.ok, 'slept in')
  assert.deepEqual(client.player.position, center(2, 0), 'on top of it')
  assert.deepEqual(
    told.map(({ id, x, y }) => [id, x, y]),
    [[client.player.id, 2, 0]],
    'the other page was told',
  )
  assert.equal(told[0].ticks, SLEEP_TICKS)
  assert.deepEqual(differingChunks(room, client), [])
})

test('broken with the building hammer, a straw mat comes apart (nothing comes back), and a bed is given back', () => {
  const { room, client } = arena('BREAKBEDS', { 'straw-mat': 1, bed: 1, 'building-hammer': 1 })
  client.command({ k: 'place', x: 2, y: 0, slot: slotOf(client, 'straw-mat') })
  client.command({ k: 'place', x: 3, y: 0, slot: slotOf(client, 'bed') })
  run(room, [client], 3)
  const mat = room.world.entityAt(2, 0)!
  const bed = room.world.entityAt(3, 0)!
  assert.deepEqual([mat.kind, bed.kind], ['straw-mat', 'wood-bed'])
  client.hammerDown(mat.id, slotOf(client, 'building-hammer'))
  client.hammerDown(bed.id, slotOf(client, 'building-hammer'))
  assert.equal(room.world.entity(mat.id), undefined, 'the mat is down')
  assert.equal(room.world.entity(bed.id), undefined, 'the bed is down')
  client.gather()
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
