import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  ACCESSORY_SLOT,
  ACCESSORY_SLOTS,
  createEntity,
  getItem,
  itemId,
  monsterDef,
  pickReward,
  STATION_LAYOUT,
  STATION_RECIPES,
  type Entity,
  type Slot,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// The frost lich's weapons: its reward table, each taken apart at the disassembly table, and the ice crystal, an
// accessory, that taking the permafrost apart gives besides.

const LICH_WEAPONS = ['bone-longbow', 'permafrost', 'skewer']

function arena(code: string): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Breaker')
  run(room, [client], 5)
  return { room, client }
}

test("a boss's rewards are a table of chances, each picked as often as its chance says; the frost lich's are its weapons", () => {
  // (A table of its own, not the lich's: its chances are the data's to tune.)
  const table = [
    { item: itemId('stone'), chance: 30 },
    { item: itemId('stick'), chance: 35 },
    { item: itemId('fiber'), chance: 35 },
  ]
  const picks = Array.from({ length: 100 }, (_, i) => pickReward(table, i / 100))
  const times = (key: string): number => picks.filter((item) => item === itemId(key)).length
  assert.deepEqual([times('stone'), times('stick'), times('fiber')], [30, 35, 35])
  assert.deepEqual(
    monsterDef('frost-lich')
      .fight.rewards.map((reward) => getItem(reward.item).key)
      .sort(),
    [...LICH_WEAPONS].sort(),
  )
})

for (const [i, key] of LICH_WEAPONS.entries()) {
  test(`a ${key} is taken apart at the disassembly table, into what its recipe gives`, () => {
    const recipe = STATION_RECIPES['disassembly-table'].find((candidate) => candidate.output === itemId(key))
    assert.ok(recipe?.products, 'the table takes it apart')
    const layout = STATION_LAYOUT['disassembly-table']
    const { room, client } = arena(`BREAK${i}`)
    const table = createEntity(80_000, 'disassembly-table', 2, 0, 0) as Entity & { inv: { slots: Slot[] } }
    table.inv.slots[layout.inputs[0]] = { item: itemId(key), count: 1 }
    room.world.addEntity(table)
    run(room, [client], 2)
    client.command({ k: 'work', id: table.id, recipe: recipe.number })
    run(room, [client], recipe.ticks + 10)
    const done = room.world.entity(table.id) as Entity & { inv: { slots: Slot[] } }
    assert.equal(done.inv.slots[layout.inputs[0]].count, 0, 'the weapon used up')
    for (const [item, count] of recipe.products) {
      const out = layout.outputs.map((index) => done.inv.slots[index]).find((slot) => slot.item === item)
      assert.equal(out?.count, count, getItem(item).key)
    }
  })
}

test('the ice crystal is an accessory: it goes in an accessory slot, and nothing else does', () => {
  assert.equal(getItem(itemId('ice-crystal')).category, 'accessory')
  assert.equal(ACCESSORY_SLOTS, 4)
  const { room, client } = arena('CRYSTAL')
  client.player.inventory.slots[0] = { item: itemId('ice-crystal'), count: 1 }
  client.player.inventory.slots[1] = { item: itemId('stone'), count: 1 }
  client.command({ k: 'slot', from: { id: 0, i: 0 }, to: { id: 0, i: ACCESSORY_SLOT }, count: 1 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[ACCESSORY_SLOT].item, itemId('ice-crystal'), 'worn')
  client.command({ k: 'slot', from: { id: 0, i: 1 }, to: { id: 0, i: ACCESSORY_SLOT + 1 }, count: 1 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[ACCESSORY_SLOT + 1].count, 0, 'stone is no accessory')
  assert.equal(client.player.inventory.slots[1].item, itemId('stone'))
})
