import dropsData from '../../../../data/world/drops.json' with { type: 'json' }
import { biomeFromKey, type BiomeKey } from '../core/biomes.ts'
import { failIn, fieldsOf, numberField, onlyFields, rangeFields, wholeField, type Fail } from '../core/data-check.ts'
import { itemFromKey } from '../items/items.ts'
import { type ItemId } from '../core/item-id.ts'

// What plants and rocks drop, from data/world/drops.json (where to tweak it; the animals' and monsters' drops are in
// their own files). Each list is of items, each `min` to `max` of it (both included), `chance` percent of the time
// (always, left out), and, with a `biome` (its key: see core/biomes.ts), only from one that stood in that biome. How
// many is a hash of the seed and the plant, so the same one always drops the same; a `chance` is rolled on every hit.
//
// - `tree`: `felled` when an axe brings it down; every `punchesPerBranch` punches (or knife hits) knock a `branch`
//   loose (`branchWithKnife` with a knife), as long as it is punched.
// - `bush`, `rock`: `broken` when it is gone; and so on the meadow and in the desert `clay`, `copper-rock`, `tin-rock`,
//   `sand`, `cactus` (a young cactus `dug` back up gives its `dug`), a `palm-tree` (a young palm `dug` back up gives its
//   `dug`), a `sunflower`, and the `frostgrass` growing wild at the skeletons' camps.
// - `grass`: `pulled` by hand, `cut` with a knife.
// - `sapling`, `sprout`: `dug` back up.
// - `skeleton-camp`, `goblin-camp`, `tomb`: `broken`, what keeps a camp (and the camp with it).

export type DropEntry = { item: ItemId; min: number; max: number; chance: number; biome?: BiomeKey }
export type DropList = readonly DropEntry[]

export type DropTables = {
  tree: { felled: DropList; punchesPerBranch: number; branch: DropList; branchWithKnife: DropList }
  bush: { broken: DropList }
  rock: { broken: DropList }
  grass: { pulled: DropList; cut: DropList }
  sapling: { dug: DropList }
  sprout: { dug: DropList }
  clay: { broken: DropList }
  'copper-rock': { broken: DropList }
  'tin-rock': { broken: DropList }
  sand: { broken: DropList }
  cactus: { broken: DropList; dug: DropList }
  'palm-tree': { broken: DropList; dug: DropList }
  sunflower: { broken: DropList }
  frostgrass: { broken: DropList }
  'skeleton-camp': { broken: DropList }
  'goblin-camp': { broken: DropList }
  tomb: { broken: DropList }
}

const SHAPE: Readonly<Record<keyof DropTables, readonly string[]>> = {
  tree: ['felled', 'punchesPerBranch', 'branch', 'branchWithKnife'],
  bush: ['broken'],
  rock: ['broken'],
  grass: ['pulled', 'cut'],
  sapling: ['dug'],
  sprout: ['dug'],
  clay: ['broken'],
  'copper-rock': ['broken'],
  'tin-rock': ['broken'],
  sand: ['broken'],
  cactus: ['broken', 'dug'],
  'palm-tree': ['broken', 'dug'],
  sunflower: ['broken'],
  frostgrass: ['broken'],
  'skeleton-camp': ['broken'],
  'goblin-camp': ['broken'],
  tomb: ['broken'],
}

export const DROP_TABLES: Readonly<DropTables> = parseDrops(dropsData)

function parseDrops(data: unknown): DropTables {
  const top = fieldsOf(data, 'data/world/drops.json', failIn('data/world/drops.json'))
  onlyFields(top, Object.keys(SHAPE), failIn('data/world/drops.json'))
  const tables: Record<string, Record<string, unknown>> = {}
  for (const [what, fields] of Object.entries(SHAPE)) {
    const fail: Fail = failIn(`data/world/drops.json, ${what}`)
    const raw = fieldsOf(top[what], 'it', fail)
    onlyFields(raw, fields, fail)
    const table: Record<string, unknown> = {}
    for (const field of fields) {
      if (field === 'punchesPerBranch') table[field] = wholeField(raw, field, fail, 1)
      else table[field] = dropListOf(raw[field], `"${field}"`, fail, true)
    }
    tables[what] = table
  }
  return tables as unknown as DropTables
}

// A list of drops, as data/world/drops.json writes one (and an altar's ritual that breaks something down: see
// altar.ts). Only drops.json's lists may give a drop a `biome` (`biomes`): nothing else looks at where it is.
export function dropListOf(value: unknown, what: string, fail: Fail, biomes = false): DropList {
  if (!Array.isArray(value)) fail(`${what} must be a list of drops`)
  return (value as unknown[]).map((entry) => {
    const drop = fieldsOf(entry, `each of ${what}`, fail)
    onlyFields(drop, biomes ? ['item', 'min', 'max', 'chance', 'biome'] : ['item', 'min', 'max', 'chance'], fail, `${what}: `)
    const biome = drop.biome === undefined ? undefined : biomeFromKey(drop.biome, fail)
    return {
      item: itemFromKey(drop.item, fail),
      ...rangeFields(drop, fail, undefined, `${what}: `),
      chance: numberField(drop, 'chance', fail, 0, 100),
      ...(biome !== undefined ? { biome } : {}),
    }
  })
}
