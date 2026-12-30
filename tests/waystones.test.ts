import assert from 'node:assert/strict'
import test from 'node:test'
import buildingsData from '../data/buildings/buildings.json' with { type: 'json' }
import { GameRoom } from '@factory/room'
import {
  ALTAR_CORE,
  ALTAR_GLOW_TICKS,
  entityToState,
  getItem,
  ALTAR_REACH,
  ALTAR_RECIPES,
  BUILDINGS,
  countOf,
  HP_FROM_DATA,
  itemId,
  ITEMS,
  KEY_RIGHT,
  STACK_SIZE,
  stackLimit,
  STATION_LAYOUT,
  STATION_RECIPES,
  SUB,
  WARP_TICKS,
  type AltarRecipe,
  type Entity,
  type ItemId,
} from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

function room(code: string, items: Record<string, number>): { room: GameRoom; client: TestClient } {
  const made = new GameRoom(code, 11, { animals: false, plants: false })
  const client = new TestClient(made, 'Traveller')
  run(made, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room: made, client }
}

function tileOf(client: TestClient): { x: number; y: number } {
  return { x: Math.floor(client.player.position.x / SUB), y: Math.floor(client.player.position.y / SUB) }
}

function place(made: GameRoom, client: TestClient, slot: number, x: number, y: number): Entity {
  client.command({ k: 'place', x, y, slot })
  run(made, [client], 5)
  const placed = made.world.entityAt(x, y)
  assert.ok(placed, 'it was put down')
  return placed
}

test('every building that is hit has its hits in data/buildings/buildings.json, and they are what the game uses', () => {
  const data = buildingsData as Record<string, { hp: number }>
  assert.deepEqual(new Set(Object.keys(data)), new Set(HP_FROM_DATA))
  for (const kind of HP_FROM_DATA) assert.equal(BUILDINGS[kind].maxHp, data[kind].hp, kind)
  assert.ok(HP_FROM_DATA.includes('waystone') && HP_FROM_DATA.includes('worker'))
})

test('a tool Craft put in a station goes back to the player when they leave it, if it has stopped; left while it works, or put in by hand, it stays; with no room it stays', () => {
  const planks = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('oak-plank'))!
  const toolSlot = STATION_LAYOUT.stump.tool!
  const toolIn = (made: GameRoom, id: number): number => {
    const stump = made.world.entity(id)
    return stump && 'inv' in stump ? stump.inv.slots[toolSlot].count : -1
  }

  // Craft lends the axe; closing the stump brings it back.
  {
    const { room: made, client } = room('LEND', { stump: 1, axe: 1, 'oak-log': 2 })
    const spot = tileOf(client)
    const stump = place(made, client, 0, spot.x + 2, spot.y)
    client.command({ k: 'open', id: stump.id })
    client.command({ k: 'put', id: stump.id, item: itemId('oak-log'), max: 2 })
    client.command({ k: 'work', id: stump.id, recipe: planks.number })
    run(made, [client], 5)
    assert.equal(toolIn(made, stump.id), 1, 'the axe went in')
    assert.equal(countOf(client.player.inventory, itemId('axe')), 0)
    run(made, [client], planks.ticks * 2 + 5)
    assert.equal(toolIn(made, stump.id), 1, 'it stays while they are at the stump')
    client.command({ k: 'open', id: 0 })
    run(made, [client], 3)
    assert.equal(toolIn(made, stump.id), 0, 'gone from the stump')
    assert.equal(countOf(client.player.inventory, itemId('axe')), 1, 'back in their things')
    assert.deepEqual(differingChunks(made, client), [])
  }

  // Left while it is still at work: the axe stays in for it to go on, and is still there once it has stopped.
  {
    const log = planks.inputs[0][1]
    const { room: made, client } = room('LENDAWAY', { stump: 1, axe: 1, 'oak-log': 3 * log })
    const spot = tileOf(client)
    const stump = place(made, client, 0, spot.x + 2, spot.y)
    client.command({ k: 'open', id: stump.id })
    client.command({ k: 'put', id: stump.id, item: itemId('oak-log'), max: 3 * log })
    client.command({ k: 'work', id: stump.id, recipe: planks.number })
    run(made, [client], 5)
    client.command({ k: 'open', id: 0 })
    client.player.position = { x: client.player.position.x + 30 * SUB, y: client.player.position.y }
    run(made, [client], planks.ticks)
    assert.equal(toolIn(made, stump.id), 1, 'still in the stump while it works')
    run(made, [client], 3 * planks.ticks)
    assert.equal(toolIn(made, stump.id), 1, 'and once it has stopped')
    assert.equal(countOf(client.player.inventory, itemId('axe')), 0, 'not back in their things')
  }

  // Leaving the game while it is at work: the axe stays in the stump, which goes on and finishes.
  {
    const log = planks.inputs[0][1]
    const { room: made, client } = room('LEAVEWORK', { stump: 1, axe: 1, 'oak-log': 3 * log })
    const watcher = new TestClient(made, 'Watcher')
    const spot = tileOf(client)
    const stump = place(made, client, 0, spot.x + 2, spot.y)
    client.command({ k: 'open', id: stump.id })
    client.command({ k: 'put', id: stump.id, item: itemId('oak-log'), max: 3 * log })
    client.command({ k: 'work', id: stump.id, recipe: planks.number })
    run(made, [client, watcher], 5)
    made.leave(client.player)
    run(made, [watcher], 4 * planks.ticks)
    const left = made.world.entity(stump.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }
    assert.equal(toolIn(made, stump.id), 1, 'the axe stayed')
    assert.equal(left.inv.slots[STATION_LAYOUT.stump.output].count, 3 * planks.count, 'and it made all three')
  }

  // Put in by hand: it stays.
  {
    const { room: made, client } = room('HANDTOOL', { stump: 1, axe: 1, 'oak-log': 2 })
    const spot = tileOf(client)
    const stump = place(made, client, 0, spot.x + 2, spot.y)
    client.command({ k: 'open', id: stump.id })
    client.command({ k: 'put', id: stump.id, item: itemId('axe'), max: 1 })
    client.command({ k: 'put', id: stump.id, item: itemId('oak-log'), max: 2 })
    client.command({ k: 'work', id: stump.id, recipe: planks.number })
    run(made, [client], 5)
    client.command({ k: 'open', id: 0 })
    run(made, [client], 3)
    assert.equal(toolIn(made, stump.id), 1, 'the axe stayed in the stump')
    assert.equal(countOf(client.player.inventory, itemId('axe')), 0)
  }

  // No room for it: it stays.
  {
    const { room: made, client } = room('FULLTOOL', { stump: 1, axe: 1, 'oak-log': 2 })
    const spot = tileOf(client)
    const stump = place(made, client, 0, spot.x + 2, spot.y)
    client.command({ k: 'open', id: stump.id })
    client.command({ k: 'put', id: stump.id, item: itemId('oak-log'), max: 2 })
    client.command({ k: 'work', id: stump.id, recipe: planks.number })
    run(made, [client], 5)
    client.player.inventory.slots.forEach((slot) => {
      slot.item = itemId('stone')
      slot.count = 100
    })
    client.command({ k: 'open', id: 0 })
    run(made, [client], 3)
    assert.equal(toolIn(made, stump.id), 1, 'the axe stayed in the stump')
  }

  // Leaving the game: the axe goes with them, and everyone else's page sees it go (on the next tick, not one already
  // simulated).
  {
    const { room: made, client } = room('LEAVETOOL', { stump: 1, axe: 1, 'oak-log': 2 })
    const watcher = new TestClient(made, 'Watcher')
    const spot = tileOf(client)
    const stump = place(made, client, 0, spot.x + 2, spot.y)
    client.command({ k: 'open', id: stump.id })
    client.command({ k: 'put', id: stump.id, item: itemId('oak-log'), max: 2 })
    client.command({ k: 'work', id: stump.id, recipe: planks.number })
    run(made, [client, watcher], 5)
    assert.equal(toolIn(made, stump.id), 1, 'the axe went in')
    // Done with the logs, it stops by itself; the axe stays lent while they are at it.
    run(made, [client, watcher], planks.ticks * 2 + 5)
    assert.equal(toolIn(made, stump.id), 1)
    made.leave(client.player)
    run(made, [watcher], 2)
    assert.equal(toolIn(made, stump.id), 0, 'gone from the stump')
    const seen = watcher.mirror.world.entity(stump.id)
    assert.equal(seen && 'inv' in seen ? seen.inv.slots[toolSlot].count : -1, 0, 'and from the stump on the page that saw it go')
    assert.deepEqual(differingChunks(made, watcher), [])
  }
})

// The tiles round an altar (ALTAR_REACH each way) a pedestal can go on, nearest first.
const getKey = (item: ItemId): string => getItem(item).key

const PEDESTAL_SPOTS: ReadonlyArray<readonly [number, number]> = (() => {
  const spots: Array<[number, number]> = []
  for (let dy = -ALTAR_REACH; dy <= ALTAR_REACH; dy++) for (let dx = -ALTAR_REACH; dx <= ALTAR_REACH; dx++) if (dx !== 0 || dy !== 0) spots.push([dx, dy])
  return spots.sort((a, b) => Math.max(Math.abs(a[0]), Math.abs(a[1])) - Math.max(Math.abs(b[0]), Math.abs(b[1])))
})()

// What to put on pedestals for a ritual `lots` times over: each thing it takes (for "any of a kind", the first item of
// the kind), in stacks a pedestal holds.
function ritualStacks(recipe: AltarRecipe, lots: number): Array<{ item: ItemId; count: number }> {
  const stacks: Array<{ item: ItemId; count: number }> = []
  for (const [match, need] of recipe.inputs) {
    const item = typeof match === 'number' ? match : ITEMS.find((one) => one.tags.includes(match.slice(1)))!.id
    const most = stackLimit(item, STACK_SIZE)
    for (let left = need * lots; left > 0; left -= most) stacks.push({ item, count: Math.min(most, left) })
  }
  return stacks
}

// A ritual in the data to try the altar with, `lots` times over: one that takes nothing liquid (so no barrels are
// needed) and makes what stacks to `lots` of it, needing the fewest pedestals (one that takes nothing from the altar
// itself first); none if no ritual will do. `core`: what it takes from the altar itself, `lots` times over, if anything.
function plainRitual(
  lots: number,
): { recipe: AltarRecipe; stacks: Array<{ item: ItemId; count: number }>; core?: { key: string; item: ItemId; count: number } } | undefined {
  const ritual = ALTAR_RECIPES.filter((recipe) => recipe.liquids.length === 0 && stackLimit(recipe.output, STACK_SIZE) >= recipe.count * lots)
    .filter((recipe) => !recipe.onAltar || stackLimit(recipe.onAltar.item, STACK_SIZE) >= recipe.onAltar.count * lots)
    .map((recipe) => ({ recipe, stacks: ritualStacks(recipe, lots) }))
    .filter((found) => found.stacks.length <= PEDESTAL_SPOTS.length)
    .sort((a, b) => Number(!!a.recipe.onAltar) - Number(!!b.recipe.onAltar) || a.stacks.length - b.stacks.length)[0]
  if (!ritual) return undefined
  const onAltar = ritual.recipe.onAltar
  return onAltar ? { ...ritual, core: { key: getKey(onAltar.item), item: onAltar.item, count: onAltar.count * lots } } : ritual
}

// Puts what a ritual takes from the altar itself (`core`, from the player's slots) on the altar, if anything.
function putCore(made: GameRoom, client: TestClient, altar: Entity, core: { item: ItemId; count: number } | undefined): void {
  if (!core) return
  client.command({ k: 'put', id: altar.id, item: core.item, max: core.count })
  run(made, [client], 3)
}

// An altar three tiles from the player, and round it a pedestal for each of `stacks` with that stack on it. `extra` is
// in the player's slots after the altars' and the pedestals' (from slot 2 on).
function altarWith(
  code: string,
  stacks: ReadonlyArray<{ item: ItemId; count: number }>,
  extra: Record<string, number> = {},
): { room: GameRoom; client: TestClient; altar: Entity } {
  const { room: made, client } = room(code, { altar: 1, pedestal: stacks.length, ...extra })
  let free = 2 + Object.keys(extra).length
  const totals = new Map<ItemId, number>()
  for (const stack of stacks) totals.set(stack.item, (totals.get(stack.item) ?? 0) + stack.count)
  for (const [item, count] of totals) client.player.inventory.slots[free++] = { item, count }
  const spot = tileOf(client)
  const altar = place(made, client, 0, spot.x + 3, spot.y)
  stacks.forEach((stack, i) => {
    const [dx, dy] = PEDESTAL_SPOTS[i]
    const pedestal = place(made, client, 1, altar.x + dx, altar.y + dy)
    client.command({ k: 'put', id: pedestal.id, item: stack.item, max: stack.count })
  })
  run(made, [client], 3)
  return { room: made, client, altar }
}

test('an altar performs a ritual from what is on the pedestals round it, and a worker skeleton can be put down', (t) => {
  const ritual = plainRitual(1)
  if (!ritual) return t.skip('every ritual in data/recipes/altar.json takes a liquid')
  const { recipe } = ritual
  const {
    room: made,
    client,
    altar,
  } = altarWith('RITE', ritual.stacks, { 'worker-skeleton': 1, ...(ritual.core ? { [ritual.core.key]: ritual.core.count } : {}) })
  putCore(made, client, altar, ritual.core)
  client.command({ k: 'work', id: altar.id, recipe: recipe.number })
  run(made, [client], recipe.ticks + 5)
  const done = made.world.entity(altar.id)
  assert.ok(done?.kind === 'altar')
  assert.deepEqual([done.inv.slots[0].item, done.inv.slots[0].count], [recipe.output, recipe.count])
  const spot = tileOf(client)
  assert.equal(place(made, client, 2, spot.x, spot.y + 3).kind, 'worker')
  assert.deepEqual(differingChunks(made, client), [])
})

test('the oak workbench makes a waystone; a named waystone sends a player to another after it charges, held still the while', () => {
  assert.ok(STATION_RECIPES['oak-workbench'].some((candidate) => candidate.output === itemId('waystone')))
  const { room: made, client } = room('WARP', { waystone: 2 })
  const start = tileOf(client)
  const home = place(made, client, 0, start.x + 2, start.y)
  client.command({ k: 'rename', id: home.id, name: '  Home   base ' })
  run(made, [client], 3)
  assert.equal((made.world.entity(home.id) as { name?: string }).name, 'Home base')
  // The other, far off.
  client.player.position = { x: client.player.position.x + 40 * SUB, y: client.player.position.y }
  run(made, [client], 10)
  const far = tileOf(client)
  const away = place(made, client, 0, far.x + 2, far.y)
  // Back home, and off to the other.
  client.player.position = { x: (start.x + 0.5) * SUB, y: (start.y + 0.5) * SUB }
  run(made, [client], 10)
  client.command({ k: 'warp', id: home.id, to: home.id })
  client.command({ k: 'warp', id: away.id, to: home.id })
  run(made, [client], 3)
  assert.deepEqual(
    client.results.slice(-2).map((result) => result.why),
    ['noWaystone', 'reach'],
  )
  client.command({ k: 'warp', id: home.id, to: away.id })
  run(made, [client], 2)
  assert.equal(client.results.at(-1)?.ok, true)
  const before = { ...client.player.position }
  for (let i = 0; i < WARP_TICKS - 10; i++) {
    made.receiveInputs(client.player, [[1000 + i, KEY_RIGHT]])
    run(made, [client], 1)
  }
  assert.deepEqual(client.player.position, before, 'it did not move while the stone charged')
  run(made, [client], 15)
  const arrived = tileOf(client)
  assert.deepEqual(arrived, { x: away.x, y: away.y + 1 }, 'it arrived in front of the other waystone')
  assert.deepEqual(differingChunks(made, client), [])
})

test('an altar does its ritual again while the pedestals hold what it takes, stacking what it makes; with something else on it, it will not start', (t) => {
  const lots = 3
  const ritual = plainRitual(lots)
  if (!ritual) return t.skip('no ritual in data/recipes/altar.json takes nothing liquid and makes what stacks')
  const { recipe } = ritual
  // Something that is not what it makes, to put on the altar.
  const other = recipe.output === itemId('stick') ? 'stone' : 'stick'
  const { room: made, client, altar } = altarWith('AGAIN', ritual.stacks, { [other]: 1, ...(ritual.core ? { [ritual.core.key]: ritual.core.count } : {}) })
  putCore(made, client, altar, ritual.core)
  // Nothing goes on the altar by hand but what a ritual takes from the altar itself (a lich core).
  client.command({ k: 'put', id: altar.id, item: itemId(other), max: 1 })
  run(made, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId(other)), 1, 'not put on the altar')
  // Something else where what it makes goes (left from another ritual): it will not start.
  const before = made.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  const inv = { ...before.inv, slots: before.inv.slots.map((slot, i) => (i === 0 ? { item: itemId(other), count: 1 } : { ...slot })) }
  made.testing.logWorldEvent({ t: 'set', entity: entityToState({ ...before, inv }) })
  run(made, [client], 2)
  client.command({ k: 'work', id: altar.id, recipe: recipe.number })
  run(made, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'altarFull')
  client.command({ k: 'take', id: altar.id, item: itemId(other), max: 1 })
  run(made, [client], 3)
  // What it makes already on it is fine; what it takes, three times over, makes three lots, from one press of Craft.
  client.command({ k: 'work', id: altar.id, recipe: recipe.number })
  run(made, [client], (lots + 1) * (recipe.ticks + ALTAR_GLOW_TICKS + 5))
  const done = made.world.entity(altar.id)
  assert.ok(done?.kind === 'altar')
  assert.deepEqual([done.inv.slots[0].item, done.inv.slots[0].count], [recipe.output, recipe.count * lots])
  assert.equal(done.recipe, 0, 'it stopped when what it takes ran out')
  for (const pedestal of made.world.ofKind('pedestal')) assert.equal(pedestal.inv.slots[0].count, 0, 'the pedestals are bare')
  assert.deepEqual(differingChunks(made, client), [])
})

test("a ritual that takes a lich core takes it from the altar's own slot (not the pedestals), apart from where what it makes goes", (t) => {
  const recipe = ALTAR_RECIPES.filter((one) => one.onAltar && one.liquids.length === 0 && ritualStacks(one, 1).length <= PEDESTAL_SPOTS.length).sort(
    (a, b) => ritualStacks(a, 1).length - ritualStacks(b, 1).length,
  )[0]
  if (!recipe) return t.skip('no ritual in data/recipes/altar.json takes something on the altar and nothing liquid')
  const core = recipe.onAltar!
  const { room: made, client, altar } = altarWith('CORE', ritualStacks(recipe, 1), { [getKey(core.item)]: core.count })
  // Without it on the altar: it will not start (a core on a pedestal does not count).
  client.command({ k: 'work', id: altar.id, recipe: recipe.number })
  run(made, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'ritualLacking')
  // Put on the altar by hand, it goes in the altar's own slot.
  client.command({ k: 'put', id: altar.id, item: core.item, max: core.count })
  run(made, [client], 3)
  const before = made.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  assert.deepEqual([before.inv.slots[ALTAR_CORE].item, before.inv.slots[ALTAR_CORE].count], [core.item, core.count])
  assert.equal(before.inv.slots[0].count, 0, 'not where what it makes goes')
  client.command({ k: 'work', id: altar.id, recipe: recipe.number })
  run(made, [client], recipe.ticks + 5)
  const done = made.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  assert.deepEqual([done.inv.slots[0].item, done.inv.slots[0].count], [recipe.output, recipe.count])
  assert.equal(done.inv.slots[ALTAR_CORE].count, 0, 'the core was taken')
  assert.deepEqual(differingChunks(made, client), [])
})

test('taking what a ritual takes from the altar itself back out in the middle of it stops it: the items go back on their pedestals, nothing is made, and it does not start again by itself', (t) => {
  const recipe = ALTAR_RECIPES.filter((one) => one.onAltar && one.liquids.length === 0 && ritualStacks(one, 1).length <= PEDESTAL_SPOTS.length).sort(
    (a, b) => ritualStacks(a, 1).length - ritualStacks(b, 1).length,
  )[0]
  if (!recipe) return t.skip('no ritual in data/recipes/altar.json takes something on the altar and nothing liquid')
  const core = recipe.onAltar!
  const stacks = ritualStacks(recipe, 1)
  const { room: made, client, altar } = altarWith('STOP', stacks, { [getKey(core.item)]: core.count })
  client.command({ k: 'put', id: altar.id, item: core.item, max: core.count })
  run(made, [client], 3)
  client.command({ k: 'work', id: altar.id, recipe: recipe.number })
  run(made, [client], Math.floor(recipe.ticks / 2))
  const going = made.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  assert.notEqual(going.recipe, 0, 'going')
  assert.deepEqual([going.inv.slots[ALTAR_CORE].item, going.inv.slots[ALTAR_CORE].count], [core.item, core.count], 'the core stays on the altar while it goes')
  assert.ok(
    made.world.ofKind('pedestal').every((pedestal) => pedestal.inv.slots[0].count === 0),
    'what it took is off the pedestals',
  )
  // Taken back out: it stops, and what it took is back where it was.
  client.command({ k: 'take', id: altar.id, item: core.item, max: core.count })
  run(made, [client], 3)
  assert.equal(client.results.at(-1)?.ok, true)
  assert.equal(countOf(client.player.inventory, core.item), core.count, "the core back in the player's things")
  const stopped = made.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  assert.equal(stopped.recipe, 0, 'stopped')
  const back = new Map<ItemId, number>()
  for (const pedestal of made.world.ofKind('pedestal'))
    if (pedestal.inv.slots[0].count > 0) back.set(pedestal.inv.slots[0].item, (back.get(pedestal.inv.slots[0].item) ?? 0) + pedestal.inv.slots[0].count)
  const took = new Map<ItemId, number>()
  for (const stack of stacks) took.set(stack.item, (took.get(stack.item) ?? 0) + stack.count)
  assert.deepEqual(back, took, 'back on the pedestals')
  // Put back on the altar, it does not start again by itself, and nothing was made.
  client.command({ k: 'put', id: altar.id, item: core.item, max: core.count })
  run(made, [client], recipe.ticks + 10)
  const after = made.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  assert.equal(after.recipe, 0, 'not started again')
  assert.equal(after.inv.slots[0].count, 0, 'nothing made')
  assert.deepEqual(differingChunks(made, client), [])
})

test('a player travels by a waystone only from within WAYSTONE_REACH (3 tiles) of it', () => {
  const { room: made, client } = room('WAYREACH', { waystone: 2 })
  const spot = tileOf(client)
  const first = place(made, client, 0, spot.x + 2, spot.y)
  const second = place(made, client, 0, spot.x - 3, spot.y + 2)
  // Five tiles off: out of reach.
  client.player.position = { x: (first.x + 5) * SUB + SUB / 2, y: first.y * SUB + SUB / 2 }
  client.command({ k: 'warp', id: first.id, to: second.id })
  run(made, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'reach')
  // Two tiles off: it charges.
  client.player.position = { x: (first.x + 2) * SUB + SUB / 2, y: first.y * SUB + SUB / 2 }
  client.command({ k: 'warp', id: first.id, to: second.id })
  run(made, [client], 3)
  assert.equal(client.results.at(-1)?.ok, true)
})
