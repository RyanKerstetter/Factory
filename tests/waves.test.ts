import assert from 'node:assert/strict'
import { test } from 'node:test'
import { biomeSiteAt, CHUNK_SIZE, terrainOf } from '@factory/shared'
import { landDistance, WAVES_REACH } from '../app/client/src/render3d/waves.ts'

const terrain = terrainOf(11)
const SIDE = CHUNK_SIZE + 1
const onLand = (x: number, y: number): boolean => biomeSiteAt(terrain, x, y) !== undefined
// The top left tile of the chunk `chunks` further west than the one at the first island's west coast.
const site = terrain.sites[0]
let coast = site.x
while (onLand(coast, site.y)) coast--
const top = Math.floor(site.y / CHUNK_SIZE) * CHUNK_SIZE
const leftOf = (chunks: number): number => (Math.floor(coast / CHUNK_SIZE) - chunks) * CHUNK_SIZE

test('how far the waves have to roll in to land is as the crow flies, and nothing where they touch it', () => {
  const left = leftOf(0)
  const distance = landDistance(terrain, left, top)
  assert.ok(distance)
  for (let y = 0; y <= CHUNK_SIZE; y += 4) {
    for (let x = 0; x <= CHUNK_SIZE; x += 4) {
      let nearest = WAVES_REACH
      for (let ty = -WAVES_REACH - 1; ty <= WAVES_REACH; ty++) {
        for (let tx = -WAVES_REACH - 1; tx <= WAVES_REACH; tx++) {
          if (!onLand(left + x + tx, top + y + ty)) continue
          nearest = Math.min(nearest, Math.hypot(tx > 0 ? tx : Math.min(0, tx + 1), ty > 0 ? ty : Math.min(0, ty + 1)))
        }
      }
      assert.ok(Math.abs(distance[y * SIDE + x] - nearest) < 0.001, `${x},${y}: ${distance[y * SIDE + x]}, not ${nearest}`)
    }
  }
})

test('chunks side by side agree how far their shared corners are from land, so no wave breaks off between them', () => {
  const [west, east] = [landDistance(terrain, leftOf(1), top), landDistance(terrain, leftOf(0), top)]
  assert.ok(west && east)
  for (let y = 0; y < SIDE; y++) assert.equal(west[y * SIDE + CHUNK_SIZE], east[y * SIDE])
})

test('no waves roll in far out at sea', () => {
  assert.equal(landDistance(terrain, terrain.reach.left - 10 * CHUNK_SIZE, top), undefined)
})
