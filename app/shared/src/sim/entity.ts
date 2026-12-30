import { BEE_BOX_SLOTS, beeBoxSlotFor, BEES } from '../creatures/bees.ts'
import { BUILDINGS, type FireKind } from '../buildings/buildings.ts'
import { CHEST_SLOTS, FEEDER_SLOTS } from '../core/constants.ts'
import { FARMLAND, PLANT_GROWTH, SAPLING_STAGES, SPROUT_STAGES } from '../world/plants.ts'
import { getCrop } from '../world/crops.ts'
import type { Direction } from '../core/geometry.ts'
import {
  addItems,
  countOf,
  createInventory,
  inventoryDataToWire,
  inventoryFromWire,
  inventoryToWire,
  inventoryTotals,
  removeItems,
  roomFor,
  setSlot,
  takeFromSlot,
  type Inventory,
  type InventoryData,
} from '../items/inventory.ts'
import { hashData, sameKind, type ItemData, type Thing } from '../items/item-data.ts'
import { ARMOR_SLOTS, getItem, stackLimit } from '../items/items.ts'
import {
  ANY_LIQUID,
  BARREL_CAPACITY,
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
  RACK_OUTPUT,
  stepBarrel,
  stepBricks,
  stepCampfire,
  stepRack,
  tankFor,
  LIQUID_STEAM,
  LIQUID_WATER,
  type Tank,
} from '../crafting/machines.ts'
import { ALTAR_CORE, ALTAR_CORE_ITEMS } from '../crafting/altar.ts'
import { CASTING_SLOTS, holdsMetal, stepMold } from '../crafting/crucible.ts'
import { isStationKind, STATION_LAYOUT, STATION_TANKS, stationSlotsFor, stepStation, type StationKind, type StationTank } from '../crafting/stations.ts'
import { BOILER, LOOM, LOOM_INPUTS, LOOM_SLOTS, loomTakes, stepBoiler, stepLoom } from '../crafting/steam.ts'
import { stepLane, type BeltShape, type LaneItem } from './belt.ts'
import type { Hasher } from '../core/hash.ts'
import type { KeyedList } from '../world/data-keys.ts'
import { type BuildingKind } from '../buildings/kinds.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'

// A building or a plant in the simulation. Its state is plain data, so it can be hashed, sent and copied.
type EntityBase = { id: number; x: number; y: number; dir: Direction }

// A belt or an extractor (a belt that also pulls from the inventory behind it, through a link like any other).
// `shape` follows from the links into it (see `FactoryWorld.refreshShape`), so it is not sent or hashed.
export type BeltEntity = EntityBase & { kind: 'belt' | 'extractor'; lane: LaneItem[]; shape: BeltShape }
// A chest, and the name a player gave it (shown when it is hovered; not part of the simulation's hash).
export type ChestEntity = EntityBase & { kind: 'chest'; hp: number; inv: Inventory; name?: string }
// What is only the hits it has left in it: a bush, a rock, a tuft of grass, a fence, a bed (a sleeping bag, a straw mat
// or a bed), a torch, the ice door, a well, a worker skeleton (waiting: it does nothing yet), the target dummy, the
// meadow's and the desert's plants and rocks, wild frostgrass, a wall (any kind, the pyramid's sandstone walls too),
// a pier, the furniture, and what keeps each camp. A new kind like these is only a name here (see RECORDS).
export const PLAIN_KINDS = [
  'bush',
  'rock',
  'grass',
  'fence',
  'bed',
  'straw-mat',
  'wood-bed',
  'torch',
  'door',
  'well',
  'worker',
  'dummy',
  'sunflower',
  'clay',
  'copper-rock',
  'tin-rock',
  'cactus',
  'sand',
  'wood-wall',
  'stone-wall',
  'brick-wall',
  'pier',
  'table',
  'chair',
  'low-table',
  'round-table',
  'skeleton-camp',
  'goblin-camp',
  'tomb',
  'frostgrass',
  'sandstone-wall',
  'palm-tree',
] as const satisfies readonly BuildingKind[]
export type PlainKind = (typeof PLAIN_KINDS)[number]
export type PlainEntity = EntityBase & { kind: PlainKind; hp: number }
// A waystone, and the name a player gave it (what other waystones list it as; not part of the simulation's hash).
export type WaystoneEntity = EntityBase & { kind: 'waystone'; hp: number; name?: string }
// Something stuck in the ground, to be knocked loose by a hit (a piece of flint). `item` and `count` are what it gives.
export type LooseEntity = EntityBase & { kind: 'loose'; item: ItemId; count: number }
// A gate or a wooden door, and its mode (GATE_AUTO, GATE_OPEN or GATE_SHUT: see fences.ts).
export type GateEntity = EntityBase & { kind: 'gate' | 'wood-door'; hp: number; mode: number }
// A floor (see `isFloorKind`), and whether it is laid as a path (1: narrow, joining the floors and paths beside it) or
// as a floor (0: the whole tile, reaching to the walls round it). The building hammer makes a floor a path, and takes a
// path up (see `hit` in the room's hits.ts).
export type FloorEntity = EntityBase & { kind: 'wood-floor' | 'stone-floor'; hp: number; path: number }
// A tree: the chopping it has left in it, and the punches towards knocking the next stick (or bark) loose.
export type TreeEntity = EntityBase & { kind: 'tree'; hp: number; punches: number }
// A sapling, a berry sprout, a young cactus or a young palm, which grows a stage on each of its random ticks and
// becomes a tree (after SAPLING_STAGES), a bush (after SPROUT_STAGES), a cactus or a palm tree (after its `growTicks`
// in data/world/plants.json).
export type SaplingEntity = EntityBase & { kind: YoungKind; stage: number }
export type YoungKind = 'sapling' | 'sprout' | 'young-cactus' | 'young-palm'
export function isYoungKind(kind: string): kind is YoungKind {
  return kind === 'sapling' || kind === 'sprout' || kind === 'young-cactus' || kind === 'young-palm'
}
// A clump of mushrooms: how many bulbs it has (one to start with), and the random ticks since it grew its last (it grows
// another every `growTicksPerBulb`, up to `bulbs`: see data/world/plants.json).
export type MushroomEntity = EntityBase & { kind: 'mushroom'; bulbs: number; growth: number }
// A wild beehive (see the room's bees.ts): its hits, how much honey is in it (honeycombs), how many worker bees live in
// it (in it or out and about), and whether its queen is in it (1) or not (0: it stands empty for a queen looking for a
// home).
export type HiveEntity = EntityBase & { kind: 'hive'; hp: number; honey: number; bees: number; queen: number }
// A bee box: its queen, its workers and their honeycomb, in its slots (see BEE_BOX in bees.ts).
export type BeeBoxEntity = EntityBase & { kind: 'beebox'; hp: number; inv: Inventory }
// Farmland: the crop in it (its number in crops.json, 0 for none), how far it has grown (in GROWTH_STEP a random
// tick, faster watered or composted), and whether it is watered (`water` 100) or composted (`fertility` 100): one or the
// other, or neither, for good.
export type PlotEntity = EntityBase & { kind: 'plot'; hp: number; crop: number; growth: number; water: number; fertility: number }
// A work station, the stump or the oak workbench (see stations.ts): its tool, input and output slots (STATION_LAYOUT),
// the recipe picked (its index in its station's list, plus one; 0 for none), how many ticks into it it is, and whether
// it is working (1) or waiting for Craft to be pressed (0). It runs in lockstep (see `stepStation`). One with a tank
// (the alchemy table: see STATION_TANKS) also has the liquid in it (its number in LIQUIDS) and how many buckets.
export type StationEntity = EntityBase & {
  kind: StationKind
  hp: number
  inv: Inventory
  recipe: number
  progress: number
  active: number
  liquid?: number
  amount?: number
}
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
// An altar (see altar.ts): its two slots (what a ritual makes, and its own slot for a lich core: ALTAR_CORE), the
// ritual it is working through (its index in ALTAR_RECIPES, plus one; 0 for none) and how far, how long it still glows
// after one, and what the ritual took from where (its offerings, sent after its numbers). The server runs it (see
// `server` in its record).
export type AltarEntity = EntityBase & { kind: 'altar'; hp: number; inv: Inventory; recipe: number; progress: number; glow: number; offerings: number[] }
// A bronze boiler (see steam.ts): its buckets of water and steam, how far through boiling the next bucket it is, and the
// heat it gets from a fire beside it (in its chunk, or `border`: over a chunk's edge, as a barrel's). It has no slots.
export type BoilerEntity = EntityBase & {
  kind: 'boiler'
  hp: number
  inv: Inventory
  water: number
  steam: number
  progress: number
  heat: number
  border: number
}
// A mechanical loom (see steam.ts): its slots, the recipe picked (its index in LOOM_RECIPES, plus one; 0 for none), how
// many ticks into it it is, and its buckets of steam.
export type LoomEntity = EntityBase & { kind: 'loom'; hp: number; inv: Inventory; recipe: number; progress: number; steam: number }
// A copper pipe: its hits, and its four ends (two bits each, by Direction: see pipes.ts).
export type PipeEntity = EntityBase & { kind: 'pipe'; hp: number; ends: number }

// The machines: buildings that work on what is in their slots (see RECORDS for what each keeps).
export type MachineEntity =
  | StationEntity
  | CampfireEntity
  | BarrelEntity
  | RackEntity
  | BricksEntity
  | MoldEntity
  | PedestalEntity
  | AltarEntity
  | BoilerEntity
  | LoomEntity
  | ArmorStandEntity

// What takes heat from a fire beside it (a barrel, a drying rack, a boiler), or fires by one (a stack of bricks): each
// also keeps what reaches it from a fire over its chunk's edge (`border`, which the server sends: see BORDER_HEAT_STEP).
export const HEATED_KINDS = ['barrel', 'rack', 'bricks', 'boiler'] as const
export type HeatedEntity = BarrelEntity | RackEntity | BricksEntity | BoilerEntity
export function isHeated(entity: Entity | undefined): entity is HeatedEntity {
  return entity !== undefined && (HEATED_KINDS as readonly string[]).includes(entity.kind)
}

// A crop grows GROWTH_STEP on each random tick, times its plot's bonus: `watered` if it is watered, `composted` if it
// is composted (FARMLAND, from data/world/plants.json). Neither ever wears off.
export const GROWTH_STEP = 10

// What a young plant grows into, and how many random ticks it takes.
export const GROWS_INTO = {
  sapling: { kind: 'tree', stages: SAPLING_STAGES },
  sprout: { kind: 'bush', stages: SPROUT_STAGES },
  'young-cactus': { kind: 'cactus', stages: PLANT_GROWTH.cactus.growTicks },
  'young-palm': { kind: 'palm-tree', stages: PLANT_GROWTH.palm.growTicks },
} as const
export type Entity =
  | BeltEntity
  | ChestEntity
  | TreeEntity
  | PlainEntity
  | GateEntity
  | FloorEntity
  | SaplingEntity
  | MushroomEntity
  | PlotEntity
  | FeederEntity
  | MachineEntity
  | LooseEntity
  | WaystoneEntity
  | HiveEntity
  | BeeBoxEntity
  | PipeEntity

export function isBeltLike(entity: Entity): entity is BeltEntity {
  return entity.kind === 'belt' || entity.kind === 'extractor'
}

// Whether it is a work station (the stump, the oak workbench: see stations.ts).
export function isStation(entity: Entity): entity is StationEntity {
  return isStationKind(entity.kind)
}

export function hasInventory(entity: Entity): entity is ChestEntity | FeederEntity | BeeBoxEntity | MachineEntity {
  return 'inv' in entity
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
// Every building is its ID, kind, tile and facing, and then, by its kind: a belt's items (`lane`); or, for anything
// else, what RECORDS says: its numbers by name, in the order they are hashed in (`fields`), its lists of numbers after
// them (`lists`: an altar's offerings), then its slots, if it has any (`slots`: how many), and its name, if it can be
// given one (`named`: not hashed). `start` is what a new one's numbers are, besides its hits (whole) and 0. That is how
// it is made (`createEntity`), sent (`entityToState`, `entityFromState`), hashed (`hashEntity`) and saved (the room's
// save.ts writes it its own way, from `recordOf`, so what is sent can change without changing the saves).
//
// And where it runs. Most of what does something every tick runs in lockstep: its `step` is phase A, which the server
// and every page that has its chunk run alike, tick by tick, so nothing it does is ever sent (a belt's items, a fire
// burning down, a barrel brewing). A step reads only the building itself (and the heat of a fire beside it: see
// Chunk.spreadHeat); what reaches it from anywhere else comes as an event the server logs (a link's or a pipe's result,
// the heat of a fire over a chunk's edge). What has to hang on more than that (on what is round it) is run by the
// server alone (`server`): see the room's server-machines.ts.
type RecordKind = Exclude<Entity['kind'], 'belt' | 'extractor'>
// What a kind keeps that is a number (but where it is and which way it faces), and what is a list of them.
type NumberField<E> = Exclude<{ [P in keyof E]-?: E[P] extends number | undefined ? P : never }[keyof E], keyof EntityBase>
type ListField<E> = { [P in keyof E]-?: E[P] extends number[] ? P : never }[keyof E]
type Shape<K extends RecordKind> = {
  readonly fields: ReadonlyArray<NumberField<EntityOf<K>>>
  readonly lists?: ReadonlyArray<ListField<EntityOf<K>>>
  readonly slots?: number
  readonly named?: true
  readonly start?: (item: ItemId) => Readonly<Record<string, number>>
  // Which of its numbers name something in the game's data by its number (an item, a liquid, a crop, a recipe), and in
  // which list (see data-keys.ts): a save keeps the key of each, and puts them right as it loads (see the room's
  // save.ts).
  readonly refs?: { readonly [P in Extract<NumberField<EntityOf<K>>, string>]?: KeyedList }
  // What it does by itself every tick, in phase A, without anything round it (see `stepEntity`). Without one, it only
  // changes when something is done to it (or on a random tick: see `randomTick`), and a chunk does not step it at all,
  // so nearly all of a world (its trees and rocks) costs nothing a tick.
  readonly step?: (entity: EntityOf<K>) => void
  // The liquid it keeps, if any (see Tank in machines.ts, and tanks.ts for what is done with them).
  readonly tanks?: readonly Tank[]
  // Run by the server alone, not in phase A (a kind has a `step` or this, never both): what it does each tick is the
  // room's (see its server-machines.ts), which can hang on anything in the game, and every change that makes is sent to
  // the pages as a `set`, as a command's changes are. Only its `running` numbers go on by themselves between one and
  // the next: each by so much a tick, worked out from the building as the last `set` sent it, and never below 0 (so
  // that many ticks on at once come to what that many single ticks do), which the server moves on a tick at a time and
  // a page draws on from where it was last told (see `runningOn`). So every page has it as the server has it, but for
  // those numbers, which no hash checks.
  readonly server?: { readonly running: { readonly [P in Extract<NumberField<EntityOf<K>>, string>]?: (entity: EntityOf<K>) => number } }
}
// (A shape as the code that goes through any of them sees it.)
type AnyShape = {
  readonly fields: readonly string[]
  readonly lists?: readonly string[]
  readonly slots?: number
  readonly named?: true
  readonly start?: (item: ItemId) => Readonly<Record<string, number>>
  readonly refs?: Readonly<Record<string, KeyedList>>
  readonly step?: (entity: never) => void
  readonly tanks?: readonly Tank[]
  readonly server?: { readonly running: Readonly<Record<string, (entity: never) => number>> }
}
const HITS_ONLY: Shape<PlainKind> = { fields: ['hp'] }
const GROWING: Shape<YoungKind> = { fields: ['stage'] }
// A work station's numbers (see STATION_LAYOUT for its slots), and a fire's (a campfire, an oven, a kiln, a bronze
// heater: see machines.ts).
const STATION_FIELDS = ['hp', 'recipe', 'progress', 'active'] as const
const FIRE_FIELDS = ['hp', 'lit', 'burn', 'target', 'heat', 'cook', 'burnt'] as const
// A work station runs in lockstep, working on what it has in it whoever is there (see `stepStation`). (A station with
// a tank in its data, the alchemy table: any one liquid, by the bucket, poured in or piped in, and drawn out by the
// bucket.)
const station = (kind: StationKind): Shape<StationKind> => ({
  fields: STATION_FIELDS,
  slots: STATION_LAYOUT[kind].slots,
  refs: { recipe: kind },
  step: stepStation,
  ...(STATION_TANKS[kind] ? { tanks: [tankFor(ANY_LIQUID, 'amount', STATION_TANKS[kind], { pipeIn: true, pourIn: true, drawOut: true })] } : {}),
})
const FIRE: Shape<FireKind> = { fields: FIRE_FIELDS, slots: CAMPFIRE_SLOTS, step: stepCampfire }
const RECORDS: { readonly [K in RecordKind]: Shape<K> } = {
  ...(Object.fromEntries(PLAIN_KINDS.map((kind) => [kind, HITS_ONLY])) as { [K in PlainKind]: Shape<K> }),
  chest: { fields: ['hp'], slots: CHEST_SLOTS, named: true },
  // A well: fresh water out, as much as is drawn, piped or by the bucket.
  well: { fields: ['hp'], tanks: [tankFor(LIQUID_WATER, undefined, 0, { pipeOut: true, drawOut: true })] },
  tree: { fields: ['hp', 'punches'] },
  waystone: { fields: ['hp'], named: true },
  gate: { fields: ['hp', 'mode'] },
  'wood-door': { fields: ['hp', 'mode'] },
  'wood-floor': { fields: ['hp', 'path'] },
  'stone-floor': { fields: ['hp', 'path'] },
  // What lies loose is one of the item it is made with.
  loose: { fields: ['item', 'count'], start: (item) => ({ item, count: 1 }), refs: { item: 'items' } },
  sapling: GROWING,
  sprout: GROWING,
  'young-cactus': GROWING,
  'young-palm': GROWING,
  // A clump of mushrooms starts with one.
  mushroom: { fields: ['bulbs', 'growth'], start: () => ({ bulbs: 1 }) },
  // A wild hive has its colony in it; a bee box stands empty until bees are put in it.
  hive: { fields: ['hp', 'honey', 'bees', 'queen'], start: () => ({ bees: BEES.workers, queen: 1 }) },
  beebox: { fields: ['hp'], slots: BEE_BOX_SLOTS },
  plot: { fields: ['hp', 'crop', 'growth', 'water', 'fertility'], refs: { crop: 'crops' } },
  feeder: { fields: ['hp'], slots: FEEDER_SLOTS },
  // Its ends are set as it joins what is beside it (see the room's pipes.ts).
  pipe: { fields: ['hp', 'ends'] },
  // The machines.
  stump: station('stump'),
  'oak-workbench': station('oak-workbench'),
  'palm-workbench': station('palm-workbench'),
  carpenter: station('carpenter'),
  pottery: station('pottery'),
  anvil: station('anvil'),
  'disassembly-table': station('disassembly-table'),
  // The alchemy table has a tank too (see STATION_TANKS).
  'alchemy-table': { ...station('alchemy-table'), fields: [...STATION_FIELDS, 'liquid', 'amount'], refs: { recipe: 'alchemy-table', liquid: 'liquids' } },
  campfire: FIRE,
  oven: FIRE,
  kiln: FIRE,
  heater: FIRE,
  // Fresh water in (piped, or poured in by the bucket), kept until it boils; its steam out.
  boiler: {
    fields: ['hp', 'water', 'steam', 'progress', 'heat', 'border'],
    slots: 0,
    step: stepBoiler,
    tanks: [tankFor(LIQUID_WATER, 'water', BOILER.water, { pipeIn: true, pourIn: true }), tankFor(LIQUID_STEAM, 'steam', BOILER.steam, { pipeOut: true })],
  },
  // Steam in, used up as it weaves.
  loom: {
    fields: ['hp', 'recipe', 'progress', 'steam'],
    slots: LOOM_SLOTS,
    refs: { recipe: 'loom' },
    step: stepLoom,
    tanks: [tankFor(LIQUID_STEAM, 'steam', LOOM.steam, { pipeIn: true })],
  },
  // (`process` is worked out again every tick from what is in it: see stepBarrel.)
  barrel: {
    fields: ['hp', 'liquid', 'amount', 'sealed', 'process', 'progress', 'heat', 'border'],
    slots: BARREL_SLOTS,
    refs: { liquid: 'liquids' },
    step: stepBarrel,
    // Any one liquid, in and out every way.
    tanks: [tankFor(ANY_LIQUID, 'amount', BARREL_CAPACITY, { pipeIn: true, pipeOut: true, pourIn: true, drawOut: true })],
  },
  rack: { fields: ['hp', 'progress', 'heat', 'border'], slots: RACK_SLOTS, step: stepRack },
  bricks: { fields: ['hp', 'progress', 'speed', 'border'], slots: BRICKS_SLOTS, step: stepBricks },
  mold: { fields: ['hp', 'progress'], slots: CASTING_SLOTS, step: stepMold },
  pedestal: { fields: ['hp'], slots: 1 },
  // What a ritual makes, and the altar's own slot (see ALTAR_CORE); and what a ritual took from where (see altar.ts).
  // The server runs it, as a ritual takes what it does from the pedestals and barrels round it: a ritual goes on a tick
  // each tick, and the glow after one dies down a tick each tick.
  altar: {
    fields: ['hp', 'recipe', 'progress', 'glow'],
    lists: ['offerings'],
    slots: 2,
    refs: { recipe: 'altar' },
    server: { running: { progress: (altar) => (altar.recipe !== 0 ? 1 : 0), glow: (altar) => (altar.glow > 0 ? -1 : 0) } },
  },
  'armor-stand': { fields: ['hp'], slots: ARMOR_SLOTS.length },
}

// The numbers of each kind the server alone runs that go on by themselves, and by how much a tick (see `server` in
// Shape). (A kind is run in lockstep, by its `step`, or by the server: never both.)
const RUNNING = new Map<Entity['kind'], ReadonlyArray<readonly [string, (entity: never) => number]>>()
for (const [kind, shape] of Object.entries(RECORDS) as Array<[RecordKind, AnyShape]>) {
  if (shape.step && shape.server) throw new Error(`"${kind}" has a step, and is run by the server: it can only be one`)
  if (shape.server) RUNNING.set(kind, Object.entries(shape.server.running))
}

// Whether the server alone runs a kind of building (see `server` in Shape).
export function runsOnServer(kind: Entity['kind']): boolean {
  return RUNNING.has(kind)
}

// The running numbers of a kind the server alone runs, by name (none for any other kind).
export function runningFieldsOf(kind: Entity['kind']): readonly string[] {
  return RUNNING.get(kind)?.map(([field]) => field) ?? []
}

// A building the server alone runs with its running numbers (see `server` in Shape) moved on `ticks` ticks, each by
// its rate a tick (from the building as it is), never below 0: what the server does to it every tick (a tick on), and
// how a page draws it between what the server tells it (as many ticks on as it has been since, and a fraction more
// between ticks). A copy: the building is left as it is. Any other building, as it is.
export function runningOn<E extends Entity>(entity: E, ticks: number): E {
  const running = RUNNING.get(entity.kind)
  if (!running || ticks === 0) return entity
  let moved: Record<string, unknown> | undefined
  for (const [field, rate] of running) {
    const by = rate(entity as never) * ticks
    if (by === 0) continue
    moved ??= { ...entity }
    moved[field] = Math.max(0, (moved[field] as number) + by)
  }
  return (moved ?? entity) as E
}

// What a kind keeps, as RECORDS has it: its numbers by name, its lists, how many slots (if any), and whether it can be
// named. None for a belt or an extractor, which are their items (`lane`).
export function recordOf(
  kind: Entity['kind'],
): { readonly fields: readonly string[]; readonly lists: readonly string[]; readonly slots: number | undefined; readonly named: boolean } | undefined {
  if (kind === 'belt' || kind === 'extractor') return undefined
  const shape = RECORDS[kind] as AnyShape
  return { fields: shape.fields, lists: shape.lists ?? [], slots: shape.slots, named: shape.named === true }
}

// Which of a kind's numbers name something in the data, and in which list (see `refs` in Shape); none for a belt.
export function numberRefs(kind: Entity['kind']): Readonly<Record<string, KeyedList>> {
  return kind === 'belt' || kind === 'extractor' ? {} : ((RECORDS[kind] as AnyShape).refs ?? {})
}

// A new building or plant (`item`: what lies loose, for something loose).
export function createEntity(id: number, kind: BuildingKind, x: number, y: number, dir: Direction, item: ItemId = NO_ITEM): Entity {
  const facing = BUILDINGS[kind].rotatable ? dir : 0
  const hp = BUILDINGS[kind].maxHp
  if (kind === 'belt' || kind === 'extractor') return { id, kind, x, y, dir: facing, lane: [], shape: 'straight' }
  const shape = RECORDS[kind] as AnyShape
  const start = shape.start?.(item) ?? {}
  const entity: Record<string, unknown> = { id, kind, x, y, dir: facing }
  for (const field of shape.fields) entity[field] = field === 'hp' ? hp : (start[field] ?? 0)
  for (const list of shape.lists ?? []) entity[list] = []
  if (shape.slots !== undefined) entity.inv = createInventory(shape.slots)
  return entity as Entity
}

// A building's state with some of its numbers changed (by name), for a `set` event.
export function withNumbers<E extends Entity>(entity: E, changes: { readonly [P in NumberField<E>]?: number }): EntityState {
  return entityToState({ ...entity, ...changes })
}

// (An intersection, not Extract: a belt and an extractor share one type whose kind is either.)
export type EntityOf<K extends Entity['kind']> = Entity & { kind: K }

// Phase A for one building: what it does on its own, without anything around it (its record's `step`; a belt moves its
// items along).
export function stepEntity(entity: Entity): void {
  if (isBeltLike(entity)) return stepLane(entity.lane)
  ;((RECORDS[entity.kind] as AnyShape).step as ((entity: Entity) => void) | undefined)?.(entity)
}

// Whether a chunk steps a kind of building every tick: a belt, or one with a step (see Shape).
export function stepsEachTick(kind: Entity['kind']): boolean {
  return kind === 'belt' || kind === 'extractor' || (RECORDS[kind] as AnyShape).step !== undefined
}

// A kind of building's tanks of liquid (none for most: see Shape).
export function tanksOf(kind: BuildingKind | undefined): readonly Tank[] {
  return kind === undefined || kind === 'belt' || kind === 'extractor' ? [] : ((RECORDS[kind] as AnyShape).tanks ?? [])
}

// A random tick (see RANDOM_TICKS_PER_CHUNK): a crop in a garden plot grows (faster watered or composted); a sapling, a
// sprout, a young cactus or a young palm grows a stage, and after its last it is a tree, a bush, a cactus or a palm
// tree, which is given back to be put in its place (same ID, same tile); a clump of mushrooms grows towards its next
// bulb. Anything else is left as it is.
export function randomTick(entity: Entity): Entity | undefined {
  if (entity.kind === 'plot') {
    const crop = getCrop(entity.crop)
    if (crop && entity.growth < growthNeeded(crop.growTicks)) {
      const bonus = entity.fertility > 0 ? FARMLAND.composted : entity.water > 0 ? FARMLAND.watered : 1
      entity.growth = Math.min(growthNeeded(crop.growTicks), entity.growth + Math.round(GROWTH_STEP * bonus))
    }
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
  if (entity.kind !== 'sapling' && entity.kind !== 'sprout' && entity.kind !== 'young-cactus' && entity.kind !== 'young-palm') return undefined
  const grows = GROWS_INTO[entity.kind]
  entity.stage++
  if (entity.stage < grows.stages) return undefined
  return createEntity(entity.id, grows.kind, entity.x, entity.y, 0, 0)
}

// How much growth a crop needs, from how many plain random ticks it takes (which may have tenths).
export function growthNeeded(growTicks: number): number {
  return Math.round(growTicks * GROWTH_STEP)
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
// its height (see bricksRefusal); a bee box its queen and its workers; an armour stand a piece of armour, in the slot for where it is worn. Nothing goes
// into a machine's output slots by hand. Anything else takes whatever fits. (`data`: what the item carries: a crucible
// holding metal goes into a kiln to melt.)
function slotsFor(entity: Entity & { inv: Inventory }, item: ItemId, data?: ItemData): { slots: readonly number[]; limit: number } | undefined {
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
      if (entity.kind === 'kiln' && holdsMetal({ item, data })) return { slots: [CAMPFIRE_COOK], limit: 1 }
      // Something that is both fuel and cooked (leaves, which smoke) goes to be cooked first, then on the fire.
      const cooks = cookingOf(item, entity.kind, data) !== undefined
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
    case 'beebox':
      return beeBoxSlotFor(item)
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

// Whether a building takes whatever fits, by hand, in any slot (a chest, a feed trough).
function takesAnything(entity: Entity): boolean {
  return entity.kind === 'chest' || entity.kind === 'feeder'
}

// How many of `item` (carrying `data`, or plain) slot `index` of a building takes by hand (0: none: not that item, or an
// output slot, or a sealed barrel). One carrying something, only one.
export function slotLimitIn(entity: Entity, index: number, item: ItemId, data?: ItemData): number {
  if (!hasInventory(entity) || isClosed(entity)) return 0
  if (!entity.inv.slots[index]) return 0
  const route = slotsFor(entity, item, data)
  const limit = !route ? (takesAnything(entity) ? stackLimit(item, entity.inv.stack) : 0) : route.slots.includes(index) ? route.limit : 0
  return data ? Math.min(1, limit) : limit
}

// What a right click holding `item` puts on a building with no panel, one at a time: a hide hung on a drying rack with
// nothing on it, an unfired brick stacked on bricks ('puts'), or why not; undefined for one a right click puts nothing on
// (a rack with a dried hide on it: that is taken off). The room's rule (building-rules.ts) and the page's prediction of
// it both go by this.
export function handPut(building: Entity, item: ItemId): 'puts' | 'notDryable' | 'rackFull' | 'notUnfiredBrick' | 'bricksFired' | 'stackFull' | undefined {
  if (building.kind === 'rack') return building.inv.slots[RACK_OUTPUT].count > 0 ? undefined : (rackRefusal(building, item) ?? 'puts')
  if (building.kind === 'bricks') return bricksRefusal(building, item) ?? 'puts'
  return undefined
}

// How many of `item` (carrying `data`, or plain), up to `wanted`, a building would take by hand.
export function roomInBuilding(entity: Entity, item: ItemId, wanted: number, data?: ItemData): number {
  if (!hasInventory(entity)) return 0
  if (isClosed(entity)) return 0
  const route = slotsFor(entity, item, data)
  if (!route) return takesAnything(entity) ? roomFor(entity.inv, item, wanted, data) : 0
  const limit = data ? Math.min(1, route.limit) : route.limit
  let room = 0
  for (const index of route.slots) {
    const slot = entity.inv.slots[index]
    if (slot.count === 0) room += limit
    else if (sameKind(slot, { item, data })) room += Math.max(0, limit - slot.count)
  }
  return Math.min(wanted, room)
}

// Puts up to `count` of `item` (carrying `data`, or plain) into a building, where `roomInBuilding` says it goes: onto
// stacks of its kind first, then into empty slots. Gives how many went in.
export function addToBuilding(entity: Entity, item: ItemId, count: number, data?: ItemData): number {
  if (!hasInventory(entity)) return 0
  const route = slotsFor(entity, item, data)
  if (!route) return roomInBuilding(entity, item, count, data) > 0 ? addItems(entity.inv, item, count, data) : 0
  const limit = data ? Math.min(1, route.limit) : route.limit
  let left = Math.min(count, roomInBuilding(entity, item, count, data))
  const moved = left
  for (const pass of ['same', 'empty'] as const) {
    for (const index of route.slots) {
      const slot = entity.inv.slots[index]
      if (left === 0) break
      if (pass === 'same' ? slot.count === 0 || !sameKind(slot, { item, data }) : slot.count !== 0) continue
      // (A stack already at or over the slot's limit, put there some other way, takes no more: never fewer.)
      const put = Math.min(left, limit - slot.count)
      if (put <= 0) continue
      setSlot(slot, item, slot.count + put, data)
      left -= put
    }
  }
  return moved - left
}

// Takes up to `count` of `item` (carrying `data`, or plain) out of a building: out of slot `fromSlot` first (the one
// clicked), if that is what it holds, so wood clicked in a fire's fuel slot is that wood, not the wood it is cooking.
// Gives how many came out. A sealed barrel gives nothing.
export function takeFromBuilding(entity: Entity, item: ItemId, count: number, data?: ItemData, fromSlot?: number): number {
  if (!hasInventory(entity) || isClosed(entity)) return 0
  const clicked = fromSlot === undefined ? undefined : entity.inv.slots[fromSlot]
  let taken = 0
  if (clicked && clicked.count > 0 && sameKind(clicked, { item, data })) {
    taken = Math.min(count, clicked.count)
    setSlot(clicked, clicked.item, clicked.count - taken, clicked.data)
  }
  return taken + removeItems(entity.inv, item, count - taken, data)
}

// What a take or a put moved: each kind of item, how many, and what it carries, if anything.
export type Moved = [ItemId, number] | [ItemId, number, ItemData]

// Moves up to `max` of `item` (NO_ITEM: of every kind, in item order) between a player's inventory and a building's, as
// the `take` and `put` commands do: as much as there is, and as fits where it goes, each kind of it (the plain ones,
// and each carrying something: a crucible holding metal) on its own. Changes both, and gives each kind moved and how
// many. The server runs it on a copy of the building and sends the moves; the page runs it to show them.
// `fromSlot` is the slot clicked (the building's, taking; the player's, putting): what is in it goes first. Put in, it
// comes out of the player's ordinary slots only, never their food, ammunition, armour or trash slots (`putSlots`):
// unless that is the slot clicked.
export function transferItems(player: Inventory, building: Entity, item: ItemId, max: number, way: 'take' | 'put', fromSlot?: number): Moved[] {
  if (!hasInventory(building)) return []
  const kinds = way === 'take' ? takeKinds(building.inv, item, fromSlot) : putKinds(player, item, fromSlot)
  const moves: Moved[] = []
  let left = max
  for (const kind of kinds) {
    if (left === 0) break
    const sources = way === 'put' ? putSlots(player, kind, fromSlot) : []
    const have = way === 'take' ? countOf(building.inv, kind.item, kind.data) : sources.reduce((sum, index) => sum + player.slots[index].count, 0)
    const room = way === 'take' ? roomFor(player, kind.item, left, kind.data) : roomInBuilding(building, kind.item, left, kind.data)
    const count = Math.min(left, have, room)
    if (count <= 0) continue
    // Only what really moves (a sealed barrel gives and takes nothing).
    const moved = way === 'take' ? takeFromBuilding(building, kind.item, count, kind.data, fromSlot) : addToBuilding(building, kind.item, count, kind.data)
    if (moved <= 0) continue
    if (way === 'take') addItems(player, kind.item, moved, kind.data)
    else {
      let out = moved
      for (const index of sources) {
        out -= takeFromSlot(player, index, out)
        if (out === 0) break
      }
    }
    moves.push(kind.data ? [kind.item, moved, kind.data] : [kind.item, moved])
    left -= moved
  }
  return moves
}

// An item and what it carries, as a slot has them.
function thingOf(slot: { item: ItemId; data?: ItemData }): Thing {
  return slot.data ? { item: slot.item, data: slot.data } : { item: slot.item }
}

// Each kind of thing in `list`, once, in its order.
function kindsOf(list: readonly Thing[]): Thing[] {
  const kinds: Thing[] = []
  for (const thing of list) if (!kinds.some((kind) => sameKind(kind, thing))) kinds.push(thingOf(thing))
  return kinds
}

// The kinds a take moves, in order: what is in the building's slot clicked, if it is `item` (any, for NO_ITEM); then
// each kind of `item` (of everything) the building holds, in item order, the plain ones first.
function takeKinds(inv: Inventory, item: ItemId, fromSlot?: number): Thing[] {
  const clicked = fromSlot === undefined ? undefined : inv.slots[fromSlot]
  const first = clicked && clicked.count > 0 && (item === NO_ITEM || clicked.item === item) ? [clicked] : []
  return kindsOf([...first, ...inventoryTotals(inv).filter((total) => item === NO_ITEM || total.item === item)])
}

// The kinds a put moves, in order: what is in the player's slot clicked, if it is `item`; then each kind of `item` (of
// everything, for NO_ITEM) in the slots it is put in from (see `putSlots`), in item order, the plain ones first.
function putKinds(player: Inventory, item: ItemId, fromSlot?: number): Thing[] {
  const clicked = fromSlot === undefined ? undefined : player.slots[fromSlot]
  const first = item !== NO_ITEM && clicked && clicked.count > 0 && clicked.item === item ? [clicked] : []
  const rest = putSlots(player, undefined, fromSlot)
    .map((index) => player.slots[index])
    .filter((slot) => item === NO_ITEM || slot.item === item)
    .sort((a, b) => a.item - b.item || (a.data ? 1 : 0) - (b.data ? 1 : 0))
  return kindsOf([...first, ...rest])
}

// The player's slots that `kind` (undefined: anything) is put into a building from, in order: the slot clicked
// (`fromSlot`, if it holds some), then their ordinary slots from the last backwards (not the food, ammunition, armour
// or trash slots).
function putSlots(player: Inventory, kind: Thing | undefined, fromSlot?: number): number[] {
  const holds = (index: number): boolean => {
    const slot = player.slots[index]
    return slot !== undefined && slot.count > 0 && (kind === undefined || sameKind(slot, kind))
  }
  const order: number[] = []
  if (fromSlot !== undefined && holds(fromSlot)) order.push(fromSlot)
  for (let index = player.slots.length - 1; index >= 0; index--) {
    if (index !== fromSlot && player.slots[index].only === undefined && holds(index)) order.push(index)
  }
  return order
}

// A building as it is sent: in a snapshot, or when it is built or changed (a `set`). A belt is its items (`lane`: each
// item and how far along it is); anything else is what it keeps (see RECORDS), an inventory as `inv` (see
// `inventoryToWire`) with what its slots' items carry as `invData` (if any do).
export type EntityState = StateOf<Entity>
type StateOf<E extends Entity> = E extends BeltEntity
  ? { id: number; kind: E['kind']; x: number; y: number; dir: Direction; lane: number[] }
  : Omit<E, 'inv'> & (E extends { inv: Inventory } ? { inv: number[]; invData?: InventoryData } : unknown)

// What an inventory's slots' items carry, as a state has it (nothing, if none carries anything).
function carried(inv: Inventory): { invData?: InventoryData } {
  const data = inventoryDataToWire(inv)
  return data ? { invData: data } : {}
}

export function entityToState(entity: Entity): EntityState {
  const { id, x, y, dir } = entity
  if (isBeltLike(entity)) {
    const lane: number[] = []
    for (const item of entity.lane) lane.push(item.item, item.pos)
    return { id, kind: entity.kind, x, y, dir, lane }
  }
  const shape = RECORDS[entity.kind] as AnyShape
  const record = entity as unknown as Readonly<Record<string, unknown>>
  const state: Record<string, unknown> = { id, kind: entity.kind, x, y, dir }
  for (const field of shape.fields) state[field] = record[field]
  for (const list of shape.lists ?? []) state[list] = [...(record[list] as number[])]
  if (shape.slots !== undefined) Object.assign(state, { inv: inventoryToWire(record.inv as Inventory), ...carried(record.inv as Inventory) })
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
  const shape = RECORDS[kind] as AnyShape
  const sent = state as unknown as Readonly<Record<string, unknown>>
  const entity: Record<string, unknown> = { id, kind, x, y, dir }
  for (const field of shape.fields) entity[field] = sent[field]
  for (const list of shape.lists ?? []) entity[list] = [...(sent[list] as number[])]
  if (shape.slots !== undefined) entity.inv = inventoryFromWire(sent.inv as number[], sent.invData as InventoryData | undefined)
  if (shape.named && typeof sent.name === 'string' && sent.name !== '') entity.name = sent.name
  return entity as Entity
}

function hashInventory(hasher: Hasher, inventory: Inventory): void {
  hasher.int(inventory.slots.length)
  for (const slot of inventory.slots) {
    hasher.int(slot.item).int(slot.count)
    hashData(hasher, slot.data)
  }
}

// Everything about a building that the simulation reads, in a fixed order (its name is not: it is only shown; nor are
// the running numbers of one the server runs, which a page only draws on: see `server` in Shape).
export function hashEntity(hasher: Hasher, entity: Entity): void {
  hasher.int(entity.id).int(BUILDINGS[entity.kind].code).int(entity.x).int(entity.y).int(entity.dir)
  if (isBeltLike(entity)) {
    hasher.int(entity.lane.length)
    for (const item of entity.lane) hasher.int(item.item).int(item.pos)
    return
  }
  const shape = RECORDS[entity.kind] as AnyShape
  const record = entity as unknown as Readonly<Record<string, number | number[]>>
  const running = RUNNING.get(entity.kind)
  if (running) {
    for (const field of shape.fields) if (!running.some(([name]) => name === field)) hasher.int(record[field] as number)
  } else for (const field of shape.fields) hasher.int(record[field] as number)
  for (const list of shape.lists ?? []) for (const value of record[list] as number[]) hasher.int(value)
  if (shape.slots !== undefined) hashInventory(hasher, (entity as unknown as { inv: Inventory }).inv)
}

// A station's tank, as the station's own numbers (so what a recipe takes out of it is taken out of the station), if it
// has one (see STATION_TANKS).
export function stationTankOf(entity: StationEntity): StationTank | undefined {
  return STATION_TANKS[entity.kind] ? (entity as StationEntity & StationTank) : undefined
}
