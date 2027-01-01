import bugsData from '../../../../data/creatures/bugs.json' with { type: 'json' }
import { failIn, fieldsOf, numberField, onlyFields, secondsField, speedField, type Fail } from '../core/data-check.ts'
import { itemByKey, itemFromKey } from '../items/items.ts'
import { type ItemId } from '../core/item-id.ts'

// The bugs, from data/creatures/bugs.json.
// - Breaking long grass, or a pocket of sand, may turn up a bug (`turnsUp`: "sand" for sand, else by the biome's key the
//   grass grew in: "forest", the island the players start on, and "meadow"), each of its bugs with its own `chance`, the
//   first that comes up the one found.
// - A bug (`bugs`, by its item's key) crawls about where it was found, `speed` tiles a second, drawn `size` tiles long,
//   until it is caught with a bug net (into the inventory, as its item) or `despawnSeconds` have passed (then it is
//   gone). `bait`: how good a bait it is.
// - A bug held is let go with the attack button where the mouse is, within reach (see the room's bugs.ts); a bee or
//   a queen bee caught the same way flies off as a bee again.

export type BugDef = { key: string; item: ItemId; bait: number; speed: number; size: number }
export type BugData = {
  // Ticks.
  lifetime: number
  bugs: ReadonlyMap<string, BugDef>
  turnsUp: ReadonlyMap<string, ReadonlyArray<{ bug: string; chance: number }>>
}

export const BUGS: Readonly<BugData> = parseBugs(bugsData)

function parseBugs(data: unknown): BugData {
  const fail = failIn('data/creatures/bugs.json')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['despawnSeconds', 'bugs', 'turnsUp'], fail)
  const bugs = new Map<string, BugDef>()
  for (const [key, entry] of Object.entries(fieldsOf(raw.bugs, '"bugs"', fail))) {
    const bugFail: Fail = failIn(`data/creatures/bugs.json, bugs, ${key}`)
    const fields = fieldsOf(entry, 'it', bugFail)
    onlyFields(fields, ['bait', 'speed', 'size'], bugFail)
    bugs.set(key, {
      key,
      item: itemFromKey(key, bugFail),
      bait: numberField(fields, 'bait', bugFail),
      speed: Math.max(1, speedField(fields, 'speed', bugFail)),
      size: numberField(fields, 'size', bugFail),
    })
  }
  const turnsUp = new Map<string, Array<{ bug: string; chance: number }>>()
  for (const [ground, list] of Object.entries(fieldsOf(raw.turnsUp, '"turnsUp"', fail))) {
    const turnFail: Fail = failIn(`data/creatures/bugs.json, turnsUp, ${ground}`)
    if (!Array.isArray(list)) turnFail('must be a list of { "bug", "chance" }')
    turnsUp.set(
      ground,
      (list as unknown[]).map((entry) => {
        const fields = fieldsOf(entry, 'each', turnFail)
        onlyFields(fields, ['bug', 'chance'], turnFail)
        const bug = typeof fields.bug === 'string' && bugs.has(fields.bug) ? fields.bug : turnFail(`there is no bug "${String(fields.bug)}" in "bugs"`)
        const chance = numberField(fields, 'chance', turnFail)
        if (chance > 1) turnFail('"chance" must be 0 to 1')
        return { bug, chance }
      }),
    )
  }
  return {
    lifetime: secondsField(raw, 'despawnSeconds', fail),
    bugs,
    turnsUp,
  }
}

// The bug an item is, if it is one.
export function bugOfItem(item: ItemId): BugDef | undefined {
  for (const bug of BUGS.bugs.values()) if (bug.item === item) return bug
  return undefined
}

// The bees a bug net catches (by their monsters' kinds, see data/creatures/mobs), each into the item of the same key.
export const CATCHABLE_BEES: readonly string[] = ['bee', 'queen-bee'].filter((key) => itemByKey(key) !== undefined)

// What a page is told of a bug near it: its kind (its item's key). Where it is goes in the state message.
export type BugInfo = { id: number; kind: string }
