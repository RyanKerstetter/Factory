import assert from 'node:assert/strict'
import test from 'node:test'
import { getItem, itemId, STATION_RECIPES, WEAPONS } from '../packages/shared/src/index.ts'

test('fist wraps are made from mummy bandages at the workbench, and punch: a bigger reach than fists, stepping in', () => {
  const recipe = STATION_RECIPES.workbench.find((one) => one.output === itemId('fist-wraps'))!
  assert.deepEqual(recipe.inputs.map(([item]) => item), [itemId('mummy-bandages')])
  assert.equal(getItem(itemId('fist-wraps')).category, 'weapon')
  const wraps = WEAPONS.get('fist-wraps')!
  const hand = WEAPONS.get('hand')!
  assert.equal(wraps.basic, 'jab', 'a punch')
  assert.ok(wraps.range > hand.range && wraps.width > hand.width, 'a bigger one')
  assert.ok(wraps.lunge > 0, 'it steps in')
})
