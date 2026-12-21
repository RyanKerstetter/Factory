import { BEES } from '../bees.ts'
import { BUILDINGS, type BuildingKind, type FireKind } from '../buildings.ts'
import { CHEST_SLOTS, FEEDER_SLOTS, MINER_SLOTS, SEEDLING_STAGES, TPS } from '../constants.ts'
import { PLANT_GROWTH, SAPLING_STAGES, SPROUT_STAGES } from '../plants.ts'
import { getCrop } from '../crops.ts'
import type { Direction } from '../geometry.ts'
import { addItems, countOf, createInventory, inventoryFromWire, inventoryToWire, inventoryTotals, removeItems, roomFor, type Inventory } from '../inventory.ts'
import { ARMOR_SLOTS, getItem, NO_ITEM, stackLimit, type ItemId } from '../items.ts'
import {
  BARREL_SLOTS,
  BARREL_SOLIDS,
  CAMPFIRE_COOK,
  CAMPFIRE_FUEL,
  CAMPFIRE_SLOTS,
  cookingOf,
  BRICK_FIRING,
  BRICKS_SLOT,
  BRICKS_SLOTS,
  bricksRefusal,
  RACK_INPUT,
  RACK_SLOTS,
  rackRefusal,
  stepBarrel,
  stepBricks,
  stepCampfire,
  stepRack,
} from '../machines.ts'
import { ALTAR_CORE, ALTAR_CORE_ITEMS, stepAltar } from '../altar.ts'
import { CASTING_SLOTS, holdsMetal, stepMold } from '../crucible.ts'
import { isStationKind, STATION_LAYOUT, STATION_RECIPES, STATION_TANKS, stationCan, stationMake, stationSlotsFor, type StationKind, type StationTank } from '../stations.ts'
import { LOOM_INPUTS, LOOM_SLOTS, loomTakes, stepBoiler, stepLoom } from '../steam.ts'
import { stepLane, type BeltShape, type LaneItem } from './belt.ts'
import type { Hasher } from './hash.ts'

// A building or a plant in the simulation. Its state is plain data, so it can be hashed, sent and copied.
type EntityBase = { id: number; x: number; y: number; dir: Direction }

// A belt or an extractor (a belt that also pulls from the inventory behind it, through a link like any other).
// `shape` follows from the links into it (see `FactoryWorld.refreshShape`), so it is not sent or hashed.
export type BeltEntity = EntityBase & { kind: 'belt' | 'extractor'; lane: LaneItem[]; shape: BeltShape }
export type MinerEntity = EntityBase & { kind: 'miner'; ore: ItemId; progress: number; inv: Inventory }
// A chest, and the name a player gave it (shown when it is hovered; not part of the simulation's hash).
export type ChestEntity = EntityBase & { kind: 'chest'; hp: number; inv: Inventory; name?: string }
// What is only the hits it has left in it: a bush, a rock, a tuft of grass, a fence, a bed (a sleeping bag, a straw mat
// or a bed), a torch, the ice door, a well, a worker skeleton (waiting: it does nothing yet), the target dummy, the
// meadow's and the desert's plants and rocks, a cobweb, wild frostgrass, a wall or a floor (any kind, the pyramid's
// sandstone walls too), the furniture, and what keeps each camp. A new kind like these is only a name here (see RECORDS).
export const PLAIN_KINDS = [
  'bush', 'rock', 'grass', 'fence', 'bed', 'straw-mat', 'wood-bed', 'torch', 'door', 'well', 'worker', 'dummy', 'sunflower',
  'clay', 'copper-rock', 'tin-rock', 'cactus', 'sand', 'cobweb', 'wood-wall', 'stone-wall', 'brick-wall', 'wood-floor',
  'stone-floor', 'table', 'chair', 'low-table', 'round-table', 'skeleton-camp', 'goblin-camp', 'tomb', 'frostgrass',
  'sandstone-wall', 'palm-tree',
] as const satisfies readonly BuildingKind[]
export type PlainKind = (typeof PLAIN_KINDS)[number]
export type PlainEntity = EntityBase & { kind: PlainKind; hp: number }
// A waystone, and the name a player gave it (what other waystones list it as; not part of the simulation's hash).
export type WaystoneEntity = EntityBase & { kind: 'waystone'; hp: number; name?: string }
// Something stuck in the ground, to be knocked loose by a hit (a piece of flint). `item` and `count` are what it gives.
export type LooseEntity = EntityBase & { kind: 'loose'; item: ItemId; count: number }
// A gate or a wooden door, and its mode (GATE_AUTO, GATE_OPEN or GATE_SHUT: see fences.ts).
export type GateEntity = EntityBase & { kind: 'gate' | 'wood-door'; hp: number; mode: number }
// A tree: the chopping it has left in it, and the punches towards knocking the next stick (or bark) loose.
export type TreeEntity = EntityBase & { kind: 'tree'; hp: number; punches: number }
// A sapling, a berry sprout, a sunflower seedling, a young cactus or a young palm, which grows a stage on each of its
// random ticks and becomes a tree (after SAPLING_STAGES), a bush (after SPROUT_STAGES), a sunflower (after
// SEEDLING_STAGES), a cactus or a palm tree (after its `growTicks` in data/plants.json).
export type SaplingEntity = EntityBase & { kind: YoungKind; stage: number }
export type YoungKind = 'sapling' | 'sprout' | 'seedling' | 'young-cactus' | 'young-palm'
export function isYoungKind(kind: string): kind is YoungKind {
  return kind === 'sapling' || kind === 'sprout' || kind === 'seedling' || kind === 'young-cactus' || kind === 'young-palm'
}
// A clump of mushrooms: how many bulbs it has (one to start with), and the random ticks since it grew its last (it grows
// another every `growTicksPerBulb`, up to `bulbs`: see data/plants.json).
export type MushroomEntity = EntityBase & { kind: 'mushroom'; bulbs: number; growth: number }
// A beehive, wild or a bee box (see the server's bees.ts): its hits, how much honey is in it (honeycombs), how many
// worker bees live in it (in it or out and about), and whether its queen is in it (1) or not (0: it stands empty for a
// queen looking for a home).
export type HiveEntity = EntityBase & { kind: 'hive' | 'beebox'; hp: number; honey: number; bees: number; queen: number }
// Farmland: the crop in it (its number in crops.json, 0 for none), how far it has grown (in GROWTH_STEP a random
// tick, more when watered and fertilised), and how watered and how fertilised it is (0 to 100, falling over time).
export type PlotEntity = EntityBase & { kind: 'plot'; hp: number; crop: number; growth: number; water: number; fertility: number }
// A work station, the stump or the workbench (see stations.ts): its tool, input and output slots (STATION_LAYOUT), the
// recipe picked (its index in its station's list, plus one; 0 for none), how many ticks into it it is, and whether it
// is working (1) or waiting for Craft to be pressed (0).
// One with a tank (the alchemy table: see STATION_TANKS) also has the liquid in it (its number in LIQUIDS) and how many
// buckets.
export type StationEntity = EntityBase & { kind: StationKind; hp: number; inv: Inventory; recipe: number; progress: number; active: number; liquid?: number; amount?: number }
// A feed trough: what is in it for the animals.
export type FeederEntity = EntityBase & { kind: 'feeder'; hp: number; inv: Inventory }
// A campfire, an oven, a kiln or a bronze heater (see machines.ts).
export type CampfireEntity = EntityBase & {
  kind: FireKind
  hp: number
  inv: Inventory
  lit: number
  burn: number
  target: number
  heat: number
  cook: number
  burnt: number
  burning: number
}
// A barrel (see machines.ts): its liquid (its number in LIQUIDS, 0 for none) and how many buckets of it, whether it is
// sealed, what it is working on and how far, and the heat it gets from a fire beside it.
export type BarrelEntity = EntityBase & {
  kind: 'barrel'
  hp: number
  inv: Inventory
  liquid: number
  amount: number
  sealed: number
  process: number
  progress: number
  heat: number
  // The heat it gets from a fire over a chunk's edge (see BORDER_HEAT_STEP).
  border: number
}
// A drying rack (see machines.ts).
export type RackEntity = EntityBase & { kind: 'rack'; hp: number; inv: Inventory; progress: number; heat: number; border: number }
// A stack of bricks (see machines.ts): how far it has fired (in ticks at speed 1), and how fast it fires now, from a fire
// in its chunk or (`border`) over the chunk's edge.
export type BricksEntity = EntityBase & { kind: 'bricks'; hp: number; inv: Inventory; progress: number; speed: number; border: number }
// An ingot mold put down (see crucible.ts): its one slot (the mold, then the ingot cast in it), and the ticks since it
// was poured. It has no panel: nothing goes in or out of it but by a right click (see `isClosed`).
export type MoldEntity = EntityBase & { kind: 'mold'; hp: number; inv: Inventory; progress: number }
// A pedestal: one slot, for anything, which an altar beside it can draw on (see altar.ts).
export type PedestalEntity = EntityBase & { kind: 'pedestal'; hp: number; inv: Inventory }
// An armour stand: three slots, one for each piece of armour (head, body, feet, as a player wears them: ARMOR_SLOTS),
// which it wears on show.
export type ArmorStandEntity = EntityBase & { kind: 'armor-stand'; hp: number; inv: Inventory }
// An altar (see altar.ts): its two slots (what a ritual makes, and its own slot for a lich core: ALTAR_CORE), the ritual it is working through (its index in ALTAR_RECIPES, plus one; 0 for
// none) and how far, how long it still glows after one, and what the ritual took from where (its offerings, sent after
// its numbers).
export type AltarEntity = EntityBase & { kind: 'altar'; hp: number; inv: Inventory; recipe: number; progress: number; glow: number; offerings: number[] }
// A bronze boiler (see steam.ts): its buckets of water and steam, how far through boiling the next bucket it is, and the
// heat it gets from a fire beside it (in its chunk, or `border`: over a chunk's edge, as a barrel's). It has no slots.
export type BoilerEntity = EntityBase & { kind: 'boiler'; hp: number; inv: Inventory; water: number; steam: number; progress: number; heat: number; border: number }
// A mechanical loom (see steam.ts): its slots, the recipe picked (its index in LOOM_RECIPES, plus one; 0 for none), how
// many ticks into it it is, and its buckets of steam.
export type LoomEntity = EntityBase & { kind: 'loom'; hp: number; inv: Inventory; recipe: number; progress: number; steam: number }
// A copper pipe: its hits, and its four ends (two bits each, by Direction: see pipes.ts).
export type PipeEntity = EntityBase & { kind: 'pipe'; hp: number; ends: number }

// The machines: buildings whose state is their slots and a row of numbers, in this order (how they are sent, saved
// and hashed), and how many slots each has. A new machine is a kind here, its entity type above, and what it does each
// tick in `stepEntity`.
const STATION_FIELDS = ['hp', 'recipe', 'progress', 'active'] as const
const FIRE_FIELDS = ['hp', 'lit', 'burn', 'target', 'heat', 'cook', 'burnt'] as const
const MACHINE_FIELDS = {
  stump: STATION_FIELDS,
  workbench: STATION_FIELDS,
  carpenter: STATION_FIELDS,
  pottery: STATION_FIELDS,
  anvil: STATION_FIELDS,
  'alchemy-table': [...STATION_FIELDS, 'liquid', 'amount'],
  campfire: FIRE_FIELDS,
  oven: FIRE_FIELDS,
  kiln: FIRE_FIELDS,
  heater: FIRE_FIELDS,
  boiler: ['hp', 'water', 'steam', 'progress', 'heat', 'border'],
  loom: ['hp', 'recipe', 'progress', 'steam'],
  barrel: ['hp', 'liquid', 'amount', 'sealed', 'process', 'progress', 'heat', 'border'],
  rack: ['hp', 'progress', 'heat', 'border'],
  bricks: ['hp', 'progress', 'speed', 'border'],
  mold: ['hp', 'progress'],
  pedestal: ['hp'],
  altar: ['hp', 'recipe', 'progress', 'glow'],
  'armor-stand': ['hp'],
} as const
export type MachineKind = keyof typeof MACHINE_FIELDS
// How many numbers an altar has before its offerings.
export const ALTAR_NUMBERS = MACHINE_FIELDS.altar.length
export const MACHINE_SLOTS: Readonly<Record<MachineKind, number>> = {
  stump: STATION_LAYOUT.stump.slots,
  workbench: STATION_LAYOUT.workbench.slots,
  carpenter: STATION_LAYOUT.carpenter.slots,
  pottery: STATION_LAYOUT.pottery.slots,
  anvil: STATION_LAYOUT.anvil.slots,
  'alchemy-table': STATION_LAYOUT['alchemy-table'].slots,
  campfire: CAMPFIRE_SLOTS,
  oven: CAMPFIRE_SLOTS,
  kiln: CAMPFIRE_SLOTS,
  heater: CAMPFIRE_SLOTS,
  boiler: 0,
  loom: LOOM_SLOTS,
  barrel: BARREL_SLOTS,
  rack: RACK_SLOTS,
  bricks: BRICKS_SLOTS,
  mold: CASTING_SLOTS,
  pedestal: 1,
  // What a ritual makes, and the altar's own slot (see ALTAR_CORE).
  altar: 2,
  'armor-stand': ARMOR_SLOTS.length,
}
export type MachineEntity = StationEntity | CampfireEntity | BarrelEntity | RackEntity | BricksEntity | MoldEntity | PedestalEntity | AltarEntity | BoilerEntity | LoomEntity | ArmorStandEntity

export function isMachineKind(kind: string): kind is MachineKind {
  return Object.hasOwn(MACHINE_FIELDS, kind)
}

export function isMachine(entity: Entity): entity is MachineEntity {
  return isMachineKind(entity.kind)
}

// What takes heat from a fire beside it (a barrel, a drying rack, a boiler), or fires by one (a stack of bricks): each
// also keeps what reaches it from a fire over its chunk's edge (`border`, which the server sends: see BORDER_HEAT_STEP).
export const HEATED_KINDS = ['barrel', 'rack', 'bricks', 'boiler'] as const
export type HeatedEntity = BarrelEntity | RackEntity | BricksEntity | BoilerEntity
export function isHeated(entity: Entity | undefined): entity is HeatedEntity {
  return entity !== undefined && (HEATED_KINDS as readonly string[]).includes(entity.kind)
}

// A crop grows GROWTH_STEP on each random tick, as much again while its plot is watered, and up to that much again for
// being fertilised (in proportion to how much). Watering lasts a set time, WATERED_SECONDS: a plot's water (100 when
// watered) falls a point every WATER_FALL_EVERY ticks, the same on every page (see Chunk.step). Fertility falls
// FERTILITY_FALL a random tick, to nothing.
export const GROWTH_STEP = 10
export const WATERED_SECONDS = 180
export const WATER_FALL_EVERY = Math.round((WATERED_SECONDS * TPS) / 100)
const FERTILITY_FALL = 4

// What a young plant grows into, and how many random ticks it takes.
export const GROWS_INTO = {
  sapling: { kind: 'tree', stages: SAPLING_STAGES },
  sprout: { kind: 'bush', stages: SPROUT_STAGES },
  seedling: { kind: 'sunflower', stages: SEEDLING_STAGES },
  'young-cactus': { kind: 'cactus', stages: PLANT_GROWTH.cactus.growTicks },
  'young-palm': { kind: 'palm-tree', stages: PLANT_GROWTH.palm.growTicks },
} as const
export type Entity =
  | BeltEntity
  | MinerEntity
  | ChestEntity
  | TreeEntity
  | PlainEntity
  | GateEntity
  | SaplingEntity
  | MushroomEntity
  | PlotEntity
  | FeederEntity
  | MachineEntity
  | LooseEntity
  | WaystoneEntity
  | HiveEntity
  | PipeEntity

export function isBeltLike(entity: Entity): entity is BeltEntity {
  return entity.kind === 'belt' || entity.kind === 'extractor'
}

// Whether it is a work station (the stump, the workbench: see stations.ts).
export function isStation(entity: Entity): entity is StationEntity {
  return isStationKind(entity.kind)
}

export function hasInventory(entity: Entity): entity is MinerEntity | ChestEntity | FeederEntity | MachineEntity {
  return 'inv' in entity
}

export function isNatural(entity: Entity): entity is TreeEntity | PlainEntity | SaplingEntity | MushroomEntity | HiveEntity {
  return BUILDINGS[entity.kind].natural
}

// Whether hitting it does anything: a plant or a rock, or something a player put down.
export function isHittable(entity: Entity): boolean {
  return BUILDINGS[entity.kind].natural || BUILDINGS[entity.kind].breakable
}

// The hits something has left in it, or 0 for anything that is not hit.
export function hpOf(entity: Entity): number {
  if ('hp' in entity) return entity.hp
  return isYoungKind(entity.kind) || entity.kind === 'mushroom' ? 1 : 0
}

// ---- what each kind is, as it is made, sent, saved and hashed
//
// Every building is its ID, kind, tile and facing, and then, by its kind: a belt's items (`lane`); a machine's slots and
// numbers (`inv`, and `n` in the order of MACHINE_FIELDS); or, for anything else, what RECORDS says: its numbers by
// name, in the order they are hashed in (`fields`), then its slots, if it has any (`slots`: how many), and its name, if
// it can be given one (`named`: not hashed). `start` is what a new one's numbers are, besides its hits (whole) and 0.
type RecordKind = Exclude<Entity['kind'], MachineKind | 'belt' | 'extractor'>
type Shape<K extends RecordKind> = {
  readonly fields: ReadonlyArray<Exclude<keyof EntityOf<K>, keyof EntityBase | 'kind' | 'inv' | 'name'>>
  readonly slots?: number
  readonly named?: true
  readonly start?: (ore: ItemId) => Readonly<Record<string, number>>
}
// (A shape as the code that goes through any of them sees it.)
type AnyShape = { readonly fields: readonly string[]; readonly slots?: number; readonly named?: true; readonly start?: (ore: ItemId) => Readonly<Record<string, number>> }
const HITS_ONLY: Shape<PlainKind> = { fields: ['hp'] }
const GROWING: Shape<YoungKind> = { fields: ['stage'] }
const RECORDS: { readonly [K in RecordKind]: Shape<K> } = {
  ...(Object.fromEntries(PLAIN_KINDS.map((kind) => [kind, HITS_ONLY])) as { [K in PlainKind]: Shape<K> }),
  miner: { fields: ['ore', 'progress'], slots: MINER_SLOTS, start: (ore) => ({ ore }) },
  chest: { fields: ['hp'], slots: CHEST_SLOTS, named: true },
  tree: { fields: ['hp', 'punches'] },
  waystone: { fields: ['hp'], named: true },
  gate: { fields: ['hp', 'mode'] },
  'wood-door': { fields: ['hp', 'mode'] },
  // What lies loose gives `ore` (the item), one of it.
  loose: { fields: ['item', 'count'], start: (ore) => ({ item: ore, count: 1 }) },
  sapling: GROWING,
  sprout: GROWING,
  seedling: GROWING,
  'young-cactus': GROWING,
  'young-palm': GROWING,
  // A clump of mushrooms starts with one.
  mushroom: { fields: ['bulbs', 'growth'], start: () => ({ bulbs: 1 }) },
  // A wild hive has its colony in it; a bee box stands empty until a queen moves in.
  hive: { fields: ['hp', 'honey', 'bees', 'queen'], start: () => ({ bees: BEES.workers, queen: 1 }) },
  beebox: { fields: ['hp', 'honey', 'bees', 'queen'] },
  plot: { fields: ['hp', 'crop', 'growth', 'water', 'fertility'] },
  feeder: { fields: ['hp'], slots: FEEDER_SLOTS },
  // Its ends are set as it joins what is beside it (see the server's pipes.ts).
  pipe: { fields: ['hp', 'ends'] },
}

// A new building or plant. `ore` is what is under it, which only a miner cares about (and what lies loose is).
export function createEntity(id: number, kind: BuildingKind, x: number, y: number, dir: Direction, ore: ItemId): Entity {
  const facing = BUILDINGS[kind].rotatable ? dir : 0
  const hp = BUILDINGS[kind].maxHp
  if (kind === 'belt' || kind === 'extractor') return { id, kind, x, y, dir: facing, lane: [], shape: 'straight' }
  if (isMachineKind(kind)) return machineFrom(kind, id, x, y, facing, createInventory(MACHINE_SLOTS[kind]), MACHINE_FIELDS[kind].map((field) => (field === 'hp' ? hp : 0)))
  const shape = RECORDS[kind] as AnyShape
  const start = shape.start?.(ore) ?? {}
  const entity: Record<string, unknown> = { id, kind, x, y, dir: facing }
  for (const field of shape.fields) entity[field] = field === 'hp' ? hp : (start[field] ?? 0)
  if (shape.slots !== undefined) entity.inv = createInventory(shape.slots)
  return entity as Entity
}

function machineFrom(kind: MachineKind, id: number, x: number, y: number, dir: Direction, inv: Inventory, values: readonly number[]): MachineEntity {
  const machine: Record<string, unknown> = { id, kind, x, y, dir, inv }
  MACHINE_FIELDS[kind].forEach((field, i) => (machine[field] = values[i] ?? 0))
  // An altar's offerings come after its numbers.
  if (kind === 'altar') machine.offerings = values.slice(MACHINE_FIELDS.altar.length)
  return machine as MachineEntity
}

// A machine's state with some of its numbers changed (by name), for a `set` event.
export function withMachine(machine: MachineEntity, changes: Readonly<Record<string, number>>): EntityState {
  const fields: readonly string[] = MACHINE_FIELDS[machine.kind]
  const values = machineValues(machine).map((value, i) => changes[fields[i]] ?? value)
  return { id: machine.id, kind: machine.kind, x: machine.x, y: machine.y, dir: machine.dir, inv: inventoryToWire(machine.inv), n: values }
}

function machineValues(machine: MachineEntity): number[] {
  const values = MACHINE_FIELDS[machine.kind].map((field) => (machine as unknown as Record<string, number>)[field])
  return machine.kind === 'altar' ? [...values, ...machine.offerings] : values
}

// Phase A for one building: what each kind does on its own, without anything around it, by kind. A kind not here only
// changes when something is done to it (or on a random tick: see `randomTick`), and a chunk does not step it at all
// (see `stepsEachTick`), so nearly all of a world (its trees and rocks) costs nothing a tick. A new building that works
// by itself each tick is a step here.
// (An intersection, not Extract: a belt and an extractor share one type whose kind is either.)
export type EntityOf<K extends Entity['kind']> = Entity & { kind: K }
const STEPS: { readonly [K in Entity['kind']]?: (entity: EntityOf<K>) => void } = {
  belt: (belt) => stepLane(belt.lane),
  extractor: (extractor) => stepLane(extractor.lane),
  miner: stepMiner,
  stump: stepStation,
  workbench: stepStation,
  carpenter: stepStation,
  pottery: stepStation,
  anvil: stepStation,
  'alchemy-table': stepStation,
  campfire: stepCampfire,
  oven: stepCampfire,
  kiln: stepCampfire,
  heater: stepCampfire,
  boiler: stepBoiler,
  loom: stepLoom,
  barrel: stepBarrel,
  rack: stepRack,
  bricks: stepBricks,
  mold: stepMold,
  altar: stepAltar,
}

export function stepEntity(entity: Entity): void {
  ;(STEPS[entity.kind] as ((entity: Entity) => void) | undefined)?.(entity)
}

// Whether a chunk steps a kind of building every tick: one with a step (see STEPS), or farmland (its water dries
// on the clock: see Chunk.step).
export function stepsEachTick(kind: Entity['kind']): boolean {
  return STEPS[kind] !== undefined || kind === 'plot'
}

// How many ticks a miner takes to dig one of an item: its `mineTicks`, or MINE_TICKS for one that has none (the
// factory's ores, which had them, are gone).
export const MINE_TICKS = 60
export function mineTicksOf(item: ItemId): number {
  return getItem(item).mineTicks || MINE_TICKS
}

// A miner digs, unless its store is full (it waits until something takes from it).
function stepMiner(miner: MinerEntity): void {
  if (roomFor(miner.inv, miner.ore, 1) === 0) return
  miner.progress++
  if (miner.progress >= mineTicksOf(miner.ore)) {
    miner.progress = 0
    addItems(miner.inv, miner.ore, 1)
  }
}

// A random tick (see RANDOM_TICKS_PER_CHUNK): a crop in a garden
// plot grows (faster watered and fertilised), and the plot dries out and its fertility fades; a sapling, sprout or
// seedling or young cactus grows a stage, and after its last it is a tree, a bush, a sunflower or a cactus, which is given back to be put in its
// place (same ID, same tile); a clump of mushrooms grows towards its next bulb.
// Anything else is left as it is.
export function randomTick(entity: Entity): Entity | undefined {
  if (entity.kind === 'plot') {
    const crop = getCrop(entity.crop)
    if (crop && entity.growth < growthNeeded(crop.growTicks)) {
      const step = GROWTH_STEP + (entity.water > 0 ? GROWTH_STEP : 0) + Math.floor((entity.fertility * GROWTH_STEP) / 100)
      entity.growth = Math.min(growthNeeded(crop.growTicks), entity.growth + step)
    }
    entity.fertility = Math.max(0, entity.fertility - FERTILITY_FALL)
    return undefined
  }
  if (entity.kind === 'mushroom') {
    const { bulbs, growTicksPerBulb } = PLANT_GROWTH.mushroom
    if (entity.bulbs >= bulbs) return undefined
    entity.growth++
    if (entity.growth >= growTicksPerBulb) {
      entity.growth = 0
      entity.bulbs++
    }
    return undefined
  }
  if (entity.kind !== 'sapling' && entity.kind !== 'sprout' && entity.kind !== 'seedling' && entity.kind !== 'young-cactus' && entity.kind !== 'young-palm') return undefined
  const grows = GROWS_INTO[entity.kind]
  entity.stage++
  if (entity.stage < grows.stages) return undefined
  return createEntity(entity.id, grows.kind, entity.x, entity.y, 0, 0)
}

// How much growth a crop needs, from how many plain random ticks it takes.
export function growthNeeded(growTicks: number): number {
  return growTicks * GROWTH_STEP
}

// Whether farmland's crop is fully grown.
export function cropIsGrown(plot: PlotEntity): boolean {
  const crop = getCrop(plot.crop)
  return crop !== undefined && plot.growth >= growthNeeded(crop.growTicks)
}

// Which of a building's slots an item put in by hand can go to, and how many fit in each: a station's tool goes to its
// tool slot and what it works on to its input slots; a campfire (or an oven, or a kiln) takes fuel and what it can cook
// in their own slots (a bronze heater, fuel only: it cooks nothing); a loom what its recipes work from; a barrel any
// solid; a drying rack one hide, while nothing else is on it (see rackRefusal); a stack of bricks unfired bricks, up to
// its height (see bricksRefusal); an armour stand a piece of armour, in the slot for where it is worn. Nothing goes into a machine's output
// slots by hand. Anything else takes whatever fits.
function slotsFor(entity: Entity & { inv: Inventory }, item: ItemId): { slots: readonly number[]; limit: number } | undefined {
  const limit = stackLimit(item, entity.inv.stack)
  if (isStationKind(entity.kind)) {
    const route = stationSlotsFor(entity.kind, item)
    return route ? { slots: route.slots, limit: route.limit ?? limit } : undefined
  }
  switch (entity.kind) {
    case 'campfire':
    case 'oven':
    case 'kiln':
    case 'heater': {
      // A crucible with metal in it goes in a kiln to melt, whether its mix melts or not (the kiln's panel says).
      if (entity.kind === 'kiln' && holdsMetal(item)) return { slots: [CAMPFIRE_COOK], limit: 1 }
      // Something that is both fuel and cooked (leaves, which smoke) goes to be cooked first, then on the fire.
      const cooks = cookingOf(item, entity.kind) !== undefined
      if (getItem(item).fuel) return { slots: cooks ? [CAMPFIRE_COOK, CAMPFIRE_FUEL] : [CAMPFIRE_FUEL], limit }
      return cooks ? { slots: [CAMPFIRE_COOK], limit } : undefined
    }
    case 'barrel':
      return { slots: BARREL_SOLIDS, limit }
    case 'rack':
      return rackRefusal(entity, item) === undefined ? { slots: [RACK_INPUT], limit: 1 } : undefined
    case 'bricks':
      return bricksRefusal(entity, item) === undefined ? { slots: [BRICKS_SLOT], limit: BRICK_FIRING.most } : undefined
    case 'pedestal':
      // One slot, for anything.
      return { slots: [0], limit }
    case 'altar':
      // Only what a ritual takes from the altar itself (a lich core), into its own slot; nothing into what it makes.
      return ALTAR_CORE_ITEMS.has(item) ? { slots: [ALTAR_CORE], limit } : undefined
    case 'loom':
      return loomTakes(item) ? { slots: LOOM_INPUTS, limit } : undefined
    case 'armor-stand': {
      const worn = getItem(item).armor?.slot
      return worn ? { slots: [ARMOR_SLOTS.indexOf(worn)], limit: 1 } : undefined
    }
    default:
      return undefined
  }
}

// Whether a building takes nothing in and gives nothing out for now: a sealed barrel, an altar in the middle of a
// ritual; and an ingot mold ever (only a right click pours into it or takes the ingot out: see the server's `cast`).
export function isClosed(entity: Entity): boolean {
  return (entity.kind === 'barrel' && entity.sealed !== 0) || (entity.kind === 'altar' && entity.recipe !== 0) || entity.kind === 'mold'
}

// How many of `item` slot `index` of a building takes by hand (0: none: not that item, or an output slot, or a sealed
// barrel).
export function slotLimitIn(entity: Entity, index: number, item: ItemId): number {
  if (!hasInventory(entity) || isClosed(entity)) return 0
  if (!entity.inv.slots[index]) return 0
  const route = slotsFor(entity, item)
  if (!route) return entity.kind === 'chest' || entity.kind === 'feeder' || entity.kind === 'miner' ? stackLimit(item, entity.inv.stack) : 0
  return route.slots.includes(index) ? route.limit : 0
}

// How many of `item`, up to `wanted`, a building would take by hand.
export function roomInBuilding(entity: Entity, item: ItemId, wanted: number): number {
  if (!hasInventory(entity)) return 0
  if (isClosed(entity)) return 0
  const route = slotsFor(entity, item)
  if (!route) return entity.kind === 'chest' || entity.kind === 'feeder' || entity.kind === 'miner' ? roomFor(entity.inv, item, wanted) : 0
  let room = 0
  for (const index of route.slots) {
    const slot = entity.inv.slots[index]
    if (slot.count === 0) room += route.limit
    else if (slot.item === item) room += Math.max(0, route.limit - slot.count)
  }
  return Math.min(wanted, room)
}

// Puts up to `count` of `item` into a building, where `roomInBuilding` says it goes: onto stacks of it first, then into
// empty slots. Gives how many went in.
export function addToBuilding(entity: Entity, item: ItemId, count: number): number {
  if (!hasInventory(entity)) return 0
  const route = slotsFor(entity, item)
  if (!route) return roomInBuilding(entity, item, count) > 0 ? addItems(entity.inv, item, count) : 0
  let left = Math.min(count, roomInBuilding(entity, item, count))
  const moved = left
  for (const pass of ['same', 'empty'] as const) {
    for (const index of route.slots) {
      const slot = entity.inv.slots[index]
      if (left === 0) break
      if (pass === 'same' ? slot.count === 0 || slot.item !== item : slot.count !== 0) continue
      // (A stack already at or over the slot's limit, put there some other way, takes no more: never fewer.)
      const put = Math.min(left, route.limit - slot.count)
      if (put <= 0) continue
      slot.item = item
      slot.count += put
      left -= put
    }
  }
  return moved - left
}

// Takes up to `count` of `item` out of a building. Gives how many came out. A sealed barrel gives nothing.
export function takeFromBuilding(entity: Entity, item: ItemId, count: number): number {
  if (!hasInventory(entity) || isClosed(entity)) return 0
  return removeItems(entity.inv, item, count)
}

// Moves up to `max` of `item` (NO_ITEM: of every kind, in item order) between a player's inventory and a building's, as
// the `take` and `put` commands do: as much as there is, and as fits where it goes. Changes both, and gives each kind
// moved and how many. The server runs it on a copy of the building and sends the moves; the page runs it to show them.
// Put in, it comes out of the player's ordinary slots only, never their food, ammunition, armour or trash slots
// (`putSlots`): unless `fromSlot` is the slot clicked, which goes first, whatever it is.
export function transferItems(player: Inventory, building: Entity, item: ItemId, max: number, way: 'take' | 'put', fromSlot?: number): Array<[ItemId, number]> {
  if (!hasInventory(building)) return []
  const kinds =
    item === NO_ITEM
      ? way === 'take'
        ? inventoryTotals(building.inv).map((total) => total.item)
        : [...new Set(putSlots(player, NO_ITEM, fromSlot).map((index) => player.slots[index].item))].sort((a, b) => a - b)
      : [item]
  const moves: Array<[ItemId, number]> = []
  let left = max
  for (const kind of kinds) {
    if (left === 0) break
    const sources = way === 'put' ? putSlots(player, kind, fromSlot) : []
    const have = way === 'take' ? countOf(building.inv, kind) : sources.reduce((sum, index) => sum + player.slots[index].count, 0)
    const room = way === 'take' ? roomFor(player, kind, left) : roomInBuilding(building, kind, left)
    const count = Math.min(left, have, room)
    if (count <= 0) continue
    // Only what really moves (a sealed barrel gives and takes nothing).
    const moved = way === 'take' ? takeFromBuilding(building, kind, count) : addToBuilding(building, kind, count)
    if (moved <= 0) continue
    if (way === 'take') addItems(player, kind, moved)
    else {
      let out = moved
      for (const index of sources) {
        const slot = player.slots[index]
        const taken = Math.min(out, slot.count)
        slot.count -= taken
        if (slot.count === 0) slot.item = NO_ITEM
        out -= taken
        if (out === 0) break
      }
    }
    moves.push([kind, moved])
    left -= moved
  }
  return moves
}

// The player's slots that items of `kind` (NO_ITEM: any) are put into a building from, in order: the slot clicked
// (`fromSlot`, if it holds some), then their ordinary slots from the last backwards (not the food, ammunition, armour
// or trash slots).
function putSlots(player: Inventory, kind: ItemId, fromSlot?: number): number[] {
  const holds = (index: number): boolean => {
    const slot = player.slots[index]
    return slot !== undefined && slot.count > 0 && (kind === NO_ITEM || slot.item === kind)
  }
  const order: number[] = []
  if (fromSlot !== undefined && holds(fromSlot)) order.push(fromSlot)
  for (let index = player.slots.length - 1; index >= 0; index--) {
    if (index !== fromSlot && player.slots[index].only === undefined && holds(index)) order.push(index)
  }
  return order
}

// A building as it is sent: in a snapshot, or when it is built.
export type EntityState =
  | { id: number; kind: 'belt' | 'extractor'; x: number; y: number; dir: Direction; lane: number[] }
  | { id: number; kind: 'miner'; x: number; y: number; dir: Direction; ore: ItemId; progress: number; inv: number[] }
  | { id: number; kind: 'chest'; x: number; y: number; dir: Direction; hp?: number; inv: number[]; name?: string }
  | { id: number; kind: 'tree'; x: number; y: number; dir: Direction; hp: number; punches: number }
  | { id: number; kind: PlainKind; x: number; y: number; dir: Direction; hp: number }
  | { id: number; kind: 'waystone'; x: number; y: number; dir: Direction; hp: number; name?: string }
  | { id: number; kind: 'gate' | 'wood-door'; x: number; y: number; dir: Direction; hp: number; mode: number }
  | { id: number; kind: 'loose'; x: number; y: number; dir: Direction; item: ItemId; count: number }
  | { id: number; kind: YoungKind; x: number; y: number; dir: Direction; stage: number }
  | { id: number; kind: 'mushroom'; x: number; y: number; dir: Direction; bulbs: number; growth: number }
  | { id: number; kind: 'hive' | 'beebox'; x: number; y: number; dir: Direction; hp: number; honey: number; bees: number; queen: number }
  | { id: number; kind: 'plot'; x: number; y: number; dir: Direction; hp: number; crop: number; growth: number; water: number; fertility: number }
  | { id: number; kind: 'feeder'; x: number; y: number; dir: Direction; hp: number; inv: number[] }
  | { id: number; kind: 'pipe'; x: number; y: number; dir: Direction; hp: number; ends: number }
  // A machine: its slots, and its numbers in the order of MACHINE_FIELDS.
  | { id: number; kind: MachineKind; x: number; y: number; dir: Direction; inv: number[]; n: number[] }

export function entityToState(entity: Entity): EntityState {
  const { id, x, y, dir } = entity
  if (isBeltLike(entity)) {
    const lane: number[] = []
    for (const item of entity.lane) lane.push(item.item, item.pos)
    return { id, kind: entity.kind, x, y, dir, lane }
  }
  if (isMachine(entity)) return { id, kind: entity.kind, x, y, dir, inv: inventoryToWire(entity.inv), n: machineValues(entity) }
  const shape = RECORDS[entity.kind] as AnyShape
  const record = entity as unknown as Readonly<Record<string, unknown>>
  const state: Record<string, unknown> = { id, kind: entity.kind, x, y, dir }
  for (const field of shape.fields) state[field] = record[field]
  if (shape.slots !== undefined) state.inv = inventoryToWire(record.inv as Inventory)
  if (shape.named && record.name) state.name = record.name
  return state as EntityState
}

export function entityFromState(state: EntityState): Entity {
  const { id, x, y, dir } = state
  if (state.kind === 'belt' || state.kind === 'extractor') {
    const lane: LaneItem[] = []
    for (let i = 0; i + 1 < state.lane.length; i += 2) lane.push({ item: state.lane[i], pos: state.lane[i + 1], prev: state.lane[i + 1] })
    return { id, kind: state.kind, x, y, dir, lane, shape: 'straight' }
  }
  const kind = state.kind
  if (isMachineKind(kind)) {
    const machine = state as Extract<EntityState, { n: number[] }>
    return machineFrom(kind, id, x, y, dir, inventoryFromWire(machine.inv), machine.n)
  }
  const shape = RECORDS[kind] as AnyShape
  const saved = state as unknown as Readonly<Record<string, unknown>>
  const entity: Record<string, unknown> = { id, kind, x, y, dir }
  // A number missing (from an older save: a chest's hits once were) is its hits whole, or else 0.
  for (const field of shape.fields) entity[field] = typeof saved[field] === 'number' ? saved[field] : field === 'hp' ? BUILDINGS[kind].maxHp : 0
  if (shape.slots !== undefined) {
    // One saved when its kind had fewer slots (a chest) gets the new ones, empty, at the end.
    const inv = inventoryFromWire((saved.inv as number[] | undefined) ?? [])
    while (inv.slots.length < shape.slots) inv.slots.push({ item: NO_ITEM, count: 0 })
    entity.inv = inv
  }
  if (shape.named && typeof saved.name === 'string' && saved.name !== '') entity.name = saved.name
  return entity as Entity
}

function hashInventory(hasher: Hasher, inventory: Inventory): void {
  hasher.int(inventory.slots.length)
  for (const slot of inventory.slots) hasher.int(slot.item).int(slot.count)
}

// Everything about a building that the simulation reads, in a fixed order (its name is not: it is only shown).
export function hashEntity(hasher: Hasher, entity: Entity): void {
  hasher.int(entity.id).int(BUILDINGS[entity.kind].code).int(entity.x).int(entity.y).int(entity.dir)
  if (isBeltLike(entity)) {
    hasher.int(entity.lane.length)
    for (const item of entity.lane) hasher.int(item.item).int(item.pos)
    return
  }
  if (isMachine(entity)) {
    for (const value of machineValues(entity)) hasher.int(value)
    hashInventory(hasher, entity.inv)
    return
  }
  const shape = RECORDS[entity.kind] as AnyShape
  const record = entity as unknown as Readonly<Record<string, number>>
  for (const field of shape.fields) hasher.int(record[field])
  if (shape.slots !== undefined) hashInventory(hasher, (entity as unknown as { inv: Inventory }).inv)
}

// A station (the stump, the workbench) makes the recipe picked, again and again while what is in it is enough; it stops
// when it runs out, or has no room for what it makes, or its tool is taken out.
function stepStation(entity: StationEntity): void {
  if (entity.active === 0) return
  const kind: StationKind = entity.kind
  const recipe = STATION_RECIPES[kind][entity.recipe - 1]
  const tank = stationTankOf(entity)
  if (!recipe || !stationCan(kind, entity.inv, recipe, tank)) {
    entity.active = 0
    entity.progress = 0
    return
  }
  entity.progress++
  if (entity.progress < recipe.ticks) return
  entity.progress = 0
  stationMake(kind, entity.inv, recipe, tank)
}

// A station's tank, as the station's own numbers (so what a recipe takes out of it is taken out of the station), if it
// has one (see STATION_TANKS).
export function stationTankOf(entity: StationEntity): StationTank | undefined {
  return STATION_TANKS[entity.kind] ? (entity as StationEntity & StationTank) : undefined
}
