import fishingData from '../../../../data/world/fishing.json' with { type: 'json' }
import { bugOfItem } from '../creatures/bugs.ts'
import { isDeepSeaAt } from '../world/coast.ts'
import { SUB, TPS } from '../core/constants.ts'
import { degreesField, failIn, fieldsOf, flagField, numberField, onlyFields, secondsField, tilesField, type Fail, type Fields } from '../core/data-check.ts'
import { itemFromKey } from '../items/items.ts'
import { biomeSiteAt, type Terrain } from '../world/terrain.ts'
import { waterAt } from '../world/world-gen.ts'
import { tileOfUnits, type PlayerPosition } from '../core/geometry.ts'
import { type ItemId } from '../core/item-id.ts'

// Fishing, from data/world/fishing.json (the room runs it: see its fishing.ts). Holding a rod, a click casts the line
// toward the mouse, the rod's `castDistance` tiles, into the water there, from no further than `shoreReach` tiles from
// the water along the way: a bug for bait is needed, and the best one carried is used up (its `bait` in
// data/creatures/bugs.json). Clicked again before a fish bites, the bobber is reeled all the way back in, at the rod's
// `reelSpeed` (tiles a second), and nothing bites it on the way. After a while (`biteSeconds`, sooner with better bait:
// `bait.faster` for each level over 1) a fish bites: one of the fish of that water (the shallow sea on the shelf, the
// deep sea off it, or a river), each by its `chance`, a `better` one's chance more with better bait (`bait.better` for
// each level over 1). The fish then swims in bursts: every so often (`waitSeconds` after the last), it swims off for
// `burstSeconds` with a strength picked at random (`strength`, tiles a second each second), within `cone` degrees of
// the way the line was cast, away from the player; the water slows it (`friction`, the share of its speed lost a
// second). The player cannot move while fishing: holding the mouse button pulls the fish toward them, turned to one
// side as far as they drag the mouse that way (the pull's `side`, -1 to 1: fully to their left or right as they face
// the fish), always with the rod's `pull` (tiles a second each second, less on a heavier fish: its `mass`); pulled
// against a run, the more straight against it the more, it pulls up to the rod's `counter` more again (0.4: 40% more)
// for no more strain, so mirroring the fish's moves pays. Pulling strains the line (the rod's `tensionPerSecond`), and
// it eases off when not (`easePerSecond`); both the pull and the strain are more, the faster the fish swims against the
// pull (once more for every `against` tiles a second). At the rod's `snapTension` the line snaps, and so it does once
// the fish is further than its `lineLength` tiles; brought within `landReach` tiles of the player, the fish is landed.
// A fish never goes onto land: it is stopped at the water's edge, and slides along it (so `landReach` has to be more
// than `shoreReach`, for a fish pulled to the edge to be landed from wherever a player can cast). A better rod is
// another entry in `rods` (by its item's key) with better numbers.

export type FishingWater = 'shallow' | 'deep' | 'river'
const WATERS: readonly FishingWater[] = ['shallow', 'deep', 'river']

// A fish (see above), in units and ticks: its strength as speed gained a tick while it swims off (units a tick).
export type FishDef = {
  key: string
  item: ItemId
  water: FishingWater
  chance: number
  better: boolean
  strength: { min: number; max: number }
  burst: number
  wait: { min: number; max: number }
  mass: number
}

// A rod (see above), in units and ticks: its pull as speed it gives a fish of mass 1 a tick (units a tick), the strain
// on the line it puts on, and eases off, a tick, how fast it reels the bobber in (units a tick), and how much more it
// pulls straight against a run (its share: see `stepFight`).
export type RodDef = {
  item: ItemId
  castDistance: number
  lineLength: number
  snap: number
  pull: number
  tension: number
  ease: number
  reel: number
  counter: number
}

export type FishingData = {
  // How much of its speed a fish keeps a tick (the water's friction).
  keep: number
  // Radians.
  cone: number
  // Units.
  landReach: number
  // Units: how far from the water (along the cast) a player can cast from.
  shoreReach: number
  // Units a tick.
  against: number
  // Ticks.
  bite: { min: number; max: number }
  bait: { faster: number; better: number }
  rods: ReadonlyMap<ItemId, RodDef>
  fish: readonly FishDef[]
}

export const FISHING: Readonly<FishingData> = parseFishing(fishingData)

function parseFishing(data: unknown): FishingData {
  const fail = failIn('data/world/fishing.json')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['friction', 'cone', 'landReach', 'shoreReach', 'against', 'biteSeconds', 'bait', 'rods', 'fish'], fail)
  const friction = numberField(raw, 'friction', fail)
  if (friction >= 1) fail('"friction" must be less than 1')
  const landReach = tilesField(raw, 'landReach', fail)
  const shoreReach = tilesField(raw, 'shoreReach', fail)
  if (landReach <= shoreReach) fail('"landReach" must be more than "shoreReach": a fish pulled to the shore could never be landed')
  const bait = fieldsOf(raw.bait, '"bait"', fail)
  onlyFields(bait, ['faster', 'better'], fail, '"bait": ')
  const rods = new Map<ItemId, RodDef>()
  for (const [key, entry] of Object.entries(fieldsOf(raw.rods, '"rods"', fail))) {
    const rodFail = failIn(`data/world/fishing.json, rods, ${key}`)
    const fields = fieldsOf(entry, 'it', rodFail)
    onlyFields(fields, ['castDistance', 'lineLength', 'snapTension', 'pull', 'tensionPerSecond', 'easePerSecond', 'reelSpeed', 'counter'], rodFail)
    const rod: RodDef = {
      item: itemFromKey(key, rodFail),
      castDistance: tilesField(fields, 'castDistance', rodFail),
      lineLength: tilesField(fields, 'lineLength', rodFail),
      snap: numberField(fields, 'snapTension', rodFail),
      pull: perTickEachTick(fields, 'pull', rodFail),
      tension: numberField(fields, 'tensionPerSecond', rodFail) / TPS,
      ease: numberField(fields, 'easePerSecond', rodFail) / TPS,
      reel: (numberField(fields, 'reelSpeed', rodFail) * SUB) / TPS,
      counter: numberField(fields, 'counter', rodFail),
    }
    if (rod.lineLength <= rod.castDistance) rodFail('"lineLength" must be more than "castDistance"')
    rods.set(rod.item, rod)
  }
  const fish = Object.entries(fieldsOf(raw.fish, '"fish"', fail)).map(([key, entry]): FishDef => {
    const fishFail = failIn(`data/world/fishing.json, fish, ${key}`)
    const fields = fieldsOf(entry, 'it', fishFail)
    onlyFields(fields, ['water', 'chance', 'better', 'strength', 'burstSeconds', 'waitSeconds', 'mass'], fishFail)
    const water = fields.water as FishingWater
    if (!WATERS.includes(water)) fishFail(`"water" must be one of ${WATERS.join(', ')}`)
    const strength = rangeOf(fields, 'strength', fishFail, (range, name) => perTickEachTick(range, name, fishFail))
    return {
      key,
      item: itemFromKey(key, fishFail),
      water,
      chance: numberField(fields, 'chance', fishFail),
      better: flagField(fields, 'better', fishFail, false),
      strength,
      burst: Math.max(1, secondsField(fields, 'burstSeconds', fishFail)),
      wait: rangeOf(fields, 'waitSeconds', fishFail, (range, name) => secondsField(range, name, fishFail)),
      mass: numberField(fields, 'mass', fishFail),
    }
  })
  for (const water of WATERS) if (!fish.some((def) => def.water === water && def.chance > 0)) fail(`no fish in the ${water} water`)
  const bite = rangeOf(raw, 'biteSeconds', fail, (range, name) => secondsField(range, name, fail))
  return {
    keep: (1 - friction) ** (1 / TPS),
    cone: degreesField(raw, 'cone', fail),
    landReach,
    shoreReach,
    against: Math.max(1e-6, (numberField(raw, 'against', fail) * SUB) / TPS),
    bite: { min: Math.max(1, bite.min), max: Math.max(1, bite.max) },
    bait: { faster: numberField(bait, 'faster', fail), better: numberField(bait, 'better', fail) },
    rods,
    fish,
  }
}

// Tiles a second each second, as units a tick each tick.
function perTickEachTick(fields: Fields, name: string, fail: Fail): number {
  return (numberField(fields, name, fail) * SUB) / (TPS * TPS)
}

// A `{ min, max }` field, each read by `read`.
function rangeOf(fields: Fields, name: string, fail: Fail, read: (range: Fields, name: string) => number): { min: number; max: number } {
  const range = fieldsOf(fields[name], `"${name}"`, fail)
  onlyFields(range, ['min', 'max'], fail, `"${name}": `)
  const min = read(range, 'min')
  const max = read(range, 'max')
  return max >= min ? { min, max } : fail(`"${name}": "max" must not be less than "min"`)
}

// The rod an item is, if it is one; and how good a bait it is (a bug's `bait`), if it is one.
export function rodOf(item: ItemId): RodDef | undefined {
  return FISHING.rods.get(item)
}
export function baitOf(item: ItemId): number | undefined {
  return bugOfItem(item)?.bait
}

// Which water a tile is, to fish in (tiles): the sea on the shelf (shallow), the sea off it (deep), or a river (or a
// pond); undefined for land.
export function fishingWaterAt(terrain: Terrain, x: number, y: number): FishingWater | undefined {
  if (!waterAt(terrain, x, y)) return undefined
  if (biomeSiteAt(terrain, x, y)) return 'river'
  return isDeepSeaAt(terrain, x, y) ? 'deep' : 'shallow'
}

// Whether there is water within `reach` (units) of a point (units) the way `angle` points (radians): a cast from
// there is near enough the water.
export function waterAhead(terrain: Terrain, from: PlayerPosition, angle: number, reach: number): boolean {
  const steps = Math.max(1, Math.ceil(reach / (SUB / 4)))
  for (let i = 0; i <= steps; i++) {
    const along = (reach * i) / steps
    if (waterAt(terrain, tileOfUnits(from.x + Math.cos(angle) * along), tileOfUnits(from.y + Math.sin(angle) * along))) return true
  }
  return false
}

// How long a fish takes to bite, in ticks, with bait `bait`, `roll` (0 to 1) of the way from the soonest to the latest.
export function biteTicks(bait: number, roll: number): number {
  const { bite } = FISHING
  return Math.max(1, Math.round((bite.min + roll * (bite.max - bite.min)) / (1 + FISHING.bait.faster * Math.max(0, bait - 1))))
}

// The fish that bites in a water, with bait `bait`: by `roll` (0 to 1) through their chances, a better fish's made more
// by better bait.
export function pickFish(water: FishingWater, bait: number, roll: number): FishDef {
  const fish = FISHING.fish.filter((def) => def.water === water)
  const weight = (def: FishDef): number => def.chance * (def.better ? 1 + FISHING.bait.better * Math.max(0, bait - 1) : 1)
  let left = roll * fish.reduce((sum, def) => sum + weight(def), 0)
  for (const def of fish) {
    left -= weight(def)
    if (left < 0) return def
  }
  return fish[fish.length - 1]
}

// The way a pull with side `side` (-1 to 1) pulls a fish that is `toFish` (radians) from the player: toward the player,
// turned a quarter turn for each whole of `side`, to their right as they face the fish (1) or to their left (-1).
// Always one long: the pull is as strong whichever way.
export function pullDirection(side: number, toFish: number): { x: number; y: number } {
  const angle = toFish + Math.PI - Math.max(-1, Math.min(1, side)) * (Math.PI / 2)
  return { x: Math.cos(angle), y: Math.sin(angle) }
}

// A fish on the line (units): where it is, how fast it is going, the line's tension, the way the line was cast (the
// middle of the cone it swims off in, radians), the burst it is swimming (the speed it gains a tick, until when), and
// when its next burst begins.
export type Fight = {
  x: number
  y: number
  vx: number
  vy: number
  tension: number
  angle: number
  burst?: { fx: number; fy: number; until: number }
  nextBurstAt: number
}

// A tick of a fight with a fish on the line, the player at `from` pulling to `pull`'s side, or not (`water`: whether
// a point, units, is in the water, the only place the fish can go; `roll`, random numbers 0 to 1). Gives whether it
// goes on, the line snapped, or the fish is landed.
export function stepFight(
  fight: Fight,
  fish: FishDef,
  rod: RodDef,
  from: PlayerPosition,
  pull: number | undefined,
  tick: number,
  water: (x: number, y: number) => boolean,
  roll: () => number,
): 'on' | 'snapped' | 'landed' {
  const inWater = water(fight.x, fight.y)
  if (tick >= fight.nextBurstAt) {
    const strength = fish.strength.min + roll() * (fish.strength.max - fish.strength.min)
    const angle = fight.angle + (roll() - 0.5) * FISHING.cone
    const until = tick + fish.burst
    fight.burst = { fx: Math.cos(angle) * strength, fy: Math.sin(angle) * strength, until }
    fight.nextBurstAt = until + Math.round(fish.wait.min + roll() * (fish.wait.max - fish.wait.min))
  }
  const running = fight.burst !== undefined && tick < fight.burst.until && inWater
  if (running) {
    fight.vx += fight.burst!.fx
    fight.vy += fight.burst!.fy
  }
  if (pull !== undefined) {
    const way = pullDirection(pull, Math.atan2(fight.y - from.y, fight.x - from.x))
    // Once more for every `against` it is swimming against the pull.
    const factor = 1 + Math.max(0, -(way.x * fight.vx + way.y * fight.vy)) / FISHING.against
    // Pulled against its run (the way it is swimming off, not where it is drifting), the more straight against it the
    // more, by up to the rod's `counter`: on the pull alone, not the strain.
    const run = running ? fight.burst! : undefined
    const mirror = run ? Math.max(0, -(way.x * run.fx + way.y * run.fy) / Math.hypot(run.fx, run.fy)) : 0
    const strength = (rod.pull * factor * (1 + rod.counter * mirror)) / fish.mass
    fight.vx += way.x * strength
    fight.vy += way.y * strength
    fight.tension += rod.tension * factor
  } else fight.tension = Math.max(0, fight.tension - rod.ease)
  fight.vx *= FISHING.keep
  fight.vy *= FISHING.keep
  // A way at a time, so that stopped against the shore it slides along it: never onto land.
  if (water(fight.x + fight.vx, fight.y)) fight.x += fight.vx
  else fight.vx = 0
  if (water(fight.x, fight.y + fight.vy)) fight.y += fight.vy
  else fight.vy = 0
  const away = Math.hypot(fight.x - from.x, fight.y - from.y)
  if (fight.tension >= rod.snap || away > rod.lineLength) return 'snapped'
  return away <= FISHING.landReach ? 'landed' : 'on'
}
