import {
  addItems,
  BUILDINGS,
  CAMPFIRE_FUEL,
  cloneInventory,
  fitsTool,
  GATE_OPEN,
  GATE_SHUT,
  gateIsOpen,
  getItem,
  handPut,
  isWithinReach,
  itemId,
  LOOM_RECIPES,
  loomState,
  RACK_OUTPUT,
  setSlot,
  STATION_KINDS,
  STATION_LAYOUT,
  STATION_RECIPES,
  stationCan,
  stationHasTool,
  stationTankOf,
  takeFromSlot,
  withNumbers,
  type BuildingKind,
  type Command,
  type EntityOf,
  type ItemId,
  type StationKind,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from './command-context.ts'
import { cast } from '../buildings/metalwork.ts'
import { startRitual } from '../buildings/rituals.ts'
import { moveItems, punchAt } from './building-acts.ts'

// What a player does to a building, by its kind: each kind's own rules, here and nowhere else (what it refuses and how
// goes in its rule too). A command names the building, and its kind's rule does the rest:
// - `use`: a right click (the `use` command), holding slot `slot` (-1: bare hands). The kinds that take one are those
//   marked `use` in buildings.ts, which the page sends `use` for: the two must agree (checked as this loads);
// - `work`: a recipe picked at it, Craft pressed (the `work` command): a station's recipe, an altar's ritual, what a
//   loom weaves;
// - `press`: one of its panel's buttons (the `machine` command): a fire lit or put out, a barrel sealed or opened;
// - `pour`: a bucket emptied on it that is not any of its tanks' (see tanks.ts: those are poured into by the `apply`
//   command for every kind alike), or something else used on it (the `apply` command): farmland watered, or composted.
// The building is in reach by then (see `byRule`), but for what its kind does from afar (`fromAfar`: a fence untied).
type Action = Extract<Command, { k: 'machine' }>['action']
type Rules<K extends BuildingKind> = {
  use?: (context: CommandContext, building: EntityOf<K>, slot: number) => CommandOutcome
  work?: (context: CommandContext, building: EntityOf<K>, recipe: number) => CommandOutcome
  press?: (context: CommandContext, building: EntityOf<K>, action: Action) => CommandOutcome
  pour?: (context: CommandContext, building: EntityOf<K>, slot: number) => CommandOutcome
  fromAfar?: readonly RuleName[]
}
type RuleName = 'use' | 'work' | 'press' | 'pour'

// A gate or a wooden door: shut it if it looks open now, open it if it looks shut; it stays so.
const gate: Rules<'gate' | 'wood-door'> = {
  use: (context, gate) => {
    const open = gateIsOpen(gate, context.players?.() ?? [context.player.position])
    context.emit({ t: 'set', entity: withNumbers(gate, { mode: open ? GATE_SHUT : GATE_OPEN }) })
    return { ok: true }
  },
}

// A bed (a sleeping bag, a straw mat, a bed): slept in, the player wakes up beside it when they are next knocked out.
const bed: Rules<'bed' | 'straw-mat' | 'wood-bed'> = {
  use: (context, bed) => {
    context.player.bed = { x: bed.x, y: bed.y }
    context.onSlept?.({ x: bed.x, y: bed.y })
    return { ok: true }
  },
}

// A fire (the campfire, the oven, the kiln, the bronze heater): lit, if it has fuel (or is still burning); or put out,
// when it takes no more fuel, but what it has caught burns on to the end (see `isBurning`).
const fire: Rules<'campfire' | 'oven' | 'kiln' | 'heater'> = {
  press: (context, fire, action) => {
    if (action !== 'light' && action !== 'douse') return { ok: false, why: 'nothing' }
    const fuel = fire.inv.slots[CAMPFIRE_FUEL]
    if (action === 'light' && (fuel.count === 0 || !getItem(fuel.item).fuel) && fire.burn <= 0) return { ok: false, why: 'noFuel' }
    context.emit({ t: 'set', entity: withNumbers(fire, { lit: action === 'light' ? 1 : 0 }) })
    return { ok: true }
  },
}

// A work station (the stump, the oak workbench and the rest: see stations.ts): the recipe picked, with the tool it
// needs. Making something else, that carries on, and this does not start. The tool it needs goes into the tool slot
// from the player's things (not used up), and whatever tool was there goes back to the player (a knife there and planks
// picked, the knife comes out and an axe goes in); it goes back to them once they have left and the station has
// stopped, if it is still there and they have room (see the room's upkeep.ts). The same recipe again keeps how far it
// had got; another starts afresh. Then it works on by itself, in lockstep, whoever is there (see `stepStation`);
// pressing Craft is being at it, for the tool it was lent.
function workStation(context: CommandContext, station: EntityOf<StationKind>, number: number): CommandOutcome {
  const { player } = context
  const recipe = STATION_RECIPES[station.kind][number - 1]
  if (!recipe) return { ok: false, why: 'noRecipe' }
  if (station.active !== 0 && station.recipe !== 0 && station.recipe !== recipe.number) return { ok: false, why: 'busy' }
  const inv = cloneInventory(station.inv)
  const mine = cloneInventory(player.inventory)
  let lent: ItemId | undefined
  if (!stationHasTool(station.kind, inv, recipe)) {
    const toolSlot = STATION_LAYOUT[station.kind].tool
    if (toolSlot === undefined) return { ok: false, why: 'needsTool' }
    const from = mine.slots.findIndex((slot) => slot.count > 0 && fitsTool(recipe, slot.item))
    if (from < 0) return { ok: false, why: 'needsTool' }
    const old = inv.slots[toolSlot]
    if (old.count > 0 && addItems(mine, old.item, old.count) < old.count) return { ok: false, why: 'full' }
    inv.slots[toolSlot] = { item: mine.slots[from].item, count: 1 }
    lent = mine.slots[from].item
    takeFromSlot(mine, from, 1)
  }
  if (!stationCan(station.kind, inv, recipe, stationTankOf(station))) return { ok: false, why: 'noWork' }
  player.inventory.slots = mine.slots
  const same = station.recipe === recipe.number
  context.emit({ t: 'set', entity: withNumbers({ ...station, inv }, { recipe: recipe.number, progress: same ? station.progress : 0, active: 1 }) })
  if (lent !== undefined) context.onToolLent?.(station.id, lent)
  player.using = station.id
  return { ok: true }
}
const station: Rules<StationKind> = { work: workStation }

// One of what is held put on a building with no panel (a drying rack, a stack of bricks), as `handPut` says it goes.
function putOne(context: CommandContext, building: EntityOf<'rack' | 'bricks'>, slot: number): CommandOutcome {
  const held = context.player.inventory.slots[slot]
  if (!held || held.count === 0) return { ok: false, why: 'nothing' }
  const put = handPut(building, held.item)
  if (put !== 'puts') return { ok: false, why: put ?? 'nothing' }
  return moveItems(context, building, 'put', held.item, 1, slot)
}

// A chair: sat in (see the room's `sit`), one player at a time, until a movement key stands them up.
const chair: Rules<'chair'> = {
  use: (context, chair) => {
    const why = context.sit?.(chair)
    return why ? { ok: false, why } : { ok: true }
  },
}

const RULES: { readonly [K in BuildingKind]?: Rules<K> } = {
  gate,
  'wood-door': gate,
  chair,
  bed,
  'straw-mat': bed,
  'wood-bed': bed,
  ...(Object.fromEntries(STATION_KINDS.map((kind) => [kind, station])) as { [K in StationKind]: Rules<K> }),
  campfire: fire,
  oven: fire,
  kiln: fire,
  heater: fire,
  // A fence: what is tied to it (an animal, a boat) is untied, the rope back in the player's things, however far off
  // the fence is (a rope wanders off with what is on it).
  fence: {
    use: (context, fence) => (context.animals.untie(context, fence.id) || context.boats.untie(fence.id) ? { ok: true } : { ok: false, why: 'notTied' }),
    fromAfar: ['use'],
  },
  // A drying rack: a dried hide is taken off it (as a hit does: it pops off onto the ground); else what is held (a hide)
  // is hung on it, one, if nothing is on it yet.
  rack: {
    use: (context, rack, slot) => (rack.inv.slots[RACK_OUTPUT].count > 0 ? punchAt(context, rack, slot) : putOne(context, rack, slot)),
  },
  // A stack of bricks: an unfired brick held is stacked on it, onto unfired bricks, up to its height; and the stack's
  // firing starts over (the whole stack fires at once).
  bricks: {
    use: (context, stack, slot) => {
      const outcome = putOne(context, stack, slot)
      const now = context.world.entity(stack.id)
      if (outcome.ok && now?.kind === 'bricks' && now.progress !== 0) context.emit({ t: 'set', entity: withNumbers(now, { progress: 0 }) })
      return outcome
    },
  },
  // An ingot mold put down: molten metal poured into it from the crucible held, or the hardened ingot taken out (see
  // metalwork.ts).
  mold: { use: cast },
  // An altar: a ritual started (see rituals.ts).
  altar: { work: startRitual },
  // A mechanical loom: what it weaves picked (see steam.ts): it makes it by itself from then on, while it has what it
  // takes and the steam (what it takes was put in by the page first, as at a station). Not while it is weaving another.
  loom: {
    work: (context, loom, number) => {
      const recipe = LOOM_RECIPES[number - 1]
      if (!recipe) return { ok: false, why: 'noRecipe' }
      if (loom.recipe === recipe.number) return { ok: true }
      if (loom.progress > 0 && loomState(loom) === 'weaving') return { ok: false, why: 'busy' }
      context.emit({ t: 'set', entity: withNumbers(loom, { recipe: recipe.number, progress: 0 }) })
      return { ok: true }
    },
  },
  // A barrel: sealed, or opened.
  barrel: {
    press: (context, barrel, action) => {
      if (action !== 'seal' && action !== 'unseal') return { ok: false, why: 'nothing' }
      context.emit({ t: 'set', entity: withNumbers(barrel, { sealed: action === 'seal' ? 1 : 0 }) })
      return { ok: true }
    },
  },
  // Farmland: a bucket of water waters it for good (the bucket left empty), or compost composts it for good (one used
  // up). It has one or the other, never both: compost on a watered plot takes the water's place, and water on a
  // composted one is refused, so a bucket poured by mistake never throws the compost away. The same again is refused,
  // keeping the bucket or the compost.
  plot: {
    pour: (context, plot, slot) => {
      const held = context.player.inventory.slots[slot]
      if (held && held.count > 0 && held.item === itemId('compost')) {
        if (plot.fertility > 0) return { ok: false, why: 'alreadyComposted' }
        takeFromSlot(context.player.inventory, slot, 1)
        context.emit({ t: 'set', entity: withNumbers(plot, { fertility: 100, water: 0 }) })
        return { ok: true }
      }
      if (!held || getItem(held.item).bucket !== 'water') return { ok: false, why: 'cannotApply' }
      if (plot.fertility > 0) return { ok: false, why: 'alreadyComposted' }
      if (plot.water > 0) return { ok: false, why: 'alreadyWatered' }
      setSlot(held, itemId('bucket'), 1)
      context.emit({ t: 'set', entity: withNumbers(plot, { water: 100 }) })
      return { ok: true }
    },
  },
}

for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
  const ruled = RULES[kind]?.use !== undefined
  if (ruled !== (BUILDINGS[kind].use === true))
    throw new Error(`"${kind}" ${ruled ? 'has a rule for a right click, but is not marked `use`' : 'is marked `use`, but has no rule for a right click'}`)
}

// Whether a kind has a rule for a bucket poured on it (see `pour`).
export function poursOn(kind: BuildingKind): boolean {
  return RULES[kind]?.pour !== undefined
}

// Building `id` (in reach, but for what its kind does from afar) done to by its kind's rule `rule`, with what the
// command gives it. One whose kind has no such rule is turned down.
export function byRule<R extends RuleName>(
  context: CommandContext,
  rule: R,
  id: number,
  given: Parameters<NonNullable<Rules<BuildingKind>[R]>>[2],
): CommandOutcome {
  const building = context.world.entity(id)
  if (!building) return { ok: false, why: 'missing' }
  const rules = RULES[building.kind] as Rules<BuildingKind> | undefined
  const done = rules?.[rule] as ((context: CommandContext, building: unknown, given: unknown) => CommandOutcome) | undefined
  if (!done) return { ok: false, why: 'nothing' }
  if (!rules?.fromAfar?.includes(rule) && !isWithinReach(context.player.position, building.x, building.y)) return { ok: false, why: 'reach' }
  return done(context, building, given)
}
