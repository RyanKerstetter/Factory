import { separateBodies, type Body } from './creatures/bodies.ts'
import {
  AMMO_SLOT,
  copySlots,
  copyValue,
  sameValue,
  slotsChanged,
  type SlotsCopy,
  getItem,
  itemByKey,
  BUILDINGS,
  isBedKind,
  clockFrom,
  isNight,
  timeOfDay,
  type Clock,
  type StateMessage,
  type BuildingKind,
  dropToState,
  playerMaxHealth,
  setBonus,
  TPS,
  waterAt,
  withPush,
  SLEEP_TICKS,
  moveBox,
  PLAYER_HALF_SIZE,
  PLAYER_MASS,
  entityToState,
  Rng,
  chunkDistance,
  chunkOfTile,
  chunksAround,
  chunksOfWorldEvent,
  createEntity,
  dataKeys,
  DEFAULT_PLANT_GENERATION,
  DROP_LIFETIME_TICKS,
  PICKUP_DELAY_TICKS,
  PICKUP_RADIUS,
  itemId,
  slowIn,
  addItems,
  type PlantGeneration,
  coldLevel,
  coldSpeedPercent,
  bodyTenths,
  wornArmor,
  damageAfterArmor,
  driftBody,
  warmthAround,
  BODY_NORMAL,
  COLD_DAMAGE,
  COLD_DAMAGE_EVERY,
  terrainOf,
  type Terrain,
  type TerrainSettings,
  isInDungeons,
  islandChunks,
  groundBlocks,
  inventoryDataToWire,
  inventoryToWire,
  setSlot,
  bugOfItem,
  applyWorldEvent,
  FactoryWorld,
  HASH_INTERVAL,
  MAX_COMMAND_LEAD,
  MAX_INPUTS_PER_TICK,
  INPUT_BACKLOG_TICKS,
  MAX_QUEUED_INPUTS,
  PLAYER_SPAWN,
  solidIn,
  fromRaft,
  HURT_GRACE_TICKS,
  dungeonBlocks,
  type ItemId,
  pushOf,
  withoutPush,
  SUBSCRIBE_RADIUS,
  tileOfUnits,
  type Command,
  type Inventory,
  type IsSolid,
  type LinkResult,
  type PlayerPosition,
  type Refusal,
  type RequestMessage,
  type StreamEvent,
  type WorldEvent,
  tileMiddle,
  pipeFlow,
} from '@factory/shared'
import { Bees } from './creatures/bees.ts'
import type { Mob } from './creatures/mob.ts'
import { Mobs, type MobContext } from './creatures/mobs.ts'
import { Combat } from './combat/combat.ts'
import { Rafts } from './players/rafts.ts'
import { PositionHistory } from './creatures/creatures.ts'
import { Dungeons } from './world/dungeons.ts'
import { Pets, type Pet } from './creatures/pets.ts'
import { Bugs, type Bug } from './creatures/bugs.ts'
import { handCraft, isRoomCommand, runCommand, type RoomCommand } from './commands/commands.ts'
import { scatterAt } from './combat/drops.ts'
import { Pipes } from './buildings/pipes.ts'
import { armorFromEffects, effectsEvent, stepEffects } from './combat/effects.ts'
import { linkFromSave, linkToSave, remapPlayer, remapsFrom, type PlayerSave, type WorldSave } from './save/save.ts'
import { flush, gearOf, newPlayer, playerSave, PUSH_ALLOWANCE, PUSH_REFILL, tellAll, type PlayerTransport, type ServerPlayer } from './players/server-player.ts'
import { ChunkGrowth, type RoomIds } from './world/chunk-growth.ts'
import { WildGrowth } from './world/wild-growth.ts'
import { makeContexts, type RoomContexts, type RoomParts } from './room-contexts.ts'
import { ChunkSync, CreatureNews, tellCreatures, type CreatureFeed } from './chunk-sync.ts'
import { resetGates, spreadBorderHeat, Upkeep } from './buildings/upkeep.ts'
import { ServerMachines } from './buildings/server-machines.ts'
import { Digging } from './players/digging.ts'
import { PlayerMoves } from './players/player-moves.ts'
import { Warps } from './players/warps.ts'
import { Fishing } from './players/fishing.ts'
import { SAVE_VERSION } from './save/save-schema.ts'

// An attack waits for the input it was made at (its `at`) to be played, but no longer than this many ticks past its own
// tick (an input lost for good, or a page sending nonsense).
const ATTACK_INPUT_WAIT_TICKS = 10
// How many ticks a knockback takes.
const KNOCKBACK_TICKS = 5

type QueuedCommand = { tick: number; playerId: number; seq: number; command: Command; late: boolean }

export type GameRoomOptions = {
  // Keep a copy of each chunk at the ticks its hash is sent, so a client that disagrees can be shown the server's
  // copy to compare with (development only: it costs a snapshot per chunk per HASH_INTERVAL).
  keepDumps?: boolean
  // What the world has in it (never the rules it is played by, which are always the game's own). `plants`: whether
  // anything grows (trees, bushes, rocks, the camps and hives, on the islands when the world is made and in any other
  // chunk the first time a player comes near it, and grass and berries growing back; on unless turned off: a plain with
  // nothing on it, to build on). `animals`: whether animals and monsters turn up by themselves at all (on wherever
  // plants grow, unless given), and `wildAnimals`: whether they keep turning up (a new world's herds, wild herds coming
  // along, a camp's keepers; on unless turned off: a world with only the creatures put down in it).
  plants?: boolean
  // How much grows, where it differs from DEFAULT_PLANT_GENERATION.
  plantGeneration?: Partial<PlantGeneration>
  // How big the world is and how ragged its coasts are (DEFAULT_TERRAIN where not given; see terrain.ts).
  terrain?: Partial<TerrainSettings>
  // The world's name, as the menu shows it.
  name?: string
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
// The fewest ticks between two resyncs of the same chunk for the same client.
const RESYNC_COOLDOWN = HASH_INTERVAL
// How often a player with a pipe open is told what its network holds (if that has changed), in ticks.
const PIPE_INFO_EVERY = 10

// What a tick does, in this order (each a method of the room's: see `steps`):
//   machines      the buildings the server alone runs (the work stations, the altars: see server-machines.ts)
//   movement      every player's movement inputs are played
//   rafts         the rafts drift, and are pulled on their ropes
//   fishing       every fishing line out: a fish biting, and the fish on a line fought (see fishing.ts)
//   handCrafting  what is being made by hand
//   bodies        the cold, and what players ate working on them
//   dungeons      players stepping into and out of the dungeon
//   knockbacks    knockbacks carrying players on
//   pickups       players picking up what they walk over; what has lain too long is gone
//   commands      the commands due on this tick, in order of (tick, player, sequence)
//   creatures     the animals, monsters, bees, pets and bugs
//   combat        what is in flight, and the later hits of attacks
//   wild          what grows back by itself
//   buildings     heat over chunk edges, healing, lent tools coming back, gates
//   warps         players travelling between waystones
//   phaseA        every chunk moves the buildings that run in lockstep on (as every page does)
//   phaseB        the links move items between buildings, then the pipes' networks move liquids
//   phaseC        the tick is done: hashes, which pages simulate which chunks, and each page's log and state
export const TICK_STEPS = [
  'machines',
  'movement',
  'rafts',
  'fishing',
  'handCrafting',
  'bodies',
  'dungeons',
  'knockbacks',
  'pickups',
  'commands',
  'creatures',
  'combat',
  'wild',
  'buildings',
  'warps',
  'phaseA',
  'phaseB',
  'phaseC',
] as const
export type TickStep = (typeof TICK_STEPS)[number]

// What must come before what in a tick, and why: checked when this module loads, so a step moved to where it breaks one
// of these fails at once (and anything else about the order is free to change).
export const TICK_ORDER: ReadonlyArray<readonly [TickStep, TickStep, string]> = [
  ...TICK_STEPS.slice(1).map(
    (step) =>
      [
        'machines',
        step,
        'the buildings the server alone runs go first: whatever else is done to them on a tick is sent as they are at its end, which is where every page draws them on from',
      ] as const,
  ),
  ['movement', 'fishing', 'a fish on a line is pulled toward where its player stands once the movement step has moved them'],
  ['movement', 'commands', 'an attack made at an input waits for that input to be played (see inputReached), which the same tick may do'],
  ['commands', 'phaseA', 'what a command does to a building is done before it steps, as every page does it (its log comes before the step)'],
  ['buildings', 'phaseA', 'the heat of a fire over a chunk edge (border) is set before the buildings step on it, as every page has it'],
  ['phaseA', 'phaseB', 'the links and pipes move what the buildings left, as every page does'],
  ...TICK_STEPS.slice(0, -1).map((step) => [step, 'phaseC', 'the hashes and what the pages are sent are of the whole tick'] as const),
]
for (const [first, then, why] of TICK_ORDER) {
  if (TICK_STEPS.indexOf(first) > TICK_STEPS.indexOf(then)) throw new Error(`The tick's "${first}" must come before its "${then}": ${why}.`)
}

// One game: its world, its players, and the tick that moves them on (see TICK_STEPS).
export class GameRoom {
  readonly world = new FactoryWorld()
  tick = 0
  // When the room last had no players, for closing rooms nobody uses.
  emptySince: number | undefined = Date.now()
  // The IDs given out next (see chunk-growth.ts).
  private readonly ids: RoomIds = { entity: 1, link: 1, drop: 1 }
  private nextPlayer = 1
  private readonly players = new Map<number, ServerPlayer>()
  private commands: QueuedCommand[] = []
  // Which pages simulate which chunks, and what they are sent of them (see chunk-sync.ts).
  private readonly sync: ChunkSync
  // The land: the biomes, the sea, and how cold it is where.
  readonly terrain: Terrain
  // What the server does to the buildings by itself (healing, giving back tools lent: see upkeep.ts).
  private readonly upkeep = new Upkeep()
  // The buildings the server alone runs: the work stations and the altars (see server-machines.ts).
  private readonly machines = new ServerMachines()
  // The waystones, and players travelling between them (see warps.ts).
  private readonly warps: Warps
  // Every player's fishing line (see fishing.ts).
  private readonly fishing: Fishing
  // The mobs (see mobs.ts): the animals, and the monsters (the skeletons' and goblins' camps, the dungeon's guards and
  // bosses, and the bees out of their hives).
  readonly mobs: Mobs
  // Attacks, and the arrows, stones and spears in flight.
  readonly combat: Combat
  // The players' pets (see pets.ts).
  readonly pets = new Pets()
  // The bugs a spade turns up (see bugs.ts).
  readonly bugs: Bugs
  // The tiles dug up with a spade (see digging.ts).
  private readonly digging: Digging
  // The bees' colonies (see bees.ts).
  readonly bees: Bees
  // The copies of the dungeon players are in (see dungeons.ts).
  readonly dungeons: Dungeons
  // The rafts on the water (see rafts.ts).
  readonly rafts: Rafts
  // The pipes' networks (see pipes.ts), which the server alone runs.
  readonly pipes = new Pipes()
  // Each chunk's first growth, what the seed grows in it (see chunk-growth.ts); and what grows back by itself (see
  // wild-growth.ts).
  readonly growth: ChunkGrowth
  readonly wild: WildGrowth
  // The chunks with something built in them, and when that was worked out (see `builtChunks`); and the chunks the
  // players are in, on a tick (see `isActive`).
  private built: { at: number; chunks: ReadonlySet<number> } | undefined
  private near: { at: number; chunks: number[] } | undefined
  // The tick being worked on: what everything done now is done on, and logged at (the next tick, between two).
  private now = 1
  // The players, in the order they joined (made again as they come and go).
  private playerList: ServerPlayer[] = []
  // What loading a save had to say (a chunk grown differently than when it was saved), for the server's log.
  readonly loadWarnings: string[] = []
  // What the tests (and the tools in bench/) reach into the room for, the game never: here, typed, so a change to the room
  // that breaks one breaks it where it is compiled, not when it runs. And two things they can watch: every hit on a target
  // dummy (as the pages are told of it), and every command just before it runs.
  readonly testing = {
    // The mobs' context, for putting a herd down or stocking the world by hand.
    mobContext: (): MobContext => this.contexts.mobs,
    // A player hurt from a point, as a creature's blow hurts them.
    hurtPlayer: (id: number, damage: number, from: PlayerPosition, knockback = 0): void => this.hurtPlayer(id, damage, from, knockback),
    // Whether a tile stands in players' way.
    solid: (x: number, y: number): ReturnType<IsSolid> => this.solid(x, y),
    // The time of day set (ticks into it), as if the clock had come round to it.
    setTime: (time: number): void => {
      this.clock = { time, at: this.tick, speed: 1 }
    },
    // A world event done and logged on the next tick, as a command's are.
    logWorldEvent: (event: WorldEvent): void => this.logWorldEvent(event, this.tick + 1),
    onDummyHit: undefined as ((id: number, amount: number) => void) | undefined,
    onCommand: undefined as ((command: Command, player: ServerPlayer) => void) | undefined,
  }
  // What players cannot walk into, and how they move (see player-moves.ts).
  private readonly solid = solidIn(this.world, () => this.terrain)
  readonly moves: PlayerMoves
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
  // Where every player was over the last few ticks, so an attack is judged against where its player saw the others
  // (as for creatures: see creatures.ts).
  private readonly playersPast = new PositionHistory()
  // What the pages are told of the creatures near them, each kind (see CreatureNews), kept from tick to tick.
  private readonly creatureNews: readonly CreatureFeed[]
  // What each part of the room is handed from it (see room-contexts.ts), made once.
  private readonly contexts: RoomContexts

  constructor(
    readonly code: string,
    readonly seed: number,
    options: GameRoomOptions = {},
  ) {
    this.name = options.name ?? code
    this.sync = new ChunkSync(this.world, options.keepDumps ?? false)
    const plants = options.plants ?? true
    this.terrain = terrainOf(seed, options.terrain)
    this.growth = new ChunkGrowth(this.world, this.terrain, { ...DEFAULT_PLANT_GENERATION, ...options.plantGeneration }, this.ids, plants)
    // Whether creatures turn up by themselves (see GameRoomOptions): a new world's herds and wild ones coming along, and
    // a camp's keepers.
    const turnUp = (options.animals ?? plants) && (options.wildAnimals ?? true)
    this.mobs = new Mobs(seed, turnUp)
    this.bees = new Bees(this.mobs.monsters, seed)
    // Random numbers for what the room does by itself (grass spreading, bugs turning up), shared by both.
    const rng = new Rng((seed ^ 0x6a55) >>> 0)
    this.wild = new WildGrowth(this.growth, rng)
    this.dungeons = new Dungeons(seed)
    this.rafts = new Rafts(this.terrain)
    this.moves = new PlayerMoves(this.terrain, this.rafts, this.solid, slowIn(this.world))
    this.warps = new Warps(this.world, this.terrain, this.solid)
    this.fishing = new Fishing(seed)
    this.bugs = new Bugs(seed)
    this.digging = new Digging(this.terrain, this.bugs, rng)
    const { mobs, pets, bugs } = this
    this.creatureNews = [
      new CreatureNews('mob', mobs, (mob: Mob) => mobs.info(mob)),
      new CreatureNews('pet', pets, (pet: Pet) => pets.info(pet)),
      new CreatureNews('bug', bugs, (bug: Bug) => bugs.info(bug)),
    ]
    this.combat = new Combat(this.world, [this.mobs, this.bugs], {
      near: (point, reach, seen, except) => this.playersNear(point, reach, seen, except),
      hurt: (id, damage, from, knockback) => this.hurtPlayer(id, damage, from, knockback),
      position: (id) => this.players.get(id)?.position,
      // What a player hurts, a neutral pet of theirs goes for (see pets.ts).
      struck: (id, creatures, creature) => {
        if (creatures === this.mobs) this.pets.struck(id, creature, this.tick + 1)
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
    this.contexts = makeContexts(this.parts())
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

  // ---- players coming and going, and what they send

  join(name: string, transport: PlayerTransport): ServerPlayer {
    const player = newPlayer(this.nextPlayer++, name, transport)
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
        if (slot && item && i < player.inventory.slots.length) setSlot(player.inventory.slots[i], item.id, slot[1], slot[2])
      })
      if (saved.truesight) player.truesight = true
      const most = playerMaxHealth(player.inventory, player.truesight)
      player.health = saved.health > 0 ? Math.min(saved.health, most) : most
    }
    this.players.set(player.id, player)
    this.playerList = [...this.players.values()]
    this.namesById.set(player.id, name.toLowerCase())
    // What everyone already here holds and wears (theirs goes to everyone on the next tick).
    for (const other of this.players.values()) if (other !== player) player.page.outbox.push({ k: 'gear', id: other.id, ...gearOf(other) })
    this.host ??= name
    this.emptySince = undefined
    // The client starts on the tick that has just been run: the chunks it is sent are as they are at its end.
    player.page.outbox.push({
      k: 'welcome',
      tick: this.tick,
      playerId: player.id,
      seed: this.seed,
      code: this.code,
      name: this.name,
      terrain: this.terrain.settings,
    })
    player.page.outbox.push(this.inventoryEvent(player.inventory, this.tick))
    player.page.outbox.push({ k: 'waystones', list: this.warps.list() })
    const dug = this.digging.joinEvent()
    if (dug) player.page.outbox.push(dug)
    if (player.truesight) player.page.outbox.push({ k: 'sight' })
    this.updateChunks(player, this.tick)
    this.sendRoster()
    this.sendRoom()
    flush(player, this.tick)
    return player
  }

  leave(player: ServerPlayer): void {
    if (!this.players.delete(player.id)) return
    this.playerList = [...this.players.values()]
    // What this changes in the world, between two ticks, the pages do at the start of the next one (they may have
    // simulated the last one already, and would never do it).
    this.now = this.tick + 1
    // The tools Craft lent from their things come back with them; a warp they were on is called off.
    this.upkeep.returnLentTools(this.playerList, this.contexts.upkeep, player)
    if (player.warp) this.warps.end(player, false, this.players.values())
    // Animals and rafts they were leading are let go, the ropes back in their things (or at their feet, with no room).
    for (const { id, lead } of this.leads()) {
      if (lead.leader !== player.id) continue
      lead.leader = 0
      if (addItems(player.inventory, itemId('rope'), 1) > 0) continue
      scatterAt(this.contexts.drops, this.contexts.drops.drops, player.position, id, itemId('rope'), 1)
    }
    this.savedPlayers.set(player.name.toLowerCase(), playerSave(player, this.terrain))
    this.sync.forget(player)
    this.commands = this.commands.filter((queued) => queued.playerId !== player.id)
    if (this.players.size === 0) this.emptySince = Date.now()
    this.sendRoster()
    for (const other of this.players.values()) flush(other, this.tick)
  }

  // A request off the wire. Returns the answer to send back: the last request the room has everything up to.
  receiveRequest(player: ServerPlayer, message: RequestMessage): number {
    for (const { s, r } of player.page.requests.receive(message)) {
      if (r.k === 'bad') {
        player.page.outbox.push({ k: 'result', tick: this.tick + 1, seq: s, ok: false, why: 'invalid' })
      } else if (r.k === 'cmd') {
        // A command that arrives after its tick runs on the next one. One stamped too far ahead is turned down.
        const next = this.tick + 1
        const late = r.tick > this.tick + MAX_COMMAND_LEAD
        this.commands.push({ tick: late ? next : Math.max(next, r.tick), playerId: player.id, seq: s, command: r.c, late })
      } else if (player.page.chunks.has(r.chunk)) {
        const last = player.page.lastResync.get(r.chunk)
        if (last === undefined || this.tick - last >= RESYNC_COOLDOWN) {
          player.page.lastResync.set(r.chunk, this.tick)
          this.resendChunk(player, r.chunk)
          if (this.sync.keepDumps)
            player.page.outbox.push({ k: 'dump', tick: this.tick + 1, chunk: r.chunk, at: r.tick, dump: this.sync.dumpAt(r.chunk, r.tick) })
        }
      }
    }
    return player.page.requests.acknowledged
  }

  // Sends a chunk the player simulates again, as it is at the end of the next tick, in place of the player's copy.
  resendChunk(player: ServerPlayer, chunk: number): void {
    if (player.page.chunks.has(chunk)) player.page.resync.add(chunk)
  }

  receiveInputs(player: ServerPlayer, inputs: ReadonlyArray<[number, number]>): void {
    for (const [seq, keys] of inputs) {
      if (seq <= player.input.lastQueued) continue
      player.input.waiting.push([seq, keys])
      player.input.lastQueued = seq
    }
    if (player.input.waiting.length > MAX_QUEUED_INPUTS) player.input.waiting.splice(0, player.input.waiting.length - MAX_QUEUED_INPUTS)
  }

  receiveLogAck(player: ServerPlayer, seq: number): void {
    player.page.log.acknowledge(seq)
  }

  // Sends again whatever log messages have not been answered in time.
  resend(now = performance.now()): void {
    for (const player of this.players.values()) player.page.log.resend(now)
  }

  // ---- the tick

  // Moves the world on a tick: each of TICK_STEPS in turn (see each below).
  step(): void {
    this.now = this.tick + 1
    for (const step of TICK_STEPS) this.steps[step]()
  }

  private readonly steps: Readonly<Record<TickStep, () => void>> = {
    machines: () => this.machines.step(this.contexts.machines),
    movement: () => this.stepMovement(),
    rafts: () => this.stepRafts(),
    fishing: () => this.stepFishing(),
    handCrafting: () => this.stepHandCrafting(),
    bodies: () => this.stepBodies(),
    dungeons: () => this.dungeons.step(this.contexts.dungeons, this.playerList),
    knockbacks: () => this.stepKnockbacks(),
    pickups: () => this.stepPickups(),
    commands: () => this.stepCommands(),
    creatures: () => this.stepCreatures(),
    combat: () => this.stepCombat(),
    wild: () => this.wild.step(this.contexts.wild),
    buildings: () => this.stepBuildings(),
    warps: () => this.stepWarps(),
    phaseA: () => this.world.stepInterior(this.now, this.seed),
    phaseB: () => this.stepPhaseB(),
    phaseC: () => this.stepPhaseC(),
  }

  // Movement: an input a tick. Inputs that have queued up (two or more waiting, INPUT_BACKLOG_TICKS ticks running, or a
  // pile of them at once) are caught up on, MAX_INPUTS_PER_TICK a tick, so the server does not keep a player a few ticks
  // behind where they are (which would hold up everything they walk into, like picking things up); a single burst off
  // the network is not. A player whose body is freezing is slowed (their page slows them alike, by the body temperature
  // it is sent).
  private stepMovement(): void {
    const tick = this.now
    for (const player of this.playerList) {
      player.input.backlog = player.input.waiting.length >= 2 ? player.input.backlog + 1 : 0
      const catchUp = player.input.waiting.length > 3 || player.input.backlog >= INPUT_BACKLOG_TICKS
      if (catchUp) player.input.backlog = 0
      const plays = Math.min(player.input.waiting.length, catchUp ? MAX_INPUTS_PER_TICK : 1)
      const speed = coldSpeedPercent(bodyTenths(player.body))
      for (let i = 0; i < plays; i++) {
        // An attack made at an input already played waits to be made before any later input is: the step forward it
        // takes the player comes after it (see `attackWaiting`).
        if (this.attackWaiting(player, tick)) break
        const [seq, sent] = player.input.waiting.shift()!
        // A push beyond what the player may still push themselves is not played.
        const push = pushOf(sent)
        player.input.pushAllowance = Math.min(PUSH_ALLOWANCE, player.input.pushAllowance + Math.round(PUSH_REFILL / TPS))
        const keys = push && push.length > player.input.pushAllowance ? withoutPush(sent) : sent
        if (push && keys === sent) player.input.pushAllowance -= push.length
        // (Fishing, they are rooted: see fishing.ts.)
        this.moves.move(player, player.warp || player.fishing ? 0 : keys, speed)
        player.input.lastPlayed = seq
      }
    }
  }

  // The rafts drift and turn, and are pulled on their ropes, carrying whoever is aboard.
  private stepRafts(): void {
    this.rafts.step(this.moves.isWater)
    this.moves.towRafts(this.world, this.players, (anchor, raft) => scatterAt(this.contexts.drops, this.contexts.drops.drops, anchor, raft, itemId('rope'), 1))
    this.moves.carryAboard(this.playerList)
  }

  // Every fishing line out (see fishing.ts): a fish landed goes into its player's things (at their feet, with no room
  // there), and they are told how the fight ended.
  private stepFishing(): void {
    const tick = this.now
    for (const end of this.fishing.step(this.playerList, this.terrain, tick)) {
      const player = end.angler
      if (end.outcome === 'caught') {
        if (addItems(player.inventory, end.item, 1) > 0) player.page.outbox.push(this.inventoryEvent(player.inventory, tick))
        else scatterAt(this.contexts.drops, this.contexts.drops.drops, player.position, player.id, end.item, 1)
      }
      player.page.outbox.push({ k: 'fished', outcome: end.outcome, ...(end.outcome === 'caught' ? { item: end.item } : {}) })
    }
  }

  // Hand crafting goes on, for a player with their inventory open: what is being made by hand is made once its time is
  // up (and, if what it needs is gone by then, the rest is let go).
  private stepHandCrafting(): void {
    for (const player of this.playerList) {
      if (player.crafting.queue.length === 0) continue
      const before = copySlots(player.inventory)
      handCraft(player)
      if (slotsChanged(before, player.inventory)) player.page.outbox.push(this.inventoryEvent(player.inventory, this.now))
    }
  }

  // Bodies warm and cool towards the air round them (or a campfire); one in deadly cold loses health. And what they ate
  // works on them: food healing them over a while, poison hurting them (through any armour), and what has run out wears
  // off (their page is told).
  private stepBodies(): void {
    const tick = this.now
    const players = this.playerList
    for (const player of players) {
      const hall = this.dungeons.airAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
      player.body = driftBody(player.body, warmthAround(this.terrain, this.world, player.position, wornArmor(player.inventory).insulation, hall).target)
    }
    if (tick % COLD_DAMAGE_EVERY === 0) {
      for (const player of players) if (coldLevel(player.body) === 'deadly') this.hurtPlayer(player.id, COLD_DAMAGE, player.position, 0, true)
    }
    for (const player of players) {
      const heal = (amount: number): void => {
        player.health = Math.min(playerMaxHealth(player.inventory, player.truesight), player.health + amount)
      }
      const hurt = (amount: number): void => this.hurtPlayer(player.id, amount, player.position, 0, true, true)
      if (stepEffects(player, tick, heal, hurt)) player.page.outbox.push(effectsEvent(player, tick))
    }
  }

  // Knockbacks carry players on, a little each tick.
  private stepKnockbacks(): void {
    for (const player of this.playerList) {
      const slide = player.slide
      if (!slide) continue
      // Aboard a raft, they are knocked about its deck (never off it).
      if (player.aboard) this.moves.move(player, withPush(0, Math.atan2(slide.vy, slide.vx), Math.hypot(slide.vx, slide.vy)), 100)
      else player.position = moveBox(player.position, slide.vx, slide.vy, PLAYER_HALF_SIZE, this.moves.solidFor(player))
      if (--slide.ticks <= 0) player.slide = undefined
    }
  }

  // Players pick up what they walk over, and what has lain too long is gone. And never more health than they can have,
  // once they can have less (armour that gave more taken off).
  private stepPickups(): void {
    const tick = this.now
    const players = this.playerList
    for (const player of players) this.pickUp(player, tick)
    if (tick % HASH_INTERVAL === 0) {
      for (const drop of this.world.allDrops()) {
        if (tick - drop.born > DROP_LIFETIME_TICKS && !this.bound.has(drop.id)) this.logWorldEvent({ t: 'dropRemove', id: drop.id }, tick)
      }
      for (const id of [...this.bound.keys()]) if (!this.world.drop(id)) this.bound.delete(id)
    }
    for (const player of players) {
      const most = playerMaxHealth(player.inventory, player.truesight)
      if (player.mostHealth !== undefined && most < player.mostHealth) player.health = Math.min(player.health, most)
      player.mostHealth = most
    }
  }

  // The commands due, in order of (tick, player, sequence). An attack made at an input (its `at`) waits until that input
  // has been played (see `inputReached`).
  private stepCommands(): void {
    const tick = this.now
    const ready = (queued: QueuedCommand): boolean => queued.tick <= tick && this.inputReached(queued, tick)
    const due = this.commands.filter(ready)
    this.commands = this.commands.filter((queued) => !ready(queued))
    due.sort((a, b) => a.tick - b.tick || a.playerId - b.playerId || a.seq - b.seq)
    for (const queued of due) this.run(queued, tick)
  }

  // The animals, monsters and bees; nobody stands on anybody (players, animals and monsters that overlap are pushed
  // apart: see bodies.ts); what is working on the creatures (a pet's poison: through any armour; what it kills drops what
  // it drops on the ground); the pets follow their owners and fight for them; and the bugs crawl.
  private stepCreatures(): void {
    const tick = this.now
    this.mobs.step(this.contexts.mobs)
    this.bees.step(this.contexts.hives)
    this.separateBodies()
    this.stepCreatureEffects(tick)
    this.pets.step(this.contexts.pets)
    this.bugs.step({ tick, blocked: (x, y) => this.solid(x, y) !== false || waterAt(this.terrain, x, y) })
    this.mobs.remember(tick)
    this.pets.remember(tick)
    this.bugs.remember(tick)
  }

  // What is in flight, and the later hits of attacks. What comes down in water (an arrow over the sea) sinks, and is
  // gone. (The later hits can put things in their players' things, as a bug net's catch: each is told, as a command's
  // are.)
  private stepCombat(): void {
    const tick = this.now
    const dropAt = (item: ItemId, count: number, x: number, y: number): void => {
      if (waterAt(this.terrain, tileOfUnits(x), tileOfUnits(y))) return
      this.logWorldEvent({ t: 'dropAdd', drop: dropToState({ id: this.ids.drop++, item, count, x, y, born: tick }) }, tick)
    }
    const striking = new Map<ServerPlayer, SlotsCopy>()
    this.combat.step({
      tick,
      emit: this.contexts.drops.emit,
      dropAt,
      // What something shot dead drops lands on the ground, whatever the game does with what players knock loose.
      dummyHit: (id, amount) => this.dummyHit(id, amount),
      dropRound: this.contexts.dropRound,
      // A thrown spear stands stuck in the ground, on a tile with nothing else on it (else it lies there; in water it is
      // lost).
      stick: (item, x, y) => {
        const tx = tileOfUnits(x)
        const ty = tileOfUnits(y)
        const free =
          this.growth.isGrown(chunkOfTile(tx, ty)) &&
          !this.world.entityAt(tx, ty) &&
          !this.world.floorAt(tx, ty) &&
          !waterAt(this.terrain, tx, ty) &&
          !dungeonBlocks(tx, ty)
        if (free) this.logWorldEvent({ t: 'add', entity: entityToState(createEntity(this.ids.entity++, 'loose', tx, ty, 0, item)) }, tick)
        else dropAt(item, 1, x, y)
      },
      asPlayer: (id) => {
        const player = this.players.get(id)
        if (!player) return undefined
        if (!striking.has(player)) striking.set(player, copySlots(player.inventory))
        return this.contexts.command(player)
      },
    })
    for (const [player, before] of striking) if (slotsChanged(before, player.inventory)) player.page.outbox.push(this.inventoryEvent(player.inventory, tick))
  }

  // What the buildings do by themselves, or the server does to them: heat reaches over chunk edges; what was hit heals;
  // a work station a player has left gives back the tool it was lent; a shut gate a player walks over goes back to
  // opening by itself. What they change is logged like a command's.
  private stepBuildings(): void {
    const upkeep = this.contexts.upkeep
    spreadBorderHeat(upkeep)
    this.upkeep.heal(upkeep)
    this.upkeep.returnLentTools(this.playerList, upkeep)
    resetGates(this.playerList, upkeep)
  }

  // Players travelling between waystones (see warps.ts), and the list of waystones they are sent.
  private stepWarps(): void {
    this.warps.step(this.playerList, this.now, (player, position) => this.moveTo(player, position), this.players.values())
    this.warps.sendList(this.players.values())
  }

  // Phase B: the links, then the pipes' networks (see pipes.ts).
  private stepPhaseB(): void {
    const tick = this.now
    const results: LinkResult[] = []
    this.world.exchange(undefined, results)
    for (const result of results) this.sync.tellLinkResult(result, tick)
    this.pipes.step({ world: this.world, tick, flow: (id, liquid, delta) => this.logPipeFlow(id, liquid, delta, tick) })
  }

  // Phase C: the tick is done. Where everyone is now is remembered (for attacks judged against where they were seen),
  // and whoever is aboard a raft is where it has them (nothing but walking moves them on it). Then chunk hashes are
  // sent, pages start and stop simulating chunks as they move, and each page gets its batch of the log for the tick,
  // what it is to know of the creatures near it, and the state: where everyone is.
  private stepPhaseC(): void {
    const tick = this.now
    const players = this.playerList
    this.tick = tick
    this.playersPast.remember(
      tick,
      players.map((player) => ({ id: player.id, ...player.position })),
    )
    this.moves.carryAboard(players)
    this.sync.sendHashes(tick)
    // What each creature near anyone is, worked out once this tick however many players are near it (and compared with
    // what it was on the last: see CreatureNews), and where those near each player are.
    for (const news of this.creatureNews) news.begin()
    const sightings = new Map<number, ReturnType<typeof tellCreatures>>()
    for (const player of players) {
      this.updateChunks(player, tick)
      this.sendPipeInfo(player, tick)
      sightings.set(player.id, tellCreatures(this.creatureNews, player, tick))
      flush(player, tick)
    }
    for (const news of this.creatureNews) news.forgetKills()
    this.sendGear(players)
    const positions: Array<[number, number, number]> = players.map((player) => [player.id, player.position.x, player.position.y])
    const aboard: Array<[number, number]> = players.filter((player) => player.aboard).map((player) => [player.id, player.aboard!.raft])
    const fishing = this.fishing.lines(players, this.now)
    for (const player of players) {
      const flying = this.combat.inChunks(player.page.chunks, tick)
      player.page.transport.sendState({
        tick,
        logSeq: player.page.log.lastSeq,
        lastInput: player.input.lastPlayed,
        players: positions,
        health: player.health,
        body: bodyTenths(player.body),
        ...this.hallAirOf(player),
        ...sightings.get(player.id),
        ...(flying.length > 0 ? { shots: flying } : {}),
        ...this.moves.raftsNear(player),
        ...(aboard.length > 0 ? { aboard } : {}),
        ...(fishing.length > 0 ? { fishing } : {}),
        ...(player.aboard ? { standingOn: [player.aboard.raft, player.aboard.x, player.aboard.y] as [number, number, number] } : {}),
        ...(player.rope ? { rope: [Math.round(player.rope.x * 1000) / 1000, Math.round(player.rope.y * 1000) / 1000] as [number, number] } : {}),
        ...(player.crafting.queue.length > 0
          ? { crafting: [player.crafting.queue[0], player.crafting.ticks, player.crafting.queue.length] as [number, number, number] }
          : {}),
      })
    }
  }

  // Whether a command made at one of its player's inputs (an attack's `at`) can be run: that input has been played, or
  // it has waited ATTACK_INPUT_WAIT_TICKS for it. Any other command can.
  private inputReached(queued: QueuedCommand, tick: number): boolean {
    if (queued.command.k !== 'attack' || queued.command.at === undefined) return true
    const player = this.players.get(queued.playerId)
    return !player || player.input.lastPlayed >= queued.command.at || tick >= queued.tick + ATTACK_INPUT_WAIT_TICKS
  }

  // Whether the player has an attack to be made this tick at an input already played, so no later input is played
  // before it.
  private attackWaiting(player: ServerPlayer, tick: number): boolean {
    return this.commands.some(
      (queued) =>
        queued.playerId === player.id &&
        queued.tick <= tick &&
        queued.command.k === 'attack' &&
        queued.command.at !== undefined &&
        player.input.lastPlayed >= queued.command.at,
    )
  }

  private run(queued: QueuedCommand, tick: number): void {
    const player = this.players.get(queued.playerId)
    if (!player) return
    this.testing.onCommand?.(queued.command, player)
    if (queued.late) {
      player.page.outbox.push({ k: 'result', tick, seq: queued.seq, ok: false, why: 'late' })
      return
    }
    const command = queued.command
    if (isRoomCommand(command)) {
      const why = this.runRoomCommand(player, command)
      player.page.outbox.push(why ? { k: 'result', tick, seq: queued.seq, ok: false, why } : { k: 'result', tick, seq: queued.seq, ok: true })
      return
    }
    const before = copySlots(player.inventory)
    // What they attack with, before the attack (a spear thrown is gone after it).
    const holding = command.k === 'attack' ? player.inventory.slots[command.slot] : undefined
    const swungWith = holding && holding.count > 0 ? holding.item : 0
    const outcome = runCommand(this.contexts.command(player), command)
    player.page.outbox.push(
      outcome.ok
        ? { k: 'result', tick, seq: queued.seq, ok: true, ...(outcome.moved !== undefined ? { moved: outcome.moved } : {}) }
        : { k: 'result', tick, seq: queued.seq, ok: false, why: outcome.why },
    )
    if (slotsChanged(before, player.inventory)) player.page.outbox.push(this.inventoryEvent(player.inventory, tick))
    // Everyone else sees the attack.
    if (command.k === 'attack' && outcome.ok) {
      const angle = Math.atan2(command.y - player.position.y, command.x - player.position.x)
      const charged = command.charged ? { charged: 1 as const } : {}
      // Which step of an attack sequence it was (the attack left it in `combo`; none for the first).
      const step = !command.charged && player.combo && player.combo.step > 0 ? { step: player.combo.step } : {}
      for (const other of this.players.values())
        if (other !== player) other.page.outbox.push({ k: 'swung', id: player.id, item: swungWith, angle, ...charged, ...step })
    }
  }

  // A command the room runs itself (see RoomCommand), not on the world: gives why not, if it was not done.
  private runRoomCommand(player: ServerPlayer, command: RoomCommand): Refusal | undefined {
    switch (command.k) {
      // What the player holds: kept here, and drawn on everyone's pages (see sendGear).
      case 'hold':
        // (Holding anything but the rod a line is out on, it is let go.)
        if (player.fishing && player.fishing.slot !== command.slot) this.fishing.stop(player)
        player.holding = command.slot
        return undefined
      // A click with a fishing rod (see fishing.ts): the line cast (the bait it takes gone from their things), or
      // reeled in.
      case 'cast': {
        const before = copySlots(player.inventory)
        const why = this.fishing.cast(player, command.slot, command, this.terrain, this.now)
        if (slotsChanged(before, player.inventory)) player.page.outbox.push(this.inventoryEvent(player.inventory, this.now))
        return why
      }
      // The mouse held (or let go) with a fish on the line: see fishing.ts.
      case 'reel':
        this.fishing.reel(player, command.side)
        return undefined
      // Back to the spawn or their bed, from the menu (see `moveTo`): their health and things as they were.
      case 'respawn': {
        const bed = command.at === 'bed' ? this.bedPlace(player) : undefined
        if (command.at === 'bed' && !bed) return 'noBed'
        this.moveTo(player, bed ?? { ...PLAYER_SPAWN })
        return undefined
      }
      // Their pet (see pets.ts): what it goes for, or petting it.
      case 'pet':
        return this.pets.command(player.id, command.act) ? undefined : 'noPet'
      // Flying, for the host only: on or off, and how fast (see PlayerMoves.move). Their page is told, to fly as the
      // server does.
      case 'fly':
        if (!this.isHost(player)) return 'notHost'
        player.fly = command.on ? command.percent : undefined
        player.aboard = undefined
        player.page.outbox.push({ k: 'fly', percent: player.fly ?? 0 })
        return undefined
      // The room's own settings, which only the host can change.
      case 'pvp':
      case 'items':
      case 'dayNight':
      case 'setTime':
      case 'clockSpeed':
        if (!this.isHost(player)) return 'notHost'
        if (command.k === 'pvp') this.pvp = command.on
        else if (command.k === 'items') this.itemSpawning = command.on
        else if (command.k === 'dayNight') this.dayNight = command.on
        else if (command.k === 'setTime') this.clock = clockFrom(this.clock, this.tick, { time: command.time })
        else this.clock = clockFrom(this.clock, this.tick, { speed: command.speed })
        this.sendRoom()
        return undefined
    }
  }

  // Whether a player is the host, who can change the room's settings.
  private isHost(player: ServerPlayer): boolean {
    return player.name.toLowerCase() === this.host?.toLowerCase()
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
        const taken = addItems(player.inventory, drop.item, drop.count, drop.data)
        if (taken === 0) continue
        changed = true
        this.logWorldEvent(taken === drop.count ? { t: 'dropRemove', id: drop.id } : { t: 'dropCount', id: drop.id, count: drop.count - taken }, tick)
      }
    }
    if (changed) player.page.outbox.push(this.inventoryEvent(player.inventory, tick))
  }

  // Every player, animal and monster as a body, and those on top of each other pushed apart (see bodies.ts).
  private separateBodies(): void {
    // (A player dashing goes straight through: see combat.ts.)
    const bodies: Body[] = this.playerList
      .filter((player) => !player.aboard && player.fly === undefined && (player.dashingUntil ?? 0) <= this.tick)
      .map((player) => ({
        x: player.position.x,
        y: player.position.y,
        half: PLAYER_HALF_SIZE,
        mass: PLAYER_MASS,
        move: (dx, dy) => {
          player.position = moveBox(player.position, dx, dy, PLAYER_HALF_SIZE, this.moves.solidFor(player))
          return player.position
        },
      }))
    bodies.push(...this.mobs.bodies(this.contexts.mobs))
    separateBodies(bodies)
  }

  // A tick of what is working on the mobs (see CreatureSet.stepEffects): poison hurting them through any armour, for
  // whoever's pet poisoned them (what it kills drops on the ground round it).
  private stepCreatureEffects(tick: number): void {
    const { mobs } = this
    mobs.stepEffects(
      tick,
      (mob, amount, by) => {
        const where = { x: mob.x, y: mob.y }
        const drops = mobs.damage(mob.id, amount, where, tick, { pierce: true, quiet: true, poison: true }, by)
        if (drops) this.contexts.dropRound(where, mob.id, drops)
      },
      (mob, amount) => {
        mob.hp = Math.min(mob.maxHp, mob.hp + amount)
      },
    )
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

  // Whether a chunk is where something is going on: near a player (where they were when it was first asked on the
  // tick), or where a player has built something (see `builtChunks`). Animals and bees' colonies are only run there.
  private isActive(chunk: number): boolean {
    if (this.near?.at !== this.now) {
      this.near = { at: this.now, chunks: this.playerList.map((player) => chunkOfTile(tileOfUnits(player.position.x), tileOfUnits(player.position.y))) }
    }
    const near = this.near.chunks
    return this.builtChunks(this.now).has(chunk) || near.some((at) => chunkDistance(at, chunk) <= ACTIVE_RADIUS)
  }

  // Grows every chunk with land in it, every island whole, at once (see `islandChunks`): when the world is made, and,
  // when it is loaded, any its land has gained since it was saved (an island the world generator has now). Then, when
  // the world is new, each island is stocked with its animals (see Animals.populate).
  private growIslands(stock: boolean): void {
    for (const chunk of islandChunks(this.terrain)) this.growth.grow(chunk)
    if (stock) {
      this.now = this.tick
      this.mobs.animals.populate(this.contexts.mobs, true)
      this.now = this.tick + 1
    }
  }

  // A bug (or a bee) a player lets go at a point (units): a bug where it can crawl (not water, not anything solid); a
  // bee anywhere but over water. False if it cannot be there.
  private releaseBug(item: ItemId, x: number, y: number, tick: number): boolean {
    const tx = tileOfUnits(x)
    const ty = tileOfUnits(y)
    if (waterAt(this.terrain, tx, ty) || !this.growth.isGrown(chunkOfTile(tx, ty))) return false
    const bug = bugOfItem(item)
    if (bug) {
      if (this.solid(tx, ty) !== false) return false
      this.bugs.spawn(bug, x, y, tick)
      return true
    }
    this.bees.release(getItem(item).key === 'queen-bee', { x, y })
    return true
  }

  // A target dummy was hit: everyone is told, to show the number.
  private dummyHit(id: number, amount: number): void {
    this.testing.onDummyHit?.(id, amount)
    tellAll(this.players.values(), { k: 'dummy', id, amount })
  }

  // ---- what the pages are told

  // A change a command made: applied here, and logged to every client that simulates a chunk it touches.
  private logWorldEvent(event: WorldEvent, tick: number): void {
    this.upkeep.noteEvent(this.world, event, tick)
    const chunks = chunksOfWorldEvent(this.world, event)
    // (What a `remove` takes away, for the pipes beside it.)
    const gone = event.t === 'remove' ? this.world.entity(event.id) : undefined
    applyWorldEvent(this.world, event)
    this.sync.tell(chunks, { k: 'world', tick, event: event })
    // Pipes join what is put down beside them, and let go of what is taken away (see pipes.ts): their ends are set by
    // events of their own, logged after this one.
    const emit = (next: WorldEvent): void => this.logWorldEvent(next, tick)
    if (event.t === 'add') {
      const added = this.world.entity(event.entity.id)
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
    this.sync.tell([chunk], { k: 'pipe', tick, id, liquid: liquid, delta: delta })
  }

  // What the network of the pipe a player has open holds (see pipes.ts), every PIPE_INFO_EVERY ticks while it changes,
  // and at once when they open it. It is only shown: no page simulates a network.
  private sendPipeInfo(player: ServerPlayer, tick: number): void {
    const open = player.using ? this.world.entity(player.using) : undefined
    if (open?.kind !== 'pipe') {
      player.page.pipe = undefined
      return
    }
    if (player.page.pipe?.id === open.id && tick % PIPE_INFO_EVERY !== 0) return
    const net = this.pipes.info(this.world, open.id)
    if (!net) return
    if (player.page.pipe?.id === open.id && sameValue(player.page.pipe.net, net)) return
    player.page.pipe = { id: open.id, net: copyValue(net) }
    player.page.outbox.push({ k: 'net', id: open.id, net })
  }

  // Starts and stops the player's client simulating chunks as the player moves (see ChunkSync.update), growing each
  // chunk it starts simulating, if nobody has been near it before.
  private updateChunks(player: ServerPlayer, tick: number): void {
    this.sync.update(player, tick, (chunk) => this.growth.grow(chunk))
  }

  // A player's inventory for their page ('pinv'): its slots, and what their items carry.
  private inventoryEvent(inventory: Inventory, tick: number): StreamEvent {
    const data = inventoryDataToWire(inventory)
    return { k: 'pinv', tick, inv: inventoryToWire(inventory), ...(data ? { data } : {}) }
  }

  // The air in the frost lich's rooms where a player is, while it is being fought (colder the longer it goes on: see
  // Dungeons.airAt), for their page to snow there by (`hallAir` in the state message).
  private hallAirOf(player: ServerPlayer): Partial<Pick<StateMessage, 'hallAir'>> {
    const air = this.dungeons.airAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
    return air === undefined ? {} : { hallAir: air }
  }

  private sendRoom(): void {
    const room = { k: 'room', host: this.host ?? '', pvp: this.pvp, items: this.itemSpawning, dayNight: this.dayNight, clock: { ...this.clock } } as const
    tellAll(this.players.values(), room)
  }

  // Tells everyone what each player holds and wears when it changes (and a new player about everyone: see `join`).
  private sendGear(players: readonly ServerPlayer[]): void {
    for (const player of players) {
      const gear = gearOf(player)
      if (player.page.gear && sameValue(player.page.gear, gear)) continue
      player.page.gear = gear
      tellAll(this.players.values(), { k: 'gear', id: player.id, ...gear })
    }
  }

  private sendRoster(): void {
    const players = [...this.players.values()].map((player): [number, string] => [player.id, player.name])
    tellAll(this.players.values(), { k: 'roster', players })
  }

  // ---- what the room lends its parts (see room-contexts.ts)

  // What the room's parts are handed from it, made into their contexts once, when it is made (see makeContexts).
  private parts(): RoomParts {
    return {
      world: this.world,
      terrain: this.terrain,
      seed: this.seed,
      ids: this.ids,
      mobs: this.mobs,
      bees: this.bees,
      combat: this.combat,
      growth: this.growth,
      rafts: this.rafts,
      moves: this.moves,
      digging: this.digging,
      upkeep: this.upkeep,
      warps: this.warps,
      sync: this.sync,
      solid: this.solid,
      now: () => this.now,
      players: () => this.playerList,
      player: (id) => this.players.get(id),
      itemSpawning: () => this.itemSpawning,
      logWorldEvent: (event, tick) => this.logWorldEvent(event, tick),
      hurtPlayer: (id, damage, from, knockback, pierce) => this.hurtPlayer(id, damage, from, knockback, pierce),
      moveTo: (player, position) => this.moveTo(player, position),
      playerWas: (id, ago) => this.playerWas(id, ago),
      isActive: (chunk) => this.isActive(chunk),
      builtChunks: (tick) => this.builtChunks(tick),
      inventoryEvent: (inventory, tick) => this.inventoryEvent(inventory, tick),
      bind: (drop, player) => {
        const name = this.namesById.get(player)
        if (name !== undefined) this.bound.set(drop, name)
      },
      isBound: (drop) => this.bound.has(drop),
      releaseBug: (item, x, y, tick) => this.releaseBug(item, x, y, tick),
      dummyHit: (id, amount) => this.dummyHit(id, amount),
      sleptIn: (player, bed) => this.sleptIn(player, bed),
    }
  }

  // Where a player was `ago` ticks back (as far back as is remembered), or is now.
  private playerWas(id: number, ago: number): PlayerPosition | undefined {
    return this.playersPast.at(this.tick - ago)?.get(id) ?? this.players.get(id)?.position
  }

  // ---- players hurting each other, sleeping and waking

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
    const amount = pierce
      ? Math.max(1, Math.round(damage))
      : damageAfterArmor(damage, wornArmor(player.inventory).defense + setBonus(player.inventory).armor + armorFromEffects(player))
    player.health -= amount
    const died = player.health <= 0
    if (died) {
      player.health = playerMaxHealth(player.inventory, player.truesight)
      player.body = BODY_NORMAL
      // What they ate is done with.
      if (player.effects && player.effects.length > 0) {
        player.effects = []
        player.page.outbox.push(effectsEvent(player, tick))
      }
      // Woken where they last slept, as a respawn from the menu puts them there (see `moveTo`).
      this.moveTo(player, this.wakingPlace(player))
      // The wolves that got them leave off the chase.
      this.mobs.animals.forgetPlayer(id)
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
    tellAll(this.players.values(), { k: 'hurt', id, amount, died, ...(poison ? { poison: true } : {}) })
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

  // Puts a player somewhere else at once (respawning from the menu, waking up knocked out, going down a dungeon's stairs
  // or up them): off any raft, no longer knocked along or pulled by a rope, and the inputs they already sent dropped
  // (they were for where they were), so their page starts again from there. A rope they held snaps once they are far
  // enough from what is on it (LEAD_BREAK).
  private moveTo(player: ServerPlayer, position: PlayerPosition): void {
    player.position = { ...position }
    player.aboard = undefined
    player.slide = undefined
    player.rope = undefined
    player.input.waiting = []
    // A fishing line out is let go.
    this.fishing.stop(player)
    // Their pet jumps to them there.
    this.pets.ownerMoved(player.id, player.position, this.tick + 1, this.contexts.petBlocked)
  }

  // What can be led on a rope, the animals and then the rafts: each one's ID, and who leads it (0: nobody).
  private leads(): Array<{ id: number; lead: { leader: number } }> {
    return [
      ...this.mobs.animals.list().map((animal) => ({ id: animal.id, lead: animal.life })),
      ...this.rafts.list().map((raft) => ({ id: raft.id, lead: raft })),
    ]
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
    tellAll(this.players.values(), { k: 'sleep', id: player.id, x: bed.x, y: bed.y, ticks: SLEEP_TICKS })
    this.slept()
  }

  private slept(): void {
    if (!this.dayNight || !isNight(this.timeOfDay())) return
    this.clock = clockFrom(this.clock, this.tick, { time: 0 })
    this.sendRoom()
  }

  // ---- saving

  // The world as it is now, to write to disk or export (see save.ts). A rope on an animal or a raft is put back in its
  // leader's things in the save (players come back as new players, so they cannot pick the rope up where it was).
  exportSave(now = Date.now()): WorldSave {
    const players: Record<string, PlayerSave> = {}
    for (const [name, saved] of this.savedPlayers) players[name] = saved
    for (const player of this.players.values()) players[player.name.toLowerCase()] = playerSave(player, this.terrain)
    for (const { lead } of this.leads()) {
      const leader = lead.leader ? this.players.get(lead.leader) : undefined
      const saved = leader ? players[leader.name.toLowerCase()] : undefined
      if (!saved) continue
      // (An ordinary slot: not the ammunition, armour, potion, trash or pet slot.)
      const free = saved.inventory.findIndex((slot, i) => slot === null && i < AMMO_SLOT)
      if (free >= 0) saved.inventory[free] = ['rope', 1]
    }
    const swarms = this.bees.toSave()
    const rafts = this.rafts.toSave()
    const pipes = this.pipes.toSave()
    const dug = this.digging.toSave()
    const { grown, generated, chunks } = this.growth.toSave()
    return {
      version: SAVE_VERSION,
      code: this.code,
      name: this.name,
      seed: this.seed,
      savedAt: now,
      tick: this.tick,
      next: { ...this.ids },
      grown,
      keys: dataKeys(),
      generation: this.growth.rates,
      terrain: this.terrain.settings,
      generated,
      chunks,
      links: [...this.world.linkIds].map((id) => linkToSave(this.world.link(id)!)),
      animals: this.mobs.animals.toSave(),
      ...(swarms.length > 0 ? { swarms } : {}),
      ...(rafts.length > 0 ? { rafts } : {}),
      ...(pipes.length > 0 ? { pipes } : {}),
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
      plantGeneration: save.generation,
      terrain: save.terrain,
      wholeWorld: false,
    })
    room.loadSave(save)
    // Land it did not have when it was saved is grown now (its animals are as they were saved).
    if (options.wholeWorld ?? true) room.growIslands(false)
    return room
  }

  private loadSave(save: WorldSave): void {
    const remaps = remapsFrom(save.keys)
    if (save.host) this.host = save.host
    this.pvp = save.pvp
    if (save.itemSpawning) this.itemSpawning = true
    if (save.dayNight === false) this.dayNight = false
    for (const [id, name] of save.bound ?? []) this.bound.set(id, name)
    this.tick = save.tick
    // The clock as it was, going on from the tick the world was saved at.
    this.clock = { time: save.time, at: save.tick, speed: 1 }
    Object.assign(this.ids, save.next)
    this.growth.loadSave(save, remaps, this.loadWarnings)
    for (const link of save.links) this.world.addLink(linkFromSave(link))
    if (save.animals) this.mobs.animals.loadSave(save.animals)
    if (save.swarms) this.bees.loadSave(save.swarms)
    if (save.rafts) this.rafts.loadSave(save.rafts)
    if (save.pipes) this.pipes.loadSave(save.pipes)
    this.digging.loadSave(save.dug ?? [])
    for (const [name, player] of Object.entries(save.players)) this.savedPlayers.set(name.toLowerCase(), remapPlayer(player, remaps.items))
  }
}
