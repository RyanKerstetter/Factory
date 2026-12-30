import assert from 'node:assert/strict'
import test from 'node:test'
import {
  goalCount,
  isQuestNext,
  ITEMS,
  matches,
  openAreas,
  parseQuestAreas,
  playerInventory,
  QUEST_AREAS,
  QUESTS,
  setSlot,
  TRASH_SLOT,
  type Inventory,
  type QuestGoal,
} from '@factory/shared'

// The page keeps the quests done in localStorage, which node has not: a stand-in.
const stored = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  },
})
const { QuestLog } = await import('../app/client/src/game/player/quest-log.ts')

const quest = QUESTS[0]
// An inventory with all some goals ask for, less `short` of each.
function having(goals: readonly QuestGoal[], short = 0): Inventory {
  const inventory = playerInventory()
  goals.forEach(({ match, count }, index) => setSlot(inventory.slots[index], ITEMS.find((item) => matches(match, item.id))!.id, count - short))
  return inventory
}

// Two areas as the file has them, with `change` made to the first's second quest, and `area` to the second area.
const file = (change: Record<string, unknown>, area: Record<string, unknown> = {}): Record<string, unknown> => ({
  near: {
    name: 'Near',
    icon: 'stick',
    last: 'second',
    quests: {
      first: { name: 'First', icon: 'stick', at: [0, 0], collect: { stick: 1 } },
      second: { name: 'Second', icon: 'stick', at: [0, 1], after: ['first'], make: { stick: 1 }, ...change },
    },
  },
  far: { name: 'Far', icon: 'flint', last: 'third', quests: { third: { name: 'Third', icon: 'flint', at: [0, 0], collect: { flint: 1 } } }, ...area },
})

test('what a goal asks for counts wherever it is on the player but the trash; one for a tag counts any item with it', () => {
  const [goal] = quest.goals
  assert.equal(goalCount(goal, playerInventory()), 0)
  assert.equal(goalCount(goal, having([goal])), goal.count)
  const trashed = playerInventory()
  setSlot(trashed.slots[TRASH_SLOT], ITEMS.find((item) => matches(goal.match, item.id))!.id, goal.count)
  assert.equal(goalCount(goal, trashed), 0)
  const [{ quests }] = parseQuestAreas(file({ make: { '#cooked meat': 2 } }))
  const meats = ITEMS.filter((item) => item.tags.includes('cooked meat'))
  assert.ok(meats.length > 1)
  const mixed = playerInventory()
  meats.forEach((item, index) => setSlot(mixed.slots[index], item.id, 1))
  assert.equal(goalCount(quests[1].goals[0], mixed), meats.length)
})

test('a quest is one to do next once those that lead to it are done, until it is done', () => {
  const [first, second] = parseQuestAreas(file({}))[0].quests
  assert.equal(isQuestNext(first, new Set()), true, 'one to start with')
  assert.equal(isQuestNext(second, new Set()), false)
  assert.equal(isQuestNext(second, new Set(['first'])), true)
  assert.equal(isQuestNext(second, new Set(['first', 'second'])), false)
})

test('an area opens once the one before it has its last quest done, whatever else is done, and not for its own', () => {
  const areas = parseQuestAreas(file({}))
  const open = (...done: string[]): string[] => openAreas(areas, new Set(done)).map(({ key }) => key)
  assert.deepEqual(open(), ['near'])
  assert.deepEqual(open('first', 'third'), ['near'])
  assert.deepEqual(open('second'), ['near', 'far'])
  assert.deepEqual(open('second', 'third'), ['near', 'far'])
})

test("every quest can be come to, and each area's last quest ends it: nothing follows it", () => {
  for (const { key, last, quests } of QUEST_AREAS) {
    const done = new Set<string>()
    for (let next = quests.filter((one) => isQuestNext(one, done)); next.length > 0; next = quests.filter((one) => isQuestNext(one, done)))
      for (const one of next) done.add(one.key)
    assert.deepEqual(
      quests.filter((one) => !done.has(one.key)).map((one) => one.key),
      [],
      key,
    )
    assert.ok(!quests.some((one) => one.after.includes(last)), key)
  }
})

test('a quest is done once each of its goals has been met, at one time or another, and not with one short', () => {
  const several = QUESTS.find(({ goals }) => goals.length > 1)!
  stored.clear()
  const log = new QuestLog(() => {})
  assert.equal(log.update('one', having(several.goals, 1)).has(several.key), false, 'one short of each')
  several.goals.forEach((goal, index) => {
    const done = log.update('one', having([goal]))
    assert.equal(done.has(goal.key), true, goal.key)
    assert.equal(done.has(several.key), index === several.goals.length - 1, `after ${goal.key}`)
  })
  // The goals met are kept as the quests are.
  stored.clear()
  new QuestLog(() => {}).update('one', having([several.goals[0]]))
  assert.equal(new QuestLog(() => {}).update('one', having(several.goals.slice(1))).has(several.key), true)
})

test('a quest done stays done once its things are gone, in that world alone, and the next time the page opens', () => {
  stored.clear()
  const log = new QuestLog(() => {})
  assert.equal(log.update('one', playerInventory()).has(quest.key), false)
  assert.equal(log.update('one', having(quest.goals)).has(quest.key), true)
  assert.equal(log.update('one', playerInventory()).has(quest.key), true)
  assert.equal(new QuestLog(() => {}).update('one', playerInventory()).has(quest.key), true, 'kept')
  assert.equal(log.update('two', playerInventory()).has(quest.key), false, 'another world')
})

test('a quest is told of once, as it is done: not again after, nor when the page next opens', () => {
  stored.clear()
  const told: string[] = []
  const log = new QuestLog(({ key }) => told.push(key))
  log.update('one', playerInventory())
  assert.equal(told.length, 0)
  log.update('one', having(quest.goals))
  assert.equal(told.filter((key) => key === quest.key).length, 1)
  const before = told.length
  log.update('one', playerInventory())
  log.update('one', having(quest.goals))
  new QuestLog(({ key }) => told.push(key)).update('one', having(quest.goals))
  assert.equal(told.length, before)
})

test('what is kept but cannot be read starts afresh', () => {
  stored.clear()
  new QuestLog(() => {}).update('one', having(quest.goals))
  for (const key of stored.keys())
    for (const text of ['{', '7', 'null']) {
      stored.set(key, text)
      assert.equal(new QuestLog(() => {}).update('one', playerInventory()).size, 0, text)
    }
})

test('a mistake in a file of data/quests is refused, naming the file and the quest', () => {
  const read = (...changes: Parameters<typeof file>) => parseQuestAreas(file(...changes))
  assert.equal(read({}).length, 2)
  assert.throws(() => read({ after: ['frist'] }), /quests\/near\.json, second: .*no quest "frist"/)
  assert.throws(() => read({ after: ['third'] }), /quests\/near\.json, second: .*no quest "third" in its area/)
  assert.throws(() => read({ make: { stik: 1 } }), /quests\/near\.json, second: .*no item "stik"/)
  assert.throws(() => read({ make: { '#stik': 1 } }), /quests\/near\.json, second: .*tag "stik"/)
  assert.throws(() => read({ make: { stick: 0 } }), /quests\/near\.json, second: "stick" must be a whole number/)
  assert.throws(() => read({ make: undefined }), /quests\/near\.json, second: .*"collect" or "make"/)
  assert.throws(() => read({ at: [0] }), /quests\/near\.json, second: "at" must be/)
  assert.throws(() => read({ at: [0, 0] }), /quests\/near\.json, second: .*same place as "first"/)
  assert.throws(() => read({ hwo: 'Typo.' }), /quests\/near\.json, second: "hwo" is not a field/)
  assert.throws(() => read({}, { last: 'first' }), /quests\/far\.json: "last": it has no quest "first"/)
  assert.throws(
    () => read({}, { quests: { first: { name: 'First', icon: 'stick', at: [0, 0], collect: { stick: 1 } } }, last: 'first' }),
    /quests\/far\.json: another area/,
  )
  assert.throws(() => read({}, { boss: 'golem' }), /quests\/far\.json: "boss" is not a field/)
})
