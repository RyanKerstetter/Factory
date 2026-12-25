import buildingsData from '../../../../data/buildings.json' with { type: 'json' }
import type { Refusal } from '../net/commands.ts'
import { TPS } from '../core/constants.ts'
import { failIn, fieldsOf, onlyFields, wholeField } from '../core/data-check.ts'
import type { DropList, DropTables } from '../world/drops-data.ts'
import type { ToolKind } from '../items/items.ts'
import type { Rgb } from './light.ts'
import { hashInts } from '../core/rng.ts'

// Everything that stands on a tile: the factory's buildings; what is found in the world (trees, bushes, rocks, grass,
// flint, and the saplings and berry sprouts planted from acorns and berries; on the meadow sunflowers, clay, copper rocks
// and beehives; in the desert cacti, sand and tin rocks; the cobwebs spiders spin); what players put up (fences, gates,
// the stations and machines, farmland, feed troughs, beds (sleeping bags, straw mats, beds), bee boxes, wooden, stone and brick walls, wooden
// doors and floors, stacks of bricks, copper pipes, armour stands); and the
// dungeon's ice door; and what keeps each camp (the skeletons' tent, the goblins' lean-to, the mummies' tomb: see
// `isCampKind`). Each takes one tile, but for a wooden floor, which lies under whatever stands on its tile (see
// `isFloorKind`).
export type BuildingKind =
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
  // Its number in a chunk's hash, so a kind never hashes the same as another: a hash of its name (see BUILDING_DEFS), the
  // same however the kinds are ordered or added to, as a save's checksums of what grew need.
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
  // How many hits it takes, for something that is hit: its hit points in data/buildings.json (none said), one at any
  // hit (`'one'`: a sapling, a stack of bricks: it keeps no hits of its own), or it never breaks (`'never'`: the dummy).
  hits?: 'one' | 'never'
  // How it comes apart under a hit, a plant, a rock or a camp with its own way (see BreakRule and breaking.ts).
  breaks?: BreakRule
  // What part of its tile it stands in the way with, if it is solid and does not fill it: its trunk, its body, its frame
  // (in fractions of its tile, one of FOOTPRINT's), so a player can walk up close round it.
  bounds?: ReadonlyArray<readonly [number, number, number, number]>
  // The light it gives (see light.ts): how far it reaches (tiles, the way round) and its colour at full strength, on its
  // own tile; and whether light stops at it (a wall, a door).
  light?: { readonly reach: number; readonly color: Rgb }
  stopsLight?: true
  // Whether it is one of the factory's buildings, which the `build` command makes (see FACTORY_KINDS).
  factory?: true
  // Whether a right click on it is the `use` command: what that does is its kind's own rule, on the server (see the
  // room's building-uses.ts). Without it, a right click opens its panel if it has one (or does nothing).
  use?: true
  // How long after it is found gone from where the world grew it it grows back on the same spot (ticks: clay dug up on
  // a river bank, the desert's sand; see the room's wild-growth.ts).
  regrows?: number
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

// How a plant, a rock or a camp comes apart (see `breaks` and breaking.ts): what wears it down (any weapon, a kind of
// tool, one weapon, or the building hammer), why a hit with anything else is turned down (`refuse`), whether it goes at
// once (`pops`: a young plant, as what it was planted from), and what it drops when it is gone (`drops`: its list in
// data/drops.json, by the tables of drops-data.ts).
export type BreakRule = {
  by: 'any' | 'hammer' | { tool: ToolKind } | { weapon: string; perHit?: true }
  refuse?: Refusal
  pops?: true
  drops?: (tables: DropTables) => DropList
}
const PICKAXE = { tool: 'pickaxe' } as const satisfies BreakRule['by']
const rock = (drops: BreakRule['drops']): BreakRule => ({ by: PICKAXE, refuse: 'needsPickaxe', drops })
const popping = (drops: BreakRule['drops']): BreakRule => ({ by: 'any', pops: true, drops })

// Each kind of building (its `kind` is its key here: see BUILDING_DEFS).
const DEFS: Record<BuildingKind, Omit<BuildingDef, 'kind' | 'code'>> = {
  door: {
    ...FACTORY,
    name: 'Ice door',
    description: 'Seals the frost lich in with whoever came for it, until it falls.',
    solid: true,
    blocksAnimals: true,
    stopsLight: true,
  },
  bed: {
    ...PLACED,
    use: true,
    name: 'Sleeping bag',
    description: 'Sleep in it to wake up here when you are knocked out.',
  },
  'straw-mat': {
    ...PLACED,
    use: true,
    name: 'Straw mat',
    description: 'Sleep on it to wake up here when you are knocked out. Broken, it comes apart: you get nothing back.',
    givesBack: false,
  },
  'wood-bed': {
    ...PLACED,
    use: true,
    name: 'Bed',
    description: 'Sleep in it to wake up here when you are knocked out.',
  },
  torch: {
    ...PLACED,
    name: 'Torch',
    description: 'Burns for ever, lighting up the night round it.',
    light: { reach: 6, color: [1, 0.62, 0.32] },
  },
  well: {
    ...PLACED,
    name: 'Well',
    description: 'Fresh water, like a pond: right click it with an empty bucket to fill it.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
  },
  altar: {
    ...MACHINE,
    name: 'Altar',
    description: 'Performs rituals with what is on the pedestals and in the barrels round it (two tiles each way): pick one and press Craft.',
    bounds: [FOOTPRINT.block],
  },
  pedestal: {
    ...MACHINE,
    name: 'Pedestal',
    description: 'Holds one stack of anything, on show. An altar near it draws on what is on it.',
    bounds: [FOOTPRINT.small],
  },
  waystone: {
    ...PLACED,
    name: 'Waystone',
    description: 'Give it a name, then right click it to travel to any other waystone.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
  },
  worker: {
    ...PLACED,
    name: 'Worker skeleton',
    description: 'A skeleton bound to work, waiting for its orders.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.small],
  },
  dummy: {
    ...PLACED,
    name: 'Target dummy',
    description: 'Hit it to see how hard you hit: it never breaks. Ctrl + right click it to pick it back up.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.small],
    hits: 'never',
  },
  sunflower: {
    ...NATURAL,
    name: 'Sunflower',
    description: 'Bees gather from it. Break it for its seeds, to sow in farmland.',
    breaks: popping((t) => t.sunflower.broken),
    hits: 'one',
  },
  clay: {
    ...NATURAL,
    name: 'Clay',
    description: 'A lump of clay by a river. Break it with a pickaxe for clay.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
    breaks: rock((t) => t.clay.broken),
    regrows: 10 * 60 * TPS,
  },
  'copper-rock': {
    ...NATURAL,
    name: 'Copper rock',
    description: 'A rock with copper in it. Break it with a pickaxe for copper chunks.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
    breaks: rock((t) => t['copper-rock'].broken),
  },
  'tin-rock': {
    ...NATURAL,
    name: 'Tin rock',
    description: 'A rock with tin in it. Break it with a pickaxe for tin chunks.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
    breaks: rock((t) => t['tin-rock'].broken),
  },
  cactus: {
    ...NATURAL,
    name: 'Cactus',
    description: 'Break it for a few cactus to plant again: it only grows on sand.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.trunk],
    breaks: { by: 'any', drops: (t) => t.cactus.broken },
  },
  'young-cactus': {
    ...NATURAL,
    name: 'Young cactus',
    description: 'A cactus planted on sand. It grows into a cactus in time; punch it to dig it back up.',
    breaks: popping((t) => t.cactus.dug),
    hits: 'one',
  },
  'palm-tree': {
    ...NATURAL,
    name: 'Palm tree',
    description: 'Only a bronze axe fells it, for palm logs and coconuts.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.trunk],
    breaks: { by: { weapon: 'bronze-axe' }, refuse: 'needsBronzeAxe', drops: (t) => t['palm-tree'].broken },
  },
  'young-palm': {
    ...NATURAL,
    name: 'Young palm',
    description: 'A palm planted from a coconut on sand. It grows into a palm tree in time; punch it to dig the coconut back up.',
    breaks: popping((t) => t['palm-tree'].dug),
    hits: 'one',
  },
  sand: {
    ...NATURAL,
    name: 'Sand',
    description: 'A pocket of sand: break it with a pickaxe for sand.',
    breaks: rock((t) => t.sand.broken),
    regrows: 10 * 60 * TPS,
  },
  cobweb: {
    ...NATURAL,
    name: 'Cobweb',
    description: 'Spun by a spider. Walking through it is slow. Break it for string.',
    slowsPlayers: true,
    breaks: popping((t) => t.cobweb.broken),
    hits: 'one',
  },
  frostgrass: {
    ...NATURAL,
    name: 'Frostgrass',
    description: "Grows wild at the skeletons' camps. Break it for frostgrass and its seeds, which grow in farmland where snow lies.",
    breaks: popping((t) => t.frostgrass.broken),
    hits: 'one',
  },
  mushroom: {
    ...NATURAL,
    name: 'Mushrooms',
    description: 'A clump of mushrooms: it grows more, a few at most. Break it for every mushroom on it.',
    hits: 'one',
  },
  'sandstone-wall': {
    ...NATURAL,
    name: 'Sandstone wall',
    description: "Blocks the way between the pyramid's rooms. Only a bronze pickaxe breaks it.",
    solid: true,
    blocksAnimals: true,
    breaks: { by: { weapon: 'bronze-pickaxe', perHit: true }, refuse: 'needsBronzePickaxe' },
  },
  hive: {
    ...NATURAL,
    name: 'Beehive',
    description: 'Bees live in it and make honey from sunflowers nearby. Punch it for a honeycomb (one a punch, while it has honey), which angers them.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.small],
  },
  beebox: {
    ...PLACED,
    name: 'Bee box',
    description: 'A hive for bees to move into, like a wild one: punch it for a honeycomb, which angers them.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.small],
  },
  extractor: {
    ...FACTORY,
    name: 'Extractor',
    description: 'A belt that pulls items out of the inventory behind it.',
    rotatable: true,
    factory: true,
  },
  belt: {
    ...FACTORY,
    name: 'Belt',
    description: 'Carries items forward, into the next belt or an inventory.',
    rotatable: true,
    factory: true,
  },
  chest: {
    ...MACHINE,
    name: 'Chest',
    description: 'Stores items. Belts facing into it fill it.',
    bounds: [FOOTPRINT.block],
    factory: true,
  },
  tree: {
    ...NATURAL,
    name: 'Tree',
    description: 'Punch it for sticks; chop it down with an axe for oak logs and acorns.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.trunk],
    breaks: { by: { tool: 'axe' }, drops: (t) => t.tree.felled },
  },
  bush: {
    ...NATURAL,
    name: 'Bush',
    description: 'Break it for fiber and berries. Walking through it is slow.',
    slowsPlayers: true,
    breaks: { by: 'any', drops: (t) => t.bush.broken },
  },
  sapling: {
    ...NATURAL,
    name: 'Sapling',
    description: 'A young tree planted from an acorn. It grows into a tree in time; punch it to dig the acorn back up.',
    breaks: popping((t) => t.sapling.dug),
    hits: 'one',
  },
  sprout: {
    ...NATURAL,
    name: 'Berry sprout',
    description: 'A young bush planted from berries. It grows into a bush in time; punch it to dig the berries back up.',
    breaks: popping((t) => t.sprout.dug),
    hits: 'one',
  },
  rock: {
    ...NATURAL,
    name: 'Rock',
    description: 'A chunk of rock. Break it with a pickaxe for stone and flint.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
    breaks: rock((t) => t.rock.broken),
  },
  loose: {
    ...NATURAL,
    name: 'Loose item',
    description: 'Something lying in the ground (a piece of flint): hit it to knock it loose.',
    hits: 'one',
  },
  grass: {
    ...NATURAL,
    name: 'Grass',
    description: 'A tuft of grass, which animals graze on. Pull it up for a chance of a seed, or cut it with a knife for straw.',
  },
  fence: {
    ...JOINED,
    use: true,
    name: 'Fence',
    description: 'Keeps animals in (and players out). Joins up with the fences and gates beside it.',
    solid: true,
    blocksAnimals: true,
  },
  gate: {
    ...JOINED,
    use: true,
    name: 'Fence gate',
    description: 'Opens when a player comes through it; right click to keep it open or shut. Animals only get through while it is open.',
    blocksAnimals: true,
  },
  stump: {
    ...MACHINE,
    name: 'Stump',
    description: 'Pick a recipe at the side and press Craft: its tool goes in, and it works while you stay at it.',
    bounds: [FOOTPRINT.block],
  },
  plot: {
    ...PLACED,
    name: 'Farmland',
    description: 'Plant a seed in it with a right click. Break the crop when it is grown for the harvest and more seeds.',
  },
  workbench: {
    ...MACHINE,
    name: 'Workbench',
    description: 'Pick a recipe at the side, put what it takes in, and press Craft. It works while you stay at it.',
    bounds: [FOOTPRINT.block],
  },
  campfire: {
    ...MACHINE,
    name: 'Campfire',
    description: 'Burns fuel for heat, which cooks food and warms what is beside it. Oak logs sometimes leave charcoal, which burns hotter.',
    bounds: [FOOTPRINT.block],
    light: { reach: 7.5, color: [1, 0.58, 0.28] },
  },
  oven: {
    ...MACHINE,
    name: 'Makeshift oven',
    description: 'A stone oven: burns fuel like a campfire, but cooks twice as fast, and bakes dough into bread, which a campfire cannot.',
    bounds: [FOOTPRINT.block],
    light: { reach: 6, color: [1, 0.55, 0.26] },
  },
  barrel: {
    ...MACHINE,
    name: 'Barrel',
    description: 'Holds eight buckets of liquid. It composts, boils bark and water into tannin and salt water into salt, and tans hides into leather.',
    bounds: [FOOTPRINT.small],
  },
  rack: {
    ...MACHINE,
    // No panel: a hide is hung on it, and taken off dried, with a right click.
    acceptsDeposits: false,
    use: true,
    name: 'Drying rack',
    description: 'Dries a hide, one at a time; quicker the hotter it is beside a campfire.',
    bounds: [FOOTPRINT.frame],
  },
  feeder: {
    ...MACHINE,
    name: 'Feed trough',
    description: 'Animals nearby eat what they like from it, which leaves them well fed and ready to breed.',
    bounds: [FOOTPRINT.block],
  },
  'wood-wall': {
    ...JOINED,
    name: 'Wooden wall',
    description: 'Keeps everything out. Joins up with the walls and doors beside it.',
    solid: true,
    blocksAnimals: true,
    stopsLight: true,
  },
  'wood-door': {
    ...JOINED,
    use: true,
    name: 'Wooden door',
    description: 'Opens when a player comes through it; right click to keep it open or shut. Animals only get through while it is open.',
    blocksAnimals: true,
    stopsLight: true,
  },
  'wood-floor': {
    ...JOINED,
    name: 'Wooden floor',
    description: 'Covers the ground. Anything can be put down on it; take it up with an axe once its tile is clear.',
  },
  carpenter: {
    ...MACHINE,
    name: "Carpenter's bench",
    description: 'Makes fences, walls, doors, floors, chests, beds and furniture. Pick a recipe at the side and press Craft; it works while you stay at it.',
    bounds: [FOOTPRINT.block],
  },
  pottery: {
    ...MACHINE,
    name: 'Pottery station',
    description: 'Shapes clay.',
    bounds: [FOOTPRINT.block],
  },
  kiln: {
    ...MACHINE,
    name: 'Kiln',
    description: 'Fires clay and melts metal.',
    bounds: [FOOTPRINT.block],
    light: { reach: 6.5, color: [1, 0.55, 0.26] },
  },
  bricks: {
    ...MACHINE,
    // No panel: an unfired brick is stacked on it with a right click.
    acceptsDeposits: false,
    use: true,
    name: 'Bricks',
    description: 'A stack of bricks.',
    bounds: [FOOTPRINT.small],
    hits: 'one',
  },
  mold: {
    ...MACHINE,
    // No panel: metal is poured into it, and the ingot taken out of it, with a right click. Low on the ground: nothing
    // walks into it.
    acceptsDeposits: false,
    use: true,
    solid: false,
    blocksAnimals: false,
    name: 'Ingot mold',
    description: 'An ingot mold.',
    hits: 'one',
  },
  table: {
    ...PLACED,
    name: 'Table',
    description: 'A wooden table.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.furniture],
  },
  chair: {
    ...PLACED,
    name: 'Chair',
    description: 'A wooden chair.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.small],
  },
  'low-table': {
    ...PLACED,
    name: 'Low table',
    description: 'A low wooden table.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.furniture],
  },
  'round-table': {
    ...PLACED,
    name: 'Round table',
    description: 'A round wooden table on a single post.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.furniture],
  },
  'alchemy-table': {
    ...MACHINE,
    name: 'Alchemy table',
    description: 'Blows glass, with a glass blowpipe in its tool slot: pick a recipe at the side and press Craft. It works while you stay at it.',
    bounds: [FOOTPRINT.furniture],
  },
  'skeleton-camp': {
    ...NATURAL,
    name: 'Skeleton camp',
    description:
      'The statue of death the skeletons keep, in what is left of a graveyard: they come back to it while it stands. Break it with a pickaxe to end the camp.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.plinth],
    breaks: rock((t) => t['skeleton-camp'].broken),
  },
  'goblin-camp': {
    ...NATURAL,
    name: 'Goblin camp',
    description:
      'The lean-to the goblins keep: they come back to it while it stands. Bring it down with a bronze axe (or better) to end the camp, for leather.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
    breaks: { by: 'hammer', refuse: 'needsHammer', drops: (t) => t['goblin-camp'].broken },
  },
  tomb: {
    ...NATURAL,
    name: 'Tomb',
    description: 'The tomb the mummies keep: they come back to it while it stands. Break it with a bronze pickaxe (or better) to end it, for leather.',
    solid: true,
    blocksAnimals: true,
    bounds: [FOOTPRINT.block],
    breaks: { by: 'hammer', refuse: 'needsHammer', drops: (t) => t.tomb.broken },
  },
  'stone-floor': {
    ...JOINED,
    name: 'Stone floor',
    description: 'Covers the ground with flagstones. Anything can be put down on it; take it up with a pickaxe once its tile is clear.',
  },
  // (Code 57 was the casting table, taken out of the game.)
  anvil: {
    ...MACHINE,
    name: 'Anvil',
    description: 'Works metal, with a hammer in its tool slot: pick a recipe at the side and press Craft. It works while you stay at it.',
    bounds: [FOOTPRINT.block],
  },
  pipe: {
    ...JOINED,
    name: 'Copper pipe',
    description: 'Carries water or steam between what its ends join: wells, boilers, looms. Right click it to see its network; a wrench sets each end.',
  },
  heater: {
    ...MACHINE,
    name: 'Bronze heater',
    description: 'Burns fuel twice as long as a campfire, and heats what is beside it (a boiler) and warms you.',
    bounds: [FOOTPRINT.block],
  },
  boiler: {
    ...MACHINE,
    // No slots to put things in: water is piped into it, and steam out.
    acceptsDeposits: false,
    name: 'Bronze boiler',
    description: 'Boils water piped into it into steam, with the heat of a bronze heater (or any fire) beside it. Pipe the steam out.',
    bounds: [FOOTPRINT.small],
  },
  'stone-wall': {
    ...JOINED,
    name: 'Stone wall',
    description: 'Keeps everything out. Joins up with the walls and doors beside it. Take it down with a pickaxe.',
    solid: true,
    blocksAnimals: true,
    stopsLight: true,
  },
  'brick-wall': {
    ...JOINED,
    name: 'Brick wall',
    description: 'Keeps everything out. Joins up with the walls and doors beside it. Take it down with a pickaxe.',
    solid: true,
    blocksAnimals: true,
    stopsLight: true,
  },
  'armor-stand': {
    ...MACHINE,
    name: 'Armor stand',
    description: 'Wears armour on show: put a helmet, body armour and boots on it.',
    bounds: [FOOTPRINT.small],
  },
  loom: {
    ...MACHINE,
    name: 'Mechanical loom',
    description: 'Weaves by itself on steam piped into it: pick a recipe at the side and press Craft.',
    bounds: [FOOTPRINT.block],
  },
}

const BUILDING_DEFS = Object.fromEntries(
  Object.entries(DEFS).map(([kind, def]) => [kind, { ...def, kind, code: hashInts(...[...kind].map((letter) => letter.charCodeAt(0))) }]),
) as Record<BuildingKind, BuildingDef>

// Each kind's code is its own: two alike would hash the same in a chunk's hash. (Two names hashing alike is all but
// impossible; should it happen, the game says so at start-up, and one of them needs another name.)
const KIND_BY_CODE = new Map<number, BuildingKind>()
for (const def of Object.values(BUILDING_DEFS)) {
  const other = KIND_BY_CODE.get(def.code)
  if (other) throw new Error(`Buildings ${other} and ${def.kind} hash alike: one of them needs another name.`)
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

// What keeps a camp of monsters (see the room's monsters.ts): the skeletons' tent (grown in the mountains, or put down
// from a skeleton camp made at an altar), the goblins' lean-to, the mummies' tomb. While it stands its monsters come
// back after they are killed, and its rocks with them; broken, the camp is gone.
export type CampKind = 'skeleton-camp' | 'goblin-camp' | 'tomb'
export const CAMP_KINDS: readonly CampKind[] = ['skeleton-camp', 'goblin-camp', 'tomb']
export function isCampKind(kind: string): kind is CampKind {
  return kind === 'skeleton-camp' || kind === 'goblin-camp' || kind === 'tomb'
}

// The kinds whose hits are in data/buildings.json: everything that is hit (natural or breakable) and keeps its hits
// (no `hits` of its own: see BuildingDef).
export const HP_FROM_DATA: readonly BuildingKind[] = (Object.keys(BUILDING_DEFS) as BuildingKind[]).filter(
  (kind) => (BUILDING_DEFS[kind].natural || BUILDING_DEFS[kind].breakable) && BUILDING_DEFS[kind].hits === undefined,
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

// The factory's buildings (`factory`), which are what a `build` command can make, while item spawning is on (as
// `give`): no item puts a belt or an extractor down yet, but the simulation and the server run them, ready for later.
export const FACTORY_KINDS: readonly BuildingKind[] = (Object.keys(BUILDING_DEFS) as BuildingKind[]).filter((kind) => BUILDING_DEFS[kind].factory)

export function isBuildingKind(value: unknown): value is BuildingKind {
  return typeof value === 'string' && Object.hasOwn(BUILDINGS, value)
}
