import { z } from 'zod/mini'
import { DEFAULT_PLANT_GENERATION, KEYED_LISTS, type DataKeys, type ItemData, type KeyedList, type PlantGeneration } from '@factory/shared'
import { upgradeSave } from './upgrades/upgrades.ts'

// The save format's version: a save of another is turned away (see checkSave), unless it is an older one there is an
// upgrade from (for now: see upgrades/upgrades.ts). Raised for any change to what a save holds.
export const SAVE_VERSION = 13

// What a saved world is, checked: every part of a save (see save.ts) as a schema, which the types of a save are worked
// out from (WorldSave and the rest), so a save's shape is written down once, and a file is checked through and through
// before the room touches it (an import, a file in the saves folder, a world kept in the browser). Its own entry to the
// package (`@factory/room/save-schema`), so what does not check saves (the page's menu) carries no zod.

const int = z.int()
// (Neither takes Infinity or NaN.)
const num = z.number()

// What an item carries (see item-data.ts): a crucible's metal, or a lunchbox's food.
const itemData = z.custom<ItemData>((value) => {
  if (typeof value !== 'object' || value === null) return false
  const data = value as { crucible?: { contents?: unknown; molten?: unknown; amount?: unknown }; lunch?: unknown }
  if (data.crucible !== undefined) {
    const { contents, molten, amount } = data.crucible
    return Array.isArray(contents) && contents.every(Number.isInteger) && Number.isInteger(molten) && Number.isInteger(amount)
  }
  return Array.isArray(data.lunch) && data.lunch.every((stack) => Array.isArray(stack) && stack.length === 2 && stack.every(Number.isInteger))
}, 'not what an item carries')

// How much grows (see PlantGeneration): a number for each of its fields.
const plantGeneration = z.custom<PlantGeneration>(
  (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.keys(DEFAULT_PLANT_GENERATION).every((field) => Number.isFinite((value as Record<string, unknown>)[field])),
  'not how much grows',
)

// The key of each number of each list the world names things in by number (see data-keys.ts).
const dataKeys = z.object(
  Object.fromEntries(KEYED_LISTS.map((list) => [list, z.readonly(z.array(z.string()))])) as Record<
    KeyedList,
    z.ZodMiniReadonly<z.ZodMiniArray<z.ZodMiniString>>
  >,
) satisfies z.ZodMiniType<DataKeys>

// A slot: [item, count], and what it carries, if anything; or null, empty.
export const SavedSlotSchema = z.union([z.tuple([int, int]), z.tuple([int, int, itemData]), z.null()])

// A building (or plant, or anything on a tile): its ID, kind, tile and facing; then a belt's items ([item, how far
// along]), or else what its kind keeps (see recordOf): its numbers and lists by name, its slots, and its name if it was
// given one.
export const SavedEntitySchema = z.object({
  id: int,
  kind: z.string(),
  x: int,
  y: int,
  dir: int,
  numbers: z.optional(z.record(z.string(), num)),
  lists: z.optional(z.record(z.string(), z.array(num))),
  slots: z.optional(z.array(SavedSlotSchema)),
  lane: z.optional(z.array(z.tuple([int, num]))),
  name: z.optional(z.string()),
})

// An item on the ground (x and y in sub-units, `born` the tick it was dropped on), and what it carries.
export const SavedDropSchema = z.object({ id: int, item: int, count: int, x: int, y: int, born: int, data: z.optional(itemData) })

// A link between two buildings (see links.ts): which way the items go in (`entry`), and whether it was blocked.
export const SavedLinkSchema = z.object({ id: int, from: int, to: int, fromChunk: int, toChunk: int, entry: z.string(), blocked: z.optional(z.literal(true)) })

export const PlayerSaveSchema = z.object({
  x: num,
  y: num,
  health: num,
  // The tile of the bed they last slept in, if any.
  bed: z.optional(z.tuple([int, int])),
  // Slot by slot: [item key, count], and what it carries, if anything (with item numbers, as `items` has them); or null
  // for an empty slot.
  inventory: z.array(z.union([z.tuple([z.string(), int]), z.tuple([z.string(), int, itemData]), z.null()])),
  // The boat they were aboard, and where on it: [boat ID, x, y] (see boats.ts).
  aboard: z.optional(z.tuple([int, num, num])),
  // Whether they have eaten a truesight flesh (the far islands' fog is lifted for them).
  truesight: z.optional(z.literal(true)),
})

// The animals (see the room's animals.ts): the next ID, the random numbers, when the last wild ones came along, and each
// animal. What each is doing, sliding or running from is not kept (it starts again standing), nor ropes players hold
// (players come back as new players, so a rope is put back in its leader's things: see GameRoom); one tied to a fence
// stays tied.
export const AnimalSaveSchema = z.object({
  nextId: int,
  rng: num,
  lastSpawn: num,
  // Each kind's stats by name, in the order each animal's `stats` are saved in, so they load right however the kind's
  // stats in its kind's file are ordered since.
  statKeys: z.record(z.string(), z.array(z.string())),
  animals: z.array(
    z.object({
      id: int,
      kind: z.string(),
      x: num,
      y: num,
      sex: z.enum(['m', 'f']),
      stats: z.array(num),
      age: num,
      hp: num,
      hunger: num,
      fedUntil: num,
      breedReadyAt: num,
      nextLayAt: num,
      milk: num,
      nextMilkAt: num,
      wild: z.boolean(),
      pack: z.optional(int),
      post: z.optional(int),
    }),
  ),
})

// Queens without a home when the world is saved, each with how many workers follow her: [x, y, followers] (units; see
// the room's bees.ts).
export const SwarmSaveSchema = z.array(z.tuple([num, num, int]))
// How a boat is saved: [id, kind, x, y, angle, and the fence it is tied to, if it is] (see the room's boats.ts). A rope a
// player leads it on is not kept (it goes back in their things: see GameRoom).
const boatKind = z.enum(['raft', 'sailboat'])
export const BoatSaveSchema = z.array(z.union([z.tuple([num, boatKind, num, num, num]), z.tuple([num, boatKind, num, num, num, num])]))
// What the pipes hold: [pipe ID, the liquid in it by name, how many buckets] for each that holds any (see pipes.ts).
export const PipeSaveSchema = z.array(z.tuple([int, z.string(), num]))

// How a dungeon was left, its boss still standing: where in its layout [x, y] the guards of the rooms cleared stood and the walls
// broken were (see the room's dungeons.ts).
const dungeonLeft = z.object({ guards: z.array(z.tuple([int, int])), walls: z.array(z.tuple([int, int])) })

export const WorldSaveSchema = z.object({
  version: z.literal(SAVE_VERSION, { error: 'That save is from another version of the game.' }),
  code: z.string(),
  name: z.string(),
  seed: num,
  // When it was saved, in ms since 1970.
  savedAt: num,
  tick: int,
  // The next IDs the room will give out.
  next: z.object({ entity: int, link: int, drop: int }),
  // The chunks whose plants have been grown (a chunk not in here is grown afresh the first time someone comes near).
  grown: z.array(int),
  // How much grows (see PlantGeneration), and for each chunk grown: [chunk, its first plant's ID, how many plants the
  // seed grows there, a checksum of them]. On loading, a chunk is grown again with those IDs, and then what was saved
  // for it put in place of what changed (see `chunks`).
  generation: plantGeneration,
  generated: z.array(z.tuple([int, int, int, int])),
  // How big the world is: the radius of a biome at 100 percent, in tiles (see terrain.ts).
  terrain: z.object({ radius: num }),
  // The key of each number of each list of the data the world names things in by number, as it was saved with (see
  // DataKeys: index, the number).
  keys: dataKeys,
  // Each chunk with anything the seed would not grow again just as it is: those buildings and plants (whole), the items
  // on its ground, and the IDs of what the seed grew there that is gone (`removed`).
  chunks: z.array(z.object({ chunk: int, entities: z.array(SavedEntitySchema), drops: z.array(SavedDropSchema), removed: z.optional(z.array(int)) })),
  links: z.array(SavedLinkSchema),
  animals: z.optional(AnimalSaveSchema),
  // Queens without a home, and how many workers follow each (see the room's bees.ts). A bee out of its hive is otherwise
  // counted in it, and comes back there.
  swarms: z.optional(SwarmSaveSchema),
  boats: z.optional(BoatSaveSchema),
  // The tiles dug up with a spade (see bugs.ts): [x, y].
  dug: z.optional(z.array(z.tuple([int, int]))),
  pipes: z.optional(PipeSaveSchema),
  // How each dungeon was left (none of one nobody has fought any way through since its boss last fell).
  dungeons: z.optional(z.object({ crypt: z.optional(dungeonLeft), pyramid: z.optional(dungeonLeft) })),
  // Everyone who has played in it, by name (lower case, which is how players are linked to their save).
  players: z.record(z.string(), PlayerSaveSchema),
  // The host (the player who made it), whether players can hurt each other, and whether item spawning is on.
  host: z.optional(z.string()),
  pvp: z.boolean(),
  itemSpawning: z.optional(z.boolean()),
  // The time of day (ticks into it, see daylight.ts) as it was saved, and whether day and night are off (they are on
  // unless this says not).
  time: num,
  dayNight: z.optional(z.boolean()),
  // Items on the ground only one player can pick up: [drop ID, the player's name, lower case].
  bound: z.optional(z.array(z.tuple([int, z.string()]))),
})

// Whether a file's contents are a save this server can load, and if not, why not: one from an older version brought up
// to this one first (for now: see upgrades/upgrades.ts).
export function checkSave(data: unknown): { ok: true; save: z.infer<typeof WorldSaveSchema> } | { ok: false; why: string } {
  if (typeof data !== 'object' || data === null) return { ok: false, why: 'That is not a saved world.' }
  let upgraded: object
  try {
    upgraded = upgradeSave(data, SAVE_VERSION)
  } catch {
    return { ok: false, why: 'That save could not be read (it could not be brought up to this version of the game).' }
  }
  const checked = WorldSaveSchema.safeParse(upgraded)
  if (checked.success) return { ok: true, save: checked.data }
  const issue = checked.error.issues[0]
  if (issue?.path[0] === 'version') return { ok: false, why: 'That save is from another version of the game.' }
  return { ok: false, why: `That save could not be read (${issue ? `${issue.path.join('.')}: ${issue.message}` : 'it is not a saved world'}).` }
}
