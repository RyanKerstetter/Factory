import { z } from 'zod'
import { BUILDING_KINDS } from './buildings.ts'
import { FLY_PERCENT_MAX, FLY_PERCENT_MIN } from './constants.ts'
import type { Command } from './commands.ts'
import { DAY_TICKS, MAX_CLOCK_SPEED } from './daylight.ts'
import { isItemId, NO_ITEM } from './items.ts'
import { PET_MODES } from './pets.ts'
import { ALL_KEYS } from './movement.ts'

// Checks for what a page sends the server, which the server trusts nothing of. Kept apart from protocol.ts so the
// page's bundle does not carry the validation library it never uses.

const int = z.number().int().safe()
const tile = int.min(-1_000_000).max(1_000_000)
// An item that is in the game (`realItem`), or that or NO_ITEM where a command allows "every kind" (`take`, `put`). An
// unknown number would make the item lookups a command does throw, taking the whole tick down with it. (The crucibles
// that hold something are numbered from FIRST_VARIANT_ID on: see crucible-items.ts.)
const realItem = int.refine((id) => isItemId(id), 'there is no such item')
const item = int.refine((id) => id === NO_ITEM || isItemId(id), 'there is no such item')
const slotRef = z.object({ id: int.min(0), i: int.min(0).max(255) })

export const CommandSchema = z.discriminatedUnion('k', [
  z.object({ k: z.literal('build'), x: tile, y: tile, kind: z.enum(BUILDING_KINDS as [string, ...string[]]), dir: int.min(0).max(3) }),
  z.object({ k: z.literal('remove'), id: int.min(1) }),
  z.object({ k: z.literal('take'), id: int.min(1), item, max: int.min(1).max(100_000) }),
  z.object({ k: z.literal('put'), id: int.min(1), item, max: int.min(1).max(100_000), slot: int.min(0).max(255).optional() }),
  z.object({ k: z.literal('slot'), from: slotRef, to: slotRef, count: int.min(1).max(100_000) }),
  z.object({ k: z.literal('drop'), from: slotRef, count: int.min(1).max(100_000), x: int, y: int }),
  z.object({ k: z.literal('punch'), id: int.min(1), slot: int.min(-1).max(255) }),
  z.object({ k: z.literal('attack'), slot: int.min(-1).max(255), x: int, y: int, seen: int.min(0).optional(), charged: z.literal(1).optional(), at: int.min(0).optional(), step: int.min(0).max(15).optional() }),
  z.object({ k: z.literal('charge'), slot: int.min(-1).max(255) }),
  z.object({ k: z.literal('craft'), recipe: int.min(1).max(1_000) }),
  z.object({ k: z.literal('work'), id: int.min(1), recipe: int.min(0).max(1_000) }),
  z.object({ k: z.literal('apply'), x: tile, y: tile, slot: int.min(0).max(255) }),
  z.object({ k: z.literal('machine'), id: int.min(1), action: z.enum(['light', 'douse', 'seal', 'unseal']) }),
  z.object({ k: z.literal('use'), id: int.min(0), hand: z.literal(true).optional() }),
  z.object({ k: z.literal('lift'), id: int.min(1) }),
  z.object({ k: z.literal('toggle'), id: int.min(1) }),
  z.object({ k: z.literal('interact'), animal: int.min(1), slot: int.min(-1).max(255) }),
  z.object({ k: z.literal('raftRope'), raft: int.min(1), slot: int.min(-1).max(255) }),
  z.object({ k: z.literal('tie'), fence: int.min(1), animal: int.min(1).optional(), raft: int.min(1).optional() }),
  z.object({ k: z.literal('untie'), fence: int.min(1) }),
  z.object({ k: z.literal('place'), x: tile, y: tile, slot: int.min(0).max(255), dir: int.min(0).max(3).optional(), at: z.object({ x: int, y: int }).optional() }),
  z.object({ k: z.literal('pvp'), on: z.boolean() }),
  z.object({ k: z.literal('items'), on: z.boolean() }),
  z.object({ k: z.literal('dayNight'), on: z.boolean() }),
  z.object({ k: z.literal('setTime'), time: z.number().finite().min(0).max(DAY_TICKS) }),
  z.object({ k: z.literal('clockSpeed'), speed: int.min(1).max(MAX_CLOCK_SPEED) }),
  z.object({ k: z.literal('give'), item: realItem, count: int.min(1).max(10_000) }),
  z.object({ k: z.literal('respawn'), at: z.enum(['spawn', 'bed']) }),
  z.object({ k: z.literal('eat'), slot: int.min(0).max(255) }),
  z.object({ k: z.literal('fly'), on: z.boolean(), percent: int.min(FLY_PERCENT_MIN).max(FLY_PERCENT_MAX) }),
  z.object({ k: z.literal('pet'), act: z.enum([...PET_MODES, 'pet']) }),
  z.object({ k: z.literal('sleep'), id: int.min(1) }),
  z.object({ k: z.literal('hold'), slot: int.min(-1).max(255) }),
  z.object({ k: z.literal('chest'), id: int.min(1), action: z.enum(['sort', 'stash']) }),
  z.object({ k: z.literal('rename'), id: int.min(1), name: z.string().max(64) }),
  z.object({ k: z.literal('warp'), id: int.min(1), to: int.min(1) }),
  z.object({ k: z.literal('crucible'), slot: int.min(0).max(255), action: z.enum(['put', 'take']), i: int.min(0).max(255) }),
  z.object({ k: z.literal('dig'), x: tile, y: tile, slot: int.min(0).max(255) }),
  z.object({ k: z.literal('hammer'), x: tile, y: tile, slot: int.min(0).max(255) }),
  z.object({ k: z.literal('release'), slot: int.min(0).max(255), x: int.min(-1_000_000_000).max(1_000_000_000), y: int.min(-1_000_000_000).max(1_000_000_000) }),
  z.object({ k: z.literal('lunchbox'), slot: int.min(0).max(255), action: z.enum(['put', 'take']), i: int.min(0).max(255), count: int.min(1).max(100_000), to: int.min(0).max(255).optional() }),
  z.object({ k: z.literal('cast'), id: int.min(1), slot: int.min(0).max(255) }),
  z.object({ k: z.literal('wrench'), id: int.min(1), dir: int.min(0).max(3), slot: int.min(0).max(255) }),
])

// Every command a page can send (see Command in commands.ts) has its check above: this does not compile if one is
// missing, or takes a field its check does not.
const everyCommandChecked: [Command] extends [z.infer<typeof CommandSchema>] ? true : never = true
void everyCommandChecked

export const RequestMessageSchema = z.object({
  s: int.min(1),
  r: z.discriminatedUnion('k', [
    z.object({ k: z.literal('cmd'), tick: int.min(0), c: CommandSchema }),
    z.object({ k: z.literal('desync'), chunk: int.min(0), tick: int.min(0), hash: int }),
  ]),
})

export const InputMessageSchema = z.object({
  i: z.array(z.tuple([int.min(1), int.min(0).max(ALL_KEYS)])).max(64),
})

export const JoinMessageSchema = z.object({
  code: z.string().min(1).max(12),
  name: z.string().max(24),
})

export const AckMessageSchema = z.object({ s: int.min(0) })
export const PingMessageSchema = z.object({ c: z.number().finite() })

export const NewGameSchema = z.object({
  name: z.string().max(40),
  seed: z.string().max(40).optional(),
  radius: z.number().int().optional(),
})
