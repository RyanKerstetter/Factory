import { separateBodies, type Body } from './bodies.ts'
import {
  ALTAR_RECIPES,
  altarRoomFor,
  chunkCoords,
  CHUNK_SIZE,
  getItem,
  itemByKey,
  linkFromState,
  linkToState,
  dropFromState,
  entityFromState,
  BUILDINGS,
  isBuildingKind,
  isBedKind,
  clockFrom,
  isNight,
  timeOfDay,
  type Clock,
  hashInts,
  type BuildingKind,
  type DropState,
  type Entity,
  type EntityState,
  dropToState,
  playerMaxHealth,
  PLAYER_MAX_HEALTH,
  setBonus,
  GATE_AUTO,
  FASTEST_LUNGING,
  hpOf,
  TPS,
  BORDER_HEAT_EVERY,
  BORDER_HEAT_STEP,
  HEATED_KINDS,
  heatFrom,
  firingSpeed,
  waterAt,
  withPush,
  withMachine,
  GATE_SHUT,
  isWithinReach,
  isStation,
  STATION_KINDS,
  STATION_LAYOUT,
  roomFor,
  cloneInventory,
  ARRIVAL_SPOTS,
  WARP_SLIP,
  WARP_TICKS,
  SLEEP_TICKS,
  type WaystoneInfo,
  moveBox,
  PLAYER_HALF_SIZE,
  PLAYER_MASS,
  playerOverlapsTile,
  entityToState,
  isInsideWorld,
  Rng,
  type AnimalPosition,
  type MonsterPosition,
  chunkDistance,
  NO_ITEM,
  chunkOfTile,
  chunksAround,
  chunksOfWorldEvent,
  createEntity,
  createInventory,
  DEFAULT_PLANT_GENERATION,
  DROP_ITEMS_ON_GROUND,
  DROP_LIFETIME_TICKS,
  PICKUP_DELAY_TICKS,
  PICKUP_RADIUS,
  plantsInChunk,
  flintInChunk,
  itemId,
  NATURAL_DROP_BORN,
  slowIn,
  addItems,
  type PlantGeneration,
  biomeAt,
  coldLevel,
  coldSpeedPercent,
  bodyTenths,
  ARMOR_SLOT,
  wornArmor,
  damageAfterArmor,
  driftBody,
  warmthAround,
  BODY_NORMAL,
  COLD_DAMAGE,
  COLD_DAMAGE_EVERY,
  savedTerrain,
  terrainOf,
  type Terrain,
  type TerrainSettings,
  isInDungeons,
  islandChunks,
  canGrowAt,
  graveyardBoxes,
  groundBlocks,
  dungeonSlotAt,
  dungeonKindAt,
  inventoryToWire,
  isLunchboxNumber,
  Lunchboxes,
  type Refusal,
  BUGS,
  bugOfItem,
  digTableAt,
  tileKey,
  tileOfKey,
  applyWorldEvent,
  FactoryWorld,
  HASH_INTERVAL,
  MAX_COMMAND_LEAD,
  MAX_INPUTS_PER_TICK,
  INPUT_BACKLOG_TICKS,
  MAX_PACKET_CHARS,
  MAX_QUEUED_INPUTS,
  playerInventory,
  PLAYER_SPAWN,
  PUNCH_COOLDOWN_TICKS,
  ReliableReceiver,
  ReliableSender,
  solidIn,
  stepPlayer,
  stepAboard,
  boardingRaft,
  fromRaft,
  type Aboard,
  HURT_GRACE_TICKS,
  dungeonBlocks,
  type ItemId,
  SUB,
  raftAt,
  PLAYER_REACH,
  RAFT_HALF,
  takeFromSlot,
  fencePost,
  TIE_REACH,
  removeItems,
  LEAD_BREAK,
  overlapsSolid,
  pushOf,
  withoutPush,
  SUBSCRIBE_RADIUS,
  tileOfUnits,
  UNSUBSCRIBE_RADIUS,
  type ChunkSnapshot,
  type ComboState,
  type Command,
  type Inventory,
  type IsSolid,
  type LinkResult,
  type LogMessage,
  type PlayerPosition,
  type RequestMessage,
  type StateMessage,
  type StreamEvent,
  type WorldEvent,
  tileMiddle,
  isFoggedAt,
  isFireKind,
  pipeFlow,
} from '../../../packages/shared/src/index.ts'
import { Bees, type HiveContext } from './bees.ts'
import { Animals, type Animal, type AnimalContext } from './animals.ts'
import { Combat } from './combat.ts'
import { Rafts } from './rafts.ts'
import { PositionHistory, type CreatureSet, type Creature } from './creatures.ts'
import { Dungeons, type DungeonContext } from './dungeons.ts'
import { isBee, Monsters, type Monster, type MonsterContext } from './monsters.ts'
import { Pets, type Foe, type FoeSet, type Pet, type PetContext } from './pets.ts'
import { Bugs, type Bug } from './bugs.ts'
import { drawRitual, giveDrops, handCraft, runCommand, scatterAt, type CommandContext } from './commands.ts'
import { Pipes } from './pipes.ts'
import { armorFromEffects, effectsEvent, stepEffects, type ActiveEffect } from './effects.ts'
import { itemKeys, itemRemap, remapEntity, SAVE_VERSION, type PlayerSave, type WorldSave } from './save.ts'

// How a room reaches one player. The Geckos channel in index.ts, or a pipe straight into a client in the tests.
export type PlayerTransport = {
  sendLog(message: LogMessage): void
  sendState(message: StateMessage): void
}

export type ServerPlayer = {
  readonly id: number
  readonly name: string
  readonly transport: PlayerTransport
  position: PlayerPosition
  inventory: Inventory
  // Movement inputs waiting to be played, [sequence, keys], oldest first; the last one queued and the last played.
  inputs: Array<[number, number]>
  lastQueuedInput: number
  lastPlayedInput: number
  // How many ticks running two or more inputs have been waiting (see step).
  backlog: number
  // The chunks this player's client simulates.
  readonly chunks: Set<number>
  // The log to this player, and what has been written to it on the tick being run.
  readonly log: ReliableSender<{ th?: number; ev: StreamEvent[] }>
  outbox: StreamEvent[]
  readonly requests: ReliableReceiver<RequestMessage>
  // Chunks to send again at the end of the tick, because the client's hash did not match.
  readonly resync: Set<number>
  // When each chunk was last sent again for a bad hash, so a client that keeps getting it wrong is not flooded.
  readonly lastResync: Map<number, number>
  // The last tick this player punched on.
  lastPunchTick: number
  // What this player's page has been told about each animal near it (as JSON, to see when it changes).
  readonly animalsSent: Map<number, string>
  // The same, of the monsters near it, and of the pets.
  readonly monstersSent: Map<number, string>
  readonly petsSent: Map<number, string>
  readonly bugsSent: Map<number, string>
  // The work station this player has open (0 for none): a station only works while someone is at it.
  using: number
  // The tick the player can attack again (every weapon shares it), when they started charging an attack, and their
  // health.
  attackReadyAt: number
  chargeFrom?: number
  // Where they are in their weapon's attack sequence (see `combo` in weapons.ts).
  combo?: ComboState
  health: number
  // Until when a hit does not hurt them, after one that did (see HURT_GRACE_TICKS).
  graceUntil: number
  // How far they may still be pushed (a lunge, a dash: see `withPush` in movement.ts), in units: it fills up again
  // PUSH_REFILL a second, to at most PUSH_ALLOWANCE.
  pushAllowance: number
  // How warm their body is, in °C (see cold.ts).
  body: number
  // A push that moves them over a few ticks (a knockback): units a tick, for so many more ticks.
  slide?: Slide
  // Where they slept last (the tile of a bed: a sleeping bag, a straw mat, a bed), to wake up at when knocked out.
  bed?: { x: number; y: number }
  // The hotbar slot they have picked (-1: bare hands), and what everyone was last told they hold and wear.
  holding: number
  gearSent: string
  // When they can take a potion again (see POTION_COOLDOWN_TICKS), and what they ate that is still working on them (see
  // effects.ts).
  potionReadyAt?: number
  effects?: ActiveEffect[]
  // Flying (a setting the host has: see the `fly` command), at this percent of walking speed: over and through
  // everything, nothing in their way and nothing pushing them about.
  fly?: number
  // The raft they are aboard, and where on it they stand (see rafts.ts): their position goes where the raft takes it.
  aboard?: Aboard
  // How fast the ropes they hold are pulling them along (units a tick), while they are (see the animals' `pullRopes`).
  rope?: { x: number; y: number }
  // Hand crafting (see `handCraft` in commands.ts): the recipes waiting to be made, how many ticks have gone into the
  // first, and whether their inventory is open (which it only goes on while).
  crafting?: number[]
  craftingTicks?: number
  handOpen?: boolean
  // Travelling between two waystones (see `stepWarps`): from and to which, and the tick it started.
  warp?: { from: number; to: number; at: number }
  // Where they were when it started, to call it off if they are knocked away.
  warpFrom?: PlayerPosition
  // Whether they have eaten a truesight flesh: the fog over the far islands is lifted for them (without it they cannot
  // set foot there: see `solidFor`). It also gives them more health for good (see `playerMaxHealth`).
  truesight?: boolean
  // Until when they go through creatures, dashing (see combat.ts and `separateBodies`).
  dashingUntil?: number
  // Until when (that tick included) nothing hurts them: leaping, rushing or dashing (see combat.ts and `hurtPlayer`).
  invulnerableUntil?: number
  // The most health they could have on the last tick (see `playerMaxHealth`).
  mostHealth?: number
  // What they were last told of the network of the pipe they have open (see `sendPipeInfo`), as text to compare with.
  pipeSent?: string
}

// How far a player may push themselves (lunging, dashing) in a while, in units (more than a knife's dash, and a lunge
// at every attack), so a page cannot send pushes to fly about.
export const PUSH_ALLOWANCE = 5 * SUB
// An attack waits for the input it was made at (its `at`) to be played, but no longer than this many ticks past its own
// tick (an input lost for good, or a page sending nonsense).
const ATTACK_INPUT_WAIT_TICKS = 10
// How near a player a raft is told to their page, in units.
const RAFTS_SENT_WITHIN = 48 * SUB
// Units a second: at least as fast as lunge after lunge pushes (a lunging attack is ready again once its lunge is over:
// see FASTEST_LUNGING).
export const PUSH_REFILL = Math.max(3 * SUB, FASTEST_LUNGING)

// A push spread over a few ticks, so a knockback is quick but smooth rather than a jump.
export type Slide = { vx: number; vy: number; ticks: number }
// How many ticks a knockback takes.
const KNOCKBACK_TICKS = 5

type QueuedCommand = { tick: number; playerId: number; seq: number; command: Command; late: boolean }

export type GameRoomOptions = {
  // Keep a copy of each chunk at the ticks its hash is sent, so a client that disagrees can be shown the server's
  // copy to compare with (development only: it costs a snapshot per chunk per HASH_INTERVAL).
  keepDumps?: boolean
  // Grow trees and bushes: on the islands when the world is made, and in any other chunk the first time a player comes
  // near it (on unless turned off; the factory's tests turn it off so their buildings have the ground to themselves).
  plants?: boolean
  // How much grows, where it differs from DEFAULT_PLANT_GENERATION.
  plantGeneration?: Partial<PlantGeneration>
  // How big the world is and how ragged its coasts are (DEFAULT_TERRAIN where not given; see terrain.ts).
  terrain?: Partial<TerrainSettings>
  // Whether what a punch knocks loose lands on the ground to be picked up (DROP_ITEMS_ON_GROUND unless given), or goes
  // straight into the puncher's inventory.
  dropsOnGround?: boolean
  // The world's name, as the menu shows it.
  name?: string
  // Whether animals spawn, wander and breed (on wherever plants grow, unless given), and whether wild herds turn up by
  // themselves (on unless turned off, for tests that put their own animals down).
  animals?: boolean
  wildAnimals?: boolean
  // Whether both islands are grown whole (and stocked with animals) when the world is made (on unless turned off; off,
  // only the chunks players come near are grown, as they come).
  wholeWorld?: boolean
}

// Animals are run only in chunks within ACTIVE_RADIUS chunks of a player (more than a page is shown, so none is seen
// standing still), or where something has been built (see `builtChunks`, worked out every BUILT_EVERY ticks).
const ACTIVE_RADIUS = SUBSCRIBE_RADIUS + 1
const BUILT_EVERY = 2 * TPS
// The kinds a player puts down (not trees, rocks and the like), for `builtChunks`.
const BUILT_KINDS = (Object.keys(BUILDINGS) as BuildingKind[]).filter((kind) => !BUILDINGS[kind].natural)
// How many entities, links and items on the ground go in one part of a chunk snapshot, so no part is too long to send.
const SNAPSHOT_ENTITIES_PER_PART = 50
const SNAPSHOT_LINKS_PER_PART = 200
const SNAPSHOT_DROPS_PER_PART = 200
// Anything that has been hit (a building, a tree, a bush, a rock) heals, once it has gone HEAL_DELAY_TICKS without being hit: a point of
// hp every HEAL_EVERY_TICKS, back to whole (when its health bar goes away).
const HEAL_DELAY_TICKS = 6 * TPS
const HEAL_EVERY_TICKS = 10
// Grass spreads: every GRASS_SPREAD_TICKS, each chunk someone is near grows a tuft beside one it has (or, with none,
// anywhere in it), up to GRASS_MAX_PER_CHUNK tufts. Animals graze it away; this brings it back.
// Berry bushes come back too, slowly, so a world can never run out of them: every BERRY_SPREAD_TICKS, each chunk
// someone is near (with fewer than BERRY_MAX_PER_CHUNK bushes) grows a berry sprout beside a bush it has, in a patch of
// fewer than BERRY_PATCH_MAX; or, with none, somewhere in it. The sprout grows into a bush over its random ticks.
// Neither grows within WILD_KEEP_CLEAR tiles of anything a player has put down (or in the spawn's clearing, or where
// its biome does not grow it), so farms and bases are not overgrown, unless it spreads from one already there: one a
// player planted (a grass seed in a pen, berries by a base), or that was there first. Both go on in chunks a player
// has built in while nobody is near (see `builtChunks`), so a pen's grass grows back while its farmer is away.
const GRASS_SPREAD_TICKS = 15 * TPS
const GRASS_MAX_PER_CHUNK = 40
// A patch of grass (tufts touching, corners too) stops spreading once it is this big.
const GRASS_PATCH_MAX = 15
const BERRY_SPREAD_TICKS = 60 * TPS
const BERRY_MAX_PER_CHUNK = 12
const BERRY_PATCH_MAX = 5
const WILD_KEEP_CLEAR = 4
// Clay dug up on a river bank, and the desert's sand, comes back on the same spot, slowly: its REGROW_TICKS after it is
// found gone (looked for every REGROW_CHECK_TICKS, wherever the seed grew it, near anyone or not), once nothing stands
// on the spot. (When it went is not saved: after the world is loaded, what is gone comes back that long after.)
const REGROW_TICKS: Readonly<Partial<Record<BuildingKind, number>>> = { clay: 10 * 60 * TPS, sand: 10 * 60 * TPS }
const REGROW_CHECK_TICKS = 5 * TPS
const NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1],
]
// How many of each chunk's dumps are kept.
const DUMPS_KEPT = 4
// The fewest ticks between two resyncs of the same chunk for the same client.
const RESYNC_COOLDOWN = HASH_INTERVAL
// How often a player with a pipe open is told what its network holds (if that has changed), in ticks.
const PIPE_INFO_EVERY = 10

// One game: its world, its players, and the tick that moves them on.
//
// Each tick (see `step`):
//   1. every player's movement inputs are played, and what happens to players by itself (the cold, the dungeon's door,
//      knockbacks, picking things up);
//   2. the commands due on this tick run, in order of (tick, player, sequence), and what they change is logged;
//   3. the animals and monsters, what is in flight, and what grows and heals by itself;
//   4. phase A: every chunk moves its own buildings on;
//   5. phase B: the links move items between buildings; a result is logged to each client that simulates exactly
//      one end of the link (one that simulates both works it out itself); then the pipes' networks move liquids, each
//      bucket into or out of a building logged to the clients that simulate it;
//   6. phase C: chunk hashes are sent, clients start and stop simulating chunks as they move, and each client gets
//      its batch of the log for the tick, and where everyone is.
export class GameRoom {
  readonly world = new FactoryWorld()
  tick = 0
  // When the room last had no players, for closing rooms nobody uses.
  emptySince: number | undefined = Date.now()
  private nextEntity = 1
  private nextLink = 1
  private nextPlayer = 1
  private readonly players = new Map<number, ServerPlayer>()
  private commands: QueuedCommand[] = []
  private readonly subscribers = new Map<number, Set<ServerPlayer>>()
  private readonly dumps = new Map<number, Array<{ tick: number; snapshot: ChunkSnapshot }>>()
  private readonly keepDumps: boolean
  private readonly plants: boolean
  private readonly plantGeneration: PlantGeneration
  // The land: the biomes, the sea, and how cold it is where.
  readonly terrain: Terrain
  private readonly dropsOnGround: boolean
  private nextDrop = 1
  // The buildings that have been hit and not healed yet, and the tick each was last hit; and whether the hp being set
  // is healing (which is not a hit).
  private readonly hurt = new Map<number, number>()
  private healing = false
  // The work stations that have been started, to stop when nobody is at them.
  private readonly working = new Set<number>()
  // The tools pressing Craft put into a work station from a player's things, by station: whose, and what. Each goes back
  // to that player when they leave the station (see `returnLentTools`).
  private readonly lentTools = new Map<number, { player: number; item: ItemId }>()
  // Every waystone, as the pages are told of them, worked out again when one changes (see FactoryWorld.changesOf); and
  // what they were last sent.
  private waystones: { changes: number; list: WaystoneInfo[] } | undefined
  private waystonesSent = { changes: -1, key: '' }
  // Where the seed grew clay and sand in each chunk, and since when each spot of it has been bare (by `tileKey`: see
  // `regrowSpots`).
  private readonly regrowable = new Map<number, Array<{ x: number; y: number; kind: BuildingKind }>>()
  private readonly regrowGone = new Map<number, number>()
  // The ritual each altar did last, to do again (see `repeatRituals`).
  private readonly rituals = new Map<number, { index: number; done: boolean }>()
  // The animals, run here only (see animals.ts), if this game has them.
  readonly animals: Animals | undefined
  // Attacks, and the arrows, stones and spears in flight.
  readonly combat: Combat
  // The monsters (see monsters.ts): the skeletons' and goblins' camps, the dungeon's guards and boss, and the bees out of
  // their hives.
  readonly monsters: Monsters | undefined
  // The players' pets (see pets.ts).
  readonly pets = new Pets()
  // The bugs a spade turns up (see bugs.ts), and the tiles dug up (by `tileKey`): only how they look.
  readonly bugs: Bugs
  private readonly dug = new Set<number>()
  // When each tile was last turned with a spade (by `tileKey`): not again for BUGS.spadeCooldown ticks.
  private readonly turnedAt = new Map<number, number>()
  // The bees' colonies (see bees.ts).
  readonly bees: Bees | undefined
  // The copies of the dungeon players are in (see dungeons.ts).
  readonly dungeons: Dungeons
  // The rafts on the water (see rafts.ts).
  readonly rafts: Rafts
  // The pipes' networks (see pipes.ts), which the server alone runs.
  readonly pipes = new Pipes()
  // Random numbers for what the room does by itself (grass spreading).
  private readonly rng: Rng
  // What slows players down (bushes).
  private readonly slow = slowIn(this.world)
  // The chunks whose plants have been grown, and the block of IDs each chunk's plants and flint were given.
  private readonly grown = new Set<number>()
  // The chunks with something built in them, and when that was worked out (see `builtChunks`).
  private built: { at: number; chunks: ReadonlySet<number> } | undefined
  private readonly generated = new Map<number, { entity: number; plants: number; drop: number; flint: number }>()
  // What the seed grows in each chunk (see `generatedIn`), worked out once (it never changes: the seed and the rates are
  // the world's), and, for saving, each thing it grew as saved, by its ID (`pristine`): so a save only compares, and
  // does not grow every chunk again.
  private readonly growth = new Map<number, ReturnType<typeof generatedIn>>()
  private readonly pristine = new Map<number, { entities: Map<number, string>; drops: Map<number, string> }>()
  // What loading a save had to say (a chunk grown differently than when it was saved), for the server's log.
  readonly loadWarnings: string[] = []
  // What players cannot walk into.
  private readonly solid = solidIn(this.world, () => this.terrain)
  // The world's name.
  readonly name: string
  // Everyone who has played here and is not here now, by name (lower case): where they were and what they had, for
  // when they come back.
  private readonly savedPlayers = new Map<string, PlayerSave>()
  // The host: the first player to join the game (whoever made it), who can change its settings. And whether players
  // can hurt each other (on unless the host turns it off), and whether every player can take any item out of nothing,
  // for testing (off unless the host turns it on: the `give` command).
  private host: string | undefined
  private pvp = true
  private itemSpawning = false
  // Day and night (see daylight.ts): whether there is any (on unless the host turns it off: then it is always day), and
  // the clock, which starts in the morning (how fast it runs, for testing, is never saved).
  private dayNight = true
  private clock: Clock = { time: 0, at: 0, speed: 1 }
  // Items on the ground only one player can pick up (by drop ID: that player's name, lower case), what the frost lich
  // leaves each who fought it. They never go away by themselves. And every player's name by the IDs they have had, so
  // one who has left can still be given one.
  private readonly bound = new Map<number, string>()
  private readonly namesById = new Map<number, string>()
  // What is in every lunchbox in the world that holds something (see lunchbox.ts).
  private lunchboxes = new Lunchboxes()
  // Where every player was over the last few ticks, so an attack is judged against where its player saw the others
  // (as for creatures: see creatures.ts).
  private readonly playersPast = new PositionHistory()

  constructor(readonly code: string, readonly seed: number, options: GameRoomOptions = {}) {
    this.name = options.name ?? code
    this.keepDumps = options.keepDumps ?? false
    this.plants = options.plants ?? true
    this.plantGeneration = { ...DEFAULT_PLANT_GENERATION, ...options.plantGeneration }
    this.terrain = terrainOf(seed, options.terrain)
    this.dropsOnGround = options.dropsOnGround ?? DROP_ITEMS_ON_GROUND
    this.animals = (options.animals ?? this.plants) ? new Animals(seed, options.wildAnimals ?? true) : undefined
    this.monsters = (options.animals ?? this.plants) ? new Monsters(seed, options.wildAnimals ?? true) : undefined
    this.bees = this.monsters ? new Bees(this.monsters, seed) : undefined
    this.rng = new Rng((seed ^ 0x6a55) >>> 0)
    this.dungeons = new Dungeons(seed)
    this.rafts = new Rafts(this.terrain)
    this.bugs = new Bugs(seed)
    this.combat = new Combat(this.world, [this.animals, this.monsters, this.bugs].filter((set) => set !== undefined), {
      near: (point, reach, seen, except) => this.playersNear(point, reach, seen, except),
      hurt: (id, damage, from, knockback) => this.hurtPlayer(id, damage, from, knockback),
      position: (id) => this.players.get(id)?.position,
      // What a player hurts, a neutral pet of theirs goes for (see pets.ts).
      struck: (id, creatures, creature) => {
        const set = creatures === this.animals ? 'animals' : creatures === this.monsters ? 'monsters' : undefined
        if (set) this.pets.struck(id, set, creature, this.tick + 1)
      },
      // A set that heals its wearer for every hurt they do (see armor-sets.ts).
      dealt: (id) => {
        const player = this.players.get(id)
        const heal = player ? setBonus(player.inventory).healOnHit : 0
        if (player && heal > 0) player.health = Math.min(playerMaxHealth(player.inventory, player.truesight), player.health + heal)
      },
      everyone: (point, reach) =>
        [...this.players.values()]
          .filter((player) => Math.hypot(player.position.x - point.x, player.position.y - point.y) <= reach + PLAYER_HALF_SIZE)
          .map((player) => ({ id: player.id, x: player.position.x, y: player.position.y })),
    })
    if (options.wholeWorld ?? true) this.growIslands(true)
  }

  get playerCount(): number {
    return this.players.size
  }

  get playerNames(): string[] {
    return [...this.players.values()].map((player) => player.name)
  }

  // Whether someone of that name (in any case) is in the game now: two players cannot share a name, since a name is
  // what links a player to what they had (see `join`).
  hasPlayerNamed(name: string): boolean {
    const key = name.toLowerCase()
    return [...this.players.values()].some((player) => player.name.toLowerCase() === key)
  }

  // ---- players

  join(name: string, transport: PlayerTransport): ServerPlayer {
    const player: ServerPlayer = {
      id: this.nextPlayer++,
      name,
      transport,
      position: { ...PLAYER_SPAWN },
      inventory: playerInventory(),
      inputs: [],
      lastQueuedInput: 0,
      lastPlayedInput: 0,
      backlog: 0,
      chunks: new Set(),
      log: new ReliableSender((message) => transport.sendLog(message)),
      outbox: [],
      requests: new ReliableReceiver(),
      resync: new Set(),
      lastResync: new Map(),
      lastPunchTick: -PUNCH_COOLDOWN_TICKS,
      animalsSent: new Map(),
      monstersSent: new Map(),
      petsSent: new Map(),
      bugsSent: new Map(),
      using: 0,
      attackReadyAt: 0,
      graceUntil: 0,
      pushAllowance: PUSH_ALLOWANCE,
      health: PLAYER_MAX_HEALTH,
      body: BODY_NORMAL,
      holding: 0,
      gearSent: '',
    }
    // Someone who has played here before comes back where they were, with what they had.
    const saved = this.savedPlayers.get(name.toLowerCase())
    if (saved) {
      this.savedPlayers.delete(name.toLowerCase())
      player.position = { x: saved.x, y: saved.y }
      if (saved.bed) player.bed = { x: saved.bed[0], y: saved.bed[1] }
      // Back on the raft they were aboard, where it is now. If it is gone (or where they were is somewhere nobody can
      // stand: the sea, rock), they wake at their bed, or the spawn, rather than stuck out there.
      const raft = saved.aboard ? this.rafts.get(saved.aboard[0]) : undefined
      if (saved.aboard && raft) {
        player.aboard = { raft: raft.id, x: saved.aboard[1], y: saved.aboard[2] }
        player.position = fromRaft(raft, player.aboard)
      } else if (saved.aboard || groundBlocks(this.terrain, tileOfUnits(saved.x), tileOfUnits(saved.y))) {
        player.position = this.wakingPlace(player)
      }
      saved.inventory.forEach((slot, i) => {
        const item = slot ? itemByKey(slot[0]) : undefined
        if (item && i < player.inventory.slots.length) Object.assign(player.inventory.slots[i], { item: item.id, count: slot![1] })
      })
      if (saved.truesight) player.truesight = true
      const most = playerMaxHealth(player.inventory, player.truesight)
      player.health = saved.health > 0 ? Math.min(saved.health, most) : most
    }
    this.players.set(player.id, player)
    this.namesById.set(player.id, name.toLowerCase())
    // What everyone already here holds and wears (theirs goes to everyone on the next tick).
    for (const other of this.players.values()) if (other !== player) player.outbox.push({ k: 'gear', id: other.id, ...gearOf(other) })
    this.host ??= name
    this.emptySince = undefined
    // The client starts on the tick that has just been run: the chunks it is sent are as they are at its end.
    player.outbox.push({
      k: 'welcome',
      tick: this.tick,
      playerId: player.id,
      seed: this.seed,
      code: this.code,
      name: this.name,
      terrain: this.terrain.settings,
    })
    player.outbox.push(this.inventoryEvent(player.inventory, this.tick))
    player.outbox.push({ k: 'waystones', list: this.waystoneList() })
    if (this.dug.size > 0) player.outbox.push({ k: 'dug', tiles: [...this.dug].map((key) => { const tile = tileOfKey(key); return [tile.x, tile.y] as [number, number] }), on: true })
    if (player.truesight) player.outbox.push({ k: 'sight' })
    this.updateChunks(player, this.tick)
    this.sendRoster()
    this.sendRoom()
    this.flush(player, this.tick)
    return player
  }

  leave(player: ServerPlayer): void {
    if (!this.players.delete(player.id)) return
    // What this changes in the world, between two ticks, the pages do at the start of the next one (they may have
    // simulated the last one already, and would never do it).
    const next = this.tick + 1
    // The tools Craft lent from their things come back with them; a warp they were on is called off.
    this.returnLentTools([...this.players.values()], next, player)
    if (player.warp) this.endWarp(player, false)
    // Animals and rafts they were leading are let go, the ropes back in their things (or at their feet, with no room).
    for (const led of [...(this.animals?.list() ?? []), ...this.rafts.list()]) {
      if (led.leader !== player.id) continue
      led.leader = 0
      if (addItems(player.inventory, itemId('rope'), 1) > 0) continue
      scatterAt({ seed: this.seed, tick: next, emit: (event) => this.logWorldEvent(event, next) }, this.dropping(), player.position, led.id, itemId('rope'), 1)
    }
    this.savedPlayers.set(player.name.toLowerCase(), playerSave(player, this.terrain))
    for (const chunk of player.chunks) this.subscribersOf(chunk).delete(player)
    player.chunks.clear()
    this.commands = this.commands.filter((queued) => queued.playerId !== player.id)
    if (this.players.size === 0) this.emptySince = Date.now()
    this.sendRoster()
    for (const other of this.players.values()) this.flush(other, this.tick)
  }

  // A request off the wire. Returns the answer to send back: the last request the room has everything up to.
  receiveRequest(player: ServerPlayer, message: RequestMessage): number {
    for (const { s, r } of player.requests.receive(message)) {
      if (r.k === 'bad') {
        player.outbox.push({ k: 'result', tick: this.tick + 1, seq: s, ok: false, why: 'invalid' })
      } else if (r.k === 'cmd') {
        // A command that arrives after its tick runs on the next one. One stamped too far ahead is turned down.
        const next = this.tick + 1
        const late = r.tick > this.tick + MAX_COMMAND_LEAD
        this.commands.push({ tick: late ? next : Math.max(next, r.tick), playerId: player.id, seq: s, command: r.c, late })
      } else if (player.chunks.has(r.chunk)) {
        const last = player.lastResync.get(r.chunk)
        if (last === undefined || this.tick - last >= RESYNC_COOLDOWN) {
          player.lastResync.set(r.chunk, this.tick)
          this.resendChunk(player, r.chunk)
          if (this.keepDumps) {
            const dump = this.dumps.get(r.chunk)?.find((entry) => entry.tick === r.tick)?.snapshot ?? null
            player.outbox.push({ k: 'dump', tick: this.tick + 1, chunk: r.chunk, at: r.tick, dump })
          }
        }
      }
    }
    return player.requests.acknowledged
  }

  // Sends a chunk the player simulates again, as it is at the end of the next tick, in place of the player's copy.
  resendChunk(player: ServerPlayer, chunk: number): void {
    if (player.chunks.has(chunk)) player.resync.add(chunk)
  }

  receiveInputs(player: ServerPlayer, inputs: ReadonlyArray<[number, number]>): void {
    for (const [seq, keys] of inputs) {
      if (seq <= player.lastQueuedInput) continue
      player.inputs.push([seq, keys])
      player.lastQueuedInput = seq
    }
    if (player.inputs.length > MAX_QUEUED_INPUTS) player.inputs.splice(0, player.inputs.length - MAX_QUEUED_INPUTS)
  }

  receiveLogAck(player: ServerPlayer, seq: number): void {
    player.log.acknowledge(seq)
  }

  // Sends again whatever log messages have not been answered in time.
  resend(now = performance.now()): void {
    for (const player of this.players.values()) player.log.resend(now)
  }

  // ---- the tick

  step(): void {
    const tick = this.tick + 1
    const players = [...this.players.values()]

    // 1. Movement: an input a tick. Inputs that have queued up (two or more waiting, INPUT_BACKLOG_TICKS ticks running,
    // or a pile of them at once) are caught up on, MAX_INPUTS_PER_TICK a tick, so the server does not keep a player a
    // few ticks behind where they are (which would hold up everything they walk into, like picking things up); a
    // single burst off the network is not. A player whose body is freezing is slowed (their page slows them alike, by
    // the body temperature it is sent).
    for (const player of players) {
      player.backlog = player.inputs.length >= 2 ? player.backlog + 1 : 0
      const catchUp = player.inputs.length > 3 || player.backlog >= INPUT_BACKLOG_TICKS
      if (catchUp) player.backlog = 0
      const plays = Math.min(player.inputs.length, catchUp ? MAX_INPUTS_PER_TICK : 1)
      const speed = coldSpeedPercent(bodyTenths(player.body))
      for (let i = 0; i < plays; i++) {
        // An attack made at an input already played waits to be made before any later input is: the step forward it
        // takes the player comes after it (see `attackWaiting`).
        if (this.attackWaiting(player, tick)) break
        const [seq, sent] = player.inputs.shift()!
        // A push beyond what the player may still push themselves is not played.
        const push = pushOf(sent)
        player.pushAllowance = Math.min(PUSH_ALLOWANCE, player.pushAllowance + Math.round(PUSH_REFILL / TPS))
        const keys = push && push.length > player.pushAllowance ? withoutPush(sent) : sent
        if (push && keys === sent) player.pushAllowance -= push.length
        this.movePlayer(player, player.warp ? 0 : keys, speed)
        player.lastPlayedInput = seq
      }
    }

    // 1-. The rafts drift and turn, and are pulled on their ropes, carrying whoever is aboard.
    this.rafts.step(this.isWater)
    this.towRafts(tick)
    this.carryAboard(players)

    // 1-. Hand crafting goes on, for a player with their inventory open: what is being made by hand is made once its
    // time is up (and, if what it needs is gone by then, the rest is let go).
    for (const player of players) {
      if (!player.crafting || player.crafting.length === 0) continue
      const before = this.inventoryKey(player.inventory)
      handCraft(player)
      if (this.inventoryKey(player.inventory) !== before) player.outbox.push(this.inventoryEvent(player.inventory, tick))
    }

    // 1a. Bodies warm and cool towards the air round them (or a campfire); one in deadly cold loses health.
    for (const player of players) {
      const hall = this.dungeons.airAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
      player.body = driftBody(player.body, warmthAround(this.terrain, this.world, player.position, wornArmor(player.inventory).warmth, hall).target)
    }
    if (tick % COLD_DAMAGE_EVERY === 0) {
      for (const player of players) if (coldLevel(player.body) === 'deadly') this.hurtPlayer(player.id, COLD_DAMAGE, player.position, 0, true)
    }
    // What they ate works on them: food healing them over a while, poison hurting them (through any armour), and what
    // has run out wears off (their page is told).
    for (const player of players) {
      const heal = (amount: number): void => {
        player.health = Math.min(playerMaxHealth(player.inventory, player.truesight), player.health + amount)
      }
      const hurt = (amount: number): void => this.hurtPlayer(player.id, amount, player.position, 0, true, true)
      if (stepEffects(player, tick, heal, hurt)) player.outbox.push(effectsEvent(player, tick))
    }

    // 1b. Players step into and out of the dungeon (see dungeons.ts).
    this.dungeons.step(this.dungeonContext(tick), players)

    // 1c. Knockbacks carry players on, a little each tick.
    for (const player of players) {
      const slide = player.slide
      if (!slide) continue
      // Aboard a raft, they are knocked about its deck (never off it).
      if (player.aboard) this.movePlayer(player, withPush(0, Math.atan2(slide.vy, slide.vx), Math.hypot(slide.vx, slide.vy)), 100)
      else player.position = moveBox(player.position, slide.vx, slide.vy, PLAYER_HALF_SIZE, this.solidFor(player))
      if (--slide.ticks <= 0) player.slide = undefined
    }

    // 1d. Players pick up what they walk over, and what has lain too long is gone.
    for (const player of players) this.pickUp(player, tick)
    if (tick % HASH_INTERVAL === 0) {
      for (const drop of this.world.allDrops()) {
        if (drop.born !== NATURAL_DROP_BORN && tick - drop.born > DROP_LIFETIME_TICKS && !this.bound.has(drop.id)) this.logWorldEvent({ t: 'drop-', id: drop.id }, tick)
      }
      for (const id of [...this.bound.keys()]) if (!this.world.drop(id)) this.bound.delete(id)
    }
    // Never more health than they can have, once they can have less (armour that gave more taken off).
    for (const player of players) {
      const most = playerMaxHealth(player.inventory, player.truesight)
      if (player.mostHealth !== undefined && most < player.mostHealth) player.health = Math.min(player.health, most)
      player.mostHealth = most
    }

    // 2. Commands. An attack made at an input (its `at`) waits until that input has been played (see `inputReached`).
    const ready = (queued: QueuedCommand): boolean => queued.tick <= tick && this.inputReached(queued, tick)
    const due = this.commands.filter(ready)
    this.commands = this.commands.filter((queued) => !ready(queued))
    due.sort((a, b) => a.tick - b.tick || a.playerId - b.playerId || a.seq - b.seq)
    for (const queued of due) this.run(queued, tick)

    // 3. The animals and monsters, and what is in flight; grass and bushes grow back; heat reaches over chunk edges; what
    // was hit heals; work stations nobody is at stop; a shut gate a player walks over goes back to opening by itself.
    // What they change is logged like a command's.
    const animalContext = this.animalContext(tick)
    const monsterContext = this.monsterContext(tick)
    this.animals?.step(animalContext)
    this.monsters?.step(monsterContext)
    this.bees?.step(this.hiveContext(tick))
    // Nobody stands on anybody: players, animals and monsters that overlap are pushed apart (see bodies.ts).
    this.separateBodies(players, animalContext, monsterContext)
    // What is working on the creatures (a pet's poison: through any armour; what it kills drops what it drops on
    // the ground); and the pets follow their owners and fight for them.
    this.stepCreatureEffects(tick)
    this.pets.step(this.petContext(tick))
    this.bugs.step({ tick, blocked: (x, y) => this.solid(x, y) !== false || waterAt(this.terrain, x, y) })
    this.animals?.remember(tick)
    this.monsters?.remember(tick)
    this.pets.remember(tick)
    this.bugs.remember(tick)
    // What comes down in water (an arrow over the sea) sinks, and is gone.
    const dropAt = (item: ItemId, count: number, x: number, y: number): void => {
      if (waterAt(this.terrain, tileOfUnits(x), tileOfUnits(y))) return
      this.logWorldEvent({ t: 'drop+', d: dropToState({ id: this.nextDrop++, item, count, x, y, born: tick }) }, tick)
    }
    this.combat.step({
      tick,
      emit: (event) => this.logWorldEvent(event, tick),
      dropAt,
      // What something shot dead drops lands on the ground, whatever the game does with what players knock loose.
      dummyHit: (id, amount) => this.dummyHit(id, amount),
      dropRound: (middle, salt, drops) => giveDrops({ ...this.commandContext(tick), drops: this.dropping() }, middle, salt, drops),
      // A thrown spear stands stuck in the ground, on a tile with nothing else on it (else it lies there; in water it is
      // lost).
      stick: (item, x, y) => {
        const tx = tileOfUnits(x)
        const ty = tileOfUnits(y)
        const free = this.grown.has(chunkOfTile(tx, ty)) && !this.world.entityAt(tx, ty) && !this.world.floorAt(tx, ty) && !waterAt(this.terrain, tx, ty) && !dungeonBlocks(tx, ty)
        if (free) this.logWorldEvent({ t: 'add', e: entityToState(createEntity(this.nextEntity++, 'loose', tx, ty, 0, item)) }, tick)
        else dropAt(item, 1, x, y)
      },
      asPlayer: (id) => {
        const player = this.players.get(id)
        return player ? this.commandContext(tick, player) : undefined
      },
    })
    this.spreadGrass(tick)
    this.spreadBorderHeat(tick)
    this.heal(tick)
    this.stopUnattendedStations(players, tick)
    this.returnLentTools(players, tick)
    this.stepWarps(players, tick)
    this.repeatRituals(tick)
    this.sendWaystones()
    this.resetGates(players, tick)

    // 4. Phase A.
    this.world.stepInterior(tick, this.seed)

    // 5. Phase B: the links, then the pipes' networks (see pipes.ts).
    const results: LinkResult[] = []
    this.world.exchange(undefined, results)
    for (const result of results) this.logLinkResult(result, tick)
    this.pipes.step({ world: this.world, tick, flow: (id, liquid, delta) => this.logPipeFlow(id, liquid, delta, tick) })

    this.tick = tick
    // Where everyone is now, for attacks judged against where they were seen.
    this.playersPast.remember(tick, players.map((player) => ({ id: player.id, ...player.position })))

    // Whoever is aboard a raft is where it has them (nothing but walking moves them on it).
    this.carryAboard(players)

    // 6. Phase C.
    for (const chunk of this.world.chunkIds) {
      if ((tick + chunk) % HASH_INTERVAL !== 0) continue
      const subscribers = this.subscribers.get(chunk)
      if (!subscribers || subscribers.size === 0) continue
      const hash = this.world.hashChunk(chunk)
      for (const player of subscribers) player.outbox.push({ k: 'hash', tick, chunk, hash })
      if (this.keepDumps) {
        const kept = this.dumps.get(chunk) ?? []
        kept.push({ tick, snapshot: this.world.snapshotChunk(chunk) })
        this.dumps.set(chunk, kept.slice(-DUMPS_KEPT))
      }
    }
    const animalPositions = new Map<number, AnimalPosition[]>()
    const monsterPositions = new Map<number, MonsterPosition[]>()
    // What each creature near anyone is, worked out once this tick however many players are near it.
    const animals = this.animals
    const monsters = this.monsters
    const animalNews = newsOf((animal: Animal) => animals!.info(animal), (info) => ({ k: 'animal', a: info }))
    const monsterNews = newsOf((monster: Monster) => monsters!.info(monster), (info) => ({ k: 'monster', m: info }))
    const petPositions = new Map<number, Array<[number, number, number]>>()
    const petNews = newsOf((pet: Pet) => this.pets.info(pet), (info) => ({ k: 'pet', p: info }))
    const bugPositions = new Map<number, Array<[number, number, number]>>()
    const bugNews = newsOf((bug: Bug) => this.bugs.info(bug), (info) => ({ k: 'bug', b: info }))
    for (const player of players) {
      this.updateChunks(player, tick)
      this.sendPipeInfo(player, tick)
      animalPositions.set(player.id, this.syncNear(player, animals, player.animalsSent, animalNews, (id, died) => ({ k: 'animal-', id, ...(died !== undefined ? { died } : {}), ...(animals?.killedByPoison(id) ? { poison: true } : {}) })))
      monsterPositions.set(player.id, this.syncNear(player, monsters, player.monstersSent, monsterNews, (id, died) => ({ k: 'monster-', id, ...(died !== undefined ? { died } : {}), ...(monsters?.killedByPoison(id) ? { poison: true } : {}) })))
      petPositions.set(player.id, this.syncNear(player, this.pets, player.petsSent, petNews, (id) => ({ k: 'pet-', id })))
      bugPositions.set(player.id, this.syncNear(player, this.bugs, player.bugsSent, bugNews, (id) => ({ k: 'bug-', id })))
      this.flush(player, tick)
    }
    this.animals?.forgetKills()
    this.monsters?.forgetKills()
    this.sendGear(players)
    const positions: Array<[number, number, number]> = players.map((player) => [player.id, player.position.x, player.position.y])
    const aboard: Array<[number, number]> = players.filter((player) => player.aboard).map((player) => [player.id, player.aboard!.raft])
    for (const player of players) {
      const near = animalPositions.get(player.id) ?? []
      const monsters = monsterPositions.get(player.id) ?? []
      const pets = petPositions.get(player.id) ?? []
      const bugs = bugPositions.get(player.id) ?? []
      const flying = this.combat.inChunks(player.chunks, tick)
      player.transport.sendState({
        t: tick,
        s: player.log.lastSeq,
        a: player.lastPlayedInput,
        p: positions,
        h: player.health,
        b: bodyTenths(player.body),
        ...this.hallAirOf(player),
        ...(near.length > 0 ? { n: near } : {}),
        ...(monsters.length > 0 ? { m: monsters } : {}),
        ...(pets.length > 0 ? { e: pets } : {}),
        ...(bugs.length > 0 ? { g: bugs } : {}),
        ...(flying.length > 0 ? { j: flying } : {}),
        ...this.raftsNear(player),
        ...(aboard.length > 0 ? { q: aboard } : {}),
        ...(player.aboard ? { o: [player.aboard.raft, player.aboard.x, player.aboard.y] as [number, number, number] } : {}),
        ...(player.rope ? { v: [Math.round(player.rope.x * 1000) / 1000, Math.round(player.rope.y * 1000) / 1000] as [number, number] } : {}),
        ...(player.crafting && player.crafting.length > 0 ? { c: [player.crafting[0], player.craftingTicks ?? 0, player.crafting.length] as [number, number, number] } : {}),
      })
    }
  }

  // Whether a command made at one of its player's inputs (an attack's `at`) can be run: that input has been played, or
  // it has waited ATTACK_INPUT_WAIT_TICKS for it. Any other command can.
  private inputReached(queued: QueuedCommand, tick: number): boolean {
    if (queued.command.k !== 'attack' || queued.command.at === undefined) return true
    const player = this.players.get(queued.playerId)
    return !player || player.lastPlayedInput >= queued.command.at || tick >= queued.tick + ATTACK_INPUT_WAIT_TICKS
  }

  // Whether the player has an attack to be made this tick at an input already played, so no later input is played
  // before it.
  private attackWaiting(player: ServerPlayer, tick: number): boolean {
    return this.commands.some((queued) => queued.playerId === player.id && queued.tick <= tick && queued.command.k === 'attack' && queued.command.at !== undefined && player.lastPlayedInput >= queued.command.at)
  }

  private run(queued: QueuedCommand, tick: number): void {
    const player = this.players.get(queued.playerId)
    if (!player) return
    if (queued.late) {
      player.outbox.push({ k: 'result', tick, seq: queued.seq, ok: false, why: 'late' })
      return
    }
    // What the player holds: kept here, and drawn on everyone's pages (see sendGear).
    if (queued.command.k === 'hold') {
      player.holding = queued.command.slot
      player.outbox.push({ k: 'result', tick, seq: queued.seq, ok: true })
      return
    }
    // Back to the spawn or their bed, from the menu (see `moveTo`): their health and things as they were.
    if (queued.command.k === 'respawn') {
      const bed = queued.command.at === 'bed' ? this.bedPlace(player) : undefined
      if (queued.command.at === 'bed' && !bed) {
        player.outbox.push({ k: 'result', tick, seq: queued.seq, ok: false, why: 'noBed' })
        return
      }
      this.moveTo(player, bed ?? { ...PLAYER_SPAWN })
      player.outbox.push({ k: 'result', tick, seq: queued.seq, ok: true })
      return
    }
    // Their pet (see pets.ts): what it goes for, or petting it.
    if (queued.command.k === 'pet') {
      const ok = this.pets.command(player.id, queued.command.act)
      player.outbox.push(ok ? { k: 'result', tick, seq: queued.seq, ok: true } : { k: 'result', tick, seq: queued.seq, ok: false, why: 'noPet' })
      return
    }
    // Flying, for the host only: on or off, and how fast (see `movePlayer`). Their page is told, to fly as the server does.
    if (queued.command.k === 'fly') {
      const isHost = player.name.toLowerCase() === this.host?.toLowerCase()
      if (isHost) {
        player.fly = queued.command.on ? queued.command.percent : undefined
        player.aboard = undefined
        player.outbox.push({ k: 'fly', percent: player.fly ?? 0 })
      }
      player.outbox.push(isHost ? { k: 'result', tick, seq: queued.seq, ok: true } : { k: 'result', tick, seq: queued.seq, ok: false, why: 'notHost' })
      return
    }
    // The room's own settings, which only the host can change.
    if (queued.command.k === 'pvp' || queued.command.k === 'items' || queued.command.k === 'dayNight' || queued.command.k === 'setTime' || queued.command.k === 'clockSpeed') {
      const isHost = player.name.toLowerCase() === this.host?.toLowerCase()
      if (isHost) {
        if (queued.command.k === 'pvp') this.pvp = queued.command.on
        else if (queued.command.k === 'items') this.itemSpawning = queued.command.on
        else if (queued.command.k === 'dayNight') this.dayNight = queued.command.on
        else if (queued.command.k === 'setTime') this.clock = clockFrom(this.clock, this.tick, { time: queued.command.time })
        else this.clock = clockFrom(this.clock, this.tick, { speed: queued.command.speed })
        this.sendRoom()
      }
      player.outbox.push(isHost ? { k: 'result', tick, seq: queued.seq, ok: true } : { k: 'result', tick, seq: queued.seq, ok: false, why: 'notHost' })
      return
    }
    const before = this.inventoryKey(player.inventory)
    // What they attack with, before the attack (a spear thrown is gone after it).
    const holding = queued.command.k === 'attack' ? player.inventory.slots[queued.command.slot] : undefined
    const swungWith = holding && holding.count > 0 ? holding.item : 0
    const outcome = runCommand(this.commandContext(tick, player), queued.command)
    player.outbox.push(
      outcome.ok
        ? { k: 'result', tick, seq: queued.seq, ok: true, ...(outcome.moved !== undefined ? { moved: outcome.moved } : {}) }
        : { k: 'result', tick, seq: queued.seq, ok: false, why: outcome.why },
    )
    if (this.inventoryKey(player.inventory) !== before) player.outbox.push(this.inventoryEvent(player.inventory, tick))
    // Everyone else sees the attack.
    const command = queued.command
    if (command.k === 'attack' && outcome.ok) {
      const angle = Math.atan2(command.y - player.position.y, command.x - player.position.x)
      const charged = command.charged ? { charged: 1 as const } : {}
      // Which step of an attack sequence it was (the attack left it in `combo`; none for the first).
      const step = !command.charged && player.combo && player.combo.step > 0 ? { step: player.combo.step } : {}
      for (const other of this.players.values()) if (other !== player) other.outbox.push({ k: 'swung', id: player.id, item: swungWith, angle, ...charged, ...step })
    }
  }

  // A change a command made: applied here, and logged to every client that simulates a chunk it touches.
  private logWorldEvent(event: WorldEvent, tick: number): void {
    if (event.t === 'hp' && !this.healing) {
      const entity = this.world.entity(event.id)
      if (entity && BUILDINGS[entity.kind].maxHp > 0 && event.hp < hpOf(entity)) this.hurt.set(event.id, tick)
    }
    const chunks = chunksOfWorldEvent(this.world, event)
    // (What a `remove` takes away, for the pipes beside it.)
    const gone = event.t === 'remove' ? this.world.entity(event.id) : undefined
    applyWorldEvent(this.world, event)
    const told = new Set<ServerPlayer>()
    for (const chunk of chunks) {
      for (const player of this.subscribers.get(chunk) ?? []) {
        if (told.has(player)) continue
        told.add(player)
        player.outbox.push({ k: 'world', tick, ev: event })
      }
    }
    // Pipes join what is put down beside them, and let go of what is taken away (see pipes.ts): their ends are set by
    // events of their own, logged after this one.
    const emit = (next: WorldEvent): void => this.logWorldEvent(next, tick)
    if (event.t === 'add') {
      const added = this.world.entity(event.e.id)
      if (added) this.pipes.arrived(this.world, added, emit)
    }
    if (gone) this.pipes.left(this.world, gone, emit)
  }

  // A bucket of a liquid piped into (1) or out of (-1) a building by a pipes' network, in phase B: done to it here, and
  // logged to every client that simulates its chunk, which does the same in its phase B (see `pipeFlow`).
  private logPipeFlow(id: number, liquid: number, delta: number, tick: number): void {
    const entity = this.world.entity(id)
    const chunk = this.world.chunkOfEntity(id)
    if (!entity || chunk === undefined) return
    pipeFlow(entity, liquid, delta)
    for (const player of this.subscribers.get(chunk) ?? []) player.outbox.push({ k: 'pipe', tick, id, f: liquid, d: delta })
  }

  // What the network of the pipe a player has open holds (see pipes.ts), every PIPE_INFO_EVERY ticks while it changes,
  // and at once when they open it. It is only shown: no page simulates a network.
  private sendPipeInfo(player: ServerPlayer, tick: number): void {
    const open = player.using ? this.world.entity(player.using) : undefined
    if (open?.kind !== 'pipe') {
      player.pipeSent = undefined
      return
    }
    if (player.pipeSent?.startsWith(`${open.id}|`) && tick % PIPE_INFO_EVERY !== 0) return
    const net = this.pipes.info(this.world, open.id)
    if (!net) return
    const key = `${open.id}|${JSON.stringify(net)}`
    if (key === player.pipeSent) return
    player.pipeSent = key
    player.outbox.push({ k: 'net', id: open.id, net })
  }

  // A link's result goes to each client that simulates one end of it and not the other.
  private logLinkResult(result: LinkResult, tick: number): void {
    const link = this.world.link(result.link)
    if (!link || link.fromChunk === link.toChunk) return
    const from = this.subscribers.get(link.fromChunk)
    const to = this.subscribers.get(link.toChunk)
    for (const player of from ?? []) {
      if (!to?.has(player)) player.outbox.push({ k: 'link', tick, r: result })
    }
    for (const player of to ?? []) {
      if (!from?.has(player)) player.outbox.push({ k: 'link', tick, r: result })
    }
  }

  // Starts and stops the player's client simulating chunks as the player moves: the chunks within SUBSCRIBE_RADIUS
  // of the player's are sent as they are now, and those further than UNSUBSCRIBE_RADIUS are let go.
  private updateChunks(player: ServerPlayer, tick: number): void {
    const centre = chunkOfTile(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
    for (const chunk of [...player.chunks].sort((a, b) => a - b)) {
      if (chunkDistance(centre, chunk) <= UNSUBSCRIBE_RADIUS) continue
      player.chunks.delete(chunk)
      this.subscribersOf(chunk).delete(player)
      player.resync.delete(chunk)
      player.outbox.push({ k: 'unload', tick, chunk })
    }
    for (const chunk of chunksAround(centre, SUBSCRIBE_RADIUS)) {
      if (player.chunks.has(chunk)) continue
      player.chunks.add(chunk)
      this.subscribersOf(chunk).add(player)
      this.growPlants(chunk)
      this.pushSnapshot(player, chunk, tick)
    }
    for (const chunk of [...player.resync].sort((a, b) => a - b)) {
      if (player.chunks.has(chunk)) this.pushSnapshot(player, chunk, tick)
    }
    player.resync.clear()
  }

  // What the dungeon's copies need from the room on a tick.
  private dungeonContext(tick: number): DungeonContext {
    return {
      tick,
      world: this.world,
      terrain: this.terrain,
      emit: (event) => this.logWorldEvent(event, tick),
      nextEntityId: () => this.nextEntity++,
      monsters: this.monsters,
      growChunk: (chunk) => this.growPlants(chunk),
      isBound: (drop) => this.bound.has(drop),
      combat: this.combat,
      hurtPlayer: (id, damage, from, knockback, pierce) => this.hurtPlayer(id, damage, from, knockback, pierce),
      dropRound: (middle, salt, drops) => giveDrops({ ...this.commandContext(tick), drops: this.dropping() }, middle, salt, drops),
      playerWas: (id, ago) => this.playersPast.at(this.tick - ago)?.get(id) ?? this.players.get(id)?.position,
      tell: (slot, event) => {
        for (const player of this.players.values()) {
          if (dungeonSlotAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y)) === slot) player.outbox.push(event)
        }
      },
      teleport: (id, position) => {
        const player = this.players.get(id)
        if (!player) return
        player.position = { ...position }
        player.aboard = undefined
        // Inputs already sent were for where the player was: they are dropped, so the page starts again from here.
        player.inputs = []
      },
    }
  }

  // Grows a chunk's first trees, bushes and rocks, and lays its flint on the ground (see world-gen.ts), the first time
  // anyone comes near it. Nobody simulates the chunk yet, so they go straight into the world and reach clients in the
  // chunk's snapshot.
  private growPlants(chunk: number): void {
    if (this.grown.has(chunk)) return
    this.grown.add(chunk)
    if (!this.plants) return
    // Each plant and piece of flint grown gets the next ID in a block of the chunk's own, one for each the seed would
    // grow there (one on a tile already taken is not grown, but keeps its ID), so a save can grow them again with the
    // same IDs and keep only what has changed since (see `exportSave`).
    const block = { entity: this.nextEntity, plants: 0, drop: this.nextDrop, flint: 0 }
    const grown = this.generatedOf(chunk)
    block.plants = grown.entities.length
    block.flint = grown.drops.length
    this.nextEntity += block.plants
    this.nextDrop += block.flint
    for (const state of grown.entities) {
      const entity = entityFromState({ ...state, id: block.entity + state.id })
      if (!this.world.entityAt(entity.x, entity.y)) this.world.addEntity(entity)
    }
    for (const state of grown.drops) this.world.addDrop(dropFromState([block.drop + state[0], ...state.slice(1)] as DropState))
    this.generated.set(chunk, block)
  }

  // Grows every chunk with land in it, both islands whole, at once (see `islandChunks`): when the world is made, and
  // what a world saved before this did not have yet when it is loaded. Then, when the world is new, each island is
  // stocked with its animals (see Animals.populate).
  private growIslands(stock: boolean): void {
    for (const chunk of islandChunks(this.terrain)) this.growPlants(chunk)
    if (stock) this.animals?.populate(this.animalContext(this.tick), true)
  }

  // The chunks where something has been built (anything not `natural`: a fence, a feed trough, a chest), so their animals
  // are run while nobody is near (a farm goes on while its players are away: see `isActive`). Worked out again every
  // BUILT_EVERY ticks.
  private builtChunks(tick: number): ReadonlySet<number> {
    if (this.built && tick - this.built.at < BUILT_EVERY) return this.built.chunks
    const chunks = new Set<number>()
    for (const kind of BUILT_KINDS) {
      for (const entity of this.world.ofKind(kind)) {
        const chunk = chunkOfTile(entity.x, entity.y)
        if (chunks.has(chunk)) continue
        if (!isInDungeons(entity.x, entity.y)) chunks.add(chunk)
      }
    }
    this.built = { at: tick, chunks }
    return chunks
  }

  // Every player, animal and monster as a body, and those on top of each other pushed apart (see bodies.ts).
  private separateBodies(players: readonly ServerPlayer[], animalContext: AnimalContext, monsterContext: MonsterContext): void {
    // (A player dashing goes straight through: see combat.ts.)
    const bodies: Body[] = players.filter((player) => !player.aboard && player.fly === undefined && (player.dashingUntil ?? 0) <= this.tick).map((player) => ({
      x: player.position.x,
      y: player.position.y,
      half: PLAYER_HALF_SIZE,
      mass: PLAYER_MASS,
      move: (dx, dy) => {
        player.position = moveBox(player.position, dx, dy, PLAYER_HALF_SIZE, this.solidFor(player))
        return player.position
      },
    }))
    if (this.animals) bodies.push(...this.animals.bodies(animalContext))
    if (this.monsters) bodies.push(...this.monsters.bodies(monsterContext))
    separateBodies(bodies)
  }

  // A tool Craft put into a work station from a player's things goes back to them once they leave the station (have
  // something else open, or nothing, or are out of reach of it, or have left the game: `leaving`), if it is still in
  // its tool slot and there is room for it in their things; if not, it stays where it is. One they put in by hand, or
  // took out and put back, is not lent (see `onToolHandled`), and stays.
  private returnLentTools(players: readonly ServerPlayer[], tick: number, leaving?: ServerPlayer): void {
    for (const [id, lent] of [...this.lentTools].sort((a, b) => a[0] - b[0])) {
      const station = this.world.entity(id)
      const player = leaving ? (leaving.id === lent.player ? leaving : undefined) : players.find((one) => one.id === lent.player)
      if (leaving && !player) continue
      if (!station || !isStation(station) || !player) {
        this.lentTools.delete(id)
        continue
      }
      const left = player === leaving || player.using !== id || !isWithinReach(player.position, station.x, station.y)
      if (!left) continue
      this.lentTools.delete(id)
      const toolSlot = STATION_LAYOUT[station.kind].tool
      const slot = station.inv.slots[toolSlot]
      if (slot.count === 0 || slot.item !== lent.item) continue
      if (roomFor(player.inventory, lent.item, 1) < 1) continue
      addItems(player.inventory, lent.item, 1)
      const inv = cloneInventory(station.inv)
      inv.slots[toolSlot] = { item: NO_ITEM, count: 0 }
      this.logWorldEvent({ t: 'set', e: entityToState({ ...station, inv }) }, tick)
      player.outbox.push(this.inventoryEvent(player.inventory, tick))
    }
  }

  // Players travelling between waystones: once WARP_TICKS have passed they are put down beside the waystone they are
  // going to (see `arrivalSpot`). It is called off if either waystone is gone by then, or they have been knocked away
  // from where they started.
  private stepWarps(players: readonly ServerPlayer[], tick: number): void {
    for (const player of players) {
      const warp = player.warp
      if (!warp) continue
      const from = this.world.entity(warp.from)
      const to = this.world.entity(warp.to)
      const start = player.warpFrom ?? player.position
      const knocked = Math.hypot(player.position.x - start.x, player.position.y - start.y) > WARP_SLIP * SUB
      if (from?.kind !== 'waystone' || to?.kind !== 'waystone' || knocked) {
        this.endWarp(player, false)
        continue
      }
      if (tick - warp.at < WARP_TICKS) continue
      this.moveTo(player, this.arrivalSpot(to.x, to.y))
      this.endWarp(player, true)
    }
  }

  // The end of a warp, told to everyone (the player leaving the game is no longer among them).
  private endWarp(player: ServerPlayer, arrived: boolean): void {
    player.warp = undefined
    player.warpFrom = undefined
    for (const other of this.players.values()) other.outbox.push({ k: 'warp-', id: player.id, arrived })
  }

  // Where a player arrives at a waystone: the middle of the first tile round it (see ARRIVAL_SPOTS) that is clear and
  // on land; else in front of it, whatever is there.
  private arrivalSpot(x: number, y: number): PlayerPosition {
    for (const [dx, dy] of ARRIVAL_SPOTS) {
      if (this.solid(x + dx, y + dy) === false && !waterAt(this.terrain, x + dx, y + dy)) return tileMiddle(x + dx, y + dy)
    }
    return tileMiddle(x, y + 1)
  }

  // Every waystone in the world, in the order they were put down.
  private waystoneList(): WaystoneInfo[] {
    const changes = this.world.changesOf('waystone')
    if (this.waystones?.changes !== changes) {
      const list = this.world.ofKind('waystone').map((entity) => ({ id: entity.id, name: entity.name ?? '', x: entity.x, y: entity.y }))
      this.waystones = { changes, list }
    }
    return this.waystones.list
  }

  // An altar does its ritual again and again: once the burst at the end of one is over, the same one starts, for as
  // long as the pedestals and barrels round it hold what it takes and there is room on the altar for what it makes (the
  // same item, stacking up). Lacking either, it stops, until a player starts one.
  // The air in the frost lich's rooms where a player is, while it is being fought (colder the longer it goes on: see
  // Dungeons.airAt), for their page to snow there by (`w` in the state message).
  private hallAirOf(player: ServerPlayer): { w?: number } {
    const air = this.dungeons.airAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
    return air === undefined ? {} : { w: air }
  }

  private repeatRituals(tick: number): void {
    for (const id of this.rituals.keys()) if (this.world.entity(id)?.kind !== 'altar') this.rituals.delete(id)
    // By ID, as what is done to one may put a new state in place of it.
    for (const { id } of this.world.ofKind('altar')) {
      const altar = this.world.entity(id)
      if (altar?.kind !== 'altar') continue
      if (altar.recipe !== 0) {
        this.rituals.set(id, { index: altar.recipe - 1, done: false })
        continue
      }
      const last = this.rituals.get(id)
      if (!last) continue
      // Its burst going on: it came to its end. With none, it was stopped before then (see stopRitual), and is let be.
      if (altar.glow > 0) {
        last.done = true
        continue
      }
      if (!last.done) {
        this.rituals.delete(id)
        continue
      }
      const recipe = ALTAR_RECIPES[last.index]
      const again = recipe && altarRoomFor(altar, recipe) && drawRitual({ world: this.world, emit: (event) => this.logWorldEvent(event, tick) }, altar, recipe)
      if (!again) this.rituals.delete(id)
    }
  }

  // A target dummy was hit: everyone is told, to show the number.
  private dummyHit(id: number, amount: number): void {
    for (const player of this.players.values()) player.outbox.push({ k: 'dummy', id, amount })
  }

  // Tells everyone the waystones, when they have changed.
  private sendWaystones(): void {
    const changes = this.world.changesOf('waystone')
    if (changes === this.waystonesSent.changes) return
    const list = this.waystoneList()
    const key = JSON.stringify(list)
    const same = key === this.waystonesSent.key
    this.waystonesSent = { changes, key }
    if (same) return
    for (const player of this.players.values()) player.outbox.push({ k: 'waystones', list })
  }

  // A work station only works while a player who has it open is in reach of it.
  private stopUnattendedStations(players: readonly ServerPlayer[], tick: number): void {
    for (const id of [...this.working].sort((a, b) => a - b)) {
      const station = this.world.entity(id)
      if (!station || !isStation(station) || station.active === 0) {
        this.working.delete(id)
        continue
      }
      if (players.some((player) => player.using === id && isWithinReach(player.position, station.x, station.y))) continue
      this.working.delete(id)
      this.logWorldEvent({ t: 'set', e: withMachine(station, { active: 0 }) }, tick)
    }
  }

  // The heat each barrel, drying rack and boiler gets from fires in other chunks (which a page simulating its chunk may
  // not have), worked out every BORDER_HEAT_EVERY ticks and sent, rounded down to BORDER_HEAT_STEP, when it changes; and
  // how fast each stack of bricks fires from them (as it is: see `firingSpeed`).
  private spreadBorderHeat(tick: number): void {
    if (tick % BORDER_HEAT_EVERY !== 0) return
    for (const entity of HEATED_KINDS.flatMap((kind) => this.world.ofKind(kind))) {
      const chunk = chunkOfTile(entity.x, entity.y)
      let heat = 0
      for (let y = entity.y - 2; y <= entity.y + 2; y++) {
        for (let x = entity.x - 2; x <= entity.x + 2; x++) {
          if (chunkOfTile(x, y) === chunk) continue
          const fire = this.world.entityAt(x, y)
          if (!fire || !isFireKind(fire.kind) || !('heat' in fire)) continue
          const distance = Math.max(Math.abs(x - entity.x), Math.abs(y - entity.y))
          heat = Math.max(heat, entity.kind === 'bricks' ? firingSpeed(fire, distance) : heatFrom(fire.heat, distance))
        }
      }
      if (entity.kind !== 'bricks') heat -= heat % BORDER_HEAT_STEP
      if (heat !== entity.border) this.logWorldEvent({ t: 'border', id: entity.id, heat }, tick)
    }
  }

  // Buildings heal (see HEAL_DELAY_TICKS).
  private heal(tick: number): void {
    if (tick % HEAL_EVERY_TICKS !== 0) return
    this.healing = true
    for (const [id, lastHit] of [...this.hurt].sort((a, b) => a[0] - b[0])) {
      const entity = this.world.entity(id)
      const max = entity ? BUILDINGS[entity.kind].maxHp : 0
      if (!entity || hpOf(entity) >= max) {
        this.hurt.delete(id)
        continue
      }
      if (tick - lastHit < HEAL_DELAY_TICKS) continue
      this.logWorldEvent({ t: 'hp', id, hp: hpOf(entity) + 1 }, tick)
    }
    this.healing = false
  }

  // A gate (or a wooden door) shut by hand goes back to opening by itself once a player walks over it.
  private resetGates(players: readonly ServerPlayer[], tick: number): void {
    for (const player of players) {
      const tileX = tileOfUnits(player.position.x)
      const tileY = tileOfUnits(player.position.y)
      for (let y = tileY - 1; y <= tileY + 1; y++) {
        for (let x = tileX - 1; x <= tileX + 1; x++) {
          const gate = this.world.entityAt(x, y)
          // A gate or a wooden door.
          if ((gate?.kind !== 'gate' && gate?.kind !== 'wood-door') || gate.mode !== GATE_SHUT || !playerOverlapsTile(player.position, x, y)) continue
          this.logWorldEvent({ t: 'set', e: { id: gate.id, kind: gate.kind, x, y, dir: gate.dir, hp: gate.hp, mode: GATE_AUTO } }, tick)
        }
      }
    }
  }

  // ---- saving

  // The world as it is now, to write to disk or export (see save.ts). A rope on an animal or a raft is put back in its
  // leader's things in the save (players come back as new players, so they cannot pick the rope up where it was).
  exportSave(now = Date.now()): WorldSave {
    const players: Record<string, PlayerSave> = {}
    for (const [name, saved] of this.savedPlayers) players[name] = saved
    for (const player of this.players.values()) players[player.name.toLowerCase()] = playerSave(player, this.terrain)
    for (const animal of [...(this.animals?.list() ?? []), ...this.rafts.list()]) {
      const leader = animal.leader ? this.players.get(animal.leader) : undefined
      const saved = leader ? players[leader.name.toLowerCase()] : undefined
      if (!saved) continue
      const free = saved.inventory.findIndex((slot) => slot === null)
      if (free >= 0) saved.inventory[free] = ['rope', 1]
    }
    const swarms = this.bees?.toSave() ?? []
    const rafts = this.rafts.toSave()
    const pipes = this.pipes.toSave()
    const lunchboxes = this.lunchboxes.toSave()
    const dug = [...this.dug].sort((a, b) => a - b).map((key) => { const tile = tileOfKey(key); return [tile.x, tile.y] as [number, number] })
    return {
      version: SAVE_VERSION,
      code: this.code,
      name: this.name,
      seed: this.seed,
      savedAt: now,
      tick: this.tick,
      next: { entity: this.nextEntity, link: this.nextLink, drop: this.nextDrop },
      grown: [...this.grown].sort((a, b) => a - b),
      items: itemKeys(),
      generation: this.plantGeneration,
      terrain: this.terrain.settings,
      generated: [...this.generated].sort((a, b) => a[0] - b[0]).map(([chunk, block]) => [
        chunk,
        block.entity,
        block.plants,
        block.drop,
        block.flint,
        this.generatedOf(chunk).checksum,
      ]),
      chunks: this.changedChunks(),
      links: [...this.world.linkIds].map((id) => linkToState(this.world.link(id)!)),
      ...(this.animals ? { animals: this.animals.toSave() } : {}),
      ...(swarms.length > 0 ? { swarms } : {}),
      ...(rafts.length > 0 ? { rafts } : {}),
      ...(pipes.length > 0 ? { pipes } : {}),
      ...(lunchboxes.boxes.length > 0 ? { lunchboxes } : {}),
      ...(dug.length > 0 ? { dug } : {}),
      players,
      ...(this.host ? { host: this.host } : {}),
      pvp: this.pvp,
      ...(this.itemSpawning ? { itemSpawning: true } : {}),
      time: Math.floor(timeOfDay(this.clock, this.tick)),
      ...(this.dayNight ? {} : { dayNight: false }),
      ...(this.bound.size > 0 ? { bound: [...this.bound].filter(([id]) => this.world.drop(id)).sort((a, b) => a[0] - b[0]) } : {}),
    }
  }

  // A room for a saved world, as it was saved (the code it was saved with, unless another is given).
  static fromSave(save: WorldSave, options: GameRoomOptions = {}, code = save.code): GameRoom {
    // Grown again as it was grown: with the rates it was saved with.
    const room = new GameRoom(code, save.seed, {
      ...options,
      name: save.name,
      ...(save.generation ? { plantGeneration: save.generation } : {}),
      terrain: savedTerrain(save.terrain),
      wholeWorld: false,
    })
    room.loadSave(save)
    // A world saved before islands were grown whole gets the rest of them now (its animals are as they were saved).
    if (options.wholeWorld ?? true) room.growIslands(false)
    return room
  }

  // Each chunk as saved: what is in it that the seed would not grow again just as it is (built, changed, or grown
  // since), and the IDs of what the seed grew that is gone. A chunk nobody has touched is not saved at all.
  private changedChunks(): WorldSave['chunks'] {
    const chunks = [...new Set([...this.world.chunkIds, ...this.generated.keys()])].sort((a, b) => a - b)
    const saved: WorldSave['chunks'] = []
    for (const chunk of chunks) {
      // The dungeon's copies are never saved (see dungeons.ts): not a chunk in them, nor anything in a chunk that reaches
      // into them though its corner is outside (the seal over the ice crypt's back stairs was, once, and came back with
      // the world, never to open).
      const { cx, cy } = chunkCoords(chunk)
      if (isInDungeons(cx * CHUNK_SIZE, cy * CHUNK_SIZE)) continue
      const snapshot = this.world.snapshotChunk(chunk)
      const entities = snapshot.entities.filter((state) => !isInDungeons(state.x, state.y))
      const drops = snapshot.drops.filter((state) => !isInDungeons(tileOfUnits(state[3]), tileOfUnits(state[4])))
      const { entities: pristine, drops: pristineDrops } = this.pristineOf(chunk)
      const changed = entities.filter((state) => pristine.get(state.id) !== JSON.stringify(state))
      const changedDrops = drops.filter((state) => pristineDrops.get(state[0]) !== JSON.stringify(state))
      const removed = [...pristine.keys()].filter((id) => !this.world.entity(id))
      const removedDrops = [...pristineDrops.keys()].filter((id) => !this.world.drop(id))
      if (changed.length === 0 && changedDrops.length === 0 && removed.length === 0 && removedDrops.length === 0) continue
      saved.push({
        chunk,
        entities: changed,
        drops: changedDrops,
        ...(removed.length > 0 ? { removed } : {}),
        ...(removedDrops.length > 0 ? { removedDrops } : {}),
      })
    }
    return saved
  }

  // What the seed grows in a chunk, worked out the first time it is asked for (see `growth`).
  private generatedOf(chunk: number): ReturnType<typeof generatedIn> {
    let grown = this.growth.get(chunk)
    if (!grown) {
      grown = generatedIn(this.terrain, chunk, this.plantGeneration)
      this.growth.set(chunk, grown)
    }
    return grown
  }

  // Each thing the seed grew in a chunk (with the IDs it was given there), as a save writes it, by ID: what is still
  // just so need not be saved (see `changedChunks`). None for a chunk not grown.
  private pristineOf(chunk: number): { entities: Map<number, string>; drops: Map<number, string> } {
    const known = this.pristine.get(chunk)
    if (known) return known
    const block = this.generated.get(chunk)
    const made = { entities: new Map<number, string>(), drops: new Map<number, string>() }
    if (!block) return made
    const grown = this.generatedOf(chunk)
    for (const state of grown.entities.slice(0, block.plants)) made.entities.set(block.entity + state.id, JSON.stringify({ ...state, id: block.entity + state.id }))
    for (const state of grown.drops.slice(0, block.flint)) made.drops.set(block.drop + state[0], JSON.stringify([block.drop + state[0], ...state.slice(1)]))
    this.pristine.set(chunk, made)
    return made
  }

  private loadSave(save: WorldSave): void {
    const remap = itemRemap(save.items)
    if (save.host) this.host = save.host
    if (save.pvp !== undefined) this.pvp = save.pvp
    if (save.itemSpawning) this.itemSpawning = true
    if (save.dayNight === false) this.dayNight = false
    for (const [id, name] of save.bound ?? []) this.bound.set(id, name)
    this.tick = save.tick
    // The clock as it was, going on from the tick the world was saved at.
    this.clock = { time: save.time ?? 0, at: save.tick, speed: 1 }
    this.nextEntity = save.next.entity
    this.nextLink = save.next.link
    this.nextDrop = save.next.drop
    for (const chunk of save.grown) this.grown.add(chunk)
    // What the seed grows in each chunk, less what was taken away and what was saved changed; and what was saved.
    const saved = new Map(save.chunks.map((chunk) => [chunk.chunk, chunk]))
    const generated = new Map((save.generated ?? []).map(([chunk, entity, plants, drop, flint, checksum]) => [chunk, { entity, plants, drop, flint, checksum }]))
    for (const chunk of [...new Set([...generated.keys(), ...saved.keys()])].sort((a, b) => a - b)) {
      const kept = saved.get(chunk)
      // A building of a kind taken out of the game since (the casting table), or something loose in the ground whose
      // item has been, is left out.
      const entities = (kept?.entities ?? []).flatMap((state) => {
        // (Something in the dungeons, which an older save could keep: their copies are never saved.)
        if (isInDungeons(state.x, state.y)) return []
        const remapped = isBuildingKind(state.kind) ? remapEntity(state, remap) : undefined
        if (remapped) return [remapped]
        this.loadWarnings.push(`chunk ${chunk}: a ${state.kind} at ${state.x},${state.y} is no longer in the game, and is left out`)
        return []
      })
      const drops = (kept?.drops ?? [])
        .map(([id, item, count, x, y, born]): DropState => [id, remap(item), count, x, y, born])
        .filter((drop) => drop[1] !== 0 && !isInDungeons(tileOfUnits(drop[3]), tileOfUnits(drop[4])))
      const block = generated.get(chunk)
      if (block) {
        this.generated.set(chunk, { entity: block.entity, plants: block.plants, drop: block.drop, flint: block.flint })
        const grown = this.generatedOf(chunk)
        if (grown.checksum !== block.checksum || grown.entities.length !== block.plants || grown.drops.length !== block.flint) {
          this.loadWarnings.push(`chunk ${chunk} grows differently now than when it was saved (the world generator or its data changed)`)
        }
        const gone = new Set([...(kept?.removed ?? []), ...entities.map((state) => state.id)])
        const goneDrops = new Set([...(kept?.removedDrops ?? []), ...drops.map((state) => state[0])])
        const taken = new Set(entities.map((state) => `${state.x},${state.y}`))
        for (const state of grown.entities.slice(0, block.plants)) {
          const id = block.entity + state.id
          if (!gone.has(id) && !taken.has(`${state.x},${state.y}`)) entities.push({ ...state, id })
        }
        for (const state of grown.drops.slice(0, block.flint)) {
          const id = block.drop + state[0]
          if (!goneDrops.has(id)) drops.push([id, ...state.slice(1)] as DropState)
        }
      }
      // A chunk with nothing in it (a strip of coast where nothing grew) is not held, as it was not before the save.
      if (entities.length > 0 || drops.length > 0) this.world.loadChunk({ chunk, entities, links: [], drops })
    }
    for (const link of save.links) this.world.addLink(linkFromState(link))
    // A station saved working is watched as one just started is, so it stops at once unless someone is at it (see
    // `stopUnattendedStations`): nobody is, as the world loads.
    for (const kind of STATION_KINDS) for (const station of this.world.ofKind(kind)) if (station.active !== 0) this.working.add(station.id)
    if (save.animals) this.animals?.loadSave(save.animals)
    if (save.swarms) this.bees?.loadSave(save.swarms)
    if (save.rafts) this.rafts.loadSave(save.rafts)
    if (save.pipes) this.pipes.loadSave(save.pipes)
    this.lunchboxes = Lunchboxes.fromSave(save.lunchboxes, remap)
    for (const [x, y] of save.dug ?? []) this.dug.add(tileKey(x, y))
    for (const [name, player] of Object.entries(save.players)) this.savedPlayers.set(name.toLowerCase(), player)
  }

  // A tile dug up with a spade, or, dug already, put back as it was; every page is told. Dug up, it may turn up a bug
  // (see bugs.ts). Not a tile turned within BUGS.spadeCooldown.
  private dig(x: number, y: number, tick: number): Refusal | undefined {
    const key = tileKey(x, y)
    const last = this.turnedAt.get(key)
    if (last !== undefined && tick < last + BUGS.spadeCooldown) return 'digTooSoon'
    this.turnedAt.set(key, tick)
    for (const [turned, at] of this.turnedAt) if (tick >= at + BUGS.spadeCooldown) this.turnedAt.delete(turned)
    const on = !this.dug.has(key)
    if (on) this.dug.add(key)
    else this.dug.delete(key)
    for (const player of this.players.values()) player.outbox.push({ k: 'dug', tiles: [[x, y]], on })
    if (!on) return undefined
    const table = BUGS.digs.get(digTableAt(this.terrain, x, y) ?? '') ?? []
    for (const { bug, chance } of table) {
      if (this.rng.next() >= chance) continue
      const middle = tileMiddle(x, y)
      this.bugs.spawn(BUGS.bugs.get(bug)!, middle.x, middle.y, tick)
      return undefined
    }
    return undefined
  }

  // A bug (or a bee) a player lets go at a point (units): a bug where it can crawl (not water, not anything solid); a
  // bee anywhere but over water. False if it cannot be there.
  private releaseBug(item: ItemId, x: number, y: number, tick: number): boolean {
    const tx = tileOfUnits(x)
    const ty = tileOfUnits(y)
    if (waterAt(this.terrain, tx, ty) || !this.grown.has(chunkOfTile(tx, ty))) return false
    const bug = bugOfItem(item)
    if (bug) {
      if (this.solid(tx, ty) !== false) return false
      this.bugs.spawn(bug, x, y, tick)
      return true
    }
    if (!this.bees) return false
    this.bees.release(getItem(item).key === 'queen-bee', { x, y })
    return true
  }

  // A player's inventory for their page ('pinv'): its slots, and what is in each lunchbox in it that holds something.
  private inventoryEvent(inventory: Inventory, tick: number): StreamEvent {
    const lunch: Array<[number, number[]]> = []
    for (const slot of inventory.slots) {
      if (slot.count > 0 && isLunchboxNumber(slot.item)) lunch.push([slot.item, inventoryToWire(this.lunchboxes.contents(slot.item))])
    }
    return { k: 'pinv', tick, inv: inventoryToWire(inventory), ...(lunch.length > 0 ? { lunch } : {}) }
  }

  // The same, to tell whether it changed (eating from a lunchbox changes only what is in it).
  private inventoryKey(inventory: Inventory): string {
    return JSON.stringify({ ...this.inventoryEvent(inventory, 0), tick: 0 })
  }

  // What a command runs with on a tick: the world, and the player who asked (or, without one, nobody: for what lands on
  // the ground by itself).
  private commandContext(tick: number, player: CommandContext['player'] = NOBODY): CommandContext {
    // A rope taken back off something: into the player's things, or at their feet if there is no room.
    const giveRope = (): void => {
      if (addItems(player.inventory, itemId('rope'), 1) > 0) return
      scatterAt({ seed: this.seed, tick, emit: (event) => this.logWorldEvent(event, tick) }, this.dropping(), player.position, player.id, itemId('rope'), 1)
    }
    return {
      world: this.world,
      seed: this.seed,
      terrain: this.terrain,
      tick,
      player,
      emit: (event) => this.logWorldEvent(event, tick),
      nextEntityId: () => this.nextEntity++,
      nextLinkId: () => this.nextLink++,
      lunchboxes: this.lunchboxes,
      dig: (x, y) => this.dig(x, y, tick),
      release: (item, x, y) => this.releaseBug(item, x, y, tick),
      ...(this.dropsOnGround ? { drops: this.dropping() } : {}),
      ...(this.animals ? { animals: this.animals } : {}),
      combat: this.combat,
      itemSpawning: this.itemSpawning,
      players: () => [...this.players.values()].map((other) => other.position),
      onWork: (id) => this.working.add(id),
      onToolLent: (station, item) => this.lentTools.set(station, { player: player.id, item }),
      onToolHandled: (station) => this.lentTools.delete(station),
      onDummyHit: (id, amount) => this.dummyHit(id, amount),
      onHive: (hive, what, by) => this.bees?.onHive(this.world, hive, what, by),
      // Hurt by what they ate (a truesight flesh): everyone sees it, as any hurt.
      onHurtSelf: (amount) => {
        for (const other of this.players.values()) other.outbox.push({ k: 'hurt', id: player.id, amount, died: false })
      },
      onTruesight: () => this.players.get(player.id)?.outbox.push({ k: 'sight' }),
      onEffects: () => this.players.get(player.id)?.outbox.push(effectsEvent(player, tick)),
      onSlept: (bed) => {
        const sleeper = this.players.get(player.id)
        if (sleeper) this.sleptIn(sleeper, bed)
      },
      onWarp: (from, to) => {
        const traveller = this.players.get(player.id)
        if (traveller) traveller.warpFrom = { ...traveller.position }
        const event = { k: 'warp' as const, id: player.id, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, ticks: WARP_TICKS }
        for (const other of this.players.values()) other.outbox.push(event)
      },
      rafts: {
        // Put down with its middle at the point (units), on the rope of the player who put it down (see Rafts.tow), so
        // they can pull it in.
        place: (x, y) => {
          const pose = raftAt(x, y)
          if (!this.rafts.fits(pose, this.isWater)) return false
          this.rafts.add(pose).leader = player.id
          return true
        },
        row: (angle) => {
          const aboard = this.players.get(player.id)?.aboard
          if (aboard) this.rafts.row(aboard.raft, player.position, angle)
        },
        // A rope from the slot onto a raft's post, to pull it along after the player; or theirs taken off again.
        rope: (id, slot) => {
          const raft = this.rafts.get(id)
          if (!raft) return { ok: false, why: 'raftGone' }
          if (Math.hypot(raft.x - player.position.x, raft.y - player.position.y) > PLAYER_REACH + RAFT_HALF) return { ok: false, why: 'reach' }
          if (raft.leader === player.id) {
            raft.leader = 0
            giveRope()
            return { ok: true }
          }
          const held = player.inventory.slots[slot]
          if (!held || held.count === 0 || held.item !== itemId('rope')) return { ok: false, why: 'nothingToDo' }
          if (raft.leader !== 0 || raft.post !== 0) return { ok: false, why: 'leadTaken' }
          takeFromSlot(player.inventory, slot, 1)
          raft.leader = player.id
          return { ok: true }
        },
        // Tied to a fence: on the rope the player leads it on, or else on one from their things.
        tie: (id, fence) => {
          const raft = this.rafts.get(id)
          if (!raft) return { ok: false, why: 'raftGone' }
          const post = fencePost(fence)
          if (Math.hypot(post.x - raft.x, post.y - raft.y) > TIE_REACH + RAFT_HALF) return { ok: false, why: 'tieFar' }
          if (raft.leader !== player.id) {
            if (raft.leader !== 0 || raft.post !== 0) return { ok: false, why: 'leadTaken' }
            if (removeItems(player.inventory, itemId('rope'), 1) === 0) return { ok: false, why: 'noRope' }
          }
          raft.leader = 0
          raft.post = fence.id
          return { ok: true }
        },
        tiedTo: (fence) => this.rafts.tiedTo(fence) !== undefined,
        untie: (fence) => {
          const raft = this.rafts.tiedTo(fence)
          if (!raft) return false
          raft.post = 0
          giveRope()
          return true
        },
      },
    }
  }

  // Whether a tile is water a raft floats on (the sea, a pond).
  private readonly isWater = (x: number, y: number): boolean => waterAt(this.terrain, x, y)

  // What a player without truesight cannot walk into besides: the far islands, under their fog (see `isFoggedAt`).
  private readonly fogged: IsSolid = (x, y) => (isFoggedAt(this.terrain, x, y) ? true : this.solid(x, y))

  // What a player cannot walk into: water and anything solid, and, until they have eaten a truesight flesh, the fog.
  private solidFor(player: { truesight?: boolean }): IsSolid {
    return player.truesight ? this.solid : this.fogged
  }

  // Whether a player can stand with their middle at a point (units): all of them clear of water and anything solid (and
  // the fog, without truesight).
  private canLandFor(player: { truesight?: boolean }): (point: PlayerPosition) => boolean {
    const solid = this.solidFor(player)
    return (point) => solid(tileOfUnits(point.x), tileOfUnits(point.y)) === false && !overlapsSolid(point, solid)
  }

  // A tick of a player's keys: aboard a raft, they walk about its deck, or step across onto another raft, or off it onto
  // land; on land, they step aboard a raft they walk onto, or else walk as usual.
  private movePlayer(player: ServerPlayer, keys: number, speed: number): void {
    // Flying: over and through everything, at its own speed.
    if (player.fly !== undefined) {
      player.aboard = undefined
      player.position = stepPlayer(player.position, keys, undefined, undefined, player.fly)
      return
    }
    const aboard = player.aboard
    const raft = aboard ? this.rafts.get(aboard.raft) : undefined
    if (aboard && raft) {
      const others = this.rafts.poses().filter((other) => other.id !== raft.id)
      const next = stepAboard(aboard, keys, raft, this.canLandFor(player), speed, others)
      if ('off' in next) {
        player.aboard = undefined
        player.position = next.off
      } else if ('board' in next) {
        player.aboard = next.board
        player.position = fromRaft(this.rafts.get(next.board.raft)!, next.board)
      } else {
        player.aboard = { raft: raft.id, x: next.x, y: next.y }
        player.position = fromRaft(raft, next)
      }
      return
    }
    player.aboard = undefined
    const boarding = boardingRaft(player.position, keys, this.rafts.poses(), speed)
    if (boarding) {
      player.aboard = boarding
      player.position = fromRaft(this.rafts.get(boarding.raft)!, boarding)
      return
    }
    player.position = stepPlayer(player.position, keys, this.solidFor(player), this.slow, speed)
  }

  // Each raft on a rope is pulled towards the player leading it or the fence it is tied to (see Rafts.tow). A rope
  // pulled past LEAD_BREAK snaps and falls by whoever held it; one tied to a fence that is gone falls in the water.
  private towRafts(tick: number): void {
    for (const raft of this.rafts.list()) {
      if (raft.leader === 0 && raft.post === 0) continue
      const holder = raft.leader !== 0 ? this.players.get(raft.leader) : undefined
      const fence = raft.post !== 0 ? this.world.entity(raft.post) : undefined
      const anchor = holder ? holder.position : fence?.kind === 'fence' ? fencePost(fence) : undefined
      if (!anchor || Math.hypot(anchor.x - raft.x, anchor.y - raft.y) > LEAD_BREAK) {
        raft.leader = 0
        raft.post = 0
        if (anchor) {
          scatterAt({ seed: this.seed, tick, emit: (event) => this.logWorldEvent(event, tick) }, this.dropping(), anchor, raft.id, itemId('rope'), 1)
        }
        continue
      }
      this.rafts.tow(raft, anchor, this.isWater, `${raft.leader}:${raft.post}`)
    }
  }

  // Puts everyone aboard a raft where the raft has them now.
  private carryAboard(players: readonly ServerPlayer[]): void {
    for (const player of players) {
      if (!player.aboard) continue
      const raft = this.rafts.get(player.aboard.raft)
      if (raft) player.position = fromRaft(raft, player.aboard)
      else player.aboard = undefined
    }
  }

  // The rafts near a player, for their state message (see StateMessage's `r`).
  private raftsNear(player: ServerPlayer): { r?: Array<[number, number, number, number, number, number]> } {
    const near: Array<[number, number, number, number, number, number]> = []
    for (const raft of this.rafts.list()) {
      if (Math.hypot(raft.x - player.position.x, raft.y - player.position.y) > RAFTS_SENT_WITHIN) continue
      near.push([raft.id, Math.round(raft.x), Math.round(raft.y), Math.round(raft.angle * 1000), raft.leader, raft.post])
    }
    return near.length > 0 ? { r: near } : {}
  }

  // How what is knocked loose lands on the ground: the IDs it takes, and what it cannot be thrown through.
  private dropping(): { nextId: () => number; solid: IsSolid; bind: (drop: number, player: number) => void } {
    return {
      nextId: () => this.nextDrop++,
      solid: this.solid,
      bind: (drop, player) => {
        const name = this.namesById.get(player)
        if (name !== undefined) this.bound.set(drop, name)
      },
    }
  }

  // Whether a chunk is where something is going on, on a tick: near a player, or where a player has built something
  // (see `builtChunks`). Animals and bees' colonies are only run there.
  private activeOn(tick: number): (chunk: number) => boolean {
    const near = [...this.players.values()].map((player) => chunkOfTile(tileOfUnits(player.position.x), tileOfUnits(player.position.y)))
    const built = this.builtChunks(tick)
    return (chunk) => built.has(chunk) || near.some((at) => chunkDistance(at, chunk) <= ACTIVE_RADIUS)
  }

  // What the bees need from the room on a tick.
  private hiveContext(tick: number): HiveContext {
    return {
      world: this.world,
      tick,
      emit: (event) => this.logWorldEvent(event, tick),
      players: [...this.players.values()],
      isActive: this.activeOn(tick),
      hurtPlayer: (id, damage, from, knockback) => this.hurtPlayer(id, damage, from, knockback),
    }
  }

  // What the animals need from the room on a tick.
  private animalContext(tick: number): AnimalContext {
    const emit = (event: WorldEvent): void => this.logWorldEvent(event, tick)
    return {
      isActive: this.activeOn(tick),
      world: this.world,
      seed: this.seed,
      terrain: this.terrain,
      tick,
      emit,
      nextEntityId: () => this.nextEntity++,
      drop: (middle, salt, item, count) => scatterAt({ seed: this.seed, tick, emit }, this.dropping(), middle, salt, item, count),
      players: [...this.players.values()],
      isGrown: (chunk) => this.grown.has(chunk),
      solidForPlayers: this.solid,
      hurtPlayer: (id, damage, from, knockback) => this.hurtPlayer(id, damage, from, knockback),
    }
  }

  // What the monsters need from the room on a tick.
  private monsterContext(tick: number): MonsterContext {
    return {
      world: this.world,
      terrain: this.terrain,
      seed: this.seed,
      tick,
      players: [...this.players.values()],
      isGrown: (chunk) => this.grown.has(chunk),
      solidForPlayers: this.solid,
      hurtPlayer: (id, damage, from, knockback) => this.hurtPlayer(id, damage, from, knockback),
      shoot: (item, x, y, angle, speed, damage, ttl) => this.combat.hostileShot(item, x, y, angle, speed, damage, ttl),
      lob: (item, x, y, toX, toY, ticks, peak, radius, damage) => this.combat.lob(item, x, y, toX, toY, ticks, peak, radius, damage),
      twister: (item, x, y, toX, toY, speed, damage, linger, width) => this.combat.twister(item, x, y, toX, toY, speed, damage, linger, width),
      // Where a player was `ago` ticks back (as far back as is remembered), or is now.
      playerWas: (id, ago) => this.playersPast.at(this.tick - ago)?.get(id) ?? this.players.get(id)?.position,
      addRock: (kind, x, y) => this.logWorldEvent({ t: 'add', e: entityToState(createEntity(this.nextEntity++, kind, x, y, 0, NO_ITEM)) }, tick),
    }
  }

  // Tells a player's page about the creatures of a set near it (animals or monsters) that it has not been told about, or
  // that have changed (as `news` has it, worked out once a tick for everyone), and that the ones it knew of that are no
  // longer near are gone (as `gone` puts it, with the damage of the blow if one was killed). `sent` is what the page has
  // been told of each. Gives where the near ones are, for the state message.
  private syncNear<C extends Creature>(
    player: ServerPlayer,
    set: CreatureSet<C> | undefined,
    sent: Map<number, string>,
    news: (creature: C) => CreatureNews,
    gone: (id: number, died: number | undefined) => StreamEvent,
  ): Array<[number, number, number]> {
    if (!set) return []
    const near = set.inChunks(player.chunks)
    const seen = new Set<number>()
    for (const creature of near) {
      seen.add(creature.id)
      const { key, event } = news(creature)
      if (sent.get(creature.id) === key) continue
      sent.set(creature.id, key)
      player.outbox.push(event)
    }
    for (const id of [...sent.keys()]) {
      if (seen.has(id)) continue
      sent.delete(id)
      player.outbox.push(gone(id, set.killedBy(id)))
    }
    return near.map((creature) => [creature.id, creature.x, creature.y])
  }

  // Grass grows back (see GRASS_SPREAD_TICKS), in the chunks players are near, in the biomes it grows back in (and
  // berry bushes likewise).
  private spreadGrass(tick: number): void {
    if (!this.plants) return
    if (tick % GRASS_SPREAD_TICKS === 0) this.spreadWild(tick, ['grass'], 'grass', GRASS_MAX_PER_CHUNK, GRASS_PATCH_MAX)
    if (tick % BERRY_SPREAD_TICKS === 0) this.spreadWild(tick, ['bush', 'sprout'], 'sprout', BERRY_MAX_PER_CHUNK, BERRY_PATCH_MAX)
    if (tick % REGROW_CHECK_TICKS === 0) this.regrowSpots(tick)
  }

  // Clay and sand come back (see REGROW_TICKS): on each spot the seed grew one on, in every chunk grown, once it has
  // been gone that long and nothing (a building, a floor, anyone) is on the spot.
  private regrowSpots(tick: number): void {
    for (const chunk of this.generated.keys()) {
      let spots = this.regrowable.get(chunk)
      if (!spots) {
        spots = this.generatedOf(chunk).entities.filter((state) => REGROW_TICKS[state.kind] !== undefined).map((state) => ({ x: state.x, y: state.y, kind: state.kind }))
        this.regrowable.set(chunk, spots)
      }
      for (const spot of spots) {
        const key = tileKey(spot.x, spot.y)
        const there = this.world.entityAt(spot.x, spot.y)
        if (there?.kind === spot.kind) {
          this.regrowGone.delete(key)
          continue
        }
        const since = this.regrowGone.get(key)
        if (since === undefined) {
          this.regrowGone.set(key, tick)
          continue
        }
        if (tick - since < REGROW_TICKS[spot.kind]! || there || this.world.floorAt(spot.x, spot.y)) continue
        if ([...this.players.values()].some((player) => playerOverlapsTile(player.position, spot.x, spot.y))) continue
        this.regrowGone.delete(key)
        this.logWorldEvent({ t: 'add', e: entityToState(createEntity(this.nextEntity++, spot.kind, spot.x, spot.y, 0, NO_ITEM)) }, tick)
      }
    }
  }

  // In each chunk someone is near with fewer than `max` of `kinds`, one more (as `grows`): beside one it has, or with
  // none, anywhere in it. Not on water, in the clearing round the spawn, or near anything a player put down; and, with a
  // `patch` size, not beside one that is already in a patch that big.
  private spreadWild(tick: number, kinds: readonly BuildingKind[], grows: BuildingKind, max: number, patch: number): void {
    const clearing = this.plantGeneration.spawnClearing
    const near = (x: number, y: number, radius: number, test: (entity: Entity) => boolean): number => {
      let found = 0
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const entity = this.world.entityAt(x + dx, y + dy)
          if (entity && test(entity)) found++
        }
      }
      return found
    }
    const built = (entity: Entity): boolean => !BUILDINGS[entity.kind].natural
    const inClearing = (x: number, y: number): boolean => Math.abs(x) <= clearing && Math.abs(y) <= clearing
    const chunks = new Set([...this.subscribers.keys()].filter((chunk) => this.subscribers.get(chunk)?.size))
    for (const chunk of this.builtChunks(tick)) chunks.add(chunk)
    for (const chunk of [...chunks].sort((a, b) => a - b)) {
      const wild = (this.world.chunk(chunk)?.entities ?? []).filter((entity) => kinds.includes(entity.kind))
      if (wild.length >= max) continue
      let x: number
      let y: number
      // Spreading from one in a farm or a base (planted, or there first): it grows on there.
      let tended = false
      if (wild.length > 0) {
        const from = wild[this.rng.nextInt(wild.length)]
        const [dx, dy] = NEIGHBOURS[this.rng.nextInt(NEIGHBOURS.length)]
        x = from.x + dx
        y = from.y + dy
        if (patch > 0 && this.patchSize(from.x, from.y, kinds, patch) >= patch) continue
        tended = inClearing(from.x, from.y) || near(from.x, from.y, WILD_KEEP_CLEAR, built) > 0
      } else {
        const { cx, cy } = chunkCoords(chunk)
        x = cx * CHUNK_SIZE + this.rng.nextInt(CHUNK_SIZE)
        y = cy * CHUNK_SIZE + this.rng.nextInt(CHUNK_SIZE)
      }
      // Nothing grows up through a floor.
      if (!isInsideWorld(x, y) || chunkOfTile(x, y) !== chunk || this.world.entityAt(x, y) || this.world.floorAt(x, y) || waterAt(this.terrain, x, y)) continue
      // Never onto sand, or the mountains' rock and snow, however it came to be there.
      if (!canGrowAt(this.terrain, x, y)) continue
      if (!tended) {
        if (inClearing(x, y)) continue
        if (!biomeAt(this.terrain, x, y)?.regrows.includes(grows === 'grass' ? 'grass' : 'bush')) continue
        if (near(x, y, WILD_KEEP_CLEAR, built) > 0) continue
      }
      this.logWorldEvent({ t: 'add', e: entityToState(createEntity(this.nextEntity++, grows, x, y, 0, NO_ITEM)) }, tick)
    }
  }

  // How many of `kinds` are in the patch a tile is in (touching, corners too), counting up to `limit`.
  private patchSize(x: number, y: number, kinds: readonly BuildingKind[], limit: number): number {
    const seen = new Set<string>([`${x},${y}`])
    const queue: Array<[number, number]> = [[x, y]]
    for (let i = 0; i < queue.length && seen.size < limit; i++) {
      const [px, py] = queue[i]
      for (const [dx, dy] of NEIGHBOURS) {
        const key = `${px + dx},${py + dy}`
        if (seen.has(key)) continue
        const entity = this.world.entityAt(px + dx, py + dy)
        if (!entity || !kinds.includes(entity.kind)) continue
        seen.add(key)
        queue.push([px + dx, py + dy])
      }
    }
    return Math.min(seen.size, limit)
  }

  // A player picks up every item on the ground within PICKUP_RADIUS that has lain there PICKUP_DELAY_TICKS, as much of
  // it as fits (but not one bound to someone else: see `bound`); what does not fit stays where it is.
  private pickUp(player: ServerPlayer, tick: number): void {
    const { x, y } = player.position
    let changed = false
    for (const chunk of chunksAround(chunkOfTile(tileOfUnits(x), tileOfUnits(y)), 1)) {
      for (const drop of this.world.dropsInChunk(chunk)) {
        if (tick - drop.born < PICKUP_DELAY_TICKS) continue
        if ((drop.x - x) ** 2 + (drop.y - y) ** 2 > PICKUP_RADIUS * PICKUP_RADIUS) continue
        // One left for someone else is theirs alone.
        const owner = this.bound.get(drop.id)
        if (owner !== undefined && owner !== player.name.toLowerCase()) continue
        const taken = addItems(player.inventory, drop.item, drop.count)
        if (taken === 0) continue
        changed = true
        this.logWorldEvent(taken === drop.count ? { t: 'drop-', id: drop.id } : { t: 'drop=', id: drop.id, count: drop.count - taken }, tick)
      }
    }
    if (changed) player.outbox.push(this.inventoryEvent(player.inventory, tick))
  }

  private pushSnapshot(player: ServerPlayer, chunk: number, tick: number): void {
    const { entities, links, drops } = this.world.snapshotChunk(chunk)
    const parts = Math.max(
      1,
      Math.ceil(entities.length / SNAPSHOT_ENTITIES_PER_PART),
      Math.ceil(links.length / SNAPSHOT_LINKS_PER_PART),
      Math.ceil(drops.length / SNAPSHOT_DROPS_PER_PART),
    )
    for (let part = 0; part < parts; part++) {
      player.outbox.push({
        k: 'chunk',
        tick,
        chunk,
        entities: entities.slice(part * SNAPSHOT_ENTITIES_PER_PART, (part + 1) * SNAPSHOT_ENTITIES_PER_PART),
        links: links.slice(part * SNAPSHOT_LINKS_PER_PART, (part + 1) * SNAPSHOT_LINKS_PER_PART),
        drops: drops.slice(part * SNAPSHOT_DROPS_PER_PART, (part + 1) * SNAPSHOT_DROPS_PER_PART),
        last: part === parts - 1,
      })
    }
  }

  private subscribersOf(chunk: number): Set<ServerPlayer> {
    let set = this.subscribers.get(chunk)
    if (!set) this.subscribers.set(chunk, (set = new Set()))
    return set
  }

  private sendRoom(): void {
    const room = { k: 'room', host: this.host ?? '', pvp: this.pvp, items: this.itemSpawning, dayNight: this.dayNight, clock: { ...this.clock } } as const
    for (const player of this.players.values()) player.outbox.push(room)
  }

  // The time of day now (see daylight.ts).
  timeOfDay(): number {
    return timeOfDay(this.clock, this.tick)
  }

  // Someone slept in a bed: at night (with day and night on), the morning comes, for everyone.
  // A player lies down in a bed: moved onto it at once (lying there SLEEP_TICKS, every page shows, and then up on top
  // of it), and at night it is morning.
  private sleptIn(player: ServerPlayer, bed: { x: number; y: number }): void {
    this.moveTo(player, tileMiddle(bed.x, bed.y))
    const event = { k: 'sleep' as const, id: player.id, x: bed.x, y: bed.y, ticks: SLEEP_TICKS }
    for (const other of this.players.values()) other.outbox.push(event)
    this.slept()
  }

  private slept(): void {
    if (!this.dayNight || !isNight(this.timeOfDay())) return
    this.clock = clockFrom(this.clock, this.tick, { time: 0 })
    this.sendRoom()
  }

  // ---- players hurting each other

  // The players other than `except` near a point, where they were at the end of tick `seen` (or are now): none while
  // players cannot hurt each other.
  private playersNear(point: PlayerPosition, reach: number, seen: number | undefined, except: number): Array<{ id: number; x: number; y: number }> {
    if (!this.pvp) return []
    const then = this.playersPast.at(seen)
    const found: Array<{ id: number; x: number; y: number }> = []
    for (const player of this.players.values()) {
      if (player.id === except) continue
      const spot = then?.get(player.id) ?? player.position
      if (Math.hypot(spot.x - point.x, spot.y - point.y) <= reach + PLAYER_HALF_SIZE) found.push({ id: player.id, x: spot.x, y: spot.y })
    }
    return found
  }

  // A player is hurt (less what their armour stops, but always at least 1; `pierce`: all of it, armour or not, like the
  // cold): knocked back, or, with no health left, back where they last slept (or the spawn) with all of it. Everyone
  // is told, to show it.
  private hurtPlayer(id: number, damage: number, from: PlayerPosition, knockback: number, pierce = false, poison = false): void {
    const player = this.players.get(id)
    if (!player) return
    // Leaping, rushing or dashing (see combat.ts): nothing hurts them.
    const tick = this.tick + 1
    if (tick <= (player.invulnerableUntil ?? -1)) return
    // Just hurt: a moment's grace (but not from the cold).
    if (!pierce) {
      if (tick < player.graceUntil) return
      player.graceUntil = tick + HURT_GRACE_TICKS
    }
    // (Armour worn, with a whole set's bonus, and armour from what they ate.)
    const amount = pierce ? Math.max(1, Math.round(damage)) : damageAfterArmor(damage, wornArmor(player.inventory).defense + setBonus(player.inventory).armor + armorFromEffects(player))
    player.health -= amount
    const died = player.health <= 0
    if (died) {
      player.health = playerMaxHealth(player.inventory, player.truesight)
      player.body = BODY_NORMAL
      // What they ate is done with.
      if (player.effects && player.effects.length > 0) {
        player.effects = []
        player.outbox.push(effectsEvent(player, tick))
      }
      // Woken where they last slept, as a respawn from the menu puts them there (see `moveTo`).
      this.moveTo(player, this.wakingPlace(player))
      // The wolves that got them leave off the chase.
      this.animals?.forgetPlayer(id)
    } else if (knockback > 0) {
      const dx = player.position.x - from.x
      const dy = player.position.y - from.y
      const length = Math.hypot(dx, dy) || 1
      player.slide = {
        vx: Math.round((dx / length) * (knockback / KNOCKBACK_TICKS)),
        vy: Math.round((dy / length) * (knockback / KNOCKBACK_TICKS)),
        ticks: KNOCKBACK_TICKS,
      }
    }
    for (const other of this.players.values()) other.outbox.push({ k: 'hurt', id, amount, died, ...(poison ? { poison: true } : {}) })
  }

  // Where a knocked-out player wakes up: beside the bed they last slept in, if it is still there; else the
  // spawn.
  private wakingPlace(player: ServerPlayer): PlayerPosition {
    return this.bedPlace(player) ?? { ...PLAYER_SPAWN }
  }

  // The bed a player last slept in, if it is still there (else they are told they have none).
  private bedPlace(player: ServerPlayer): PlayerPosition | undefined {
    const bed = player.bed ? this.world.entityAt(player.bed.x, player.bed.y) : undefined
    if (!player.bed || !isBedKind(bed?.kind)) {
      player.bed = undefined
      return undefined
    }
    return tileMiddle(player.bed.x, player.bed.y)
  }

  // Puts a player somewhere else at once (respawning from the menu, waking up knocked out): off any raft, no longer knocked along or pulled by
  // a rope, and the inputs they already sent dropped (they were for where they were), so their page starts again from
  // there. A rope they held snaps once they are far enough from what is on it (LEAD_BREAK).
  private moveTo(player: ServerPlayer, position: PlayerPosition): void {
    player.position = { ...position }
    player.aboard = undefined
    player.slide = undefined
    player.rope = undefined
    player.inputs = []
    // Their pet jumps to them there.
    this.pets.ownerMoved(player.id, player.position, this.tick + 1, this.petBlocked(this.tick + 1))
  }

  // What the pets need from the room on a tick: the players (each with their pet slot), what a pet that walks cannot
  // walk into, and the animals and monsters to fight (each with whom it is after, and the last attack it made).
  private petContext(tick: number): PetContext {
    const foes: FoeSet[] = []
    const animals = this.animals
    const monsters = this.monsters
    if (animals) {
      const foe = (animal: Animal): Foe => ({
        id: animal.id,
        x: animal.x,
        y: animal.y,
        halfSize: animal.def.halfSize,
        after: animal.target,
        ...(animal.target !== 0 && (animal.bitAt !== undefined || animal.roll) ? { attacked: { player: animal.target, at: animal.roll?.at ?? animal.bitAt ?? 0 } } : {}),
        hostile: animal.def.hunt !== undefined,
      })
      foes.push({ key: 'animals', all: () => animals.list().map(foe), get: (id) => { const animal = animals.get(id); return animal ? foe(animal) : undefined } })
    }
    if (monsters) {
      const foe = (monster: Monster): Foe => ({
        id: monster.id,
        x: monster.x,
        y: monster.y,
        halfSize: monster.def.halfSize,
        after: monster.target,
        // (A boss fights whoever it is after all the while.)
        ...(monster.def.boss && monster.target !== 0 ? { attacked: { player: monster.target, at: tick } } : monster.attacked ? { attacked: monster.attacked } : {}),
        hostile: !isBee(monster) || monster.target !== 0,
      })
      foes.push({ key: 'monsters', all: () => monsters.list().map(foe), get: (id) => { const monster = monsters.get(id); return monster ? foe(monster) : undefined } })
    }
    const setOf = (key: 'animals' | 'monsters'): CreatureSet<Animal> | CreatureSet<Monster> | undefined => (key === 'animals' ? animals : monsters)
    return {
      tick,
      players: [...this.players.values()],
      blocked: this.petBlocked(tick),
      foes,
      aboard: (id) => {
        const aboard = this.players.get(id)?.aboard
        const raft = aboard ? this.rafts.get(aboard.raft) : undefined
        return aboard && raft ? { raft: raft.id, pose: raft, at: { x: aboard.x, y: aboard.y } } : undefined
      },
      hurt: (key, id, damage, from, knockback, owner) => {
        const set = setOf(key)
        const where = set?.where(id)
        const drops = set?.damage(id, damage, from, tick, { knockback }, owner)
        if (drops && where) giveDrops({ ...this.commandContext(tick), drops: this.dropping() }, where, id, drops)
      },
      poison: (key, id, perSecond, ticks, owner) => setOf(key)?.afflict(id, 'poison', perSecond, ticks, tick, owner),
    }
  }

  // What a pet that walks cannot walk into: as for a monster, water, the dungeons' walls, ground not grown yet, and
  // anything solid or that fences animals in.
  private petBlocked(tick: number): IsSolid {
    void tick
    return (x, y) => {
      if (!isInsideWorld(x, y) || !this.grown.has(chunkOfTile(x, y)) || groundBlocks(this.terrain, x, y) || dungeonBlocks(x, y)) return true
      const grave = graveyardBoxes(this.terrain, x, y)
      if (grave) return grave
      const entity = this.world.entityAt(x, y)
      if (!entity) return false
      return BUILDINGS[entity.kind].solid || BUILDINGS[entity.kind].blocksAnimals
    }
  }

  // A tick of what is working on the animals and the monsters (see CreatureSet.stepEffects): poison hurting them
  // through any armour, for whoever's pet poisoned them (what it kills drops on the ground round it).
  private stepCreatureEffects(tick: number): void {
    const sets: Array<CreatureSet<Animal> | CreatureSet<Monster>> = []
    if (this.animals) sets.push(this.animals)
    if (this.monsters) sets.push(this.monsters)
    for (const set of sets) {
      ;(set as CreatureSet<Animal | Monster>).stepEffects(
        tick,
        (creature, amount, by) => {
          const where = { x: creature.x, y: creature.y }
          const drops = set.damage(creature.id, amount, where, tick, { pierce: true, quiet: true, poison: true }, by)
          if (drops) giveDrops({ ...this.commandContext(tick), drops: this.dropping() }, where, creature.id, drops)
        },
        (creature, amount) => {
          const most = 'maxHp' in creature ? creature.maxHp : creature.def.hp
          creature.hp = Math.min(most, creature.hp + amount)
        },
      )
    }
  }

  // Tells everyone what each player holds and wears when it changes (and a new player about everyone: see `join`).
  private sendGear(players: readonly ServerPlayer[]): void {
    for (const player of players) {
      const gear = gearOf(player)
      const key = `${gear.held}|${gear.armor.join(',')}`
      if (key === player.gearSent) continue
      player.gearSent = key
      for (const other of this.players.values()) other.outbox.push({ k: 'gear', id: player.id, ...gear })
    }
  }

  private sendRoster(): void {
    const players = [...this.players.values()].map((player): [number, string] => [player.id, player.name])
    for (const player of this.players.values()) player.outbox.push({ k: 'roster', players })
  }

  // Sends what was logged for the player on this tick, in as many messages as it takes, the last saying that the log
  // is complete up to `tick`. A tick with nothing logged sends nothing: the state message says how far the log goes.
  private flush(player: ServerPlayer, tick: number): void {
    if (player.outbox.length === 0) return
    const events = player.outbox
    player.outbox = []
    let batch: StreamEvent[] = []
    let size = 0
    for (const event of events) {
      const length = JSON.stringify(event).length + 1
      if (batch.length > 0 && size + length > MAX_PACKET_CHARS) {
        player.log.send({ ev: batch })
        batch = []
        size = 0
      }
      batch.push(event)
      size += length
    }
    player.log.send({ th: tick, ev: batch })
  }
}

// What the pages are told of a creature on a tick: what it is, as text to compare with what a page was told before, and
// the event telling it.
type CreatureNews = { key: string; event: StreamEvent }

// The news of each creature of a set, worked out the first time it is asked for on a tick and kept for the tick, so it
// costs the same however many players are near it.
function newsOf<C extends Creature, I>(info: (creature: C) => I, event: (info: I) => StreamEvent): (creature: C) => CreatureNews {
  const known = new Map<number, CreatureNews>()
  return (creature) => {
    let news = known.get(creature.id)
    if (!news) {
      const told = info(creature)
      news = { key: JSON.stringify(told), event: event(told) }
      known.set(creature.id, news)
    }
    return news
  }
}

// The player behind what happens with nobody's hand in it (what a creature shot dead drops).
const NOBODY: CommandContext['player'] = { id: 0, position: { x: 0, y: 0 }, inventory: createInventory(0), lastPunchTick: 0, using: 0, attackReadyAt: 0 }

// What a player holds and wears, as item IDs (0 for nothing).
function gearOf(player: ServerPlayer): { held: number; armor: number[] } {
  const slot = player.holding >= 0 ? player.inventory.slots[player.holding] : undefined
  return {
    held: slot && slot.count > 0 ? slot.item : 0,
    armor: [0, 1, 2].map((i) => {
      const worn = player.inventory.slots[ARMOR_SLOT + i]
      return worn && worn.count > 0 ? worn.item : 0
    }),
  }
}

// A player as saved: where they are (outside the way into the dungeon they are in, if they are in one), their health,
// and their inventory by item key.
function playerSave(player: ServerPlayer, terrain: Terrain): PlayerSave {
  const dungeon = dungeonKindAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
  const inDungeon = dungeon !== undefined
  const where = (inDungeon ? Dungeons.outside(terrain, dungeon) : undefined) ?? player.position
  return {
    x: where.x,
    y: where.y,
    ...(player.bed ? { bed: [player.bed.x, player.bed.y] as [number, number] } : {}),
    health: player.health,
    inventory: player.inventory.slots.map((slot) => (slot.count > 0 ? [getItem(slot.item).key, slot.count] : null)),
    ...(player.aboard && !inDungeon ? { aboard: [player.aboard.raft, player.aboard.x, player.aboard.y] as [number, number, number] } : {}),
    ...(player.truesight ? { truesight: true as const } : {}),
  }
}

// What the seed grows in a chunk the first time anyone comes near it: its plants and the pieces of flint lying in the
// ground (with IDs 0, 1, 2... to be added to the chunk's block), and a checksum of them, to tell when a save is loaded
// with a world generator that grows something else there now. (Flint used to lie about as items on the ground, `drops`;
// a world saved then still has them.)
function generatedIn(terrain: Terrain, chunk: number, rates: PlantGeneration): { entities: EntityState[]; drops: DropState[]; checksum: number } {
  const { cx, cy } = chunkCoords(chunk)
  const plants = plantsInChunk(terrain, cx, cy, rates).map((plant, i) => entityToState(createEntity(i, plant.kind, plant.x, plant.y, 0, NO_ITEM)))
  const flint = itemId('flint')
  const pieces = flintInChunk(terrain, cx, cy, rates).map(({ x, y }, i) => entityToState(createEntity(plants.length + i, 'loose', tileOfUnits(x), tileOfUnits(y), 0, flint)))
  const entities = [...plants, ...pieces]
  const drops: DropState[] = []
  const values: number[] = [entities.length, drops.length]
  for (const state of entities) values.push(BUILDINGS[state.kind].code, state.x, state.y)
  for (const [, , , x, y] of drops) values.push(x, y)
  return { entities, drops, checksum: hashInts(...values) }
}
