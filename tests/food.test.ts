import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  ALTAR_RECIPES,
  BARREL_CAPACITY,
  BARREL_OUTPUT,
  BARREL_RECIPES,
  BARREL_SOLIDS,
  cookingOf,
  createEntity,
  damageAfterArmor,
  getItem,
  isFood,
  isPotion,
  itemId,
  LIQUID_WATER,
  LIQUIDS,
  matches,
  playerMaxHealth,
  FOOD_SLOT,
  FOOD_COOLDOWN_TICKS,
  ITEMS,
  fitsSlot,
  playerInventory,
  STATION_RECIPES,
  stepBarrel,
  TPS,
  whyNotEat,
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

test('every food heals at once, by its own amount (food.json), and goes in the food slot; raw meat is not eaten; potions work for a while and never go in the food slot', () => {
  const slot = playerInventory().slots[FOOD_SLOT]
  for (const key of ['berries', 'mushroom', 'cooked-meat', 'cooked-chicken', 'fried-egg', 'bread', 'breakfast-sandwich', 'mummy-bandages']) {
    const food = getItem(itemId(key))
    assert.ok((food.heals ?? 0) > 0 && !food.effect, `${key} heals at once`)
    assert.ok(fitsSlot(slot, food.id) && !isPotion(food.id), `${key} goes in the food slot`)
  }
  for (const key of ['meat', 'raw-chicken', 'egg']) assert.ok(!isFood(itemId(key)), `${key} is not eaten`)
  for (const key of ['rejuvenation-potion', 'defense-potion']) {
    assert.ok(isPotion(itemId(key)) && getItem(itemId(key)).effect, `${key}: a potion, working for a while`)
    assert.ok(!fitsSlot(slot, itemId(key)), `${key}: not in the food slot`)
  }
  assert.equal(getItem(itemId('rejuvenation-potion')).effect?.kind, 'regen', 'the rejuvenation potion heals over a while')
  assert.equal(getItem(itemId('poisonous-mushroom')).effect?.kind, 'poison')
})

test('raw fish cooks over a fire into cooked fish, a cooked meat as the others are: it goes where any cooked meat does, and heals at once', () => {
  const fish = itemId('raw-fish')
  const cooked = itemId('cooked-fish')
  for (const fire of ['campfire', 'oven'] as const) assert.equal(cookingOf(fish, fire)?.into, cooked, `on a ${fire}`)
  assert.deepEqual(getItem(cooked).tags, getItem(itemId('cooked-meat')).tags, 'the same kind as cooked meat')
  assert.ok(matches('#cooked meat', cooked), 'any cooked meat')
  const food = getItem(cooked)
  assert.ok((food.heals ?? 0) > 0 && !food.effect && fitsSlot(playerInventory().slots[FOOD_SLOT], cooked), 'eaten from the food slot, healing at once')
  assert.ok(!isFood(fish), 'raw fish is not eaten')
})

test('the soups work for a while, as long as each other: rejuvenation soup heals a second, frostgrass soup gives armour', () => {
  const rejuvenation = getItem(itemId('bowl-rejuvenation-soup')).effect
  const frostgrass = getItem(itemId('bowl-frostgrass-soup')).effect
  assert.equal(rejuvenation?.kind, 'regen')
  assert.equal(frostgrass?.kind, 'armor')
  assert.equal(rejuvenation?.ticks, frostgrass?.ticks)
})

test('food is eaten from the food slot (F) or the hotbar, healing at once, once every FOOD_COOLDOWN_TICKS whichever; not at full health', () => {
  const { room, client } = arena('MEAL', { bread: 3 })
  const bread = getItem(itemId('bread'))
  client.player.inventory.slots[FOOD_SLOT] = { ...client.player.inventory.slots[FOOD_SLOT], item: bread.id, count: 3 }
  client.player.health = 10
  client.command({ k: 'eat', slot: FOOD_SLOT })
  run(room, [client], 3)
  assert.equal(client.player.health, 10 + bread.heals!, 'healed at once')
  assert.equal(client.player.inventory.slots[FOOD_SLOT].count, 2)
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'eatTooSoon', 'not again so soon, from the hotbar either')
  run(room, [client], FOOD_COOLDOWN_TICKS)
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok, 'once the cooldown is over')
  assert.equal(client.player.health, 10 + 2 * bread.heals!)
  run(room, [client], FOOD_COOLDOWN_TICKS)
  client.player.health = playerMaxHealth(client.player.inventory, client.player.truesight)
  client.command({ k: 'eat', slot: FOOD_SLOT })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'fullHealth', 'not at full health')
})

test('a potion is drunk from the hotbar whenever, its effect taking the place of one of its kind; never from the food slot', () => {
  const { room, client } = arena('DRINK', { 'rejuvenation-potion': 3 })
  const potion = getItem(itemId('rejuvenation-potion')).effect!
  client.player.health = 10
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.deepEqual(
    client.effects.map(([kind, item]) => [kind, item]),
    [['regen', itemId('rejuvenation-potion')]],
    'it works on them',
  )
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok, 'another at once: no cooldown')
  assert.equal(client.effects.length, 1, 'still one')
  assert.ok(client.effects[0][2] > potion.ticks - 10, 'from the start')
  // One put in the food slot anyway (as an old world might have it): not drunk from there.
  client.player.inventory.slots[FOOD_SLOT] = { ...client.player.inventory.slots[FOOD_SLOT], item: itemId('rejuvenation-potion'), count: 1 }
  client.command({ k: 'eat', slot: FOOD_SLOT })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'potionInFoodSlot')
})

test('a soup (what works for a while, not a potion) is eaten whenever, from the food slot or held: it neither starts the food cooldown nor waits for it', () => {
  const { room, client } = arena('SOUP', { 'bowl-rejuvenation-soup': 3, bread: 3 })
  assert.ok(getItem(itemId('bowl-rejuvenation-soup')).effect, 'a soup works for a while')
  client.player.inventory.slots[FOOD_SLOT] = { ...client.player.inventory.slots[FOOD_SLOT], item: itemId('bowl-rejuvenation-soup'), count: 2 }
  client.player.health = 10
  const eat = (slot: number): string | undefined => {
    client.command({ k: 'eat', slot })
    run(room, [client], 3)
    return client.results.at(-1)?.ok ? 'ok' : client.results.at(-1)?.why
  }
  assert.equal(eat(FOOD_SLOT), 'ok', 'soup from the food slot')
  assert.equal(eat(1), 'ok', 'bread at once after it: the soup started no cooldown')
  assert.equal(eat(FOOD_SLOT), 'ok', 'and soup at once after the bread: it does not wait for one')
  assert.equal(eat(0), 'ok', 'held too')
  assert.equal(eat(1), 'eatTooSoon', 'the bread still has its cooldown')
})

test('a bowl of frostgrass soup gives armour for as long as it lasts, alongside soup that heals; then it wears off', () => {
  const { room, client } = arena('SOUP', { 'bowl-frostgrass-soup': 2, 'bowl-rejuvenation-soup': 1 })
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
  run(room, [client], FOOD_COOLDOWN_TICKS)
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
  run(room, [client], FOOD_COOLDOWN_TICKS)
  client.command({ k: 'eat', slot: 1 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok, 'rejuvenation soup too, beside it')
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

test('a truesight flesh is eaten held', () => {
  const { room, client } = arena('FLESH', { 'truesight-flesh': 1 })
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  assert.ok(client.player.truesight)
})

test('rejuvenation soup: mushrooms boiled in water in a sealed barrel; a bowl put in comes out a bowl of soup. The rejuvenation potion is made from mushrooms and sunflowers', () => {
  const soup = BARREL_RECIPES.find((recipe) => recipe.liquidInto === LIQUIDS.indexOf('rejuvenation soup'))
  assert.ok(soup, 'a barrel makes it')
  assert.equal(soup.liquid, LIQUID_WATER)
  assert.ok(soup.sealed && soup.heat > 0, 'sealed, and boiled')
  assert.deepEqual(
    soup.perBucket.map(([match]) => match),
    [itemId('mushroom')],
    'mushrooms for every bucket',
  )
  const bowl = BARREL_RECIPES.find((recipe) => recipe.output === itemId('bowl-rejuvenation-soup'))
  assert.ok(bowl && bowl.liquid === LIQUIDS.indexOf('rejuvenation soup'), 'a bowl of it, from it')
  const potion = Object.values(STATION_RECIPES)
    .flat()
    .find((recipe) => recipe.output === itemId('rejuvenation-potion'))
  assert.ok(potion, 'made at a station')
  const inputs = potion.inputs.map(([match]) => match)
  assert.ok(inputs.includes(itemId('mushroom')) && inputs.includes(itemId('sunflower')))
  assert.ok(!ITEMS.some((item) => item.key === 'health-potion'), 'no health potion any more')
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

test('a bowl is cut with a knife at the stump; a poisonous mushroom is made at the altar', () => {
  const bowl = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('wood-bowl'))!
  assert.equal(bowl.tool, 'knife')
  assert.ok(ALTAR_RECIPES.some((recipe) => recipe.output === itemId('poisonous-mushroom')))
})

test('the anvil makes nails of every metal, and the bronze axe and pickaxe', () => {
  for (const metal of ['tin', 'copper', 'bronze']) {
    assert.ok(
      STATION_RECIPES.anvil.some((recipe) => recipe.output === itemId(`${metal}-nail`)),
      `${metal} nail`,
    )
    assert.equal(getItem(itemId(`${metal}-nail`)).metal, metal)
  }
  for (const [key, tool] of [
    ['bronze-axe', 'axe'],
    ['bronze-pickaxe', 'pickaxe'],
  ] as const) {
    assert.ok(
      STATION_RECIPES.anvil.some((candidate) => candidate.output === itemId(key)),
      key,
    )
    assert.equal(getItem(itemId(key)).tool, tool)
  }
})

test('why a food cannot be eaten: it would knock them out, they are not hurt, or it is too soon; what works for a while is eaten whenever', () => {
  const [bread, flesh, soup] = ['bread', 'truesight-flesh', 'bowl-rejuvenation-soup'].map((key) => getItem(itemId(key)))
  const most = 100
  assert.equal(whyNotEat(bread, most, most, true), 'fullHealth')
  assert.equal(whyNotEat(bread, most - 1, most, false), 'eatTooSoon')
  assert.equal(whyNotEat(bread, most - 1, most, true), undefined)
  assert.equal(whyNotEat(soup, most, most, false), undefined, 'a soup, at full health and under the cooldown')
  assert.equal(whyNotEat(flesh, flesh.hurts!, most, true), 'wouldKill')
  assert.equal(whyNotEat(flesh, flesh.hurts! + 1, most, true), undefined)
})
