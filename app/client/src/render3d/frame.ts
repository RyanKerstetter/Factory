import type { BoatKind, BuildingKind, Direction, GolemActKind, ItemId, LichSpell, LightMap, Offering, Terrain, Wind, YoungKind } from '@factory/shared'

// Everything the world is drawn from on one frame, as plain data worked out by the game, so nothing here knows about
// the network or the simulation. Positions are in tiles.

// A building (or plant, or anything on a tile) as it is drawn: where it is and which way it faces, and what its kind is
// drawn from besides (see BuildingDetails: nothing, for most kinds).
export type BuildingView = { [K in BuildingKind]: { id: number; kind: K; x: number; y: number; dir: Direction } & BuildingDetails<K> }[BuildingKind]
export type RockGround = 'bare' | 'snowy' | 'sandy'
export type BuildingViewOf<K extends BuildingKind> = Extract<BuildingView, { kind: K }>

// What each kind is drawn from besides where it is.
export type BuildingDetails<K extends BuildingKind> = K extends YoungKind
  ? // How far a young plant has grown.
    { stage: number }
  : K extends 'rock' | 'copper-rock' | 'tin-rock'
    ? // What it lies on, which it is of: bare rock, rock with snow on it, or the desert's sandstone.
      { ground: RockGround }
    : K extends 'mushroom'
      ? // A clump of mushrooms: how many bulbs it has.
        { bulbs: number }
      : K extends 'loose'
        ? // Something stuck in the ground (a piece of flint): what it is.
          { item: ItemId }
        : K extends 'fence'
          ? // Which of its neighbours it joins up with (FENCE_N, FENCE_E, FENCE_S, FENCE_W added together), and whether an
            // animal or a boat is tied to it.
            { connect: number; tied?: boolean }
          : K extends 'gate'
            ? // The same, and whether it is open (a player is going through it).
              { connect: number; open: boolean }
            : K extends 'wood-door'
              ? // The same, and the kind of wall on each side of it along its run (west then east, or north then south; ''
                // for none), which its frame is built of.
                { connect: number; open: boolean; frame: readonly string[] }
              : K extends 'wood-wall' | 'stone-wall' | 'brick-wall' | 'pier'
                ? // Which of its neighbours it joins up with (a pier, those with a pier or land,
                  // and with them the corners between that have one too: see PIER_CORNERS).
                  { connect: number }
                : K extends 'wood-floor' | 'stone-floor'
                  ? // Which of its neighbours have a floor (or a path) too, and whether it is laid as a path.
                    { connect: number; path: boolean }
                  : K extends 'plot'
                    ? // Farmland: which of its neighbours are farmland too, how it was fertilised, and what grows in it (its crop's key: wheat, flax,
                      // frostgrass, sunflower) and how far it has got, as one of the 3D models' stages (see cropStage in
                      // game/buildings/building-views.ts), if anything does.
                      { connect: number; soil: PlotSoil; cropStage?: number; cropKind?: string }
                    : K extends 'campfire' | 'oven' | 'kiln' | 'heater'
                      ? // A fire: whether it is burning, and whether it smokes (cooking leaves).
                        { lit: boolean; smoking?: boolean }
                      : K extends 'torch'
                        ? { lit: true }
                        : K extends 'stump' | 'oak-workbench' | 'anvil' | 'carpenter' | 'pottery'
                          ? // A station: the tool in its tool slot (its item), shown stuck in it or resting on it.
                            { tool?: ItemId }
                          : K extends 'alchemy-table'
                            ? // The same, and its basin: the liquid in it (by name, '' for none), and how full it is (0 to 1).
                              { tool?: ItemId; tank?: { liquid: string; fill: number } }
                            : K extends 'barrel'
                              ? // Whether it is sealed, the liquid in it (by name, '' for none) and how full it is (0 to
                                // 1), and whether it is making compost.
                                { barrel: { sealed: boolean; liquid: string; fill: number; composting: boolean } }
                              : K extends 'rack'
                                ? // Nothing on it, a hide drying, or a dried hide waiting to be taken.
                                  { rack: 'empty' | 'drying' | 'done' }
                                : K extends 'bricks'
                                  ? // How many are in it, and whether they have fired.
                                    { bricks: { count: number; fired: boolean } }
                                  : K extends 'mold'
                                    ? // The ingot being cast in it (0 for none), and how far it has filled and hardened,
                                      // each 0 to 1.
                                      { casting: { ingot: ItemId; fill: number; harden: number } }
                                    : K extends 'feeder'
                                      ? // How full of food it is, 0 (empty) to 1 (every slot a full stack).
                                        { feed: number }
                                      : K extends 'pedestal' | 'altar'
                                        ? // What is on it, floating over it.
                                          { shown?: ItemId }
                                        : K extends 'pipe'
                                          ? // Its four ends (two bits each, by Direction: see pipes.ts), drawn where they
                                            // join something; and the kind of building each end that is an input or an
                                            // export takes from or gives to ('' for none), by Direction, which it reaches
                                            // over to.
                                            { ends: number; pipeTo: readonly string[] }
                                          : K extends 'armor-stand'
                                            ? // What it wears, head, body and feet (as ARMOR_SLOTS; 0 for nothing).
                                              { armor: readonly ItemId[] }
                                            : K extends 'loom'
                                              ? // Whether it is weaving (its recipe picked, what that takes in it, and steam
                                                // enough), which it is seen doing (see `weave` in models/machines.ts).
                                                { weaving: boolean }
                                              : unknown
// A shape painted on the ground: polygons (tiles), in a colour, filled and outlined this strongly (0 to 1). Drawn over
// everything, so a warning is never hidden, unless it lies `under` whatever stands on it (the ground split open).
export type GroundMark = { polygons: Array<Array<{ x: number; y: number }>>; color: number; fill: number; stroke: number; under?: boolean }
// The fighting, in tiles: shapes on the ground (what is about to be hit, a spell coming, the debug view's hitboxes);
// what is in flight; sparks where things were hit; and damage numbers rising off what was hurt (`age` 0 to 1 as each
// fades).
export type AttackView = {
  marks: GroundMark[]
  // The golem's laser: from the core of the golem `from` (its ID) down to the floor at x, y. Aiming (`aim` 0 to 1, how near
  // it is to firing), `power` is 0; firing, 0 to 1 as it comes up to its full `width` and dies away.
  beams: Array<{ from: number; x: number; y: number; width: number; aim: number; power: number }>
  // The air swishing behind a weapon as it swings, tracing exactly what the attack covers (`progress` 0 to 1 through
  // the swing): a sweep round the player `arc` wide from `inner` to `outer` tiles out (a swing), a straight streak
  // `outer` long and `width` wide (a jab or thrust), or a ring `outer` across, `distance` ahead (a strike or slam).
  swishes: Swish[]
  // `fall`: for an icicle, how far it has fallen, 0 (high above) to 1 (landing); `lift`: for something lobbed up and
  // over (a goblin shaman's hex), how high it is (tiles).
  shots: Array<{ id: number; item: number; x: number; y: number; angle: number; fall?: number; lift?: number }>
  sparks: Array<{ x: number; y: number; age: number; color: number }>
  numbers: Array<{ x: number; y: number; text: string; age: number; color?: string }>
  // Soft clouds (see clouds.ts): frost, poison, a blizzard's snow.
  puffs: PuffView[]
}
// A soft puff of a cloud, round and fading out to its edge, facing the screen: where it is (tiles; `height` over the
// ground), how big across (tiles), its colour, and how strong (0 to 1).
export type PuffView = { x: number; y: number; height: number; size: number; color: number; alpha: number }
// How far through a strike's swing (0 to 1) the weapon has come down from overhead to the ground in front: the rest of
// the swing it is held there, following through. (A leap's slam, once the player lands, is the same from here on.)
export const STRIKE_DOWN = 0.35
// How far through a swing (0 to 1) it has come all the way round: the rest of it, it settles back to rest. And how far
// to their right a player holds what they swing as they spin (radians).
export const SWING_ROUND = 0.75
export const SPIN_ARM = 1.1

// An animal, in tiles. `size` is how big a grown one of its kind is drawn; `leader` is where the player leading it on a
// rope is; `hurt` while it has just been hit.
export type AnimalView = {
  // How much health it has left, 0 to 1, once it has been hurt (none at full health: no bar).
  health?: number
  id: number
  kind: string
  x: number
  y: number
  size: number
  baby: boolean
  // Which way it last walked, in radians (as a player's `facing`).
  facing: number
  hovered: boolean
  hurt: boolean
  // A hostile one that is after a player (shown with a mark over it).
  angry: boolean
  // A male (drawn as such: antlers, a mane, a comb).
  male: boolean
  // One just killed, falling over: how far through it is, 0 to 1.
  dying?: number
  leader?: { x: number; y: number }
  // A scarab curling up to roll, or rolling, or a hunter drawing back to bite, `progress` 0 to 1 of the way through.
  act?: { k: 'curl' | 'roll' | 'windup'; progress: number }
  // A hunter biting (a wolf, a scarab), 0 to 1 of the way through its lunge.
  bite?: number
  // Poisoned (by a pet whose hits poison: see `poison` in pets.ts): drawn green.
  poisoned?: boolean
}

// A pet (see pets.ts), in tiles: its kind (its item's key), how big it is drawn (tiles), which way it faces, whether it
// flies (drawn up off the ground), whether it is its owner's on this page and under the mouse, and what it is doing:
// hitting what it is after, being petted, jumping in beside its owner, crouched waiting to dart in, `progress` 0 to 1
// of the way through (crouching: how long, in ms, it has crouched).
export type PetView = {
  id: number
  kind: string
  x: number
  y: number
  size: number
  facing: number
  flies: boolean
  mine: boolean
  hovered: boolean
  act?: { k: 'attack' | 'petted' | 'jump' | 'crouch'; progress: number }
}

// A bug crawling about (see bugs.ts), in tiles: its kind (its item's key), how long it is drawn, and which way it faces.
export type BugView = { id: number; kind: string; x: number; y: number; size: number; facing: number }

// A monster (see monsters.ts), in tiles: which way it faces, whether it has just been hurt or is after a player, how far
// through falling over it is if it was just killed, and what it is doing: winding up a thrust, aiming its bow, or
// casting (which spell), `progress` 0 to 1 of the way through.
export type MonsterView = {
  // How much health it has left, 0 to 1, once it has been hurt (none at full health, or a boss: no bar).
  health?: number
  id: number
  kind: string
  x: number
  y: number
  size: number
  facing: number
  hurt: boolean
  angry: boolean
  dying?: number
  // (`jab`: a mummy or a goblin winding up a plain blow, and `swipe`: the blow coming down; `hurl`: a goblin's throw
  // going, just after its windup; `smash`: a mummy's arms coming down in its slam, or the golem's both fists pounding
  // the ground for a rockfall. The golem's own (see GolemActKind), and just after it scoops gravel `flung` (its arm
  // throwing it).)
  act?: {
    k: 'swing' | 'charge' | 'dash' | 'aim' | 'cast' | 'jab' | 'throw' | 'slam' | 'hurl' | 'smash' | 'swipe' | GolemActKind | 'flung'
    progress: number
    spell?: LichSpell
  }
  // Poisoned (by a pet whose hits poison: see `poison` in pets.ts): drawn green.
  poisoned?: boolean
}

// A spike trap of the dungeon, in world tiles: the floor it covers, the wall its spikes come out of (and which way),
// and how far its spikes are up, 0 (down) to 1, and whether it is about to go off (set off, not yet up).
export type TrapView = {
  tiles: ReadonlyArray<{ x: number; y: number }>
  wall?: { tiles: ReadonlyArray<{ x: number; y: number }>; dir: { x: number; y: number } }
  up: number
  arming: boolean
}
// An item on the ground, in tiles, and how many ticks it has lain there (for its landing hop).
export type DropView = { id: number; item: ItemId; x: number; y: number; age: number }
// A player, in tiles. `facing` is which way they look, in radians: 0 is east, a quarter turn (π/2) is south. `hurt`
// while they have just been hit; `held` is the item in their hand (0 or none for nothing), `armor` what they wear (head,
// body, feet: item IDs), and `pose` what they are doing with what they hold.
export type PlayerView = {
  id: number
  name: string
  x: number
  y: number
  // Aboard a boat: which, and where on it they stand (tiles from its middle, along its own axes). Only walking about on it
  // moves their legs, not the boat carrying them.
  deck?: { boat: number; x: number; y: number }
  facing: number
  local: boolean
  hurt?: boolean
  // Just hurt, and not hurt again for a moment (see HURT_GRACE_TICKS): it flickers, and this is when it is not drawn.
  blink?: boolean
  held?: number
  armor?: readonly number[]
  pose?: PlayerPose
  // How high off the ground they are (tiles): leaping (see `liftOf` in game/combat/attacks.ts).
  lift?: number
  // Lying in a bed (see PlayerViews' `sleep`): its head the way `head` points (radians, as `facing`), how far down they
  // are (`lie`, 0 standing to 1 flat on their back), and how high its top is (tiles).
  asleep?: { head: number; lie: number; height: number }
  // Sitting in a seat (see seats.ts): facing the way it faces (radians, as `facing`), on its seat this high (tiles).
  seated?: { facing: number; height: number }
  // Their fishing line out: where its bobber, or the fish on it, is (tiles), the line's tension (0 to 1: see the `fish`
  // pose), whether a fish is on it, the way the fish is running (radians, while it is), and while it is being cast, how
  // far through (0 to 1: see CAST_WIND).
  fishing?: { x: number; y: number; tension: number; hooked: boolean; run?: number; cast?: number }
}

// How a plot of farmland was fertilised: neither, watered, or composted (one or the other: see `randomTick`).
export type PlotSoil = 'plain' | 'watered' | 'composted'

// A cast (see the `fish` pose): the share of it spent swinging the rod back over the shoulder; then it is whipped out
// in front, and the bobber flies from the rod's tip to where it lands.
export const CAST_WIND = 0.35

// How a player's arms are posed as they attack, `progress` 0 to 1 of the way through:
// - swing: swept round from one side to the other through `arc`; thrust: straight out and back; strike: raised
//   overhead and brought down in front;
// - draw: a bow drawn, the string pulled back; whirl: a sling whirled once round over the head;
// - release: a shot let go;
// - charge: a weapon raised back, being charged (the attack button held down), shaking once it is ready (`progress` 1);
// - brace: a dash being charged, crouched low and leaning in, the weapon levelled low at the side (as a skeleton
//   gathers to charge); lunge: the dash, leaning hard into it, the weapon straight out in front;
// - spin: arm out, turning round and round, `turns` times;
// - row: an oar reached out the way it is aimed, dipped in, and pulled back in towards the player;
// - aim: a crossbow raised level to the shoulder in both hands, aimed the way it will shoot;
// - leap: up in the air (see PlayerView's `lift`), the weapon raised high over the head in both hands, the legs
//   tucked up under, ready to bring it down as they land;
// - fish: a fishing rod held out over the water in both hands, pulled back the more the line's tension (`progress`: 0
//   slack, 1 about to snap).
// (`left`: a jab with the left fist, or a swing or a strike that comes from the left, across the body. `wind`: not made
// yet, but drawn back for it, 0 to 1 of the way. `body`: the whole body goes with it, a weapon's; a tool's is the arm
// alone.)
export type PlayerPose =
  | { kind: 'swing'; progress: number; arc: number; left?: boolean; wind?: number; body?: boolean }
  | { kind: 'spin'; progress: number; turns: number }
  | {
      kind: 'thrust' | 'strike' | 'draw' | 'whirl' | 'release' | 'charge' | 'brace' | 'lunge' | 'row' | 'aim' | 'leap' | 'pet'
      progress: number
      left?: boolean
      wind?: number
      body?: boolean
    }
  // (`side`: the side the line is being pulled to, -1 to 1, while it is: see `pullDirection`. `cast`: how far through
  // casting it, 0 to 1, while it is being cast.)
  | { kind: 'fish'; progress: number; side?: number; cast?: number }

// A boat (see boats.ts): its middle, in tiles; which way it is turned (radians, as a player's facing); and where the
// `rope` on its post runs to (the hand of the player leading it, or the fence it is tied to), if it is on one.
export type BoatView = { id: number; kind: BoatKind; x: number; y: number; angle: number; rope?: { x: number; y: number }; sails?: SailsView }
// A sailboat's sails: how much is up (0 to 1), how full they are (0 slack, 1 pulling their best) and how much they flap
// (0 to 1), where the boom is and which way the wind it feels streams by (radians from straight astern, over its right side when over 0: see `sailForces`), its
// rudder (-1 to 1), how far it leans over to its right (radians), and whether they are drawn see-through (for whoever is
// under them).
export type SailsView = { set: number; full: number; flapping: number; boom: number; stream: number; rudder: number; lean: number; seeThrough: boolean }

export type Swish = {
  x: number
  y: number
  angle: number
  shape: 'arc' | 'band' | 'ring'
  arc: number
  inner: number
  outer: number
  width: number
  distance: number
  progress: number
  // An arc swept from the left round to the right (looking the way it goes), not from the right.
  mirrored?: boolean
  // A band traced from its far end back in to the player (an oar's pull), not out from them.
  pull?: boolean
  // Its colour (white unless it says: a monster's is red).
  tint?: number
}
export type GhostView = { kind: BuildingKind; x: number; y: number; dir: Direction; valid: boolean }
export type OverlayView = {
  hover?: { x: number; y: number }
  // The building about to be placed, under the mouse.
  ghost?: GhostView
  // A boat about to be put down: where its middle goes (tiles), which way it points, and whether it can go there.
  boatGhost?: { kind: BoatKind; x: number; y: number; angle: number; valid: boolean }
  // Buildings asked for and not confirmed yet.
  pending: readonly GhostView[]
  // Tiles whose buildings are being taken away.
  removing: ReadonlyArray<{ x: number; y: number }>
  // The building whose inventory is open.
  selected?: { x: number; y: number }
  // What a left click would hit (bare-handed, or holding a tool).
  target?: { x: number; y: number }
  // Health bars over what has been hit: how much is left, 0 to 1, and whether it is a tall one (a tree).
  bars: ReadonlyArray<{ x: number; y: number; fraction: number; tall: boolean }>
  // A name shown over the building under the mouse (a chest's), at its tile.
  label?: { x: number; y: number; text: string }
}
// An altar's ritual under way, or just over (see altar.ts and ritual-timeline.ts): the altar's tile, how far through it
// is (0 to 1), what it took from where, and how much of its glow afterwards is left (1 down to 0; 0 while it goes on).
export type RitualView = { id: number; x: number; y: number; t: number; offerings: readonly Offering[]; glow: number }
// A player travelling by waystone (see waystones.ts and waystone-effects.ts): the stone they go from (its tile), how far
// through the charge it is (0 to 1), and where they are (tiles), if they are in view.
export type WarpView = { x: number; y: number; t: number; player?: { x: number; y: number } }
// A flash where a player went from a waystone or arrived at one (tiles), `age` 0 to 1 through it, a number to turn its
// sparks by, and the stone (its tile) whose lights glow with it.
export type WarpFlashView = { x: number; y: number; age: number; arriving: boolean; salt: number; stone?: { x: number; y: number } }
export type DebugView = {
  chunks: readonly number[]
  desynced: readonly number[]
  links: ReadonlyArray<{ from: { x: number; y: number }; to: { x: number; y: number }; remote: boolean; blocked: boolean }>
}

export type WorldFrame = {
  // The land (undefined until the world's arrives).
  terrain: Terrain | undefined
  // Whether the player has truesight: without it the far islands are under fog (see fog.ts), and nothing on them is in
  // the frame.
  fogLifted: boolean
  // The tiles with bare stone under them besides those the terrain has (see game/buildings/ore-ground.ts), by `tileKey`: the
  // same set until they change.
  oreTiles?: ReadonlySet<number>
  buildings: readonly BuildingView[]
  // The IDs of the buildings being taken away, drawn faded.
  removingIds: ReadonlySet<number>
  // How hard each plant that was just punched still sways, 1 down to 0, by ID.
  shaking: ReadonlyMap<number, number>
  // The time, in milliseconds, for anything that moves on its own.
  now: number
  // How far from the factory's last tick towards the next it is drawn, 0 to 1.
  alpha: number
  players: readonly PlayerView[]
  drops: readonly DropView[]
  animals: readonly AnimalView[]
  monsters: readonly MonsterView[]
  pets: readonly PetView[]
  // The bugs (see game/creatures/bugs.ts).
  bugs: readonly BugView[]
  traps: readonly TrapView[]
  boats: readonly BoatView[]
  // The wind over the sea (see wind.ts), and whether the player is aboard a sailboat (who sees it blow by).
  wind?: Wind
  sailing?: boolean
  attacks: AttackView
  overlay: OverlayView
  rituals: readonly RitualView[]
  warps: readonly WarpView[]
  warpFlashes: readonly WarpFlashView[]
  // How much daylight there is, 1 at noon down to 0 in the depth of the night (see daylight.ts and lighting.ts), and
  // the time of day (ticks into it; none with day and night off: the sun stands still, in the afternoon).
  daylight: number
  // How cold the air is in the frost lich's rooms where the player is, while it is fought (°C), for it to snow there.
  hallAir?: number
  time?: number
  // The light of fires and torches round the player, tile by tile (see light.ts), and which version of it (a new one
  // whenever it is worked out again).
  light?: { map: LightMap; version: number }
  debug?: DebugView
}
