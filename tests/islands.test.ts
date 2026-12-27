import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { DEPTH_BORDER, DEPTH_SIDE, FOG_BELOW, FOG_REACH, fogDepth, fogDepthAt } from '../app/client/src/render3d/fog-depth.ts'
import {
  DROP_TABLES,
  ALTAR_RECIPES,
  animalDef,
  BEES,
  biomeAt,
  biomeSiteAt,
  BUILDINGS,
  CAMPS,
  CHUNK_SIZE,
  CAMPFIRE_COOK,
  CAMPFIRE_COOKED,
  CAMPFIRE_FUEL,
  countOf,
  cropIsGrown,
  createEntity,
  floorDiv,
  JOIN_OVERLAP_PERCENT,
  GOBLIN_CLEARING,
  goblinCampSites,
  TOMB_CLEARING,
  tombSites,
  isFoggedAt,
  isFood,
  isPotion,
  getItem,
  isSandAt,
  isSeaAt,
  isBurning,
  isSmoking,
  lightSourceOf,
  itemId,
  LIQUIDS,
  monsterDef,
  PLAYER_HALF_SIZE,
  PLAYER_MAX_HEALTH,
  PLAYER_SPEED,
  PUNCH_COOLDOWN_TICKS,
  shelfWidthAt,
  SUB,
  terrainOf,
  tileMiddle,
  TPS,
  waterAt,
  WORLD_SIZE_KEYS,
  WORLD_SIZES,
  type BiomeSite,
  type CampfireEntity,
  type Entity,
  type HiveEntity,
  type IsSolid,
  type Terrain,
} from '@factory/shared'
import { desertTile, differingChunks, run, TestClient } from './helpers.ts'

// The meadow and the desert: two islands more, curving round from the first two, joined to each other, under fog until a player eats a
// truesight flesh; and what lives on them.

// A room with nothing grown (but the islands' land and water), its animals and monsters run but none turning up by
// themselves, and what is given put down before the player joins (so their page has it from the start). The player
// starts at tile 0, 0, in the forest.
function bare(code: string, things: Entity[] = []): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { plants: false, animals: true, wildAnimals: false })
  for (const thing of things) room.world.addEntity(thing)
  const client = new TestClient(room, 'Visitor')
  run(room, [client], 5)
  return { room, client }
}

function give(client: TestClient, items: Record<string, number>): void {
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
}

function hive(id: number, x: number, y: number, set: Partial<HiveEntity> = {}, kind: 'hive' | 'beebox' = 'beebox'): HiveEntity {
  return Object.assign(createEntity(id, kind, x, y, 0, 0) as HiveEntity, set)
}

function hiveIn(room: GameRoom, id: number): HiveEntity | undefined {
  const entity = room.world.entity(id)
  return entity?.kind === 'hive' || entity?.kind === 'beebox' ? entity : undefined
}

// Tiles of a biome, in an order, from its middle out.
function tilesOf(terrain: Terrain, site: BiomeSite, accept: (x: number, y: number) => boolean): Array<{ x: number; y: number }> {
  const found: Array<{ x: number; y: number }> = []
  for (let y = site.y - site.radius; y <= site.y + site.radius; y += 1) {
    for (let x = site.x - site.radius; x <= site.x + site.radius; x += 1) {
      if (biomeSiteAt(terrain, x, y) === site && accept(x, y)) found.push({ x, y })
    }
  }
  return found
}

test('the meadow and the desert curve round from the first two islands, each by its own turn and both to the same side, as big as the mountains, the meadow as far from them as they are from the forest and the desert overlapping it well, one land, under fog', () => {
  const turnOf = (a: { x: number; y: number }, b: { x: number; y: number }): number => {
    let turn = Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x)
    while (turn > Math.PI) turn -= Math.PI * 2
    while (turn <= -Math.PI) turn += Math.PI * 2
    return (turn * 180) / Math.PI
  }
  const sides = new Set<number>()
  for (const size of WORLD_SIZE_KEYS) {
    for (const seed of [1, 7, 11, 42, 1234, 99_999]) {
      const terrain = terrainOf(seed, { radius: WORLD_SIZES[size].radius })
      assert.deepEqual(
        terrain.sites.map((site) => site.biome.key),
        ['forest', 'mountain', 'meadow', 'desert'],
      )
      const [forest, mountain, meadow, desert] = terrain.sites
      const step = (a: BiomeSite, b: BiomeSite): { x: number; y: number } => ({ x: b.x - a.x, y: b.y - a.y })
      const first = step(forest, mountain)
      const second = step(mountain, meadow)
      const third = step(meadow, desert)
      const length = Math.hypot(first.x, first.y)
      assert.ok(Math.abs(Math.hypot(second.x, second.y) - length) < 1.5, `${size} ${seed}: the meadow as far from the mountains as they are from the forest`)
      assert.ok(
        Math.abs(Math.hypot(third.x, third.y) - ((meadow.radius + desert.radius) * (100 - JOIN_OVERLAP_PERCENT)) / 100) < 1.5,
        `${size} ${seed}: the desert overlapping the meadow`,
      )
      const turns = [turnOf(first, second), turnOf(second, third)]
      for (const [turn, biome] of [
        [turns[0], meadow],
        [turns[1], desert],
      ] as const)
        assert.ok(Math.abs(Math.abs(turn) - biome.biome.turn) < 1.5, `${size} ${seed}: turned ${turn}°`)
      assert.equal(Math.sign(turns[0]), Math.sign(turns[1]), `${size} ${seed}: both the same way`)
      sides.add(Math.sign(turns[0]))
      assert.equal(meadow.radius, mountain.radius)
      assert.equal(desert.radius, mountain.radius)
      assert.deepEqual(
        terrain.sites.map((site) => site.biome.fogged),
        [false, false, true, true],
      )
      // Islands not next to each other keep well clear.
      for (const [a, b] of [
        [forest, meadow],
        [forest, desert],
        [mountain, desert],
      ] as const) {
        assert.ok(
          Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + a.bump + b.radius + b.bump + 24,
          `${size} ${seed}: ${a.biome.key} and ${b.biome.key} well apart`,
        )
      }
      // Next to each other: sea between, a short way over the shallows (a raft's crossing).
      for (const [a, b] of [[mountain, meadow]] as const) {
        const sea = new Set<string>()
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2)
        for (let i = 0; i <= steps; i++) {
          const x = Math.floor(a.x + ((b.x - a.x) * i) / steps)
          const y = Math.floor(a.y + ((b.y - a.y) * i) / steps)
          if (isSeaAt(terrain, x, y)) {
            sea.add(`${x},${y}`)
            assert.equal(shelfWidthAt(terrain, x, y), Infinity, 'the shallows run all the way across')
          }
        }
        assert.ok(sea.size >= 2, `${size} ${seed}: sea from ${a.biome.key} to ${b.biome.key}`)
      }
      // The meadow and the desert are one land: no sea on the line between their middles, meadow then desert.
      const kinds: string[] = []
      const steps = Math.ceil(Math.hypot(desert.x - meadow.x, desert.y - meadow.y) * 2)
      for (let i = 0; i <= steps; i++) {
        kinds.push(
          biomeAt(terrain, Math.floor(meadow.x + ((desert.x - meadow.x) * i) / steps), Math.floor(meadow.y + ((desert.y - meadow.y) * i) / steps))?.key ??
            'sea',
        )
      }
      // (Where the one gives way to the other is the noise's, so it may wander back and forth.)
      assert.ok(!kinds.includes('sea') && kinds[0] === 'meadow' && kinds.at(-1) === 'desert', `${size} ${seed}: from meadow to desert, no sea`)
      // The fog is the far islands', all of them, and nowhere else.
      assert.ok(isFoggedAt(terrain, meadow.x, meadow.y) && isFoggedAt(terrain, desert.x, desert.y))
      assert.ok(!isFoggedAt(terrain, forest.x, forest.y) && !isFoggedAt(terrain, mountain.x, mountain.y))
    }
  }
  assert.equal(sides.size, 2, 'some worlds curve one way, some the other')
})

test("the meadow grows grass, sunflowers and beehives (no rocks), with rivers running to the sea and clay on their banks, and has the goblins' camps, its tin only by them; the desert is sand, with cacti and pockets of sand, and the mummies' tombs, its copper only by them", () => {
  const room = new GameRoom('ISLES', 11, { wildAnimals: false })
  const terrain = room.terrain
  const [, , meadow, desert] = terrain.sites
  const kinds = new Map<string, Entity[]>()
  for (const chunk of room.world.chunkIds) {
    for (const entity of room.world.chunk(chunk)!.entities) {
      const key = `${biomeSiteAt(terrain, entity.x, entity.y)?.biome.key}:${entity.kind}`
      kinds.set(key, [...(kinds.get(key) ?? []), entity])
    }
  }
  const of = (key: string): Entity[] => kinds.get(key) ?? []
  // The metal by each kind of camp, as data/camps.json has it.
  const goblinRock = CAMPS['goblin-camp'].rocks.kind
  const tombRock = CAMPS.tomb.rocks.kind
  for (const key of [
    'meadow:grass',
    'meadow:sunflower',
    'meadow:hive',
    'meadow:clay',
    'meadow:goblin-camp',
    `meadow:${goblinRock}`,
    'desert:cactus',
    'desert:sand',
    'desert:tomb',
    `desert:${tombRock}`,
  ]) {
    assert.ok(of(key).length > 0, `${key}: ${of(key).length}`)
  }
  for (const [key] of kinds) {
    const [biome, kind] = key.split(':')
    if (biome === 'meadow') assert.ok(['grass', 'sunflower', 'hive', 'clay', 'goblin-camp', goblinRock].includes(kind), `nothing else on the meadow (${kind})`)
    if (biome === 'desert') assert.ok(['cactus', 'palm-tree', 'sand', 'tomb', tombRock].includes(kind), `nothing else in the desert (${kind})`)
    if (biome === 'forest' || biome === 'mountain')
      assert.ok(
        !['sunflower', 'hive', 'copper-rock', 'clay', 'cactus', 'palm-tree', 'sand', 'tin-rock', 'goblin-camp', 'tomb'].includes(kind),
        `no ${kind} in the ${biome}`,
      )
  }
  // Each camp's metal only by its kind of camp: within two tiles of what keeps the camp, as many by each as camps.json
  // says.
  const near = (rock: Entity, keepers: Entity[]): number =>
    keepers.filter((keeper) => Math.max(Math.abs(keeper.x - rock.x), Math.abs(keeper.y - rock.y)) <= 2).length
  for (const rock of of(`meadow:${goblinRock}`)) assert.equal(near(rock, of('meadow:goblin-camp')), 1, `${goblinRock} by a goblins' camp`)
  for (const rock of of(`desert:${tombRock}`)) assert.equal(near(rock, of('desert:tomb')), 1, `${tombRock} by a tomb`)
  assert.equal(of(`meadow:${goblinRock}`).length, of('meadow:goblin-camp').length * CAMPS['goblin-camp'].rocks.count)
  assert.equal(of(`desert:${tombRock}`).length, of('desert:tomb').length * CAMPS.tomb.rocks.count)
  for (const wild of of('meadow:hive') as HiveEntity[])
    assert.deepEqual([wild.queen, wild.bees, wild.honey], [1, BEES.workers, 0], 'a wild hive has its colony')
  // Rivers: fresh water on the meadow, reaching the sea, and every clay on a river's bank.
  const river = tilesOf(terrain, meadow, (x, y) => waterAt(terrain, x, y))
  assert.ok(river.length > 50, `${river.length} tiles of river`)
  assert.ok(
    river.some(({ x, y }) => isSeaAt(terrain, x + 1, y) || isSeaAt(terrain, x - 1, y) || isSeaAt(terrain, x, y + 1) || isSeaAt(terrain, x, y - 1)),
    'a river runs into the sea',
  )
  const riverAt = (x: number, y: number): boolean => waterAt(terrain, x, y) && !isSeaAt(terrain, x, y)
  for (const lump of of('meadow:clay')) {
    assert.ok(riverAt(lump.x + 1, lump.y) || riverAt(lump.x - 1, lump.y) || riverAt(lump.x, lump.y + 1) || riverAt(lump.x, lump.y - 1), 'clay by a river')
  }
  // The desert: sand all over, a cactus only on it.
  assert.ok(isSandAt(terrain, desert.x, desert.y) && biomeAt(terrain, desert.x, desert.y)?.ground === 'sand')
  for (const cactus of of('desert:cactus')) assert.ok(isSandAt(terrain, cactus.x, cactus.y))
  // The goblins' camps on the meadow, with no river at the lean-to nor running through the clearing round it.
  const camps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap((seed) => goblinCampSites(terrainOf(seed)).map((camp) => ({ seed, camp })))
  assert.ok(camps.length > 0, 'goblins camp on the meadow')
  for (const { seed, camp } of camps) {
    const world = terrainOf(seed)
    assert.equal(biomeAt(world, camp.x, camp.y)?.key, 'meadow')
    for (let dy = -GOBLIN_CLEARING; dy <= GOBLIN_CLEARING; dy++) {
      for (let dx = -GOBLIN_CLEARING; dx <= GOBLIN_CLEARING; dx++)
        assert.ok(!waterAt(world, camp.x + dx, camp.y + dy), `seed ${seed}: no water in the camp at ${camp.x}, ${camp.y}`)
    }
  }
  // Cows on the meadow, spiders in the desert.
  assert.ok(animalDef('cow').life.biomes.includes('meadow') && animalDef('cow').life.population > 0)
  assert.ok(animalDef('spider').life.biomes.includes('desert') && animalDef('spider').life.solitary)
})

test('a truesight flesh comes from the altar; eaten it hurts as much as it says, is not eaten if that would kill, and lifts the fog for good: a player without it cannot set foot on the far islands or travel there', () => {
  const ritual = ALTAR_RECIPES.find((recipe) => recipe.output === itemId('truesight-flesh'))!
  assert.equal(ritual.onAltar?.item, itemId('lich-core'), 'a lich core on the altar')
  // (What it takes, not how much: the amounts are the data's.)
  assert.deepEqual(new Set(ritual.inputs.map(([item]) => item)), new Set([itemId('essence'), itemId('bone'), itemId('meat'), itemId('raw-chicken')]))
  assert.deepEqual(
    ritual.liquids.map(([liquid]) => liquid),
    [LIQUIDS.indexOf('blood')],
  )
  assert.ok(isFood(itemId('truesight-flesh')) && !isPotion(itemId('truesight-flesh')), 'it is eaten held, not from the potion slot')

  const terrain = terrainOf(11)
  const meadow = terrain.sites.find((site) => site.biome.key === 'meadow')!
  const spot = tilesOf(terrain, meadow, (x, y) => !waterAt(terrain, x, y))[0]
  const { room, client } = bare('SIGHT', [createEntity(900_001, 'waystone', 2, 0, 0, 0), createEntity(900_002, 'waystone', spot.x, spot.y, 0, 0)])
  // The fog is as solid as a wall to them, until they have truesight.
  const solidFor = (player: { truesight?: boolean }): IsSolid => room.moves.solidFor(player)
  const land = tilesOf(terrain, meadow, (x, y) => !waterAt(terrain, x, y) && !room.world.entityAt(x, y))[5]
  assert.equal(solidFor({})(land.x, land.y), true, 'fog without truesight')
  assert.equal(solidFor({ truesight: true })(land.x, land.y), false, 'open ground with it')
  assert.equal(solidFor({})(0, 0), false, 'the forest is open to everyone')
  // A waystone in the fog cannot be travelled to without truesight.
  client.command({ k: 'warp', id: 900_001, to: 900_002 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'fogged')

  give(client, { 'truesight-flesh': 2 })
  const hurts = getItem(itemId('truesight-flesh')).hurts!
  assert.ok(hurts > 0 && hurts < PLAYER_MAX_HEALTH)
  client.player.health = hurts
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'wouldKill')
  assert.equal(client.player.health, hurts)
  assert.equal(countOf(client.player.inventory, itemId('truesight-flesh')), 2, 'not eaten')
  client.player.health = PLAYER_MAX_HEALTH
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.ok, true)
  assert.equal(client.player.health, PLAYER_MAX_HEALTH - hurts, 'it hurts')
  assert.equal(countOf(client.player.inventory, itemId('truesight-flesh')), 1)
  assert.equal(client.player.truesight, true)
  assert.ok(client.sight, 'the page is told: the fog lifts')

  client.command({ k: 'warp', id: 900_001, to: 900_002 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.ok, true, 'now it can travel there')

  // Kept in the save, and the page told again on coming back.
  const saved = room.exportSave()
  assert.equal(saved.players.visitor.truesight, true)
  const again = GameRoom.fromSave(saved, { plants: false, animals: false })
  const back = new TestClient(again, 'Visitor')
  run(again, [back], 3)
  assert.equal(back.player.truesight, true)
  assert.ok(back.sight)
})

test('the fog is drawn as deep on each side of the edge between two chunks (the picture of it for each chunk overlaps the next), so no seam shows there; it is FOG_REACH deep over the island and fades out FOG_REACH tiles out to sea', () => {
  const terrain = terrainOf(11, { radius: 110 })
  // From the meadow's middle straight out to sea (north or south, away from the desert joined to it).
  const meadow = terrain.sites.find((site) => site.biome.key === 'meadow')!
  const desert = terrain.sites.find((site) => site.biome.key === 'desert')!
  const way = desert.y > meadow.y ? -1 : 1
  let coast = meadow.y
  while (isFoggedAt(terrain, meadow.x, coast)) coast += way
  const cx = floorDiv(meadow.x, CHUNK_SIZE)
  const cy = floorDiv(coast, CHUNK_SIZE)
  // Where the depths of two neighbouring chunks overlap (the last 2 * DEPTH_BORDER columns or rows of one, the first of
  // the other), they are the same; a chunk the fog does not reach has none, so its neighbour's are all as low as they go.
  let compared = 0
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const here = fogDepth(terrain, cx + dx, cy + dy)
      const east = fogDepth(terrain, cx + dx + 1, cy + dy)
      const south = fogDepth(terrain, cx + dx, cy + dy + 1)
      for (let along = 0; along < DEPTH_SIDE; along++) {
        for (let i = 0; i < 2 * DEPTH_BORDER; i++) {
          const pairs: Array<[number | undefined, number | undefined]> = [
            [here?.[along * DEPTH_SIDE + CHUNK_SIZE + i], east?.[along * DEPTH_SIDE + i]],
            [here?.[(CHUNK_SIZE + i) * DEPTH_SIDE + along], south?.[i * DEPTH_SIDE + along]],
          ]
          for (const [a, b] of pairs) {
            if (a === undefined && b === undefined) continue
            assert.equal(a ?? -FOG_BELOW, b ?? -FOG_BELOW, `chunk ${cx + dx}, ${cy + dy}`)
            compared++
          }
        }
      }
    }
  }
  assert.ok(compared > 0, 'the fog reaches the chunks round the coast')
  // On the island, at its coast, and out to sea (in the chunk's own tiles, from its top left corner).
  const depthAt = (x: number, y: number): number => {
    const depth = fogDepth(terrain, floorDiv(x, CHUNK_SIZE), floorDiv(y, CHUNK_SIZE))
    return depth ? fogDepthAt(depth, x - floorDiv(x, CHUNK_SIZE) * CHUNK_SIZE + 0.5, y - floorDiv(y, CHUNK_SIZE) * CHUNK_SIZE + 0.5) : -FOG_BELOW
  }
  assert.equal(depthAt(meadow.x, coast - way), FOG_REACH)
  assert.equal(depthAt(meadow.x, coast + way * (FOG_REACH - 1)), 0)
  assert.equal(depthAt(meadow.x, coast + way * (FOG_REACH + FOG_BELOW + 5)), -FOG_BELOW)
})

test('what the meadow and the desert are broken for: copper, tin, clay and sand only to a pickaxe; cacti, sunflowers and cobwebs to anything', () => {
  const things = [
    createEntity(900_011, 'copper-rock', 1, 0, 0, 0),
    createEntity(900_012, 'tin-rock', 1, 1, 0, 0),
    createEntity(900_013, 'clay', 1, -1, 0, 0),
    createEntity(900_014, 'sand', -1, 0, 0, 0),
    createEntity(900_015, 'cactus', -1, 1, 0, 0),
    createEntity(900_016, 'sunflower', -1, -1, 0, 0),
    createEntity(900_017, 'cobweb', 0, 1, 0, 0),
  ]
  const { room, client } = bare('BREAK', things)
  give(client, { pickaxe: 1 })
  // Bare hands (an empty slot): nothing from the rocks or the clay.
  const punch = (id: number, slot: number): void => {
    client.command({ k: 'punch', id, slot })
    run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  }
  for (const id of [900_011, 900_012, 900_013, 900_014]) {
    punch(id, 5)
    assert.equal(client.results.at(-1)?.why, 'needsPickaxe')
  }
  for (const id of [900_011, 900_012, 900_013, 900_014]) for (let i = 0; i < 12 && room.world.entity(id); i++) punch(id, 0)
  for (const id of [900_015, 900_016, 900_017]) for (let i = 0; i < 12 && room.world.entity(id); i++) punch(id, 5)
  for (const thing of things) assert.equal(room.world.entity(thing.id), undefined, `${thing.kind} broken`)
  client.gather()
  for (const [key, least, most] of [
    ['copper-chunk', 1, 3],
    ['tin-chunk', 1, 3],
    ['clay', 2, 4],
    ['sand', 1, 2],
    ['cactus', DROP_TABLES.cactus.broken[0].min, DROP_TABLES.cactus.broken[0].max],
    ['sunflower-seed', 1, 3],
    ['string', DROP_TABLES.cobweb.broken[0].min, DROP_TABLES.cobweb.broken[0].max],
  ] as const) {
    const have = countOf(client.player.inventory, itemId(key))
    assert.ok(have >= least && have <= most, `${have} ${key}`)
  }
  assert.deepEqual(differingChunks(room, client), [])
})

test('a sunflower seed is only sown in farmland, and grows into a sunflower there; a cactus is only put down on sand, young, and grows', () => {
  const { room, client } = bare('SOWING')
  give(client, { 'sunflower-seed': 2, cactus: 3, farmland: 1 })
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  assert.equal(room.world.entityAt(2, 0), undefined, 'not straight in the ground')
  assert.equal(client.results.at(-1)?.why, 'onlyFarmland')
  client.command({ k: 'place', x: 2, y: 0, slot: 2 })
  run(room, [client], 3)
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  const sown = room.world.entityAt(2, 0)
  assert.ok(sown?.kind === 'plot' && getItem(itemId('sunflower-seed')).crop === 'sunflower' && sown.crop !== 0, 'sown in the farmland')
  client.command({ k: 'place', x: 2, y: 1, slot: 1 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'onlySand', 'no cactus on grass')
  // A beach, due east of the forest's middle: sand.
  const forest = room.terrain.sites[0]
  let x = forest.x
  while (!isSeaAt(room.terrain, x + 1, forest.y)) x++
  client.player.position = tileMiddle(x - 1, forest.y)
  run(room, [client], 3)
  client.command({ k: 'place', x, y: forest.y, slot: 1 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'onlySand', "not on a beach: only the desert's sand")
  // The desert's sand.
  const sand = desertTile(room)
  client.player.truesight = true
  client.player.position = tileMiddle(sand.x - 1, sand.y)
  run(room, [client], 3)
  x = sand.x
  const y = sand.y
  client.command({ k: 'place', x, y, slot: 1 })
  run(room, [client], 3)
  const dug = room.world.entityAt(x, y)
  assert.equal(dug?.kind, 'young-cactus', 'a young cactus on the sand')
  // Dug straight back up: a cactus back.
  const had = countOf(client.player.inventory, itemId('cactus'))
  client.command({ k: 'punch', id: dug!.id, slot: 5 })
  run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  assert.equal(room.world.entity(dug!.id), undefined, 'dug up at a punch')
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('cactus')) - had, 1, 'as a cactus')
  // Put down again, it grows.
  client.command({ k: 'place', x, y, slot: 1 })
  run(room, [client], 3)
  const young = room.world.entityAt(x, y)
  assert.equal(young?.kind, 'young-cactus')
  // The other grows, stage by stage, into a cactus.
  let stages = 0
  for (let i = 0; i < 300 && room.world.entity(young!.id)?.kind === 'young-cactus'; i++) {
    run(room, [client], 100)
    const now = room.world.entity(young!.id)
    if (now?.kind === 'young-cactus') stages = Math.max(stages, now.stage)
  }
  assert.ok(stages > 1, 'through its stages')
  assert.equal(room.world.entity(young!.id)?.kind, 'cactus', 'it grew')
  client.player.position = tileMiddle(0, 0)
  run(room, [client], 3)
  const grown = (): boolean => {
    const plot = room.world.entity(sown!.id)
    return plot?.kind === 'plot' && cropIsGrown(plot)
  }
  for (let i = 0; i < 300 && !grown(); i++) run(room, [client], 100)
  assert.ok(grown(), 'it grew')
  // Picked: its seeds.
  const seeds = countOf(client.player.inventory, itemId('sunflower-seed'))
  client.command({ k: 'punch', id: sown!.id, slot: 5 })
  run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  client.gather()
  assert.ok(countOf(client.player.inventory, itemId('sunflower-seed')) > seeds, 'seeds back')
  assert.deepEqual(differingChunks(room, client), [])
})

test('a fire put out burns on what it has caught, hot and alight, to the end, and then goes cold; lit again meanwhile, it takes no more fuel until that is done', () => {
  const fire = createEntity(900_025, 'campfire', 2, 0, 0, 0) as CampfireEntity
  const { room, client } = bare('BURNOUT', [fire])
  give(client, { 'oak-log': 3 })
  client.command({ k: 'put', id: fire.id, item: itemId('oak-log'), max: 3 })
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], 5 * TPS)
  const now = (): CampfireEntity => room.world.entity(fire.id) as CampfireEntity
  const logs = (): number => now().inv.slots[CAMPFIRE_FUEL].count
  assert.equal(logs(), 2, 'one log caught')
  const heat = now().heat
  client.command({ k: 'machine', id: fire.id, action: 'douse' })
  run(room, [client], 3 * TPS)
  assert.equal(now().lit, 0, 'put out')
  assert.ok(now().burn > 0 && isBurning(now()), 'but still burning its log')
  assert.ok(now().heat >= heat, 'and as hot')
  assert.ok(lightSourceOf(now()), 'and alight')
  // Lit again before it has burnt out: no new log until this one is done.
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], 3 * TPS)
  assert.equal(logs(), 2, 'no new log yet')
  // Out again, it burns on to the end of the log, takes no other, and cools.
  client.command({ k: 'machine', id: fire.id, action: 'douse' })
  for (let i = 0; i < 30 * TPS && now().burn > 0; i++) run(room, [client], 1)
  assert.equal(now().burn, 0, 'the log burnt out')
  assert.equal(logs(), 2, 'and no other caught')
  const burntOut = now().heat
  run(room, [client], 2 * TPS)
  assert.ok(now().heat < burntOut && !isBurning(now()) && !lightSourceOf(now()), 'cooling, dark')
  assert.deepEqual(differingChunks(room, client), [])
})

test('leaves put in a fire are cooked into smoke: they burn away and make nothing, and the fire smokes while it cooks them', () => {
  const fire = createEntity(900_021, 'campfire', 2, 0, 0, 0) as CampfireEntity
  const { room, client } = bare('SMOKE', [fire])
  give(client, { 'oak-log': 4, leaves: 3 })
  client.command({ k: 'put', id: fire.id, item: itemId('leaves'), max: 3, slot: 1 })
  client.command({ k: 'put', id: fire.id, item: itemId('oak-log'), max: 4, slot: 0 })
  run(room, [client], 3)
  const lit = (): CampfireEntity => room.world.entity(fire.id) as CampfireEntity
  assert.deepEqual([lit().inv.slots[CAMPFIRE_COOK].item, lit().inv.slots[CAMPFIRE_COOK].count], [itemId('leaves'), 3], 'leaves go to be cooked')
  assert.equal(lit().inv.slots[CAMPFIRE_FUEL].item, itemId('oak-log'))
  client.command({ k: 'machine', id: fire.id, action: 'light' })
  run(room, [client], 3)
  for (let i = 0; i < 100 && !isSmoking(lit()); i++) run(room, [client], 5)
  assert.ok(isSmoking(lit()), 'it smokes once hot enough')
  for (let i = 0; i < 200 && lit().inv.slots[CAMPFIRE_COOK].count > 0; i++) run(room, [client], 10)
  assert.equal(lit().inv.slots[CAMPFIRE_COOK].count, 0, 'the leaves burnt away')
  assert.equal(lit().inv.slots[CAMPFIRE_COOKED].count, 0, 'into nothing')
  assert.equal(isSmoking(lit()), false, 'and the smoke stops')
  assert.deepEqual(differingChunks(room, client), [])
})

test('bees gather from sunflowers near their hive for honey (none without them); a punch knocks out a honeycomb and sends them after you, two more each punch; a bucket does nothing; a honeycomb cooks into honey in a barrel', () => {
  const sunflowers = [createEntity(900_031, 'sunflower', 6, 0, 0, 0), createEntity(900_032, 'sunflower', 7, 1, 0, 0)]
  const barrel = createEntity(900_034, 'barrel', -2, 0, 0, 0)
  const fire = createEntity(900_035, 'campfire', -2, 1, 0, 0) as CampfireEntity
  fire.lit = 1
  fire.inv.slots[CAMPFIRE_FUEL] = { item: itemId('oak-log'), count: 10 }
  const { room, client } = bare('HONEY', [hive(900_030, 3, 0, { queen: 1, bees: 3 }), hive(900_033, 0, 22, { queen: 1, bees: 3 }), ...sunflowers, barrel, fire])
  for (let i = 0; i < 180 && hiveIn(room, 900_030)!.honey < 2; i++) run(room, [client], TPS)
  assert.ok(hiveIn(room, 900_030)!.honey >= 2, `honey (${hiveIn(room, 900_030)!.honey})`)
  assert.equal(hiveIn(room, 900_033)!.honey, 0, 'no honey without sunflowers near')
  // A bucket on a hive does nothing.
  give(client, { bucket: 1 })
  const honey = hiveIn(room, 900_030)!.honey
  client.command({ k: 'apply', x: 3, y: 0, slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.ok, false)
  assert.equal(countOf(client.player.inventory, itemId('bucket')), 1)
  assert.equal(room.bees.list().filter((bee) => bee.target !== 0).length, 0, 'and angers nobody')
  // A punch: a honeycomb, out of its honey, and the hive no worse; its bees come after them and sting.
  client.player.health = 1_000
  const before = hiveIn(room, 900_030)!
  client.command({ k: 'punch', id: 900_030, slot: 5 })
  run(room, [client], 3)
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('honeycomb')), 1)
  assert.equal(hiveIn(room, 900_030)!.honey, honey - 1)
  assert.equal(BEES.honeyMost, 5)
  assert.equal(hiveIn(room, 900_030)!.hp, before.hp, 'punching does not hurt it')
  const after = (): number => room.bees.list().filter((bee) => !bee.bee.queen && bee.target === client.player.id).length
  assert.equal(after(), BEES.comeOut, 'two of its workers come after them')
  run(room, [client], TPS)
  client.command({ k: 'punch', id: 900_030, slot: 5 })
  run(room, [client], 3)
  assert.equal(after(), 3, 'and the rest with the next punch (it has three)')
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('honeycomb')), 2)
  for (let i = 0; i < 10 * TPS && client.player.health === 1_000; i++) run(room, [client], 1)
  assert.ok(client.player.health < 1_000, 'and stings')
  // Cooked in a barrel by a fire: honey, drawn off with the bucket.
  client.command({ k: 'put', id: barrel.id, item: itemId('honeycomb'), max: 2 })
  run(room, [client], 3)
  for (let i = 0; i < 60 && (room.world.entity(barrel.id) as { amount: number }).amount === 0; i++) run(room, [client], TPS)
  assert.equal((room.world.entity(barrel.id) as { amount: number; liquid: number }).liquid, LIQUIDS.indexOf('honey'))
  client.command({ k: 'apply', x: -2, y: 0, slot: 0 })
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId('honey-bucket')), 1)
})

test('angry bees calm down in the smoke of a fire cooking leaves (a tile from it), and go home; a hive with such a fire beside it is not angered at all', () => {
  const fire = createEntity(900_041, 'campfire', 1, 1, 0, 0) as CampfireEntity
  fire.lit = 1
  fire.inv.slots[CAMPFIRE_FUEL] = { item: itemId('oak-log'), count: 5 }
  fire.inv.slots[CAMPFIRE_COOK] = { item: itemId('leaves'), count: 20 }
  const { room, client } = bare('CALM', [hive(900_040, 6, 0, { queen: 1, bees: 3 }), fire])
  for (let i = 0; i < 100 && !isSmoking(room.world.entity(fire.id) as CampfireEntity); i++) run(room, [client], 5)
  client.player.health = 1_000
  client.player.position = { x: 2 * SUB + PLAYER_HALF_SIZE + 2, y: tileMiddle(1, 1).y }
  client.command({ k: 'punch', id: 900_040, slot: 5 })
  run(room, [client], 3)
  const out = (): number => room.bees.list().length
  assert.equal(out(), BEES.comeOut, 'out, after the player by the fire')
  for (let i = 0; i < 30 * TPS && out() > 0; i++) run(room, [client], 1)
  assert.equal(out(), 0, 'calmed, and back in their hive')
  assert.equal(hiveIn(room, 900_040)!.bees, 3)

  // A smoking fire right beside a hive: punched, none come out (the honeycomb all the same); broken, its workers come
  // out calm and go after their queen.
  const smoky = createEntity(900_043, 'campfire', 6, 5, 0, 0) as CampfireEntity
  Object.assign(smoky, { lit: 1, heat: (room.world.entity(fire.id) as CampfireEntity).heat })
  smoky.inv.slots[CAMPFIRE_FUEL] = { item: itemId('oak-log'), count: 5 }
  smoky.inv.slots[CAMPFIRE_COOK] = { item: itemId('leaves'), count: 20 }
  room.world.addEntity(smoky)
  room.world.addEntity(hive(900_042, 7, 4, { queen: 1, bees: 3, honey: 2 }, 'hive'))
  client.player.position = tileMiddle(7, 2)
  run(room, [client], 2)
  assert.ok(isSmoking(room.world.entity(smoky.id) as CampfireEntity), 'smoking')
  client.command({ k: 'punch', id: 900_042, slot: 5 })
  run(room, [client], 3)
  assert.equal(hiveIn(room, 900_042)!.honey, 1, 'a honeycomb out of it')
  assert.equal(out(), 0, 'and no bees')
  give(client, { axe: 1 })
  for (let i = 0; i < 20 && hiveIn(room, 900_042); i++) {
    client.command({ k: 'punch', id: 900_042, slot: 0 })
    run(room, [client], 12)
  }
  assert.equal(hiveIn(room, 900_042), undefined, 'broken')
  assert.equal(room.bees.list().filter((bee) => !bee.bee.queen).length, 3, 'its workers out')
  assert.equal(room.bees.list().filter((bee) => bee.target !== 0).length, 0, 'none angry')
})

test('with every worker killed the queen leaves, and moves into the nearest hive with no queen; a hive destroyed, its workers follow her into one', () => {
  const { room, client } = bare('SWARM', [
    hive(900_050, 4, 0, { queen: 1, bees: 2 }),
    hive(900_051, 4, 10),
    hive(900_052, -6, 0, { queen: 1, bees: 4, hp: 1 }, 'hive'),
    hive(900_053, -8, 6),
  ])
  give(client, { axe: 1 })
  client.player.health = 100_000
  client.command({ k: 'punch', id: 900_050, slot: 5 })
  run(room, [client], 3)
  for (const bee of room.bees.list()) room.mobs.monsters.damage(bee.id, 999, client.player.position, room.tick, {}, client.player.id)
  run(room, [client], 2)
  assert.deepEqual([hiveIn(room, 900_050)!.queen, hiveIn(room, 900_050)!.bees], [0, 0], 'the queen left her empty hive')
  for (let i = 0; i < 40 * TPS && hiveIn(room, 900_051)!.queen === 0; i++) run(room, [client], 1)
  assert.equal(hiveIn(room, 900_051)!.queen, 1, 'and moved into the empty one nearest her')

  // A wild hive broken: its workers come out after whoever broke it, its queen flies off.
  client.command({ k: 'punch', id: 900_052, slot: 0 })
  run(room, [client], 3)
  assert.equal(room.world.entity(900_052), undefined, 'broken')
  assert.equal(room.bees.list().filter((bee) => bee.bee.queen).length, 1)
  assert.equal(room.bees.list().filter((bee) => !bee.bee.queen && bee.target === client.player.id).length, 4)
  // Out of their reach, they calm down and follow her into the nearest empty hive (the bee box).
  client.player.position = tileMiddle(-6, -40)
  for (let i = 0; i < 60 * TPS && hiveIn(room, 900_053)!.bees < 4; i++) run(room, [client], 1)
  assert.deepEqual([hiveIn(room, 900_053)!.queen, hiveIn(room, 900_053)!.bees], [1, 4], 'the swarm moved in')
  assert.equal(room.bees.list().length, 0)
})

test('spiders live alone, spin cobwebs round themselves (no more than `most` each standing at once, however far they wander), and eat meat from a feed trough, which is how they are bred', () => {
  const { room, client } = bare('SPIDERS', [createEntity(900_061, 'feeder', 6, 0, 0, 0)])
  const def = animalDef('spider')
  const context = room.testing.mobContext()
  assert.equal(room.mobs.animals.spawnHerd(context, def, tileMiddle(10, 10).x, tileMiddle(10, 10).y), 1, 'one at a time')
  for (const spider of room.mobs.animals.list()) room.mobs.animals.remove(spider.id)
  // Cobwebs: spun now and then (here, often), on free ground round it, and never more than `most` of its own standing.
  const { most, radius } = def.life.webs!
  const spinner = room.mobs.animals.spawn(def, tileMiddle(3, 6).x, tileMiddle(3, 6).y)
  const cobwebs = (): Entity[] => {
    const found: Entity[] = []
    for (const chunk of room.world.chunkIds) for (const entity of room.world.chunk(chunk)!.entities) if (entity.kind === 'cobweb') found.push(entity)
    return found
  }
  const spinAWhile = (): void => {
    for (let i = 0; i < most * 3; i++) {
      spinner.life.nextWebAt = room.tick + 1
      run(room, [client], 2)
    }
  }
  spinAWhile()
  assert.equal(cobwebs().length, most, 'as many as it may spin')
  const near = (web: Entity): boolean =>
    Math.abs(web.x - Math.floor(spinner.x / SUB)) <= radius + 1 && Math.abs(web.y - Math.floor(spinner.y / SUB)) <= radius + 1
  assert.ok(cobwebs().every(near), 'round it')
  // Gone somewhere else (its home with it), it spins no more there while those still stand.
  spinner.x = tileMiddle(4, -10).x
  spinner.y = tileMiddle(4, -10).y
  spinner.life.home = { x: spinner.x, y: spinner.y }
  spinAWhile()
  assert.equal(cobwebs().length, most, 'none more, however far it wanders')
  assert.equal(room.mobs.animals.toSave().animals.find((animal) => animal.id === spinner.id)?.webs?.length, most, 'saved, with what it has spun')
  // One broken, it spins another, where it is now.
  room.world.removeEntity(cobwebs()[0].id)
  spinAWhile()
  assert.equal(cobwebs().length, most)
  assert.equal(cobwebs().filter(near).length, 1, 'the new one round where it is now')
  assert.ok(BUILDINGS.cobweb.natural)
  room.mobs.animals.remove(spinner.id)
  for (const web of cobwebs()) room.world.removeEntity(web.id)
  // Brought to a feed trough on a rope (so no longer keeping to its home) and fed meat from it, a pair breeds. (The
  // player off out of the way first: a spider runs from anyone near.)
  give(client, { meat: 10 })
  client.command({ k: 'put', id: 900_061, item: itemId('meat'), max: 10 })
  run(room, [client], 3)
  client.player.position = tileMiddle(0, -40)
  const pair = [
    room.mobs.animals.spawn(def, tileMiddle(3, 0).x, tileMiddle(3, 0).y, { sex: 'f' }),
    room.mobs.animals.spawn(def, tileMiddle(3, 2).x, tileMiddle(3, 2).y, { sex: 'm' }),
  ]
  for (const spider of pair) {
    spider.life.hunger = 900
    spider.life.home = undefined
  }
  for (let i = 0; i < 180 && room.mobs.animals.list().length < 3; i++) run(room, [client], TPS)
  assert.ok(
    pair.every((spider) => !spider.life.wild),
    'fed: no longer wild',
  )
  assert.equal(room.mobs.animals.list().length, 3, 'a baby')
})

test('a spider keeps to its home: carried off, it goes back there; led on a rope once, it has none from then on', () => {
  const { room, client } = bare('SPIDERHOME')
  client.player.position = tileMiddle(0, -40)
  const def = animalDef('spider')
  assert.equal(def.life.temper, 'skittish', 'it runs from players, as a deer does')
  const spider = room.mobs.animals.spawn(def, tileMiddle(8, 8).x, tileMiddle(8, 8).y)
  assert.deepEqual(spider.life.home, { x: tileMiddle(8, 8).x, y: tileMiddle(8, 8).y }, 'its home where it turned up')
  spider.x = tileMiddle(14, 8).x
  for (let i = 0; i < 30 && Math.hypot(spider.x - spider.life.home!.x, spider.y - spider.life.home!.y) > 1.5 * SUB; i++) run(room, [client], TPS)
  assert.ok(Math.hypot(spider.x - spider.life.home!.x, spider.y - spider.life.home!.y) <= 1.6 * SUB, 'back home')
  // Led on a rope: no home any more.
  client.player.position = { x: spider.x - SUB, y: spider.y }
  give(client, { rope: 1 })
  client.command({ k: 'interact', animal: spider.id, slot: 0 })
  run(room, [client], 3)
  assert.equal(spider.life.leader, client.player.id, 'on the rope')
  assert.equal(spider.life.home, undefined, 'no home')
  assert.equal(room.mobs.animals.toSave().animals.find((animal) => animal.id === spider.id)?.home, undefined, 'nor saved')
})

test('scarabs live in packs in the desert, go for a player who comes near all together, bite, and after a while roll at them in a line after a short windup; fed cactus from a feed trough, they are bred', () => {
  const def = animalDef('scarab')
  assert.deepEqual(def.life.biomes, ['desert'])
  assert.equal(def.life.temper, 'hostile')
  assert.ok(def.life.herd[0] > 1, 'in packs')
  assert.deepEqual([...def.life.foods], [itemId('cactus')])
  const roll = def.hunt!.roll!
  assert.ok(roll && roll.windup <= TPS / 2, 'a roll, with little windup')
  // (The feed trough off to the side, out of the way of the roll below.)
  const { room, client } = bare('SCARABS', [createEntity(900_071, 'feeder', 6, -3, 0, 0)])
  // A pack, a way off: left alone.
  const pack = [room.mobs.animals.spawn(def, tileMiddle(14, 0).x, tileMiddle(14, 0).y)]
  pack.push(room.mobs.animals.spawn(def, tileMiddle(17, 3).x, tileMiddle(17, 3).y))
  pack.push(room.mobs.animals.spawn(def, tileMiddle(17, -3).x, tileMiddle(17, -3).y))
  for (const scarab of pack) scarab.life.pack = pack[0].id
  run(room, [client], TPS)
  assert.ok(
    pack.every((scarab) => scarab.target === 0),
    'too far to bother them',
  )
  // Near one: they all come.
  client.player.health = 100_000
  client.player.position = { x: pack[0].x - 4 * SUB, y: pack[0].y }
  const at = { ...client.player.position }
  run(room, [client], 10)
  assert.ok(
    pack.every((scarab) => scarab.target === client.player.id),
    'the pack goes for them together',
  )
  // They chase and bite first (the pages told of each bite); then, after a while, one curls up where it is, and rolls
  // the way it faced as it started, straight through the player and on past them, hurting them once.
  const roller = pack[0]
  const bitten = client.player.health
  let bites = 0
  for (let i = 0; i < roll.chaseMax + 5 * TPS && roller.hunt.roll?.k !== 'curl'; i++) {
    client.player.position = { ...at }
    const was = pack.map((scarab) => room.mobs.animals.info(scarab).struck)
    run(room, [client], 1)
    bites += pack.filter((scarab, k) => room.mobs.animals.info(scarab).struck !== was[k]).length
  }
  assert.ok(bitten - client.player.health >= def.hunt!.damage && bites > 0, 'bitten before any roll (and the pages are told)')
  assert.equal(room.mobs.animals.info(roller).act?.k, 'curl', 'it curls up first (and the pages are told)')
  for (const other of pack.slice(1)) room.mobs.animals.remove(other.id)
  const start = { x: roller.x, y: roller.y }
  const angle = roller.hunt.roll!.angle
  // (Held on the line it aimed down, however a bite knocked them about.)
  const toPlayer = Math.hypot(client.player.position.x - start.x, client.player.position.y - start.y)
  const aimed = { x: Math.round(start.x + Math.cos(angle) * toPlayer), y: Math.round(start.y + Math.sin(angle) * toPlayer) }
  // (Out of the moment's grace a bite just before left them with.)
  client.player.graceUntil = 0
  const before = client.player.health
  for (let i = 0; i <= roll.windup && roller.hunt.roll?.k === 'curl'; i++) {
    client.player.position = { ...aimed }
    run(room, [client], 1)
  }
  assert.equal(roller.hunt.roll?.k, 'roll', 'then rolls')
  for (let i = 0; i < 2 * TPS && roller.hunt.roll?.k === 'roll'; i++) run(room, [client], 1)
  assert.equal(before - client.player.health, roll.damage, 'hurt once')
  const along = (roller.x - start.x) * Math.cos(angle) + (roller.y - start.y) * Math.sin(angle)
  const off = Math.abs(-(roller.x - start.x) * Math.sin(angle) + (roller.y - start.y) * Math.cos(angle))
  assert.ok(along > Math.min(roll.distance, toPlayer + roll.past) - SUB / 2, `on past them (${(along / SUB).toFixed(1)} tiles)`)
  assert.ok(off < SUB / 4, 'in a straight line')
  room.mobs.animals.remove(roller.id)
  // Fed cactus from a box, a pair is tamed and breeds (the player gone off, so they are after nobody).
  client.player.position = tileMiddle(0, 0)
  give(client, { cactus: 10 })
  client.command({ k: 'put', id: 900_071, item: itemId('cactus'), max: 10 })
  run(room, [client], 3)
  client.player.position = tileMiddle(0, -40)
  const pair = [
    room.mobs.animals.spawn(def, tileMiddle(3, 0).x, tileMiddle(3, 0).y, { sex: 'f' }),
    room.mobs.animals.spawn(def, tileMiddle(3, 2).x, tileMiddle(3, 2).y, { sex: 'm' }),
  ]
  for (const scarab of pair) scarab.life.hunger = 900
  for (let i = 0; i < 180 && room.mobs.animals.list().length < 3; i++) run(room, [client], TPS)
  assert.ok(
    pair.every((scarab) => !scarab.life.wild),
    'fed: no longer wild',
  )
  assert.equal(room.mobs.animals.list().length, 3, 'a baby')
})

test('a pack of scarabs does not all roll at once: each chases for a time of its own, then rolls from wherever it is', () => {
  const def = animalDef('scarab')
  const roll = def.hunt!.roll!
  assert.ok(roll.chaseMin < roll.chaseMax)
  const { room, client } = bare('SCARAB PACK')
  client.player.health = 100_000
  const at = { ...client.player.position }
  // Six round the player, all as far off: they go for them together.
  const pack = [0, 1, 2, 3, 4, 5].map((i) => room.mobs.animals.spawn(def, Math.round(at.x + Math.cos(i) * 4 * SUB), Math.round(at.y + Math.sin(i) * 4 * SUB)))
  for (const scarab of pack) scarab.life.pack = pack[0].id
  const curled = new Map<number, { tick: number; distance: number }>()
  for (let i = 0; i < roll.chaseMax + 10 * TPS && curled.size < pack.length; i++) {
    client.player.position = { ...at }
    run(room, [client], 1)
    for (const scarab of pack) {
      if (scarab.hunt.roll?.k === 'curl' && !curled.has(scarab.id))
        curled.set(scarab.id, { tick: room.tick, distance: Math.hypot(scarab.x - at.x, scarab.y - at.y) })
    }
  }
  const curls = [...curled.values()]
  assert.ok(curls.length >= 4, `most of them rolled (${curls.length})`)
  assert.ok(new Set(curls.map((curl) => curl.tick)).size >= curls.length - 1, 'each at its own time')
})

test('mummies keep tombs in the desert: slower than a player, tougher than a goblin, and hit a player by walking up to them', () => {
  const tombs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap((seed) => tombSites(terrainOf(seed)).map((tomb) => ({ seed, tomb })))
  assert.ok(tombs.length > 0, 'tombs in the desert')
  for (const { seed, tomb } of tombs) assert.equal(biomeAt(terrainOf(seed), tomb.x, tomb.y)?.key, 'desert')
  const seed = tombs[0].seed
  const room = new GameRoom('TOMBS', seed, { wildAnimals: true })
  const client = new TestClient(room, 'Wanderer')
  const tomb = tombSites(room.terrain)[0]
  client.player.position = tileMiddle(tomb.x + 20, tomb.y)
  client.player.health = 100_000
  run(room, [client], 2 * TPS)
  // (They keep round the middle of the camp, two tiles in front of the tomb.)
  const middle = tileMiddle(tomb.x, tomb.y + 2)
  const mummies = room.mobs.monsters
    .list()
    .filter((monster) => monster.def.kind === 'mummy' && Math.hypot(monster.fight.homeX - middle.x, monster.fight.homeY - middle.y) < SUB)
  const mummy_ = CAMPS.tomb.monsters.find((monster) => monster.kind === 'mummy')!
  assert.ok(mummies.length >= mummy_.min && mummies.length <= mummy_.max, `${mummies.length} mummies at the tomb`)
  // Nothing grows round a tomb: there is only the tomb itself, and its metal.
  for (const chunk of room.world.chunkIds) {
    for (const entity of room.world.chunk(chunk)!.entities) {
      if (entity.kind === 'tomb' || entity.kind === CAMPS.tomb.rocks.kind) continue
      assert.ok(Math.hypot(entity.x - tomb.x, entity.y - tomb.y) > TOMB_CLEARING, `${entity.kind} in the tomb's clearing`)
    }
  }
  assert.equal(room.world.entityAt(tomb.x, tomb.y)?.kind, 'tomb')

  const mummy = monsterDef('mummy')
  const goblin = monsterDef('goblin')
  assert.ok(mummy.speed < PLAYER_SPEED, 'slower than a player')
  assert.ok(mummy.hp > goblin.hp && mummy.armor > goblin.armor, 'tougher than a goblin')
  assert.ok(mummy.fight.attack.kind === 'melee' && goblin.fight.attack.kind === 'melee')
  assert.deepEqual(
    mummy.drops.map((drop) => getItem(drop.item).key),
    ['mummy-bandages'],
    'drops its bandages',
  )
  const { room: arena, client: visitor } = bare('MUMMY')
  const at = visitor.player.position
  const one = arena.mobs.monsters.spawn(mummy, at.x + SUB, at.y)
  arena.mobs.monsters.provoke(one.id, visitor.player.id, arena.tick)
  for (let i = 0; i < 3 * TPS && visitor.player.health === PLAYER_MAX_HEALTH; i++) run(arena, [visitor], 1)
  assert.ok(visitor.player.health < PLAYER_MAX_HEALTH, 'hit')
  assert.ok(PLAYER_MAX_HEALTH - visitor.player.health <= mummy.fight.attack.damage, 'once, for its damage')
})

test('a mummy now and then raises its arms and slams the ground in front of it, hurting whoever is near there (not one behind it)', () => {
  const def = monsterDef('mummy')
  const attack = def.fight.attack
  assert.ok(attack.kind === 'melee' && attack.slam)
  const slam = attack.slam
  const { room: arena, client: visitor } = bare('SLAM')
  const behind = new TestClient(arena, 'Behind')
  visitor.player.health = 100_000
  behind.player.health = 100_000
  const at = visitor.player.position
  const mummy = arena.mobs.monsters.spawn(def, at.x + slam.ahead, at.y)
  arena.mobs.monsters.provoke(mummy.id, visitor.player.id, arena.tick)
  for (let i = 0; i < slam.cooldown + 5 * TPS && mummy.fight.act?.k !== 'slam'; i++) {
    visitor.player.position = { ...at }
    behind.player.position = { x: mummy.x + 2 * SUB, y: mummy.y }
    run(arena, [visitor, behind], 1)
  }
  assert.equal(mummy.fight.act?.k, 'slam', 'its arms raised')
  assert.equal(arena.mobs.monsters.info(mummy).act?.k, 'slam', 'the pages are told')
  // Hit as it raises them: it carries on.
  arena.mobs.monsters.damage(mummy.id, 1, { x: mummy.x - SUB, y: mummy.y }, arena.tick, { knockback: SUB, stun: TPS }, visitor.player.id)
  assert.equal(mummy.fight.act?.k, 'slam', 'not stopped')
  const before = visitor.player.health
  const behindBefore = behind.player.health
  for (let i = 0; i <= slam.windup + 1 && mummy.fight.act?.k === 'slam'; i++) {
    visitor.player.position = { ...at }
    behind.player.position = { x: mummy.x + 2 * SUB, y: mummy.y }
    run(arena, [visitor, behind], 1)
  }
  assert.equal(before - visitor.player.health, slam.damage, 'slammed, for its damage')
  assert.equal(behind.player.health, behindBefore, 'not the one behind it')
  const struck = arena.mobs.monsters.info(mummy).struck
  assert.ok(struck !== undefined && arena.tick - struck <= 1, 'the pages are told')
})

test('a goblin runs up and hits a player close in, quickly, or throws its spear (keeping its own), a throw its chance of the time', () => {
  const attack = monsterDef('goblin').fight.attack
  assert.ok(attack.kind === 'melee' && attack.throw)
  const thrown = attack.throw
  assert.ok(attack.windup <= Math.round(0.2 * TPS), 'a quick blow, with little to warn of it')
  const { room: arena, client: visitor } = bare('GOBLIN')
  const at = visitor.player.position
  visitor.player.health = 1_000_000
  const goblin = arena.mobs.monsters.spawn(monsterDef('goblin'), at.x + SUB, at.y)
  arena.mobs.monsters.provoke(goblin.id, visitor.player.id, arena.tick)
  // Close by, over many attacks: jabs and throws, near enough its chance of throws.
  let jabs = 0
  let throws = 0
  let jabHurt = 0
  let last: number | undefined
  for (let i = 0; i < 240 * TPS; i++) {
    visitor.player.position = { ...at }
    const before = visitor.player.health
    run(arena, [visitor], 1)
    // (A blow's windup, or a throw drawn back.)
    const began = goblin.windup?.at ?? goblin.fight.act?.at
    if (began !== undefined && began !== last) {
      last = began
      if (goblin.windup) jabs++
      else if (goblin.fight.act?.k === 'throw') throws++
    }
    if (
      before > visitor.player.health &&
      goblin.fight.act === undefined &&
      goblin.windup === undefined &&
      arena.combat.inChunks(visitor.player.page.chunks, arena.tick).length === 0
    )
      jabHurt = Math.max(jabHurt, before - visitor.player.health)
  }
  assert.ok(jabs > 0 && throws > 0, `both: ${jabs} jabs, ${throws} throws`)
  const share = throws / (jabs + throws)
  assert.ok(Math.abs(share - thrown.chance) < 0.12, `a throw ${thrown.chance} of the time (${throws} of ${jabs + throws})`)
  assert.ok(jabHurt > 0 && jabHurt <= attack.damage, 'a blow hurts, once, for its damage')
  // Further off, out of reach of a blow, one picking a throw throws from there.
  const thrower = arena.mobs.monsters.spawn(monsterDef('goblin'), at.x + 5 * SUB, at.y + 3 * SUB)
  arena.mobs.monsters.remove(goblin.id)
  let threw = false
  for (let i = 0; i < 20 * TPS && !threw; i++) {
    visitor.player.position = { ...at }
    arena.mobs.monsters.provoke(thrower.id, visitor.player.id, arena.tick)
    thrower.x = at.x + 5 * SUB
    thrower.y = at.y + 3 * SUB
    thrower.fight.next = 'throw'
    run(arena, [visitor], 1)
    threw = arena.combat.inChunks(visitor.player.page.chunks, arena.tick).some(([, item]) => item === thrown.item)
  }
  assert.ok(threw, 'a spear thrown')
})

test('a goblin closes right in to hit, as a mummy does (no stab, no lunge): a hit while it winds up stops the blow', () => {
  const def = monsterDef('goblin')
  const attack = def.fight.attack
  assert.ok(attack.kind === 'melee')
  const { room: arena, client: visitor } = bare('GOBBLOW')
  visitor.player.health = 100_000
  const at = visitor.player.position
  const goblin = arena.mobs.monsters.spawn(def, at.x + 4 * SUB, at.y)
  arena.mobs.monsters.provoke(goblin.id, visitor.player.id, arena.tick)
  // It runs up (picking a blow each time, here).
  for (let i = 0; i < 5 * TPS && !goblin.windup; i++) {
    goblin.fight.next = 'jab'
    visitor.player.position = { ...at }
    run(arena, [visitor], 1)
  }
  assert.ok(goblin.windup, 'winding up a blow')
  assert.ok(Math.hypot(goblin.x - at.x, goblin.y - at.y) <= def.halfSize + PLAYER_HALF_SIZE + attack.reach + 1, 'from right beside them')
  // Hit as it winds up: stopped, and no blow comes.
  const before = visitor.player.health
  arena.mobs.monsters.damage(goblin.id, 1, { x: goblin.x + SUB, y: goblin.y }, arena.tick, { knockback: SUB, stun: TPS }, visitor.player.id)
  assert.equal(goblin.windup, undefined, 'stopped')
  for (let i = 0; i < attack.windup + 2; i++) {
    visitor.player.position = { ...at }
    run(arena, [visitor], 1)
  }
  assert.equal(visitor.player.health, before, 'no blow')
})

test('creatures of a kind heaped together push each other apart a little (by their unclump)', () => {
  const { room, client } = bare('UNCLUMP')
  client.player.position = tileMiddle(0, -40)
  const at = tileMiddle(6, 6)
  const spread = (list: Array<{ x: number; y: number }>): number => {
    let least = Number.POSITIVE_INFINITY
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) least = Math.min(least, Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y))
    return least
  }
  // Four goblins on one spot, after nobody.
  const goblins = [0, 1, 2, 3].map(() => room.mobs.monsters.spawn(monsterDef('goblin'), at.x, at.y))
  for (const goblin of goblins) goblin.fight.patrol = undefined
  assert.ok(monsterDef('goblin').unclump > 0)
  run(room, [client], 2 * TPS)
  assert.ok(spread(goblins) > SUB / 4, `goblins spread apart (${(spread(goblins) / SUB).toFixed(2)} tiles)`)
  // Wolves too (an animal), but only a little: no further apart than a body's length or so.
  const wolves = [0, 1, 2].map(() => room.mobs.animals.spawn(animalDef('wolf'), at.x, at.y + 10 * SUB))
  client.player.position = tileMiddle(6, 10)
  run(room, [client], 2)
  client.player.position = tileMiddle(0, -40)
  for (const wolf of wolves) {
    wolf.x = at.x
    wolf.y = at.y + 10 * SUB
  }
  const before = spread(wolves)
  room.mobs.animals.list().forEach((wolf) => (wolf.life.decideAt = room.tick + 10 * TPS))
  run(room, [client], 2)
  assert.ok(before === 0 && spread(wolves) > 0, 'wolves begin to spread apart')
})

test('a goblin shaman lobs a hex up and over at a player, which bursts where it lands, later the further it goes (but never at once)', () => {
  const hex = monsterDef('goblin-shaman').fight.attack
  assert.ok(hex.kind === 'lob')
  const { room: arena, client: visitor } = bare('SHAMAN')
  const at = visitor.player.position
  const shaman = arena.mobs.monsters.spawn(monsterDef('goblin-shaman'), at.x + 5 * SUB, at.y)
  arena.mobs.monsters.provoke(shaman.id, visitor.player.id, arena.tick)
  let lobbedAt: number | undefined
  let high = 0
  for (let i = 0; i < 6 * TPS && visitor.player.health === PLAYER_MAX_HEALTH; i++) {
    visitor.player.position = { ...at }
    run(arena, [visitor], 1)
    const flying = arena.combat.inChunks(visitor.player.page.chunks, arena.tick).find(([, item, , , stopped]) => item === hex.item && stopped === 0)
    if (flying && lobbedAt === undefined) lobbedAt = arena.tick
    if (flying) high = Math.max(high, flying[5] ?? 0)
  }
  assert.ok(lobbedAt !== undefined, 'a hex lobbed')
  assert.ok(high > hex.peak / 2, 'up and over')
  assert.ok(visitor.player.health < PLAYER_MAX_HEALTH, 'it bursts where they stand')
  const flight = arena.tick - lobbedAt!
  assert.ok(flight >= hex.base + Math.floor((4 * SUB) / hex.speed), `it takes its time coming down (${flight} ticks)`)
})
