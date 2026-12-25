import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  countOf,
  createEntity,
  CRUCIBLE,
  crucibleData,
  emptyLunchbox,
  FactoryWorld,
  inventoryTotals,
  itemId,
  LUNCHBOX_SETUP,
  lunchData,
  setSlot,
  SUB,
  type ChestEntity,
  type Entity,
  type ItemData,
  type Slot,
} from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

// What an item carries (see item-data.ts) goes wherever the item goes.

const EVERYTHING = Number.MAX_SAFE_INTEGER
const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// A crucible holding copper (two chunks), one holding tin, and a lunchbox of bread.
const [COPPER, TIN, BREAD] = ['copper-chunk', 'tin-chunk', 'bread'].map(itemId)
const WITH_COPPER = crucibleData({ contents: [COPPER, COPPER], molten: 0, amount: 0 })!
const WITH_TIN = crucibleData({ contents: [TIN], molten: 0, amount: 0 })!
const LUNCH = ((): ItemData => {
  const contents = emptyLunchbox()
  contents.slots[0] = { item: BREAD, count: 4 }
  return lunchData(contents)!
})()

// A room with a player at the spawn and a chest they put down beside them, the player holding a crucible of copper
// (slot 10), one of tin (slot 11), a plain crucible (slot 12) and a lunchbox of bread (slot 13).
function setUp(code: string, options: ConstructorParameters<typeof GameRoom>[2] = {}): { room: GameRoom; client: TestClient; chest: ChestEntity } {
  const room = new GameRoom(code, 11, { animals: false, plants: false, ...options })
  const client = new TestClient(room, 'Carrier')
  run(room, [client], 5)
  const here = { x: Math.floor(client.player.position.x / SUB), y: Math.floor(client.player.position.y / SUB) }
  const slots = client.player.inventory.slots
  setSlot(slots[0], itemId('chest'), 1)
  client.command({ k: 'place', x: here.x + 1, y: here.y, slot: 0 })
  run(room, [client], 3)
  const chest = room.world.entityAt(here.x + 1, here.y) as ChestEntity
  assert.equal(chest?.kind, 'chest')
  setSlot(slots[10], CRUCIBLE, 1, WITH_COPPER)
  setSlot(slots[11], CRUCIBLE, 1, WITH_TIN)
  setSlot(slots[12], CRUCIBLE, 1)
  setSlot(slots[13], LUNCHBOX_SETUP.item, 1, LUNCH)
  run(room, [client], 2)
  return { room, client, chest }
}

const chestSlots = (room: GameRoom, id: number): Slot[] => (room.world.entity(id) as ChestEntity).inv.slots
// Each slot holding something: [item, count, what it carries].
const held = (slots: readonly Slot[]): Array<[number, number, ItemData | undefined]> =>
  slots.filter((slot) => slot.count > 0).map((slot) => [slot.item, slot.count, slot.data])
const carrying = (slots: readonly Slot[], data: ItemData): number =>
  slots.filter((slot) => slot.count > 0 && JSON.stringify(slot.data) === JSON.stringify(data)).length

test('put into a chest from the slot clicked, a crucible keeps what it holds, and taken out by its slot, it is that one that comes back', () => {
  const { room, client, chest } = setUp('DATACHEST')
  client.command({ k: 'put', id: chest.id, item: CRUCIBLE, max: 1, slot: 11 })
  client.command({ k: 'put', id: chest.id, item: LUNCHBOX_SETUP.item, max: 1, slot: 13 })
  run(room, [client], 3)
  assert.deepEqual(
    held(chestSlots(room, chest.id)),
    [
      [CRUCIBLE, 1, WITH_TIN],
      [LUNCHBOX_SETUP.item, 1, LUNCH],
    ],
    'the tin crucible (the one clicked) and the lunchbox, each carrying what it did',
  )
  assert.equal(client.player.inventory.slots[11].count, 0)
  assert.deepEqual(client.player.inventory.slots[10].data, WITH_COPPER, 'the copper one stays')
  assert.deepEqual(differingChunks(room, client), [], 'the page has the chest as it is')
  assert.deepEqual(held((client.mirror.world.entity(chest.id) as ChestEntity).inv.slots), held(chestSlots(room, chest.id)))
  // The copper one too; then the tin one taken back out by its slot.
  client.command({ k: 'put', id: chest.id, item: CRUCIBLE, max: 1, slot: 10 })
  run(room, [client], 3)
  const tinAt = chestSlots(room, chest.id).findIndex((slot) => JSON.stringify(slot.data) === JSON.stringify(WITH_TIN))
  client.command({ k: 'take', id: chest.id, item: CRUCIBLE, max: 1, slot: tinAt })
  run(room, [client], 3)
  assert.equal(carrying(client.player.inventory.slots, WITH_TIN), 1, 'the tin one is back')
  assert.equal(carrying(chestSlots(room, chest.id), WITH_COPPER), 1, 'the copper one is still in the chest')
  assert.equal(carrying(client.inventory!.slots, WITH_TIN), 1, 'and the page is told')
  assert.deepEqual(differingChunks(room, client), [])
})

test('store all and take all keep what each thing carries; every crucible taken at once (shift), plain and holding', () => {
  const { room, client, chest } = setUp('DATAALL')
  client.command({ k: 'put', id: chest.id, item: 0, max: EVERYTHING })
  run(room, [client], 3)
  const stored = chestSlots(room, chest.id)
  assert.equal(carrying(stored, WITH_COPPER), 1)
  assert.equal(carrying(stored, WITH_TIN), 1)
  assert.equal(carrying(stored, LUNCH), 1)
  assert.equal(countOf({ slots: stored, stack: 64 } as never, CRUCIBLE), 1, 'and the plain crucible')
  assert.deepEqual(differingChunks(room, client), [])
  client.command({ k: 'take', id: chest.id, item: CRUCIBLE, max: EVERYTHING })
  run(room, [client], 3)
  assert.equal(chestSlots(room, chest.id).filter((slot) => slot.count > 0 && slot.item === CRUCIBLE).length, 0, 'every crucible taken')
  assert.equal(carrying(client.player.inventory.slots, WITH_COPPER), 1)
  assert.equal(carrying(client.player.inventory.slots, WITH_TIN), 1)
  client.command({ k: 'take', id: chest.id, item: 0, max: EVERYTHING })
  run(room, [client], 3)
  assert.equal(carrying(client.player.inventory.slots, LUNCH), 1, 'the lunchbox back with its bread')
  assert.deepEqual(held(chestSlots(room, chest.id)), [])
  assert.deepEqual(differingChunks(room, client), [])
})

test('two crucibles holding different things swap places, never stack; one moved onto an empty slot keeps what it holds', () => {
  const { room, client, chest } = setUp('DATASWAP')
  client.command({ k: 'slot', from: { id: 0, i: 10 }, to: { id: 0, i: 11 }, count: 1 })
  run(room, [client], 3)
  assert.deepEqual(client.player.inventory.slots[10].data, WITH_TIN)
  assert.deepEqual(client.player.inventory.slots[11].data, WITH_COPPER)
  // A plain crucible onto one holding copper: they swap too.
  client.command({ k: 'slot', from: { id: 0, i: 12 }, to: { id: 0, i: 11 }, count: 1 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[11].data, undefined)
  assert.deepEqual(client.player.inventory.slots[12].data, WITH_COPPER)
  // Into the chest, and back again, by slot.
  client.command({ k: 'slot', from: { id: 0, i: 12 }, to: { id: chest.id, i: 5 }, count: 1 })
  run(room, [client], 3)
  assert.deepEqual(chestSlots(room, chest.id)[5].data, WITH_COPPER)
  assert.deepEqual(differingChunks(room, client), [])
  client.command({ k: 'slot', from: { id: chest.id, i: 5 }, to: { id: 0, i: 20 }, count: 1 })
  run(room, [client], 3)
  assert.deepEqual(client.player.inventory.slots[20].data, WITH_COPPER)
  assert.equal(chestSlots(room, chest.id)[5].count, 0)
  assert.deepEqual(client.inventory!.slots[20].data, WITH_COPPER, 'as the page is told')
})

test('a chest sorted keeps what each thing carries, the plain ones of an item first; topping up never stacks them', () => {
  const { room, client, chest } = setUp('DATASORT')
  setSlot(client.player.inventory.slots[14], itemId('stone'), 8)
  run(room, [client], 2)
  // Into the chest, a slot apart: the tin crucible, 5 stone, the plain crucible, the copper one, 3 stone.
  for (const [from, to, count] of [
    [11, 0, 1],
    [14, 2, 5],
    [12, 4, 1],
    [10, 6, 1],
    [14, 7, 3],
  ])
    client.command({ k: 'slot', from: { id: 0, i: from }, to: { id: chest.id, i: to }, count })
  run(room, [client], 3)
  assert.equal(held(chestSlots(room, chest.id)).length, 5)
  // One more copper crucible in hand, to top up with.
  setSlot(client.player.inventory.slots[15], CRUCIBLE, 1, WITH_COPPER)
  run(room, [client], 2)
  const before = inventoryTotals((room.world.entity(chest.id) as ChestEntity).inv)
  client.command({ k: 'chest', id: chest.id, action: 'sort' })
  run(room, [client], 3)
  const sorted = held(chestSlots(room, chest.id))
  assert.equal(sorted.length, 4, 'the stone in one stack, each crucible on its own')
  const crucibles = sorted.filter(([item]) => item === CRUCIBLE)
  assert.equal(crucibles[0][2], undefined, 'the plain crucible first')
  assert.deepEqual(new Set(crucibles.slice(1).map(([, , data]) => JSON.stringify(data))), new Set([JSON.stringify(WITH_COPPER), JSON.stringify(WITH_TIN)]))
  assert.deepEqual(inventoryTotals((room.world.entity(chest.id) as ChestEntity).inv), before, 'nothing gained or lost')
  assert.deepEqual(differingChunks(room, client), [])
  // Topping up: crucibles never stack, whatever they hold.
  client.command({ k: 'chest', id: chest.id, action: 'stash' })
  run(room, [client], 3)
  assert.equal(carrying(client.player.inventory.slots, WITH_COPPER), 1, 'the player keeps theirs')
  assert.ok(chestSlots(room, chest.id).every((slot) => slot.item !== CRUCIBLE || slot.count <= 1))
})

test('dropped on the ground and picked up again, a crucible keeps what it holds; so does one in a chest broken with the hammer', () => {
  const { room, client, chest } = setUp('DATADROP', {})
  const spot = center(Math.floor(client.player.position.x / SUB), Math.floor(client.player.position.y / SUB) + 3)
  client.command({ k: 'drop', from: { id: 0, i: 10 }, count: 1, x: spot.x, y: spot.y })
  run(room, [client], 3)
  const drop = room.world.allDrops().find((one) => one.item === CRUCIBLE)!
  assert.deepEqual(drop.data, WITH_COPPER, 'on the ground, carrying its copper')
  assert.deepEqual(client.mirror.world.drop(drop.id)?.data, WITH_COPPER, 'as the page sees it')
  assert.deepEqual(differingChunks(room, client), [])
  client.player.position = { x: drop.x, y: drop.y }
  run(room, [client], 60)
  assert.equal(room.world.drop(drop.id), undefined, 'picked up')
  assert.equal(carrying(client.player.inventory.slots, WITH_COPPER), 1, 'still holding its copper')
  // In a chest, broken: what comes out of it carries what it did.
  client.command({ k: 'slot', from: { id: 0, i: 11 }, to: { id: chest.id, i: 3 }, count: 1 })
  run(room, [client], 3)
  assert.deepEqual(chestSlots(room, chest.id)[3].data, WITH_TIN)
  setSlot(client.player.inventory.slots[0], itemId('building-hammer'), 1)
  client.player.position = center(chest.x - 1, chest.y)
  run(room, [client], 2)
  client.hammerDown(chest.id, 0, 200)
  assert.equal(room.world.entity(chest.id), undefined, 'the chest is down')
  const fell = room.world.allDrops().filter((one) => one.item === CRUCIBLE)
  const mine = carrying(client.player.inventory.slots, WITH_TIN)
  assert.equal(fell.filter((one) => JSON.stringify(one.data) === JSON.stringify(WITH_TIN)).length + mine, 1, 'the tin crucible, on the ground or in hand')
  assert.deepEqual(differingChunks(room, client), [])
})

test('a chunk’s hash tells apart two chests that differ only in what a crucible in them holds', () => {
  const hashWith = (data: ItemData | undefined): number => {
    const world = new FactoryWorld()
    const chest = createEntity(1, 'chest', 0, 0, 0, 0) as ChestEntity
    setSlot(chest.inv.slots[0], CRUCIBLE, 1, data)
    world.addEntity(chest as Entity)
    return world.hashChunk(world.chunkIds[0])
  }
  assert.notEqual(hashWith(WITH_COPPER), hashWith(WITH_TIN))
  assert.notEqual(hashWith(WITH_COPPER), hashWith(undefined))
  assert.equal(hashWith(WITH_COPPER), hashWith(crucibleData({ contents: [COPPER, COPPER], molten: 0, amount: 0 })))
})
