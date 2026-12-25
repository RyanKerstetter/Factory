import {
  ALTAR_RECIPES,
  altarBusy,
  altarRoomFor,
  altarSurroundings,
  flatOfferings,
  offeringsOf,
  planRitual,
  dropToState,
  entityToState,
  BARREL_CAPACITY,
  LIQUID_NONE,
  withNumbers,
  isWithinReach,
  SUB,
  type Entity,
  altarHasCore,
  ALTAR_CORE,
  fitsIn,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from '../commands/command-context.ts'

// An altar's rituals as the players start and stop them (see altar.ts for what a ritual is, and server-machines.ts for
// one going on): what it takes comes off the pedestals and out of the barrels round it at once, and goes back if it is
// stopped. The server starts one again by itself when it ends (see ServerMachines).

// Starts a ritual at an altar (see altar.ts): everything it takes comes off the pedestals and out of the barrels round
// it at once, and the altar keeps what came from where (its offerings, for showing it) and works through it on its own.
// What is on the altar need not be cleared first, so long as what the ritual makes fits with it (more of the same).
export function startRitual(context: CommandContext, altar: Extract<Entity, { kind: 'altar' }>, number: number): CommandOutcome {
  const { player } = context
  if (!isWithinReach(player.position, altar.x, altar.y)) return { ok: false, why: 'reach' }
  const recipe = ALTAR_RECIPES[number - 1]
  if (!recipe) return { ok: false, why: 'noRecipe' }
  if (altarBusy(altar)) return { ok: false, why: 'busy' }
  if (!altarRoomFor(altar, recipe)) return { ok: false, why: 'altarFull' }
  if (!drawRitual(context, altar, recipe)) return { ok: false, why: 'ritualLacking' }
  return { ok: true }
}

// Takes what a ritual needs off the pedestals and out of the barrels round an altar and sets it going (the altar as it
// is otherwise), or gives false if they do not hold it all.
export function drawRitual(
  context: Pick<CommandContext, 'world' | 'emit'>,
  altar: Extract<Entity, { kind: 'altar' }>,
  recipe: (typeof ALTAR_RECIPES)[number],
): boolean {
  const { world } = context
  const around = altarSurroundings(altar.x, altar.y, (x, y) => world.entityAt(x, y))
  const plan = planRitual(recipe, around)
  if (!plan || !altarHasCore(altar, recipe)) return false
  // What each barrel gives, all together (one barrel can give to more than one offering).
  const drawn = new Map<number, number>()
  for (const offering of plan) {
    if (offering.item) context.emit({ t: 'inv', id: offering.id, item: offering.item, delta: -offering.count })
    else drawn.set(offering.id, (drawn.get(offering.id) ?? 0) + offering.count)
  }
  for (const [id, count] of drawn) {
    const barrel = world.entity(id)
    if (barrel?.kind !== 'barrel') continue
    const amount = Math.max(0, barrel.amount - count)
    context.emit({ t: 'set', entity: withNumbers(barrel, { amount, liquid: amount === 0 ? LIQUID_NONE : barrel.liquid }) })
  }
  const offerings = flatOfferings(plan.map(({ id: _id, ...offering }) => offering))
  // (What it takes from the altar itself, a lich core, stays in its own slot till the end: see `finishRitual`.)
  context.emit({ t: 'set', entity: entityToState({ ...altar, recipe: recipe.number, progress: 0, glow: 0, offerings }) })
  return true
}

// Stops an altar's ritual before its end, as what it takes from the altar itself is taken out: it makes nothing, and
// what it took goes back where it came from, each item onto its pedestal and each liquid into its barrel (an item with
// no room there, or no pedestal, onto the ground there; a liquid with no barrel to take it is spilt).
function stopRitual(context: CommandContext, altar: Extract<Entity, { kind: 'altar' }>): void {
  const { world } = context
  for (const offering of offeringsOf(altar.offerings)) {
    const x = altar.x + offering.dx
    const y = altar.y + offering.dy
    const there = world.entityAt(x, y)
    if (offering.item) {
      if (there?.kind === 'pedestal' && fitsIn(there.inv, 0, offering.item, offering.count))
        context.emit({ t: 'inv', id: there.id, item: offering.item, delta: offering.count })
      else
        context.emit({
          t: 'dropAdd',
          drop: dropToState({
            id: context.drops.nextId(),
            item: offering.item,
            count: offering.count,
            x: x * SUB + SUB / 2,
            y: y * SUB + SUB / 2,
            born: context.tick,
          }),
        })
      continue
    }
    if (there?.kind !== 'barrel' || (there.liquid !== LIQUID_NONE && there.liquid !== offering.liquid)) continue
    context.emit({ t: 'set', entity: withNumbers(there, { amount: Math.min(BARREL_CAPACITY, there.amount + offering.count), liquid: offering.liquid }) })
  }
  context.emit({ t: 'set', entity: entityToState({ ...altar, recipe: 0, progress: 0, glow: 0, offerings: [] }) })
}

// An altar in the middle of a ritual, if `entity` is one and taking `item` out of it (what the ritual takes from the
// altar itself) would stop it: stopped, and the altar as it is now. Otherwise `entity` as it is.
export function stoppedFor<E extends Entity>(context: CommandContext, entity: E, item: number | undefined): E {
  if (entity.kind !== 'altar' || !altarBusy(entity)) return entity
  const core = entity.inv.slots[ALTAR_CORE]
  if (!core || core.count === 0 || (item !== undefined && core.item !== item)) return entity
  stopRitual(context, entity)
  return (context.world.entity(entity.id) as E | undefined) ?? entity
}
