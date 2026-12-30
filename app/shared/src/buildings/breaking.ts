import { BUILDINGS, isCampKind } from './buildings.ts'
import type { ToolKind } from '../items/items.ts'
import { type BuildingKind } from './kinds.ts'

// How the plants, rocks and camps of the world come apart under a hit, each by its `breaks` (a BreakRule, in its entry
// in buildings.ts): what wears one down, what a hit with anything else is told, whether it goes at a single hit, and
// what it drops when it goes (a list in data/world/drops.json; how many of each, and its hits, are data). The server's
// `hit` (hits.ts) goes by this for every kind here, and handles the few that do more than come apart (a tree punched
// for sticks, grass, a beehive, farmland, what lies loose, a mushroom's bulbs) itself.
// - `by`: what wears it down, and by how much a hit: `any` weapon, by its `harvest`; a kind of `tool`, or one `weapon`
//   only, by its harvest, or (`perHit`) a hit a swing; or `hammer`, the building hammer, a hit a swing.
// - `refuse`: what a hit with anything that does not wear it down is told (none: it is just not hurt).
// - `pops`: it goes at a single hit, whatever it is (no hits of its own: its `hits` is 'one').
// - `drops`: the list it drops when it goes (none: nothing).

// What the building hammer is swung at: anything a player put down (see `breakable` in buildings.ts), and the camps
// (the skeletons' statue among them, which it does not hurt: a pickaxe breaks that, and the hammer is told so).
export function isHammered(kind: BuildingKind): boolean {
  return BUILDINGS[kind].breakable || isCampKind(kind)
}

// What `resourceDamage` needs of the weapon a hit is made with (see Weapon in weapons.ts).
type Striking = { readonly key: string; readonly harvest: number }

// How much a hit with a weapon (`tool`, the kind of tool it is, if any) wears something down: by its rule (see
// its `breaks`); for anything a player put down, 1 with the building hammer and nothing else; a wild beehive anything but
// a fist (a punch knocks a honeycomb out of it without hurting it); anything else, 1.
export function resourceDamage(kind: BuildingKind, weapon: Striking, tool: ToolKind | undefined): number {
  const rule = BUILDINGS[kind].breaks
  if (rule) {
    const by = rule.by
    if (by === 'any') return weapon.harvest
    if (by === 'hammer') return tool === 'building-hammer' ? 1 : 0
    if ('tool' in by) return tool === by.tool ? (by.perHit ? 1 : weapon.harvest) : 0
    return weapon.key === by.weapon ? (by.perHit ? 1 : weapon.harvest) : 0
  }
  if (isHammered(kind)) return tool === 'building-hammer' ? 1 : 0
  if (kind === 'hive') return weapon.key === 'hand' ? 0 : weapon.harvest
  return 1
}
