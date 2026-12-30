import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { QUEST_AREAS } from '@factory/shared'
import { MACHINE_FILES, STATION_FILES } from '../app/shared/src/crafting/recipe-files.ts'

const filesIn = (folder: string) =>
  readdirSync(folder)
    .map((file) => file.replace(/\.json$/, ''))
    .sort()

test('every file in data/recipes is read (listed in recipe-files.ts), and every area in data/quests (listed in quests.ts)', () => {
  assert.deepEqual([...Object.keys(STATION_FILES), ...Object.keys(MACHINE_FILES)].sort(), filesIn('data/recipes'))
  assert.deepEqual(QUEST_AREAS.map((area) => area.key).sort(), filesIn('data/quests'))
})
