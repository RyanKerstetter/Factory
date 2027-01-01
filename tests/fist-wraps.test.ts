import assert from 'node:assert/strict'
import test from 'node:test'
import { getItem, itemId, STATION_RECIPES, WEAPONS } from '@factory/shared'

test('fist wraps are made at the oak workbench, and punch: a bigger reach than fists, stepping in', () => {
  assert.ok(STATION_RECIPES['oak-workbench'].some((one) => one.output === itemId('fist-wraps')))
  assert.equal(getItem(itemId('fist-wraps')).category, 'weapon')
  const wraps = WEAPONS.get('fist-wraps')!
  const hand = WEAPONS.get('hand')!
  assert.equal(wraps.style, 'jab', 'a punch')
  assert.ok(wraps.range > hand.range && wraps.width > hand.width, 'a bigger one')
  assert.ok(wraps.lunge > 0, 'it steps in')
})
