import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  ALTAR_RECIPES,
  BARREL_CAPACITY,
  BARREL_OUTPUT,
  BARREL_RECIPES,
  BARREL_SOLIDS,
  createEntity,
  damageAfterArmor,
  getItem,
  isFood,
  isPotion,
  itemId,
  LIQUID_WATER,
  LIQUIDS,
  playerMaxHealth,
  POTION_SLOT,
  STATION_RECIPES,
  stepBarrel,
  TPS,
  wornArmor,
  type BarrelEntity,
  type PlayerPosition,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Eater')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

// The room's own hurting of a player (as a monster's hit does), for what armour stops.
const hurt = (room: GameRoom, id: number, damage: number, from: PlayerPosition): void => room.testing.hurtPlayer(id, damage, from)

test('most food heals over a while (food.json); raw meat is not eaten; a mushroom is a potion, healing at once; the soup gives armour and the poisonous mushroom poisons', () => {
  for (const key of ['berries', 'fried-egg', 'cooked-meat', 'cooked-chicken', 'bread', 'breakfast-sandwich']) {
    assert.equal(getItem(itemId(key)).effect?.kind, 'regen', `${key} heals over a while`)
    assert.ok(isFood(itemId(key)) && !isPotion(itemId(key)), `${key} is eaten held, not from the potion slot`)
  }
  for (const key of ['meat', 'raw-chicken', 'egg']) assert.ok(!isFood(itemId(key)), `${key} is not eaten`)
  assert.ok(isPotion(itemId('mushroom')) && (getItem(itemId('mushroom')).heals ?? 0) > 0)
  assert.equal(getItem(itemId('bowl-frostgrass-soup')).effect?.kind, 'armor')
  assert.equal(getItem(itemId('poisonous-mushroom')).effect?.kind, 'poison')
  assert.ok(!isPotion(itemId('poisonous-mushroom')), 'a poisonous mushroom is no potion')
})

test('food held is eaten (the attack button): it heals a little a second for as long as it lasts, one at a time (another takes its place, from the start); the page is told, to show it', () => {
  const { room, client } = arena('REGEN', { 'cooked-meat': 2, berries: 1, 'breakfast-sandwich': 1 })
  const meat = getItem(itemId('cooked-meat')).effect!
  client.player.health = 10
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[0].count, 1, 'eaten')
  assert.deepEqual(
    client.effects.map(([kind, item]) => [kind, item]),
    [['regen', itemId('cooked-meat')]],
    'the page is told',
  )
  const after = client.player.health
  run(room, [client], 10 * TPS)
  assert.ok(Math.abs(client.player.health - after - meat.amount * 10) <= 1, `${meat.amount} a second (${client.player.health - after} in 10 seconds)`)
  // The same again while it still works: it starts over.
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok, 'eaten again')
  assert.equal(client.effects.length, 1, 'still one')
  assert.ok(client.effects[0][2] > meat.ticks - 10, 'from the start')
  // Another food that heals takes its place.
  client.command({ k: 'eat', slot: 1 })
  run(room, [client], 3)
  assert.deepEqual(
    client.effects.map(([kind, item]) => [kind, item]),
    [['regen', itemId('berries')]],
    'the berries in its place',
  )
  // Worn off: no more healing, the page told, and another can be eaten.
  run(room, [client], getItem(itemId('berries')).effect!.ticks)
  assert.deepEqual(client.effects, [], 'worn off')
  const done = client.player.health
  run(room, [client], 5 * TPS)
  assert.equal(client.player.health, done, 'no more healing')
  client.player.health = 10
  client.command({ k: 'eat', slot: 2 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok, 'the sandwich now')
  run(room, [client], 20 * TPS)
  assert.ok(client.player.health > 10 && client.player.health <= playerMaxHealth(client.player.inventory, client.player.truesight))
})

test('a bowl of frostgrass soup gives armour for as long as it lasts, alongside food that heals; then it wears off', () => {
  const { room, client } = arena('SOUP', { 'bowl-frostgrass-soup': 2, bread: 1 })
  const soup = getItem(itemId('bowl-frostgrass-soup')).effect!
  const from = { x: client.player.position.x + 100, y: client.player.position.y }
  const taken = (): number => {
    client.player.health = 100
    client.player.graceUntil = 0
    hurt(room, client.player.id, 40, from)
    return 100 - client.player.health
  }
  const bare = taken()
  assert.equal(bare, damageAfterArmor(40, wornArmor(client.player.inventory).defense))
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(taken(), damageAfterArmor(40, soup.amount), `${soup.amount} armour`)
  run(room, [client], 5 * TPS)
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok, 'eaten again')
  assert.deepEqual(
    client.effects.map(([kind]) => kind),
    ['armor'],
    'still one',
  )
  assert.ok(client.effects[0][2] > soup.ticks - 10, 'from the start')
  assert.equal(taken(), damageAfterArmor(40, soup.amount), 'no more armour than one')
  client.command({ k: 'eat', slot: 1 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok, 'bread too, beside it')
  assert.deepEqual(client.effects.map(([kind]) => kind).sort(), ['armor', 'regen'])
  run(room, [client], soup.ticks)
  assert.equal(taken(), bare, 'worn off')
})

test('a poisonous mushroom poisons whoever eats it: health lost every second, through any armour, for as long as it lasts', () => {
  const { room, client } = arena('POISON', { 'poisonous-mushroom': 2 })
  const poison = getItem(itemId('poisonous-mushroom')).effect!
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  const after = client.player.health
  run(room, [client], poison.ticks + TPS)
  assert.ok(Math.abs(after - client.player.health - Math.round((poison.amount * poison.ticks) / TPS)) <= poison.amount, `${after - client.player.health} lost`)
  const now = client.player.health
  run(room, [client], 3 * TPS)
  assert.equal(client.player.health, now, 'then no more')
})

test('the potion slot only gives potions; a truesight flesh is eaten held', () => {
  const { room, client } = arena('POTIONS', { 'truesight-flesh': 1 })
  client.player.inventory.slots[POTION_SLOT] = { ...client.player.inventory.slots[POTION_SLOT], item: itemId('bread'), count: 2 }
  client.command({ k: 'eat', slot: POTION_SLOT })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'notPotion', 'food there anyway is not eaten from it')
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  assert.ok(client.player.truesight)
})

test('frostgrass soup: water boiled in a barrel with enough frostgrass for every bucket all turns to soup at once; a bowl put in comes out a bowl of soup, using soup', () => {
  // (How much frostgrass a bucket, how hot, how long and how much a bowl takes are the data's.)
  const boil = BARREL_RECIPES.find((recipe) => recipe.liquidInto === LIQUIDS.indexOf('frostgrass soup'))!
  const perBucket = boil.perBucket[0][1]
  const fill = BARREL_RECIPES.find((recipe) => recipe.output === itemId('bowl-frostgrass-soup'))!
  const barrel = createEntity(1, 'barrel', 0, 0, 0, 0) as BarrelEntity
  barrel.sealed = 0
  barrel.liquid = LIQUID_WATER
  barrel.amount = BARREL_CAPACITY
  barrel.inv.slots[BARREL_SOLIDS[0]] = { item: itemId('frostgrass'), count: perBucket * BARREL_CAPACITY - 1 }
  barrel.heat = boil.heat
  for (let i = 0; i < 2 * boil.ticks; i++) stepBarrel(barrel)
  assert.equal(LIQUIDS[barrel.liquid], 'water', 'not with too little frostgrass')
  barrel.inv.slots[BARREL_SOLIDS[0]].count = perBucket * BARREL_CAPACITY
  barrel.heat = 0
  for (let i = 0; i < 2 * boil.ticks; i++) stepBarrel(barrel)
  assert.equal(LIQUIDS[barrel.liquid], 'water', 'not without boiling it')
  barrel.heat = boil.heat
  for (let i = 0; i < 2 * boil.ticks && LIQUIDS[barrel.liquid] === 'water'; i++) stepBarrel(barrel)
  assert.equal(LIQUIDS[barrel.liquid], 'frostgrass soup')
  assert.equal(barrel.amount, BARREL_CAPACITY, 'a barrel full of it')
  assert.equal(barrel.inv.slots[BARREL_SOLIDS[0]].count, 0, 'all the frostgrass used')
  barrel.heat = 0
  barrel.inv.slots[BARREL_SOLIDS[0]] = { item: itemId('wood-bowl'), count: 2 }
  for (let i = 0; i < 4 * fill.ticks; i++) stepBarrel(barrel)
  assert.deepEqual(barrel.inv.slots[BARREL_OUTPUT], { item: itemId('bowl-frostgrass-soup'), count: 2 * fill.count }, 'the bowls, filled')
  assert.equal(barrel.amount, BARREL_CAPACITY - 2 * fill.liquidUse, 'the soup they took')
  assert.ok(getItem(itemId('frostgrass-soup-bucket')).bucket === 'frostgrass soup', 'drawn off in a bucket, as any liquid')
})

test('a bowl is cut from a log with a knife at the stump; a poisonous mushroom is made at the altar from a mushroom and essence', () => {
  const bowl = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('wood-bowl'))!
  assert.equal(bowl.tool, 'knife')
  assert.deepEqual(new Set(bowl.inputs.map(([item]) => item)), new Set([itemId('oak-log')]))
  const poison = ALTAR_RECIPES.find((recipe) => recipe.output === itemId('poisonous-mushroom'))!
  assert.equal(poison.onAltar?.item, itemId('mushroom'), 'the mushroom on the altar itself')
  assert.deepEqual(new Set(poison.inputs.map(([item]) => item)), new Set([itemId('essence')]))
})

test('the anvil makes nails of every metal from its ingots, and the bronze axe and pickaxe from ingots, string and sticks', () => {
  for (const metal of ['tin', 'copper', 'bronze']) {
    const nail = STATION_RECIPES.anvil.find((recipe) => recipe.output === itemId(`${metal}-nail`))!
    assert.deepEqual(new Set(nail.inputs.map(([item]) => item)), new Set([itemId(`${metal}-ingot`)]))
    assert.equal(getItem(itemId(`${metal}-nail`)).metal, metal)
  }
  for (const [key, tool] of [
    ['bronze-axe', 'axe'],
    ['bronze-pickaxe', 'pickaxe'],
  ] as const) {
    const recipe = STATION_RECIPES.anvil.find((candidate) => candidate.output === itemId(key))!
    assert.deepEqual(new Set(recipe.inputs.map(([item]) => getItem(item as number).key)), new Set(['bronze-ingot', 'string', 'stick']))
    assert.equal(getItem(itemId(key)).tool, tool)
  }
})
