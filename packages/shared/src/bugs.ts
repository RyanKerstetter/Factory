import bugsData from '../../../data/bugs.json' with { type: 'json' }
import { failIn, fieldsOf, numberField, onlyFields, secondsField, speedField, tilesField, type Fail } from './data-check.ts'
import { inDungeonDark } from './dungeon.ts'
import { itemByKey, itemFromKey, type ItemId } from './items.ts'
import { biomeSiteAt, isBeachAt, isDesertSandAt, type Terrain } from './terrain.ts'
import { waterAt } from './world-gen.ts'

// The spade and the bugs, from data/bugs.json.
// - A spade (a tool of the `spade` kind) digs up the top of a tile within `spadeReach` tiles of the player (its middle):
//   grass is dug down to the dirt under it, the desert's sand to the firmer, darker sand under it. It is only how the
//   tile looks: nothing else about it changes. Dug again, it is as it was. Only grass and the desert's sand are dug: not
//   a beach, rock, snow, water, or a tile with something on it. A tile turned (dug or put back) is not turned again
//   for `spadeCooldownSeconds`.
// - Digging a tile up (not putting it back) may turn up a bug, by the ground it is in (`digs`: "sand", the desert and
//   else the biome's key: "forest", the island the players start on, and "meadow"), each of its bugs with
//   its own `chance`, the first that comes up the one found.
// - A bug (`bugs`, by its item's key) crawls about where it was found, `speed` tiles a second, drawn `size` tiles long,
//   until it is caught with a bug net (into the inventory, as its item) or `despawnSeconds` have passed (then it is
//   gone). `bait`: how good a bait it is (for fishing, to come).
// - A bug held is let go with the attack button where the mouse is, within reach (see the server's bugs.ts); a bee or
//   a queen bee caught the same way flies off as a bee again.

export type BugDef = { key: string; item: ItemId; bait: number; speed: number; size: number }
export type BugData = {
  // Units (from the player's middle to the tile's middle); and how long a tile turned stays as it is (ticks).
  spadeReach: number
  spadeCooldown: number
  // Ticks.
  lifetime: number
  bugs: ReadonlyMap<string, BugDef>
  digs: ReadonlyMap<string, ReadonlyArray<{ bug: string; chance: number }>>
}

export const BUGS: Readonly<BugData> = parseBugs(bugsData)

function parseBugs(data: unknown): BugData {
  const fail = failIn('data/bugs.json')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['spadeReach', 'spadeCooldownSeconds', 'despawnSeconds', 'bugs', 'digs'], fail)
  const bugs = new Map<string, BugDef>()
  for (const [key, entry] of Object.entries(fieldsOf(raw.bugs, '"bugs"', fail))) {
    const bugFail: Fail = failIn(`data/bugs.json, bugs, ${key}`)
    const fields = fieldsOf(entry, 'it', bugFail)
    onlyFields(fields, ['bait', 'speed', 'size'], bugFail)
    bugs.set(key, {
      key,
      item: itemFromKey(key, bugFail),
      bait: numberField(fields, 'bait', bugFail),
      speed: Math.max(1, speedField(fields, 'speed', bugFail)),
      size: numberField(fields, 'size', bugFail),
    })
  }
  const digs = new Map<string, Array<{ bug: string; chance: number }>>()
  for (const [ground, list] of Object.entries(fieldsOf(raw.digs, '"digs"', fail))) {
    const digFail: Fail = failIn(`data/bugs.json, digs, ${ground}`)
    if (!Array.isArray(list)) digFail('must be a list of { "bug", "chance" }')
    digs.set(
      ground,
      (list as unknown[]).map((entry) => {
        const fields = fieldsOf(entry, 'each', digFail)
        onlyFields(fields, ['bug', 'chance'], digFail)
        const bug = typeof fields.bug === 'string' && bugs.has(fields.bug) ? fields.bug : digFail(`there is no bug "${String(fields.bug)}" in "bugs"`)
        const chance = numberField(fields, 'chance', digFail)
        if (chance > 1) digFail('"chance" must be 0 to 1')
        return { bug, chance }
      }),
    )
  }
  return { spadeReach: tilesField(raw, 'spadeReach', fail), spadeCooldown: secondsField(raw, 'spadeCooldownSeconds', fail), lifetime: secondsField(raw, 'despawnSeconds', fail), bugs, digs }
}

// The bug an item is, if it is one.
export function bugOfItem(item: ItemId): BugDef | undefined {
  for (const bug of BUGS.bugs.values()) if (bug.item === item) return bug
  return undefined
}

// The bees a bug net catches (by their monsters' kinds, see data/monsters.json), each into the item of the same key.
export const CATCHABLE_BEES: readonly string[] = ['bee', 'queen-bee'].filter((key) => itemByKey(key) !== undefined)

// What a spade digs on a tile: grass down to dirt, or sand down to firmer sand (undefined: it cannot be dug there).
export type DugGround = 'grass' | 'sand'
export function dugGroundAt(terrain: Terrain, x: number, y: number): DugGround | undefined {
  if (inDungeonDark(x, y) || waterAt(terrain, x, y)) return undefined
  const site = biomeSiteAt(terrain, x, y)
  if (!site) return undefined
  if (isDesertSandAt(terrain, x, y)) return 'sand'
  if (isBeachAt(terrain, x, y)) return undefined
  return site.biome.ground === 'grass' ? 'grass' : undefined
}

// Which of `digs` a tile turns its bugs up by: "sand" for sand, else its biome's key.
export function digTableAt(terrain: Terrain, x: number, y: number): string | undefined {
  const ground = dugGroundAt(terrain, x, y)
  if (!ground) return undefined
  return ground === 'sand' ? 'sand' : biomeSiteAt(terrain, x, y)?.biome.key
}

// A tile by its coordinates, as one number (for sets of tiles).
const TILE_SPAN = 2 ** 21
export function tileKey(x: number, y: number): number {
  return (x + TILE_SPAN / 2) * TILE_SPAN + (y + TILE_SPAN / 2)
}
export function tileOfKey(key: number): { x: number; y: number } {
  return { x: Math.floor(key / TILE_SPAN) - TILE_SPAN / 2, y: (key % TILE_SPAN) - TILE_SPAN / 2 }
}

// What a page is told of a bug near it: its kind (its item's key). Where it is goes in the state message.
export type BugInfo = { id: number; kind: string }
// Where a bug is: [ID, x, y] in units.
export type BugPosition = [number, number, number]
