import {
  ALTAR_RECIPES,
  altarBusy,
  altarRoomFor,
  ALTAR_CORE,
  altarHas,
  altarHasLiquid,
  ritualFraction,
  type AltarSurroundings,
  BEE_BOX,
  boxMakes,
  colonyOf,
  CAMPFIRE_CHARCOAL,
  CAMPFIRE_COOK,
  CAMPFIRE_COOKED,
  CAMPFIRE_FUEL,
  countIn,
  BARREL_OUTPUT,
  BARREL_SOLIDS,
  barrelFraction,
  burnFraction,
  BARREL_RECIPES,
  barrelHow,
  barrelPlan,
  type Barrel,
  matchName,
  bucketFor,
  ANY_LIQUID,
  stationTankOf,
  tankAmount,
  tankLiquid,
  tanksOf,
  type StationTank,
  type Tanked,
  LIQUIDS,
  matches,
  type Match,
  cookFraction,
  cookingOf,
  isBurning,
  holdsMetal,
  MELT_INDEX,
  fireRecipes,
  countOf,
  type FireKind,
  fitsTool,
  getItem,
  HEAT_MAX,
  haveForStation,
  ITEMS,
  STATION_LAYOUT,
  STATION_RECIPES,
  TPS,
  BOILER,
  boilerState,
  LOOM_INPUTS,
  LOOM_OUTPUT,
  LOOM_RECIPES,
  loomState,
  type PipeNetInfo,
  type StationKind,
  type Entity,
  type EntityOf,
  type Inventory,
  type ItemId,
} from '@factory/shared'
import { liquidLook } from '../../ui/liquids.ts'
import type { MachineView } from '../../ui/inventory-view.ts'
import type { BookEntry, BookLiquid } from '../../ui/recipe-book.ts'

// A machine's heat, as a gauge.
const heatGauge = (heat: number): MachineView['gauges'][number] => ({ label: 'Heat', fraction: heat / HEAT_MAX, text: `${heat}°`, tone: 'heat' })

// What each machine's panel shows (see MachineView): its slots, gauges, what it is doing, its buttons, and its recipes
// at the side. `player` is the player's inventory and `inv` the machine's, both as they will be once what has been
// asked for is done. What it is doing shows in its progress arrow and gauges, not in words.
export function machineView(entity: Entity, player: Inventory, inv: Inventory, around: MachineSurroundings = {}): MachineView | undefined {
  return (PANELS[entity.kind] as Panel<Entity['kind']> | undefined)?.view(entity, player, inv, around)
}

// What is round a machine, for those that hang on it: what is on the pedestals and in the barrels round an altar, which
// its rituals count, and whether there is a sunflower near a bee box.
export type MachineSurroundings = { altar?: AltarSurroundings; flowers?: boolean }

// How far a machine is through what it is doing, 0 to 1, drawn between the factory's last tick and the next. (One the
// server runs, an altar, comes as it is drawn now: see FactoryMirror.drawn.)
export function machineProgress(entity: Entity, alpha: number): number | undefined {
  return (PANELS[entity.kind] as Panel<Entity['kind']> | undefined)?.progress?.(entity, alpha)
}

// A kind's panel (see machineView), and how far through what it is doing it is (see machineProgress), if it shows.
type Panel<K extends Entity['kind']> = {
  view(entity: EntityOf<K>, player: Inventory, inv: Inventory, around: MachineSurroundings): MachineView
  progress?(entity: EntityOf<K>, alpha: number): number
}

// The tool slot first (marked as one; the alchemy table and the disassembly table have none), then what it works from,
// then what comes out (the disassembly table's four); one with a tank (the alchemy table): what is in it.
const station: Panel<StationKind> = {
  view: (entity, player, inv) => {
    const layout = STATION_LAYOUT[entity.kind]
    const tank = stationTankOf(entity)
    return {
      inputs: [...(layout.tool === undefined ? [] : [{ index: layout.tool, tool: true }]), ...layout.inputs.map((index) => ({ index }))],
      outputs: layout.outputs.map((index) => ({ index })),
      gauges: tankGauges(entity),
      buttons: [],
      recipes: { title: STATION_BOOK_TITLES[entity.kind], action: 'Craft', entries: stationBook(entity.kind, player, inv, tank) },
      status: stationStatus(entity.kind, entity.recipe, entity.active),
    }
  },
  progress: (entity, alpha) => {
    const recipe = STATION_RECIPES[entity.kind][entity.recipe - 1]
    return recipe && entity.active ? Math.min(1, (entity.progress + alpha) / recipe.ticks) : 0
  },
}

// What any fire shows: its flame, how hot it is, and the button that lights it or puts it out.
const burning = (entity: EntityOf<FireKind>): Pick<MachineView, 'flame' | 'gauges' | 'buttons'> => ({
  flame: isBurning(entity) ? burnFraction(entity) : 0,
  gauges: [heatGauge(entity.heat)],
  buttons: [{ id: 'fire', label: entity.lit ? 'Put out' : 'Light', disabled: false, primary: !entity.lit }],
})

// What cooks above, the flame, the fuel under it.
const fire: Panel<'campfire' | 'oven' | 'kiln'> = {
  view: (entity, player, inv) => ({
    inputs: [{ index: CAMPFIRE_COOK }, { index: CAMPFIRE_FUEL }],
    outputs: [{ index: CAMPFIRE_COOKED }, { index: CAMPFIRE_CHARCOAL }],
    ...burning(entity),
    recipes: { title: FIRE_BOOK_TITLES[entity.kind], action: 'Craft', entries: fireBook(entity.kind, player, inv, entity.heat) },
    status: fireStatus(entity.kind, entity.inv, entity.heat),
  }),
  progress: (entity) => cookFraction(entity),
}

const PANELS: { readonly [K in Entity['kind']]?: Panel<K> } = {
  altar: {
    view: (entity, _player, inv, around) => {
      const busy = altarBusy(entity)
      const making = ALTAR_RECIPES[entity.recipe - 1]
      // Its own slot (for a lich core: see ALTAR_CORE), and what a ritual makes.
      return {
        inputs: [{ index: ALTAR_CORE }],
        outputs: [{ index: 0 }],
        gauges: [],
        buttons: [],
        recipes: { title: 'Rituals', action: busy ? '' : 'Craft', entries: altarBook({ ...entity, inv }, around.altar) },
        status: making ? `Performing the ritual of ${matchName(making.output).toLowerCase()}` : 'Not performing a ritual',
      }
    },
    progress: (entity) => ritualFraction(entity),
  },
  stump: station,
  'oak-workbench': station,
  'palm-workbench': station,
  carpenter: station,
  pottery: station,
  anvil: station,
  'alchemy-table': station,
  'disassembly-table': station,
  campfire: fire,
  oven: fire,
  kiln: fire,
  // Only fuel (its flame over it) and the charcoal its logs leave: it cooks nothing, it only heats.
  heater: {
    view: (entity) => ({
      inputs: [{ index: CAMPFIRE_FUEL }],
      outputs: [{ index: CAMPFIRE_CHARCOAL }],
      ...burning(entity),
      status: entity.lit ? 'Heating' : isBurning(entity) ? 'Burning out' : 'Not lit',
    }),
  },
  // Its queen and its workers, and their honeycomb.
  beebox: {
    view: (entity, _player, inv, around) => ({
      inputs: [{ index: BEE_BOX.queen }, { index: BEE_BOX.workers }],
      outputs: [{ index: BEE_BOX.honeycomb }],
      gauges: [],
      buttons: [],
      status: beeBoxStatus({ ...entity, inv }, around.flowers === true),
    }),
  },
  // No slots: water is piped in (or poured in by the bucket), steam piped out.
  boiler: {
    view: (entity) => ({
      inputs: [],
      outputs: [],
      gauges: [...tankGauges(entity), { ...heatGauge(entity.heat), text: `${entity.heat}° (boils at ${BOILER.heat}°)` }],
      buttons: [],
      status: BOILER_STATUS[boilerState(entity)],
    }),
  },
  loom: {
    view: (entity, player, inv) => {
      const state = loomState({ ...entity, inv })
      const making = LOOM_RECIPES[entity.recipe - 1]
      return {
        inputs: LOOM_INPUTS.map((index) => ({ index })),
        outputs: [{ index: LOOM_OUTPUT }],
        gauges: tankGauges(entity),
        buttons: [],
        recipes: { title: 'Loom recipes', action: 'Craft', entries: loomBook(player, inv) },
        status:
          making && state === 'weaving'
            ? `Weaving ${matchName(making.output, making.count > 1).toLowerCase()}`
            : making && state === 'noSteam'
              ? 'Waiting for steam'
              : 'Not weaving',
      }
    },
    progress: (entity, alpha) => {
      const recipe = LOOM_RECIPES[entity.recipe - 1]
      return recipe && loomState(entity) === 'weaving' ? (entity.progress + alpha) / recipe.ticks : recipe ? entity.progress / recipe.ticks : 0
    },
  },
  barrel: {
    view: (entity, player, inv) => ({
      inputs: BARREL_SOLIDS.map((index) => ({ index })),
      outputs: [{ index: BARREL_OUTPUT }],
      gauges: [...tankGauges(entity), heatGauge(entity.heat)],
      buttons: [{ id: 'sealing', label: entity.sealed ? 'Unseal' : 'Seal', disabled: false, primary: !entity.sealed }],
      recipes: { title: 'Barrel', action: '', entries: barrelBook(player, inv, entity.liquid, entity.amount, entity.heat) },
      status: barrelStatus(entity),
    }),
    progress: (entity) => barrelFraction(entity),
  },
}

// The heading over each station's recipes.
const STATION_BOOK_TITLES: Readonly<Record<StationKind, string>> = {
  stump: 'Stump recipes',
  'oak-workbench': 'Oak workbench recipes',
  'palm-workbench': 'Palm workbench recipes',
  carpenter: "Carpenter's bench recipes",
  pottery: 'Pottery station recipes',
  anvil: 'Anvil recipes',
  'disassembly-table': 'Take apart',
  'alchemy-table': 'Alchemy table recipes',
}
const FIRE_BOOK_TITLES: Readonly<Record<FireKind, string>> = { campfire: 'Campfire', oven: 'Oven', kiln: 'Kiln', heater: 'Bronze heater' }

// What a boiler is doing, in a few words.
const BOILER_STATUS: Readonly<Record<ReturnType<typeof boilerState>, string>> = {
  boiling: 'Boiling water into steam',
  noWater: 'Not boiling: no water',
  cold: 'Not boiling: not hot enough',
  full: 'Not boiling: full of steam',
}

// A gauge for each of a building's tanks that keeps buckets (see tanks.ts): what is in it out of what it holds, named
// for its liquid ("Liquid" for one that keeps any, with what it holds now), in that liquid's colour.
function tankGauges(entity: Tanked): MachineView['gauges'] {
  return tanksOf(entity.kind)
    .filter((tank) => tank.field !== undefined)
    .map((tank) => {
      const amount = tankAmount(entity, tank)
      const any = tank.liquid === ANY_LIQUID
      const liquid = LIQUIDS[tankLiquid(entity, tank)] || LIQUIDS[tank.liquid] || ''
      const label = any ? 'Liquid' : `${liquid[0].toUpperCase()}${liquid.slice(1)}`
      const text = any && amount === 0 ? 'empty' : `${amount}/${tank.holds} ${any ? liquid : `bucket${tank.holds === 1 ? '' : 's'}`}`
      return { label, fraction: amount / tank.holds, text, tone: liquidLook(liquid).tone }
    })
}

// A pipe's panel: what its whole network holds (sent by the server, which alone keeps it: `net` is undefined until it
// has said), out of how much it can hold, and how many pipes are in it and how many of their ends take in and give out.
export function pipeView(net: PipeNetInfo | undefined): MachineView {
  const liquid = net && net.fluid ? LIQUIDS[net.fluid] : ''
  const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`
  return {
    inputs: [],
    outputs: [],
    gauges: net
      ? [
          {
            label: 'Network',
            fraction: net.capacity > 0 ? net.amount / net.capacity : 0,
            text: `${net.amount}/${plural(net.capacity, 'bucket')}${liquid ? ` of ${liquid}` : ''}`,
            tone: liquid ? liquidLook(liquid).tone : 'plain',
          },
        ]
      : [],
    buttons: [],
    status: net ? `${plural(net.pipes, 'pipe')} · ${plural(net.inputs, 'input')} · ${plural(net.exports, 'export')}` : 'Looking at the network…',
  }
}

// What a machine is doing now, in a few words for the foot of its panel ("Crafting planks", "Taking apart a skewer";
// "Not crafting" while it is idle).
function stationStatus(kind: StationKind, recipe: number, active: boolean | number): string {
  const making = active ? STATION_RECIPES[kind][recipe - 1] : undefined
  if (making?.products) return `Taking apart ${matchName(making.output).toLowerCase()}`
  return making ? `Crafting ${matchName(making.output, making.count > 1).toLowerCase()}` : 'Not crafting'
}
function fireStatus(kind: FireKind, inv: Inventory, heat: number): string {
  const raw = inv.slots[CAMPFIRE_COOK]
  const cooks = raw.count > 0 ? cookingOf(raw.item, kind, raw.data) : undefined
  // A crucible in a kiln whose mix does not melt.
  if (!cooks && kind === 'kiln' && raw.count > 0 && holdsMetal(raw)) return 'Not melting'
  if (!cooks) return kind === 'oven' ? 'Not baking' : kind === 'kiln' ? 'Not firing' : 'Not cooking'
  const what = matchName(raw.item).toLowerCase()
  if (raw.count < cooks.need) return `Needs ${cooks.need} ${matchName(raw.item, true).toLowerCase()}`
  if (cooks.index === MELT_INDEX) return heat >= cooks.heat ? 'Melting' : `Waiting for ${cooks.heat}° to melt`
  if (kind === 'kiln') return heat >= cooks.heat ? `Firing ${what}` : `Waiting for ${cooks.heat}° to fire ${what}`
  if (cooks.smoke) return heat >= cooks.heat ? `Making smoke from ${what}` : `Waiting for ${cooks.heat}° to make smoke from ${what}`
  return heat >= cooks.heat ? `${cooks.oven ? 'Baking' : 'Cooking'} ${what}` : `Waiting for ${cooks.heat}° to cook ${what}`
}
function beeBoxStatus(box: EntityOf<'beebox'>, flowers: boolean): string {
  if (colonyOf(box).workers === 0) return 'Needs a worker bee'
  const makes = boxMakes(box)
  if (!makes) return 'Full of honeycomb'
  if (!flowers) return 'No sunflowers nearby'
  return makes === 'worker' ? 'Raising workers' : 'Making honeycomb'
}
function barrelStatus(barrel: Barrel): string {
  const plan = barrelPlan(barrel, false)
  if (!plan.recipe || !plan.ready) return 'Not making anything'
  const made = plan.recipe.output ? matchName(plan.recipe.output, true) : LIQUIDS[plan.recipe.liquidOut || plan.recipe.liquidInto]
  return `Making ${made.toLowerCase()}`
}

function entry(
  id: number,
  category: string,
  output: ItemId,
  count: number,
  inputs: BookEntry['inputs'],
  seconds?: number,
  tool?: { name: string; have: boolean },
): BookEntry {
  return {
    id,
    category,
    output,
    count,
    inputs,
    ...(tool ? { tool } : {}),
    ...(seconds !== undefined ? { seconds } : {}),
    ready: inputs.every((input) => input.have >= input.need) && (tool?.have ?? true),
  }
}

// How often (ms) an "any of a kind" ingredient shows the next item of the kind.
const CYCLE_MS = 1_000

// An ingredient in a book, `have` of it to hand: an item as itself; "#tag" (any item with the tag) named for the kind,
// its picture going through every item of it, one a second.
function ingredient(match: Match, need: number, have: number): BookEntry['inputs'][number] {
  if (typeof match !== 'string') return { item: match, need, have }
  const kind = ITEMS.filter((item) => matches(match, item.id))
  const shown = kind[Math.floor(Date.now() / CYCLE_MS) % Math.max(1, kind.length)]?.id ?? 0
  return { item: shown, need, have, label: `Any ${match.slice(1)} (${shown ? getItem(shown).name : '…'})` }
}

// A station's recipes (the stump's, the oak workbench's), in the order their categories first come, and in each, what
// it has from the smaller stations first and what is new at it last (see `level` in stations.ts). What the player has
// counts what is already in the station (what it made before, in its output slot, too: Craft uses that first), and a
// tool it needs counts whether it is on the player or in the station's tool slot (it goes in when Craft is pressed, and
// is not used up). A recipe that takes a liquid (from the alchemy table's tank) shows it among what it takes, had if
// the tank holds it. One that takes something apart (the disassembly table's) is shown as what it takes apart, and
// what it gives is listed under that.
function stationBook(kind: StationKind, player: Inventory, inv: Inventory, tank?: StationTank): BookEntry[] {
  const layout = STATION_LAYOUT[kind]
  const recipes = STATION_RECIPES[kind]
  const categories = [...new Set(recipes.map((recipe) => recipe.category))]
  return [...recipes]
    .sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category) || a.level - b.level)
    .map((recipe) => ({
      ...entry(
        recipe.number,
        recipe.category,
        recipe.output,
        recipe.count,
        [
          ...recipe.inputs.map(([match, need]) =>
            ingredient(
              match,
              need,
              haveForStation(player, inv, match, recipe.output === inv.slots[layout.output]?.item ? layout.inputs : [...layout.inputs, layout.output]),
            ),
          ),
          ...(recipe.liquid
            ? [
                {
                  item: bucketFor(recipe.liquid),
                  need: 1,
                  have: tank?.liquid === recipe.liquid ? tank.amount : 0,
                  liquid: bookLiquid(recipe.liquid),
                  label: `A bucket of ${LIQUIDS[recipe.liquid]} (poured into the table)`,
                },
              ]
            : []),
        ],
        recipe.ticks / TPS,
        recipe.tool
          ? {
              name: `${recipe.tool[0].toUpperCase()}${recipe.tool.slice(1)}${(recipe.tier ?? 1) > 1 ? `, tier ${recipe.tier} or better` : ''} (kept)`,
              have: [...player.slots, layout.tool === undefined ? undefined : inv.slots[layout.tool]].some(
                (slot) => slot !== undefined && slot.count > 0 && fitsTool(recipe, slot.item),
              ),
            }
          : undefined,
      ),
      ...(recipe.products ? { gives: recipe.products.map(([item, count]) => ({ item, count })) } : {}),
    }))
}

// A loom's recipes (see steam.ts): what each takes, and what the player has to hand (in their inventory and already in
// the loom). The steam it weaves on is not shown: it is piped in as the loom goes.
function loomBook(player: Inventory, inv: Inventory): BookEntry[] {
  return LOOM_RECIPES.map((recipe) => {
    const inputs: Array<BookEntry['inputs'][number]> = recipe.inputs.map(([match, need]) =>
      ingredient(match, need, haveForStation(player, inv, match, LOOM_INPUTS)),
    )
    return entry(recipe.number, recipe.category, recipe.output, recipe.count, inputs, recipe.ticks / TPS)
  })
}

// What a campfire, an oven or a kiln cooks (and how hot it has to be: it is `heat` now; what only an oven can; a kiln
// fires its own). What burns away into smoke (leaves) shows smoke as what it makes.
function fireBook(kind: FireKind, player: Inventory, inv: Inventory, heat: number): BookEntry[] {
  return fireRecipes(kind).map((recipe) => ({
    ...entry(
      recipe.index,
      kind === 'kiln' ? 'Firing' : recipe.oven ? 'Baking' : 'Cooking',
      recipe.smoke ? recipe.input : recipe.into,
      1,
      [ingredient(recipe.input, recipe.need, haveForStation(player, inv, recipe.input, [CAMPFIRE_COOK]))],
      recipe.ticks / TPS,
    ),
    ...(recipe.smoke ? { outputSmoke: true } : {}),
    heat: { need: recipe.heat, now: heat },
  }))
}

// An altar's rituals: what it takes from the altar itself (a lich core) counted in the altar's own slot, each ingredient
// on the pedestals round it, each liquid in the barrels round it. One can be started when everything is there, nothing
// else is under way, and there is room on the altar for what it makes.
function altarBook(altar: Parameters<typeof altarRoomFor>[0] & { recipe: number }, around: AltarSurroundings | undefined): BookEntry[] {
  const nothing: AltarSurroundings = { pedestals: [], barrels: [] }
  const seen = around ?? nothing
  return ALTAR_RECIPES.map((recipe) => {
    const inputs: Array<BookEntry['inputs'][number]> = []
    if (recipe.onAltar) {
      const own = altar.inv.slots[ALTAR_CORE]
      inputs.push({
        ...ingredient(recipe.onAltar.item, recipe.onAltar.count, own && own.item === recipe.onAltar.item ? own.count : 0),
        label: `${getItem(recipe.onAltar.item).name} (on the altar)`,
      })
    }
    inputs.push(...recipe.inputs.map(([match, need]) => ingredient(match, need, altarHas(seen, match))))
    for (const [liquid, need] of recipe.liquids) {
      inputs.push({ item: bucketFor(liquid), need, have: altarHasLiquid(seen, liquid), liquid: bookLiquid(liquid) })
    }
    return {
      id: recipe.number,
      category: 'Rituals',
      output: recipe.output,
      count: recipe.count,
      inputs,
      seconds: recipe.ticks / TPS,
      how: recipe.onAltar ? 'From the altar, and the pedestals and barrels round it' : 'From the pedestals and barrels round the altar',
      ready: inputs.every((input) => input.have >= input.need) && !altarBusy(altar) && altarRoomFor(altar, recipe),
    }
  })
}

// How a liquid looks in a book.
function bookLiquid(liquid: number): BookLiquid {
  const name = LIQUIDS[liquid] || 'water'
  return { name, tone: liquidLook(name).tone }
}

// What a barrel makes (see data/recipes/barrel.json). A liquid shows as itself (what the player has counts what is in
// the barrel and the buckets of it they carry); a "#tag" ingredient as the kind, its picture going through every item of
// it, one a second; and the heat a recipe needs, against how hot the barrel is (`heat`).
function barrelBook(player: Inventory, inv: Inventory, liquid: number, amount: number, heat: number): BookEntry[] {
  const everySlot = [...player.slots.keys()]
  const solid = (match: Match): number =>
    countIn(player, everySlot, (item) => matches(match, item)) + countIn(inv, BARREL_SOLIDS, (item) => matches(match, item))
  return BARREL_RECIPES.map((recipe) => {
    const inputs: Array<BookEntry['inputs'][number]> = []
    if (recipe.liquid) {
      const bucket = bucketFor(recipe.liquid)
      inputs.push({
        item: bucket,
        need: recipe.liquidPerSolid || recipe.liquidMin,
        have: (liquid === recipe.liquid ? amount : 0) + countOf(player, bucket),
        liquid: bookLiquid(recipe.liquid),
      })
    }
    for (const [match, need] of recipe.solids) inputs.push(ingredient(match, need, solid(match)))
    for (const [match, per] of recipe.perBucket) inputs.push(ingredient(match, per, solid(match)))
    const how = barrelHow(recipe)
    // A dry recipe: nothing liquid may be in the barrel.
    const dry = recipe.dry ? { ok: amount === 0 } : undefined
    // The liquid it makes, if it makes one rather than an item: one it turns its liquid into, or makes from solids.
    const madeLiquid = recipe.liquidOut || recipe.liquidInto
    return {
      id: recipe.number,
      category: recipe.sealed ? 'Sealed' : 'Open',
      output: recipe.output || bucketFor(madeLiquid),
      ...(recipe.output ? {} : { outputLiquid: bookLiquid(madeLiquid) }),
      count: recipe.output || recipe.liquidOut ? recipe.count : 1,
      inputs,
      ...(recipe.heat ? { heat: { need: recipe.heat, now: heat } } : {}),
      ...(dry ? { dry } : {}),
      seconds: recipe.ticks / TPS,
      how: how.text,
      ready: inputs.every((input) => input.have >= input.need) && heat >= recipe.heat && (dry?.ok ?? true),
    }
  })
}
