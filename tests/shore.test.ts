// The water's edge (see shore.ts): what is painted as sand can be walked on, and what is painted as water cannot.
import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  CHUNK_SIZE,
  floorDiv,
  inWater,
  isSeaAt,
  isShoreAt,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_UP,
  moveBox,
  overlapsSolid,
  WALK_SPEED,
  pushOut,
  solidIn,
  stepPlayer,
  SUB,
  terrainOf,
  tileMiddle,
  tileOfUnits,
  waterAt,
  wetAt,
  type PlayerPosition,
} from '@factory/shared'
import { groundChunk } from '../app/client/src/render3d/ground-colors.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../app/client/src/render3d/ground-textures.ts'
import { run, TestClient } from './helpers.ts'

const room = new GameRoom('SHORE', 11, { wildAnimals: false, plants: false })
const { terrain } = room
const solid = solidIn(room.world, () => terrain)
const forest = terrain.sites[0]
// Places on dry land a couple of tiles in from the coast, all round the first island.
const inland: PlayerPosition[] = []
for (let i = 0; i < 48; i++) {
  const angle = (i / 48) * Math.PI * 2
  let out = 0
  const at = (r: number): [number, number] => [Math.floor(forest.x + Math.cos(angle) * r), Math.floor(forest.y + Math.sin(angle) * r)]
  while (!isSeaAt(terrain, ...at(out))) out += 0.5
  const spot = tileMiddle(...at(out - 3))
  if (!overlapsSolid(spot, solid)) inland.push(spot)
}
const KEYS = [KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_UP | KEY_LEFT, KEY_UP | KEY_RIGHT, KEY_DOWN | KEY_LEFT, KEY_DOWN | KEY_RIGHT]

test('the ground is painted as water where it is wet, and as land where it is dry', () => {
  const [cx, cy] = [floorDiv(tileOfUnits(inland[0].x), CHUNK_SIZE), floorDiv(tileOfUnits(inland[0].y), CHUNK_SIZE)]
  const { pixels, size } = groundChunk(terrain, cx, cy)
  let looked = 0
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = ((cx * CHUNK_SIZE * TILE + px + 0.5) * SUB) / TILE
      const y = ((cy * CHUNK_SIZE * TILE + py + 0.5) * SUB) / TILE
      const wet = wetAt(terrain, x, y)
      // (Within a pixel of the line it is broken up.)
      if (!isShoreAt(terrain, tileOfUnits(x), tileOfUnits(y)) || Math.abs(wet) < 0.05 || Math.abs(wet) > 0.2) continue
      looked++
      const i = (py * size + px) * 4
      assert.equal(pixels[i + 2] > pixels[i] * 0.75, wet > 0, `${px},${py}: ${pixels.slice(i, i + 3)}, wet ${wet}`)
    }
  }
  assert.ok(looked > 500, `${looked} pixels by the shore`)
})

test('a player walking at the sea from anywhere stops at its edge, dry, sliding along it without a jump or a snag', () => {
  let out = 0
  let stopped = 0
  for (const from of inland) {
    for (const keys of KEYS) {
      let at = from
      for (let tick = 0; tick < 80; tick++) {
        const next = stepPlayer(at, keys, solid)
        const moved = Math.hypot(next.x - at.x, next.y - at.y)
        assert.ok(!inWater(next, solid) && wetAt(terrain, next.x, next.y) < 0, `in the water at ${next.x},${next.y}`)
        assert.ok(moved <= WALK_SPEED + 3, `a step of ${moved}`)
        if (moved === 0) {
          // It stands only where the water is right in front of it.
          stopped++
          const near = [...Array(16).keys()].some((i) => wetAt(terrain, at.x + Math.cos((i * Math.PI) / 8) * 50, at.y + Math.sin((i * Math.PI) / 8) * 50) > 0)
          assert.ok(near, `stopped with no water by it, at ${at.x},${at.y}`)
          break
        }
        at = next
      }
      if (waterAt(terrain, tileOfUnits(at.x), tileOfUnits(at.y))) out++
    }
  }
  assert.ok(stopped > 50 && out > 50, `${stopped} stopped, ${out} of them out on the sand past the last tile of land`)
})

test('whatever walks stops there too, however big, and what is left in the water is put on the shore', () => {
  for (const from of inland) {
    for (const half of [40, 77, 150]) {
      for (const [dx, dy] of [
        [30, 0],
        [-30, 10],
        [5, 30],
        [-10, -30],
      ]) {
        let at = pushOut(from, solid, half)
        for (let tick = 0; tick < 60; tick++) at = moveBox(at, dx, dy, half, solid)
        assert.ok(!inWater(at, solid, half), `${half} at ${at.x},${at.y}`)
      }
    }
    let edge = from
    while (wetAt(terrain, edge.x, edge.y) <= 0) edge = { x: edge.x + Math.sign(edge.x - forest.x * SUB) * 8, y: edge.y }
    assert.ok(!overlapsSolid(pushOut(edge, solid), solid), `out of the water at ${edge.x},${edge.y}`)
  }
})

test('a player who leaves standing out on the sand comes back there', () => {
  let at: PlayerPosition | undefined
  for (const from of inland) {
    for (const keys of KEYS) {
      let spot = from
      for (let tick = 0; tick < 60; tick++) spot = stepPlayer(spot, keys, solid)
      if (waterAt(terrain, tileOfUnits(spot.x), tileOfUnits(spot.y))) at = spot
    }
  }
  assert.ok(at)
  const client = new TestClient(room, 'Walker')
  run(room, [client], 3)
  client.player.position = { ...at }
  run(room, [client], 3)
  assert.deepEqual(client.player.position, at, 'left where they stand')
  room.leave(client.player)
  const back = new TestClient(room, 'Walker')
  run(room, [back], 2)
  assert.deepEqual(back.player.position, at)
})

test('the shore is the same worked out again in another world of the same seed', () => {
  const again = terrainOf(11)
  for (const { x, y } of inland) assert.equal(wetAt(again, x + 300, y), wetAt(terrain, x + 300, y))
})
