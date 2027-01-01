import assert from 'node:assert/strict'
import { test } from 'node:test'
import { biomeSiteAt, CHUNK_SIZE, SUB, terrainOf, wetAt } from '@factory/shared'
import { landDistance, WAVES_REACH } from '../app/client/src/render3d/shoreline.ts'

const terrain = terrainOf(11)
const SIDE = CHUNK_SIZE + 1
const onLand = (x: number, y: number): boolean => biomeSiteAt(terrain, x, y) !== undefined
// The top left tile of the chunk `chunks` further west than the one at the first island's west coast.
const site = terrain.sites[0]
let coast = site.x
while (onLand(coast, site.y)) coast--
const top = Math.floor(site.y / CHUNK_SIZE) * CHUNK_SIZE
const leftOf = (chunks: number): number => (Math.floor(coast / CHUNK_SIZE) - chunks) * CHUNK_SIZE
const wet = (x: number, y: number): boolean => wetAt(terrain, x * SUB, y * SUB) > 0

test('the waves roll in to the edge of the water as it is painted, not to its tiles', () => {
  const left = leftOf(0)
  const distance = landDistance(terrain, left, top)
  assert.ok(distance)
  let edges = 0
  for (let y = 0; y < CHUNK_SIZE; y++) {
    let was = wet(left, top + y)
    for (let i = 1; i < CHUNK_SIZE * 16; i++) {
      const x = i / 16
      const is = wet(left + x, top + y)
      if (is !== was && !(onLand(Math.floor(left + x), top + y) && onLand(Math.floor(left + x) - 1, top + y))) {
        edges++
        assert.ok(Math.abs(distance.at(x, y)) < 0.12, `${distance.at(x, y)} tiles off where the water ends at ${x},${y}`)
      }
      was = is
    }
  }
  assert.ok(edges > 10, `${edges} edges`)
})

test('out at sea they roll in as the crow flies', () => {
  const left = leftOf(1)
  const distance = landDistance(terrain, left, top)
  assert.ok(distance)
  for (let y = 0; y <= CHUNK_SIZE; y += 8) {
    for (let x = 0; x <= CHUNK_SIZE; x += 8) {
      let nearest = WAVES_REACH
      for (let ty = -WAVES_REACH - 1; ty <= WAVES_REACH; ty++) {
        for (let tx = -WAVES_REACH - 1; tx <= WAVES_REACH; tx++) {
          if (!onLand(left + x + tx, top + y + ty)) continue
          nearest = Math.min(nearest, Math.hypot(tx > 0 ? tx : Math.min(0, tx + 1), ty > 0 ? ty : Math.min(0, ty + 1)))
        }
      }
      // (The water's edge is out over the first tile of it.)
      const off = distance.corners[y * SIDE + x] - nearest
      assert.ok(off <= 0.3 && off >= -0.7, `${x},${y}: ${distance.corners[y * SIDE + x]}, with land ${nearest} off`)
    }
  }
})

test('chunks side by side agree how far their shared corners are from land, so no wave breaks off between them', () => {
  const [west, east] = [landDistance(terrain, leftOf(1), top), landDistance(terrain, leftOf(0), top)]
  assert.ok(west && east)
  for (let y = 0; y < SIDE; y++) assert.ok(Math.abs(west.corners[y * SIDE + CHUNK_SIZE] - east.corners[y * SIDE]) < 0.001)
})

test('no waves roll in far out at sea', () => {
  assert.equal(landDistance(terrain, terrain.reach.left - 10 * CHUNK_SIZE, top), undefined)
})

test('however far up on the land a point is, no wave reaches it', () => {
  const left = leftOf(0)
  const distance = landDistance(terrain, left, top)
  assert.ok(distance)
  for (let y = 0; y < CHUNK_SIZE; y++) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      if (![-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => onLand(left + x + dx, top + y + dy)))) continue
      assert.ok(distance.at(x + 0.5, y + 0.5) < 0, `${x},${y}`)
    }
  }
})
