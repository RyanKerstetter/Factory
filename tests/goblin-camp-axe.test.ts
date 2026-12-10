import assert from 'node:assert/strict'
import test from 'node:test'
import { resourceDamage, WEAPONS } from '../packages/shared/src/index.ts'

test('the camps only come down to the building hammer, a hit a swing: no axe or pickaxe touches them', () => {
  const hand = WEAPONS.get('hand')!
  for (const camp of ['skeleton-camp', 'goblin-camp', 'tomb'] as const) {
    assert.equal(resourceDamage(camp, hand, 'building-hammer'), 1, `${camp}: the hammer`)
    for (const key of ['axe', 'bronze-axe', 'pickaxe', 'bronze-pickaxe'] as const) {
      assert.equal(resourceDamage(camp, WEAPONS.get(key)!, key.endsWith('axe') && !key.endsWith('pickaxe') ? 'axe' : 'pickaxe'), 0, `${camp}: not a ${key}`)
    }
  }
  assert.ok(resourceDamage('rock', WEAPONS.get('pickaxe')!, 'pickaxe') > 0, 'a rock still to any pickaxe')
  assert.ok(resourceDamage('tree', WEAPONS.get('axe')!, 'axe') > 0, 'a tree still to any axe')
})
