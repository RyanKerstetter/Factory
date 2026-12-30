import {
  applyWorldEvent,
  BUILDINGS,
  bugOfItem,
  chunkDistance,
  chunkOfTile,
  chunksOfWorldEvent,
  copySlots,
  createEntity,
  DEFAULT_PLANT_GENERATION,
  dropToState,
  dungeonBlocks,
  dungeonExit,
  entityToState,
  FactoryWorld,
  getItem,
  isInDungeons,
  islandChunks,
  itemId,
  moveBox,
  pipeFlow,
  PLAYER_HALF_SIZE,
  PLAYER_MASS,
  playerMaxHealth,
  Rng,
  setBonus,
  slotsChanged,
  slowIn,
  solidIn,
  SUBSCRIBE_RADIUS,
  terrainOf,
  tileOfUnits,
  TPS,
  openWaterAt,
  windAt,
  waterAt,
  type BuildingKind,
  type Command,
  type IsSolid,
  type ItemId,
  type LinkResult,
  type PlantGeneration,
  type PlayerPosition,
  type Refusal,
  type RequestMessage,
  type SlotsCopy,
  type TeleportPlace,
  type Terrain,
  type TerrainSettings,
  type WorldEvent,
} from '@factory/shared'
import { Pipes } from '../buildings/pipes.ts'
import { ServerMachines } from '../buildings/server-machines.ts'
import { resetGates, spreadBorderHeat, Upkeep } from '../buildings/upkeep.ts'
import { Combat } from '../combat/combat.ts'
import { scatterAt } from '../combat/drops.ts'
import { Bees } from '../creatures/bees.ts'
import { separateBodies, type Body } from '../creatures/bodies.ts'
import { Bugs, type Bug } from '../creatures/bugs.ts'
import type { Mob } from '../creatures/mob.ts'
import { Mobs, type MobContext } from '../creatures/mobs.ts'
import { Pets, type Pet } from '../creatures/pets.ts'
import { Digging } from '../players/digging.ts'
import { Fishing } from '../players/fishing.ts'
import { PlayerMoves } from '../players/player-moves.ts'
import { Boats } from '../players/boats.ts'
import { tellAll, type PlayerTransport, type ServerPlayer } from '../players/server-player.ts'
import { Warps } from '../players/warps.ts'
import type { WorldSave } from '../save/save.ts'
import { ChunkGrowth } from '../world/chunk-growth.ts'
import { Dungeons } from '../world/dungeons.ts'
import { WildGrowth } from '../world/wild-growth.ts'
import { ChunkSync, CreatureNews, type CreatureFeed } from './chunk-sync.ts'
import { RoomCommands } from './room-commands.ts'
import { makeContexts, type RoomContexts, type RoomParts } from './room-contexts.ts'
import { RoomPlayers } from './room-players.ts'
import { exportSave, loadSave, type RoomSaveParts } from './room-save.ts'
import { RoomState } from './room-state.ts'
import { inventoryEvent, Session } from './session.ts'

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

// What a tick does, in this order (each one of the room's steps: see `steps`):
//   machines      the buildings the server alone runs (the altars: see server-machines.ts) movement      every player's
//   movement inputs are played boats         the boats drift, and are pulled on their ropes fishing       every fishing
//   line out: a fish biting, and the fish on a line fought (see fishing.ts) handCrafting  what is being made by hand
//   bodies        the cold, and what players ate working on them dungeons      players stepping into and out of the
//   dungeon knockbacks    knockbacks carrying players on pickups       players picking up what they walk over; what has
//   lain too long is gone commands      the commands due on this tick, in order of (tick, player, sequence) creatures
//     the animals, monsters, bees, pets and bugs combat        what is in flight, and the later hits of attacks wild
//         what grows back by itself buildings     heat over chunk edges, healing, lent tools coming back, gates warps
//         players travelling between waystones phaseA        every chunk moves the buildings that run in lockstep on
//   (as every page does) phaseB        the links move items between buildings, then the pipes' networks move liquids
//   phaseC        the tick is done: hashes, which pages simulate which chunks, and each page's log and state
export const TICK_STEPS = [
  'machines',
  'movement',
  'boats',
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
  ['movement', 'commands', 'an attack made at an input waits for that input to be played (see RoomCommands.inputReached), which the same tick may do'],
  ['commands', 'phaseA', 'what a command does to a building is done before it steps, as every page does it (its log comes before the step)'],
  ['buildings', 'phaseA', 'the heat of a fire over a chunk edge (border) is set before the buildings step on it, as every page has it'],
  ['phaseA', 'phaseB', 'the links and pipes move what the buildings left, as every page does'],
  ...TICK_STEPS.slice(0, -1).map((step) => [step, 'phaseC', 'the hashes and what the pages are sent are of the whole tick'] as const),
]
for (const [first, then, why] of TICK_ORDER) {
  if (TICK_STEPS.indexOf(first) > TICK_STEPS.indexOf(then)) throw new Error(`The tick's "${first}" must come before its "${then}": ${why}.`)
}

// One game: its world, its players, and the tick that moves them on (see TICK_STEPS). The room is the tick's order and
// the wiring; its parts keep their own state: the players (room-players.ts), the session with each page (session.ts),
// the commands (room-commands.ts), saving (room-save.ts), and the world's own parts below. What they share is the
// room's state (room-state.ts).
export class GameRoom {
  readonly world = new FactoryWorld()
  // The tick, the players, the commands waiting and the room's settings (see room-state.ts).
  private readonly state = new RoomState()
  // Which pages simulate which chunks, and what they are sent of them (see chunk-sync.ts).
  private readonly sync: ChunkSync
  // The land: the biomes, the sea, and how cold it is where.
  readonly terrain: Terrain
  // What the server does to the buildings by itself (healing, giving back tools lent: see upkeep.ts).
  private readonly upkeep = new Upkeep()
  // The buildings the server alone runs: the altars (see server-machines.ts).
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
  // The boats on the water (see boats.ts).
  readonly boats: Boats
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
  // What loading a save had to say (a chunk grown differently than when it was saved), for the server's log.
  readonly loadWarnings: string[] = []
  // What the tests (and the tools in bench/) reach into the room for, the game never: here, typed, so a change to the
  // room that breaks one breaks it where it is compiled, not when it runs. And two things they can watch: every hit on
  // a target dummy (as the pages are told of it), and every command just before it runs.
  readonly testing = {
    // The mobs' context, for putting a herd down or stocking the world by hand.
    mobContext: (): MobContext => this.contexts.mobs,
    // A player hurt from a point, as a creature's blow hurts them.
    hurtPlayer: (id: number, damage: number, from: PlayerPosition, knockback = 0): void => void this.players.hurt(id, damage, from, knockback),
    // Whether a tile stands in players' way.
    solid: (x: number, y: number): ReturnType<IsSolid> => this.solid(x, y),
    // The time of day set (ticks into it), as if the clock had come round to it.
    setTime: (time: number): void => {
      this.state.settings.clock = { time, at: this.state.tick, speed: 1 }
    },
    // A world event done and logged on the next tick, as a command's are.
    logWorldEvent: (event: WorldEvent): void => this.logWorldEvent(event, this.state.tick + 1),
    onDummyHit: undefined as ((id: number, amount: number) => void) | undefined,
    onCommand: undefined as ((command: Command, player: ServerPlayer) => void) | undefined,
  }
  // What players cannot walk into, and how they move (see player-moves.ts).
  private readonly solid = solidIn(this.world, () => this.terrain)
  readonly moves: PlayerMoves
  // The world's name.
  readonly name: string
  // What the pages are told of the creatures near them, each kind (see CreatureNews), kept from tick to tick.
  private readonly creatureNews: readonly CreatureFeed[]
  // The room's side of its connection with each page (see session.ts), the players (see room-players.ts) and the
  // commands they send (see room-commands.ts).
  private readonly session: Session
  private readonly players: RoomPlayers
  private readonly commands: RoomCommands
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
    this.growth = new ChunkGrowth(this.world, this.terrain, { ...DEFAULT_PLANT_GENERATION, ...options.plantGeneration }, this.state.ids, plants)
    // Whether creatures turn up by themselves (see GameRoomOptions): a new world's herds and wild ones coming along, and
    // a camp's keepers.
    const turnUp = (options.animals ?? plants) && (options.wildAnimals ?? true)
    this.mobs = new Mobs(seed, turnUp)
    this.bees = new Bees(this.mobs.monsters, seed)
    // Random numbers for what the room does by itself (grass spreading, bugs turning up), shared by both.
    const rng = new Rng((seed ^ 0x6a55) >>> 0)
    this.wild = new WildGrowth(this.growth, rng)
    this.dungeons = new Dungeons(seed)
    this.boats = new Boats(this.terrain)
    this.moves = new PlayerMoves(this.terrain, this.boats, this.solid, slowIn(this.world), this.world)
    this.warps = new Warps(this.world, this.solid)
    this.fishing = new Fishing(seed)
    this.bugs = new Bugs(seed)
    this.digging = new Digging(this.terrain, this.bugs, rng)
    const { mobs, pets, bugs, state } = this
    this.creatureNews = [
      new CreatureNews('mob', mobs, (mob: Mob) => mobs.info(mob)),
      new CreatureNews('pet', pets, (pet: Pet) => pets.info(pet)),
      new CreatureNews('bug', bugs, (bug: Bug) => bugs.info(bug)),
    ]
    this.combat = new Combat(this.world, [this.mobs, this.bugs], {
      near: (point, reach, seen, except) => this.players.near(point, reach, seen, except),
      hurt: (id, damage, from, knockback) => this.players.hurt(id, damage, from, knockback),
      poison: (id, item, perSecond, ticks) => this.players.poison(id, item, perSecond, ticks),
      position: (id) => state.players.get(id)?.position,
      // What a player hurts, a neutral pet of theirs goes for (see pets.ts).
      struck: (id, creatures, creature) => {
        if (creatures === this.mobs) this.pets.struck(id, creature, state.tick + 1)
      },
      // A set that heals its wearer for every hurt they do (see armor-sets.ts).
      dealt: (id) => {
        const player = state.players.get(id)
        const heal = player ? setBonus(player.inventory).healOnHit : 0
        if (player && heal > 0) player.health = Math.min(playerMaxHealth(player.inventory, player.truesight), player.health + heal)
      },
      everyone: (point, reach) =>
        [...state.players.values()]
          .filter((player) => Math.hypot(player.position.x - point.x, player.position.y - point.y) <= reach + PLAYER_HALF_SIZE)
          .map((player) => ({ id: player.id, x: player.position.x, y: player.position.y })),
    })
    this.session = new Session(state, {
      world: this.world,
      sync: this.sync,
      growth: this.growth,
      pipes: this.pipes,
      dungeons: this.dungeons,
      combat: this.combat,
      fishing: this.fishing,
      moves: this.moves,
      creatureNews: this.creatureNews,
    })
    this.players = new RoomPlayers(state, {
      code,
      seed,
      name: this.name,
      world: this.world,
      terrain: this.terrain,
      boats: this.boats,
      warps: this.warps,
      digging: this.digging,
      upkeep: this.upkeep,
      sync: this.sync,
      combat: this.combat,
      fishing: this.fishing,
      pets: this.pets,
      mobs: this.mobs,
      dungeons: this.dungeons,
      moves: this.moves,
      session: this.session,
      contexts: () => this.contexts,
      logWorldEvent: (event, tick) => this.logWorldEvent(event, tick),
    })
    this.commands = new RoomCommands(state, {
      terrain: this.terrain,
      world: this.world,
      fishing: this.fishing,
      pets: this.pets,
      players: this.players,
      session: this.session,
      contexts: () => this.contexts,
      testing: this.testing,
    })
    this.contexts = makeContexts(this.parts())
    if (options.wholeWorld ?? true) this.growIslands(true)
  }

  // The last tick run.
  get tick(): number {
    return this.state.tick
  }

  // When the room last had no players, for closing rooms nobody uses.
  get emptySince(): number | undefined {
    return this.state.emptySince
  }

  get playerCount(): number {
    return this.state.players.size
  }

  get playerNames(): string[] {
    return [...this.state.players.values()].map((player) => player.name)
  }

  // Whether someone of that name (in any case) is in the game now: two players cannot share a name, since a name is
  // what links a player to what they had (see RoomPlayers.join).
  hasPlayerNamed(name: string): boolean {
    const key = name.toLowerCase()
    return [...this.state.players.values()].some((player) => player.name.toLowerCase() === key)
  }

  // ---- players coming and going, and what they send (see room-players.ts and session.ts)

  join(name: string, transport: PlayerTransport): ServerPlayer {
    return this.players.join(name, transport)
  }

  leave(player: ServerPlayer): void {
    this.players.leave(player)
  }

  // A request off the wire. Returns the answer to send back: the last request the room has everything up to.
  receiveRequest(player: ServerPlayer, message: RequestMessage): number {
    return this.session.receiveRequest(player, message)
  }

  // Sends a chunk the player simulates again, as it is at the end of the next tick, in place of the player's copy.
  resendChunk(player: ServerPlayer, chunk: number): void {
    this.session.resendChunk(player, chunk)
  }

  receiveInputs(player: ServerPlayer, inputs: ReadonlyArray<[number, number]>): void {
    this.session.receiveInputs(player, inputs)
  }

  receiveLogAck(player: ServerPlayer, seq: number): void {
    this.session.receiveLogAck(player, seq)
  }

  // Sends again whatever log messages have not been answered in time.
  resend(now = performance.now()): void {
    this.session.resend(now)
  }

  // The time of day now (see daylight.ts).
  timeOfDay(): number {
    return this.state.settings.timeOfDay(this.state.tick)
  }

  // ---- the tick

  // Moves the world on a tick: each of TICK_STEPS in turn (see each below).
  step(): void {
    this.state.now = this.state.tick + 1
    for (const step of TICK_STEPS) this.steps[step]()
  }

  private readonly steps: Readonly<Record<TickStep, () => void>> = {
    machines: () => this.machines.step(this.contexts.machines),
    movement: () => this.players.stepMovement(),
    boats: () => this.stepBoats(),
    fishing: () => this.players.stepFishing(),
    handCrafting: () => this.players.stepHandCrafting(),
    bodies: () => this.players.stepBodies(),
    dungeons: () => this.dungeons.step(this.contexts.dungeons, this.state.playerList),
    knockbacks: () => this.players.stepKnockbacks(),
    pickups: () => this.players.stepPickups(),
    commands: () => this.commands.step(),
    creatures: () => this.stepCreatures(),
    combat: () => this.stepCombat(),
    wild: () => this.wild.step(this.contexts.wild),
    buildings: () => this.stepBuildings(),
    warps: () => this.stepWarps(),
    phaseA: () => this.world.stepInterior(this.state.now, this.seed),
    phaseB: () => this.stepPhaseB(),
    phaseC: () => this.stepPhaseC(),
  }

  // The boats drift, sail and turn, and are pulled on their ropes, carrying whoever is aboard.
  private stepBoats(): void {
    this.boats.step(this.moves.floats, windAt(this.terrain.seed, this.state.now), this.moves.manned(this.state.playerList))
    this.moves.towBoats(this.world, this.state.players, (anchor, boat) =>
      scatterAt(this.contexts.drops, this.contexts.drops.drops, anchor, boat, itemId('rope'), 1),
    )
    this.moves.carryAboard(this.state.playerList)
  }

  // The animals, monsters and bees; nobody stands on anybody (players, animals and monsters that overlap are pushed
  // apart: see bodies.ts); what is working on the creatures (a pet's poison: through any armour; what it kills drops what
  // it drops on the ground); the pets follow their owners and fight for them; and the bugs crawl.
  private stepCreatures(): void {
    const tick = this.state.now
    this.mobs.step(this.contexts.mobs)
    this.bees.step(this.contexts.hives)
    this.separateBodies()
    this.stepCreatureEffects(tick)
    this.pets.step(this.contexts.pets)
    this.bugs.step({ tick, blocked: (x, y) => this.solid(x, y) !== false })
    this.mobs.remember(tick)
    this.pets.remember(tick)
    this.bugs.remember(tick)
  }

  // Every player, animal and monster as a body, and those on top of each other pushed apart (see bodies.ts).
  private separateBodies(): void {
    // (A player dashing goes straight through: see combat.ts. One sitting stays put.)
    const bodies: Body[] = this.state.playerList
      .filter((player) => !player.aboard && !player.seat && player.fly === undefined && (player.dashingUntil ?? 0) <= this.state.tick)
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

  // What is in flight, and the later hits of attacks. What comes down in water (an arrow over the sea) sinks, and is
  // gone. (The later hits can put things in their players' things, as a bug net's catch: each is told, as a command's
  // are.)
  private stepCombat(): void {
    const { state } = this
    const tick = state.now
    const dropAt = (item: ItemId, count: number, x: number, y: number): void => {
      if (openWaterAt(this.world, this.terrain, tileOfUnits(x), tileOfUnits(y))) return
      this.logWorldEvent({ t: 'dropAdd', drop: dropToState({ id: state.ids.drop++, item, count, x, y, born: tick }) }, tick)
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
        if (free) this.logWorldEvent({ t: 'add', entity: entityToState(createEntity(state.ids.entity++, 'loose', tx, ty, 0, item)) }, tick)
        else dropAt(item, 1, x, y)
      },
      asPlayer: (id) => {
        const player = state.players.get(id)
        if (!player) return undefined
        if (!striking.has(player)) striking.set(player, copySlots(player.inventory))
        return this.contexts.command(player)
      },
    })
    for (const [player, before] of striking) if (slotsChanged(before, player.inventory)) player.page.outbox.push(inventoryEvent(player.inventory, tick))
  }

  // What the buildings do by themselves, or the server does to them: heat reaches over chunk edges; what was hit heals;
  // a work station a player has left gives back the tool it was lent; a shut gate a player walks over goes back to
  // opening by itself. What they change is logged like a command's.
  private stepBuildings(): void {
    const upkeep = this.contexts.upkeep
    spreadBorderHeat(upkeep)
    this.upkeep.heal(upkeep)
    this.upkeep.returnLentTools(this.state.playerList, upkeep)
    resetGates(this.state.playerList, upkeep)
  }

  // Players travelling between waystones (see warps.ts), and the list of waystones they are sent.
  private stepWarps(): void {
    const { state } = this
    this.warps.step(state.playerList, state.now, (player, position) => this.players.moveTo(player, position), state.players.values())
    this.warps.sendList(state.players.values())
  }

  // Phase B: the links, then the pipes' networks (see pipes.ts).
  private stepPhaseB(): void {
    const tick = this.state.now
    const results: LinkResult[] = []
    this.world.exchange(undefined, results)
    for (const result of results) this.sync.tellLinkResult(result, tick)
    this.pipes.step({ world: this.world, tick, flow: (id, liquid, delta) => this.logPipeFlow(id, liquid, delta, tick) })
  }

  // Phase C: the tick is done. Where everyone is now is remembered (for attacks judged against where they were seen),
  // and whoever is aboard a boat is where it has them (nothing but walking moves them on it). Then each page is sent
  // what it is to know of the tick (see Session.endTick).
  private stepPhaseC(): void {
    const { state } = this
    const tick = state.now
    const players = state.playerList
    state.tick = tick
    state.playersPast.remember(
      tick,
      players.map((player) => ({ id: player.id, ...player.position })),
    )
    this.moves.carryAboard(players)
    this.session.endTick(tick)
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
    const { now, playerList } = this.state
    if (this.near?.at !== now) {
      this.near = { at: now, chunks: playerList.map((player) => chunkOfTile(tileOfUnits(player.position.x), tileOfUnits(player.position.y))) }
    }
    const near = this.near.chunks
    return this.builtChunks(now).has(chunk) || near.some((at) => chunkDistance(at, chunk) <= ACTIVE_RADIUS)
  }

  // Grows every chunk with land in it, every island whole, at once (see `islandChunks`): when the world is made, and,
  // when it is loaded, any its land has gained since it was saved (an island the world generator has now). Then, when
  // the world is new, each island is stocked with its animals (see Animals.populate).
  private growIslands(stock: boolean): void {
    for (const chunk of islandChunks(this.terrain)) this.growth.grow(chunk)
    if (stock) {
      this.state.now = this.state.tick
      this.mobs.animals.populate(this.contexts.mobs, true)
      this.state.now = this.state.tick + 1
    }
  }

  // A bug (or a bee) a player lets go at a point (units): a bug where it can crawl (not water, not anything solid); a
  // bee anywhere but over water. False if it cannot be there.
  private releaseBug(item: ItemId, x: number, y: number, tick: number): boolean {
    const tx = tileOfUnits(x)
    const ty = tileOfUnits(y)
    if (openWaterAt(this.world, this.terrain, tx, ty) || !this.growth.isGrown(chunkOfTile(tx, ty))) return false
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
    tellAll(this.state.players.values(), { k: 'dummy', id, amount })
  }

  // ---- the log

  // A change a command made: applied here, and logged to every client that simulates a chunk it touches.
  private logWorldEvent(event: WorldEvent, tick: number): void {
    // Whatever is taken away takes its links with it (see FactoryWorld.removeEntity): said of each first, for the pages
    // that simulate only the chunk at its other end.
    if (event.t === 'remove') for (const link of this.world.linksOf(event.id)) this.logWorldEvent({ t: 'linkRemove', id: link.id }, tick)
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

  // ---- what the room lends its parts (see room-contexts.ts)

  // What the room's parts are handed from it, made into their contexts once, when it is made (see makeContexts).
  private parts(): RoomParts {
    const { state } = this
    return {
      world: this.world,
      terrain: this.terrain,
      seed: this.seed,
      ids: state.ids,
      mobs: this.mobs,
      pets: this.pets,
      bees: this.bees,
      combat: this.combat,
      growth: this.growth,
      boats: this.boats,
      moves: this.moves,
      digging: this.digging,
      upkeep: this.upkeep,
      warps: this.warps,
      sync: this.sync,
      solid: this.solid,
      now: () => state.now,
      players: () => state.playerList,
      player: (id) => state.players.get(id),
      itemSpawning: () => state.settings.itemSpawning,
      logWorldEvent: (event, tick) => this.logWorldEvent(event, tick),
      hurtPlayer: (id, damage, from, knockback, pierce) => this.players.hurt(id, damage, from, knockback, pierce),
      moveTo: (player, position) => this.players.moveTo(player, position),
      playerWas: (id, ago) => this.players.was(id, ago),
      isActive: (chunk) => this.isActive(chunk),
      builtChunks: (tick) => this.builtChunks(tick),
      inventoryEvent: (inventory, tick) => inventoryEvent(inventory, tick),
      bind: (drop, player) => {
        const name = state.namesById.get(player)
        if (name !== undefined) state.bound.set(drop, name)
      },
      isBound: (drop) => state.bound.has(drop),
      releaseBug: (item, x, y, tick) => this.releaseBug(item, x, y, tick),
      dummyHit: (id, amount) => this.dummyHit(id, amount),
      sleptIn: (player, bed) => this.players.sleptIn(player, bed),
      sit: (player, seat) => this.players.sit(player, seat),
      teleport: (player, to) => this.teleport(player, to),
    }
  }

  // The cheat panel's teleport (see the 'teleport' command): in front of a dungeon's way in (where its stairs out
  // bring a player), or into a copy of it, just short of its boss's hall (see Dungeons.doorstep). Refused for a dungeon
  // this world has not got, or with every copy of it taken.
  private teleport(player: ServerPlayer, to: TeleportPlace): Refusal | undefined {
    const kind = to === 'crypt' || to === 'lich' ? 'crypt' : 'pyramid'
    const outside = dungeonExit(this.terrain, kind)
    if (!outside) return 'noPlace'
    const spot = to === 'crypt' || to === 'pyramid' ? outside : this.dungeons.doorstep(this.contexts.dungeons, kind)
    if (!spot) return 'noPlace'
    this.players.moveTo(player, spot)
    return undefined
  }

  // ---- saving (see room-save.ts)

  private saveParts(): RoomSaveParts {
    return {
      code: this.code,
      name: this.name,
      seed: this.seed,
      world: this.world,
      terrain: this.terrain,
      growth: this.growth,
      mobs: this.mobs,
      bees: this.bees,
      boats: this.boats,
      pipes: this.pipes,
      digging: this.digging,
      dungeons: this.dungeons,
      players: this.players,
      loadWarnings: this.loadWarnings,
    }
  }

  // The world as it is now, to write to disk or export (see room-save.ts).
  exportSave(now = Date.now()): WorldSave {
    return exportSave(this.state, this.saveParts(), now)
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
    loadSave(room.state, room.saveParts(), save)
    // What it was saved with not whole heals (see Upkeep.noteDamaged).
    room.upkeep.noteDamaged(room.world, room.state.tick)
    // Land it did not have when it was saved is grown now (its animals are as they were saved).
    if (options.wholeWorld ?? true) room.growIslands(false)
    return room
  }
}
