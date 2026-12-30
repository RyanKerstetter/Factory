import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom, type WorldSave } from '@factory/room'
import {
  BARREL_CAPACITY,
  BOILER,
  byFire,
  CAMPFIRE_FUEL,
  CHUNK_SIZE,
  chunkOfTile,
  countOf,
  END_EXPORT,
  END_INPUT,
  END_JOINED,
  END_NONE,
  endModesFor,
  endOf,
  getItem,
  HEATER_FUEL_LASTS,
  itemId,
  LIQUIDS,
  LIQUID_NONE,
  LIQUID_STEAM,
  LIQUID_WATER,
  LOOM,
  LOOM_OUTPUT,
  LOOM_RECIPES,
  PIPE_HOLDS,
  pipeFlow,
  pipeGives,
  pipeTakes,
  STATION_RECIPES,
  SUB,
  WELL_PIPE_TICKS,
  type Direction,
  type Entity,
  type StationEntity,
  createEntity,
  loomState,
  stepLoom,
  type Loom,
} from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

const EAST: Direction = 0
const SOUTH: Direction = 1
const WEST: Direction = 2
const NORTH: Direction = 3

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })
const throughFile = (save: WorldSave): WorldSave => JSON.parse(JSON.stringify(save)) as WorldSave

// Bare ground, nothing alive, a fitter at the spawn carrying what was asked for (slot by slot).
function workshop(code: string, items: Record<string, number>): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { animals: false, plants: false })
  const client = new TestClient(room, 'Fitter')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

const slotOf = (client: TestClient, key: string): number => client.player.inventory.slots.findIndex((held) => held.count > 0 && held.item === itemId(key))

// Puts down one of what the client carries on a tile, as the page does (a right click), and gives what is there then.
function place(room: GameRoom, client: TestClient, key: string, x: number, y: number, clients: readonly TestClient[] = [client]): Entity {
  const slot = slotOf(client, key)
  assert.ok(slot >= 0, `the fitter has a ${key}`)
  client.beside(x, y, () => {
    client.command({ k: 'place', x, y, slot })
    run(room, clients, 3)
  })
  const placed = room.world.entityAt(x, y)
  assert.ok(placed, `the ${key} went down at ${x},${y}: ${JSON.stringify(client.results.at(-1))}`)
  return placed
}

function pipeAt(room: GameRoom, x: number, y: number): Extract<Entity, { kind: 'pipe' }> {
  const pipe = room.world.entityAt(x, y)
  assert.equal(pipe?.kind, 'pipe', `a pipe at ${x},${y}`)
  return pipe as Extract<Entity, { kind: 'pipe' }>
}
const end = (room: GameRoom, x: number, y: number, dir: Direction): number => endOf(pipeAt(room, x, y).ends, dir)

// A well, three pipes, a boiler (a heater under it), two pipes and a loom, along y = 3:
//   well (5) <- pipe (4) - pipe (3) - pipe (2) -> boiler (1) <- pipe (0) - pipe (-1) -> loom (-2)
// (pipe 0's end against the boiler gives into it to start with, as every pipe's against a boiler does, until the wrench
// makes it take the boiler's steam out: see `pipeSteam`).
function plant(room: GameRoom, client: TestClient): void {
  place(room, client, 'well', 5, 3)
  for (const x of [4, 3, 2]) place(room, client, 'copper-pipe', x, 3)
  place(room, client, 'copper-pipe', 0, 3)
  place(room, client, 'bronze-boiler', 1, 3)
  place(room, client, 'copper-pipe', -1, 3)
  place(room, client, 'mechanical-loom', -2, 3)
  place(room, client, 'bronze-heater', 1, 4)
}

// What the loom weaves thread from, by key, as the data has it (how many of each one thread takes).
const THREAD = LOOM_RECIPES.find((recipe) => recipe.output === itemId('thread'))!
const YARN: Array<readonly [string, number]> = THREAD.inputs.map(([match, need]) => [getItem(match as number).key, need])
const PLANT = {
  well: 1,
  'copper-pipe': 10,
  'bronze-boiler': 1,
  'mechanical-loom': 1,
  'bronze-heater': 1,
  charcoal: 20,
  ...Object.fromEntries(YARN.map(([key, need]) => [key, need * 4])),
  wrench: 1,
}

// The wrench on a pipe's end, as the page sends it (a right click on that side of the pipe).
function wrench(room: GameRoom, client: TestClient, x: number, y: number, dir: Direction, slot = slotOf(client, 'wrench')): void {
  client.beside(x, y, () => {
    client.command({ k: 'wrench', id: pipeAt(room, x, y).id, dir, slot })
    run(room, [client], 2)
  })
}

// Pipe 0's end against the boiler turned (with the wrench) from giving into it to taking its steam out.
function pipeSteam(room: GameRoom, client: TestClient): void {
  wrench(room, client, 0, 3, EAST)
  assert.equal(end(room, 0, 3, EAST), END_INPUT)
}

// The heater beside the boiler fed charcoal and lit (with the fitter at it, as the page puts it in).
function lightHeater(room: GameRoom, client: TestClient): void {
  const heater = room.world.entityAt(1, 4)!
  client.beside(1, 4, () => {
    client.command({ k: 'put', id: heater.id, item: itemId('charcoal'), max: 20 })
    client.command({ k: 'machine', id: heater.id, action: 'light' })
    run(room, [client], 3)
  })
}

test('a pipe put down joins the pipes beside it, end to end, and what it pipes beside it: a well as an input, a loom and a boiler as exports', () => {
  const { room, client } = workshop('PIPES1', PLANT)
  plant(room, client)
  assert.equal(end(room, 4, 3, EAST), END_INPUT, 'the pipe by the well takes from it')
  assert.equal(end(room, 4, 3, WEST), END_JOINED)
  assert.equal(end(room, 3, 3, EAST), END_JOINED, 'joined at both ends of the joint')
  assert.equal(end(room, 3, 3, WEST), END_JOINED)
  assert.equal(end(room, 2, 3, WEST), END_EXPORT, 'the water side gives water into the boiler')
  assert.equal(end(room, 0, 3, EAST), END_EXPORT, 'so does the other side, to start with')
  assert.equal(end(room, -1, 3, WEST), END_EXPORT, 'the pipe by the loom gives into it')
  assert.equal(end(room, 4, 3, NORTH), END_NONE, 'nothing there: not there')
  assert.equal(end(room, 2, 3, SOUTH), END_NONE)
  // Taken away, what it joined lets go of it.
  client.player.inventory.slots[5] = { item: itemId('building-hammer'), count: 1 }
  client.beside(3, 3, () => client.hammerDown(pipeAt(room, 3, 3).id, 5))
  assert.equal(room.world.entityAt(3, 3), undefined, 'the middle pipe is taken away')
  assert.equal(end(room, 4, 3, WEST), END_NONE)
  assert.equal(end(room, 2, 3, EAST), END_NONE)
  assert.deepEqual(differingChunks(room, client), [])
})

test('a wrench sets the end it is used on to the next it can be, round and round; a joint is undone at both ends', () => {
  const { room, client } = workshop('WRENCH', PLANT)
  plant(room, client)
  const use = (x: number, y: number, dir: Direction, slot?: number): void => wrench(room, client, x, y, dir, slot)
  // Against the boiler: an export, then an input, then not there, then an export again.
  for (const next of [END_INPUT, END_NONE, END_EXPORT]) {
    use(2, 3, WEST)
    assert.equal(end(room, 2, 3, WEST), next)
  }
  // Against the loom: an export or not there, never an input (nothing takes a loom's steam back out).
  for (const next of [END_NONE, END_EXPORT]) {
    use(-1, 3, WEST)
    assert.equal(end(room, -1, 3, WEST), next)
  }
  // A joint between two pipes: undone at both ends, and made again.
  use(3, 3, EAST)
  assert.equal(end(room, 3, 3, EAST), END_NONE)
  assert.equal(end(room, 4, 3, WEST), END_NONE)
  use(4, 3, WEST)
  assert.equal(end(room, 3, 3, EAST), END_JOINED)
  assert.equal(end(room, 4, 3, WEST), END_JOINED)
  // Nothing there to join, or no wrench in hand: refused.
  use(3, 3, NORTH)
  assert.equal(client.results.at(-1)?.why, 'nothingToJoin')
  use(3, 3, EAST, slotOf(client, 'charcoal'))
  assert.equal(client.results.at(-1)?.why, 'noWrench')
  assert.deepEqual(differingChunks(room, client), [])
})

test('water is piped from a well into a boiler a bucket a second, boiled into steam by a lit heater beside it, and piped into a loom, which weaves by itself', () => {
  const { room, client } = workshop('STEAM1', PLANT)
  plant(room, client)
  pipeSteam(room, client)
  const boiler = (): Extract<Entity, { kind: 'boiler' }> => room.world.entityAt(1, 3) as Extract<Entity, { kind: 'boiler' }>
  // Before the heater is lit: water comes in, a bucket every WELL_PIPE_TICKS (through the pipes), and nothing boils.
  run(room, [client], 10 * WELL_PIPE_TICKS)
  assert.ok(boiler().water >= 7 && boiler().water <= 10, `about a bucket a second came in (${boiler().water})`)
  assert.equal(boiler().steam, 0, 'cold, it does not boil')
  run(room, [client], 10 * WELL_PIPE_TICKS)
  assert.equal(boiler().water, BOILER.water, 'it fills up, and no more')
  // The pipes on the water side fill up too, a bucket each, and stop there.
  run(room, [client], 5 * WELL_PIPE_TICKS)
  const water = room.pipes.info(room.world, pipeAt(room, 3, 3).id)!
  assert.deepEqual([water.fluid, water.amount, water.capacity], [LIQUID_WATER, 3 * PIPE_HOLDS, 3 * PIPE_HOLDS])
  // Lit, the heater boils it into steam, which goes into the loom.
  lightHeater(room, client)
  run(room, [client], 300 + BOILER.ticks * 3)
  const loom = room.world.entityAt(-2, 3) as Extract<Entity, { kind: 'loom' }>
  assert.ok(loom.steam > 0, 'steam reached the loom')
  assert.notEqual(room.pipes.info(room.world, pipeAt(room, 0, 3).id)?.fluid, LIQUID_WATER, 'the steam side carries no water')
  // What it weaves from put in and the recipe picked: it weaves thread, by itself, the fitter walking off.
  const sheet = THREAD
  for (const [key, need] of YARN) client.command({ k: 'put', id: loom.id, item: itemId(key), max: need * 4 })
  client.command({ k: 'work', id: loom.id, recipe: sheet.number })
  run(room, [client], 3)
  client.player.position = center(-30, 3)
  run(room, [client], sheet.ticks * 3 + 200)
  const woven = (room.world.entity(loom.id) as Extract<Entity, { kind: 'loom' }>).inv.slots[LOOM_OUTPUT]
  assert.equal(woven.item, itemId('thread'))
  assert.ok(woven.count >= 2, `it wove (${woven.count})`)
  assert.deepEqual(differingChunks(room, client), [], 'the page agrees all the way')
  assert.equal(client.desyncReports, 0)
  assert.ok(client.pipeResults > 0, 'having been told each bucket in and out')
})

test('a network over a chunk edge carries water to a boiler a page sees only one side of, and the page stays in step', () => {
  const room = new GameRoom('PIPES2', 5, { animals: false, plants: false, terrain: { radius: 160 } })
  const builder = new TestClient(room, 'Builder')
  run(room, [builder], 2)
  // A page at the spawn simulates the chunks up to two away from it (tiles -64 to 95): the edge at x = 96 is the edge of
  // what it sees. The well is over it; the boiler, the heater, the loom and two of the pipes are this side.
  const edge = CHUNK_SIZE * 3
  builder.player.position = center(edge - 2, 3)
  run(room, [builder], 5)
  Object.entries(PLANT).forEach(([key, count], slot) => (builder.player.inventory.slots[slot] = { item: itemId(key), count }))
  place(room, builder, 'well', edge + 2, 0)
  for (const x of [edge + 1, edge, edge - 1]) place(room, builder, 'copper-pipe', x, 0)
  place(room, builder, 'bronze-boiler', edge - 2, 0)
  place(room, builder, 'bronze-heater', edge - 2, 1)
  place(room, builder, 'copper-pipe', edge - 2, -1)
  place(room, builder, 'copper-pipe', edge - 3, -1)
  place(room, builder, 'mechanical-loom', edge - 4, -1)
  assert.equal(end(room, edge - 1, 0, WEST), END_EXPORT)
  assert.equal(end(room, edge - 2, -1, SOUTH), END_EXPORT)
  wrench(room, builder, edge - 2, -1, SOUTH)
  assert.equal(end(room, edge - 2, -1, SOUTH), END_INPUT, "the steam side taking the boiler's steam out")
  const heater = room.world.entityAt(edge - 2, 1)!
  builder.command({ k: 'put', id: heater.id, item: itemId('charcoal'), max: 20 })
  builder.command({ k: 'machine', id: heater.id, action: 'light' })
  run(room, [builder], 3)
  const watcher = new TestClient(room, 'Watcher')
  assert.ok(watcher.player.page.chunks.has(chunkOfTile(edge - 1, 0)) && !watcher.player.page.chunks.has(chunkOfTile(edge, 0)), 'the watcher sees one side')
  run(room, [builder, watcher], 600)
  for (const client of [builder, watcher]) assert.deepEqual(differingChunks(room, client), [], `${client.player.name} is in step`)
  assert.equal(watcher.desyncReports, 0)
  const boiler = watcher.mirror.world.entityAt(edge - 2, 0) as Extract<Entity, { kind: 'boiler' }>
  const loom = watcher.mirror.world.entityAt(edge - 4, -1) as Extract<Entity, { kind: 'loom' }>
  assert.ok(boiler.water + boiler.steam > 0, "water reached the boiler in the watcher's copy")
  assert.ok(loom.steam > 0, 'and steam the loom')
  assert.ok(watcher.pipeResults > 0)
})

test('a pipe opened shows what its whole network holds, out of a bucket a pipe', () => {
  const { room, client } = workshop('PIPES3', PLANT)
  plant(room, client)
  const pipe = pipeAt(room, 3, 3)
  client.command({ k: 'open', id: pipe.id })
  run(room, [client], 12 * WELL_PIPE_TICKS)
  const net = client.pipeNets.get(pipe.id)
  assert.ok(net, 'the page was told')
  assert.equal(net!.pipes, 3)
  assert.equal(net!.capacity, 3 * PIPE_HOLDS)
  assert.equal(net!.inputs, 1)
  assert.equal(net!.exports, 1)
  assert.equal(net!.fluid, LIQUID_WATER)
  assert.deepEqual(net, room.pipes.info(room.world, pipe.id))
})

test('what the pipes hold, and how their ends are set, is saved', () => {
  const { room, client } = workshop('PIPES4', PLANT)
  plant(room, client)
  run(room, [client], 25 * WELL_PIPE_TICKS)
  const pipe = pipeAt(room, 3, 3)
  const held = room.pipes.info(room.world, pipe.id)!
  assert.ok(held.amount > 0)
  const loaded = GameRoom.fromSave(throughFile(room.exportSave()), { wildAnimals: false })
  assert.deepEqual(loaded.pipes.info(loaded.world, pipe.id), held)
  for (const x of [4, 3, 2, 0, -1]) assert.equal((loaded.world.entityAt(x, 3) as { ends: number }).ends, pipeAt(room, x, 3).ends)
})

test('a bronze heater burns fuel twice as long as a campfire, heats a boiler beside it and warms whoever is by it', () => {
  assert.equal(HEATER_FUEL_LASTS, 2)
  const { room, client } = workshop('HEATER', { 'bronze-heater': 1, campfire: 1, 'oak-log': 2 })
  const heater = place(room, client, 'bronze-heater', 3, 0)
  const campfire = place(room, client, 'campfire', -3, 0)
  for (const fire of [heater, campfire]) {
    client.beside(fire.x, fire.y, () => {
      client.command({ k: 'put', id: fire.id, item: itemId('oak-log'), max: 1 })
      client.command({ k: 'machine', id: fire.id, action: 'light' })
      run(room, [client], 3)
    })
  }
  const burns = getItem(itemId('oak-log')).fuel!.ticks
  run(room, [client], burns + 10)
  const lit = (id: number): number => (room.world.entity(id) as { lit: number }).lit
  assert.equal(lit(campfire.id), 0, 'the campfire has burnt its log')
  assert.equal(lit(heater.id), 1, 'the heater is still burning its')
  assert.ok(byFire(room.world, 3, 2), 'it warms what is near it, as a fire does')
  assert.equal((room.world.entity(heater.id) as { inv: { slots: Array<{ count: number }> } }).inv.slots[CAMPFIRE_FUEL].count, 0)
  run(room, [client], burns)
  assert.equal(lit(heater.id), 0, 'and is out after twice as long')
  assert.deepEqual(differingChunks(room, client), [])
})

test('the mechanical loom is made at the palm workbench, takes only what its recipes work from, and weaves nothing without steam', () => {
  assert.ok(STATION_RECIPES['palm-workbench'].some((recipe) => recipe.output === itemId('mechanical-loom')))
  const sheet = THREAD
  const { room, client } = workshop('LOOM', { 'mechanical-loom': 1, ...Object.fromEntries(YARN.map(([key, need]) => [key, need * 2])), 'oak-log': 5 })
  const loom = place(room, client, 'mechanical-loom', 2, 2)
  client.command({ k: 'put', id: loom.id, item: itemId('oak-log'), max: 5 })
  for (const [key, need] of YARN) client.command({ k: 'put', id: loom.id, item: itemId(key), max: need * 2 })
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId('oak-log')), 5, 'a log does not go in')
  for (const [key] of YARN) assert.equal(countOf(client.player.inventory, itemId(key)), 0, `${key} does`)
  client.command({ k: 'work', id: loom.id, recipe: sheet.number })
  run(room, [client], sheet.ticks * 2)
  assert.equal((room.world.entity(loom.id) as Extract<Entity, { kind: 'loom' }>).inv.slots[LOOM_OUTPUT].count, 0, 'without steam, nothing is woven')
})

// A bucket of something poured (the `apply` command, as the page sends it) from a slot of its own, filled for it.
const POUR_SLOT = 9
function pour(room: GameRoom, client: TestClient, x: number, y: number, key: string): void {
  client.player.inventory.slots[POUR_SLOT] = { item: itemId(key), count: 1 }
  client.command({ k: 'apply', x, y, slot: POUR_SLOT })
  run(room, [client], 2)
}

test("pipes only put into a tank they fill and take out of one they drain: a boiler's water in and its steam out, a loom's steam in", () => {
  assert.deepEqual(endModesFor('well'), [END_INPUT])
  assert.deepEqual(endModesFor('boiler'), [END_EXPORT, END_INPUT])
  assert.deepEqual(endModesFor('loom'), [END_EXPORT])
  assert.deepEqual(endModesFor('pipe'), [END_JOINED])
  assert.deepEqual(endModesFor('chest'), [])
  // A boiler gives only its steam, never its water; a loom gives nothing back.
  assert.equal(pipeGives({ kind: 'boiler', water: 5, steam: 0 }), LIQUID_NONE)
  assert.equal(pipeGives({ kind: 'boiler', water: 5, steam: 2 }), LIQUID_STEAM)
  assert.equal(pipeGives({ kind: 'loom', steam: 3 }), LIQUID_NONE)
  // A boiler takes in only water, a loom only steam.
  assert.equal(pipeTakes({ kind: 'boiler', water: 0, steam: 0 }, LIQUID_WATER), true)
  assert.equal(pipeTakes({ kind: 'boiler', water: 0, steam: 0 }, LIQUID_STEAM), false)
  assert.equal(pipeTakes({ kind: 'loom', steam: 0 }, LIQUID_WATER), false)
  // Nothing comes out of a tank pipes do not drain, whatever they are told.
  const drained = { kind: 'loom' as const, steam: 3 }
  pipeFlow(drained, LIQUID_STEAM, -1)
  assert.equal(drained.steam, 3)
  const boiled = { kind: 'boiler' as const, water: 4, steam: 0 }
  pipeFlow(boiled, LIQUID_WATER, -1)
  assert.equal(boiled.water, 4)
  // In the world: a cold boiler with water in it, its pipe set to take from it, gives the loom's side nothing.
  const { room, client } = workshop('TANKS', { 'bronze-boiler': 1, 'mechanical-loom': 1, 'copper-pipe': 2, wrench: 1 })
  const boiler = place(room, client, 'bronze-boiler', 2, 3)
  place(room, client, 'copper-pipe', 1, 3)
  place(room, client, 'copper-pipe', 0, 3)
  const loom = place(room, client, 'mechanical-loom', -1, 3)
  for (let i = 0; i < 3; i++) pour(room, client, 2, 3, 'water-bucket')
  wrench(room, client, 1, 3, EAST)
  assert.equal(end(room, 1, 3, EAST), END_INPUT)
  run(room, [client], 300)
  assert.equal((room.world.entity(boiler.id) as Extract<Entity, { kind: 'boiler' }>).water, 3, 'its water stays in it')
  assert.equal((room.world.entity(loom.id) as Extract<Entity, { kind: 'loom' }>).steam, 0)
  assert.equal(room.pipes.info(room.world, pipeAt(room, 0, 3).id)?.amount, 0, 'the pipes hold nothing')
  assert.deepEqual(differingChunks(room, client), [])
})

test('pipes fill an open barrel with any one liquid (not steam), and take it back out of it: from a well into a barrel, and from the barrel on into a boiler; sealed, the pipes still fill and drain it', () => {
  assert.deepEqual(endModesFor('barrel'), [END_EXPORT, END_INPUT])
  const honey = LIQUIDS.indexOf('honey')
  assert.equal(pipeTakes({ kind: 'barrel', liquid: LIQUID_NONE, amount: 0, sealed: 0 }, honey), true, 'an empty one takes anything')
  assert.equal(pipeTakes({ kind: 'barrel', liquid: honey, amount: 2, sealed: 0 }, LIQUID_WATER), false, 'not another liquid')
  assert.equal(pipeTakes({ kind: 'barrel', liquid: LIQUID_NONE, amount: 0, sealed: 0 }, LIQUID_STEAM), false, 'nor steam')
  assert.equal(pipeTakes({ kind: 'barrel', liquid: honey, amount: BARREL_CAPACITY, sealed: 0 }, honey), false, 'nor when full')
  assert.equal(pipeTakes({ kind: 'barrel', liquid: LIQUID_NONE, amount: 0, sealed: 1 }, honey), true, 'sealed: pipes still fill it')
  assert.equal(pipeGives({ kind: 'barrel', liquid: honey, amount: 1, sealed: 0 }), honey)
  assert.equal(pipeGives({ kind: 'barrel', liquid: honey, amount: 1, sealed: 1 }), honey, 'sealed: pipes still drain it')
  const drawn = { kind: 'barrel' as const, liquid: honey, amount: 1, sealed: 0 }
  pipeFlow(drawn, honey, -1)
  assert.deepEqual([drawn.liquid, drawn.amount], [LIQUID_NONE, 0], 'emptied, it holds nothing')
  // well (4) <- pipe (3) -> barrel (2) <- pipe (1) -> boiler (0)
  const { room, client } = workshop('BARRELPIPE', { well: 1, 'copper-pipe': 2, barrel: 1, 'bronze-boiler': 1, wrench: 1 })
  place(room, client, 'well', 4, 3)
  place(room, client, 'copper-pipe', 3, 3)
  const barrel = place(room, client, 'barrel', 2, 3)
  place(room, client, 'copper-pipe', 1, 3)
  const boiler = place(room, client, 'bronze-boiler', 0, 3)
  assert.equal(end(room, 3, 3, WEST), END_EXPORT, 'the pipe by the well gives into the barrel')
  // The other pipe set to take out of the barrel (into the boiler).
  wrench(room, client, 1, 3, EAST)
  assert.equal(end(room, 1, 3, EAST), END_INPUT)
  assert.equal(end(room, 1, 3, WEST), END_EXPORT)
  const barrelNow = (): Extract<Entity, { kind: 'barrel' }> => room.world.entity(barrel.id) as Extract<Entity, { kind: 'barrel' }>
  const water = (): number => (room.world.entity(boiler.id) as Extract<Entity, { kind: 'boiler' }>).water
  for (let i = 0; i < 40 * WELL_PIPE_TICKS && water() < 3; i++) run(room, [client], 1)
  assert.ok(water() >= 3, 'water from the well, through the barrel, into the boiler')
  // Sealed, the barrel is shut to buckets, not to the pipes: water still goes through it to the boiler.
  client.command({ k: 'machine', id: barrel.id, action: 'seal' })
  run(room, [client], 2)
  assert.equal(barrelNow().sealed, 1)
  const held = water()
  for (let i = 0; i < 40 * WELL_PIPE_TICKS && water() <= held; i++) run(room, [client], 1)
  assert.ok(water() > held, 'still through the sealed barrel into the boiler')
  assert.deepEqual(differingChunks(room, client), [])
})

test('a boiler is filled by the bucket, with fresh water only, until it is full; an empty bucket takes none out', () => {
  const { room, client } = workshop('BUCKETS', { 'bronze-boiler': 1 })
  const boiler = place(room, client, 'bronze-boiler', 2, 3)
  const water = (): number => (room.world.entity(boiler.id) as Extract<Entity, { kind: 'boiler' }>).water
  pour(room, client, 2, 3, 'water-bucket')
  assert.equal(water(), 1)
  assert.equal(client.player.inventory.slots[POUR_SLOT].item, itemId('bucket'), 'the bucket is left empty')
  pour(room, client, 2, 3, 'salt-water-bucket')
  assert.equal(client.results.at(-1)?.why, 'wrongLiquid')
  assert.equal(client.player.inventory.slots[POUR_SLOT].item, itemId('salt-water-bucket'), 'and the salt water kept')
  pour(room, client, 2, 3, 'bucket')
  assert.equal(client.results.at(-1)?.why, 'cannotApply')
  assert.equal(water(), 1)
  for (let i = 0; i < BOILER.water && water() < BOILER.water; i++) pour(room, client, 2, 3, 'water-bucket')
  assert.equal(water(), BOILER.water)
  pour(room, client, 2, 3, 'water-bucket')
  assert.equal(client.results.at(-1)?.why, 'tankFull')
  assert.equal(water(), BOILER.water)
  assert.deepEqual(differingChunks(room, client), [])
})

test('pipes fill the alchemy table with a liquid (they take none back out of it), and a page stays in step', () => {
  assert.deepEqual(endModesFor('alchemy-table'), [END_EXPORT])
  // well (3) <- pipe (2) -> alchemy table (1)
  const { room, client } = workshop('ALCHEMYPIPE', { well: 1, 'copper-pipe': 1, 'alchemy-table': 1 })
  place(room, client, 'well', 3, 3)
  place(room, client, 'copper-pipe', 2, 3)
  const table = place(room, client, 'alchemy-table', 1, 3)
  assert.equal(end(room, 2, 3, WEST), END_EXPORT, 'the pipe gives into the table')
  const tableNow = (): StationEntity => room.world.entity(table.id) as StationEntity
  for (let i = 0; i < 10 * WELL_PIPE_TICKS && (tableNow().amount ?? 0) < 1; i++) run(room, [client], 1)
  assert.deepEqual([tableNow().liquid, tableNow().amount], [LIQUID_WATER, 1], 'a bucket of water from the well, in the table')
  assert.deepEqual(differingChunks(room, client), [])
})

// A loom with what a recipe takes for one in it, the recipe picked, and `steam` buckets of steam.
function loomFor(recipe: (typeof LOOM_RECIPES)[number], steam: number): Loom {
  const loom = { ...(createEntity(1, 'loom', 0, 0, 0) as Extract<Entity, { kind: 'loom' }>), recipe: recipe.number, steam }
  recipe.inputs.forEach(([match, need], i) => (loom.inv.slots[i] = { item: match as number, count: need }))
  return loom
}

test('a loom weaving uses a bucket of steam at the start of every stretch of its steam time, so a recipe uses a bucket for each', () => {
  for (const recipe of LOOM_RECIPES) {
    const loom = loomFor(recipe, LOOM.steam)
    for (let tick = 0; tick < recipe.ticks; tick++) stepLoom(loom)
    assert.equal(loom.inv.slots[LOOM_OUTPUT].count, recipe.count, `made a ${recipe.output}`)
    assert.equal(LOOM.steam - loom.steam, Math.ceil(recipe.ticks / LOOM.steamTicks), `a bucket each ${LOOM.steamTicks} ticks of ${recipe.ticks}`)
    assert.equal(recipe.steam, LOOM.steam - loom.steam, 'which is what the recipe says it uses')
  }
  // At a steady rate: one at the start, the next a stretch later.
  const longest = [...LOOM_RECIPES].sort((a, b) => b.ticks - a.ticks)[0]
  const loom = loomFor(longest, LOOM.steam)
  stepLoom(loom)
  assert.equal(loom.steam, LOOM.steam - 1)
  for (let tick = 1; tick < LOOM.steamTicks; tick++) stepLoom(loom)
  assert.equal(loom.steam, LOOM.steam - 1, 'none more within the stretch')
  stepLoom(loom)
  assert.equal(loom.steam, LOOM.steam - 2, 'the next as the next stretch starts')
})

test('a loom out of steam waits at the start of a stretch, keeping how far it had got', () => {
  const recipe = [...LOOM_RECIPES].sort((a, b) => b.ticks - a.ticks)[0]
  const loom = loomFor(recipe, 1)
  for (let tick = 0; tick < LOOM.steamTicks + 10; tick++) stepLoom(loom)
  assert.deepEqual([loom.progress, loom.steam, loomState(loom)], [LOOM.steamTicks, 0, 'noSteam'])
  loom.steam = 1
  stepLoom(loom)
  assert.deepEqual([loom.progress, loom.steam], [LOOM.steamTicks + 1, 0], 'steam come, it goes on')
})
