import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  createInventory,
  getItem,
  isFood,
  isLunchbox,
  isLunchboxNumber,
  isPotion,
  itemByKey,
  itemId,
  LUNCHBOX_SETUP,
  NO_ITEM,
  STATION_LAYOUT,
  STATION_RECIPES,
  stationMake,
} from '../packages/shared/src/index.ts'
import { run, TestClient } from './helpers.ts'

function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: false, dropsOnGround: false })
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
  assert.deepEqual(new Set(health.inputs.map(([item]) => item)), new Set(['empty-potion', 'honey-bucket', 'sunflower', 'mushroom'].map(itemId)))
  const defense = recipeFor('alchemy-table', 'defense-potion')!
  assert.deepEqual(new Set(defense.inputs.map(([item]) => item)), new Set(['empty-potion', 'bowl-frostgrass-soup', 'cactus', 'bronze-ingot'].map(itemId)))
  const lunchbox = recipeFor('anvil', 'lunchbox')!
  assert.deepEqual(new Set(lunchbox.inputs.map(([item]) => item)), new Set(['bronze-plate', 'palm-plank'].map(itemId)))
})

test('a station recipe that takes a bucket of honey leaves the empty bucket where it was', () => {
  const recipe = recipeFor('alchemy-table', 'health-potion')!
  const layout = STATION_LAYOUT['alchemy-table']
  const inv = createInventory(layout.slots)
  recipe.inputs.forEach(([item, need], i) => (inv.slots[layout.inputs[i]] = { item: item as number, count: need }))
  const honeyAt = layout.inputs[recipe.inputs.findIndex(([item]) => item === itemId('honey-bucket'))]
  stationMake('alchemy-table', inv, recipe)
  assert.deepEqual(inv.slots[honeyAt], { item: itemId('bucket'), count: 1 }, 'an empty bucket back')
  assert.deepEqual(inv.slots[layout.output], { item: itemId('health-potion'), count: recipe.count })
  const left = layout.inputs.filter((index) => index !== honeyAt).map((index) => inv.slots[index].count)
  assert.deepEqual(left, [0, 0, 0], 'the rest used up')
})

test('a lunchbox opened in hand takes stacks of food into its slots (not anything else), gives them back, and is the empty lunchbox again once empty', () => {
  const { room, client } = arena('LUNCH1', { lunchbox: 1, bread: 10, berries: 4, stone: 3 })
  client.command({ k: 'lunchbox', slot: 0, action: 'put', i: 3, count: 3 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'notLunchFood')
  client.command({ k: 'lunchbox', slot: 0, action: 'put', i: 1, count: 10 })
  client.command({ k: 'lunchbox', slot: 0, action: 'put', i: 2, count: 4, to: 3 })
  run(room, [client], 3)
  const box = client.player.inventory.slots[0].item
  assert.ok(isLunchboxNumber(box) && isLunchbox(box), 'a lunchbox of its own now')
  assert.equal(client.player.inventory.slots[1].count, 0)
  assert.equal(client.player.inventory.slots[2].count, 0)
  const sent = new Map(client.lunch)
  assert.deepEqual(sent.get(box), [itemId('bread'), 10, 0, 0, 0, 0, itemId('berries'), 4, 0, 0], 'the page is told what is in it')
  // Out again: the berries, then the bread.
  client.command({ k: 'lunchbox', slot: 0, action: 'take', i: 3, count: 4 })
  client.command({ k: 'lunchbox', slot: 0, action: 'take', i: 0, count: 10 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[0].item, LUNCHBOX_SETUP.item, 'the empty lunchbox again')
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
    [['armor', itemId('defense-potion')], ['regen', itemId('bread')]].sort(),
    'the bread and the defense potion eaten',
  )
  const box = client.player.inventory.slots[0].item
  assert.ok(isLunchboxNumber(box), 'still holds something')
  assert.deepEqual(new Map(client.lunch).get(box)?.slice(0, 2), [itemId('health-potion'), 1], 'the second potion is still in it')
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
  const box = client.player.inventory.slots[0].item
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false })
  const again = new TestClient(loaded, 'Luncher')
  run(loaded, [again], 5)
  assert.equal(again.player.inventory.slots[0].item, box)
  assert.deepEqual(new Map(again.lunch).get(box)?.slice(0, 2), [itemId('bread'), 7])
  assert.equal(itemByKey(getItem(box).key)?.id, box, 'its key names it')
  assert.notEqual(box, NO_ITEM)
})
