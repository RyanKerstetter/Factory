import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import oakWorkbench from '../data/recipes/oak-workbench.json' with { type: 'json' }
import player from '../data/recipes/player.json' with { type: 'json' }
import stump from '../data/recipes/stump.json' with { type: 'json' }
import {
  AMMO_SLOT,
  FOOD_SLOT,
  barrelPlan,
  BARREL_RECIPES,
  BUILDINGS,
  countOf,
  createEntity,
  CROPS,
  DROP_TABLES,
  FactoryWorld,
  growthNeeded,
  itemId,
  LIQUID_TANNIN,
  LIQUID_WATER,
  PUNCH_COOLDOWN_TICKS,
  randomTick,
  RECIPES,
  STATION_KINDS,
  STATION_RECIPES,
  type StationKind,
  SUB,
  TPS,
  FARMLAND,
  GROWTH_STEP,
  terrainOf,
  isSeaAt,
  type Entity,
  BARREL_OUTPUT,
  BARREL_SOLIDS,
  STATION_LAYOUT,
  oneKindEach,
  stepEntity,
  type BarrelEntity,
  BARREL_CAPACITY,
  bucketFor,
  cookingOf,
  getItem,
  LIQUIDS,
  monsterDef,
  ALTAR_RECIPES,
  offeringsOf,
  ARMOR_SLOT,
  ARMOR_SLOTS,
  canAfford,
  countTakeable,
  craftIn,
  ITEMS,
  playerInventory,
  type Recipe,
  cloneInventory,
  LOOM_INPUTS,
  LOOM_RECIPES,
  type Command,
  CAMPFIRE_COOK,
  CAMPFIRE_FUEL,
  fireRecipes,
  STACK_SIZE,
  stackLimit,
  transferItems,
  whyNeverMade,
} from '@factory/shared'
import { Crafting } from '../app/client/src/game/buildings/crafting.ts'
import type { Game } from '../app/client/src/game/context.ts'
import { assertDropped, differingChunks, ingredientsOf, needOf, putIn, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// A room with bare ground (unless `plants`), no animals, a player at the spawn with what was asked for.
function workshop(code: string, items: Record<string, number> = {}, plants = false): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { animals: false, plants })
  const client = new TestClient(room, 'Maker')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

function place(room: GameRoom, client: TestClient, slot: number, x: number, y: number): Entity {
  client.beside(x, y, () => {
    client.command({ k: 'place', x, y, slot })
    run(room, [client], 5)
  })
  const placed = room.world.entityAt(x, y)
  assert.ok(placed, 'it was put down')
  return placed
}

const at = (room: GameRoom, id: number): Record<string, unknown> & { inv: { slots: Array<{ item: number; count: number }> } } => room.world.entity(id) as never

test('what a station made, left in its output slot, can be moved into its input slots (as Craft does for a recipe that takes it) and made into something new there', () => {
  const planks = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('oak-plank'))!
  const oar = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('oar'))!
  const need = needOf(oar, 'oak-plank')
  // Logs for as many goes at planks as an oar takes.
  const goes = Math.ceil(need / planks.count)
  const logs = goes * needOf(planks, 'oak-log')
  const { room, client } = workshop('REUSE', { 'oak-log': logs, axe: 1, stump: 1 })
  const stump = place(
    room,
    client,
    client.player.inventory.slots.findIndex((slot) => slot.item === itemId('stump')),
    -2,
    2,
  )
  client.command({ k: 'put', id: stump.id, item: itemId('oak-log'), max: logs })
  client.command({ k: 'work', id: stump.id, recipe: planks.number })
  run(room, [client], planks.ticks * goes + 20)
  const layout = STATION_LAYOUT.stump
  const made = at(room, stump.id).inv.slots[layout.output]
  assert.ok(made.item === itemId('oak-plank') && made.count >= need, `planks made (${made.count})`)
  assert.equal(countOf(client.player.inventory, itemId('oak-plank')), 0, 'none on the player')
  const input = layout.inputs.find((i) => at(room, stump.id).inv.slots[i].count === 0)!
  client.command({ k: 'slot', from: { id: stump.id, i: layout.output }, to: { id: stump.id, i: input }, count: made.count })
  client.command({ k: 'work', id: stump.id, recipe: oar.number })
  run(room, [client], oar.ticks + 10)
  assert.equal(at(room, stump.id).inv.slots[layout.output].item, itemId('oar'), 'an oar, from the planks it made')
  assert.deepEqual(differingChunks(room, client), [])
})

test('an oak workbench is made at the stump, and makes buildings again and again while it has enough, whether you are at it or not', () => {
  const oakWorkbench = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('oak-workbench'))!
  assert.ok(!RECIPES.some((recipe) => recipe.output === itemId('feed-trough')), 'feed troughs are made at the oak workbench')
  const trough = STATION_RECIPES['oak-workbench'].find((recipe) => recipe.output === itemId('feed-trough'))!
  const { room, client } = workshop('BENCH', { ...ingredientsOf(oakWorkbench), stump: 1 })
  const stumpSlot = client.player.inventory.slots.findIndex((candidate) => candidate.item === itemId('stump'))
  const stump = place(room, client, stumpSlot, -2, 2)
  putIn(client, stump.id, ingredientsOf(oakWorkbench))
  client.command({ k: 'work', id: stump.id, recipe: oakWorkbench.number })
  run(room, [client], oakWorkbench.ticks + 10)
  client.command({ k: 'take', id: stump.id, item: itemId('oak-workbench'), max: 1 })
  run(room, [client], 5)
  const slot = client.player.inventory.slots.findIndex((candidate) => candidate.item === itemId('oak-workbench'))
  assert.ok(slot >= 0, 'the stump made it')
  const bench = place(room, client, slot, 2, 2)
  // Enough in hand for four.
  Object.entries(ingredientsOf(trough, 4)).forEach(([key, count], i) => (client.player.inventory.slots[10 + i] = { item: itemId(key), count }))
  // Enough for one: it makes one, and stops.
  putIn(client, bench.id, ingredientsOf(trough))
  client.command({ k: 'work', id: bench.id, recipe: trough.number })
  run(room, [client], trough.ticks + 10)
  assert.equal(at(room, bench.id).inv.slots[3].count, trough.count, 'one feed trough, then it stopped')
  assert.equal(at(room, bench.id).active, 0)
  // Enough for two more: it keeps going until it has made them.
  putIn(client, bench.id, ingredientsOf(trough, 2))
  client.command({ k: 'work', id: bench.id, recipe: trough.number })
  run(room, [client], trough.ticks * 2 + 10)
  assert.equal(at(room, bench.id).inv.slots[3].count, trough.count * 3, 'again and again until it ran out')
  assert.deepEqual(differingChunks(room, client), [])
  // Walking off, it goes on.
  client.command({ k: 'take', id: bench.id, item: itemId('feed-trough'), max: 100 })
  run(room, [client], 5)
  putIn(client, bench.id, ingredientsOf(trough))
  client.command({ k: 'work', id: bench.id, recipe: trough.number })
  client.command({ k: 'open', id: 0 })
  run(room, [client], trough.ticks + 10)
  assert.equal(at(room, bench.id).inv.slots[3].count, trough.count, 'made with nobody at it')
  assert.deepEqual(differingChunks(room, client), [])
})

test('a campfire burns fuel for heat (charcoal hotter than wood), cooks, and leaves charcoal from logs', () => {
  const { room, client } = workshop('FIRE', { campfire: 1, 'oak-log': 20, meat: 2 })
  const fire = place(room, client, 0, 2, 2)
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], 5)
  assert.equal(client.results.at(-1)?.why, 'noFuel')
  client.command({ k: 'put', id: fire.id, item: itemId('oak-log'), max: 20 })
  client.command({ k: 'put', id: fire.id, item: itemId('meat'), max: 2 })
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  // (A fire's heat rises 2 a tick, up to what its fuel burns at.)
  const logHeat = getItem(itemId('oak-log')).fuel!.heat
  run(room, [client], Math.ceil(logHeat / 2) + 5)
  assert.equal(at(room, fire.id).heat, logHeat, 'a wood fire gets as hot as wood burns')
  run(room, [client], cookingOf(itemId('meat'), 'campfire')!.ticks + 5)
  assert.ok(at(room, fire.id).inv.slots[2].count >= 1, 'it cooked a steak')
  assert.equal(at(room, fire.id).inv.slots[2].item, itemId('cooked-meat'))
  assert.deepEqual(differingChunks(room, client), [])
  run(room, [], 20 * getItem(itemId('oak-log')).fuel!.ticks + 5 * TPS)
  const burnt = at(room, fire.id)
  assert.equal(burnt.lit, 0, 'it went out when the logs ran out')
  assert.ok(burnt.inv.slots[3].count >= 2 && burnt.inv.slots[3].count <= 10, `about a quarter of the logs left charcoal (${burnt.inv.slots[3].count})`)
  assert.ok((burnt.heat as number) < logHeat, 'and it is cooling')
})

test('a drying rack dries a hide, much faster beside a lit campfire', () => {
  const time = (withFire: boolean): number => {
    const world = new FactoryWorld()
    const rack = createEntity(1, 'rack', 3, 3, 0, 0) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }
    rack.inv.slots[0] = { item: itemId('hide'), count: 1 }
    world.addEntity(rack)
    if (withFire) {
      const fire = createEntity(2, 'campfire', 4, 3, 0, 0) as Entity & { inv: { slots: Array<{ item: number; count: number }> }; lit: number }
      fire.inv.slots[0] = { item: itemId('charcoal'), count: 50 }
      fire.lit = 1
      world.addEntity(fire)
    }
    for (let tick = 1; tick < 200 * TPS; tick++) {
      world.stepInterior(tick, 1)
      if ((world.entity(1) as typeof rack).inv.slots[1].count === 1) return tick
    }
    return -1
  }
  const cold = time(false)
  const warm = time(true)
  assert.ok(cold > 100 * TPS, `it dries in its own time (${cold / TPS} s)`)
  assert.ok(warm > 0 && warm < cold / 4, `much faster by the fire (${warm / TPS} s)`)
})

test('a bucket fills at a well and empties into a barrel; bark and water, sealed and boiled, make tannin; tannin tans as many dried hides as it has buckets for', () => {
  const { room, client } = workshop('BARREL', { barrel: 1, bucket: 1, bark: 1, campfire: 1, charcoal: 20, well: 1 })
  // The well, and beside it a spot for the barrel, and one beside that for the fire.
  const well = place(room, client, 5, 2, 0)
  const spot = { x: 2, y: 3 }
  const barrel = place(room, client, 0, spot.x, spot.y)
  const fill = (): void => {
    client.command({ k: 'apply', x: well.x, y: well.y, slot: 1 })
    client.command({ k: 'apply', x: spot.x, y: spot.y, slot: 1 })
    run(room, [client], 3)
  }
  fill()
  fill()
  assert.equal(at(room, barrel.id).amount, 2)
  assert.equal(at(room, barrel.id).liquid, LIQUID_WATER)
  client.command({ k: 'put', id: barrel.id, item: itemId('bark'), max: 1 })
  client.command({ k: 'machine', id: barrel.id, action: 'seal' })
  run(room, [client], 5)
  const plan = barrelPlan(at(room, barrel.id) as never)
  assert.ok(!plan.ready && plan.reason.startsWith('Not started'), `with too little bark it does not start: ${plan.reason}`)
  assert.ok(!client.results.some((result) => !result.ok && result.why !== 'tooSoon'), 'and nobody is told off for it')
  client.command({ k: 'put', id: barrel.id, item: itemId('bark'), max: 1 })
  run(room, [client], 5)
  assert.equal(client.results.at(-1)?.why, 'sealed', 'a sealed barrel takes nothing')
  client.command({ k: 'machine', id: barrel.id, action: 'unseal' })
  client.player.inventory.slots[2] = { item: itemId('bark'), count: 1 }
  client.command({ k: 'put', id: barrel.id, item: itemId('bark'), max: 1 })
  client.command({ k: 'machine', id: barrel.id, action: 'seal' })
  const fire = place(room, client, 3, spot.x + 1, spot.y)
  client.command({ k: 'put', id: fire.id, item: itemId('charcoal'), max: 20 })
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], BARREL_RECIPES[1].heat / 2 + BARREL_RECIPES[1].ticks + 30)
  assert.equal(at(room, barrel.id).liquid, LIQUID_TANNIN, 'the water boiled into tannin')
  assert.equal(at(room, barrel.id).amount, 2)
  assert.deepEqual(differingChunks(room, client), [])
  // Leather: a bucket of tannin for each dried hide, as many at once as there are buckets for; the rest are left.
  const world = new FactoryWorld()
  const vat = createEntity(1, 'barrel', 0, 0, 0, 0) as Entity & Record<string, number> & { inv: { slots: Array<{ item: number; count: number }> } }
  Object.assign(vat, { liquid: LIQUID_TANNIN, amount: 2, sealed: 1 })
  vat.inv.slots[0] = { item: itemId('dried-hide'), count: 3 }
  world.addEntity(vat)
  const leather = BARREL_RECIPES.find((recipe) => recipe.output === itemId('leather'))!
  for (let tick = 1; tick <= leather.ticks + 1; tick++) world.stepInterior(tick, 1)
  assert.equal(vat.inv.slots[BARREL_OUTPUT].count, 2, 'three hides and two buckets: two leather')
  assert.deepEqual([vat.inv.slots[0].count, vat.amount], [1, 0], 'a hide left, the tannin used')
  // More hides than a full barrel has tannin for: as many as it has.
  Object.assign(vat, { liquid: LIQUID_TANNIN, amount: BARREL_CAPACITY })
  vat.inv.slots[0] = { item: itemId('dried-hide'), count: BARREL_CAPACITY + 2 }
  vat.inv.slots[BARREL_OUTPUT] = { item: 0, count: 0 }
  for (let tick = 1; tick <= leather.ticks + 1; tick++) world.stepInterior(tick, 1)
  assert.equal(vat.inv.slots[BARREL_OUTPUT].count, BARREL_CAPACITY, 'a full barrel of tannin, more hides than that: a leather for each bucket')
  assert.deepEqual([vat.inv.slots[0].count, vat.amount], [2, 0], 'two hides left, the tannin used')
  Object.assign(vat, { liquid: LIQUID_TANNIN, amount: 4 })
  vat.inv.slots[0] = { item: itemId('dried-hide'), count: 3 }
  vat.inv.slots[BARREL_OUTPUT] = { item: 0, count: 0 }
  for (let tick = 1; tick <= leather.ticks / 2; tick++) world.stepInterior(tick, 1)
  // Opened, another hide put in, and sealed again: it starts again.
  vat.inv.slots[0].count = 4
  for (let tick = 1; tick <= leather.ticks / 2 + 2; tick++) world.stepInterior(tick, 1)
  assert.equal(vat.inv.slots[BARREL_OUTPUT].count, 0, 'more hides start it again')
  for (let tick = 1; tick <= leather.ticks; tick++) world.stepInterior(tick, 1)
  assert.equal(vat.inv.slots[BARREL_OUTPUT].item, itemId('leather'))
  assert.equal(vat.inv.slots[BARREL_OUTPUT].count, 4, 'four hides, four leather')
  assert.equal(vat.amount, 0, 'a bucket of tannin each')
})

test('organic things rot to compost in an open, dry barrel', () => {
  const world = new FactoryWorld()
  const vat = createEntity(1, 'barrel', 0, 0, 0, 0) as Entity & Record<string, number> & { inv: { slots: Array<{ item: number; count: number }> } }
  // One slot of solids: a stack of one organic thing.
  assert.deepEqual(BARREL_SOLIDS, [0])
  vat.inv.slots[0] = { item: itemId('leaves'), count: BARREL_RECIPES[2].solids[0][1] }
  vat.sealed = 1
  world.addEntity(vat)
  for (let tick = 1; tick <= BARREL_RECIPES[2].ticks + 1; tick++) world.stepInterior(tick, 1)
  assert.equal(vat.inv.slots[BARREL_OUTPUT].item, itemId('compost'))
  assert.equal(vat.inv.slots[0].count, 0)
})

test('a watered plot grows its bonus faster, and a composted one its own, each for good', () => {
  const wheat = CROPS[0]
  const plotWith = (water: number, fertility: number): Entity & Record<string, number> => {
    const plot = createEntity(1, 'plot', 0, 0, 0, 0) as Entity & Record<string, number>
    Object.assign(plot, { crop: wheat.id, water, fertility })
    return plot
  }
  const step = (water: number, fertility: number): number => {
    const plot = plotWith(water, fertility)
    randomTick(plot)
    return plot.growth
  }
  assert.equal(step(0, 0), GROWTH_STEP, 'plain')
  assert.equal(step(100, 0), Math.round(GROWTH_STEP * FARMLAND.watered), 'watered')
  assert.equal(step(0, 100), Math.round(GROWTH_STEP * FARMLAND.composted), 'composted')
  // For good: neither fades, on the clock or by chance.
  const watered = plotWith(100, 0)
  const composted = plotWith(0, 100)
  composted.id = 2
  composted.x = 1
  const world = new FactoryWorld()
  world.addEntity(watered)
  world.addEntity(composted)
  for (let tick = 1; tick <= 10 * 60 * TPS; tick++) world.stepInterior(tick, 1)
  for (let i = 0; i < 40; i++) {
    randomTick(watered)
    randomTick(composted)
  }
  assert.equal(watered.water, 100, 'still watered')
  assert.equal(composted.fertility, 100, 'still composted')
})

test('water or compost goes on a plot, one at a time: compost takes the place of water, never water of compost', () => {
  const { room, client } = workshop('SOIL', { farmland: 1, compost: 2, 'water-bucket': 1 })
  client.player.inventory.slots[3] = { item: itemId('water-bucket'), count: 1 }
  const bed = place(room, client, 0, 2, 2)
  const plot = (): Record<string, unknown> => at(room, bed.id)
  const apply = (slot: number): string | undefined => {
    const seq = client.command({ k: 'apply', x: 2, y: 2, slot })
    run(room, [client], 3)
    const result = client.results.find((one) => one.seq === seq)
    return result?.ok ? undefined : result?.why
  }
  assert.equal(apply(2), undefined)
  assert.equal(plot().water, 100, 'watered')
  assert.equal(client.player.inventory.slots[2].item, itemId('bucket'), 'the bucket is empty again')
  assert.equal(apply(3), 'alreadyWatered')
  assert.equal(client.player.inventory.slots[3].item, itemId('water-bucket'), 'the bucket of water is kept')
  assert.equal(apply(1), undefined)
  assert.equal(plot().fertility, 100, 'composted')
  assert.equal(plot().water, 0, 'no longer watered')
  assert.equal(client.player.inventory.slots[1].count, 1, 'one compost used')
  assert.equal(apply(1), 'alreadyComposted')
  assert.equal(client.player.inventory.slots[1].count, 1, 'the compost is kept')
  assert.equal(apply(3), 'alreadyComposted', 'water on a composted plot')
  assert.equal(client.player.inventory.slots[3].item, itemId('water-bucket'))
  assert.deepEqual(differingChunks(room, client), [])
})

test('a knife strips bark off a tree without hurting it, and trees drop leaves', () => {
  const room = new GameRoom('BARK', 11, { animals: false })
  const client = new TestClient(room, 'Stripper')
  run(room, [client], 5)
  const tree = room.world.chunkIds.flatMap((id) => [...room.world.chunk(id)!.entities]).find((entity) => entity.kind === 'tree')!
  client.player.position = center(tree.x, tree.y + 1)
  client.player.inventory.slots[0] = { item: itemId('knife'), count: 1 }
  for (let i = 0; i < 6; i++) {
    client.command({ k: 'punch', id: tree.id, slot: 0 })
    run(room, [client], PUNCH_COOLDOWN_TICKS)
  }
  client.gather()
  for (const key of ['bark', 'leaves']) assertDropped(client, DROP_TABLES.tree.branchWithKnife, key)
  assert.equal(countOf(client.player.inventory, itemId('stick')), 0)
  assert.equal((room.world.entity(tree.id) as { hp: number }).hp, BUILDINGS.tree.maxHp, 'unhurt')
})

test('a field of grown crops can be harvested without waiting between plots', () => {
  const { room, client } = workshop('FIELD')
  const wheat = CROPS[0]
  const plots: Entity[] = []
  for (let x = 2; x < 6; x++) {
    const plot = createEntity(70_000 + x, 'plot', x, 2, 0, 0) as Entity & Record<string, number>
    Object.assign(plot, { crop: wheat.id, growth: growthNeeded(wheat.growTicks) })
    room.world.addEntity(plot)
    plots.push(plot)
  }
  client.beside(3, 2, () => {
    for (const plot of plots) client.command({ k: 'punch', id: plot.id, slot: 5 })
    run(room, [client], 3)
  })
  assert.deepEqual(
    client.results.map((result) => result.why ?? 'ok'),
    ['ok', 'ok', 'ok', 'ok'],
  )
  client.gather()
  assert.ok(countOf(client.player.inventory, itemId('wheat')) >= 4)
})

test('stacks move between any two slots: onto their kind up to a stack (the rest stays), swapped with another kind, halved; and dropped on the ground', () => {
  const room = new GameRoom('SLOTS', 11, { animals: false, plants: false })
  const client = new TestClient(room, 'Sorter')
  run(room, [client], 5)
  const slots = client.player.inventory.slots
  Object.assign(slots[0], { item: itemId('chest'), count: 1 })
  Object.assign(slots[1], { item: itemId('oak-log'), count: 30 })
  Object.assign(slots[2], { item: itemId('oak-log'), count: 40 })
  Object.assign(slots[3], { item: itemId('stone'), count: 5 })
  const chest = place(room, client, 0, 2, 2)
  // Onto its kind: as many as fit (a stack is 50), the rest stays where it came from.
  client.command({ k: 'slot', from: { id: 0, i: 1 }, to: { id: 0, i: 2 }, count: 30 })
  run(room, [client], 3)
  assert.deepEqual([slots[1].count, slots[2].count], [20, 50])
  // Into a chest's slot, then swapped with another kind there.
  client.command({ k: 'slot', from: { id: 0, i: 3 }, to: { id: chest.id, i: 4 }, count: 5 })
  client.command({ k: 'slot', from: { id: 0, i: 1 }, to: { id: chest.id, i: 4 }, count: 20 })
  run(room, [client], 3)
  assert.deepEqual(at(room, chest.id).inv.slots[4], { item: itemId('oak-log'), count: 20 })
  assert.deepEqual({ item: slots[1].item, count: slots[1].count }, { item: itemId('stone'), count: 5 })
  // Half a stack (what Ctrl-dragging sends).
  client.command({ k: 'slot', from: { id: 0, i: 2 }, to: { id: 0, i: 5 }, count: 25 })
  run(room, [client], 3)
  assert.deepEqual([slots[2].count, slots[5].count], [25, 25])
  // Arrows only go in the ammunition slot, logs do not.
  client.command({ k: 'slot', from: { id: 0, i: 5 }, to: { id: 0, i: AMMO_SLOT }, count: 25 })
  run(room, [client], 3)
  assert.equal(slots[AMMO_SLOT].count, 0, 'logs are not ammunition')
  // Dropped: off the player, onto the ground a little way off, and not picked straight back up.
  client.command({ k: 'drop', from: { id: 0, i: 5 }, count: 25, x: client.player.position.x + SUB * 3, y: client.player.position.y })
  run(room, [client], 40)
  assert.equal(slots[5].count, 0)
  assert.ok(
    room.world.allDrops().some((drop) => drop.item === itemId('oak-log') && drop.count === 25),
    'the logs lie on the ground',
  )
  assert.deepEqual(differingChunks(room, client), [])
})

test('the oak workbench includes the stump: everything the stump makes, the oak workbench makes too, after its own recipes', () => {
  const bench = STATION_RECIPES['oak-workbench']
  for (const recipe of STATION_RECIPES.stump)
    assert.ok(
      bench.some((mine) => mine.output === recipe.output),
      `the oak workbench makes ${recipe.output}`,
    )
  // Its own recipes keep their places; the stump's come after, numbered on.
  bench.forEach((recipe, i) => assert.equal(recipe.number, i + 1))
  assert.equal(new Set(bench.map((recipe) => recipe.output)).size, bench.length)
})

test('an empty bucket fills with salt water at the sea (fresh water at a pond); salt water boiled in an open barrel leaves salt', () => {
  const terrain = terrainOf(11)
  // The first sea east of the spawn, and the land just before it.
  let shore = 0
  while (!isSeaAt(terrain, shore + 1, 0)) shore++
  const { room, client } = workshop('SALT', { barrel: 1, bucket: 1, campfire: 1, charcoal: 20 })
  client.player.position = center(shore - 1, 0)
  run(room, [client], 1)
  const barrel = place(room, client, 0, shore - 2, 1)
  const fire = place(room, client, 2, shore - 3, 1)
  const fill = (): void => {
    client.command({ k: 'apply', x: shore + 1, y: 0, slot: 1 })
    run(room, [client], 3)
    assert.equal(client.player.inventory.slots[1].item, itemId('salt-water-bucket'), 'the sea fills it with salt water')
    client.command({ k: 'apply', x: barrel.x, y: barrel.y, slot: 1 })
    run(room, [client], 3)
  }
  fill()
  fill()
  const salty = at(room, barrel.id)
  assert.equal(salty.amount, 2)
  assert.notEqual(salty.liquid, LIQUID_WATER, 'salt water is not fresh water')
  client.command({ k: 'put', id: fire.id, item: itemId('charcoal'), max: 20 })
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  const recipe = BARREL_RECIPES.find((one) => one.output === itemId('salt'))!
  run(room, [client], recipe.heat / 2 + 2 * recipe.ticks + 60)
  const boiled = at(room, barrel.id)
  assert.equal(boiled.inv.slots[BARREL_OUTPUT].item, itemId('salt'))
  assert.equal(boiled.inv.slots[BARREL_OUTPUT].count, 2, 'a salt for each bucket boiled away')
  assert.equal(boiled.amount, 0)
  assert.deepEqual(differingChunks(room, client), [])
})

test('an egg fries on a campfire', () => {
  const { room, client } = workshop('EGG', { campfire: 1, 'oak-log': 5, egg: 1 })
  const fire = place(room, client, 0, 2, 2)
  client.command({ k: 'put', id: fire.id, item: itemId('oak-log'), max: 5 })
  client.command({ k: 'put', id: fire.id, item: itemId('egg'), max: 1 })
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], 20 * TPS)
  assert.equal(at(room, fire.id).inv.slots[2].item, itemId('fried-egg'))
})

// A station recipe's place in its list, by what it makes.
// The number of the recipe of a station that makes an item (0: none there).
const stationRecipe = (kind: 'stump' | 'oak-workbench', output: string): number =>
  STATION_RECIPES[kind].find((recipe) => recipe.output === itemId(output))?.number ?? 0

test('the oak workbench (not the stump) makes a mortar and pestle from stone with a pickaxe, and with it grinds wheat into flour; and makes the oven', () => {
  for (const key of ['mortar', 'flour', 'oven']) assert.equal(stationRecipe('stump', key), 0, `no ${key} at the stump`)
  assert.ok(stationRecipe('oak-workbench', 'oven') > 0, 'the oven at the oak workbench')
  // Enough wheat for two lots of flour, however much a lot takes.
  const flour = STATION_RECIPES['oak-workbench'][stationRecipe('oak-workbench', 'flour') - 1]
  const wheat = 2 * flour.inputs[0][1]
  const mortar = STATION_RECIPES['oak-workbench'][stationRecipe('oak-workbench', 'mortar') - 1]
  const stone = needOf(mortar, 'stone')
  const { room, client } = workshop('MORTAR', { 'oak-workbench': 1, pickaxe: 1, stone, wheat })
  const stump = place(room, client, 0, 2, 2)
  const out = STATION_LAYOUT['oak-workbench'].output
  const stumpRecipe = (key: string): number => stationRecipe('oak-workbench', key)
  client.command({ k: 'put', id: stump.id, item: itemId('stone'), max: stone })
  client.command({ k: 'work', id: stump.id, recipe: stumpRecipe('mortar') })
  run(room, [client], mortar.ticks + 10)
  assert.equal(at(room, stump.id).inv.slots[out].item, itemId('mortar'), 'a mortar and pestle')
  client.command({ k: 'take', id: stump.id, item: itemId('mortar'), max: 1 })
  client.command({ k: 'put', id: stump.id, item: itemId('wheat'), max: wheat })
  client.command({ k: 'work', id: stump.id, recipe: stumpRecipe('flour') })
  run(room, [client], 2 * flour.ticks + 2 * TPS)
  const done = at(room, stump.id)
  assert.equal(done.inv.slots[STATION_LAYOUT['oak-workbench'].tool!].item, itemId('mortar'), 'the mortar went in as the tool')
  assert.equal(countOf(client.player.inventory, itemId('pickaxe')), 1, 'and the pickaxe came back out')
  assert.deepEqual([done.inv.slots[out].item, done.inv.slots[out].count], [itemId('flour'), 2 * flour.count])
  assert.deepEqual(differingChunks(room, client), [])
})

test('flour and water mix into dough in an open barrel: its flour and a bucket for each', () => {
  const barrel = createEntity(1, 'barrel', 0, 0, 0, 0) as BarrelEntity
  barrel.liquid = LIQUID_WATER
  barrel.amount = 2
  barrel.inv.slots[BARREL_SOLIDS[0]] = { item: itemId('flour'), count: 10 }
  assert.equal(barrelPlan(barrel).ready, true, 'it does not have to be sealed')
  const recipe = BARREL_RECIPES.find((one) => one.output === itemId('dough'))!
  for (let i = 0; i < 3 * recipe.ticks; i++) stepEntity(barrel)
  assert.deepEqual([barrel.inv.slots[BARREL_OUTPUT].item, barrel.inv.slots[BARREL_OUTPUT].count], [itemId('dough'), 2 * recipe.count])
  assert.equal(barrel.inv.slots[BARREL_SOLIDS[0]].count, 10 - 2 * recipe.solids[0][1], 'its flour went into each')
  assert.equal(barrel.amount, 0, 'and a bucket of water')
})

test('any meat in a sealed, heated barrel turns into a bucket of blood each; not with another liquid in it, nor past full', () => {
  const recipe = BARREL_RECIPES.find((one) => one.liquidOut === LIQUIDS.indexOf('blood'))!
  assert.ok(recipe, 'the barrel makes blood')
  const barrel = createEntity(1, 'barrel', 0, 0, 0, 0) as BarrelEntity
  barrel.inv.slots[BARREL_SOLIDS[0]] = { item: itemId('meat'), count: 2 }
  assert.equal(barrelPlan(barrel).ready, false, 'it has to be sealed')
  barrel.sealed = 1
  assert.equal(barrelPlan(barrel).ready, false, 'and heated')
  barrel.heat = recipe.heat
  assert.equal(barrelPlan(barrel).ready, true)
  for (let i = 0; i < 2 * recipe.ticks; i++) stepEntity(barrel)
  assert.equal(barrel.liquid, LIQUIDS.indexOf('blood'))
  assert.equal(barrel.amount, 2, 'a bucket for each steak')
  assert.equal(barrel.inv.slots[BARREL_SOLIDS[0]].count, 0)
  assert.equal(bucketFor(barrel.liquid), itemId('blood-bucket'), 'drawn off in a bucket of blood')
  // Chicken is meat too, and adds to the blood already in it.
  barrel.inv.slots[BARREL_SOLIDS[0]] = { item: itemId('raw-chicken'), count: 1 }
  for (let i = 0; i < recipe.ticks; i++) stepEntity(barrel)
  assert.equal(barrel.amount, 3)
  // Full: it stops.
  barrel.inv.slots[BARREL_SOLIDS[0]] = { item: itemId('raw-chicken'), count: 1 }
  barrel.amount = BARREL_CAPACITY
  for (let i = 0; i < recipe.ticks; i++) stepEntity(barrel)
  assert.equal(barrel.amount, BARREL_CAPACITY)
  assert.equal(barrel.inv.slots[BARREL_SOLIDS[0]].count, 1, 'the chicken waits')
  // With water in it, meat makes nothing.
  barrel.liquid = LIQUID_WATER
  barrel.amount = 2
  assert.equal(barrelPlan(barrel).recipe, undefined)
})

test('the oak workbench makes a pedestal and an altar; the frost lich drops only its core', () => {
  for (const key of ['pedestal', 'altar'])
    assert.ok(
      STATION_RECIPES['oak-workbench'].some((candidate) => candidate.output === itemId(key)),
      key,
    )
  assert.deepEqual(
    monsterDef('frost-lich').drops.map((drop) => drop.item),
    [itemId('lich-core')],
  )
  const { room, client } = workshop('ALTAR', { altar: 1, pedestal: 1 })
  const tile = { x: Math.floor(client.player.position.x / 256) + 2, y: Math.floor(client.player.position.y / 256) }
  assert.equal(place(room, client, 0, tile.x, tile.y).kind, 'altar')
  assert.equal(place(room, client, 1, tile.x + 2, tile.y).kind, 'pedestal')
  assert.deepEqual(differingChunks(room, client), [])
})

test('an altar takes a ritual from the pedestals and barrels round it all at once, works through it on its own, and makes a lich core', () => {
  const ritual = ALTAR_RECIPES.find((recipe) => recipe.output === itemId('lich-core'))!
  assert.ok(ritual, 'the altar makes a lich core')
  // What it takes, as the data has it: each item on a pedestal of its own, and its one liquid in the barrel.
  const kinds = ritual.inputs.map(([match]) => getItem(match as number).key)
  const need = (key: string): number => ritual.inputs.find(([match]) => match === itemId(key))![1]
  assert.ok(kinds.length <= 8 && ritual.liquids.length === 1, 'room round the altar for what it takes')
  const [liquid, buckets] = ritual.liquids[0]
  const items: Record<string, number> = { altar: 1, pedestal: kinds.length, barrel: 1 }
  for (const key of kinds) items[key] = need(key)
  const { room, client } = workshop('RITUAL', items)
  for (let i = 0; i < buckets; i++) client.player.inventory.slots[11 + i] = { item: bucketFor(liquid), count: 1 }
  // What the ritual takes from the altar itself (see `onAltar` in altar.json), if anything, to put on it.
  if (ritual.onAltar) client.player.inventory.slots[20] = { item: ritual.onAltar.item, count: ritual.onAltar.count }
  const tile = { x: Math.floor(client.player.position.x / SUB) + 4, y: Math.floor(client.player.position.y / SUB) }
  const altar = place(room, client, 0, tile.x, tile.y)
  // Seven pedestals round it, one two tiles off (still in its reach), and the barrel beside it.
  const spots = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [0, 2],
  ].slice(0, kinds.length)
  const pedestals = spots.map(([dx, dy]) => place(room, client, 1, tile.x + dx, tile.y + dy))
  const barrel = place(room, client, 2, tile.x - 1, tile.y)
  // The player by the altar (two tiles north of it, clear of the pedestals), for what they do there.
  client.player.position = { x: tile.x * SUB + SUB / 2, y: (tile.y - 2) * SUB + SUB / 2 }
  kinds.forEach((key, i) => client.command({ k: 'put', id: pedestals[i].id, item: itemId(key), max: need(key) }))
  if (ritual.onAltar) client.command({ k: 'put', id: altar.id, item: ritual.onAltar.item, max: ritual.onAltar.count })
  run(room, [client], 3)
  // Without the blood it does not start.
  client.command({ k: 'work', id: altar.id, recipe: ritual.number })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'ritualLacking')
  for (let i = 0; i < buckets; i++) client.command({ k: 'apply', x: barrel.x, y: barrel.y, slot: 11 + i })
  run(room, [client], 3)
  assert.equal(at(room, barrel.id).amount, buckets)
  client.command({ k: 'work', id: altar.id, recipe: ritual.number })
  run(room, [client], 3)
  // Everything is taken at once, and the altar keeps where it came from.
  for (const pedestal of pedestals) assert.equal(at(room, pedestal.id).inv.slots[0].count, 0, 'the pedestals are bare')
  assert.equal(at(room, barrel.id).amount, 0, 'the barrel is drained')
  const busy = room.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  assert.equal(busy.recipe, ritual.number)
  assert.equal(offeringsOf(busy.offerings).length, kinds.length + 1, 'an offering from each pedestal, and the barrel')
  // Nothing goes on it while it works.
  client.command({ k: 'work', id: altar.id, recipe: ritual.number })
  run(room, [client], ritual.ticks)
  assert.equal(client.results.at(-1)?.why, 'busy')
  const done = room.world.entity(altar.id) as Extract<Entity, { kind: 'altar' }>
  assert.deepEqual([done.inv.slots[0].item, done.inv.slots[0].count], [itemId('lich-core'), 1], 'the lich core is on the altar')
  assert.equal(done.recipe, 0)
  assert.equal(done.offerings.length, 0)
  assert.deepEqual(differingChunks(room, client), [], 'the page worked it through just the same')
})

test('an oven bakes dough into bread, and cooks twice as fast as a campfire; a campfire will not take dough', () => {
  const { room, client } = workshop('OVEN', { oven: 1, campfire: 1, charcoal: 10, dough: 1, meat: 1 })
  const oven = place(room, client, 0, 2, 2)
  const fire = place(room, client, 1, 5, 2)
  client.command({ k: 'put', id: fire.id, item: itemId('dough'), max: 1 })
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId('dough')), 1, 'the campfire did not take the dough')
  client.command({ k: 'put', id: oven.id, item: itemId('charcoal'), max: 10 })
  client.command({ k: 'put', id: oven.id, item: itemId('dough'), max: 1 })
  client.command({ k: 'machine', id: oven.id, action: 'light' })
  run(room, [client], 20 * TPS)
  assert.equal(at(room, oven.id).inv.slots[2].item, itemId('bread'), 'bread')
  // A meat: 8 s at 200 on a campfire, so well under that in a hot oven.
  client.command({ k: 'take', id: oven.id, item: itemId('bread'), max: 1 })
  client.command({ k: 'put', id: oven.id, item: itemId('meat'), max: 1 })
  run(room, [client], 4 * TPS)
  assert.equal(at(room, oven.id).inv.slots[2].item, itemId('cooked-meat'))
  assert.deepEqual(differingChunks(room, client), [])
})

test('a breakfast sandwich is made at the oak workbench from bread, salt, any cooked meat and a fried egg, all four in at once', () => {
  const sandwich = STATION_RECIPES['oak-workbench'].find((recipe) => recipe.output === itemId('breakfast-sandwich'))!
  // What one takes, with this meat.
  const lot = (meat: string): Record<string, number> => Object.fromEntries(['bread', 'salt', meat, 'fried-egg'].map((key) => [key, needOf(sandwich, key)]))
  const { room, client } = workshop('SANDWICH', { 'oak-workbench': 1, ...lot('cooked-chicken') })
  const bench = place(room, client, 0, 2, 2)
  putIn(client, bench.id, lot('cooked-chicken'))
  client.command({ k: 'work', id: bench.id, recipe: sandwich.number })
  run(room, [client], sandwich.ticks + 10)
  const out = at(room, bench.id).inv.slots[STATION_LAYOUT['oak-workbench'].output]
  assert.deepEqual([out.item, out.count], [itemId('breakfast-sandwich'), sandwich.count], 'with chicken')
  Object.entries(lot('cooked-meat')).forEach(([key, count], i) => (client.player.inventory.slots[10 + i] = { item: itemId(key), count }))
  putIn(client, bench.id, lot('cooked-meat'))
  client.command({ k: 'work', id: bench.id, recipe: sandwich.number })
  run(room, [client], sandwich.ticks + 10)
  assert.equal(at(room, bench.id).inv.slots[STATION_LAYOUT['oak-workbench'].output].count, 2 * sandwich.count, 'and with steak')
  assert.deepEqual(differingChunks(room, client), [])
})

test('a well, made at the oak workbench with no tool, fills an empty bucket with fresh water', () => {
  const recipe = STATION_RECIPES['oak-workbench'].find((candidate) => candidate.output === itemId('well'))!
  assert.ok(recipe, 'the oak workbench makes a well')
  assert.equal(recipe.tool, undefined, 'with no tool')
  const { room, client } = workshop('WELL', { well: 1, bucket: 1 })
  const tile = { x: Math.floor(client.player.position.x / 256) + 2, y: Math.floor(client.player.position.y / 256) }
  const well = place(room, client, 0, tile.x, tile.y)
  assert.equal(well.kind, 'well')
  client.command({ k: 'apply', x: tile.x, y: tile.y, slot: 1 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[1].item, itemId('water-bucket'))
  // A full bucket does nothing there.
  client.command({ k: 'apply', x: tile.x, y: tile.y, slot: 1 })
  run(room, [client], 3)
  assert.equal(client.player.inventory.slots[1].item, itemId('water-bucket'))
})

test('what is built of palm planks and bronze takes a palm workbench, which is made at the oak one', () => {
  const makes = (kind: StationKind, key: string): boolean => STATION_RECIPES[kind].some((recipe) => recipe.output === itemId(key))
  for (const key of ['bronze-heater', 'bronze-boiler', 'mechanical-loom', 'alchemy-table']) {
    assert.ok(makes('palm-workbench', key), key)
    for (const kind of STATION_KINDS) if (kind !== 'palm-workbench') assert.ok(!makes(kind, key), `${key} not at the ${kind}`)
  }
  assert.ok(makes('oak-workbench', 'palm-workbench'))
  // It does all the oak one does.
  for (const recipe of STATION_RECIPES['oak-workbench']) assert.ok(makes('palm-workbench', getItem(recipe.output).key), getItem(recipe.output).key)
})

test("a station makes what it includes faster by its speed, but its own recipes take their own time; hand recipes are the player's", () => {
  const at = (kind: 'stump' | 'oak-workbench', key: string): number => STATION_RECIPES[kind].find((recipe) => recipe.output === itemId(key))!.ticks
  // (The speeds and times are the data's: a recipe one station gets from another takes its time there × the speed
  // of the one it comes from ÷ its own.)
  const speed = (kind: 'player' | 'stump' | 'oak-workbench'): number => ({ player, stump, 'oak-workbench': oakWorkbench })[kind].speed
  const moved = (ticks: number, from: 'player' | 'stump', to: 'stump' | 'oak-workbench'): number => Math.max(1, Math.round((ticks * speed(from)) / speed(to)))
  const hand = RECIPES.find((recipe) => recipe.output === itemId('knife'))!
  assert.equal(at('stump', 'knife'), moved(hand.ticks, 'player', 'stump'), 'a hand recipe at the stump, by its speed')
  assert.equal(at('oak-workbench', 'knife'), moved(at('stump', 'knife'), 'stump', 'oak-workbench'), 'and at the oak workbench, which gets it from the stump')
  for (const key of ['oak-plank', 'club']) {
    const own = stump.recipes.find((recipe) => recipe.output === key)!
    assert.equal(at('stump', key), Math.max(1, Math.round(own.seconds * TPS)), `the stump’s own ${key} takes its own time`)
    assert.equal(at('oak-workbench', key), moved(at('stump', key), 'stump', 'oak-workbench'), `and the oak workbench’s by its speed (${key})`)
  }
  // Nothing is declared twice: each output once in each station's list.
  for (const kind of ['stump', 'oak-workbench', 'carpenter'] as const) {
    const outputs = STATION_RECIPES[kind].map((recipe) => recipe.output)
    assert.equal(new Set(outputs).size, outputs.length, `${kind} has each output once`)
  }
})

test('putting a kind into a chest takes it from the ordinary slots, never the potion (or ammunition, armour, trash) slot, unless that is the slot clicked', () => {
  const room = new GameRoom('PUTFOOD', 11, { animals: false, plants: false })
  const client = new TestClient(room, 'Stasher')
  run(room, [client], 5)
  const slots = client.player.inventory.slots
  Object.assign(slots[0], { item: itemId('chest'), count: 1 })
  Object.assign(slots[1], { item: itemId('mushroom'), count: 6 })
  Object.assign(slots[FOOD_SLOT], { item: itemId('mushroom'), count: 4 })
  const chest = place(room, client, 0, 2, 2)
  // A click on the mushrooms in the inventory: all of that kind, but the potion slot is left alone.
  client.command({ k: 'put', id: chest.id, item: itemId('mushroom'), max: 100, slot: 1 })
  run(room, [client], 3)
  assert.equal(slots[1].count, 0)
  assert.equal(slots[FOOD_SLOT].count, 4, 'the potion slot keeps its mushrooms')
  assert.equal(
    at(room, chest.id).inv.slots.reduce((sum, slot) => sum + (slot.item === itemId('mushroom') ? slot.count : 0), 0),
    6,
  )
  // Store all leaves it too.
  client.command({ k: 'put', id: chest.id, item: 0, max: 100_000 })
  run(room, [client], 3)
  assert.equal(slots[FOOD_SLOT].count, 4)
  // A click on the potion slot itself puts those in.
  client.command({ k: 'put', id: chest.id, item: itemId('mushroom'), max: 4, slot: FOOD_SLOT })
  run(room, [client], 3)
  assert.equal(slots[FOOD_SLOT].count, 0)
  assert.equal(
    at(room, chest.id).inv.slots.reduce((sum, slot) => sum + (slot.item === itemId('mushroom') ? slot.count : 0), 0),
    10,
  )
})

test('a recipe that takes any of a kind (a breakfast sandwich, any cooked meat) puts in one kind only, so its other ingredients still fit', () => {
  const sandwich = STATION_RECIPES['oak-workbench'].find((recipe) => recipe.output === itemId('breakfast-sandwich'))!
  // Enough of either meat: both kinds would take two of the oak workbench's four input slots, and the egg would not fit.
  const lots = (key: string, times: number): number => needOf(sandwich, key) * times
  const { room, client } = workshop('SANDWICH', {
    'oak-workbench': 1,
    bread: lots('bread', 4),
    salt: lots('salt', 4),
    'cooked-meat': lots('cooked-meat', 2),
    'cooked-chicken': lots('cooked-chicken', 3),
    'fried-egg': lots('fried-egg', 4),
  })
  const bench = place(room, client, 0, 2, 2)
  const inputs = oneKindEach(STATION_LAYOUT['oak-workbench'].inputs, at(room, bench.id).inv as never, client.player.inventory, sandwich.inputs)
  assert.deepEqual(
    inputs.map(([item]) => item),
    [itemId('bread'), itemId('salt'), itemId('cooked-chicken'), itemId('fried-egg')],
    'the meat the player has most of',
  )
  // As the page does for "Craft all": as many as each (one kind) allows, put in, then work.
  const more = Math.min(...inputs.map(([item, need]) => Math.floor(countOf(client.player.inventory, item as number) / need)))
  assert.equal(more, 3)
  for (const [item, need] of inputs) client.command({ k: 'put', id: bench.id, item: item as number, max: need * more })
  client.command({ k: 'work', id: bench.id, recipe: sandwich.number })
  run(room, [client], 3 * sandwich.ticks + 10)
  assert.ok(
    client.results.every((result) => result.ok),
    `all went in (${client.results.map((result) => result.why ?? 'ok').join(', ')})`,
  )
  assert.equal(at(room, bench.id).inv.slots[STATION_LAYOUT['oak-workbench'].output].count, 3 * sandwich.count, 'three lots of sandwiches')
  // With some of a kind already in the oak workbench, that kind is kept on (if the player has it).
  const left = oneKindEach(
    STATION_LAYOUT['oak-workbench'].inputs,
    {
      slots: [
        { item: 0, count: 0 },
        { item: itemId('cooked-meat'), count: 1 },
        { item: 0, count: 0 },
        { item: 0, count: 0 },
        { item: 0, count: 0 },
        { item: 0, count: 0 },
      ],
    } as never,
    client.player.inventory,
    sandwich.inputs,
  )
  assert.equal(left[2][0], itemId('cooked-meat'), 'the steak already in it')
})

test('meat in the potion slot does not count towards a station recipe: the kind picked is one that can be put in', () => {
  const sandwich = STATION_RECIPES['oak-workbench'].find((recipe) => recipe.output === itemId('breakfast-sandwich'))!
  const held = Object.fromEntries(['bread', 'salt', 'cooked-chicken', 'fried-egg'].map((key) => [key, needOf(sandwich, key)]))
  const { room, client } = workshop('SANDWICHFOOD', { 'oak-workbench': 1, ...held })
  const bench = place(room, client, 0, 2, 2)
  // More steak than chicken, but all of it in the potion slot, which nothing is put into a station from.
  const steaks = held['cooked-chicken'] + 4
  Object.assign(client.player.inventory.slots[FOOD_SLOT], { item: itemId('cooked-meat'), count: steaks })
  const inputs = oneKindEach(STATION_LAYOUT['oak-workbench'].inputs, at(room, bench.id).inv as never, client.player.inventory, sandwich.inputs)
  assert.equal(inputs[2][0], itemId('cooked-chicken'), 'the chicken, not the steak in the potion slot')
  for (const [item, need] of inputs) client.command({ k: 'put', id: bench.id, item: item as number, max: need })
  client.command({ k: 'work', id: bench.id, recipe: sandwich.number })
  run(room, [client], sandwich.ticks + 10)
  assert.ok(
    client.results.every((result) => result.ok),
    `all went in (${client.results.map((result) => result.why ?? 'ok').join(', ')})`,
  )
  assert.equal(at(room, bench.id).inv.slots[STATION_LAYOUT['oak-workbench'].output].count, sandwich.count, 'a sandwich')
  assert.equal(client.player.inventory.slots[FOOD_SLOT].count, steaks, 'the potion slot keeps its steak')
})

test('a station knows how far up the stations each of its recipes first comes: by hand 0, the stump 1, the oak workbench 2, the palm workbench 3', () => {
  const level = (kind: 'stump' | 'oak-workbench' | 'palm-workbench', key: string): number | undefined =>
    STATION_RECIPES[kind].find((recipe) => recipe.output === itemId(key))?.level
  assert.equal(level('stump', 'stump'), 0, 'made by hand')
  assert.equal(level('stump', 'oak-workbench'), 1, 'new at the stump')
  assert.equal(level('oak-workbench', 'stump'), 0)
  assert.equal(level('oak-workbench', 'oak-workbench'), 1)
  assert.equal(level('oak-workbench', 'beebox'), 2, 'new at the oak workbench')
  assert.equal(level('palm-workbench', 'beebox'), 2)
  assert.equal(level('palm-workbench', 'alchemy-table'), 3, 'new at the palm workbench')
})

test('making something by hand never uses what the player wears: worn, it does not count towards a recipe, and is not taken', () => {
  const boots = ITEMS.find((item) => item.armor?.slot === 'feet')!.id
  const feet = ARMOR_SLOT + ARMOR_SLOTS.indexOf('feet')
  // A recipe that takes a pair of boots (none in the data does, for now).
  const recipe: Recipe = { number: 0, category: 'Test', output: itemId('stick'), count: 1, inputs: [[boots, 1]], ticks: 1 }
  const inventory = playerInventory()
  // (Filled in place, so it stays marked as the feet's.)
  Object.assign(inventory.slots[feet], { item: boots, count: 1 })
  assert.equal(canAfford(inventory, recipe), false)
  assert.equal(craftIn(inventory, recipe), 'lacking')
  assert.equal(inventory.slots[feet].count, 1, 'still worn')
  inventory.slots[3] = { item: boots, count: 1 }
  assert.equal(canAfford(inventory, recipe), true)
  assert.equal(craftIn(inventory, recipe), undefined)
  assert.equal(countTakeable(inventory, boots), 0, 'the spare pair went into it')
  assert.equal(inventory.slots[feet].count, 1, 'the worn pair did not')
  assert.equal(countOf(inventory, itemId('stick')), 1)
})

test('a stack clicked in a building comes out of that slot, though the same item is in another of its slots', () => {
  const log = itemId('oak-log')
  const { room, client } = workshop('KILNTAKE', { kiln: 1, 'oak-log': 10 })
  const kiln = place(room, client, 0, 2, 2)
  // Logs as its fuel and logs to burn into charcoal, unlit.
  client.command({ k: 'slot', from: { id: 0, i: 1 }, to: { id: kiln.id, i: CAMPFIRE_FUEL }, count: 3 })
  client.command({ k: 'slot', from: { id: 0, i: 1 }, to: { id: kiln.id, i: CAMPFIRE_COOK }, count: 4 })
  run(room, [client], 3)
  const slots = (): Array<{ item: number; count: number }> => at(room, kiln.id).inv.slots
  assert.deepEqual([slots()[CAMPFIRE_FUEL].count, slots()[CAMPFIRE_COOK].count], [3, 4])
  // As the page works it out, before the server answers (see prediction.ts).
  const copy = { ...room.world.entity(kiln.id)!, inv: cloneInventory(at(room, kiln.id).inv as never) } as Entity
  transferItems(cloneInventory(client.player.inventory), copy, log, 3, 'take', CAMPFIRE_FUEL)
  const copied = (copy as unknown as { inv: { slots: Array<{ count: number }> } }).inv.slots
  assert.deepEqual([copied[CAMPFIRE_FUEL].count, copied[CAMPFIRE_COOK].count], [0, 4], 'the page takes the fuel')
  // The fuel slot clicked (as the page sends it: all of that stack, from that slot).
  client.command({ k: 'take', id: kiln.id, item: log, max: 3, slot: CAMPFIRE_FUEL })
  run(room, [client], 3)
  assert.deepEqual([slots()[CAMPFIRE_FUEL].count, slots()[CAMPFIRE_COOK].count], [0, 4], 'the fuel came out, the logs to burn stayed')
  assert.equal(countOf(client.player.inventory, log), 6)
  assert.deepEqual(differingChunks(room, client), [])
})

// The Craft button under a station's (or a loom's) recipe, pressed `times` times over, as the page does it: what it
// sends goes to the room. Gives the sounds it made.
function pressCraft(room: GameRoom, client: TestClient, id: number, recipe: number, times = 1): string[] {
  const sounds: string[] = []
  const game = {
    mirror: { world: room.world },
    predicted: () => ({ player: cloneInventory(client.player.inventory), buildings: new Map() }),
    send: (command: Command) => {
      client.command(command)
      return 1
    },
    sounds: { play: (sound: string) => sounds.push(sound) },
  } as unknown as Game
  new Crafting(game).machineRecipe(id, recipe, times)
  return sounds
}

test('a recipe a station could never make, for what its slots hold, is turned down as the data is read', () => {
  const planks = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('oak-plank'))!
  const [log] = planks.inputs[0]
  assert.equal(whyNeverMade('stump', planks), undefined)
  assert.match(whyNeverMade('stump', { ...planks, output: itemId('axe'), count: 2 })!, /makes 2 axe at once, and a slot holds 1/, 'axes do not stack')
  const slots = STATION_LAYOUT.stump.inputs.length
  assert.equal(whyNeverMade('stump', { ...planks, inputs: [[log, STACK_SIZE * slots]] }), undefined, 'every slot full')
  assert.match(whyNeverMade('stump', { ...planks, inputs: [[log, STACK_SIZE * slots + 1]] })!, /takes \d+ slots of things/)
})

test('Craft at a station counts what is in it already: the rest of what a recipe takes comes from the player', () => {
  const rope = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('rope'))!
  const hammer = STATION_RECIPES.stump.find((recipe) => recipe.output === itemId('building-hammer'))!
  const fiber = needOf(rope, 'fiber')
  const { rope: ropes, ...rest } = ingredientsOf(hammer)
  const { room, client } = workshop('HALFIN', { stump: 1, fiber, ...rest, rope: ropes })
  const stump = place(room, client, 0, 2, 2)
  const output = (): { item: number; count: number } => at(room, stump.id).inv.slots[STATION_LAYOUT.stump.output]
  // One fiber less than it takes in the stump, one on the player: neither has enough alone.
  client.command({ k: 'put', id: stump.id, item: itemId('fiber'), max: fiber - 1 })
  run(room, [client], 3)
  assert.deepEqual(pressCraft(room, client, stump.id, rope.number), ['craft/one'])
  run(room, [client], rope.ticks + 10)
  assert.deepEqual(output(), { item: itemId('rope'), count: rope.count }, 'a rope')
  assert.equal(countOf(client.player.inventory, itemId('fiber')), 0)
  // Everything but the rope in the stump, the rope on the player.
  client.command({ k: 'take', id: stump.id, item: itemId('rope'), max: rope.count })
  putIn(client, stump.id, rest)
  run(room, [client], 3)
  assert.deepEqual(pressCraft(room, client, stump.id, hammer.number), ['craft/one'])
  run(room, [client], hammer.ticks + 10)
  assert.deepEqual(output(), { item: itemId('building-hammer'), count: hammer.count }, 'a building hammer')
  assert.ok(
    client.results.every((result) => result.ok),
    `all went through (${client.results.map((result) => result.why ?? 'ok').join(', ')})`,
  )
  assert.deepEqual(differingChunks(room, client), [])
})

test('Craft at a fire puts what one of its recipes cooks into its cook slot from the player, as at a station: one lot, five more with Shift, the rest with Ctrl', () => {
  const recipe = fireRecipes('campfire').find((one) => !one.smoke && stackLimit(one.input, STACK_SIZE) >= 7 * one.need)!
  const other = fireRecipes('campfire').find((one) => one.input !== recipe.input)!
  const { room, client } = workshop('FIRECRAFT', { campfire: 1, [getItem(recipe.input).key]: 7 * recipe.need, [getItem(other.input).key]: other.need })
  const fire = place(room, client, 0, 2, 2)
  const cookSlot = (): { item: number; count: number } => at(room, fire.id).inv.slots[CAMPFIRE_COOK]
  assert.deepEqual(pressCraft(room, client, fire.id, recipe.index), ['craft/one'])
  run(room, [client], 3)
  assert.deepEqual(cookSlot(), { item: recipe.input, count: recipe.need }, 'one lot in')
  assert.deepEqual(pressCraft(room, client, fire.id, recipe.index, 5), ['craft/some'])
  run(room, [client], 3)
  assert.equal(cookSlot().count, 6 * recipe.need, 'five more')
  assert.deepEqual(pressCraft(room, client, fire.id, recipe.index, Number.POSITIVE_INFINITY), ['craft/all'])
  run(room, [client], 3)
  assert.equal(cookSlot().count, 7 * recipe.need, 'and the rest')
  assert.equal(countOf(client.player.inventory, recipe.input), 0)
  assert.equal(at(room, fire.id).inv.slots[CAMPFIRE_FUEL].count, 0, 'none of it went on as fuel')
  // Nothing more to put in; or another recipe, with this one's in the cook slot: nothing goes in.
  assert.deepEqual(pressCraft(room, client, fire.id, recipe.index), ['craft/fail'])
  assert.deepEqual(pressCraft(room, client, fire.id, other.index), ['craft/fail'])
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, other.input), other.need, 'the other stayed with the player')
  assert.ok(client.results.every((result) => result.ok))
  assert.deepEqual(differingChunks(room, client), [])
})

test('Craft at a loom counts what is in it already, as at a station', () => {
  const thread = LOOM_RECIPES.find((recipe) => recipe.output === itemId('thread'))!
  // What it takes, as the data has it: half the first already in the loom, the rest in the player's things.
  const inputs = thread.inputs.map(([match, need]) => [match as number, need] as const)
  const [first, firstNeed] = inputs[0]
  const half = Math.floor(firstNeed / 2)
  const all = inputs.reduce((sum, [, need]) => sum + need, 0)
  const { room, client } = workshop('LOOMHALF', { 'mechanical-loom': 1, ...Object.fromEntries(inputs.map(([item, need]) => [getItem(item).key, need])) })
  const loom = place(room, client, 0, 2, 2)
  const inLoom = (): number => LOOM_INPUTS.reduce((sum, i) => sum + at(room, loom.id).inv.slots[i].count, 0)
  client.command({ k: 'put', id: loom.id, item: first, max: half })
  client.command({ k: 'work', id: loom.id, recipe: thread.number })
  run(room, [client], 3)
  assert.equal(inLoom(), half)
  assert.deepEqual(pressCraft(room, client, loom.id, thread.number), ['craft/one'])
  run(room, [client], 3)
  assert.equal(inLoom(), all, 'the rest went in')
  for (const [item] of inputs) assert.equal(countOf(client.player.inventory, item), 0, getItem(item).key)
})
