import { BIOMES, type BiomeDef, type BiomeSite, type BuildingKind, type Terrain } from '@factory/shared'
import type { Graphics } from '../settings.ts'
import { newBuildingView } from './building-looks.ts'
import type { WorldFrame } from './frame.ts'
import { createThreeView } from './three-view.ts'

// The scene behind the main menu: a small island, palms on its beaches, in the middle of the sea, the waves rolling in
// to it from the sides. It is a world of its own, drawn as the game draws any (see three-view.ts), so it always looks
// as the game does.

// ---- tuning: change these to taste
// How big it is drawn (as the game's zoom: 1 shows about 46 tiles across a wide screen and 30 down it).
const ZOOM = 1.05
// The land: circles of grass or sand (tiles, from the middle of the island), run together, each tile the one's it is
// deepest in; `wander` is how far each one's coast bends in and out. Wide, so its beaches show either side of the menu.
const LAND: ReadonlyArray<{ ground: 'grass' | 'sand'; x: number; y: number; radius: number; wander: number }> = [
  { ground: 'grass', x: 0, y: -1, radius: 9.5, wander: 1.5 },
  { ground: 'sand', x: -10, y: 1, radius: 6.5, wander: 1.5 },
  { ground: 'sand', x: 10, y: 0, radius: 6.5, wander: 1.5 },
  { ground: 'sand', x: -3, y: 5, radius: 7, wander: 1 },
  { ground: 'sand', x: 5, y: 5, radius: 6.5, wander: 1 },
]
const SEED = 23
// What stands on it: palms along the beaches, and a camp by the water.
const STANDS: ReadonlyArray<readonly [BuildingKind, number, number]> = [
  ['palm-tree', -13, -1],
  ['palm-tree', -11, -3],
  ['palm-tree', -14, 3],
  ['palm-tree', -9, 4],
  ['palm-tree', 12, -3],
  ['palm-tree', 14, 0],
  ['palm-tree', 10, -5],
  ['palm-tree', 13, 4],
  ['young-palm', -11, 1],
  ['young-palm', 11, 2],
  ['tree', -4, -7],
  ['tree', 3, -8],
  ['tree', 6, -6],
  ['tree', -7, -5],
  ['bush', -8, -2],
  ['bush', 7, -3],
  ['grass', -7, -3],
  ['grass', 8, -4],
  ['grass', -6, -7],
  ['rock', -12, 5],
  ['rock', 15, 2],
  ['campfire', -11, 3],
]
const RAFT = { x: 11.6, y: 9.6, angle: 0.5 }

function island(): Terrain {
  const [grass] = BIOMES
  const sand: BiomeDef = { ...grass, ground: 'sand', soil: false }
  const sites: BiomeSite[] = LAND.map(({ ground, x, y, radius, wander }, index) => ({
    biome: { ...(ground === 'grass' ? grass : sand), joins: index > 0 },
    index,
    x,
    y,
    radius,
    bump: wander,
  }))
  const edges = LAND.map(({ x, y, radius, wander }) => ({ x, y, out: radius + wander + 1 }))
  return {
    seed: SEED,
    settings: { radius: 20 },
    sites,
    reach: {
      left: Math.floor(Math.min(...edges.map(({ x, out }) => x - out))),
      right: Math.ceil(Math.max(...edges.map(({ x, out }) => x + out))),
      top: Math.floor(Math.min(...edges.map(({ y, out }) => y - out))),
      bottom: Math.ceil(Math.max(...edges.map(({ y, out }) => y + out))),
    },
  }
}

// Draws it into `stage`, until it is told to stop.
export async function showMenuScene(stage: HTMLElement, graphics: Readonly<Graphics>): Promise<() => void> {
  const view = await createThreeView(stage, graphics)
  view.setGraphics(graphics)
  const terrain = island()
  const buildings = STANDS.map(([kind, x, y], i) => {
    const made = { ...newBuildingView(kind, x, y, 0), id: i + 1 }
    return made.kind === 'campfire' ? { ...made, lit: true } : made
  })
  const scene: Omit<WorldFrame, 'now'> = {
    terrain,
    fogLifted: true,
    daylight: 1,
    buildings,
    removingIds: new Set(),
    shaking: new Map(),
    alpha: 0,
    players: [],
    drops: [],
    animals: [],
    monsters: [],
    pets: [],
    bugs: [],
    traps: [],
    boats: [{ id: 1, kind: 'raft', ...RAFT }],
    attacks: { marks: [], beams: [], swishes: [], shots: [], sparks: [], numbers: [], puffs: [] },
    overlay: { pending: [], removing: [], bars: [] },
    rituals: [],
    warps: [],
    warpFlashes: [],
  }
  view.start(() => {
    view.look({ x: 0.5, y: 0.5 }, ZOOM)
    view.draw({ ...scene, now: performance.now() })
  })
  return () => view.destroy()
}
