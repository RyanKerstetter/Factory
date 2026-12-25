import {
  BUILDINGS,
  dataKeys,
  ENTRIES,
  isBeltLike,
  KEYED_LISTS,
  numberRefs,
  OFFERING_SIZE,
  NO_ITEM,
  recordOf,
  remapData,
  renumbering,
  STACK_SIZE,
  type BuildingKind,
  type DataKeys,
  type Direction,
  type Drop,
  type Entity,
  type Entry,
  type Inventory,
  type KeyedList,
  type Link,
  type SavedWorldInfo,
  type Slot,
} from '@factory/shared'
import type { z } from 'zod'
import type { PlayerSaveSchema, SavedDropSchema, SavedEntitySchema, SavedLinkSchema, SavedSlotSchema, WorldSaveSchema } from './save-schema.ts'

// A world, saved: everything that is not worked out again from the seed (the ground and ponds are). Written as JSON to
// a file per world in the saves folder (SAVES_DIR, see save-folder.ts), every SAVE_EVERY_MS while it runs, when it
// closes, and when the server stops; and exported and imported as the same file. Nothing here touches the disk, so the
// page's singleplayer world (which runs the same GameRoom) can use it too. Only what differs from what the seed grows is
// kept (see the chunks).
//
// The world names things in the game's data by number (items in inventories and on the ground, a barrel's liquid, a
// plot's crop, the recipe a station or the loom is on: see data-keys.ts), so a save carries the key of every number of
// every such list as it was made (`keys`): loaded with other data (items added, recipes put in another order, things
// taken out), each number is put back to the one with its key now, and what is gone is dropped (an item) or let go of
// (a recipe: the machine stops).
//
// A save has shapes of its own (SavedEntity, SavedDrop, SavedLink: written and read only here), not the ones the pages
// are sent (EntityState and the rest), so what is sent can change without changing the saves, and the other way round.
export const SAVE_VERSION = 6

// How often a running world is saved: by the hosted server to its saves folder, and by the page to the browser's
// storage for a world played offline.
export const SAVE_EVERY_MS = 60_000

// The shapes of a save, as its schema has them (see save-schema.ts, where each is written down).
export type SavedSlot = z.infer<typeof SavedSlotSchema>
export type SavedEntity = z.infer<typeof SavedEntitySchema>
export type SavedDrop = z.infer<typeof SavedDropSchema>
export type SavedLink = z.infer<typeof SavedLinkSchema>
export type PlayerSave = z.infer<typeof PlayerSaveSchema>
export type WorldSave = z.infer<typeof WorldSaveSchema>

export function slotToSave(slot: Slot): SavedSlot {
  if (slot.count <= 0 || slot.item === NO_ITEM) return null
  return slot.data ? [slot.item, slot.count, slot.data] : [slot.item, slot.count]
}

function slotFromSave(saved: SavedSlot | undefined): Slot {
  if (!saved || saved[1] <= 0 || saved[0] === NO_ITEM) return { item: NO_ITEM, count: 0 }
  return saved[2] ? { item: saved[0], count: saved[1], data: saved[2] } : { item: saved[0], count: saved[1] }
}

export function entityToSave(entity: Entity): SavedEntity {
  const { id, kind, x, y, dir } = entity
  if (isBeltLike(entity)) return { id, kind, x, y, dir, lane: entity.lane.map((item): [number, number] => [item.item, item.pos]) }
  const record = recordOf(kind)!
  const values = entity as unknown as Readonly<Record<string, unknown>>
  const saved: SavedEntity = { id, kind, x, y, dir }
  if (record.fields.length > 0) saved.numbers = Object.fromEntries(record.fields.map((field) => [field, values[field] as number]))
  if (record.lists.length > 0) saved.lists = Object.fromEntries(record.lists.map((list) => [list, [...(values[list] as number[])]]))
  if (record.slots !== undefined) saved.slots = (values.inv as Inventory).slots.map(slotToSave)
  if (record.named && typeof values.name === 'string' && values.name !== '') saved.name = values.name
  return saved
}

// A building from a save, of a kind that is in the game (see isBuildingKind). A number its kind has gained since it was
// saved is its hits whole, or else 0; a list, empty; and slots it has gained, empty, at the end.
export function entityFromSave(saved: SavedEntity): Entity {
  const { id, x, y } = saved
  const kind = saved.kind as BuildingKind
  const dir = saved.dir as Direction
  if (kind === 'belt' || kind === 'extractor') {
    const lane = (saved.lane ?? []).map(([item, pos]) => ({ item, pos, prev: pos }))
    return { id, kind, x, y, dir, lane, shape: 'straight' }
  }
  const record = recordOf(kind)!
  const entity: Record<string, unknown> = { id, kind, x, y, dir }
  for (const field of record.fields) {
    const value = saved.numbers?.[field]
    entity[field] = typeof value === 'number' ? value : field === 'hp' ? BUILDINGS[kind].maxHp : 0
  }
  for (const list of record.lists) entity[list] = [...(saved.lists?.[list] ?? [])]
  if (record.slots !== undefined) {
    const slots = (saved.slots ?? []).map(slotFromSave)
    while (slots.length < record.slots) slots.push({ item: NO_ITEM, count: 0 })
    entity.inv = { slots, stack: STACK_SIZE } satisfies Inventory
  }
  if (record.named && saved.name) entity.name = saved.name
  return entity as Entity
}

export function dropToSave(drop: Drop): SavedDrop {
  const { id, item, count, x, y, born, data } = drop
  return { id, item, count, x, y, born, ...(data ? { data } : {}) }
}

export function dropFromSave(saved: SavedDrop): Drop {
  const { id, item, count, x, y, born, data } = saved
  return { id, item, count, x, y, born, ...(data ? { data } : {}) }
}

export function linkToSave(link: Link): SavedLink {
  const { id, from, to, fromChunk, toChunk, entry } = link
  return { id, from, to, fromChunk, toChunk, entry, ...(link.blocked ? { blocked: true } : {}) }
}

export function linkFromSave(saved: SavedLink): Link {
  const { id, from, to, fromChunk, toChunk } = saved
  const entry = (ENTRIES as readonly string[]).includes(saved.entry) ? (saved.entry as Entry) : 'back'
  return { id, from, to, fromChunk, toChunk, entry, blocked: saved.blocked === true }
}

// How to turn the numbers in a save into today's, list by list: by key (0 for one that is gone).
export type Remaps = { readonly [L in KeyedList]: (number: number) => number }

export function remapsFrom(saved: DataKeys): Remaps {
  const now = dataKeys()
  return Object.fromEntries(KEYED_LISTS.map((list) => [list, renumbering(saved[list] ?? [], now[list])])) as Remaps
}

// A building from a save, with its numbers put right (see Remaps): those that name something in the data (see
// `numberRefs`: what lies loose in the ground, a plot's crop, a barrel's liquid, the recipe a station is on), the items
// in its slots (and what they carry) and on its belt, and an altar's offerings. Undefined for something loose whose item
// is no longer in the game (it would give nothing, and there is nothing to draw).
export function remapEntity(saved: SavedEntity, remaps: Remaps): SavedEntity | undefined {
  const remap = remaps.items
  const numbers = { ...saved.numbers }
  for (const [field, list] of Object.entries(numberRefs(saved.kind as BuildingKind))) numbers[field] = remaps[list](numbers[field] ?? 0)
  if (saved.kind === 'loose' && numbers.item === NO_ITEM) return undefined
  // A barrel's process: its recipe's number, and how many lots of it (see processCode in machines.ts).
  if (saved.kind === 'barrel' && numbers.process !== undefined) {
    const recipe = remaps.barrel(numbers.process % 1000)
    numbers.process = recipe === 0 ? 0 : recipe + numbers.process - (numbers.process % 1000)
  }
  const copy: SavedEntity = { ...saved, ...(saved.numbers ? { numbers } : {}) }
  // An altar's offerings (see OFFERING_SIZE): an item's number, or minus a liquid's; one that is gone is dropped.
  const offerings = saved.lists?.offerings
  if (saved.kind === 'altar' && offerings) {
    const now = [...offerings]
    for (let i = 0; i + OFFERING_SIZE <= now.length; i += OFFERING_SIZE) {
      const what = now[i + 2]
      now[i + 2] = what > 0 ? remap(what) : what < 0 ? -remaps.liquids(-what) : 0
      if (now[i + 2] === 0) now[i + 3] = 0
    }
    copy.lists = { ...saved.lists, offerings: now }
  }
  if (saved.lane) copy.lane = saved.lane.flatMap(([item, pos]): Array<[number, number]> => (remap(item) === NO_ITEM ? [] : [[remap(item), pos]]))
  // An item that is gone leaves its slot empty; what each slot's item carries has its item numbers put right too.
  if (saved.slots) {
    copy.slots = saved.slots.map((slot): SavedSlot => {
      if (!slot) return null
      const item = remap(slot[0])
      if (item === NO_ITEM) return null
      const carried = slot[2] ? remapData(slot[2], remap) : undefined
      return carried ? [item, slot[1], carried] : [item, slot[1]]
    })
  }
  return copy
}

// An item on the ground from a save, with its item numbers put right (undefined, if its item is gone).
export function remapDrop(saved: SavedDrop, remap: (id: number) => number): SavedDrop | undefined {
  const item = remap(saved.item)
  if (item === NO_ITEM) return undefined
  const { data, ...rest } = saved
  const carried = data ? remapData(data, remap) : undefined
  return { ...rest, item, ...(carried ? { data: carried } : {}) }
}

// A player's things from a save, with what each item carries put right (item numbers as `items` has them).
export function remapPlayer(saved: PlayerSave, remap: (id: number) => number): PlayerSave {
  return {
    ...saved,
    inventory: saved.inventory.map((slot) => {
      if (!slot || slot.length !== 3) return slot
      const carried = remapData(slot[2], remap)
      return carried ? [slot[0], slot[1], carried] : [slot[0], slot[1]]
    }),
  }
}

export function savedInfo(save: WorldSave): SavedWorldInfo {
  return { code: save.code, name: save.name, seed: save.seed, savedAt: save.savedAt, players: Object.keys(save.players) }
}
