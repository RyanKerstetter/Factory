import {
  cloneInventory,
  getItem,
  isClosed,
  isStation,
  PUNCH_COOLDOWN_TICKS,
  RACK_OUTPUT,
  tileMiddle,
  toolIn,
  transferItems,
  weaponIn,
  type Entity,
  type Inventory,
  type ItemId,
  type Refusal,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from './command-context.ts'
import { hit } from '../combat/hits.ts'
import { giveDrops } from '../combat/drops.ts'

// What a player does to a building by hand that both the commands (commands.ts) and the building rules
// (building-rules.ts) need: moving items in or out of it, and hitting it.

// Why nothing can be taken out of a building or put into it by hand now, if it is closed (see `isClosed`): a sealed
// barrel, an altar in the middle of a ritual, or an ingot mold (only a right click works one: see `cast`).
export function closedRefusal(entity: Entity): Refusal | undefined {
  if (!isClosed(entity)) return undefined
  return entity.kind === 'barrel' ? 'sealed' : entity.kind === 'mold' ? 'noDeposit' : 'busy'
}

// Items moved between the player's inventory and a building's (in reach, open to it: see `take` and `put`, and the
// building rules that put one thing in: building-rules.ts): up to `max` of `item` (0: every kind), from slot `slot`
// first. Worked out on a copy of the building; the moves are sent, and change the real one the same way.
export function moveItems(
  context: CommandContext,
  entity: Entity & { inv: Inventory },
  way: 'take' | 'put',
  item: ItemId,
  max: number,
  slot?: number,
): CommandOutcome {
  const closed = closedRefusal(entity)
  if (closed) return { ok: false, why: closed }
  const moves = transferItems(context.player.inventory, { ...entity, inv: cloneInventory(entity.inv) } as Entity, item, max, way, slot)
  let moved = 0
  for (const [what, count, data] of moves) {
    context.emit({
      t: 'inv',
      id: entity.id,
      item: what,
      delta: way === 'take' ? -count : count,
      ...(data ? { data } : {}),
      // (Out of the slot clicked first, as `transferItems` took it.)
      ...(way === 'take' && slot !== undefined ? { slot } : {}),
    })
    moved += count
    // A tool put into a work station by hand, or taken out, is the player's to look after: it is no longer one Craft
    // lent it.
    if (isStation(entity) && getItem(what).tool) context.onToolHandled?.(entity.id)
  }
  return moved > 0 ? { ok: true, moved } : { ok: false, why: 'nothing' }
}

// A hit with what is in slot `slot` on something hittable in reach (see hits.ts), what it drops landing round it.
// Picking crops is not a punch: a whole field can be harvested as fast as the mouse goes over it. Nor is taking a dried
// hide off a drying rack (done with a right click as well as a hit).
export function punchAt(context: CommandContext, entity: Entity, slot: number): CommandOutcome {
  const { player } = context
  const harvest = (entity.kind === 'plot' && entity.crop !== 0) || (entity.kind === 'rack' && entity.inv.slots[RACK_OUTPUT].count > 0)
  if (!harvest && context.tick - player.lastPunchTick < PUNCH_COOLDOWN_TICKS) return { ok: false, why: 'tooSoon' }
  const result = hit(context, entity, toolIn(player.inventory, slot), weaponIn(player.inventory, slot))
  if ('refused' in result) return { ok: false, why: result.refused }
  if (!harvest) player.lastPunchTick = context.tick
  return { ok: true, moved: giveDrops(context, tileMiddle(entity.x, entity.y), entity.id, result.drops) }
}
