import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { formatNumber, numberSpans, objectSpans, withNumbers } from '../app/balance/src/json-numbers.ts'

// The balance tool's export (see app/balance): a number changed in a data file changes only its own characters, so the
// files keep the layout they are written in by hand.

// A file laid out by hand, as the data files are: objects on one line, a list, decimals, a negative number, and a key
// with a slash-free dash.
const HAND_LAID = `{
  "comboSteps": 1,
  "club": { "harvest": 4, "attacks": [
    { "basic": "swing", "damage": 24, "range": 1.6, "arc": 120 }
  ], "charged": { "kind": "slam", "damage": 40, "cooldown": 1 } },
  "odd-one": {"spread": [1, -2.5, 3e2], "note": "a \\"quoted\\" 7, not a number"}
}
`

// Every number in a parsed value, by its path (keys and list places joined by "/").
function numbersIn(value: unknown, path: string[] = [], found = new Map<string, number>()): Map<string, number> {
  if (typeof value === 'number') found.set(path.join('/'), value)
  else if (Array.isArray(value)) value.forEach((one, i) => numbersIn(one, [...path, String(i)], found))
  else if (value && typeof value === 'object') for (const [key, one] of Object.entries(value)) numbersIn(one, [...path, key], found)
  return found
}

// The same parsed value with the number at `path` set to `to`.
function setAt(value: unknown, path: string, to: number): unknown {
  const copy = structuredClone(value) as Record<string, unknown>
  const keys = path.split('/')
  let at = copy as Record<string, unknown>
  for (const key of keys.slice(0, -1)) at = at[key] as Record<string, unknown>
  at[keys.at(-1)!] = to
  return copy
}

// Every JSON file under data/.
function dataFiles(dir = 'data'): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? dataFiles(path) : name.endsWith('.json') ? [path] : []
  })
}

test('a number changed in a file changes only its own characters', () => {
  const spans = numberSpans(HAND_LAID)
  assert.deepEqual(new Set(spans.keys()), new Set(numbersIn(JSON.parse(HAND_LAID)).keys()), 'every number found, by its path')
  const changed = withNumbers(HAND_LAID, new Map([['club/attacks/0/damage', 31]]))
  assert.equal(changed, HAND_LAID.replace('"damage": 24', '"damage": 31'), 'only those characters')
  assert.deepEqual(JSON.parse(changed), setAt(JSON.parse(HAND_LAID), 'club/attacks/0/damage', 31))
  // Several at once, of different lengths, one in a list.
  const many = withNumbers(
    HAND_LAID,
    new Map([
      ['club/charged/cooldown', 0.75],
      ['odd-one/spread/1', 12],
      ['comboSteps', 2],
    ]),
  )
  let expected = JSON.parse(HAND_LAID) as unknown
  expected = setAt(expected, 'club/charged/cooldown', 0.75)
  expected = setAt(expected, 'odd-one/spread/1', 12)
  expected = setAt(expected, 'comboSteps', 2)
  assert.deepEqual(JSON.parse(many), expected)
  assert.equal(many.split('\n').length, HAND_LAID.split('\n').length, 'the lines stay as they were')
  assert.ok(many.includes('"note": "a \\"quoted\\" 7, not a number"'), 'a number in a string is left be')
})

test('every number in every data file is found, and putting each back as it was gives the file unchanged', () => {
  const files = dataFiles()
  assert.ok(files.length > 10)
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    const spans = numberSpans(text)
    const numbers = numbersIn(JSON.parse(text))
    assert.equal(spans.size, numbers.size, `${file}: every number`)
    assert.equal(withNumbers(text, numbers), text, `${file}: unchanged`)
    for (const [path, span] of spans) assert.equal(Number(text.slice(span.start, span.end)), numbers.get(path), `${file}: ${path}`)
  }
})

test("a number a file leaves out goes into the object it belongs in, on that object's own line", () => {
  const text = '{\n  "leather": { "pieces": ["a", "b"], "attack": 3 },\n  "bare": {}\n}\n'
  const added = withNumbers(
    text,
    new Map([
      ['leather/healOnHit', 2],
      ['bare/armor', 5],
    ]),
  )
  assert.deepEqual(JSON.parse(added), { leather: { pieces: ['a', 'b'], attack: 3, healOnHit: 2 }, bare: { armor: 5 } })
  assert.equal(added, '{\n  "leather": { "pieces": ["a", "b"], "attack": 3, "healOnHit": 2 },\n  "bare": { "armor": 5 }\n}\n')
  assert.ok(objectSpans(text).has('leather') && objectSpans(text).has(''), 'the objects, the whole file among them')
})

test('a path with no number is refused', () => {
  assert.throws(() => withNumbers(HAND_LAID, new Map([['club/attacks/0/basic', 3]])), 'a string there')
  assert.throws(() => withNumbers(HAND_LAID, new Map([['nowhere/at/all', 3]])), 'no object for it to go in')
  assert.throws(() => withNumbers(HAND_LAID, new Map([['club/attacks/7', 3]])), 'not into a list')
})

test('numbers are written as short as they read', () => {
  assert.equal(formatNumber(3), '3')
  assert.equal(formatNumber(0.45), '0.45')
  assert.equal(formatNumber(-2), '-2')
  assert.equal(formatNumber(0.1 + 0.2), '0.3')
  assert.equal(formatNumber(1.5e-7), '0')
})
