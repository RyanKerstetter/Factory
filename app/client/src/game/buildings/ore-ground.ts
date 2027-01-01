import { CAMP_ROCKS, campRockAt, campRockSpots, tileKey, type FactoryWorld, type Terrain } from '@factory/shared'

const ORES = ['copper-rock', 'tin-rock'] as const
const CAMPS = ['goblin-camp', 'tomb'] as const

// The tiles with bare stone under them besides those of the camps the world grew (which the ground knows by itself: see
// `stonyAt` in render3d/ground-colors.ts): wherever else ore lies, and where the rocks of a camp put down there come up,
// whether or not they have been broken.
export class OreGround {
  private changes = -1
  private world: FactoryWorld | undefined
  private found: ReadonlySet<number> = new Set()

  // (The same set until one of them comes or goes.)
  tiles(world: FactoryWorld, terrain: Terrain | undefined): ReadonlySet<number> {
    if (!terrain) return this.found
    let changes = 0
    for (const kind of [...ORES, ...CAMPS]) changes += world.changesOf(kind)
    if (changes === this.changes && world === this.world) return this.found
    this.changes = changes
    this.world = world
    const now = new Set<number>()
    const add = (x: number, y: number): void => {
      if (!campRockAt(terrain, x, y)) now.add(tileKey(x, y))
    }
    for (const kind of ORES) for (const { x, y } of world.ofKind(kind)) add(x, y)
    for (const kind of CAMPS)
      for (const camp of world.ofKind(kind)) for (const { x, y } of campRockSpots(terrain.seed, camp.x, camp.y, CAMP_ROCKS[kind].count)) add(x, y)
    if (now.size !== this.found.size || [...now].some((key) => !this.found.has(key))) this.found = now
    return this.found
  }
}
