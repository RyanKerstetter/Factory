import assert from 'node:assert/strict'
import test from 'node:test'
import { ABOARD_ZOOM, DEFAULT_ZOOM, Zoom } from '../app/client/src/camera.ts'

test('the view draws back aboard a sailboat, and comes in again ashore', () => {
  const zoom = new Zoom()
  let now = performance.now()
  const after = (sailing: boolean): number => {
    for (let i = 0; i < 300; i++) zoom.ease((now += 16), sailing)
    return zoom.drawn
  }
  assert.equal(after(false), DEFAULT_ZOOM)
  assert.ok(Math.abs(after(true) - DEFAULT_ZOOM * ABOARD_ZOOM) < 1e-9)
  assert.ok(Math.abs(after(false) - DEFAULT_ZOOM) < 1e-9)
})
