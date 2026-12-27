import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  BRICK_FIRING,
  BRICKS_SLOT,
  CAMPFIRE_COOK,
  CAMPFIRE_COOKED,
  CAMPFIRE_FUEL,
  cookingOf,
  countOf,
  getItem,
  itemId,
  STATION_LAYOUT,
  STATION_RECIPES,
  SUB,
  TPS,
  type Entity,
  type StationKind,
} from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

// How long a lit fire on charcoal takes to get as hot as charcoal burns (a fire's heat rises 2 a tick).
const charcoalWarmTicks = (): number => Math.ceil(getItem(itemId('charcoal')).fuel!.heat / 2)

// A room with bare ground, no animals, a player at the spawn with what was asked for.
function potter(code: string, items: Record<string, number>): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { animals: false, plants: false })
  const client = new TestClient(room, 'Potter')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

function place(room: GameRoom, client: TestClient, key: string, x: number, y: number): Entity {
  const slot = client.player.inventory.slots.findIndex((held) => held.item === itemId(key) && held.count > 0)
  client.command({ k: 'place', x, y, slot })
  run(room, [client], 3)
  const placed = room.world.entityAt(x, y)
  assert.ok(placed, `the ${key} was put down`)
  return placed
}

// The tile the player stands on.
const here = (client: TestClient): { x: number; y: number } => ({
  x: Math.floor(client.player.position.x / SUB),
  y: Math.floor(client.player.position.y / SUB),
})
const middleOf = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// How long a fire on charcoal takes to get hot enough to fire bricks (it climbs 2° a tick).
const WARMING = Math.ceil(BRICK_FIRING.heat / 2)
const slotOf = (client: TestClient, key: string): number => client.player.inventory.slots.findIndex((held) => held.item === itemId(key) && held.count > 0)
const stack = (room: GameRoom, id: number): { item: number; count: number } =>
  (room.world.entity(id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots[BRICKS_SLOT]

// The recipe at a station that makes an item.
const recipeFor = (station: StationKind, key: string) => STATION_RECIPES[station].find((recipe) => recipe.output === itemId(key))
const inputsOf = (station: StationKind, key: string): Set<number> => new Set(recipeFor(station, key)!.inputs.map(([item]) => item as number))

test('the clay chain: a pottery station and a kiln at the workbench, bricks and fire clay shaped at the pottery station, grog ground from bricks', () => {
  assert.deepEqual(inputsOf('workbench', 'pottery-station'), new Set(['oak-plank', 'stone', 'rope', 'clay'].map(itemId)))
  assert.deepEqual(inputsOf('workbench', 'kiln'), new Set(['brick', 'oak-plank', 'stone'].map(itemId)))
  assert.deepEqual(inputsOf('pottery', 'unfired-brick'), new Set([itemId('clay')]))
  assert.deepEqual(inputsOf('pottery', 'fire-clay'), new Set(['grog', 'clay'].map(itemId)))
  assert.deepEqual(inputsOf('pottery', 'unfired-crucible'), new Set([itemId('fire-clay')]))
  assert.deepEqual(inputsOf('workbench', 'grog'), new Set([itemId('brick')]))
  assert.equal(recipeFor('workbench', 'grog')!.tool, 'mortar', 'ground with the mortar and pestle')
  assert.equal(cookingOf(itemId('unfired-crucible'), 'kiln')?.into, itemId('crucible'), 'the kiln fires a crucible')
  assert.equal(cookingOf(itemId('unfired-crucible'), 'campfire'), undefined, 'a campfire does not')
  assert.equal(cookingOf(itemId('unfired-crucible'), 'oven'), undefined, 'nor an oven')
  assert.equal(cookingOf(itemId('meat'), 'kiln'), undefined, 'and a kiln cooks nothing else')
})

test('the pottery station shapes clay into an unfired brick', () => {
  const { room, client } = potter('WHEEL', { 'pottery-station': 1, clay: 3 })
  const wheel = place(room, client, 'pottery-station', 2, 2)
  assert.equal(wheel.kind, 'pottery')
  const brick = STATION_RECIPES.pottery.find((recipe) => recipe.output === itemId('unfired-brick'))!
  client.command({ k: 'put', id: wheel.id, item: itemId('clay'), max: 3 })
  client.command({ k: 'work', id: wheel.id, recipe: brick.number })
  run(room, [client], 3 * (brick.ticks + 2))
  const out = (room.world.entity(wheel.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots[STATION_LAYOUT.pottery.output]
  assert.equal(out.item, itemId('unfired-brick'))
  assert.ok(out.count >= 1)
  assert.deepEqual(differingChunks(room, client), [])
})

test('unfired bricks stack on a tile, fire beside a campfire burning charcoal, turn into bricks, and come back all at once to a punch', () => {
  const { room, client } = potter('BRICKS', { 'unfired-brick': BRICK_FIRING.most + 2, campfire: 1, charcoal: 20, 'oak-log': 1 })
  const me = here(client)
  const fire = place(room, client, 'campfire', me.x + 2, me.y)
  const pile = place(room, client, 'unfired-brick', me.x + 1, me.y)
  assert.equal(pile.kind, 'bricks')
  assert.deepEqual(stack(room, pile.id), { item: itemId('unfired-brick'), count: 1 }, 'put down, a stack of one')
  // A right click with another stacks it, up to the stack's height; nothing else goes on.
  client.command({ k: 'use', id: pile.id, slot: slotOf(client, 'oak-log') })
  run(room, [client], 2)
  assert.equal(client.results.at(-1)?.why, 'notUnfiredBrick')
  for (let i = 1; i < BRICK_FIRING.most; i++) client.command({ k: 'use', id: pile.id, slot: slotOf(client, 'unfired-brick') })
  run(room, [client], 2)
  assert.equal(stack(room, pile.id).count, BRICK_FIRING.most)
  client.command({ k: 'use', id: pile.id, slot: slotOf(client, 'unfired-brick') })
  run(room, [client], 2)
  assert.equal(client.results.at(-1)?.why, 'stackFull')

  // Cold, it waits.
  run(room, [client], TPS)
  assert.equal(stack(room, pile.id).item, itemId('unfired-brick'))
  client.command({ k: 'put', id: fire.id, item: itemId('charcoal'), max: 20 })
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], WARMING + BRICK_FIRING.ticks - TPS)
  assert.equal(stack(room, pile.id).item, itemId('unfired-brick'), 'not fired yet')
  run(room, [client], TPS + 5)
  assert.deepEqual(stack(room, pile.id), { item: itemId('brick'), count: BRICK_FIRING.most }, 'all fired at once')
  client.command({ k: 'use', id: pile.id, slot: slotOf(client, 'unfired-brick') })
  run(room, [client], 2)
  assert.equal(client.results.at(-1)?.why, 'bricksFired')

  // A punch takes the whole stack back.
  client.command({ k: 'attack', slot: -1, ...middleOf(me.x + 1, me.y) })
  run(room, [client], 3)
  assert.equal(room.world.entity(pile.id), undefined, 'the stack is gone')
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('brick')), BRICK_FIRING.most, 'every brick, fired')
  assert.deepEqual(differingChunks(room, client), [])
})

test('unfired bricks punched before they fire come back unfired; with no fire beside them they never fire', () => {
  const { room, client } = potter('RAW', { 'unfired-brick': 3 })
  const me = here(client)
  const pile = place(room, client, 'unfired-brick', me.x + 1, me.y)
  client.command({ k: 'use', id: pile.id, slot: slotOf(client, 'unfired-brick') })
  run(room, [client], BRICK_FIRING.ticks + TPS)
  assert.equal(stack(room, pile.id).item, itemId('unfired-brick'), 'no fire, no firing')
  client.command({ k: 'attack', slot: -1, ...middleOf(me.x + 1, me.y) })
  run(room, [client], 3)
  assert.equal(room.world.entity(pile.id), undefined)
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('unfired-brick')), 3, 'both back, and the one never put down')
})

test('bricks beside a kiln fire as beside a campfire; in the kiln one fires in the time the kiln takes; the kiln fires an unfired crucible into a crucible', () => {
  const { room, client } = potter('KILN', { kiln: 2, campfire: 1, 'unfired-brick': 3, charcoal: 60, 'unfired-crucible': 1 })
  const kiln = place(room, client, 'kiln', 2, 2)
  assert.equal(kiln.kind, 'kiln')
  const fire = place(room, client, 'campfire', 6, 2)
  const byKiln = place(room, client, 'unfired-brick', 2, 3)
  const byFire = place(room, client, 'unfired-brick', 6, 3)
  for (const lit of [kiln, fire]) {
    client.command({ k: 'put', id: lit.id, item: itemId('charcoal'), max: 20 })
    client.command({ k: 'machine', id: lit.id, action: 'light' })
  }
  client.command({ k: 'put', id: kiln.id, item: itemId('unfired-crucible'), max: 1 })
  // A second kiln, with a brick in it.
  const inKiln = place(room, client, 'kiln', 4, 5)
  client.command({ k: 'put', id: inKiln.id, item: itemId('charcoal'), max: 20 })
  client.command({ k: 'put', id: inKiln.id, item: itemId('unfired-brick'), max: 1 })
  client.command({ k: 'machine', id: inKiln.id, action: 'light' })
  // Charcoal's heat reached, and the kiln's time for a brick: the brick in the kiln has fired.
  run(room, [client], charcoalWarmTicks() + cookingOf(itemId('unfired-brick'), 'kiln')!.ticks + 5)
  const kilnOut = (room.world.entity(inKiln.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots[2]
  assert.deepEqual([kilnOut.item, kilnOut.count], [itemId('brick'), 1], 'fired in the kiln')
  assert.equal(stack(room, byKiln.id).item, itemId('unfired-brick'), 'not yet beside the kiln')
  run(room, [client], BRICK_FIRING.ticks)
  assert.equal(stack(room, byKiln.id).item, itemId('brick'), 'fired beside the kiln')
  assert.equal(stack(room, byFire.id).item, itemId('brick'), 'and beside the campfire, alike')
  const cooks = cookingOf(itemId('unfired-crucible'), 'kiln')!
  run(room, [client], cooks.ticks + 10 * TPS)
  const out = (room.world.entity(kiln.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots[2]
  assert.deepEqual([out.item, out.count], [itemId('crucible'), 1], 'the crucible is fired')
  assert.deepEqual(differingChunks(room, client), [])
})

test('firing needs charcoal: logs never get a fire hot enough to fire bricks beside it, or a crucible in a kiln', () => {
  const { room, client } = potter('NOCOAL', { campfire: 1, kiln: 1, 'unfired-brick': 1, 'oak-log': 40, 'unfired-crucible': 1, charcoal: 10 })
  const me = here(client)
  const fire = place(room, client, 'campfire', me.x + 2, me.y)
  const pile = place(room, client, 'unfired-brick', me.x + 1, me.y)
  const kiln = place(room, client, 'kiln', me.x - 3, me.y)
  client.command({ k: 'put', id: fire.id, item: itemId('oak-log'), max: 20 })
  // (Logs on the kiln's fire: put in, they would go to be fired into charcoal.)
  client.command({ k: 'slot', from: { id: 0, i: slotOf(client, 'oak-log') }, to: { id: kiln.id, i: CAMPFIRE_FUEL }, count: 20 })
  client.command({ k: 'put', id: kiln.id, item: itemId('unfired-crucible'), max: 1 })
  for (const lit of [fire, kiln]) client.command({ k: 'machine', id: lit.id, action: 'light' })
  const cooks = cookingOf(itemId('unfired-crucible'), 'kiln')!
  run(room, [client], Math.max(BRICK_FIRING.ticks, cooks.ticks) + 30 * TPS)
  assert.equal(stack(room, pile.id).item, itemId('unfired-brick'), 'logs do not fire bricks')
  const kilnSlots = () => (room.world.entity(kiln.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots
  assert.equal(kilnSlots()[2].count, 0, 'nor a crucible')
  assert.ok((room.world.entity(kiln.id) as unknown as { heat: number }).heat < cooks.heat, 'logs do not get it hot enough')
  // Charcoal on the campfire, once the logs are gone from it, and the bricks fire.
  client.command({ k: 'take', id: fire.id, item: itemId('oak-log'), max: 40 })
  client.command({ k: 'put', id: fire.id, item: itemId('charcoal'), max: 10 })
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], BRICK_FIRING.ticks + 60 * TPS)
  assert.equal(stack(room, pile.id).item, itemId('brick'), 'charcoal fires them')
  assert.deepEqual(differingChunks(room, client), [])
})

test('the kiln fires logs into a charcoal, only on charcoal (hot enough), never fewer logs than it takes', () => {
  const recipe = cookingOf(itemId('oak-log'), 'kiln')!
  assert.equal(recipe.into, itemId('charcoal'))
  assert.ok(recipe.heat > getItem(itemId('oak-log')).fuel!.heat, 'wood is not hot enough')
  assert.ok(recipe.heat <= getItem(itemId('charcoal')).fuel!.heat, 'charcoal is')
  // Enough for one charcoal and all but one log of another.
  const logs = 2 * recipe.need - 1
  assert.equal(cookingOf(itemId('oak-log'), 'campfire'), undefined, 'not on a campfire')
  const { room, client } = potter('COAL', { kiln: 1, 'oak-log': logs, charcoal: 10 })
  const me = here(client)
  const kiln = place(room, client, 'kiln', me.x + 2, me.y)
  client.command({ k: 'put', id: kiln.id, item: itemId('charcoal'), max: 10 })
  client.command({ k: 'put', id: kiln.id, item: itemId('oak-log'), max: logs })
  run(room, [client], 2)
  const slots = (): Array<{ item: number; count: number }> =>
    (room.world.entity(kiln.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots
  assert.deepEqual(slots()[CAMPFIRE_COOK], { item: itemId('oak-log'), count: logs }, 'logs put in go to be fired')
  client.command({ k: 'machine', id: kiln.id, action: 'light' })
  // Warming up to charcoal's heat, then the recipe's time.
  run(room, [client], charcoalWarmTicks() + recipe.ticks + 5)
  assert.deepEqual(slots()[CAMPFIRE_COOKED], { item: itemId('charcoal'), count: 1 }, 'a charcoal')
  assert.equal(slots()[CAMPFIRE_COOK].count, recipe.need - 1, `from ${recipe.need} logs`)
  run(room, [client], 2 * recipe.ticks)
  assert.equal(slots()[CAMPFIRE_COOKED].count, 1, 'too few logs are not fired')
  assert.deepEqual(differingChunks(room, client), [])
})

test('the kiln fires unfired bricks by the bricks recipe itself (its includes), quicker by its speed, and a campfire does not', () => {
  const fires = cookingOf(itemId('unfired-brick'), 'kiln')!
  assert.deepEqual([fires.into, fires.heat], [BRICK_FIRING.output, BRICK_FIRING.heat])
  assert.ok(fires.ticks < BRICK_FIRING.ticks)
  assert.equal(cookingOf(itemId('unfired-brick'), 'campfire'), undefined)
  assert.equal(cookingOf(itemId('unfired-brick'), 'oven'), undefined)
})
