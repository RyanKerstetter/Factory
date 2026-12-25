import { BUILDINGS, isCampKind, isFloorKind, type BuildingKind } from '../buildings/buildings.ts'
import { PLAYER_REACH, SUB } from '../core/constants.ts'
import { distanceToTileSquared, isInsideWorld, type Direction } from '../core/geometry.ts'
import { getItem } from '../items/items.ts'
import type { Inventory } from '../items/inventory.ts'
import { fenceBoxes, fenceMask, isWallKind, wallBoxes } from '../buildings/fences.ts'
import { playerOverlapsTile, type Box, type IsSlow, type IsSolid } from '../player/movement.ts'
import type { FactoryWorld } from '../sim/factory-world.ts'
import { CAMP_BIOME, groundBlocks, waterAt } from '../world/world-gen.ts'
import { isInDungeons } from '../world/dungeon.ts'
import { biomeAt, canGrowAt, isBeachAt, graveyardBoxes, isDesertSandAt, onGraveyard, onPyramid, snowOnTile, type Terrain } from '../world/terrain.ts'
import { cropOfSeed } from '../world/crops.ts'
import type { z } from 'zod'
import type { CommandSchema } from './protocol-schemas.ts'

// What a player asks to happen: each command, and what it does, is written down once, in CommandSchema (see
// protocol-schemas.ts), and its type worked out from that (a type-only import: the page carries no zod).
export type Command = z.infer<typeof CommandSchema>

// Why a command can be turned down, in words a player reads.
export const REFUSALS = {
  outside: 'That is outside the world.',
  occupied: 'Something is already built there.',
  floored: 'There is already a floor there.',
  standing: 'You are standing there.',
  reach: 'That is too far away.',
  missing: 'That building is gone.',
  noInventory: 'That has no inventory.',
  noDeposit: 'That does not take items by hand.',
  nothing: 'There was nothing to move.',
  notPlant: 'Only plants and rocks can be punched for now.',
  needsPickaxe: 'You need a pickaxe to break rock.',
  needsAxe: 'You need an axe to take that down.',
  noAmmo: 'You have nothing to shoot.',
  needsTool: 'You need the right tool with you for that (see the recipe).',
  water: 'You cannot build on water.',
  raftWater: 'A raft goes on open water, clear of the shore and other rafts.',
  dungeon: 'Nothing can be built down here.',
  sealed: 'The barrel is sealed.',
  inventoryFull: 'Your inventory is full.',
  unripe: 'It is still growing: it takes a tool to dig it up.',
  notHost: 'Only the host can change that.',
  noSpawning: 'The host has not turned item spawning on.',
  noBed: 'You have not slept in a bed that is still there.',
  noRod: 'Hold a fishing rod to cast.',
  noBait: 'You need a bug for bait to cast.',
  castOnLand: 'The line would land on land: cast toward the water.',
  castFar: 'Too far from the water: stand nearer it to cast.',
  barren: 'Nothing grows there.',
  cannotApply: 'There is nothing to use that on there.',
  alreadyWatered: 'This plot is already watered.',
  alreadyComposted: 'This plot is already composted.',
  noFuel: 'Put some fuel in first.',
  otherLiquid: 'It holds something else.',
  tankEmpty: 'There is nothing in it to take.',
  noWork: 'Put a tool and something it works on in first.',
  ritualLacking: 'The pedestals and barrels round the altar do not hold everything that takes.',
  altarFull: 'There is no room on the altar for what that makes. Take what is on it off first.',
  noWaystone: 'That waystone is gone.',
  warping: 'You are already on your way.',
  animalGone: 'That animal is gone.',
  leadTaken: "That is on someone else's rope, or tied up.",
  noMilk: 'That cow has no milk yet.',
  nothingToDo: 'Hold a rope to lead it.',
  raftGone: 'That raft is gone.',
  noRope: 'You need a rope to tie it up.',
  tieFar: 'That is too far from the fence to tie to it.',
  postTaken: 'Something is already tied to that fence.',
  notTied: 'Nothing is tied to that fence.',
  notEmpty: 'Something is already growing there.',
  notDryable: 'That does not dry on a drying rack.',
  rackFull: 'There is already a hide on the rack.',
  notUnfiredBrick: 'Only unfired bricks stack there.',
  bricksFired: 'Those bricks are fired.',
  stackFull: 'The stack is full.',
  noCrucible: 'That is not a crucible.',
  molten: 'The crucible is molten.',
  notMeltable: 'That does not melt.',
  crucibleFull: 'The crucible is full.',
  noLunchbox: 'That is not a lunchbox.',
  notLunchFood: 'Only food goes in a lunchbox.',
  lunchboxFull: 'The lunchbox is full.',
  lunchboxEmpty: 'The lunchbox is empty.',
  noSpade: 'Hold a spade to dig.',
  cannotDig: "A spade only digs grass and the desert's sand, with nothing on it.",
  notBug: 'That is not a bug.',
  cannotRelease: 'It cannot be let go there.',
  notMolten: 'Nothing molten to pour.',
  hardening: 'Still hardening.',
  noRecipe: 'There is no such recipe.',
  lacking: 'You do not have what that needs.',
  full: 'There is no room for it.',
  notPlaceable: 'That cannot be put down.',
  notFood: 'That cannot be eaten.',
  fullHealth: 'You are not hurt.',
  wouldKill: 'Eating that now would kill you: you need more health.',
  fogged: 'That is lost in the fog: eat a truesight flesh to see your way there.',
  onlySand: "A cactus only grows on the desert's sand.",
  palmOnlySand: "A palm only grows on the desert's sand.",
  needsBronzeAxe: 'Only a bronze axe fells a palm tree.',
  needsHammer: 'Only a building hammer takes down what was built.',
  noHammer: 'Hold a building hammer.',
  nothingBuilt: 'There is nothing built there.',
  digTooSoon: 'That ground was only just turned.',
  campBiome: 'A camp only goes in its own land: a skeleton camp in the mountains, a goblin camp on the meadow, a mummy camp in the desert.',
  notBed: 'That is not a bed.',
  invalid: 'The server could not read that.',
  busy: 'It is making something else.',
  eatTooSoon: 'You cannot take another potion yet.',
  notPotion: 'Only potions are drunk from the potion slot.',
  noPet: 'You have no pet out.',
  needsSnow: 'Frostgrass only grows where snow lies.',
  needsBronzePickaxe: 'Only a bronze pickaxe breaks this sandstone.',
  onlyFarmland: 'Seeds are sown in farmland.',
  tooSoon: 'Too quick.',
  natural: 'Punch it instead.',
  late: 'The command was too far ahead of the server.',
  noWrench: "Hold a wrench to set a pipe's ends.",
  notPipe: 'That is not a pipe.',
  nothingToJoin: 'There is nothing beside that end for a pipe to join.',
  wrongLiquid: 'That does not go in there.',
  tankFull: 'There is no room in it for more.',
} as const
export type Refusal = keyof typeof REFUSALS

export function isWithinReach(player: { x: number; y: number }, x: number, y: number): boolean {
  return distanceToTileSquared(player.x, player.y, x, y) <= PLAYER_REACH * PLAYER_REACH
}

// Whether a building of a kind can go on a tile, as the world is: in the world and in reach, the tile free (nothing on
// it, not water, not in a dungeon), and not where the player stands if it is solid. A floor goes under what stands on
// its tile, so only needs no floor there already, and nothing that grows or was found there but a tuft of grass (which
// it covers: see the server's `place`). The server's word on the tick a command runs, or the page's guess (from the
// factory it has, which is a few ticks old).
export function checkTile(
  world: FactoryWorld,
  terrain: Terrain | undefined,
  player: { x: number; y: number },
  x: number,
  y: number,
  kind: BuildingKind,
): Refusal | undefined {
  if (!isInsideWorld(x, y)) return 'outside'
  if (!isWithinReach(player, x, y)) return 'reach'
  if (isFloorKind(kind)) {
    if (world.floorAt(x, y)) return 'floored'
    const on = world.entityAt(x, y)
    if (on && BUILDINGS[on.kind].natural && on.kind !== 'grass') return 'occupied'
  } else if (world.entityAt(x, y)) return 'occupied'
  if (isInDungeons(x, y)) return 'dungeon'
  if (terrain !== undefined && waterAt(terrain, x, y)) return 'water'
  if (terrain !== undefined && (onPyramid(terrain, x, y) || onGraveyard(terrain, x, y))) return 'occupied'
  // A plant only on ground it grows in: not sand, not the mountains' rock and snow (a mushroom needs no garden plot,
  // only soil); a cactus or a palm (planted young) only on the desert's sand (not a beach's); farmland not on a beach.
  if (terrain !== undefined && (kind === 'grass' || kind === 'sprout' || kind === 'sapling' || kind === 'mushroom') && !canGrowAt(terrain, x, y))
    return 'barren'
  if (terrain !== undefined && (kind === 'cactus' || kind === 'young-cactus') && !isDesertSandAt(terrain, x, y)) return 'onlySand'
  if (terrain !== undefined && (kind === 'palm-tree' || kind === 'young-palm') && !isDesertSandAt(terrain, x, y)) return 'palmOnlySand'
  if (terrain !== undefined && kind === 'plot' && isBeachAt(terrain, x, y)) return 'barren'
  // A camp only in its own biome: a skeleton camp in the mountains, a goblin camp on the meadow, a mummy camp in the desert.
  if (terrain !== undefined && isCampKind(kind) && biomeAt(terrain, x, y)?.key !== CAMP_BIOME[kind]) return 'campBiome'
  if (BUILDINGS[kind].solid && playerOverlapsTile(player, x, y)) return 'standing'
  return undefined
}

// The boxes a solid building stands in the way with in its tile (see its `bounds` in buildings.ts), in units, turned the way it
// faces (`dir`, if it turns: see `rotatable`); undefined: all of it.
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

// What players cannot walk into, as a world has it: water and a dungeon's walls (once the world's terrain is known),
// the tiles with a solid building (a tree, a chest), and a fence's post and rails.
export function solidIn(world: FactoryWorld, terrain: () => Terrain | undefined = () => undefined): IsSolid {
  const kindAt = (x: number, y: number): BuildingKind | undefined => world.entityAt(x, y)?.kind
  return (x, y) => {
    const land = terrain()
    if (land && groundBlocks(land, x, y)) return true
    // A graveyard's statue, coffin or standing railing (nothing is built on its tiles), as tight as it is drawn.
    const grave = land ? graveyardBoxes(land, x, y) : undefined
    if (grave) return grave
    const entity = world.entityAt(x, y)
    if (!entity || !BUILDINGS[entity.kind].solid) return false
    if (entity.kind === 'fence') return fenceBoxes(fenceMask(kindAt, x, y))
    if (isWallKind(entity.kind)) return wallBoxes(fenceMask(kindAt, x, y))
    return boundsOf(entity.kind, entity.dir) ?? true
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
  const refused = checkTile(world, terrain, player, x, y, kind)
  return refused ? { ok: false, why: refused } : { ok: true, kind }
}
