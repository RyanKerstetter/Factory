import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { ALTAR_RECIPES, countOf, FISHING, getItem, itemId, STATION_KINDS, STATION_LAYOUT, STATION_RECIPES, type Entity, type Match } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// The disassembly table: a station that takes things apart, each recipe of it one thing in and what it gives out.

const TABLE = 'disassembly-table'
const takingApart = (item: number) => STATION_RECIPES[TABLE].find((recipe) => recipe.inputs[0]?.[0] === item)

test('the disassembly table is made at the oak workbench; it takes one thing in, and what it gives comes out in four slots', () => {
  assert.ok(STATION_RECIPES['oak-workbench'].some((recipe) => recipe.output === itemId(TABLE)))
  const layout = STATION_LAYOUT[TABLE]
  assert.equal(layout.inputs.length, 1)
  assert.equal(layout.outputs.length, 4)
  for (const recipe of STATION_RECIPES[TABLE]) {
    const key = getItem(recipe.output).key
    assert.ok(recipe.products && recipe.products.length > 0 && recipe.products.length <= layout.outputs.length, `${key}: what it gives fits`)
    assert.deepEqual(recipe.inputs, [[recipe.output, 1]], `${key}: named and pictured by the one thing it takes apart`)
  }
})

test('every weapon and piece of armour made one at a time (not ammunition) is taken apart for half of each thing that made it, rounded up', () => {
  // What first makes each, at a station (not the table) or at the altar (with what goes on the altar itself).
  const made = new Map<number, ReadonlyArray<readonly [Match, number]>>()
  for (const kind of STATION_KINDS) {
    if (kind === TABLE) continue
    for (const recipe of STATION_RECIPES[kind]) if (!made.has(recipe.output)) made.set(recipe.output, recipe.count === 1 ? recipe.inputs : [])
  }
  for (const ritual of ALTAR_RECIPES) {
    if (made.has(ritual.output) || ritual.count !== 1) continue
    made.set(ritual.output, [...ritual.inputs, ...(ritual.onAltar ? [[ritual.onAltar.item, ritual.onAltar.count] as const] : [])])
  }
  let checked = 0
  for (const [item, inputs] of made) {
    const def = getItem(item)
    if ((def.category !== 'weapon' && def.category !== 'armor') || def.tags.includes('ammo') || inputs.length === 0) continue
    const apart = takingApart(item)
    assert.ok(apart, `${def.key} can be taken apart`)
    const half = inputs.flatMap(([match, need]) => (typeof match === 'number' ? [[match, Math.ceil(need / 2)] as const] : []))
    assert.deepEqual(new Map(apart.products), new Map(half), def.key)
    checked++
  }
  assert.ok(checked > 0, 'there are some')
})

test('every fish can be taken apart at the table', () => {
  for (const fish of FISHING.fish) assert.ok(takingApart(fish.item), fish.key)
})

test('a skewer taken apart at the table: what it gives fills the output slots and it is used up; one whose things would not fit is not started', () => {
  const room = new GameRoom('APART', 11, { animals: false, plants: false })
  const client = new TestClient(room, 'Breaker')
  run(room, [client], 5)
  const slots = client.player.inventory.slots
  slots[0] = { item: itemId(TABLE), count: 1 }
  slots[1] = { item: itemId('skewer'), count: 1 }
  client.beside(2, 2, () => {
    client.command({ k: 'place', x: 2, y: 2, slot: 0 })
    run(room, [client], 5)
  })
  const table = room.world.entityAt(2, 2) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }
  assert.equal(table.kind, TABLE)
  const recipe = takingApart(itemId('skewer'))!
  const layout = STATION_LAYOUT[TABLE]
  const at = (): Array<{ item: number; count: number }> => (room.world.entity(table.id) as typeof table).inv.slots
  // Every output slot full of something else: nothing it gives fits, so it does not start.
  client.beside(2, 2, () => {
    layout.outputs.forEach((index) => (at()[index] = { item: itemId('stone'), count: 1 }))
    client.command({ k: 'put', id: table.id, item: itemId('skewer'), max: 1 })
    client.command({ k: 'work', id: table.id, recipe: recipe.number })
    run(room, [client], recipe.ticks + 10)
    assert.equal(at()[layout.inputs[0]].count, 1, 'not taken apart with no room for what it gives')
    layout.outputs.forEach((index) => (at()[index] = { item: 0, count: 0 }))
    client.command({ k: 'work', id: table.id, recipe: recipe.number })
    run(room, [client], recipe.ticks + 10)
  })
  assert.equal(at()[layout.inputs[0]].count, 0, 'the skewer is used up')
  for (const [item, count] of recipe.products!) {
    const out = layout.outputs.map((index) => at()[index]).find((slot) => slot.item === item)
    assert.equal(out?.count, count, getItem(item).key)
  }
  assert.equal(countOf(client.player.inventory, itemId('skewer')), 0)
})
