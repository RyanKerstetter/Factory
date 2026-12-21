import buildingsData from '../../../data/buildings.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, wholeField } from './data-check.ts'

// Everything that stands on a tile: the factory's buildings; what is found in the world (trees, bushes, rocks, grass,
// flint, and the saplings and berry sprouts planted from acorns and berries; on the meadow sunflowers, clay, copper rocks
// and beehives; in the desert cacti, sand and tin rocks; the cobwebs spiders spin); what players put up (fences, gates,
// the stations and machines, farmland, feed troughs, beds (sleeping bags, straw mats, beds), bee boxes, wooden, stone and brick walls, wooden
// doors and floors, stacks of bricks, copper pipes, armour stands); and the
// dungeon's ice door; and what keeps each camp (the skeletons' tent, the goblins' lean-to, the mummies' tomb: see
// `isCampKind`). Each takes one tile, but for a wooden floor, which lies under whatever stands on its tile (see
// `isFloorKind`).
export type BuildingKind =
  | 'miner'
  | 'extractor'
  | 'belt'
  | 'chest'
  | 'tree'
  | 'bush'
  | 'sapling'
  | 'sprout'
  | 'rock'
  | 'grass'
  | 'fence'
  | 'gate'
  | 'stump'
  | 'plot'
  | 'feeder'
  | 'workbench'
  | 'campfire'
  | 'oven'
  | 'barrel'
  | 'rack'
  | 'loose'
  | 'bed'
  | 'door'
  | 'well'
  | 'altar'
  | 'pedestal'
  | 'waystone'
  | 'worker'
  | 'dummy'
  | 'sunflower'
  | 'seedling'
  | 'clay'
  | 'copper-rock'
  | 'tin-rock'
  | 'cactus'
  | 'young-cactus'
  | 'palm-tree'
  | 'young-palm'
  | 'sand'
  | 'cobweb'
  | 'frostgrass'
  | 'mushroom'
  | 'sandstone-wall'
  | 'hive'
  | 'beebox'
  | 'wood-wall'
  | 'wood-door'
  | 'wood-floor'
  | 'stone-floor'
  | 'carpenter'
  | 'pottery'
  | 'kiln'
  | 'bricks'
  | 'mold'
  | 'table'
  | 'chair'
  | 'low-table'
  | 'round-table'
  | 'alchemy-table'
  | 'skeleton-camp'
  | 'goblin-camp'
  | 'tomb'
  | 'anvil'
  | 'pipe'
  | 'heater'
  | 'boiler'
  | 'loom'
  | 'stone-wall'
  | 'brick-wall'
  | 'armor-stand'
  | 'straw-mat'
  | 'wood-bed'
  | 'torch'

export type BuildingDef = {
  kind: BuildingKind
  // Its number in a chunk's hash, so a kind never hashes the same as another.
  code: number
  name: string
  // One line on what it does.
  description: string
  // Whether it can be turned to face one of the four ways (its `dir`): a player putting it down turns it with R, and it
  // stands, is drawn and stands in the way (see `boundsOf`) turned. Everything a player puts down, but for what takes
  // its shape from what it joins (walls, doors, fences, gates, floors, pipes: turned, their joins would point the wrong
  // way); set it false for a kind to keep it always facing the way it is made. (Belts and extractors carry items the way
  // they face.)
  rotatable: boolean
  // Whether breaking it gives back the item that put it down (all but a straw mat, which comes apart).
  givesBack: boolean
  // Whether it has an inventory a player can open.
  hasInventory: boolean
  // Whether a player can put items into it by hand.
  acceptsDeposits: boolean
  // Whether players walk into it rather than over it.
  solid: boolean
  // Whether animals cannot walk through it (anything solid, and fences; a gate only while it is shut).
  blocksAnimals: boolean
  // Whether players walking through it are slowed (to BUSH_SPEED_PERCENT).
  slowsPlayers: boolean
  // A plant or a rock: it is found in the world rather than being built, and is punched to break it.
  natural: boolean
  // Something a player put down from an item (see `places` in items.json): hitting it with an axe takes it down, and
  // gives the item back, with whatever was in it. A fist does nothing to it.
  breakable: boolean
  // How much hitting it takes to break (see `resourceDamage` in weapons.ts for how much each hit does; 0 for the
  // factory's buildings, which are not hit). From data/buildings.json (see HP_FROM_DATA).
  maxHp: number
}

type Flags = Omit<BuildingDef, 'kind' | 'code' | 'name' | 'description'>
const FACTORY: Flags = {
  rotatable: false,
  givesBack: true,
  hasInventory: false,
  acceptsDeposits: false,
  solid: false,
  blocksAnimals: false,
  slowsPlayers: false,
  natural: false,
  breakable: false,
  maxHp: 0,
}
const NATURAL: Flags = { ...FACTORY, natural: true, maxHp: 1 }
// Hit points are counted in a weapon's `harvest` (see weapons.json): a tree of 30 takes ten hits with an axe (3), and
// a rock of 12 four with a pickaxe. What a player put down only comes down to the building hammer, a hit a swing, so its
// hit points are how many swings it takes. Each kind's is in data/buildings.json.
const PLACED: Flags = { ...FACTORY, breakable: true, maxHp: 1, rotatable: true }
// Something put down that takes its shape from what it joins (a wall, a fence, a floor, a pipe): it is not turned.
const JOINED: Flags = { ...PLACED, rotatable: false }
// A building a player puts down and uses: it has slots to open, takes items by hand, and stands in the way.
const MACHINE: Flags = { ...PLACED, hasInventory: true, acceptsDeposits: true, solid: true, blocksAnimals: true }

// Each kind of building (its `kind` is its key here: see BUILDING_DEFS).
const DEFS: Record<BuildingKind, Omit<BuildingDef, 'kind'>> = {
  door: {
    ...FACTORY,
    code: 22,
    name: 'Ice door',
    description: 'Seals the frost lich in with whoever came for it, until it falls.',
    solid: true,
    blocksAnimals: true,
  },
  bed: {
    ...PLACED,
    code: 21,
    name: 'Sleeping bag',
    description: 'Sleep in it to wake up here when you are knocked out.',
  },
  'straw-mat': {
    ...PLACED,
    code: 66,
    name: 'Straw mat',
    description: 'Sleep on it to wake up here when you are knocked out. Broken, it comes apart: you get nothing back.',
    givesBack: false,
  },
  'wood-bed': {
    ...PLACED,
    code: 67,
    name: 'Bed',
    description: 'Sleep in it to wake up here when you are knocked out.',
  },
  torch: {
    ...PLACED,
    code: 68,
    name: 'Torch',
    description: 'Burns for ever, lighting up the night round it.',
  },
  well: {
    ...PLACED,
    code: 24,
    name: 'Well',
    description: 'Fresh water, like a pond: right click it with an empty bucket to fill it.',
    solid: true,
    blocksAnimals: true,
  },
  altar: {
    ...MACHINE,
    code: 25,
    name: 'Altar',
    description: 'Performs rituals with what is on the pedestals and in the barrels round it (two tiles each way): pick one and press Craft.',
  },
  pedestal: {
    ...MACHINE,
    code: 26,
    name: 'Pedestal',
    description: 'Holds one stack of anything, on show. An altar near it draws on what is on it.',
  },
  waystone: {
    ...PLACED,
    code: 27,
    name: 'Waystone',
    description: 'Give it a name, then right click it to travel to any other waystone.',
    solid: true,
    blocksAnimals: true,
  },
  worker: {
    ...PLACED,
    code: 28,
    name: 'Worker skeleton',
    description: 'A skeleton bound to work, waiting for its orders.',
    solid: true,
    blocksAnimals: true,
  },
  dummy: {
    ...PLACED,
    code: 29,
    name: 'Target dummy',
    description: 'Hit it to see how hard you hit: it never breaks. Ctrl + right click it to pick it back up.',
    solid: true,
    blocksAnimals: true,
  },
  sunflower: {
    ...NATURAL,
    code: 30,
    name: 'Sunflower',
    description: 'Bees gather from it. Break it for its seeds, to sow in farmland.',
  },
  seedling: {
    ...NATURAL,
    code: 31,
    name: 'Sunflower seedling',
    description: 'A sunflower planted from a seed. It grows into a sunflower in time; punch it to dig the seed back up.',
  },
  clay: {
    ...NATURAL,
    code: 32,
    name: 'Clay',
    description: 'A lump of clay by a river. Break it with a pickaxe for clay.',
    solid: true,
    blocksAnimals: true,
  },
  'copper-rock': {
    ...NATURAL,
    code: 33,
    name: 'Copper rock',
    description: 'A rock with copper in it. Break it with a pickaxe for copper chunks.',
    solid: true,
    blocksAnimals: true,
  },
  'tin-rock': {
    ...NATURAL,
    code: 34,
    name: 'Tin rock',
    description: 'A rock with tin in it. Break it with a pickaxe for tin chunks.',
    solid: true,
    blocksAnimals: true,
  },
  cactus: {
    ...NATURAL,
    code: 35,
    name: 'Cactus',
    description: 'Break it for a few cactus to plant again: it only grows on sand.',
    solid: true,
    blocksAnimals: true,
  },
  'young-cactus': {
    ...NATURAL,
    code: 52,
    name: 'Young cactus',
    description: 'A cactus planted on sand. It grows into a cactus in time; punch it to dig it back up.',
  },
  'palm-tree': {
    ...NATURAL,
    code: 72,
    name: 'Palm tree',
    description: 'Only a bronze axe fells it, for palm logs and coconuts.',
    solid: true,
    blocksAnimals: true,
  },
  'young-palm': {
    ...NATURAL,
    code: 73,
    name: 'Young palm',
    description: 'A palm planted from a coconut on sand. It grows into a palm tree in time; punch it to dig the coconut back up.',
  },
  sand: {
    ...NATURAL,
    code: 36,
    name: 'Sand',
    description: 'A pocket of loose sand: break it, even with your fists, for sand.',
  },
  cobweb: {
    ...NATURAL,
    code: 37,
    name: 'Cobweb',
    description: 'Spun by a spider. Walking through it is slow. Break it for string.',
    slowsPlayers: true,
  },
  frostgrass: {
    ...NATURAL,
    code: 69,
    name: 'Frostgrass',
    description: "Grows wild at the skeletons' camps. Break it for frostgrass and its seeds, which grow in farmland where snow lies.",
  },
  mushroom: {
    ...NATURAL,
    code: 70,
    name: 'Mushrooms',
    description: 'A clump of mushrooms: it grows more, a few at most. Break it for every mushroom on it.',
  },
  'sandstone-wall': {
    ...NATURAL,
    code: 71,
    name: 'Sandstone wall',
    description: "Blocks the way between the pyramid's rooms. Only a bronze pickaxe breaks it.",
    solid: true,
    blocksAnimals: true,
  },
  hive: {
    ...NATURAL,
    code: 38,
    name: 'Beehive',
    description: 'Bees live in it and make honey from sunflowers nearby. Punch it for a honeycomb (one a punch, while it has honey), which angers them.',
    solid: true,
    blocksAnimals: true,
  },
  beebox: {
    ...PLACED,
    code: 39,
    name: 'Bee box',
    description: 'A hive for bees to move into, like a wild one: punch it for a honeycomb, which angers them.',
    solid: true,
    blocksAnimals: true,
  },
  miner: {
    ...FACTORY,
    code: 1,
    name: 'Miner',
    description: 'Digs ore out of the deposit it stands on into its own store.',
    hasInventory: true,
    solid: true,
    blocksAnimals: true,
  },
  extractor: {
    ...FACTORY,
    code: 2,
    name: 'Extractor',
    description: 'A belt that pulls items out of the inventory behind it.',
    rotatable: true,
  },
  belt: {
    ...FACTORY,
    code: 3,
    name: 'Belt',
    description: 'Carries items forward, into the next belt or an inventory.',
    rotatable: true,
  },
  chest: {
    ...MACHINE,
    code: 4,
    name: 'Chest',
    description: 'Stores items. Belts facing into it fill it.',
  },
  tree: {
    ...NATURAL,
    code: 5,
    name: 'Tree',
    description: 'Punch it for sticks; chop it down with an axe for oak logs and acorns.',
    solid: true,
    blocksAnimals: true,
  },
  bush: {
    ...NATURAL,
    code: 6,
    name: 'Bush',
    description: 'Break it for fiber and berries. Walking through it is slow.',
    slowsPlayers: true,
  },
  sapling: {
    ...NATURAL,
    code: 7,
    name: 'Sapling',
    description: 'A young tree planted from an acorn. It grows into a tree in time; punch it to dig the acorn back up.',
  },
  sprout: {
    ...NATURAL,
    code: 8,
    name: 'Berry sprout',
    description: 'A young bush planted from berries. It grows into a bush in time; punch it to dig the berries back up.',
  },
  rock: {
    ...NATURAL,
    code: 9,
    name: 'Rock',
    description: 'A chunk of rock. Break it with a pickaxe for stone and flint.',
    solid: true,
    blocksAnimals: true,
  },
  loose: {
    ...NATURAL,
    code: 20,
    name: 'Loose item',
    description: 'Something lying in the ground (a piece of flint): hit it to knock it loose.',
  },
  grass: {
    ...NATURAL,
    code: 10,
    name: 'Grass',
    description: 'A tuft of grass, which animals graze on. Pull it up for a chance of a seed, or cut it with a knife for straw.',
  },
  fence: {
    ...JOINED,
    code: 11,
    name: 'Fence',
    description: 'Keeps animals in (and players out). Joins up with the fences and gates beside it.',
    solid: true,
    blocksAnimals: true,
  },
  gate: {
    ...JOINED,
    code: 12,
    name: 'Fence gate',
    description: 'Opens when a player comes through it; right click to keep it open or shut. Animals only get through while it is open.',
    blocksAnimals: true,
  },
  stump: {
    ...MACHINE,
    code: 13,
    name: 'Stump',
    description: 'Pick a recipe at the side and press Craft: its tool goes in, and it works while you stay at it.',
  },
  plot: {
    ...PLACED,
    code: 14,
    name: 'Farmland',
    description: 'Plant a seed in it with a right click. Break the crop when it is grown for the harvest and more seeds.',
  },
  workbench: {
    ...MACHINE,
    code: 16,
    name: 'Workbench',
    description: 'Pick a recipe at the side, put what it takes in, and press Craft. It works while you stay at it.',
  },
  campfire: {
    ...MACHINE,
    code: 17,
    name: 'Campfire',
    description: 'Burns fuel for heat, which cooks food and warms what is beside it. Oak logs sometimes leave charcoal, which burns hotter.',
  },
  oven: {
    ...MACHINE,
    code: 23,
    name: 'Makeshift oven',
    description: 'A stone oven: burns fuel like a campfire, but cooks twice as fast, and bakes dough into bread, which a campfire cannot.',
  },
  barrel: {
    ...MACHINE,
    code: 18,
    name: 'Barrel',
    description: 'Holds eight buckets of liquid. It composts, boils bark and water into tannin and salt water into salt, and tans hides into leather.',
  },
  rack: {
    ...MACHINE,
    code: 19,
    name: 'Drying rack',
    description: 'Dries a hide, one at a time; quicker the hotter it is beside a campfire.',
  },
  feeder: {
    ...MACHINE,
    code: 15,
    name: 'Feed trough',
    description: 'Animals nearby eat what they like from it, which leaves them well fed and ready to breed.',
  },
  'wood-wall': {
    ...JOINED,
    code: 40,
    name: 'Wooden wall',
    description: 'Keeps everything out. Joins up with the walls and doors beside it.',
    solid: true,
    blocksAnimals: true,
  },
  'wood-door': {
    ...JOINED,
    code: 41,
    name: 'Wooden door',
    description: 'Opens when a player comes through it; right click to keep it open or shut. Animals only get through while it is open.',
    blocksAnimals: true,
  },
  'wood-floor': {
    ...JOINED,
    code: 42,
    name: 'Wooden floor',
    description: 'Covers the ground. Anything can be put down on it; take it up with an axe once its tile is clear.',
  },
  carpenter: {
    ...MACHINE,
    code: 44,
    name: "Carpenter's bench",
    description: 'Makes fences, walls, doors, floors, chests, beds and furniture. Pick a recipe at the side and press Craft; it works while you stay at it.',
  },
  pottery: {
    ...MACHINE,
    code: 53,
    name: 'Pottery station',
    description: 'Shapes clay.',
  },
  kiln: {
    ...MACHINE,
    code: 54,
    name: 'Kiln',
    description: 'Fires clay and melts metal.',
  },
  bricks: {
    ...MACHINE,
    code: 55,
    name: 'Bricks',
    description: 'A stack of bricks.',
  },
  mold: {
    ...MACHINE,
    // No panel: metal is poured into it, and the ingot taken out of it, with a right click. Low on the ground: nothing
    // walks into it.
    acceptsDeposits: false,
    solid: false,
    blocksAnimals: false,
    code: 56,
    name: 'Ingot mold',
    description: 'An ingot mold.',
  },
  table: {
    ...PLACED,
    code: 45,
    name: 'Table',
    description: 'A wooden table.',
    solid: true,
    blocksAnimals: true,
  },
  chair: {
    ...PLACED,
    code: 46,
    name: 'Chair',
    description: 'A wooden chair.',
    solid: true,
    blocksAnimals: true,
  },
  'low-table': {
    ...PLACED,
    code: 47,
    name: 'Low table',
    description: 'A low wooden table.',
    solid: true,
    blocksAnimals: true,
  },
  'round-table': {
    ...PLACED,
    code: 48,
    name: 'Round table',
    description: 'A round wooden table on a single post.',
    solid: true,
    blocksAnimals: true,
  },
  'alchemy-table': {
    ...MACHINE,
    code: 74,
    name: 'Alchemy table',
    description: 'Blows glass, with a glass blowpipe in its tool slot: pick a recipe at the side and press Craft. It works while you stay at it.',
  },
  'skeleton-camp': {
    ...NATURAL,
    code: 49,
    name: 'Skeleton camp',
    description: 'The statue of death the skeletons keep, in what is left of a graveyard: they come back to it while it stands. Break it with a pickaxe to end the camp.',
    solid: true,
    blocksAnimals: true,
  },
  'goblin-camp': {
    ...NATURAL,
    code: 50,
    name: 'Goblin camp',
    description: 'The lean-to the goblins keep: they come back to it while it stands. Bring it down with a bronze axe (or better) to end the camp, for leather.',
    solid: true,
    blocksAnimals: true,
  },
  tomb: {
    ...NATURAL,
    code: 51,
    name: 'Tomb',
    description: 'The tomb the mummies keep: they come back to it while it stands. Break it with a bronze pickaxe (or better) to end it, for leather.',
    solid: true,
    blocksAnimals: true,
  },
  'stone-floor': {
    ...JOINED,
    code: 43,
    name: 'Stone floor',
    description: 'Covers the ground with flagstones. Anything can be put down on it; take it up with a pickaxe once its tile is clear.',
  },
  // (Code 57 was the casting table, taken out of the game.)
  anvil: {
    ...MACHINE,
    code: 58,
    name: 'Anvil',
    description: 'Works metal, with a hammer in its tool slot: pick a recipe at the side and press Craft. It works while you stay at it.',
  },
  pipe: {
    ...JOINED,
    code: 59,
    name: 'Copper pipe',
    description: 'Carries water or steam between what its ends join: wells, boilers, looms. Right click it to see its network; a wrench sets each end.',
  },
  heater: {
    ...MACHINE,
    code: 60,
    name: 'Bronze heater',
    description: 'Burns fuel twice as long as a campfire, and heats what is beside it (a boiler) and warms you.',
  },
  boiler: {
    ...MACHINE,
    // No slots to put things in: water is piped into it, and steam out.
    acceptsDeposits: false,
    code: 61,
    name: 'Bronze boiler',
    description: 'Boils water piped into it into steam, with the heat of a bronze heater (or any fire) beside it. Pipe the steam out.',
  },
  'stone-wall': {
    ...JOINED,
    code: 63,
    name: 'Stone wall',
    description: 'Keeps everything out. Joins up with the walls and doors beside it. Take it down with a pickaxe.',
    solid: true,
    blocksAnimals: true,
  },
  'brick-wall': {
    ...JOINED,
    code: 64,
    name: 'Brick wall',
    description: 'Keeps everything out. Joins up with the walls and doors beside it. Take it down with a pickaxe.',
    solid: true,
    blocksAnimals: true,
  },
  'armor-stand': {
    ...MACHINE,
    code: 65,
    name: 'Armor stand',
    description: 'Wears armour on show: put a helmet, body armour and boots on it.',
  },
  loom: {
    ...MACHINE,
    code: 62,
    name: 'Mechanical loom',
    description: 'Weaves by itself on steam piped into it: pick a recipe at the side and press Craft.',
  },
}

const BUILDING_DEFS = Object.fromEntries(Object.entries(DEFS).map(([kind, def]) => [kind, { ...def, kind }])) as Record<BuildingKind, BuildingDef>

// Each kind's code is its own: two alike would hash the same in a chunk's hash.
const KIND_BY_CODE = new Map<number, BuildingKind>()
for (const def of Object.values(BUILDING_DEFS)) {
  const other = KIND_BY_CODE.get(def.code)
  if (other) throw new Error(`Buildings ${other} and ${def.kind} have the same code, ${def.code}.`)
  KIND_BY_CODE.set(def.code, def.kind)
}

// What lies under whatever stands on its tile rather than taking the tile: a wooden or a stone floor. A tile has at
// most one floor and one thing on it (see Chunk).
export function isFloorKind(kind: BuildingKind): boolean {
  return kind === 'wood-floor' || kind === 'stone-floor'
}

// What a player sleeps in, to wake up at when they are knocked out (and respawn at from the menu): a sleeping bag, a
// straw mat or a bed.
export type BedKind = 'bed' | 'straw-mat' | 'wood-bed'
export function isBedKind(kind: string | undefined): kind is BedKind {
  return kind === 'bed' || kind === 'straw-mat' || kind === 'wood-bed'
}

// What keeps a camp of monsters (see the server's monsters.ts): the skeletons' tent (grown in the mountains, or put down
// from a skeleton camp made at an altar), the goblins' lean-to, the mummies' tomb. While it stands its monsters come
// back after they are killed, and its rocks with them; broken, the camp is gone.
export type CampKind = 'skeleton-camp' | 'goblin-camp' | 'tomb'
export const CAMP_KINDS: readonly CampKind[] = ['skeleton-camp', 'goblin-camp', 'tomb']
export function isCampKind(kind: string): kind is CampKind {
  return kind === 'skeleton-camp' || kind === 'goblin-camp' || kind === 'tomb'
}

// The kinds whose hits are in data/buildings.json: everything that is hit (natural or breakable) and keeps its hits,
// which is all of them but saplings, berry sprouts, sunflower seedlings, young cacti, mushrooms, wild frostgrass, loose
// flint, stacks of bricks and molds (one hit each, always) and the target dummy (which never breaks).
export const ONE_HIT: readonly BuildingKind[] = ['sapling', 'sprout', 'seedling', 'young-cactus', 'young-palm', 'sunflower', 'cobweb', 'mushroom', 'frostgrass', 'loose', 'bricks', 'mold']
const UNBREAKABLE: readonly BuildingKind[] = ['dummy']
export const HP_FROM_DATA: readonly BuildingKind[] = (Object.keys(BUILDING_DEFS) as BuildingKind[]).filter(
  (kind) => (BUILDING_DEFS[kind].natural || BUILDING_DEFS[kind].breakable) && !ONE_HIT.includes(kind) && !UNBREAKABLE.includes(kind),
)

// data/buildings.json: `{ "tree": { "hp": 30 }, ... }`, every kind in HP_FROM_DATA and no other.
function readHp(data: unknown): void {
  const all = fieldsOf(data, 'data/buildings.json', failIn('data/buildings.json'))
  for (const [kind, entry] of Object.entries(all)) {
    const fail = failIn(`data/buildings.json, ${kind}`)
    if (!HP_FROM_DATA.includes(kind as BuildingKind)) fail(`not a building whose hits are kept here (those are ${HP_FROM_DATA.join(', ')})`)
    const fields = fieldsOf(entry, 'it', fail)
    onlyFields(fields, ['hp'], fail)
    BUILDING_DEFS[kind as BuildingKind].maxHp = wholeField(fields, 'hp', fail, 1)
  }
  const missing = HP_FROM_DATA.find((kind) => !Object.hasOwn(all, kind))
  if (missing) throw new Error(`data/buildings.json: ${missing} has no "hp"`)
}
readHp(buildingsData)

export const BUILDINGS: Readonly<Record<BuildingKind, BuildingDef>> = BUILDING_DEFS

// The fires: the campfire, the oven, the kiln and the bronze heater, which burn fuel alike (see machines.ts), warm
// players, and heat what is beside them. (The heater cooks nothing, and its fuel lasts longer.)
export type FireKind = 'campfire' | 'oven' | 'kiln' | 'heater'
export function isFireKind(kind: string): kind is FireKind {
  return kind === 'campfire' || kind === 'oven' || kind === 'kiln' || kind === 'heater'
}

// The factory's buildings, which are what a `build` command can make. The factory is put away for now (nothing in the
// game builds them), but the simulation and the server still run them, ready for later.
export const BUILDING_KINDS: readonly BuildingKind[] = ['miner', 'extractor', 'belt', 'chest']

export function isBuildingKind(value: unknown): value is BuildingKind {
  return typeof value === 'string' && Object.hasOwn(BUILDINGS, value)
}

// The standard sizes a solid building stands in the way with, in fractions of its tile ([left, top, right, bottom]).
// Every building uses one of these rather than a size of its own, so two side by side line up exactly, with no small
// lip between them to catch on (a stump a hair wider than the workbench beside it). Pick the nearest one to the model
// and fit the model to it. (Players also slip round a corner they only just catch: CORNER_SLIP in movement.ts.)
export const FOOTPRINT = {
  // Most things put down: the stations, fires, chests, feed troughs, the well, the altar; and rocks (copper and tin too) and clay.
  block: [0.1, 0.1, 0.9, 0.9],
  // Small round things: a barrel, a pedestal, a beehive, an armour stand.
  small: [0.17, 0.17, 0.83, 0.83],
  // A tree's trunk (and a cactus): wide enough that the gap between two trees side by side (0.56 tiles) is narrower than
  // a player (0.6), with room to spare, so nobody slips between them.
  trunk: [0.28, 0.28, 0.72, 0.72],
  // A thin frame across the tile, post to post (the drying rack: nobody walks through under the hide).
  frame: [0.07, 0.42, 0.93, 0.58],
  // A table, nearly all of the tile, as its top is.
  furniture: [0.04, 0.06, 0.96, 0.94],
  // The skeletons' camp's statue, its plinth.
  plinth: [0.19, 0.19, 0.81, 0.81],
} as const satisfies Record<string, readonly [number, number, number, number]>

// What part of its tile a solid building stands in the way with: its trunk, its body, its frame, rather than the whole
// tile, so a player can walk up close round it. A solid building not listed here fills its tile.
export const BUILDING_BOUNDS: Partial<Record<BuildingKind, ReadonlyArray<readonly [number, number, number, number]>>> = {
  tree: [FOOTPRINT.trunk],
  rock: [FOOTPRINT.block],
  chest: [FOOTPRINT.block],
  stump: [FOOTPRINT.block],
  workbench: [FOOTPRINT.block],
  carpenter: [FOOTPRINT.block],
  pottery: [FOOTPRINT.block],
  kiln: [FOOTPRINT.block],
  bricks: [FOOTPRINT.small],
  table: [FOOTPRINT.furniture],
  chair: [FOOTPRINT.small],
  'low-table': [FOOTPRINT.furniture],
  'round-table': [FOOTPRINT.furniture],
  'alchemy-table': [FOOTPRINT.furniture],
  campfire: [FOOTPRINT.block],
  oven: [FOOTPRINT.block],
  well: [FOOTPRINT.block],
  altar: [FOOTPRINT.block],
  pedestal: [FOOTPRINT.small],
  waystone: [FOOTPRINT.block],
  worker: [FOOTPRINT.small],
  dummy: [FOOTPRINT.small],
  clay: [FOOTPRINT.block],
  'copper-rock': [FOOTPRINT.block],
  'tin-rock': [FOOTPRINT.block],
  cactus: [FOOTPRINT.trunk],
  'palm-tree': [FOOTPRINT.trunk],
  hive: [FOOTPRINT.small],
  beebox: [FOOTPRINT.small],
  barrel: [FOOTPRINT.small],
  rack: [FOOTPRINT.frame],
  feeder: [FOOTPRINT.block],
  'skeleton-camp': [FOOTPRINT.plinth],
  'goblin-camp': [FOOTPRINT.block],
  tomb: [FOOTPRINT.block],
  anvil: [FOOTPRINT.block],
  heater: [FOOTPRINT.block],
  boiler: [FOOTPRINT.small],
  loom: [FOOTPRINT.block],
  'armor-stand': [FOOTPRINT.small],
}
