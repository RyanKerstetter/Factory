import * as THREE from 'three'
import {
  dungeonKindAt,
  gateRunsAcross,
  getItem,
  PLANT_GROWTH,
  SAPLING_STAGES,
  SEEDLING_STAGES,
  SPROUT_STAGES,
  type BuildingKind,
  type ItemId,
} from '../../../../packages/shared/src/index.ts'
import type { BuildingView } from './frame.ts'
import { itemPlane } from './item-pictures.ts'
import * as models from './models.ts'

// How each kind of building looks: its model (from models.ts), made from what the page knows of it (BuildingView), and
// what that model depends on besides its kind (`key`: when the key changes, the model is made again; none, one model a
// kind). One entry for every kind, so a new kind does not compile until it has a look. Turning a model the way its
// building faces is the view's (see `turnOf` in three-view.ts).
type Look = {
  key?: (building: BuildingView) => string | number | boolean
  make: (building: BuildingView) => THREE.Object3D
}

// What a building's model depends on: when this changes, the model is made again.
export function buildingKey(building: BuildingView): string {
  const key = LOOKS[building.kind].key
  return key ? `${building.kind}|${key(building)}` : building.kind
}

export function buildingModel(building: BuildingView): THREE.Object3D {
  return LOOKS[building.kind].make(building)
}

// How far a young plant has grown, by its stage out of how many it has, as one of its few looks (`growthLook`).
const growth = (building: BuildingView, stages: number): number => models.growthLook(Math.min(building.stage ?? 0, stages) / stages)
const CACTUS_GROW = PLANT_GROWTH.cactus.growTicks
const PALM_GROW = PLANT_GROWTH.palm.growTicks

// How full a feed trough is drawn, in FEED_STEPS steps: 0 only when it is empty, at least 1 with anything in it.
const FEED_STEPS = 8
function feedStep(feed: number): number {
  return feed <= 0 ? 0 : Math.max(1, Math.min(FEED_STEPS, Math.round(feed * FEED_STEPS)))
}

// A pedestal's or an altar's model, with what is on it floating over it at `height` (made to bob and spin in
// updateBuildings), its picture its own, to tint, and let go of with the model (see `forgetModel` in three-view.ts).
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
const toolKey = (building: BuildingView): string => (building.tool === undefined ? '' : getItem(building.tool).key)
const toolOf = (building: BuildingView): string | undefined => (building.tool === undefined ? undefined : getItem(building.tool).key)

// One a kind, needing nothing but where it is (a tree's shape varies from tile to tile, the same every time).
const placed = (make: (x: number, y: number) => THREE.Object3D): Look => ({ make: ({ x, y }) => make(x, y) })
// One a kind.
const plain = (make: () => THREE.Object3D): Look => ({ make: () => make() })
// A fence, wall or floor: joined to the like of it round it (`connect`).
const joined = (make: (building: BuildingView) => THREE.Object3D): Look => ({ key: (building) => building.connect ?? 0, make })
// A fire: alight or not, and smoking (leaves cooking on it).
const fire = (make: (lit: boolean) => THREE.Group): Look => ({
  key: (building) => `${building.lit ?? false}${building.smoking ? 's' : ''}`,
  make: (building) => {
    const made = make(building.lit ?? false)
    if (building.smoking) made.add(models.smoke())
    return made
  },
})
// The factory's machines (put away for now): a plain block.
const factoryMachine: Look = { make: (building) => models.machine(building.kind === 'belt' ? 0x3a3530 : 0x7a6a55) }

const LOOKS: Record<BuildingKind, Look> = {
  miner: factoryMachine,
  extractor: factoryMachine,
  belt: {
    make: () => {
      const made = models.machine(0x3a3530)
      made.scale.y = 0.15
      return made
    },
  },
  worker: plain(models.workerSkeleton),
  // Plants, rocks and what grows wild.
  tree: placed(models.tree),
  'palm-tree': placed(models.palmTree),
  bush: plain(models.bush),
  rock: placed(models.rock),
  grass: placed(models.grass),
  sunflower: placed(models.sunflower),
  frostgrass: placed(models.frostgrass),
  clay: placed(models.clay),
  'copper-rock': placed((x, y) => models.oreRock(x, y, 'copper')),
  'tin-rock': placed((x, y) => models.oreRock(x, y, 'tin')),
  cactus: placed(models.cactus),
  sand: placed(models.sandPile),
  cobweb: placed(models.cobweb),
  'sandstone-wall': placed(models.sandstoneWall),
  sapling: { key: (b) => growth(b, SAPLING_STAGES), make: (b) => models.sapling(growth(b, SAPLING_STAGES)) },
  sprout: { key: (b) => growth(b, SPROUT_STAGES), make: (b) => models.sprout(growth(b, SPROUT_STAGES)) },
  seedling: { key: (b) => growth(b, SEEDLING_STAGES), make: (b) => models.seedling(growth(b, SEEDLING_STAGES)) },
  'young-cactus': { key: (b) => growth(b, CACTUS_GROW), make: (b) => models.youngCactus(growth(b, CACTUS_GROW)) },
  'young-palm': { key: (b) => growth(b, PALM_GROW), make: (b) => models.youngPalm(growth(b, PALM_GROW)) },
  mushroom: { key: (b) => b.bulbs ?? 1, make: (b) => models.mushrooms(b.bulbs ?? 1, b.x, b.y) },
  loose: { key: (b) => b.item ?? 0, make: (b) => models.loose(b.item ? getItem(b.item).key : '', b.x, b.y) },
  hive: plain(models.beehive),
  beebox: plain(models.beeBox),
  // Farmland: its water in steps of a fifth (so it is not made again every time it dries a little), and its crop.
  plot: {
    key: (b) => `${b.cropKind ?? ''}${b.cropStage ?? ''}|${Math.round((b.water ?? 0) / 20)}`,
    make: (b) => {
      const made = models.plot(Math.round((b.water ?? 0) / 20) * 20)
      if (b.cropStage !== undefined) made.add(models.crop(b.cropStage, b.cropKind))
      return made
    },
  },
  // Fences, walls, gates, doors and floors.
  fence: { key: (b) => `${b.connect ?? 0}${b.tied ? 't' : ''}`, make: (b) => models.fence(b.connect ?? 0, b.tied) },
  gate: { key: (b) => `${gateRunsAcross(b.connect ?? 0)}${b.open ?? false}`, make: (b) => models.gate(gateRunsAcross(b.connect ?? 0), b.open ?? false) },
  'wood-wall': joined((b) => models.woodWall(b.connect ?? 0, b.x, b.y)),
  'stone-wall': joined((b) => models.stoneWall(b.connect ?? 0, b.x, b.y)),
  'brick-wall': joined((b) => models.brickWall(b.connect ?? 0, b.x, b.y)),
  'wood-floor': joined((b) => models.woodFloor(b.x, b.y, b.connect ?? 0)),
  'stone-floor': joined((b) => models.stoneFloor(b.x, b.y, b.connect ?? 0)),
  'wood-door': {
    key: (b) => `${gateRunsAcross(b.connect ?? 0)}${b.open ?? false}${b.frame?.join(',') ?? ''}`,
    make: (b) => models.woodDoor(gateRunsAcross(b.connect ?? 0), b.open ?? false, b.frame, b.x, b.y),
  },
  // The dungeons' doors: the ice crypt's of ice, the pyramid's of sandstone.
  door: { key: (b) => dungeonKindAt(b.x, b.y) ?? '', make: (b) => (dungeonKindAt(b.x, b.y) === 'pyramid' ? models.sandstoneDoor() : models.iceDoor()) },
  // The stations: what is in a tool slot shows (in a stump, on a workbench or an anvil).
  stump: { key: toolKey, make: (b) => models.stump(toolOf(b)) },
  workbench: { key: toolKey, make: (b) => models.workbench(toolOf(b)) },
  anvil: { key: toolKey, make: (b) => models.anvil(toolOf(b)) },
  carpenter: plain(models.carpentersBench),
  pottery: plain(models.potteryStation),
  // The alchemy table: the liquid in its basin, in steps of a quarter.
  'alchemy-table': {
    key: (b) => `${b.tank?.liquid ?? ''}|${Math.round((b.tank?.fill ?? 0) * 4)}`,
    make: (b) => models.alchemyTable(b.tank?.liquid, b.tank?.fill),
  },
  // Fires.
  campfire: fire(models.campfire),
  oven: fire(models.oven),
  kiln: fire(models.kiln),
  heater: { key: (b) => b.lit ?? false, make: (b) => models.bronzeHeater(b.lit ?? false) },
  // The machines.
  boiler: plain(models.bronzeBoiler),
  loom: plain(models.mechanicalLoom),
  pipe: { key: (b) => `${b.ends ?? 0}|${b.pipeTo?.join(',') ?? ''}`, make: (b) => models.pipe(b.ends ?? 0, b.pipeTo) },
  well: plain(models.well),
  barrel: {
    key: (b) => (b.barrel ? `${b.barrel.sealed}|${b.barrel.liquid}|${Math.round(b.barrel.fill * 8)}|${b.barrel.composting}` : ''),
    make: (b) => (b.barrel ? models.barrel(b.barrel.sealed, b.barrel.liquid, b.barrel.fill, b.barrel.composting) : models.barrel()),
  },
  rack: { key: (b) => b.rack ?? 'empty', make: (b) => models.rack(b.rack) },
  feeder: { key: (b) => feedStep(b.feed ?? 0), make: (b) => models.feeder(feedStep(b.feed ?? 0) / FEED_STEPS) },
  bricks: { key: (b) => `${b.bricks?.count ?? 1}${b.bricks?.fired ? 'f' : ''}`, make: (b) => models.brickStack(b.bricks?.count ?? 1, b.bricks?.fired ?? false) },
  // An ingot mold: the metal in steps, a tenth of its filling and a CAST_STEPS-th of its hardening (each a new model).
  mold: {
    key: (b) => (b.casting ? `${b.casting.ingot}|${Math.round(b.casting.fill * 10)}|${Math.round(b.casting.harden * models.CAST_STEPS)}` : ''),
    make: (b) => {
      const mold = models.ingotMold()
      const cast = b.casting
      if (cast && cast.ingot !== 0) mold.add(models.castMetal(getItem(cast.ingot).color, Math.round(cast.fill * 10) / 10, cast.harden))
      return mold
    },
  },
  // What floats over a pedestal or an altar.
  altar: { key: (b) => b.shown ?? '', make: (b) => withFloating(models.altar(), b.shown, models.ALTAR_HOLD_Y) },
  pedestal: { key: (b) => b.shown ?? '', make: (b) => withFloating(models.pedestal(), b.shown, models.PEDESTAL_HOLD_Y) },
  waystone: plain(models.waystone),
  // Furniture.
  chest: plain(models.chest),
  table: plain(models.table),
  chair: plain(models.chair),
  'low-table': plain(models.lowTable),
  'round-table': plain(models.roundTable),
  bed: plain(models.sleepingBag),
  'straw-mat': plain(models.strawMat),
  'wood-bed': plain(models.bed),
  torch: plain(models.torch),
  dummy: plain(models.targetDummy),
  // An armour stand dressed in what is on it, each piece by its item (as a player is: see `wear`).
  'armor-stand': {
    key: (b) => b.armor?.join(',') ?? '',
    make: (b) =>
      models.armorStand(
        (b.armor ?? []).map((item) => {
          if (!item) return undefined
          const def = getItem(item)
          return { key: def.key, color: new THREE.Color(def.color).getHex() }
        }),
      ),
  },
  // The camps.
  'skeleton-camp': plain(models.camp),
  'goblin-camp': plain(models.goblinCamp),
  tomb: plain(models.tomb),
}
