import {
  CASTING_SLOT,
  castingStage,
  crucibleWith,
  crucibleWithout,
  isMolten,
  pourOut,
  addItems,
  cloneInventory,
  withNumbers,
  isWithinReach,
  takeFromSlot,
  setSlot,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from '../commands/command-context.ts'

// Metal by hand: a crucible in the player's things filled and emptied (its panel; what it holds is what it carries:
// see crucible.ts), and its molten metal poured into an ingot mold put down, or the ingot taken out once hardened.

// The crucible in a player's slot (its panel): one of what is in their slot `i` put in (`put`), or the thing at `i` in it
// taken out (`take`). What it holds is what it carries (see item-data.ts).
export function useCrucible(context: CommandContext, slot: number, action: 'put' | 'take', i: number): CommandOutcome {
  const { inventory } = context.player
  const held = inventory.slots[slot]
  if (!held || held.count === 0) return { ok: false, why: 'noCrucible' }
  if (action === 'put') {
    const from = inventory.slots[i]
    if (!from || from.count === 0 || i === slot) return { ok: false, why: 'nothing' }
    const filled = crucibleWith(held, from.item)
    if (typeof filled === 'string') return { ok: false, why: filled }
    takeFromSlot(inventory, i, 1)
    setSlot(held, filled.item, 1, filled.data)
    return { ok: true, moved: 1 }
  }
  const emptied = crucibleWithout(held, i)
  if (!emptied) return { ok: false, why: isMolten(held) ? 'molten' : 'nothing' }
  if (addItems(inventory, emptied.item, 1) === 0) return { ok: false, why: 'inventoryFull' }
  setSlot(held, emptied.crucible.item, 1, emptied.crucible.data)
  return { ok: true, moved: 1 }
}

// A right click on an ingot mold put down, holding slot `slot` (see crucible.ts): the ingot taken out once it has
// hardened (and the mold is gone); else, into an empty mold, one ingot's worth of a crucible's molten metal poured in,
// at once.
export function cast(context: CommandContext, id: number, slot: number): CommandOutcome {
  const { player, world } = context
  const mold = world.entity(id)
  if (!mold || mold.kind !== 'mold') return { ok: false, why: 'missing' }
  if (!isWithinReach(player.position, mold.x, mold.y)) return { ok: false, why: 'reach' }
  const { stage, ingot } = castingStage(mold)
  if (stage === 'done') {
    if (addItems(player.inventory, ingot, 1) === 0) return { ok: false, why: 'inventoryFull' }
    context.emit({ t: 'remove', id: mold.id })
    return { ok: true, moved: 1 }
  }
  if (stage === 'hardening') return { ok: false, why: 'hardening' }
  const held = player.inventory.slots[slot]
  const poured = held && held.count > 0 ? pourOut(held) : undefined
  if (!poured) return { ok: false, why: 'notMolten' }
  setSlot(held, poured.crucible.item, 1, poured.crucible.data)
  const inv = cloneInventory(mold.inv)
  inv.slots[CASTING_SLOT] = { item: poured.ingot, count: 1 }
  context.emit({ t: 'set', entity: withNumbers({ ...mold, inv }, { progress: 0 }) })
  return { ok: true }
}
