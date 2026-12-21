import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  BUILDINGS,
  CAMPFIRE_COOK,
  CAMPFIRE_COOKED,
  CASTING,
  CASTING_SLOT,
  castingStage,
  cookingOf,
  countOf,
  CRUCIBLE,
  CRUCIBLE_SETUP,
  crucibleHolds,
  crucibleWith,
  getItem,
  itemByKey,
  itemId,
  meltOf,
  pourOut,
  STATION_RECIPES,
  SUB,
  TPS,
  type Entity,
  type ItemId,
  type StationKind,
} from '../packages/shared/src/index.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

// A room with bare ground, no animals, a player at the spawn with what was asked for.
function smith(code: string, items: Record<string, number>): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { dropsOnGround: false, animals: false, plants: false })
  const client = new TestClient(room, 'Smith')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

function place(room: GameRoom, client: TestClient, key: string, x: number, y: number): Entity {
  const slot = slotOf(client, key)
  client.command({ k: 'place', x, y, slot })
  run(room, [client], 3)
  const placed = room.world.entityAt(x, y)
  assert.ok(placed, `the ${key} was put down`)
  return placed
}

const middleOf = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })
const here = (client: TestClient): { x: number; y: number } => ({ x: Math.floor(client.player.position.x / SUB), y: Math.floor(client.player.position.y / SUB) })
const slotOf = (client: TestClient, key: string): number => client.player.inventory.slots.findIndex((held) => held.item === itemId(key) && held.count > 0)
const slotsOf = (room: GameRoom, id: number): Array<{ item: number; count: number }> => (room.world.entity(id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots
const lastWhy = (client: TestClient): string | undefined => client.results.at(-1)?.why
const recipeFor = (station: StationKind, key: string) => STATION_RECIPES[station].find((recipe) => recipe.output === itemId(key))
const inputsOf = (station: StationKind, key: string): Set<number> => new Set(recipeFor(station, key)!.inputs.map(([item]) => item as number))

// A crucible holding these (by key), in its slot of a player's inventory.
function filled(keys: string[]): ItemId {
  let crucible = CRUCIBLE
  for (const key of keys) crucible = crucibleWith(crucible, itemId(key)) as ItemId
  return crucible
}

test('ingot molds are shaped from clay at the pottery station, fired in a kiln, and put down on the ground', () => {
  assert.deepEqual(inputsOf('pottery', 'unfired-ingot-mold'), new Set([itemId('clay')]))
  assert.equal(cookingOf(itemId('unfired-ingot-mold'), 'kiln')?.into, itemId('ingot-mold'), 'the kiln fires a mold')
  assert.equal(cookingOf(itemId('unfired-ingot-mold'), 'campfire'), undefined, 'a campfire does not')
  assert.equal(getItem(itemId('ingot-mold')).places, 'mold')
})

test('nuggets are chunks now: a save that has them keeps them, as chunks', () => {
  assert.equal(itemByKey('copper-nugget')?.key, 'copper-chunk')
  assert.equal(itemByKey('tin-nugget')?.key, 'tin-chunk')
})

test('copper and tin melt alone, or together only 3 to 1, into bronze; every chunk and ingot is one ingot’s worth', () => {
  const bronze = itemId('bronze-ingot')
  assert.deepEqual(meltOf(['copper-chunk', 'copper-chunk', 'copper-ingot', 'tin-chunk'].map(itemId)), { molten: bronze, amount: 4 })
  assert.deepEqual(meltOf(['copper-chunk', 'tin-ingot'].map(itemId)), undefined, '1 to 1 does not melt')
  assert.deepEqual(meltOf(['copper-chunk', 'copper-chunk', 'tin-chunk'].map(itemId)), undefined, '2 to 1 does not melt')
  assert.deepEqual(meltOf(['tin-chunk', 'tin-ingot'].map(itemId)), { molten: itemId('tin-ingot'), amount: 2 })
  assert.deepEqual(meltOf([itemId('copper-chunk')]), { molten: itemId('copper-ingot'), amount: 1 })
  assert.equal(CRUCIBLE_SETUP.slots, 4)
})

test('what the anvil makes melts down again: a rod is an ingot\'s worth, a plate two, a gear four; bronze parts melt back into bronze by themselves', () => {
  const copper = itemId('copper-ingot')
  const bronze = itemId('bronze-ingot')
  assert.deepEqual(meltOf([itemId('copper-gear')]), { molten: copper, amount: 4 }, 'a gear: four ingots of copper')
  assert.deepEqual(meltOf(['copper-plate', 'copper-rod', 'copper-ingot'].map(itemId)), { molten: copper, amount: 4 })
  assert.deepEqual(meltOf(['tin-rod', 'tin-plate'].map(itemId)), { molten: itemId('tin-ingot'), amount: 3 })
  assert.deepEqual(meltOf(['bronze-plate', 'bronze-rod', 'bronze-ingot'].map(itemId)), { molten: bronze, amount: 4 }, 'bronze back into bronze')
  assert.deepEqual(meltOf(['copper-plate', 'copper-ingot', 'tin-rod'].map(itemId)), { molten: bronze, amount: 4 }, '3 to 1 by worth: bronze')
  assert.equal(meltOf(['bronze-rod', 'copper-rod'].map(itemId)), undefined, 'bronze mixed with copper does not melt')
  // A crucible holds four ingots' worth: a gear fills it.
  const withGear = crucibleWith(CRUCIBLE, itemId('tin-gear'))
  assert.ok(typeof withGear === 'number', 'a gear goes in')
  assert.equal(crucibleWith(withGear, itemId('tin-rod')), 'crucibleFull', 'and nothing after it')
  const twoPlates = crucibleWith(crucibleWith(CRUCIBLE, itemId('copper-plate')) as number, itemId('copper-plate'))
  assert.ok(typeof twoPlates === 'number')
  assert.equal(crucibleWith(twoPlates, itemId('copper-chunk')), 'crucibleFull', 'two plates fill it')
  // Melted and poured: as many ingots as it was worth.
  let molten = cookingOf(withGear, 'kiln')!.into
  let ingots = 0
  for (let poured = pourOut(molten); poured; poured = pourOut(molten)) {
    ingots++
    molten = poured.crucible
  }
  assert.equal(ingots, 4, 'four tin ingots from the gear')
})

test('a crucible opened in hand takes copper and tin, one to a slot, up to four, and gives them back', () => {
  const { room, client } = smith('CRUCIBLE', { crucible: 1, 'copper-chunk': 5, 'tin-ingot': 1, 'oak-log': 1 })
  const crucible = slotOf(client, 'crucible')
  const put = (key: string): void => {
    client.command({ k: 'crucible', slot: crucible, action: 'put', i: slotOf(client, key) })
    run(room, [client], 2)
  }
  put('oak-log')
  assert.equal(lastWhy(client), 'notMeltable')
  for (let i = 0; i < 3; i++) put('copper-chunk')
  put('tin-ingot')
  const holds = crucibleHolds(client.player.inventory.slots[crucible].item)!
  assert.deepEqual(holds.contents.map((item) => getItem(item).key).sort(), ['copper-chunk', 'copper-chunk', 'copper-chunk', 'tin-ingot'])
  assert.equal(countOf(client.player.inventory, itemId('copper-chunk')), 2, 'one each went in')
  put('copper-chunk')
  assert.equal(lastWhy(client), 'crucibleFull')
  // Taken out again: the tin ingot (the last in item order).
  client.command({ k: 'crucible', slot: crucible, action: 'take', i: 3 })
  run(room, [client], 2)
  assert.equal(countOf(client.player.inventory, itemId('tin-ingot')), 1)
  assert.equal(crucibleHolds(client.player.inventory.slots[crucible].item)!.contents.length, 3)
  assert.equal(client.player.inventory.slots[crucible].item, filled(['copper-chunk', 'copper-chunk', 'copper-chunk']))
})

test('in a kiln hot enough (on charcoal), 3 copper to 1 tin melts into bronze; a wrong mix sits there and never melts', () => {
  const { room, client } = smith('MELT', { kiln: 2, charcoal: 40 })
  const crucibles = [filled(['copper-chunk', 'copper-chunk', 'copper-chunk', 'tin-chunk']), filled(['copper-chunk', 'tin-chunk'])]
  crucibles.forEach((item, i) => (client.player.inventory.slots[10 + i] = { item, count: 1 }))
  const me = here(client)
  const good = place(room, client, 'kiln', me.x + 2, me.y)
  const bad = place(room, client, 'kiln', me.x - 2, me.y)
  for (const [kiln, crucible] of [[good, crucibles[0]], [bad, crucibles[1]]] as const) {
    client.command({ k: 'put', id: kiln.id, item: crucible, max: 1 })
    client.command({ k: 'put', id: kiln.id, item: itemId('charcoal'), max: 20 })
    client.command({ k: 'machine', id: kiln.id, action: 'light' })
  }
  run(room, [client], 3)
  assert.equal(slotsOf(room, bad.id)[CAMPFIRE_COOK].item, filled(['copper-chunk', 'tin-chunk']), 'a wrong mix still goes in')
  run(room, [client], cookingOf(crucibles[0], 'kiln')!.ticks + 20 * TPS)
  const out = slotsOf(room, good.id)[CAMPFIRE_COOKED]
  assert.deepEqual(crucibleHolds(out.item), { contents: [], molten: itemId('bronze-ingot'), amount: 4 }, 'molten bronze, four ingots’ worth')
  assert.equal(slotsOf(room, bad.id)[CAMPFIRE_COOK].item, filled(['copper-chunk', 'tin-chunk']), 'the wrong mix never melts')
  assert.equal(slotsOf(room, bad.id)[CAMPFIRE_COOKED].count, 0)
  assert.equal((room.world.entity(bad.id) as unknown as { cook: number }).cook, 0, 'and the kiln is not going on it')
  assert.deepEqual(differingChunks(room, client), [])
})

test('a molten crucible cannot be opened; poured into an ingot mold put down, the metal is in at once, hardens, and comes out as an ingot, the mold gone', () => {
  const molten = filled(['copper-chunk', 'copper-chunk', 'copper-chunk', 'tin-chunk'])
  const { room, client } = smith('CAST', { 'ingot-mold': 2, crucible: 1, 'copper-chunk': 1 })
  const crucible = slotOf(client, 'crucible')
  client.player.inventory.slots[crucible] = { item: cookingOf(molten, 'kiln')!.into, count: 1 }
  client.command({ k: 'crucible', slot: crucible, action: 'put', i: slotOf(client, 'copper-chunk') })
  client.command({ k: 'crucible', slot: crucible, action: 'take', i: 0 })
  run(room, [client], 2)
  assert.deepEqual(client.results.slice(-2).map((result) => result.why), ['molten', 'molten'])

  const me = here(client)
  const mold = place(room, client, 'ingot-mold', me.x + 1, me.y)
  assert.equal(mold.kind, 'mold')
  assert.equal(slotsOf(room, mold.id)[CASTING_SLOT].item, CASTING.mold, 'put down, it holds itself')
  assert.equal(countOf(client.player.inventory, CASTING.mold), 1)
  // Nothing goes in or out of it any other way.
  client.command({ k: 'take', id: mold.id, item: CASTING.mold, max: 1 })
  client.command({ k: 'put', id: mold.id, item: CASTING.mold, max: 1 })
  run(room, [client], 2)
  assert.ok(client.results.slice(-2).every((result) => !result.ok))

  client.command({ k: 'cast', id: mold.id, slot: crucible })
  run(room, [client], 2)
  assert.deepEqual(crucibleHolds(client.player.inventory.slots[crucible].item), { contents: [], molten: itemId('bronze-ingot'), amount: 3 }, 'one ingot’s worth poured')
  const stage = (): string => castingStage(room.world.entity(mold.id) as Entity & { kind: 'mold' }).stage
  assert.equal(stage(), 'hardening', 'full at once, and hardening')
  client.command({ k: 'cast', id: mold.id, slot: crucible })
  client.command({ k: 'attack', slot: -1, ...middleOf(me.x + 1, me.y) })
  run(room, [client], 3)
  assert.equal(client.results.find((result) => result.why === 'hardening') !== undefined, true, 'not until it has hardened')
  assert.ok(room.world.entity(mold.id), 'nor knocked up while it hardens')
  run(room, [client], CASTING.hardenTicks)
  assert.equal(stage(), 'done')
  client.command({ k: 'cast', id: mold.id, slot: crucible })
  run(room, [client], 2)
  assert.equal(countOf(client.player.inventory, itemId('bronze-ingot')), 1, 'the ingot')
  assert.equal(room.world.entity(mold.id), undefined, 'the mold is gone')
  assert.deepEqual(differingChunks(room, client), [])
})

test('what is in a mold put down cannot be moved or dropped out of it by its slot: the ingot only comes out hardened, with a right click, and the mold with it', () => {
  // (Things dropped land on the ground in this one, so a drop is refused only for coming out of the mold.)
  const room = new GameRoom('MOLDSLOT', 11, { animals: false, plants: false })
  const client = new TestClient(room, 'Smith')
  run(room, [client], 5)
  client.player.inventory.slots[0] = { item: itemId('ingot-mold'), count: 1 }
  client.player.inventory.slots[1] = { item: itemId('crucible'), count: 1 }
  const crucible = slotOf(client, 'crucible')
  client.player.inventory.slots[crucible] = { item: cookingOf(filled(['tin-chunk']), 'kiln')!.into, count: 1 }
  const me = here(client)
  const mold = place(room, client, 'ingot-mold', me.x + 1, me.y)
  client.command({ k: 'cast', id: mold.id, slot: crucible })
  run(room, [client], 2)
  assert.equal(slotsOf(room, mold.id)[CASTING_SLOT].item, itemId('tin-ingot'), 'poured')
  const free = client.player.inventory.slots.findIndex((slot, i) => i < 9 && slot.count === 0)
  client.command({ k: 'slot', from: { id: mold.id, i: CASTING_SLOT }, to: { id: 0, i: free }, count: 1 })
  client.command({ k: 'drop', from: { id: mold.id, i: CASTING_SLOT }, count: 1, x: 0, y: 0 })
  run(room, [client], 2)
  assert.deepEqual(client.results.slice(-2).map((result) => result.why), ['noDeposit', 'noDeposit'])
  assert.equal(slotsOf(room, mold.id)[CASTING_SLOT].item, itemId('tin-ingot'), 'the metal is still in it')
  assert.equal(countOf(client.player.inventory, itemId('tin-ingot')), 0)
  assert.deepEqual(differingChunks(room, client), [])
})

test('an empty mold comes back up at a punch; pouring is from anywhere in reach, and a mold stands in nobody\'s way; the last pour leaves the crucible empty', () => {
  const { room, client } = smith('POUR', { 'ingot-mold': 2, crucible: 1 })
  const crucible = slotOf(client, 'crucible')
  client.player.inventory.slots[crucible] = { item: cookingOf(filled(['tin-chunk']), 'kiln')!.into, count: 1 }
  const me = here(client)
  const near = place(room, client, 'ingot-mold', me.x + 1, me.y)
  client.command({ k: 'attack', slot: -1, ...middleOf(me.x + 1, me.y) })
  run(room, [client], 3)
  assert.equal(room.world.entity(near.id), undefined)
  assert.equal(countOf(client.player.inventory, CASTING.mold), 2, 'the mold, back')

  const far = place(room, client, 'ingot-mold', me.x + 4, me.y)
  assert.equal(BUILDINGS.mold.solid, false, 'not solid')
  assert.equal(BUILDINGS.mold.blocksAnimals, false)
  client.command({ k: 'cast', id: far.id, slot: crucible })
  run(room, [client], 2)
  assert.equal(client.results.at(-1)?.ok, true, 'from 4 tiles off it pours')
  assert.equal(client.player.inventory.slots[crucible].item, CRUCIBLE, 'and the crucible is empty again')
  assert.equal(slotsOf(room, far.id)[CASTING_SLOT].item, itemId('tin-ingot'))
})
