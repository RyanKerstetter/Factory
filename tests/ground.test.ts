import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  campRockAt,
  createEntity,
  FactoryWorld,
  tileKey,
  CHUNK_SIZE,
  DUNGEON_ORIGIN,
  DUNGEON_SPACING,
  dungeonKindAt,
  dungeonPartAt,
  floorDiv,
  grownCamps,
  isFoggedAt,
  isSeaAt,
  terrainOf,
  type BiomeSite,
} from '@factory/shared'
import { BACK_HEIGHT, faceStrip, WALL_HEIGHT, WALL_SPIKES, wallFaces, wallTopAt } from '../app/client/src/render3d/dungeon-walls.ts'
import { OreGround } from '../app/client/src/game/buildings/ore-ground.ts'
import { groundChunk } from '../app/client/src/render3d/ground-colors.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../app/client/src/render3d/ground-textures.ts'

const terrain = terrainOf(11)
type Pixel = { r: number; g: number; b: number }
const pixelOf = ({ pixels, size }: { pixels: Uint8ClampedArray; size: number }, px: number, py: number): Pixel => {
  const i = (py * size + px) * 4
  return { r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] }
}
// The chunk at a site's coast, straight west of its middle.
const coastOf = (site: BiomeSite): { cx: number; cy: number } => {
  let x = site.x
  while (!isSeaAt(terrain, x, site.y)) x--
  return { cx: floorDiv(x, CHUNK_SIZE), cy: floorDiv(site.y, CHUNK_SIZE) }
}
const site = (key: string): BiomeSite => terrain.sites.find(({ biome }) => biome.key === key)!

test('however the edges of the ground wander, the middle of every tile is painted as what it is', () => {
  const { cx, cy } = coastOf(site('forest'))
  const ground = groundChunk(terrain, cx, cy)
  let land = 0
  let sea = 0
  for (let y = 0; y < CHUNK_SIZE; y++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const { r, g, b } = pixelOf(ground, x * TILE + TILE / 2, y * TILE + TILE / 2)
      if (isSeaAt(terrain, cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y)) {
        sea++
        assert.ok(b > r, `the sea at ${x},${y} is ${r},${g},${b}`)
      } else {
        land++
        assert.ok(Math.max(r, g) > b, `the land at ${x},${y} is ${r},${g},${b}`)
      }
    }
  }
  assert.ok(land > 50 && sea > 50)
})

test("the ground is stony under a goblins' camp's ore, and grass away from it", () => {
  const camp = grownCamps(terrain).find(({ kind }) => kind === 'goblin-camp')!
  const [cx, cy] = [floorDiv(camp.x, CHUNK_SIZE), floorDiv(camp.y, CHUNK_SIZE)]
  const ground = groundChunk(terrain, cx, cy)
  let stony = 0
  for (let y = 0; y < CHUNK_SIZE; y++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const [wx, wy] = [cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y]
      const { r, g, b } = pixelOf(ground, x * TILE + TILE / 2, y * TILE + TILE / 2)
      if (campRockAt(terrain, wx, wy)) {
        stony++
        assert.ok(b >= r, `stone at ${wx},${wy}: ${r},${g},${b}`)
      }
    }
  }
  assert.ok(stony > 0)
  const { r, g, b } = pixelOf(ground, (camp.x - cx * CHUNK_SIZE) * TILE + TILE / 2, (camp.y - cy * CHUNK_SIZE) * TILE + TILE / 2)
  assert.ok(g > r && g > b, `grass under the camp's middle: ${r},${g},${b}`)
})

test('ore put down away from the camps that grew has stone under it too', () => {
  const camp = grownCamps(terrain).find(({ kind }) => kind === 'goblin-camp')!
  const [cx, cy] = [floorDiv(camp.x, CHUNK_SIZE), floorDiv(camp.y, CHUNK_SIZE)]
  const [px, py] = [(camp.x - cx * CHUNK_SIZE) * TILE + TILE / 2, (camp.y - cy * CHUNK_SIZE) * TILE + TILE / 2]
  const world = new FactoryWorld()
  const ores = new OreGround()
  const none = ores.tiles(world, terrain)
  assert.equal(none.size, 0)
  world.addEntity(createEntity(1, 'tin-rock', camp.x, camp.y, 0))
  const some = ores.tiles(world, terrain)
  assert.deepEqual([...some], [tileKey(camp.x, camp.y)])
  assert.equal(ores.tiles(world, terrain), some, 'the same set until something changes')
  const { r, b } = pixelOf(groundChunk(terrain, cx, cy, false, some), px, py)
  assert.ok(b >= r, 'stone under it')
  world.removeEntity(1)
  assert.equal(ores.tiles(world, terrain).size, 0)
})

test('the ground is painted the same every time', () => {
  const { cx, cy } = coastOf(site('mountain'))
  assert.deepEqual(groundChunk(terrain, cx, cy).pixels, groundChunk(terrain, cx, cy).pixels)
})

test('nothing of an island under its fog shows in the ground under it', () => {
  const { cx, cy } = coastOf(site('meadow'))
  const ground = groundChunk(terrain, cx, cy, true)
  let fogged = 0
  for (let y = 0; y < CHUNK_SIZE; y++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      if (!isFoggedAt(terrain, cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y)) continue
      fogged++
      for (let py = 0; py < TILE; py++) {
        for (let px = 0; px < TILE; px++) {
          const { r, g, b } = pixelOf(ground, x * TILE + px, y * TILE + py)
          assert.ok(r > 180 && Math.max(r, g, b) - Math.min(r, g, b) < 25, `${x},${y} is ${r},${g},${b}`)
        }
      }
    }
  }
  assert.ok(fogged > 50)
})

// A chunk of a dungeon (`along`: how many slots east of the first) with floor, wall and rock in it.
const inDungeon = (along: number): { cx: number; cy: number } => {
  for (let y = 0; y < DUNGEON_SPACING; y += CHUNK_SIZE) {
    for (let x = 0; x < DUNGEON_SPACING; x += CHUNK_SIZE) {
      const [cx, cy] = [floorDiv(DUNGEON_ORIGIN.x + along * DUNGEON_SPACING + x, CHUNK_SIZE), floorDiv(DUNGEON_ORIGIN.y + y, CHUNK_SIZE)]
      const parts = new Set<string | undefined>()
      for (let i = 0; i < CHUNK_SIZE ** 2; i++) parts.add(dungeonPartAt(cx * CHUNK_SIZE + (i % CHUNK_SIZE), cy * CHUNK_SIZE + Math.floor(i / CHUNK_SIZE)))
      if (['floor', 'wall', 'void'].every((part) => parts.has(part))) return { cx, cy }
    }
  }
  throw new Error('no such chunk')
}
const brightness = ({ r, g, b }: Pixel): number => r + g + b

for (const [look, along] of [
  ['crypt', 0],
  ['pyramid', 3],
] as const) {
  test(`the ${look}'s walls are painted as cut stone and rock, not one plain colour, their edge by the floor always showing, and dark deep in the rock`, () => {
    const { cx, cy } = inDungeon(along)
    const [left, top] = [cx * CHUNK_SIZE, cy * CHUNK_SIZE]
    assert.equal(dungeonKindAt(left + 16, top + 16), look)
    const ground = groundChunk(terrain, cx, cy)
    let walls = 0
    let deep = 0
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const part = dungeonPartAt(left + x, top + y)
        const near = (dx: number, dy: number): string | undefined => dungeonPartAt(left + x + dx, top + y + dy)
        const pixels = Array.from({ length: TILE * TILE }, (_, i) => pixelOf(ground, x * TILE + (i % TILE), y * TILE + Math.floor(i / TILE)))
        const colors = new Set(pixels.map(({ r, g, b }) => (r << 16) | (g << 8) | b)).size
        if (part === 'wall') {
          walls++
          assert.ok(colors >= 4, `${x},${y} has ${colors} colours`)
          // Its last row of pixels before the floor south of it is lighter, all told, than the groove behind its edge.
          if (near(0, 1) !== 'floor' || [-1, 1].some((dx) => near(dx, 0) !== 'wall' || near(dx, 1) !== 'floor')) continue
          const row = (up: number): number => pixels.slice((TILE - 1 - up) * TILE, (TILE - up) * TILE).reduce((sum, pixel) => sum + brightness(pixel), 0)
          assert.ok(row(0) > row(5) * 1.2, `${x},${y}: its lip is lit`)
        } else if (part === 'void' && [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => near(dx, dy) === 'void'))) {
          deep++
          assert.equal(colors, 1)
          assert.ok(brightness(pixels[0]) < 70, 'dark')
        }
      }
    }
    assert.ok(walls > 5 && deep > 5)
  })

  test(`the ${look}'s walls have a face towards every floor beside them, looking out over it, as high as they stand`, () => {
    const { cx, cy } = inDungeon(along)
    const [left, top] = [cx * CHUNK_SIZE, cy * CHUNK_SIZE]
    const isFloor = (x: number, y: number): boolean => dungeonPartAt(x, y) === 'floor'
    const mesh = wallFaces(left, top, (x, y) => (isFloor(x, y) ? undefined : dungeonKindAt(x, y)), isFloor)!
    const [position, normal, uv] = (['position', 'normal', 'uv'] as const).map((name) => mesh.geometry.getAttribute(name))
    let sides = 0
    for (let i = 0; i < CHUNK_SIZE ** 2; i++) {
      const [x, y] = [left + (i % CHUNK_SIZE), top + Math.floor(i / CHUNK_SIZE)]
      if (!isFloor(x, y))
        for (const [dx, dy] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ])
          if (isFloor(x + dx, y + dy)) sides++
    }
    assert.equal(position.count, sides * 6)
    for (let v = 0; v < position.count; v += 6) {
      const corners = [0, 1, 2, 5].map((k) => [position.getX(v + k), position.getY(v + k), position.getZ(v + k)])
      const [mx, my] = [0, 2].map((axis) => corners.reduce((sum, corner) => sum + corner[axis], 0) / 4)
      const heights = [...new Set(corners.map(([, high]) => high))].sort((a, b) => a - b)
      // (All of it from the floor up, one a tile thick as high as any other, so none steps where they meet.)
      assert.deepEqual(heights, [0, WALL_HEIGHT])
      assert.ok(isFloor(Math.floor(mx + normal.getX(v) * 0.5), Math.floor(my + normal.getZ(v) * 0.5)), 'floor before it')
      assert.ok(!isFloor(Math.floor(mx - normal.getX(v) * 0.5), Math.floor(my - normal.getZ(v) * 0.5)), 'its wall behind it')
      // A tile of its strip to a tile of wall.
      assert.ok(Math.abs(Math.abs(uv.getX(v + 2) - uv.getX(v)) - 1 / 16) < 1e-6)
    }
  })

  test(`the faces of the ${look}'s walls are painted, and a trapped one has its holes where the spikes come out`, () => {
    const plain = faceStrip(look, false)
    const trapped = faceStrip(look, true)
    const width = 16 * TILE
    const rows = plain.length / width
    assert.ok(new Set(plain).size >= 7)
    for (let tile = 0; tile < 16; tile++) {
      for (const [side, height] of WALL_SPIKES) {
        const x = Math.floor((tile + 0.5 + side) * TILE)
        const y = (1 - height / WALL_HEIGHT) * rows
        const dark = [Math.floor(y), Math.ceil(y)].some((row) => {
          const color = trapped[row * width + x]
          return (color & 255) + ((color >> 8) & 255) + ((color >> 16) & 255) < 70
        })
        assert.ok(dark, `tile ${tile}, ${side},${height}`)
      }
    }
  })
}

test('a wall is its whole height over the floor before it, and low where it stands between the view and a floor', () => {
  const rows = ['.....', '#####', '#####', '#####', '#####', '.....', '..#..', '.....']
  const isFloor = (x: number, y: number): boolean => rows[y]?.[Math.max(0, Math.min(4, x))] === '.'
  assert.equal(wallTopAt(2, 5, isFloor), WALL_HEIGHT)
  assert.equal(wallTopAt(2, 1, isFloor), BACK_HEIGHT)
  // It never goes down on the way from the one to the other.
  const up = [1, 2, 3, 4, 5].map((edge) => wallTopAt(2, edge, isFloor))
  assert.deepEqual(
    up,
    [...up].sort((a, b) => a - b),
  )
  // One only a tile thick is as high as the rest.
  assert.equal(wallTopAt(2, 7, isFloor), WALL_HEIGHT)
})
