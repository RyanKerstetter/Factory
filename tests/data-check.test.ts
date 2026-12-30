import assert from 'node:assert/strict'
import test from 'node:test'
import { failIn, flagField } from '../app/shared/src/core/data-check.ts'

test('a field that is true or false: what is written, the fallback when it is left out, and anything else named with where it is', () => {
  const fail = failIn('data/creatures/mobs/golem.json')
  assert.equal(flagField({ boss: true }, 'boss', fail, false), true)
  assert.equal(flagField({ boss: false }, 'boss', fail, true), false)
  assert.equal(flagField({}, 'boss', fail, false), false)
  assert.throws(() => flagField({ boss: 'yes' }, 'boss', fail, false), /golem\.json: "boss" must be true or false/)
  assert.throws(() => flagField({}, 'boss', fail), /"boss" must be true or false/, 'one that must be there')
})
