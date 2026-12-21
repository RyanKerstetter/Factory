import { BUILDING_BOUNDS, BUILDINGS, isCampKind, isFloorKind, type BuildingKind } from './buildings.ts'
import { PLAYER_REACH, SUB } from './constants.ts'
import { distanceToTileSquared, isInsideWorld, type Direction } from './geometry.ts'
import { getItem, NO_ITEM, type ItemId } from './items.ts'
import type { Inventory } from './inventory.ts'
import type { PetMode } from './pets.ts'
import { fenceBoxes, fenceMask, isWallKind, wallBoxes } from './fences.ts'
import { playerOverlapsTile, type Box, type IsSlow, type IsSolid } from './movement.ts'
import type { FactoryWorld } from './sim/factory-world.ts'
import { CAMP_BIOME, groundBlocks, oreAt, waterAt } from './world-gen.ts'
import { isInDungeons } from './dungeon.ts'
import { biomeAt, canGrowAt, isBeachAt, graveyardBoxes, isDesertSandAt, onGraveyard, onPyramid, snowOnTile, type Terrain } from './terrain.ts'
import { cropOfSeed } from './crops.ts'

// What a player asks to happen to the factory. A client sends it stamped with the tick it should run on; the server
// checks it on that tick and runs it, runs part of it ("take up to 50"), or turns it down, and logs what happened.
// Commands on the same tick run in order of (tick, player ID, sequence).
export type Command =
  | { k: 'build'; x: number; y: number; kind: BuildingKind; dir: Direction }
  | { k: 'remove'; id: number }
  // Take up to `max` of `item` out of a building into the player's inventory. `item` 0 is every kind, in item order.
  | { k: 'take'; id: number; item: ItemId; max: number }
  // Put up to `max` of `item` from the player's inventory into a building. `item` 0 is every kind, in item order.
  | { k: 'put'; id: number; item: ItemId; max: number; slot?: number }
  // Move up to `count` from one slot to another: of the player's inventory (`id` 0) or of a building's (its ID). Onto
  // an empty slot or a stack of its kind as far as it fits (the rest stays), or a whole stack swapped with another.
  | { k: 'slot'; from: { id: number; i: number }; to: { id: number; i: number }; count: number }
  // Drop up to `count` from a slot (as for `slot`) on the ground, towards the point x, y (in units), a little way off.
  | { k: 'drop'; from: { id: number; i: number }; count: number; x: number; y: number }
  // Hit a plant or a rock with whatever is in slot `slot` of the player's inventory (the picked hotbar slot): a tree
  // gives up a stick (or, with an axe, is chopped), a bush or rock is broken a little (and drops something), a sapling
  // is dug back up.
  | { k: 'punch'; id: number; slot: number }
  // Make a recipe (see recipes.ts) from what is in the player's inventory.
  | { k: 'craft'; recipe: number }
  // Start a work station (the stump, the workbench) on recipe `recipe` (its index in the station's list in
  // stations.json), putting the tool it needs in from the player's inventory; it makes it for as long as what is in it
  // is enough, while the player stays at it (see `use`). At an altar: start ritual `recipe` (see altar.ts).
  | { k: 'work'; id: number; recipe: number }
  // Use what is in slot `slot` on a tile: fill a bucket at a pond (fresh water) or the sea (salt water) or from a barrel,
  // pour one into a barrel, water farmland, or empty it on bare ground.
  | { k: 'apply'; x: number; y: number; slot: number }
  // Light a campfire (or put it out); seal a barrel (or open it).
  | { k: 'machine'; id: number; action: 'light' | 'douse' | 'seal' | 'unseal' }
  // The work station the player has open, or 0 when they close it: a station only works while someone is at it. `hand`:
  // their inventory is open with nothing else (its crafting book showing), which hand crafting only goes on while
  // (closing it calls off everything being made by hand).
  | { k: 'use'; id: number; hand?: true }
  // Pick a target dummy back up (Ctrl + right click), as the item that put it down.
  | { k: 'lift'; id: number }
  // Open a gate and keep it open, or shut it and keep it shut.
  | { k: 'toggle'; id: number }
  // Attack with what is in slot `slot` (-1: bare-handed), towards the point x, y (in units) (see weapons.ts). `seen` is
  // the server tick the page was drawing creatures at, so the attack is judged against where the player saw them.
  // `charged`: the attack button was held down (see `charge`) for the weapon's charged attack (see weapons.ts).
  // `at`: the number of the page's last movement input when the attack was made: the server makes the attack just after
  // it has played that input, before the next (so from where the player stood, before the step forward the attack takes
  // them: see the room's `step`).
  | { k: 'attack'; slot: number; x: number; y: number; seen?: number; charged?: 1; at?: number; step?: number }
  // The attack button has gone down and is being held, to charge an attack: a charged attack is only let through
  // CHARGE_TICKS after this.
  | { k: 'charge'; slot: number }
  // Use whatever is in slot `slot` on an animal: put a rope on it (or take yours off), or milk a cow.
  | { k: 'interact'; animal: number; slot: number }
  // A rope on a raft's post, from slot `slot`, to pull it along (or take yours off, back into the inventory).
  | { k: 'raftRope'; raft: number; slot: number }
  // Tie an animal or a raft (one of them) to a fence on a rope: the rope it is led on by this player, or else one from
  // their things. A fence holds one.
  | { k: 'tie'; fence: number; animal?: number; raft?: number }
  // Untie what is tied to a fence, the rope back into the inventory.
  | { k: 'untie'; fence: number }
  // The host turns players hurting each other on or off; and item spawning (for testing: while it is on, every player
  // can take any item, as many as they like, out of nothing, from beside their inventory).
  | { k: 'pvp'; on: boolean }
  | { k: 'items'; on: boolean }
  // The host's: day and night on or off (off, it is always day); and, for testing, the time of day set (ticks into the
  // day: see daylight.ts) and how many times as fast as it should its clock runs (1 to MAX_CLOCK_SPEED).
  | { k: 'dayNight'; on: boolean }
  | { k: 'setTime'; time: number }
  | { k: 'clockSpeed'; speed: number }
  // `count` of an item out of nothing, into the player's inventory (as much as fits), while item spawning is on.
  | { k: 'give'; item: number; count: number }
  // Back to the world spawn, or to the bed last slept in (from the menu: for a player stuck somewhere, a raft
  // lost out at sea). They keep their health and their things.
  | { k: 'respawn'; at: 'spawn' | 'bed' }
  // Eat one of what is in slot `slot`: the potion slot (with F), or the hotbar slot held (the attack button, holding
  // food). What it does is in data/food.json: a potion (a mushroom) heals at once, at most once every
  // POTION_COOLDOWN_TICKS; other food heals over a while, gives armour or poisons (one of each kind on a player at once);
  // a truesight flesh hurts and gives truesight. Holding a lunchbox, everything in it is eaten, from its left slot to its
  // right, but what cannot be eaten now (a second potion, before its cooldown is over), which stays in it.
  | { k: 'eat'; slot: number }
  // Flying (from the settings, the host only): over and through everything, at `percent` of walking speed.
  | { k: 'fly'; on: boolean; percent: number }
  // The player's pet (the one in their pet slot: see pets.ts), from the menu over it: what it goes for (its mode), or
  // "pet": it comes to them and is petted.
  | { k: 'pet'; act: PetMode | 'pet' }
  // A chest: sort what is in it (stacks merged, in item order), or top up the stacks it has from the player's inventory
  // (each to a full stack, no further: nothing new goes in), or name it (`name`, up to CHEST_NAME_LENGTH; empty for none).
  // A waystone is named the same way.
  | { k: 'chest'; id: number; action: 'sort' | 'stash' }
  | { k: 'rename'; id: number; name: string }
  // Which hotbar slot the player has picked (-1: bare hands), so others see what they hold.
  | { k: 'hold'; slot: number }
  // Sleep in a bed (a sleeping bag, a straw mat, a bed: see isBedKind): the player wakes up beside it when they are next
  // knocked out.
  | { k: 'sleep'; id: number }
  // Put one of the item in slot `slot` of the player's inventory down on a tile, as what it places (an acorn is
  // planted as a sapling), facing `dir` (turned with R; none: the way it is made) if it turns (see `rotatable`). A raft
  // goes on the water with its middle at `at` (units, on tile x, y), wherever that is.
  | { k: 'place'; x: number; y: number; slot: number; dir?: Direction; at?: { x: number; y: number } }
  // Travel from the waystone `id` (in reach) to the waystone `to` (see waystones.ts).
  | { k: 'warp'; id: number; to: number }
  // The crucible in slot `slot` of the player's inventory (its panel, see crucible.ts): put one of what is in their slot
  // `i` into it (`put`), or take out the thing at `i` in it, in item order, back into their inventory (`take`).
  | { k: 'crucible'; slot: number; action: 'put' | 'take'; i: number }
  // The lunchbox in slot `slot` of the player's inventory (its panel, see lunchbox.ts): up to `count` of what is in
  // their slot `i` put into it (`put`: into its slot `to`, if given, else onto its stacks of that and into its first
  // empty slots), or up to `count` of what is in its slot `i` taken out, back into their inventory (`take`).
  | { k: 'lunchbox'; slot: number; action: 'put' | 'take'; i: number; count: number; to?: number }
  // Holding the spade in slot `slot`: the tile x, y dug up, or, dug already, put back as it was (see bugs.ts).
  | { k: 'dig'; x: number; y: number; slot: number }
  // Holding the building hammer in slot `slot`: a swing at what was built on the tile x, y, in reach (what stands
  // there first, then the floor under it), or at a camp there.
  | { k: 'hammer'; x: number; y: number; slot: number }
  // Holding a bug (or a bee) in slot `slot`: one let go at the point x, y (units), within reach.
  | { k: 'release'; slot: number; x: number; y: number }
  // A right click on an ingot mold put down, holding slot `slot` (see crucible.ts): a crucible of molten metal pours one
  // ingot's worth into it (from anywhere in reach, at once); or the ingot hardened in it comes out, into the player's
  // inventory, and the mold is gone.
  | { k: 'cast'; id: number; slot: number }
  // A right click on a pipe holding the wrench in slot `slot`: the pipe's end facing `dir` goes on to the next it can be
  // against what is beside it (an input, an export, not there: see `nextEnd` in pipes.ts). A joint between two pipes is
  // undone, or made again, at both ends.
  | { k: 'wrench'; id: number; dir: Direction; slot: number }

// Why a command can be turned down, in words a player reads.
export const REFUSALS = {
  outside: 'That is outside the world.',
  occupied: 'Something is already built there.',
  floored: 'There is already a floor there.',
  standing: 'You are standing there.',
  noOre: 'A miner has to stand on ore.',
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
  barren: 'Nothing grows there.',
  cannotApply: 'There is nothing to use that on there.',
  noFuel: 'Put some fuel in first.',
  otherLiquid: 'It holds something else.',
  tankEmpty: 'There is nothing in it to take.',
  noWork: 'Put a tool and something it works on in first.',
  ritualLacking: 'The pedestals and barrels round the altar do not hold everything that takes.',
  altarFull: 'There is no room on the altar for what that makes. Take what is on it off first.',
  noWaystone: 'That waystone is gone.',
  warping: 'You are already on your way.',
  animalGone: 'That animal is gone.',
  leadTaken: 'That is on someone else\'s rope, or tied up.',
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
  cannotDig: 'A spade only digs grass and the desert\'s sand, with nothing on it.',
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
  onlySand: 'A cactus only grows on the desert\'s sand.',
  palmOnlySand: 'A palm only grows on the desert\'s sand.',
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
  noWrench: 'Hold a wrench to set a pipe\'s ends.',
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
function checkTile(world: FactoryWorld, terrain: Terrain | undefined, player: { x: number; y: number }, x: number, y: number, kind: BuildingKind): Refusal | undefined {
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
  if (terrain !== undefined && (kind === 'grass' || kind === 'sprout' || kind === 'sapling' || kind === 'seedling' || kind === 'mushroom') && !canGrowAt(terrain, x, y)) return 'barren'
  if (terrain !== undefined && (kind === 'cactus' || kind === 'young-cactus') && !isDesertSandAt(terrain, x, y)) return 'onlySand'
  if (terrain !== undefined && (kind === 'palm-tree' || kind === 'young-palm') && !isDesertSandAt(terrain, x, y)) return 'palmOnlySand'
  if (terrain !== undefined && kind === 'plot' && isBeachAt(terrain, x, y)) return 'barren'
  // A camp only in its own biome: a skeleton camp in the mountains, a goblin camp on the meadow, a mummy camp in the desert.
  if (terrain !== undefined && isCampKind(kind) && biomeAt(terrain, x, y)?.key !== CAMP_BIOME[kind]) return 'campBiome'
  if (BUILDINGS[kind].solid && playerOverlapsTile(player, x, y)) return 'standing'
  return undefined
}

// Whether one of the factory's buildings can be built on a tile (a miner only on ore).
export function checkBuild(
  world: FactoryWorld,
  terrain: Terrain,
  player: { x: number; y: number },
  x: number,
  y: number,
  kind: BuildingKind,
): Refusal | undefined {
  const refused = checkTile(world, terrain, player, x, y, kind)
  if (refused) return refused
  if (kind === 'miner' && oreAt(terrain.seed, x, y) === NO_ITEM) return 'noOre'
  return undefined
}

// The boxes a solid building stands in the way with in its tile (see BUILDING_BOUNDS), in units, turned the way it
// faces (`dir`, if it turns: see `rotatable`); undefined: all of it.
const boundsInUnits = new Map<string, readonly Box[]>()
export function boundsOf(kind: BuildingKind, dir: Direction = 0): readonly Box[] | undefined {
  const fractions = BUILDING_BOUNDS[kind]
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
// the tiles with a solid building (a tree, a miner, a chest), and a fence's post and rails.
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
