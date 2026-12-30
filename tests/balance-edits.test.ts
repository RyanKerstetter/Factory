import assert from 'node:assert/strict'
import test from 'node:test'
import { Edits, parseEdit } from '../app/balance/src/edits.ts'

// The balance tool's edits (see app/balance): numbers changed in the data files' text, kept in the browser between
// visits, and the files with changes in them to export.

// Files of the test's own, laid out by hand.
const FILES = {
  'data/items/weapons.json': '{\n  "club": { "attacks": [{ "damage": 24, "cooldown": 0.5 }] }\n}\n',
  'data/creatures/mobs/goblin.json': '{\n  "hp": 100,\n  "armor": 24,\n  "attack": { "kind": "melee", "damage": 44 }\n}\n',
}

// A browser's storage, kept in a map.
function storage(): { getItem(key: string): string | null; setItem(key: string, value: string): void; saved: Map<string, string> } {
  const saved = new Map<string, string>()
  return { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => void saved.set(key, value), saved }
}

test("an edit changes the data and its file's text, and setting it back undoes it", () => {
  const edits = new Edits(FILES)
  let told = 0
  edits.onChange(() => told++)
  assert.equal(edits.value('data/creatures/mobs/goblin.json', 'hp'), 100)
  edits.set('data/creatures/mobs/goblin.json', 'hp', 140)
  assert.equal(told, 1, 'it tells of the change')
  assert.equal(edits.value('data/creatures/mobs/goblin.json', 'hp'), 140)
  assert.equal(edits.original('data/creatures/mobs/goblin.json', 'hp'), 100)
  assert.ok(edits.isEdited('data/creatures/mobs/goblin.json', 'hp'))
  assert.equal(edits.data().mobs.goblin.hp, 140, 'the data has it')
  edits.set('data/creatures/mobs/goblin.json', 'hp', 100)
  assert.ok(!edits.isEdited('data/creatures/mobs/goblin.json', 'hp'), 'set back to the file: no edit')
  assert.equal(edits.data().mobs.goblin.hp, 100)
  edits.set('data/items/weapons.json', 'club/attacks/0/damage', 30)
  edits.reset('data/items/weapons.json', 'club/attacks/0/damage')
  assert.ok(!edits.isEdited('data/items/weapons.json', 'club/attacks/0/damage'), 'reset')
  // A path with no number there, nor an object for one, is left be.
  edits.set('data/items/weapons.json', 'club/charged/nothing', 3)
  assert.equal(edits.changedFiles().length, 0)
})

test('edits are kept in storage and come back; one whose number has gone from the file is dropped', () => {
  const kept = storage()
  const first = new Edits(FILES, kept)
  first.set('data/creatures/mobs/goblin.json', 'attack/damage', 50)
  first.set('data/items/weapons.json', 'club/attacks/0/cooldown', 0.4)
  const again = new Edits(FILES, kept)
  assert.equal(again.value('data/creatures/mobs/goblin.json', 'attack/damage'), 50)
  assert.equal(again.value('data/items/weapons.json', 'club/attacks/0/cooldown'), 0.4)
  // The goblin's file edited by hand meanwhile: its attack is gone.
  const changed = { ...FILES, 'data/creatures/mobs/goblin.json': '{ "hp": 100, "armor": 24 }' }
  const later = new Edits(changed, kept)
  assert.ok(!later.isEdited('data/creatures/mobs/goblin.json', 'attack/damage'), 'the edit to what is gone is dropped')
  assert.equal(later.value('data/items/weapons.json', 'club/attacks/0/cooldown'), 0.4, 'the rest are kept')
  later.resetAll()
  assert.equal(new Edits(FILES, kept).changedFiles().length, 0, 'reset all clears what is kept')
})

test('an edit dropped as the page loads (the file has its number now, or not that number at all) is dropped for good', () => {
  const kept = storage()
  new Edits(FILES, kept).set('data/creatures/mobs/goblin.json', 'hp', 140)
  // The export put in the file: the tool loads it, and has no edit.
  const pasted = { ...FILES, 'data/creatures/mobs/goblin.json': FILES['data/creatures/mobs/goblin.json'].replace('"hp": 100', '"hp": 140') }
  assert.ok(!new Edits(pasted, kept).isEdited('data/creatures/mobs/goblin.json', 'hp'))
  // Then the number is changed again by hand: the old edit does not come back over it.
  const tuned = { ...FILES, 'data/creatures/mobs/goblin.json': FILES['data/creatures/mobs/goblin.json'].replace('"hp": 100', '"hp": 150') }
  const later = new Edits(tuned, kept)
  assert.equal(later.value('data/creatures/mobs/goblin.json', 'hp'), 150, "the file's number, as tuned by hand")
  assert.ok(!later.isEdited('data/creatures/mobs/goblin.json', 'hp'))
})

test('a number a file leaves out can be set, where the object it goes in is; set to what the game takes without it, it is no edit', () => {
  const edits = new Edits(FILES)
  assert.ok(edits.canAdd('data/items/weapons.json', 'club/attacks/0/windup'), "beside the attack's other numbers")
  assert.ok(!edits.canAdd('data/items/weapons.json', 'club/charged/windup'), 'not where there is no object for it')
  edits.set('data/items/weapons.json', 'club/attacks/0/windup', 0.2, 0)
  assert.equal(edits.value('data/items/weapons.json', 'club/attacks/0/windup'), 0.2)
  assert.equal((edits.data().weapons.club as { attacks: Array<{ windup?: number }> }).attacks[0].windup, 0.2, 'the data has it')
  const [changed] = edits.changedFiles()
  assert.deepEqual(JSON.parse(changed.text), { club: { attacks: [{ damage: 24, cooldown: 0.5, windup: 0.2 }] } })
  assert.equal(changed.text.split('\n').length, FILES['data/items/weapons.json'].split('\n').length, 'on the line it goes in')
  edits.set('data/items/weapons.json', 'club/attacks/0/windup', 0, 0)
  assert.ok(!edits.isEdited('data/items/weapons.json', 'club/attacks/0/windup'), 'what the game takes without it: no edit')
  edits.set('data/items/weapons.json', 'club/charged/windup', 1, 0)
  assert.equal(edits.count, 0, 'nowhere to put it: left be')
})

test('only files with edits are exported, each with only its edited numbers changed', () => {
  const edits = new Edits(FILES)
  assert.deepEqual(edits.changedFiles(), [])
  edits.set('data/creatures/mobs/goblin.json', 'armor', 20)
  const changed = edits.changedFiles()
  assert.deepEqual(
    changed.map((one) => one.file),
    ['data/creatures/mobs/goblin.json'],
  )
  assert.equal(changed[0].text, FILES['data/creatures/mobs/goblin.json'].replace('"armor": 24', '"armor": 20'))
})

test('a data file that is not JSON (saved halfway through a change) is named, with where it goes wrong', () => {
  assert.throws(
    () => new Edits({ ...FILES, 'data/creatures/mobs/goblin.json': '{\n  "hp": 100,\n  "armor": \n}\n' }),
    (error: Error) => error.message.startsWith('data/creatures/mobs/goblin.json: ') && /line 4/.test(error.message),
  )
})

test('what is typed counts only if it is a number', () => {
  for (const typed of ['', ' ', '-', 'abc', '1e', '1.2.3', '--1']) assert.equal(parseEdit(typed), undefined, `"${typed}"`)
  assert.equal(parseEdit('12'), 12)
  assert.equal(parseEdit('-3'), -3)
  assert.equal(parseEdit('0.5'), 0.5)
  assert.equal(parseEdit(' 7 '), 7)
})
