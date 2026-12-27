import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  ALTAR_CORE,
  ALTAR_RECIPES,
  BARREL_RECIPES,
  BARREL_SOLIDS,
  BOILER,
  BRICK_FIRING,
  BRICKS_SLOT,
  BUILDINGS,
  CAMPFIRE_COOK,
  CAMPFIRE_FUEL,
  CASTING_SLOT,
  CHUNK_SIZE,
  chunkOfTile,
  createEntity,
  entityToState,
  Hasher,
  hashEntity,
  itemId,
  ITEMS,
  LIQUID_TANNIN,
  LOOM,
  LOOM_INPUTS,
  LOOM_RECIPES,
  matches,
  RACK_INPUT,
  runsOnServer,
  STATION_KINDS,
  STATION_LAYOUT,
  STATION_RECIPES,
  STACK_SIZE,
  SUB,
  stackLimit,
  stepsEachTick,
  type BuildingKind,
  type Entity,
  type ItemId,
  type Match,
} from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

// Where each building runs (see `server` in sim/entity.ts): in lockstep, every page that has its chunk running it as the
// server does, tick by tick; or on the server alone, every page sent what it does.

// Bare ground (no plants or animals in the way), on land all round the spawn.
const ROOM = { plants: false, animals: false, terrain: { radius: 160 } } as const
const CHARCOAL = itemId('charcoal')

// An item a recipe's ingredient takes (itself, or the first item of its kind).
function itemFor(match: Match): ItemId {
  if (typeof match === 'number') return match
  const found = ITEMS.find((item) => matches(match, item.id))
  if (!found) throw new Error(`no item is ${match}`)
  return found.id
}

// A building as `createEntity` makes it, with some of its numbers and slots set.
function made(
  id: number,
  kind: BuildingKind,
  x: number,
  y: number,
  numbers: Record<string, unknown> = {},
  slots: Record<number, [ItemId, number]> = {},
): Entity {
  const entity = { ...createEntity(id, kind, x, y, 0), ...numbers } as Entity & { inv?: { slots: Array<{ item: number; count: number }> } }
  for (const [slot, [item, count]] of Object.entries(slots)) entity.inv!.slots[Number(slot)] = { item, count }
  return entity
}

// A fire lit on charcoal.
const burning = (id: number, kind: BuildingKind, x: number, y: number): Entity => made(id, kind, x, y, { lit: 1 }, { [CAMPFIRE_FUEL]: [CHARCOAL, 20] })

// Puts buildings straight into the room's world, on ground grown first (as a page's coming near grows it), so a page
// that comes near afterwards is sent them with their chunks.
function setUp(room: GameRoom, entities: readonly Entity[]): void {
  for (const entity of entities) room.growth.grow(chunkOfTile(entity.x, entity.y))
  for (const entity of entities) {
    assert.equal(room.world.entityAt(entity.x, entity.y), undefined, `${entity.x},${entity.y} is free`)
    room.world.addEntity(entity)
  }
}

// Each kind that runs in lockstep, at work: what to put down for one (it first, then what it needs beside it) on a
// tile, with the next IDs to give out. One with a fire beside it at the east edge of a chunk has its fire over the edge
// (its heat comes as the server's `border`).
const TANNIN = BARREL_RECIPES.find((recipe) => recipe.liquidInto === LIQUID_TANNIN)!
const WORKING: Partial<Record<BuildingKind, (x: number, y: number, id: number) => Entity[]>> = {
  belt: (x, y, id) => [made(id, 'belt', x, y, { lane: [{ item: CHARCOAL, pos: 0, prev: 0 }] })],
  extractor: (x, y, id) => [made(id, 'extractor', x, y, { lane: [{ item: CHARCOAL, pos: 0, prev: 0 }] })],
  plot: (x, y, id) => [made(id, 'plot', x, y, { crop: 1, water: 100 })],
  campfire: (x, y, id) => [made(id, 'campfire', x, y, { lit: 1 }, { [CAMPFIRE_FUEL]: [CHARCOAL, 20], [CAMPFIRE_COOK]: [itemId('meat'), 3] })],
  oven: (x, y, id) => [made(id, 'oven', x, y, { lit: 1 }, { [CAMPFIRE_FUEL]: [CHARCOAL, 20], [CAMPFIRE_COOK]: [itemId('dough'), 3] })],
  kiln: (x, y, id) => [made(id, 'kiln', x, y, { lit: 1 }, { [CAMPFIRE_FUEL]: [CHARCOAL, 20], [CAMPFIRE_COOK]: [BRICK_FIRING.input, 3] })],
  heater: (x, y, id) => [burning(id, 'heater', x, y)],
  rack: (x, y, id) => [made(id, 'rack', x, y, {}, { [RACK_INPUT]: [itemId('hide'), 1] }), burning(id + 1, 'campfire', x + 1, y)],
  bricks: (x, y, id) => [made(id, 'bricks', x, y, {}, { [BRICKS_SLOT]: [BRICK_FIRING.input, BRICK_FIRING.most] }), burning(id + 1, 'campfire', x + 1, y)],
  barrel: (x, y, id) => [
    made(
      id,
      'barrel',
      x,
      y,
      { liquid: TANNIN.liquid, amount: 4, sealed: 1 },
      { [BARREL_SOLIDS[0]]: [itemFor(TANNIN.perBucket[0][0]), 4 * TANNIN.perBucket[0][1]] },
    ),
    burning(id + 1, 'campfire', x + 1, y),
  ],
  boiler: (x, y, id) => [made(id, 'boiler', x, y, { water: BOILER.water }), burning(id + 1, 'heater', x + 1, y)],
  loom: (x, y, id) => [
    made(
      id,
      'loom',
      x,
      y,
      { recipe: 1, steam: LOOM.steam },
      Object.fromEntries(LOOM_RECIPES[0].inputs.map(([match, need], i) => [LOOM_INPUTS[i], [itemFor(match), need * 3]])),
    ),
  ],
  mold: (x, y, id) => [made(id, 'mold', x, y, {}, { [CASTING_SLOT]: [itemId('copper-ingot'), 1] })],
}
// The kinds that set what is beside them over a chunk's edge, to have its heat come as the server's word.
const OVER_THE_EDGE: ReadonlySet<BuildingKind> = new Set(['rack', 'boiler'])

// How a building is, all of it (what a page's copy of it is checked against).
const hashOf = (entity: Entity): number => {
  const hasher = new Hasher()
  hashEntity(hasher, entity)
  return hasher.value
}

test('every kind of building a page runs in lockstep stays as the server has it while it works, a fire beside it in its chunk or over the edge', () => {
  const kinds = (Object.keys(BUILDINGS) as BuildingKind[]).filter(stepsEachTick)
  const room = new GameRoom('STEP01', 7, ROOM)
  const placed: Entity[] = []
  let id = 50_000
  kinds.forEach((kind, i) => {
    const setUpOne = WORKING[kind]
    assert.ok(setUpOne, `"${kind}" runs in lockstep: say how to set one to work here (WORKING), to check every page runs it as the server does`)
    const y = 2 + 3 * i
    placed.push(...setUpOne(OVER_THE_EDGE.has(kind) ? CHUNK_SIZE - 1 : 4, y, id))
    id += 10
  })
  setUp(room, placed)
  const machines = kinds.map((kind) => placed.find((entity) => entity.kind === kind)!)
  const before = machines.map(hashOf)
  const client = new TestClient(room, 'Watcher')
  run(room, [client], 1_200)
  machines.forEach((machine, i) => assert.notEqual(hashOf(room.world.entity(machine.id)!), before[i], `the ${machine.kind} did something`))
  assert.equal(client.desyncReports, 0, 'the page never found a chunk out of step')
  assert.deepEqual(differingChunks(room, client), [])
})

// A recipe at a work station that needs no tool and no liquid, three of whose output stack in its output slot: the
// station's kind and the recipe.
function plainStationRecipe(): { kind: (typeof STATION_KINDS)[number]; recipe: (typeof STATION_RECIPES)['stump'][number] } {
  for (const kind of STATION_KINDS) {
    const recipe = STATION_RECIPES[kind].find((one) => !one.tool && !one.liquid && one.ticks > 1 && stackLimit(one.output, STACK_SIZE) >= 3 * one.count)
    if (recipe) return { kind, recipe }
  }
  throw new Error('no work station has a recipe without a tool')
}

// What a page has of a building, its running numbers drawn on as it draws them now (between ticks: none).
function drawnOn(client: TestClient, id: number): ReturnType<typeof entityToState> | undefined {
  const entity = client.mirror.world.entity(id)
  return entity ? entityToState(client.mirror.drawn(entity, 0)) : undefined
}

test('a page has every building the server alone runs as the server has it, its running numbers drawn on exactly, tick by tick', () => {
  const room = new GameRoom('STEP02', 7, ROOM)
  // A work station beside the spawn; and an altar, with a ritual's worth twice over on pedestals round it (and on it):
  // the ritual that takes the fewest things and no liquid, with room on the altar for what it makes twice.
  const { kind, recipe } = plainStationRecipe()
  const ritual = ALTAR_RECIPES.filter((one) => one.liquids.length === 0 && stackLimit(one.output, STACK_SIZE) >= 2 * one.count).sort(
    (a, b) => a.inputs.reduce((sum, [, need]) => sum + need, 0) - b.inputs.reduce((sum, [, need]) => sum + need, 0),
  )[0]
  assert.ok(ritual, 'a ritual that takes no liquid')
  const station = made(60_000, kind, 2, 0)
  const altar = made(60_001, 'altar', 6, 4, {}, ritual.onAltar ? { [ALTAR_CORE]: [ritual.onAltar.item, 2 * ritual.onAltar.count] } : {})
  const pedestals: Entity[] = []
  const spots: Array<[number, number]> = []
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx !== 0 || dy !== 0) spots.push([altar.x + dx, altar.y + dy])
  for (const [match, need] of ritual.inputs) {
    const item = itemFor(match)
    for (let left = 2 * need; left > 0;) {
      const count = Math.min(left, stackLimit(item, STACK_SIZE))
      const [x, y] = spots.shift()!
      pedestals.push(made(60_010 + pedestals.length, 'pedestal', x, y, {}, { 0: [item, count] }))
      left -= count
    }
  }
  setUp(room, [station, altar, ...pedestals])
  const client = new TestClient(room, 'Maker')
  run(room, [client], 5)
  // (Between the station and the altar, in reach of both.)
  client.player.position = { x: 4 * SUB + SUB / 2, y: SUB + SUB / 2 }
  // Enough for three of the station's recipe, put in, and Craft pressed; and the ritual started.
  recipe.inputs.forEach(([match, need], slot) => (client.player.inventory.slots[slot] = { item: itemFor(match), count: 3 * need }))
  for (const [match, need] of recipe.inputs) client.command({ k: 'put', id: station.id, item: itemFor(match), max: 3 * need })
  client.command({ k: 'work', id: station.id, recipe: recipe.number })
  client.command({ k: 'work', id: altar.id, recipe: ritual.number })
  const madeOut = STATION_LAYOUT[kind].output
  let finished = 0
  let wasWorking = false
  for (let tick = 0; tick < 3 * recipe.ticks + 2 * ritual.ticks + 200; tick++) {
    run(room, [client], 1)
    assert.equal(client.mirror.simTick, room.tick)
    for (const one of [station, altar]) {
      assert.deepEqual(drawnOn(client, one.id), entityToState(room.world.entity(one.id)!), `the ${one.kind} on tick ${room.tick}`)
    }
    const altarNow = room.world.entity(altar.id) as Entity & { recipe: number }
    if (wasWorking && altarNow.recipe === 0) finished++
    wasWorking = altarNow.recipe !== 0
  }
  const stationNow = room.world.entity(station.id) as Entity & { active: number; inv: { slots: Array<{ count: number }> } }
  assert.equal(stationNow.inv.slots[madeOut].count, 3 * recipe.count, 'the station made all three')
  assert.equal(stationNow.active, 0, 'and stopped, out of what it takes')
  assert.equal(finished, 2, 'the altar did its ritual, and again by itself')
  assert.equal(client.desyncReports, 0)
  // (Every kind the server runs is checked here: the work stations and the altar.)
  for (const one of (Object.keys(BUILDINGS) as BuildingKind[]).filter(runsOnServer)) {
    assert.ok(one === 'altar' || (STATION_KINDS as readonly string[]).includes(one), `the server runs "${one}": check it here too`)
  }
})
