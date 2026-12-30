import golem from '../../../../data/quests/golem.json' with { type: 'json' }
import lich from '../../../../data/quests/lich.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, textField, type Fail, type Fields } from '../core/data-check.ts'
import { type ItemId } from '../core/item-id.ts'
import { type Inventory } from '../items/inventory.ts'
import { itemFromKey, matches, matchesOf, type Match } from '../items/items.ts'

// The quests, from data/quests (where to add to them and tweak them): what a player can do next, in areas, each a file,
// a tree of its own that ends with its boss. The areas are in the order they open (that of QUEST_AREAS): the first is
// open from the start, and each of the others once the one before it has its last quest done. Each has:
// - `name`, and `icon`: the item whose picture stands for it;
// - `last`: its last quest;
// - `quests`: each by a key of its own, unlike any other's in any area (a player's quests done are kept by it, so one
//   given a new key is to be done again).
// A quest has:
// - `name`, and `icon`: the item whose picture stands for it in the tree;
// - `at`: where it is in the tree, as [across, down], in steps from one quest to the next (halves will do);
// - `after`: the quests in its area that lead to it, a line drawn from each (left out: one to start with). It shows the
//   way only: a quest can be done before those that lead to it, and before its area is open;
// - `collect` and `make`: what it asks for, as how many of each item, or of any with a tag ("#cooked meat"; one of the
//   two, or both). Each of them is met for good once the player has that many on them, whatever they have of the others,
//   and the quest is done once all are. The two differ only in the word shown.
export type QuestGoal = { key: string; verb: 'Collect' | 'Make'; match: Match; count: number }
export type Quest = {
  key: string
  name: string
  icon: ItemId
  at: { x: number; y: number }
  after: readonly string[]
  goals: readonly QuestGoal[]
}
export type QuestArea = { key: string; name: string; icon: ItemId; last: string; quests: readonly Quest[] }

// (A new area's file is put here too: tests/data-files.test.ts fails for one in the folder that is not.)
export const QUEST_AREAS: readonly QuestArea[] = parseQuestAreas({ lich, golem })
export const QUESTS: readonly Quest[] = QUEST_AREAS.flatMap(({ quests }) => quests)

// (Exported for the tests.)
export function parseQuestAreas(files: Readonly<Record<string, unknown>>): QuestArea[] {
  const known = new Set<string>()
  return Object.entries(files).map(([key, entry]) => {
    const fail = failIn(`data/quests/${key}.json`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, ['name', 'icon', 'last', 'quests'], fail)
    const quests = questsOf(key, fieldsOf(raw.quests, '"quests"', fail))
    for (const quest of quests) {
      if (known.has(quest.key)) fail(`another area has a quest "${quest.key}" too`)
      known.add(quest.key)
    }
    const last = textField(raw, 'last', fail)
    if (!quests.some((quest) => quest.key === last)) fail(`"last": it has no quest "${last}"`)
    return { key, name: textField(raw, 'name', fail), icon: itemFromKey(raw.icon, fail), last, quests }
  })
}

function questsOf(area: string, all: Fields): Quest[] {
  const places = new Map<string, string>()
  return Object.entries(all).map(([key, entry]) => {
    const fail = failIn(`data/quests/${area}.json, ${key}`)
    const raw = fieldsOf(entry, 'it', fail)
    onlyFields(raw, ['name', 'icon', 'at', 'after', 'collect', 'make'], fail)
    const { at, after = [] } = raw
    if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite)) return fail('"at" must be two numbers, [across, down]')
    const taken = places.get(String(at))
    if (taken !== undefined) fail(`it is at the same place as "${taken}"`)
    places.set(String(at), key)
    if (!Array.isArray(after)) return fail('"after" must be a list of quests')
    for (const before of after)
      if (typeof before !== 'string' || before === key || !Object.hasOwn(all, before)) fail(`"after": there is no quest "${before}" in its area to follow`)
    const goals = [...goalsOf(key, raw, 'collect', 'Collect', fail), ...goalsOf(key, raw, 'make', 'Make', fail)]
    if (goals.length === 0) fail('it must have something to "collect" or "make"')
    return {
      key,
      name: textField(raw, 'name', fail),
      icon: itemFromKey(raw.icon, fail),
      at: { x: at[0], y: at[1] },
      after,
      goals,
    }
  })
}

// (A goal's key, which one met is kept by, is its quest's and its item's or tag's.)
function goalsOf(quest: string, raw: Fields, field: string, verb: QuestGoal['verb'], fail: Fail): QuestGoal[] {
  const names = Object.keys(fieldsOf(raw[field] ?? {}, `"${field}"`, fail))
  return matchesOf(raw[field], fail).map(([match, count], index) => ({ key: `${quest}: ${names[index]}`, verb, match, count }))
}

// The areas open to a player: each up to the first whose last quest is not done (`done`: those done, by key).
export function openAreas(areas: readonly QuestArea[], done: ReadonlySet<string>): readonly QuestArea[] {
  const at = areas.findIndex(({ last }) => !done.has(last))
  return at < 0 ? areas : areas.slice(0, at + 1)
}

// Whether a quest is one to do next: not done, and all that lead to it are.
export function isQuestNext(quest: Quest, done: ReadonlySet<string>): boolean {
  return !done.has(quest.key) && quest.after.every((before) => done.has(before))
}

// How many of what a goal asks for a player has on them: anywhere but the trash (what is worn counts, and what carries
// something, such as a crucible of metal).
export function goalCount({ match }: QuestGoal, inventory: Inventory): number {
  let total = 0
  for (const slot of inventory.slots) if (slot.count > 0 && slot.only !== 'trash' && matches(match, slot.item)) total += slot.count
  return total
}
