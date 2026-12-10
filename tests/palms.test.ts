import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  biomeAt,
  chunkCoords,
  countOf,
  createEntity,
  createInventory,
  fitsTool,
  STATION_LAYOUT,
  stationHasTool,
  getItem,
  GROWS_INTO,
  islandChunks,
  isSandAt,
  isSeaAt,
  itemByKey,
  itemId,
  PLANT_GROWTH,
  plantsInChunk,
  PUNCH_COOLDOWN_TICKS,
  randomTick,
  seaWithin,
  STATION_RECIPES,
  terrainOf,
  tileMiddle,
  WORLD_GEN,
  type Terrain,
} from '../packages/shared/src/index.ts'
import { desertTile, run, TestClient } from './helpers.ts'

const SEED = 7

// Every palm the seed grows, where.
function palmsOf(terrain: Terrain): Array<{ x: number; y: number }> {
  const found: Array<{ x: number; y: number }> = []
  for (const chunk of islandChunks(terrain)) {
    const { cx, cy } = chunkCoords(chunk)
    for (const plant of plantsInChunk(terrain, cx, cy)) if (plant.kind === 'palm-tree') found.push(plant)
  }
  return found
}

test('palm trees grow here and there near the desert\'s shore, and nowhere else', () => {
  for (const seed of [1, SEED, 11]) {
    const terrain = terrainOf(seed)
    const palms = palmsOf(terrain)
    assert.ok(palms.length > 10, `seed ${seed}: some (${palms.length})`)
    for (const palm of palms) {
      assert.equal(biomeAt(terrain, palm.x, palm.y)?.key, 'desert', 'on the desert')
      assert.ok(seaWithin(terrain, palm.x, palm.y, WORLD_GEN.desert.palmShore), 'near its shore')
    }
    // Sparse: never two side by side.
    const at = new Set(palms.map((palm) => `${palm.x},${palm.y}`))
    for (const palm of palms) for (const [ox, oy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) assert.ok(!at.has(`${palm.x + ox},${palm.y + oy}`), 'not side by side')
  }
})

test('a palm tree only comes down to a bronze axe, for palm logs and coconuts (no leaves, no sticks)', () => {
  const room = new GameRoom('PALM', SEED, { dropsOnGround: false, wildAnimals: false, animals: false })
  const client = new TestClient(room, 'Logger')
  run(room, [client], 5)
  const palm = palmsOf(room.terrain)[0]
  client.player.truesight = true
  client.player.position = tileMiddle(palm.x, palm.y + 1)
  run(room, [client], 10)
  const tree = room.world.entityAt(palm.x, palm.y)!
  assert.equal(tree?.kind, 'palm-tree')
  client.player.inventory.slots[0] = { item: itemId('axe'), count: 1 }
  client.player.inventory.slots[1] = { item: itemId('bronze-axe'), count: 1 }
  for (const slot of [0, -1]) {
    client.command({ k: 'punch', id: tree.id, slot })
    run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
    assert.equal(client.results.at(-1)?.why, 'needsBronzeAxe', slot === 0 ? 'not with the makeshift axe' : 'not with bare hands')
  }
  for (let i = 0; i < 20 && room.world.entity(tree.id); i++) {
    client.command({ k: 'punch', id: tree.id, slot: 1 })
    run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  }
  assert.equal(room.world.entity(tree.id), undefined, 'felled')
  assert.ok(countOf(client.player.inventory, itemId('palm-log')) >= 2, 'palm logs')
  assert.ok(countOf(client.player.inventory, itemId('coconut')) >= 1, 'coconuts')
  for (const key of ['leaves', 'stick', 'oak-log']) assert.equal(countOf(client.player.inventory, itemId(key)), 0, `no ${key}`)
})

test('a coconut is planted on sand (not grass) as a young palm, which grows into a palm tree; dug up, it gives its coconut back', () => {
  const room = new GameRoom('COCONUT', 11, { dropsOnGround: false, plants: false, animals: false })
  const client = new TestClient(room, 'Planter')
  run(room, [client], 5)
  client.player.inventory.slots[0] = { item: itemId('coconut'), count: 3 }
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'palmOnlySand', 'not on the forest floor')
  // A beach, due east of the forest's middle.
  const forest = room.terrain.sites[0]
  let x = forest.x
  while (!isSeaAt(room.terrain, x + 1, forest.y)) x++
  assert.ok(isSandAt(room.terrain, x, forest.y))
  client.player.position = tileMiddle(x - 1, forest.y)
  run(room, [client], 3)
  client.command({ k: 'place', x, y: forest.y, slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'palmOnlySand', 'not on a beach: only the desert\'s sand')
  // The desert's sand.
  const sand = desertTile(room)
  client.player.truesight = true
  client.player.position = tileMiddle(sand.x - 1, sand.y)
  run(room, [client], 3)
  client.command({ k: 'place', x: sand.x, y: sand.y, slot: 0 })
  run(room, [client], 3)
  const young = room.world.entityAt(sand.x, sand.y)!
  assert.equal(young?.kind, 'young-palm', 'planted on the sand')
  client.command({ k: 'punch', id: young.id, slot: -1 })
  run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  assert.equal(room.world.entityAt(sand.x, sand.y), undefined)
  assert.equal(countOf(client.player.inventory, itemId('coconut')), 3, 'dug back up')
  // It grows as long as plants.json says.
  assert.equal(GROWS_INTO['young-palm'].stages, PLANT_GROWTH.palm.growTicks)
  const sapling = createEntity(1, 'young-palm', 0, 0, 0, 0)
  let grown
  for (let i = 0; i < PLANT_GROWTH.palm.growTicks && !grown; i++) grown = randomTick(sapling)
  assert.equal(grown?.kind, 'palm-tree')
})

test('palm logs make palm planks at the workbench (not the stump), with an axe of tier 2 or better (a bronze axe, not the makeshift one); logs and planks are oak logs and oak planks now (older saves keep theirs)', () => {
  assert.ok(!STATION_RECIPES.stump.some((entry) => entry.output === itemId('palm-plank')), 'not at the stump')
  const recipe = STATION_RECIPES.workbench.find((entry) => entry.output === itemId('palm-plank'))!
  assert.deepEqual(new Map(recipe.inputs), new Map([[itemId('palm-log'), 1]]))
  assert.equal(recipe.count, 2)
  assert.equal(recipe.tool, 'axe')
  assert.equal(recipe.tier, 2)
  assert.equal(getItem(itemId('axe')).tier, 1, 'the makeshift axe is the lowest tier')
  assert.ok(fitsTool(recipe, itemId('bronze-axe')), 'a bronze axe')
  assert.ok(!fitsTool(recipe, itemId('axe')), 'not the makeshift axe')
  const bench = createInventory(6)
  bench.slots[STATION_LAYOUT.workbench.tool] = { item: itemId('axe'), count: 1 }
  assert.ok(!stationHasTool('workbench', bench, recipe), 'a makeshift axe in the tool slot will not do')
  bench.slots[STATION_LAYOUT.workbench.tool] = { item: itemId('bronze-axe'), count: 1 }
  assert.ok(stationHasTool('workbench', bench, recipe))
  assert.equal(getItem(itemId('oak-log')).name, 'Oak log')
  assert.equal(getItem(itemId('oak-plank')).name, 'Oak plank')
  assert.equal(itemByKey('log')?.key, 'oak-log', 'a save from before still has its logs')
  assert.equal(itemByKey('plank')?.key, 'oak-plank')
})

