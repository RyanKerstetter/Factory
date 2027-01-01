import * as THREE from 'three'
import {
  dungeonKindAt,
  gateRunsAcross,
  getItem,
  isBuildingKind,
  PLANT_GROWTH,
  SAPLING_STAGES,
  SPROUT_STAGES,
  type BuildingKind,
  type Direction,
  type ItemId,
} from '@factory/shared'
import type { BuildingDetails, BuildingView, BuildingViewOf, RockGround } from './frame.ts'
import { itemPlane } from './item-pictures.ts'
import * as models from './models.ts'

// How each kind of building looks: its model (from models.ts), made from what the page knows of it (BuildingView), and
// what that model depends on besides its kind (`key`: when the key changes, the model is made again; none, one model a
// kind). One entry for every kind, so a new kind does not compile until it has a look; each is handed its own kind's
// view (see BuildingDetails in frame.ts). Turning a model the way its building faces is the view's (see `turnOf` in
// world-scene.ts).
type Look<V extends BuildingView = BuildingView> = {
  key?: (building: V) => string | number | boolean
  make: (building: V) => THREE.Object3D
  // What it is made of, for how it sounds hit and set down: stone (or fired clay), metal, soft (green or loose, or
  // cloth: it rustles), or else wood; and the colour it sparks (by what it is made of, if not given). See `hitLook`.
  hit?: 'stone' | 'metal' | 'soft'
  sparks?: number
  // Something to lie on (a bed): how high on its model a sleeper lies, in tiles. Something to sit on (a seat: see
  // seats.ts): how high its seat is, in tiles.
  bedTop?: number
  seatTop?: number
  // How it shows on the map (see the map view): a little picture, PX letters a row, each its colour ('.' the ground
  // showing through); 'none' for what is not drawn there (grass, which would cover the forest, flint, the dungeons' door
  // and walls); without one, a block of wood (anything else a player put down).
  glyph?: Glyph | 'none'
  // How far past the edge of its tile a pipe's end reaches to meet it, from the edge of its tile to its side (see
  // `pipe` in models/machines.ts).
  pipedReach?: number
}

// A picture on the map (see Look's `glyph`).
export type Glyph = { rows: readonly string[]; colors: Readonly<Record<string, Rgb>> }
type Rgb = readonly [number, number, number]
// The colours of the pictures on the map.
const LEAF: Rgb = [0x2f, 0x5a, 0x24]
const LEAF_LIGHT: Rgb = [0x44, 0x75, 0x30]
const TRUNK: Rgb = [0x5a, 0x3e, 0x26]
const BUSH: Rgb = [0x3f, 0x7a, 0x34]
const BERRY: Rgb = [0xc8, 0x32, 0x4f]
const STONE: Rgb = [0x6a, 0x6e, 0x76]
const STONE_LIGHT: Rgb = [0xa4, 0xa8, 0xae]
const WOOD: Rgb = [0x9a, 0x6e, 0x42]
const WOOD_DARK: Rgb = [0x6b, 0x4a, 0x2c]
const SOIL: Rgb = [0x4e, 0x36, 0x24]
const SPROUT: Rgb = [0x7c, 0xb0, 0x4a]
const FIRE: Rgb = [0xf0, 0x8a, 0x2c]
const BONE: Rgb = [0xe6, 0xdf, 0xc8]
const STRAW: Rgb = [0xd8, 0xc2, 0x7a]
const BLOOD: Rgb = [0x7a, 0x0f, 0x1a]
const DARK_STONE: Rgb = [0x2c, 0x28, 0x30]
const WAYSTONE: Rgb = [0x87, 0x8c, 0xa7]
const ESSENCE: Rgb = [0x8f, 0xd6, 0xff]
const PETAL: Rgb = [0xf2, 0xc4, 0x1c]
const SEED: Rgb = [0x5a, 0x3a, 0x1c]
const STEM: Rgb = [0x4f, 0x8a, 0x3a]
const CLAY: Rgb = [0xba, 0x89, 0x76]
const CLAY_DARK: Rgb = [0x89, 0x5d, 0x4f]
const BRICK: Rgb = [0xc1, 0x4e, 0x2f]
const BRICK_DARK: Rgb = [0x8a, 0x32, 0x20]
const COPPER: Rgb = [0xd2, 0x7a, 0x3c]
const TIN: Rgb = [0xdc, 0xdf, 0xd4]
const CACTUS: Rgb = [0x3c, 0x7a, 0x3a]
const PALM_TRUNK: Rgb = [0xa4, 0x7d, 0x55]
const PALM_PLANK: Rgb = [0xd0, 0xa2, 0x6c]
const PALM_FROND: Rgb = [0x58, 0x99, 0x3f]
const SAND_DARK: Rgb = [0xc0, 0xa4, 0x68]
const WEB: Rgb = [0xee, 0xee, 0xe8]
const MUSHROOM_CAP: Rgb = [0xd2, 0x3a, 0x2a]
const FROSTGRASS: Rgb = [0xcf, 0xe6, 0xf2]
const HONEY: Rgb = [0xe8, 0xa8, 0x2c]
const COMB: Rgb = [0xb8, 0x7a, 0x1c]
const LINEN: Rgb = [0xf0, 0xec, 0xe0]
const STRAW_DARK: Rgb = [0x9a, 0x6a, 0x22]
const POND: Rgb = [0x3a, 0x74, 0xb0]
// Anything else a player put down (a chest, the stations, a barrel...): a block of wood.
const BUILT: Glyph = { rows: ['dddd', 'dwwd', 'dwwd', 'dddd'], colors: { d: WOOD_DARK, w: WOOD } }

// How a kind shows on the map: its picture, or none (see Look's `glyph`: grass, which would cover the forest, flint, the
// dungeon's door and the pyramid's walls).
export function mapGlyph(kind: BuildingKind): Glyph | undefined {
  const glyph = lookOf(kind).glyph
  return glyph === 'none' ? undefined : (glyph ?? BUILT)
}

// How far a pipe's end reaches over to a kind of building beside it (see Look's `pipedReach`).
function pipedReach(kind: string): number {
  return isBuildingKind(kind) ? (lookOf(kind).pipedReach ?? 0) : 0
}

// How a hit on a kind of building looks and sounds (see game/combat/attack-feedback.ts): what it is made of, and its sparks.
export function hitLook(kind: BuildingKind): { material: 'stone' | 'metal' | 'soft' | 'wood'; sparks: number } {
  const look = lookOf(kind)
  const material = look.hit ?? 'wood'
  return { material, sparks: look.sparks ?? (material === 'soft' ? 0x6fbf4a : 0xc49562) }
}

// How high a sleeper lies on a bed (or a straw mat, a sleeping bag), in tiles.
export function bedTopOf(kind: BuildingKind): number {
  return lookOf(kind).bedTop ?? 0.1
}

export function seatTopOf(kind: BuildingKind): number {
  return lookOf(kind).seatTop ?? 0.4
}

// What a building's model depends on: when this changes, the model is made again.
export function buildingKey(building: BuildingView): string {
  const key = lookOf(building.kind).key
  return key ? `${building.kind}|${key(building)}` : building.kind
}

export function buildingModel(building: BuildingView): THREE.Object3D {
  return lookOf(building.kind).make(building)
}

// A building as it is drawn before anything has happened to it (one about to be placed: see updateGhosts in
// world-scene.ts): its kind's details as a new one has them.
export function newBuildingView(kind: BuildingKind, x: number, y: number, dir: Direction): BuildingView {
  const details = (FRESH as Partial<Record<BuildingKind, object>>)[kind] ?? {}
  return { id: 0, kind, x, y, dir, ...details } as BuildingView
}

// The kinds drawn from something besides where they are (see BuildingDetails), and how a new one of each is.
type Detailed = { [K in BuildingKind]: unknown extends BuildingDetails<K> ? never : K }[BuildingKind]
const unlit = { lit: false }
const FRESH: { readonly [K in Detailed]: BuildingDetails<K> } = {
  sapling: { stage: 0 },
  sprout: { stage: 0 },
  'young-cactus': { stage: 0 },
  'young-palm': { stage: 0 },
  rock: { ground: 'bare' },
  'copper-rock': { ground: 'bare' },
  'tin-rock': { ground: 'bare' },
  mushroom: { bulbs: 1 },
  loose: { item: 0 },
  fence: { connect: 0 },
  gate: { connect: 0, open: false },
  'wood-door': { connect: 0, open: false, frame: [] },
  'wood-wall': { connect: 0 },
  'stone-wall': { connect: 0 },
  'brick-wall': { connect: 0 },
  'wood-floor': { connect: 0, path: false },
  'stone-floor': { connect: 0, path: false },
  pier: { connect: 0 },
  plot: { connect: 0, soil: 'plain' },
  campfire: unlit,
  oven: unlit,
  kiln: unlit,
  heater: unlit,
  torch: { lit: true },
  stump: {},
  'oak-workbench': {},
  anvil: {},
  carpenter: {},
  pottery: {},
  'alchemy-table': {},
  barrel: { barrel: { sealed: false, liquid: '', fill: 0, composting: false } },
  rack: { rack: 'empty' },
  bricks: { bricks: { count: 1, fired: false } },
  mold: { casting: { ingot: 0, fill: 0, harden: 0 } },
  feeder: { feed: 0 },
  pedestal: {},
  altar: {},
  pipe: { ends: 0, pipeTo: [] },
  'armor-stand': { armor: [] },
  loom: { weaving: false },
}

// A kind's look, as one for any building (it is only ever handed its own kind's: see buildingKey and buildingModel).
function lookOf(kind: BuildingKind): Look {
  return LOOKS[kind] as unknown as Look
}

// How far a young plant has grown, by its stage out of how many it has, as one of its few looks (`growthLook`).
const growth = (building: { stage: number }, stages: number): number => models.growthLook(Math.min(building.stage, stages) / stages)
const CACTUS_GROW = PLANT_GROWTH.cactus.growTicks
const PALM_GROW = PLANT_GROWTH.palm.growTicks

// How full a feed trough is drawn, in FEED_STEPS steps: 0 only when it is empty, at least 1 with anything in it.
const FEED_STEPS = 8
function feedStep(feed: number): number {
  return feed <= 0 ? 0 : Math.max(1, Math.min(FEED_STEPS, Math.round(feed * FEED_STEPS)))
}

// A pedestal's or an altar's model, with what is on it floating over it at `height` (made to bob and spin in
// updateBuildings), its picture its own, to tint, and let go of with the model (see `forgetModel` in world-scene.ts).
function withFloating(model: THREE.Group, item: ItemId | undefined, height: number): THREE.Group {
  if (item === undefined) return model
  const floating = itemPlane(item)
  floating.material = (floating.material as THREE.MeshBasicMaterial).clone()
  floating.userData.ownMaterial = true
  floating.name = 'floating'
  floating.position.y = height
  floating.userData.baseY = height
  model.add(floating)
  return model
}

// A key of a tool shown in or on a station (its item), and the model's own name for it.
const toolKey = (building: { tool?: ItemId }): string => (building.tool === undefined ? '' : getItem(building.tool).key)
const toolOf = (building: { tool?: ItemId }): string | undefined => (building.tool === undefined ? undefined : getItem(building.tool).key)

// One a kind, needing nothing but where it is (a tree's shape varies from tile to tile, the same every time).
const placed = <V extends BuildingView>(make: (x: number, y: number) => THREE.Object3D): Look<V> => ({ make: ({ x, y }) => make(x, y) })
// A rock: the same, and what it lies on.
const stony = <V extends BuildingView & { ground: RockGround }>(make: (x: number, y: number, ground: RockGround) => THREE.Object3D): Look<V> => ({
  key: ({ ground }) => ground,
  make: ({ x, y, ground }) => make(x, y, ground),
})
// One a kind.
const plain = <V extends BuildingView>(make: () => THREE.Object3D): Look<V> => ({ make: () => make() })
// A wall or floor: joined to the like of it round it (`connect`).
const joined = <V extends BuildingView & { connect: number }>(make: (building: V) => THREE.Object3D): Look<V> => ({ key: (building) => building.connect, make })
// A fire: alight or not, and smoking (leaves cooking on it).
const fire = (make: (lit: boolean) => THREE.Group): Look<BuildingViewOf<'campfire' | 'oven' | 'kiln'>> => ({
  key: (building) => `${building.lit}${building.smoking ? 's' : ''}`,
  make: (building) => {
    const made = make(building.lit)
    if (building.smoking) made.add(models.smoke())
    return made
  },
})
// The factory's machines (put away for now): a plain block.
const factoryMachine: Look<BuildingViewOf<'extractor'>> = { make: () => models.machine(0x7a6a55) }

const LOOKS: { readonly [K in BuildingKind]: Look<BuildingViewOf<K>> } = {
  extractor: factoryMachine,
  belt: {
    make: () => {
      const made = models.machine(0x3a3530)
      made.scale.y = 0.15
      return made
    },
  },
  worker: { ...plain(models.workerSkeleton), glyph: { rows: ['.bb.', '.eb.', 'bbbb', '.bb.'], colors: { b: BONE, e: ESSENCE } } },
  // Plants, rocks and what grows wild.
  tree: { ...placed(models.tree), glyph: { rows: ['.ll.', 'lLLL', 'LLLL', '.tt.'], colors: { l: LEAF_LIGHT, L: LEAF, t: TRUNK } } },
  'palm-tree': { ...placed(models.palmTree), glyph: { rows: ['f.f.', '.ff.', '.t..', 'tt..'], colors: { f: PALM_FROND, t: PALM_TRUNK } } },
  bush: { glyph: { rows: ['....', '.bb.', 'brrb', '.bb.'], colors: { b: BUSH, r: BERRY } }, ...placed(models.bush), hit: 'soft' },
  rock: { glyph: { rows: ['....', '.ss.', 'sSSS', 'SSSS'], colors: { s: STONE_LIGHT, S: STONE } }, ...stony(models.rock), hit: 'stone', sparks: 0xb9bcc2 },
  grass: { glyph: 'none', ...placed(models.grass), hit: 'soft' },
  sunflower: {
    glyph: { rows: ['.pp.', 'pssp', '.pp.', '.g..'], colors: { p: PETAL, s: SEED, g: STEM } },
    ...placed(models.sunflower),
    hit: 'soft',
    sparks: 0xf2c41c,
  },
  frostgrass: { glyph: { rows: ['f.f.', '.ff.', 'f.ff', '.ff.'], colors: { f: FROSTGRASS } }, ...placed(models.frostgrass), hit: 'soft', sparks: 0xd8eef6 },
  clay: { glyph: { rows: ['....', '.cc.', 'cCCc', 'CCCC'], colors: { c: CLAY, C: CLAY_DARK } }, ...placed(models.clay), hit: 'stone', sparks: 0xba8976 },
  'copper-rock': {
    glyph: { rows: ['....', '.so.', 'sSoS', 'SoSS'], colors: { s: STONE_LIGHT, S: STONE, o: COPPER } },
    ...stony((x, y, ground) => models.oreRock(x, y, 'copper', ground)),
    hit: 'stone',
    sparks: 0xd27a3c,
  },
  'tin-rock': {
    glyph: { rows: ['....', '.so.', 'sSoS', 'SoSS'], colors: { s: STONE_LIGHT, S: STONE, o: TIN } },
    ...stony((x, y, ground) => models.oreRock(x, y, 'tin', ground)),
    hit: 'stone',
    sparks: 0xdcdfd4,
  },
  cactus: { glyph: { rows: ['.c..', 'cc.c', '.ccc', '.c..'], colors: { c: CACTUS } }, ...placed(models.cactus), hit: 'soft' },
  sand: { glyph: { rows: ['....', '.dd.', 'dddd', '....'], colors: { d: SAND_DARK } }, ...placed(models.sandPile), hit: 'soft', sparks: 0xe3cd94 },
  'sandstone-wall': { glyph: 'none', ...placed(models.sandstoneWall), hit: 'stone', sparks: 0xc8784a },
  sapling: {
    glyph: { rows: ['....', '.g..', '.gg.', '....'], colors: { g: SPROUT } },
    key: (b) => growth(b, SAPLING_STAGES),
    make: (b) => models.sapling(growth(b, SAPLING_STAGES)),
  },
  sprout: {
    glyph: { rows: ['....', '.g..', '.gg.', '....'], colors: { g: SPROUT } },
    key: (b) => growth(b, SPROUT_STAGES),
    make: (b) => models.sprout(growth(b, SPROUT_STAGES)),
  },
  'young-cactus': {
    glyph: { rows: ['....', '.c..', '.cc.', '....'], colors: { c: CACTUS } },
    ...{ key: (b) => growth(b, CACTUS_GROW), make: (b) => models.youngCactus(growth(b, CACTUS_GROW)) },
    hit: 'soft',
  },
  'young-palm': {
    glyph: { rows: ['....', '.f..', '.t..', '....'], colors: { f: PALM_FROND, t: PALM_TRUNK } },
    ...{ key: (b) => growth(b, PALM_GROW), make: (b) => models.youngPalm(growth(b, PALM_GROW)) },
    hit: 'soft',
  },
  mushroom: {
    glyph: { rows: ['....', '.mm.', 'mmmm', '.ww.'], colors: { m: MUSHROOM_CAP, w: WEB } },
    ...{ key: (b) => b.bulbs, make: (b) => models.mushrooms(b.bulbs, b.x, b.y) },
    hit: 'soft',
    sparks: 0xd23a2a,
  },
  loose: { glyph: 'none', key: (b) => b.item, make: (b) => models.loose(b.item ? getItem(b.item).key : '', b.x, b.y) },
  hive: { glyph: { rows: ['.hh.', 'hcch', 'hcch', '.hh.'], colors: { h: HONEY, c: COMB } }, ...plain(models.beehive), hit: 'soft', sparks: 0xe8a020 },
  beebox: { ...plain(models.beeBox), glyph: { rows: ['wwww', 'whhw', 'whhw', 'wwww'], colors: { w: WOOD, h: HONEY } } },
  // Farmland: what it runs on into, how it was fertilised (see `plot` in models/homestead.ts), and its crop.
  plot: {
    glyph: { rows: ['dddd', 'dgdg', 'dddd', 'dgdg'], colors: { d: SOIL, g: SPROUT } },
    key: (b) => `${b.cropKind ?? ''}${b.cropStage ?? ''}|${b.soil}|${b.connect}`,
    make: (b) => {
      const made = models.plot(b.soil, b.connect, b.x, b.y)
      if (b.cropStage !== undefined) made.add(models.crop(b.cropStage, b.cropKind, b.x, b.y))
      return made
    },
    hit: 'soft',
  },
  // Fences, walls, gates, doors and floors.
  fence: {
    glyph: { rows: ['....', 'wwww', 'w..w', '....'], colors: { w: WOOD } },
    key: (b) => `${b.connect}${b.tied ? 't' : ''}`,
    make: (b) => models.fence(b.connect, b.tied),
  },
  gate: {
    glyph: { rows: ['....', 'wddw', 'w..w', '....'], colors: { w: WOOD, d: WOOD_DARK } },
    key: (b) => `${gateRunsAcross(b.connect)}${b.open}`,
    make: (b) => models.gate(gateRunsAcross(b.connect), b.open),
  },
  'wood-wall': { ...joined((b) => models.woodWall(b.connect, b.x, b.y)), glyph: { rows: ['dddd', 'dddd', 'dddd', 'dddd'], colors: { d: WOOD_DARK } } },
  'stone-wall': {
    hit: 'stone',
    ...joined((b) => models.stoneWall(b.connect, b.x, b.y)),
    glyph: { rows: ['SsSS', 'SSsS', 'SsSS', 'SSsS'], colors: { s: STONE_LIGHT, S: STONE } },
  },
  'brick-wall': {
    hit: 'stone',
    ...joined((b) => models.brickWall(b.connect, b.x, b.y)),
    glyph: { rows: ['bbdb', 'dbbb', 'bbdb', 'dbbb'], colors: { b: BRICK, d: BRICK_DARK } },
  },
  'wood-floor': {
    key: (b) => `${b.connect}${b.path ? 'p' : ''}`,
    make: (b) => models.woodFloor(b.x, b.y, b.connect, b.path),
    glyph: { rows: ['wwww', 'dddd', 'wwww', 'dddd'], colors: { w: WOOD, d: WOOD_DARK } },
  },
  'stone-floor': {
    hit: 'stone',
    key: (b) => `${b.connect}${b.path ? 'p' : ''}`,
    make: (b) => models.stoneFloor(b.x, b.y, b.connect, b.path),
    glyph: { rows: ['sSss', 'ssSs', 'Ssss', 'ssSs'], colors: { s: STONE_LIGHT, S: STONE } },
  },
  pier: { ...joined((b) => models.pier(b.x, b.y, b.connect)), glyph: { rows: ['pppp', 'dddd', 'pppp', 'dddd'], colors: { p: PALM_PLANK, d: PALM_TRUNK } } },
  'wood-door': {
    glyph: { rows: ['dddd', 'wwww', 'wwww', 'dddd'], colors: { d: WOOD_DARK, w: WOOD } },
    key: (b) => `${gateRunsAcross(b.connect)}${b.open}${b.frame.join(',')}`,
    make: (b) => models.woodDoor(gateRunsAcross(b.connect), b.open, b.frame, b.x, b.y),
  },
  // The dungeons' doors: the ice crypt's of ice, the pyramid's of sandstone.
  door: {
    glyph: 'none',
    key: (b) => dungeonKindAt(b.x, b.y) ?? '',
    make: (b) => (dungeonKindAt(b.x, b.y) === 'pyramid' ? models.sandstoneDoor() : models.iceDoor()),
  },
  // The stations: what is in a tool slot shows (in a stump, on a workbench or an anvil).
  stump: { key: toolKey, make: (b) => models.stump(toolOf(b)) },
  'oak-workbench': { key: toolKey, make: (b) => models.oakWorkbench(toolOf(b)) },
  anvil: { hit: 'metal', key: toolKey, make: (b) => models.anvil(toolOf(b)) },
  carpenter: plain(models.carpentersBench),
  pottery: plain(models.potteryStation),
  // The alchemy table: the liquid in its basin, in steps of a quarter.
  'alchemy-table': {
    key: (b) => `${b.tank?.liquid ?? ''}|${Math.round((b.tank?.fill ?? 0) * 4)}`,
    make: (b) => models.alchemyTable(b.tank?.liquid, b.tank?.fill),
  },
  'disassembly-table': plain(models.disassemblyTable),
  // Fires.
  campfire: { ...fire(models.campfire), glyph: { rows: ['....', '.ff.', 'sffs', 'ssss'], colors: { f: FIRE, s: STONE } } },
  oven: { hit: 'stone', ...fire(models.oven), glyph: { rows: ['.ss.', 'ssss', 'sffs', 'ssss'], colors: { f: FIRE, s: STONE } } },
  kiln: { ...fire(models.kiln), hit: 'stone' },
  heater: { hit: 'metal', key: (b) => b.lit, make: (b) => models.bronzeHeater(b.lit) },
  // The machines.
  boiler: { hit: 'metal', ...plain(models.bronzeBoiler), pipedReach: 0.18 },
  loom: { ...plain(models.mechanicalLoom), pipedReach: 0.08 },
  pipe: { hit: 'metal', key: (b) => `${b.ends}|${b.pipeTo.join(',')}`, make: (b) => models.pipe(b.ends, b.pipeTo.map(pipedReach)) },
  well: { hit: 'stone', ...plain(models.well), glyph: { rows: ['wwww', '.ss.', 'sPPs', '.ss.'], colors: { w: WOOD, s: STONE, P: POND } }, pipedReach: 0.05 },
  barrel: {
    key: (b) => `${b.barrel.sealed}|${b.barrel.liquid}|${Math.round(b.barrel.fill * 8)}|${b.barrel.composting}`,
    make: (b) => models.barrel(b.barrel.sealed, b.barrel.liquid, b.barrel.fill, b.barrel.composting),
  },
  rack: { key: (b) => b.rack, make: (b) => models.rack(b.rack) },
  feeder: { key: (b) => feedStep(b.feed), make: (b) => models.feeder(feedStep(b.feed) / FEED_STEPS) },
  bricks: { hit: 'stone', key: (b) => `${b.bricks.count}${b.bricks.fired ? 'f' : ''}`, make: (b) => models.brickStack(b.bricks.count, b.bricks.fired) },
  // An ingot mold: the metal in steps, a tenth of its filling and a CAST_STEPS-th of its hardening (each a new model).
  mold: {
    hit: 'stone',
    key: (b) => `${b.casting.ingot}|${Math.round(b.casting.fill * 10)}|${Math.round(b.casting.harden * models.CAST_STEPS)}`,
    make: (b) => {
      const mold = models.ingotMold()
      const cast = b.casting
      if (cast.ingot !== 0) mold.add(models.castMetal(getItem(cast.ingot).color, Math.round(cast.fill * 10) / 10, cast.harden))
      return mold
    },
  },
  // What floats over a pedestal or an altar.
  altar: {
    hit: 'stone',
    glyph: { rows: ['b..b', 'bRRb', 'sRRs', 'ssss'], colors: { b: BONE, R: BLOOD, s: DARK_STONE } },
    key: (b) => b.shown ?? '',
    make: (b) => withFloating(models.altar(), b.shown, models.ALTAR_HOLD_Y),
  },
  pedestal: {
    hit: 'stone',
    glyph: { rows: ['ssss', '.s..', '.s..', 'ssss'], colors: { s: STONE } },
    key: (b) => b.shown ?? '',
    make: (b) => withFloating(models.pedestal(), b.shown, models.PEDESTAL_HOLD_Y),
  },
  waystone: { hit: 'stone', ...plain(models.waystone), glyph: { rows: ['.ss.', 'sees', 'ssss', 'dddd'], colors: { s: WAYSTONE, e: ESSENCE, d: DARK_STONE } } },
  // Furniture.
  chest: plain(models.chest),
  table: plain(models.table),
  chair: { ...plain(models.chair), seatTop: 0.385 },
  'low-table': plain(models.lowTable),
  'round-table': plain(models.roundTable),
  bed: { hit: 'soft', sparks: 0xc49562, ...plain(models.sleepingBag), bedTop: 0.14 },
  'straw-mat': {
    hit: 'soft',
    sparks: 0xd8c27a,
    glyph: { rows: ['....', 'hdhh', 'hhdh', '....'], colors: { h: STRAW, d: STRAW_DARK } },
    ...plain(models.strawMat),
    bedTop: 0.06,
  },
  'wood-bed': { glyph: { rows: ['dddd', 'dlld', 'dssd', 'dssd'], colors: { d: WOOD_DARK, l: WEB, s: LINEN } }, ...plain(models.bed), bedTop: 0.36 },
  torch: { ...plain(models.torch), glyph: { rows: ['.f..', '.f..', '.w..', '.w..'], colors: { f: FIRE, w: WOOD } } },
  dummy: { hit: 'soft', sparks: 0xd8c27a, ...plain(models.targetDummy), glyph: { rows: ['.hh.', 'hhhh', '.hh.', '.ww.'], colors: { h: STRAW, w: WOOD } } },
  // An armour stand dressed in what is on it, each piece by its item (as a player is: see `wear`).
  'armor-stand': {
    glyph: { rows: ['.ww.', 'wwww', '.ww.', 'w..w'], colors: { w: WOOD } },
    key: (b) => b.armor.join(','),
    make: (b) =>
      models.armorStand(
        b.armor.map((item) => {
          if (!item) return undefined
          const def = getItem(item)
          return { key: def.key, color: new THREE.Color(def.color).getHex() }
        }),
      ),
  },
  // The camps.
  'skeleton-camp': { ...plain(models.camp), hit: 'soft', sparks: 0x8a5a3a },
  'goblin-camp': { ...plain(models.goblinCamp), hit: 'soft', sparks: 0x8a5a3a },
  tomb: { ...plain(models.tomb), hit: 'stone', sparks: 0xd2b47a },
}
