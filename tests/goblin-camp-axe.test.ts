import assert from 'node:assert/strict'
import test from 'node:test'
import { BUILDINGS, resourceDamage, WEAPONS, type BuildingKind } from '@factory/shared'

test("the goblins' camps and the tombs only come down to the building hammer, a hit a swing: no axe or pickaxe touches them; the skeletons' statue only to a pickaxe", () => {
  const hand = WEAPONS.get('hand')!
  const pickaxe = WEAPONS.get('pickaxe')!
  assert.equal(resourceDamage('skeleton-camp', pickaxe, 'pickaxe'), pickaxe.harvest, 'the statue: a pickaxe')
  assert.equal(resourceDamage('skeleton-camp', WEAPONS.get('bronze-pickaxe')!, 'pickaxe'), WEAPONS.get('bronze-pickaxe')!.harvest, 'and a bronze one')
  assert.equal(resourceDamage('skeleton-camp', hand, 'building-hammer'), 0, 'the statue: not the hammer')
  assert.equal(resourceDamage('skeleton-camp', WEAPONS.get('axe')!, 'axe'), 0, 'nor an axe')
  for (const camp of ['goblin-camp', 'tomb'] as const) {
    assert.equal(resourceDamage(camp, hand, 'building-hammer'), 1, `${camp}: the hammer`)
    for (const key of ['axe', 'bronze-axe', 'pickaxe', 'bronze-pickaxe'] as const) {
      assert.equal(resourceDamage(camp, WEAPONS.get(key)!, key.endsWith('axe') && !key.endsWith('pickaxe') ? 'axe' : 'pickaxe'), 0, `${camp}: not a ${key}`)
    }
  }
  assert.ok(resourceDamage('rock', WEAPONS.get('pickaxe')!, 'pickaxe') > 0, 'a rock still to any pickaxe')
  assert.ok(resourceDamage('tree', WEAPONS.get('axe')!, 'axe') > 0, 'a tree still to any axe')
})

test("what goes at a single hit (its break rule `pops`) is what keeps no hits of its own (its `hits` 'one'), and every rule that turns a hit away says why", () => {
  for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
    const rule = BUILDINGS[kind].breaks
    if (!rule) continue
    assert.equal(BUILDINGS[kind].hits === 'one', rule.pops === true, `${kind}: pops and one hit agree`)
    if (rule.by !== 'any' && !rule.pops && kind !== 'tree') assert.ok(rule.refuse, `${kind}: says what it takes`)
  }
})
