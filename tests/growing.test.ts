import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  biomeSiteAt,
  campFrostgrassSpots,
  CAMPS,
  campInSnow,
  campSites,
  countOf,
  createEntity,
  cropIsGrown,
  DROP_TABLES,
  getCrop,
  GROWS_INTO,
  isSandAt,
  isSeaAt,
  itemId,
  PLANT_GROWTH,
  plantsInChunk,
  PUNCH_COOLDOWN_TICKS,
  randomTick,
  snowOnTile,
  SUB,
  terrainOf,
  tileMiddle,
  type MushroomEntity,
} from '../packages/shared/src/index.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

function bare(code: string): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { dropsOnGround: false, plants: false, animals: false })
  const client = new TestClient(room, 'Grower')
  run(room, [client], 5)
  return { room, client }
}

function give(client: TestClient, items: Record<string, number>): void {
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
}

test('mushrooms grow wild in the forest, one bulb on each clump; a clump grows more, a bulb every so often (plants.json), up to its most', () => {
  const terrain = terrainOf(21)
  const found: string[] = []
  for (let cy = -2; cy <= 2; cy++) {
    for (let cx = -2; cx <= 2; cx++) {
      for (const plant of plantsInChunk(terrain, cx, cy)) if (plant.kind === 'mushroom') found.push(biomeSiteAt(terrain, plant.x, plant.y)!.biome.key)
    }
  }
  assert.ok(found.length > 0, 'some in the forest')
  assert.ok(found.every((biome) => biome === 'forest'), 'only in the forest')
  const clump = createEntity(1, 'mushroom', 0, 0, 0, 0) as MushroomEntity
  assert.equal(clump.bulbs, 1, 'one bulb to start')
  const { growTicksPerBulb, bulbs } = PLANT_GROWTH.mushroom
  for (let i = 0; i < growTicksPerBulb - 1; i++) randomTick(clump)
  assert.equal(clump.bulbs, 1)
  randomTick(clump)
  assert.equal(clump.bulbs, 2, `another after ${growTicksPerBulb} random ticks`)
  for (let i = 0; i < growTicksPerBulb * bulbs * 2; i++) randomTick(clump)
  assert.equal(clump.bulbs, bulbs, 'no more than its most')
  // And a young cactus grows as long as plants.json says.
  assert.equal(GROWS_INTO['young-cactus'].stages, PLANT_GROWTH.cactus.growTicks)
})

test('a mushroom is planted on any ground with soil (no farmland), not on sand; broken, a clump gives every mushroom on it', () => {
  const { room, client } = bare('SHROOM')
  give(client, { mushroom: 3 })
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  const clump = room.world.entityAt(2, 0) as MushroomEntity
  assert.equal(clump?.kind, 'mushroom', 'planted straight in the ground')
  assert.equal(clump.bulbs, 1)
  // A beach, due east of the forest's middle: sand.
  const forest = room.terrain.sites[0]
  let x = forest.x
  while (!isSeaAt(room.terrain, x + 1, forest.y)) x++
  assert.ok(isSandAt(room.terrain, x, forest.y))
  client.player.position = tileMiddle(x - 1, forest.y)
  run(room, [client], 3)
  client.command({ k: 'place', x, y: forest.y, slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'barren', 'not on sand')
  client.player.position = tileMiddle(0, 0)
  run(room, [client], 3)
  // Grown to three, broken at a punch for all three.
  clump.bulbs = 3
  const had = countOf(client.player.inventory, itemId('mushroom'))
  client.command({ k: 'punch', id: clump.id, slot: 5 })
  run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  assert.equal(room.world.entity(clump.id), undefined, 'broken')
  assert.equal(countOf(client.player.inventory, itemId('mushroom')) - had, 3, 'every mushroom on it')
})

test("half the skeletons' camps are in the snow, and frostgrass grows wild only at those (as many patches as camps.json says); it breaks for frostgrass and its seeds", () => {
  const room = new GameRoom('FROST', 3, { dropsOnGround: false, animals: false })
  const camps = campSites(room.terrain)
  assert.ok(camps.length > 1)
  const snowy = camps.filter((camp) => campInSnow(room.terrain, camp))
  assert.equal(snowy.length, Math.ceil(camps.length / 2), `half of ${camps.length} in the snow`)
  const patches = CAMPS['skeleton-camp'].frostgrass
  assert.ok(patches > 0)
  for (const camp of camps) {
    const spots = campFrostgrassSpots(room.seed, camp.x, camp.y, CAMPS['skeleton-camp'].rocks.count, patches)
    const inSnow = snowy.includes(camp)
    for (const spot of spots) assert.equal(room.world.entityAt(spot.x, spot.y)?.kind === 'frostgrass', inSnow, `frostgrass ${inSnow ? '' : 'not '}by the camp at ${camp.x}, ${camp.y}`)
  }
  const spot = campFrostgrassSpots(room.seed, snowy[0].x, snowy[0].y, CAMPS['skeleton-camp'].rocks.count, patches)[0]
  const client = new TestClient(room, 'Picker')
  client.player.position = tileMiddle(spot.x, spot.y + 1)
  client.player.health = 1_000_000
  run(room, [client], 5)
  const frostgrass = room.world.entityAt(spot.x, spot.y)!
  client.command({ k: 'punch', id: frostgrass.id, slot: 5 })
  run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  assert.equal(room.world.entity(frostgrass.id), undefined, 'broken at a hit')
  const drops = DROP_TABLES.frostgrass.broken
  for (const drop of drops) {
    const got = countOf(client.player.inventory, drop.item)
    assert.ok(got >= drop.min && got <= drop.max, `${got} of item ${drop.item}`)
  }
})

test('frostgrass seeds are sown only in farmland where snow lies, and grow there into frostgrass', () => {
  const { room, client } = bare('SNOWFARM')
  const crop = getCrop(1 + [...Array(10).keys()].find((i) => getCrop(i + 1)?.key === 'frostgrass')!)!
  assert.ok(crop.snow)
  give(client, { 'frostgrass-seed': 3, farmland: 2 })
  // Farmland on the forest's grass: the seed is turned down.
  client.command({ k: 'place', x: 2, y: 0, slot: 1 })
  run(room, [client], 3)
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'needsSnow')
  // Up in the mountains' snow: a tile where snow lies, and the one beside it.
  const mountain = room.terrain.sites.find((site) => site.biome.key === 'mountain')!
  let snow: { x: number; y: number } | undefined
  for (let r = 0; r < 60 && !snow; r++) {
    for (let dx = -r; dx <= r && !snow; dx++) {
      const x = mountain.x + dx
      const y = mountain.y + r
      if (snowOnTile(room.terrain, x, y) && snowOnTile(room.terrain, x + 1, y) && biomeSiteAt(room.terrain, x + 1, y) === mountain) snow = { x, y }
    }
  }
  assert.ok(snow, 'somewhere snow lies')
  client.player.position = tileMiddle(snow.x, snow.y)
  run(room, [client], 5)
  client.command({ k: 'place', x: snow.x + 1, y: snow.y, slot: 1 })
  run(room, [client], 3)
  client.command({ k: 'place', x: snow.x + 1, y: snow.y, slot: 0 })
  run(room, [client], 3)
  const plot = room.world.entityAt(snow.x + 1, snow.y)
  assert.ok(plot?.kind === 'plot' && plot.crop === crop.id, 'sown in the snow')
  const grown = (): boolean => {
    const now = room.world.entity(plot.id)
    return now?.kind === 'plot' && cropIsGrown(now)
  }
  for (let i = 0; i < 1500 && !grown(); i++) run(room, [client], 100)
  assert.ok(grown(), 'it grew')
  const seeds = countOf(client.player.inventory, itemId('frostgrass-seed'))
  client.command({ k: 'punch', id: plot.id, slot: 5 })
  run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  const frostgrass = countOf(client.player.inventory, itemId('frostgrass'))
  assert.ok(frostgrass >= crop.produceMin && frostgrass <= crop.produceMax, `${frostgrass} frostgrass`)
  const back = countOf(client.player.inventory, itemId('frostgrass-seed')) - seeds
  assert.ok(back >= crop.seedsMin && back <= crop.seedsMax, `${back} seeds back`)
  assert.deepEqual(differingChunks(room, client), [])
  assert.ok(client.player.position.x > SUB)
})
