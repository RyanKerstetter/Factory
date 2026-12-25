import assert from 'node:assert/strict'
import test from 'node:test'
import { BASE_PALETTE, ITEMS, METAL_PALETTES, recolorPixels } from '@factory/shared'

test('each metal has a colour for every part of the base palette', () => {
  for (const [name, palette] of METAL_PALETTES) assert.deepEqual([...palette.keys()].sort(), [...BASE_PALETTE.keys()].sort(), name)
})

test('painting a base picture swaps exactly the base colours for a metal’s, leaving the outline and see-through pixels', () => {
  const [role, base] = [...BASE_PALETTE][0]
  const [metal, palette] = [...METAL_PALETTES][0]
  const outline = [5, 4, 17, 255]
  const pixels = new Uint8ClampedArray([
    (base >> 16) & 255,
    (base >> 8) & 255,
    base & 255,
    255,
    ...outline,
    (base >> 16) & 255,
    (base >> 8) & 255,
    base & 255,
    0,
  ])
  recolorPixels(pixels, metal)
  const into = palette.get(role)!
  assert.deepEqual([...pixels.slice(0, 4)], [(into >> 16) & 255, (into >> 8) & 255, into & 255, 255])
  assert.deepEqual([...pixels.slice(4, 8)], outline, 'not a base colour: left alone')
  assert.deepEqual([...pixels.slice(8, 12)], [(base >> 16) & 255, (base >> 8) & 255, base & 255, 0], 'see-through: left alone')
})

test('the ingots and the gears are painted from base pictures, one for each metal', () => {
  for (const shape of ['ingot', 'gear']) {
    const items = ITEMS.filter((item) => item.icon === `icons/materials/metals/${shape}.png`)
    assert.deepEqual(items.map((item) => item.metal).sort(), [...METAL_PALETTES.keys()].sort(), shape)
  }
})
