import { BUILDINGS, isCampKind, type BuildingKind } from './buildings.ts'
import type { Refusal } from './commands.ts'
import type { DropList, DropTables } from './drops-data.ts'
import type { ToolKind } from './items.ts'
import type { Weapon } from './weapons.ts'

// How the plants, rocks and camps of the world come apart under a hit, kind by kind, in one place: what wears one down,
// what a hit with anything else is told, whether it goes at a single hit, and what it drops when it goes (a list in
// data/drops.json; how many of each, and its hits, are data). The server's `hit` (commands.ts) goes by this for every
// kind here, and handles the few that do more than come apart (a tree punched for sticks, grass, a beehive, farmland,
// what lies loose, a mushroom's bulbs) itself.
// - `by`: what wears it down, and by how much a hit: `any` weapon, by its `harvest`; a kind of `tool`, by its harvest;
//   one `weapon` only, by its harvest, or (`perHit`) a hit a swing; or `hammer`, the building hammer, a hit a swing.
// - `refuse`: what a hit with anything that does not wear it down is told (none: it is just not hurt).
// - `pops`: it goes at a single hit, whatever it is (no hits of its own: see ONE_HIT in buildings.ts).
// - `drops`: the list it drops when it goes (none: nothing).
export type BreakRule = {
  by: 'any' | 'hammer' | { tool: ToolKind } | { weapon: string; perHit?: true }
  refuse?: Refusal
  pops?: true
  drops?: (tables: DropTables) => DropList
}

const PICKAXE = { tool: 'pickaxe' } as const satisfies BreakRule['by']
const rock = (drops: BreakRule['drops']): BreakRule => ({ by: PICKAXE, refuse: 'needsPickaxe', drops })
const popping = (drops: BreakRule['drops']): BreakRule => ({ by: 'any', pops: true, drops })

export const BREAK_RULES: Readonly<Partial<Record<BuildingKind, BreakRule>>> = {
  // Young plants come back up at a touch, as what they were planted from.
  sapling: popping((t) => t.sapling.dug),
  sprout: popping((t) => t.sprout.dug),
  seedling: popping((t) => t.sunflower.dug),
  'young-cactus': popping((t) => t.cactus.dug),
  'young-palm': popping((t) => t['palm-tree'].dug),
  sunflower: popping((t) => t.sunflower.broken),
  cobweb: popping((t) => t.cobweb.broken),
  frostgrass: popping((t) => t.frostgrass.broken),
  // A tree only comes down to an axe (hit with anything else, it gives sticks: see `hit`); a palm tree only to a bronze
  // axe.
  tree: { by: { tool: 'axe' }, drops: (t) => t.tree.felled },
  'palm-tree': { by: { weapon: 'bronze-axe' }, refuse: 'needsBronzeAxe', drops: (t) => t['palm-tree'].broken },
  bush: { by: 'any', drops: (t) => t.bush.broken },
  cactus: { by: 'any', drops: (t) => t.cactus.broken },
  rock: rock((t) => t.rock.broken),
  clay: rock((t) => t.clay.broken),
  'copper-rock': rock((t) => t['copper-rock'].broken),
  'tin-rock': rock((t) => t['tin-rock'].broken),
  sand: rock((t) => t.sand.broken),
  // The walls between the pyramid's rooms: only a bronze pickaxe, a hit at a time, and nothing left of them.
  'sandstone-wall': { by: { weapon: 'bronze-pickaxe', perHit: true }, refuse: 'needsBronzePickaxe' },
  // The skeletons' statue of stone, as rock; the goblins' lean-to and the tomb only to the building hammer.
  'skeleton-camp': rock((t) => t['skeleton-camp'].broken),
  'goblin-camp': { by: 'hammer', refuse: 'needsHammer', drops: (t) => t['goblin-camp'].broken },
  tomb: { by: 'hammer', refuse: 'needsHammer', drops: (t) => t.tomb.broken },
}

// What the building hammer is swung at: anything a player put down (see `breakable` in buildings.ts), and the camps
// (the skeletons' statue among them, which it does not hurt: a pickaxe breaks that, and the hammer is told so).
export function isHammered(kind: BuildingKind): boolean {
  return BUILDINGS[kind].breakable || isCampKind(kind)
}

// How much a hit with a weapon (`tool`, the kind of tool it is, if any) wears something down: by its rule (see
// BREAK_RULES); for anything a player put down, 1 with the building hammer and nothing else; a wild beehive anything but
// a fist (a punch knocks a honeycomb out of it without hurting it); anything else, 1.
export function resourceDamage(kind: BuildingKind, weapon: Weapon, tool: ToolKind | undefined): number {
  const rule = BREAK_RULES[kind]
  if (rule) {
    const by = rule.by
    if (by === 'any') return weapon.harvest
    if (by === 'hammer') return tool === 'building-hammer' ? 1 : 0
    if ('tool' in by) return tool === by.tool ? weapon.harvest : 0
    return weapon.key === by.weapon ? (by.perHit ? 1 : weapon.harvest) : 0
  }
  if (isHammered(kind)) return tool === 'building-hammer' ? 1 : 0
  if (kind === 'hive') return weapon.key === 'hand' ? 0 : weapon.harvest
  return 1
}
