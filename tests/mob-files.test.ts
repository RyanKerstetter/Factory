import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { ANIMALS, MOBS, MONSTERS } from '@factory/shared'

test("every mob's file in data/creatures/mobs is read (listed in mob-files.ts), and nothing listed there is missing from the folder", () => {
  const files = readdirSync('data/creatures/mobs')
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort()
  assert.deepEqual(MOBS.map((def) => def.kind).sort(), files)
})

test('every mob is an animal (it lives with a herd) or a monster (it fights from where it keeps), and never both', () => {
  for (const def of MOBS) assert.ok((def.life !== undefined) !== (def.fight !== undefined), def.kind)
  assert.equal(ANIMALS.length + MONSTERS.length, MOBS.length)
})
