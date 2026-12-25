import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  countOf,
  createInventory,
  LIQUIDS,
  STATION_TANKS,
  getItem,
  isFood,
  isLunchbox,
  isPotion,
  itemId,
  LUNCHBOX_SETUP,
  lunchOf,
  STATION_LAYOUT,
  STATION_RECIPES,
  stationMake,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Luncher')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

const recipeFor = (station: keyof typeof STATION_RECIPES, output: string) => STATION_RECIPES[station].find((recipe) => recipe.output === itemId(output))

test('the health potion is a potion (it goes in the potion slot); the defense potion is food that gives armour for a while', () => {
  const health = getItem(itemId('health-potion'))
  assert.ok(isPotion(health.id) && (health.heals ?? 0) > 0)
  const defense = getItem(itemId('defense-potion'))
  assert.ok(isFood(defense.id) && !isPotion(defense.id))
  assert.equal(defense.effect?.kind, 'armor')
})

test('potions are made at the alchemy table, the lunchbox at the anvil', () => {
  const health = recipeFor('alchemy-table', 'health-potion')!
  assert.deepEqual(new Set(health.inputs.map(([item]) => item)), new Set(['empty-potion', 'sunflower', 'mushroom'].map(itemId)))
  assert.equal(health.liquid, LIQUIDS.indexOf('honey'), 'and a bucket of honey, from the table')
  const defense = recipeFor('alchemy-table', 'defense-potion')!
  assert.deepEqual(new Set(defense.inputs.map(([item]) => item)), new Set(['empty-potion', 'cactus', 'bronze-ingot'].map(itemId)))
  assert.equal(defense.liquid, LIQUIDS.indexOf('frostgrass soup'), 'and a bucket of frostgrass soup, from the table')
  const lunchbox = recipeFor('anvil', 'lunchbox')!
  assert.deepEqual(new Set(lunchbox.inputs.map(([item]) => item)), new Set(['bronze-plate', 'palm-plank'].map(itemId)))
})

test('the alchemy table holds a bucket of liquid, poured in with a bucket (and drawn back out with an empty one); a potion takes it from there', () => {
  assert.equal(STATION_TANKS['alchemy-table'], 1)
  // By itself: the recipe uses the tank's honey, and the tank is empty after.
  const recipe = recipeFor('alchemy-table', 'health-potion')!
  const layout = STATION_LAYOUT['alchemy-table']
  const inv = createInventory(layout.slots)
  recipe.inputs.forEach(([item, need], i) => (inv.slots[layout.inputs[i]] = { item: item as number, count: need }))
  const tank = { liquid: LIQUIDS.indexOf('honey'), amount: 1 }
  stationMake('alchemy-table', inv, recipe, tank)
  assert.deepEqual(inv.slots[layout.output], { item: itemId('health-potion'), count: recipe.count })
  assert.deepEqual(tank, { liquid: 0, amount: 0 }, 'the honey used')
  // In the world.
  const { room, client } = arena('ALCHEMYTANK', {
    'alchemy-table': 1,
    'honey-bucket': 1,
    'empty-potion': 2,
    sunflower: 2,
    mushroom: 2,
    'frostgrass-soup-bucket': 1,
  })
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  const table = room.world.entityAt(2, 0)!
  assert.equal(table.kind, 'alchemy-table')
  const amount = (): { liquid?: number; amount?: number } => room.world.entity(table.id) as { liquid?: number; amount?: number }
  // No honey in it: the potion does not start.
  for (const key of ['empty-potion', 'sunflower', 'mushroom']) client.command({ k: 'put', id: table.id, item: itemId(key), max: 1 })
  client.command({ k: 'work', id: table.id, recipe: recipe.number })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'noWork', 'not without honey in it')
  // A bucket of honey poured in (and a second liquid turned down: it holds one bucket).
  client.command({ k: 'apply', x: 2, y: 0, slot: 1 })
  run(room, [client], 3)
  assert.deepEqual([amount().liquid, amount().amount], [LIQUIDS.indexOf('honey'), 1])
  assert.equal(client.player.inventory.slots[1].item, itemId('bucket'), 'the bucket emptied')
  client.command({ k: 'apply', x: 2, y: 0, slot: client.player.inventory.slots.findIndex((slot) => slot.item === itemId('frostgrass-soup-bucket')) })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.ok, false, 'full')
  client.command({ k: 'work', id: table.id, recipe: recipe.number })
  run(room, [client], recipe.ticks + 5)
  assert.equal(
    (room.world.entity(table.id) as { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots[layout.output].item,
    itemId('health-potion'),
    'a health potion',
  )
  assert.equal(amount().amount, 0, 'its honey used')
  // Frostgrass soup poured in, and drawn back out with the empty bucket.
  const soup = client.player.inventory.slots.findIndex((slot) => slot.item === itemId('frostgrass-soup-bucket'))
  client.command({ k: 'apply', x: 2, y: 0, slot: soup })
  run(room, [client], 3)
  assert.deepEqual([amount().liquid, amount().amount], [LIQUIDS.indexOf('frostgrass soup'), 1])
  client.command({ k: 'apply', x: 2, y: 0, slot: 1 })
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId('frostgrass-soup-bucket')), 1, 'drawn back out')
  assert.equal(amount().amount, 0)
})

test('a lunchbox opened in hand takes stacks of food into its slots (not anything else), gives them back, and carries nothing once empty', () => {
  const { room, client } = arena('LUNCH1', { lunchbox: 1, bread: 10, berries: 4, stone: 3 })
  client.command({ k: 'lunchbox', slot: 0, action: 'put', i: 3, count: 3 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'notLunchFood')
  client.command({ k: 'lunchbox', slot: 0, action: 'put', i: 1, count: 10 })
  client.command({ k: 'lunchbox', slot: 0, action: 'put', i: 2, count: 4, to: 3 })
  run(room, [client], 3)
  const held = client.player.inventory.slots[0]
  assert.ok(isLunchbox(held.item), 'still the lunchbox')
  assert.equal(client.player.inventory.slots[1].count, 0)
  assert.equal(client.player.inventory.slots[2].count, 0)
  const inside = lunchOf(held).slots.map((slot) => [slot.item, slot.count])
  assert.deepEqual(
    inside,
    Array.from({ length: LUNCHBOX_SETUP.slots }, (_, i) => (i === 0 ? [itemId('bread'), 10] : i === 3 ? [itemId('berries'), 4] : [0, 0])),
    'it carries what is in it',
  )
  assert.deepEqual(client.inventory?.slots[0].data, held.data, 'and the page is told')
  // Out again: the berries, then the bread.
  client.command({ k: 'lunchbox', slot: 0, action: 'take', i: 3, count: 4 })
  client.command({ k: 'lunchbox', slot: 0, action: 'take', i: 0, count: 10 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[0].item, LUNCHBOX_SETUP.item)
  assert.equal(client.player.inventory.slots[0].data, undefined, 'the empty lunchbox again: it carries nothing')
  assert.equal(client.inventory?.slots[0].data, undefined)
  const count = (key: string) => client.player.inventory.slots.filter((slot) => slot.item === itemId(key)).reduce((sum, slot) => sum + slot.count, 0)
  assert.equal(count('bread'), 10)
  assert.equal(count('berries'), 4)
})

test('the attack button, holding a lunchbox, eats everything in it from left to right; what cannot be eaten now (a second potion) stays', () => {
  const { room, client } = arena('LUNCH2', { lunchbox: 1, 'health-potion': 2, bread: 2, 'defense-potion': 1 })
  for (const i of [1, 2, 3]) client.command({ k: 'lunchbox', slot: 0, action: 'put', i, count: 5 })
  run(room, [client], 3)
  client.player.health = 10
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  assert.ok(client.player.health >= 10 + getItem(itemId('health-potion')).heals!, 'the first potion drunk')
  assert.deepEqual(
    client.effects.map(([kind, item]) => [kind, item]).sort(),
    [
      ['armor', itemId('defense-potion')],
      ['regen', itemId('bread')],
    ].sort(),
    'the bread and the defense potion eaten',
  )
  const held = client.player.inventory.slots[0]
  const first = lunchOf(held).slots[0]
  assert.deepEqual([first.item, first.count], [itemId('health-potion'), 1], 'the second potion is still in it')
  assert.deepEqual(client.inventory?.slots[0].data, held.data, 'as the page is told')
  // An empty lunchbox: nothing to eat.
  const { room: other, client: hungry } = arena('LUNCH3', { lunchbox: 1 })
  hungry.command({ k: 'eat', slot: 0 })
  run(other, [hungry], 3)
  assert.equal(hungry.results.at(-1)?.why, 'lunchboxEmpty')
})

test('a lunchbox keeps what is in it through a save', () => {
  const { room, client } = arena('LUNCH4', { lunchbox: 1, bread: 7 })
  client.command({ k: 'lunchbox', slot: 0, action: 'put', i: 1, count: 7 })
  run(room, [client], 3)
  const carried = client.player.inventory.slots[0].data
  assert.ok(carried)
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false })
  const again = new TestClient(loaded, 'Luncher')
  run(loaded, [again], 5)
  assert.equal(again.player.inventory.slots[0].item, LUNCHBOX_SETUP.item)
  assert.deepEqual(again.player.inventory.slots[0].data, carried)
  const first = lunchOf(again.player.inventory.slots[0]).slots[0]
  assert.deepEqual([first.item, first.count], [itemId('bread'), 7])
  assert.deepEqual(again.inventory?.slots[0].data, carried, 'and the page is told')
})
