import { BUILDINGS, isCampKind, isFloorKind } from '../buildings/buildings.ts'
import { PLAYER_REACH, SUB } from '../core/constants.ts'
import { distanceToTileSquared, isInsideWorld, type Direction, type Box } from '../core/geometry.ts'
import { getItem } from '../items/items.ts'
import type { Inventory } from '../items/inventory.ts'
import { fenceBoxes, fenceMask, isWallKind, wallBoxes } from '../buildings/fences.ts'
import { overlapsSolid, playerOverlapsTile, standingOn, type IsSlow, type IsSolid } from '../player/movement.ts'
import type { FactoryWorld } from '../sim/factory-world.ts'
import { boatOverTile, type Ashore, type BoatPose } from '../player/boats.ts'
import { isDeepSeaAt } from '../world/coast.ts'
import { boardsAt, groundSolid, pierAt } from '../world/piers.ts'
import { wetAt } from '../world/shore.ts'
import { CAMP_BIOME, waterAt } from '../world/world-gen.ts'
import { isInDungeons } from '../world/dungeon.ts'
import { biomeAt, canGrowAt, isBeachAt, graveyardBoxes, isDesertSandAt, onGraveyard, onPyramid, snowOnTile, type Terrain } from '../world/terrain.ts'
import { cropOfSeed } from '../world/crops.ts'
import type { z } from 'zod'
import type { CommandSchema } from './protocol-schemas.ts'
import type { Refusal } from '../core/refusals.ts'
import { type BuildingKind } from '../buildings/kinds.ts'

// What a player asks to happen: each command, and what it does, is written down once, in CommandSchema (see
// protocol-schemas.ts), and its type worked out from that (a type-only import: the page carries no zod).
export type Command = z.infer<typeof CommandSchema>

export function isWithinReach(player: { x: number; y: number }, x: number, y: number): boolean {
  return distanceToTileSquared(player.x, player.y, x, y) <= PLAYER_REACH * PLAYER_REACH
}

// Whether a building of a kind can go on a tile, as the world is: in the world and in reach, the tile free (nothing on
// it, not water, not in a dungeon), and not where the player stands if it is solid. A floor goes under what stands on
// its tile, so only needs no floor there already, and nothing that grows or was found there but a tuft of grass (which
// it covers: see the server's `place`). A pier goes only in shallow water, clear of the `boats`; what goes on a floor
// goes on it. The server's word on the tick a command runs, or the page's guess (from the factory it has, which is a few
// ticks old).
export function checkTile(
  world: FactoryWorld,
  terrain: Terrain | undefined,
  player: { x: number; y: number },
  x: number,
  y: number,
  kind: BuildingKind,
  boats: readonly BoatPose[] = [],
): Refusal | undefined {
  if (!isInsideWorld(x, y)) return 'outside'
  if (!isWithinReach(player, x, y)) return 'reach'
  if (isFloorKind(kind)) {
    if (world.floorAt(x, y)) return 'floored'
    const on = world.entityAt(x, y)
    if (on && BUILDINGS[on.kind].natural && on.kind !== 'grass') return 'occupied'
  } else if (world.entityAt(x, y)) return 'occupied'
  if (isInDungeons(x, y)) return 'dungeon'
  const ground = terrain && groundRefuses(world, terrain, x, y, kind)
  if (ground) return ground
  // (Neither a pier nor anything solid goes where a boat lies, afloat or run up on the shore.)
  if ((kind === 'pier' || BUILDINGS[kind].solid) && boats.some((boat) => boatOverTile(boat, x, y))) return 'pierBoat'
  if (BUILDINGS[kind].solid && playerOverlapsTile(player, x, y)) return 'standing'
  return undefined
}

// Why the ground of a tile is no place for a building of a kind, if it is not.
function groundRefuses(world: FactoryWorld, terrain: Terrain, x: number, y: number, kind: BuildingKind): Refusal | undefined {
  const water = waterAt(terrain, x, y)
  if (kind === 'pier') return water && !isDeepSeaAt(terrain, x, y) ? undefined : 'pierWater'
  if (water && !pierAt(world, x, y)) return 'water'
  if (onPyramid(terrain, x, y) || onGraveyard(terrain, x, y)) return 'occupied'
  // A plant only on ground it grows in: not sand, not the mountains' rock and snow (a mushroom needs no garden plot,
  // only soil); a cactus or a palm (planted young) only on the desert's sand (not a beach's); farmland not on a beach or a pier.
  if ((kind === 'grass' || kind === 'sprout' || kind === 'sapling' || kind === 'mushroom') && !canGrowAt(terrain, x, y)) return 'barren'
  if ((kind === 'cactus' || kind === 'young-cactus') && !isDesertSandAt(terrain, x, y)) return 'onlySand'
  if ((kind === 'palm-tree' || kind === 'young-palm') && !isDesertSandAt(terrain, x, y)) return 'palmOnlySand'
  if (kind === 'plot' && (water || isBeachAt(terrain, x, y))) return 'barren'
  // A camp only in its own biome: a skeleton camp in the mountains, a goblin camp on the meadow, a mummy camp in the
  // desert.
  if (isCampKind(kind) && biomeAt(terrain, x, y)?.key !== CAMP_BIOME[kind]) return 'campBiome'
  return undefined
}

// The boxes a solid building stands in the way with in its tile (see its `bounds` in buildings.ts), in units, turned
// the way it faces (`dir`, if it turns: see `rotatable`); undefined: all of it.
const boundsInUnits = new Map<string, readonly Box[]>()
export function boundsOf(kind: BuildingKind, dir: Direction = 0): readonly Box[] | undefined {
  const fractions = BUILDINGS[kind].bounds
  if (!fractions) return undefined
  const turns = BUILDINGS[kind].rotatable ? dir : 0
  const key = `${kind}|${turns}`
  let boxes = boundsInUnits.get(key)
  if (!boxes) {
    // Each quarter turn (clockwise, as a building is turned: east to south) takes [left, top, right, bottom] to
    // [1 - bottom, left, 1 - top, right].
    const turned = fractions.map((box) => {
      let [left, top, right, bottom] = box
      for (let i = 0; i < turns; i++) [left, top, right, bottom] = [1 - bottom, left, 1 - top, right]
      return [left, top, right, bottom]
    })
    boxes = turned.map((box) => box.map((edge) => Math.round(edge * SUB)) as unknown as Box)
    boundsInUnits.set(key, boxes)
  }
  return boxes
}

// What players cannot walk into, as a world has it: water (but for a pier) and a dungeon's walls (once the world's terrain is known),
// the tiles with a solid building (a tree, a chest), and a fence's post and rails.
export function solidIn(world: FactoryWorld, terrain: () => Terrain | undefined = () => undefined): IsSolid {
  const kindAt = (x: number, y: number): BuildingKind | undefined => world.entityAt(x, y)?.kind
  const builtOn = (x: number, y: number): boolean | readonly Box[] => {
    const entity = world.entityAt(x, y)
    if (!entity || !BUILDINGS[entity.kind].solid) return false
    if (entity.kind === 'fence') return fenceBoxes(fenceMask(kindAt, x, y))
    if (isWallKind(entity.kind)) return wallBoxes(fenceMask(kindAt, x, y))
    return boundsOf(entity.kind, entity.dir) ?? true
  }
  return (x, y) => {
    const land = terrain()
    if (!land) return builtOn(x, y)
    const ground = groundSolid(world, land, x, y)
    if (ground === true) return true
    // (A graveyard's statue, coffin or standing railing, as tight as it is drawn: nothing is built on its tiles.)
    return standingOn(ground, graveyardBoxes(land, x, y) ?? builtOn(x, y))
  }
}

// How far ashore a boat is at each point, as a world has it (see Ashore): by the water's edge, and nowhere a boat can
// be where a pier's boards are, or anything solid.
export function ashoreIn(world: FactoryWorld, terrain: () => Terrain | undefined): Ashore {
  const built = solidIn(world)
  return (x, y) => {
    const land = terrain()
    if (!land || boardsAt(world, land, x, y)) return Number.POSITIVE_INFINITY
    const up = -wetAt(land, x, y)
    return up > 0 && overlapsSolid({ x, y }, built, 0) ? Number.POSITIVE_INFINITY : up
  }
}

// The tiles that slow players walking through them, as a world has them: those with a bush.
export function slowIn(world: FactoryWorld): IsSlow {
  return (x, y) => {
    const entity = world.entityAt(x, y)
    return entity !== undefined && BUILDINGS[entity.kind].slowsPlayers
  }
}

// Whether the item in a slot of the player's inventory can be put down on a tile, and if so as what: a building (an
// acorn is planted as a sapling, a fence item put up as a fence), or a seed sown in the farmland there (`sow` is the
// plot's ID).
export function checkPlace(
  world: FactoryWorld,
  player: { x: number; y: number },
  inventory: Inventory,
  slot: number,
  x: number,
  y: number,
  terrain?: Terrain,
  boats: readonly BoatPose[] = [],
): { ok: true; kind: BuildingKind } | { ok: true; sow: number } | { ok: false; why: Refusal } {
  const held = inventory.slots[slot]
  if (!held || held.count === 0) return { ok: false, why: 'nothing' }
  const item = getItem(held.item)
  const there = world.entityAt(x, y)
  if (item.crop !== undefined && there?.kind === 'plot') {
    if (!isWithinReach(player, x, y)) return { ok: false, why: 'reach' }
    if (there.crop !== 0) return { ok: false, why: 'notEmpty' }
    // A crop of the snow (frostgrass) only where snow lies.
    if (terrain !== undefined && cropOfSeed(item.id)?.snow && !snowOnTile(terrain, x, y)) return { ok: false, why: 'needsSnow' }
    return { ok: true, sow: there.id }
  }
  const kind = item.places
  // A seed (wheat's, a sunflower's, frostgrass's) is only sown in farmland.
  if (!kind) return { ok: false, why: item.crop !== undefined ? 'onlyFarmland' : 'notPlaceable' }
  const refused = checkTile(world, terrain, player, x, y, kind, boats)
  return refused ? { ok: false, why: refused } : { ok: true, kind }
}
