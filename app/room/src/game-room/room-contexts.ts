import {
  addItems,
  biomeAt,
  createEntity,
  dungeonSlotAt,
  entityToState,
  itemId,
  NO_ITEM,
  playerOverlapsTile,
  tileOfUnits,
  type FactoryWorld,
  type Inventory,
  type IsSolid,
  type Entity,
  type ItemId,
  type PlayerPosition,
  type Refusal,
  type TeleportPlace,
  type StreamEvent,
  type Terrain,
  type WorldEvent,
} from '@factory/shared'
import type { Bees, HiveContext } from '../creatures/bees.ts'
import type { ChunkGrowth, RoomIds } from '../world/chunk-growth.ts'
import type { ChunkSync } from './chunk-sync.ts'
import type { Combat } from '../combat/combat.ts'
import type { CommandContext } from '../commands/command-context.ts'
import type { Bugs } from '../creatures/bugs.ts'
import { giveDrops, scatterAt, type DropContext, type DropPlacing } from '../combat/drops.ts'
import type { DungeonContext } from '../world/dungeons.ts'
import { effectsEvent } from '../combat/effects.ts'
import { isMonster } from '../creatures/mob.ts'
import type { MobContext, Mobs } from '../creatures/mobs.ts'
import { isBee } from '../creatures/monsters/monsters.ts'
import { foeSet, type PetContext, type Pets } from '../creatures/pets.ts'
import { blocksWalkers } from '../creatures/steering.ts'
import type { PlayerMoves } from '../players/player-moves.ts'
import type { Boats } from '../players/boats.ts'
import type { MachineContext } from '../buildings/server-machines.ts'
import { tellAll, type ServerPlayer } from '../players/server-player.ts'
import type { UpkeepContext, Upkeep } from '../buildings/upkeep.ts'
import type { Warps } from '../players/warps.ts'
import type { WildContext } from '../world/wild-growth.ts'

// What each part of a room is handed from it, its context (see each part's), made once when the room is made: so the
// room's wiring, what every part needs from it and gets, is here, and the room (game-room.ts) is its parts, its players
// and the tick's order. Each context is on the tick being worked on (`now`), with the players as they are then: they are
// read when they are used, never kept.

// What the contexts are made of: the room's parts and what it does for them (see GameRoom, which hands these over).
export type RoomParts = {
  readonly world: FactoryWorld
  readonly terrain: Terrain
  readonly seed: number
  // The IDs given out next (see chunk-growth.ts).
  readonly ids: RoomIds
  readonly mobs: Mobs
  readonly pets: Pets
  readonly bees: Bees
  readonly combat: Combat
  readonly growth: ChunkGrowth
  readonly boats: Boats
  readonly moves: PlayerMoves
  readonly bugs: Bugs
  readonly upkeep: Upkeep
  readonly warps: Warps
  readonly sync: ChunkSync
  // What players cannot walk into.
  readonly solid: IsSolid
  // The tick being worked on, the players (in the order they joined) and one of them by ID, and whether item spawning
  // is on.
  now(): number
  players(): ServerPlayer[]
  player(id: number): ServerPlayer | undefined
  itemSpawning(): boolean
  // A world event done and logged on a tick (see GameRoom.logWorldEvent).
  logWorldEvent(event: WorldEvent, tick: number): void
  hurtPlayer(id: number, damage: number, from: PlayerPosition, knockback: number, pierce?: boolean): void
  // A player put somewhere else at once (see RoomPlayers.moveTo), and where one was `ago` ticks back.
  moveTo(player: ServerPlayer, position: PlayerPosition): void
  playerWas(id: number, ago: number): PlayerPosition | undefined
  // Whether a chunk is where something is going on, and the chunks where something has been built.
  isActive(chunk: number): boolean
  builtChunks(tick: number): ReadonlySet<number>
  inventoryEvent(inventory: Inventory, tick: number): StreamEvent
  // An item on the ground bound to a player, so only they can pick it up; and whether one is.
  bind(drop: number, player: number): void
  isBound(drop: number): boolean
  releaseBug(item: ItemId, x: number, y: number, tick: number): boolean
  dummyHit(id: number, amount: number): void
  sleptIn(player: ServerPlayer, bed: { x: number; y: number }): void
  sit(player: ServerPlayer, seat: Entity): Refusal | undefined
  teleport(player: ServerPlayer, to: TeleportPlace): Refusal | undefined
}

// Every part's context; and, for commands, a context for each player who runs one (made the first time, and kept while
// they are); what is shot dead, poisoned to death and the like dropping round a point (`dropRound`: nobody's hand in it);
// and what a pet that walks cannot walk into (`petBlocked`).
export type RoomContexts = {
  drops: DropContext
  machines: MachineContext
  dungeons: DungeonContext
  hives: HiveContext
  mobs: MobContext
  pets: PetContext
  wild: WildContext
  upkeep: UpkeepContext
  command(player: CommandContext['player']): CommandContext
  dropRound: DungeonContext['dropRound']
  petBlocked: IsSolid
}

export function makeContexts(room: RoomParts): RoomContexts {
  const now = (): number => room.now()
  const players = (): ServerPlayer[] => room.players()
  const emit = (event: WorldEvent): void => room.logWorldEvent(event, room.now())
  const nextEntityId = (): number => room.ids.entity++
  const hurtPlayer = (id: number, damage: number, from: PlayerPosition, knockback: number): void => room.hurtPlayer(id, damage, from, knockback)
  // How what is knocked loose lands on the ground: the IDs it takes, and what it cannot be thrown through.
  const placing: DropPlacing = { nextId: () => room.ids.drop++, solid: room.solid, bind: (drop, player) => room.bind(drop, player) }
  const drops: DropContext = {
    get tick() {
      return now()
    },
    seed: room.seed,
    emit,
    drops: placing,
  }
  const dropRound: DungeonContext['dropRound'] = (middle, salt, dropped) => giveDrops(drops, middle, salt, dropped)
  // As for a monster: water, the dungeons' walls, ground not grown yet, and anything solid or that fences animals in.
  const petBlocked = blocksWalkers({ terrain: room.terrain, world: room.world, isGrown: (chunk) => room.growth.isGrown(chunk) })
  const commands = new WeakMap<CommandContext['player'], CommandContext>()
  return {
    drops,
    dropRound,
    petBlocked,
    machines: {
      get tick() {
        return now()
      },
      world: room.world,
      emit,
    },
    dungeons: {
      get tick() {
        return now()
      },
      world: room.world,
      terrain: room.terrain,
      emit,
      nextEntityId,
      monsters: room.mobs.monsters,
      growChunk: (chunk) => room.growth.grow(chunk),
      isBound: (drop) => room.isBound(drop),
      combat: room.combat,
      hurtPlayer: (id, damage, from, knockback, pierce) => room.hurtPlayer(id, damage, from, knockback, pierce),
      dropRound,
      playerWas: (id, ago) => room.playerWas(id, ago),
      tell: (slot, event) => {
        for (const player of room.players()) {
          if (dungeonSlotAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y)) === slot) player.page.outbox.push(event)
        }
      },
      teleport: (id, position) => {
        const player = room.player(id)
        if (player) room.moveTo(player, position)
      },
    },
    hives: {
      get tick() {
        return now()
      },
      get players() {
        return players()
      },
      world: room.world,
      emit,
      isActive: (chunk) => room.isActive(chunk),
      hurtPlayer,
    },
    mobs: {
      get tick() {
        return now()
      },
      get players() {
        return players()
      },
      isActive: (chunk) => room.isActive(chunk),
      world: room.world,
      seed: room.seed,
      terrain: room.terrain,
      emit,
      drop: (middle, salt, item, count) => scatterAt(drops, placing, middle, salt, item, count),
      isGrown: (chunk) => room.growth.isGrown(chunk),
      solidForPlayers: room.solid,
      hurtPlayer,
      shoot: (item, x, y, angle, speed, damage, ttl) => room.combat.hostileShot(item, x, y, angle, speed, damage, ttl),
      lob: (item, x, y, toX, toY, ticks, peak, radius, damage) => room.combat.lob(item, x, y, toX, toY, ticks, peak, radius, damage),
      twister: (item, x, y, toX, toY, speed, damage, linger, width) => room.combat.twister(item, x, y, toX, toY, speed, damage, linger, width),
      // Where a player was `ago` ticks back (as far back as is remembered), or is now.
      playerWas: (id, ago) => room.playerWas(id, ago),
      addRock: (kind, x, y) => emit({ t: 'add', entity: entityToState(createEntity(room.ids.entity++, kind, x, y, 0, NO_ITEM)) }),
    },
    pets: petContext(room, now, players, dropRound, petBlocked),
    // Grass and bushes spread where someone is near, or has built.
    wild: {
      get tick() {
        return now()
      },
      get players() {
        return players()
      },
      world: room.world,
      terrain: room.terrain,
      emit,
      nextEntityId,
      chunks: () => [...room.sync.watched(), ...room.builtChunks(room.now())],
    },
    upkeep: {
      get tick() {
        return now()
      },
      world: room.world,
      emit,
      inventoryChanged: (player) => player.page.outbox.push(room.inventoryEvent(player.inventory, room.now())),
    },
    command: (player) => {
      const known = commands.get(player)
      if (known) return known
      const made = commandContext(room, drops, player)
      commands.set(player, made)
      return made
    },
  }
}

// What the pets need from the room: the players (each with their pet slot), what a pet that walks cannot walk into,
// and the mobs to fight (each with whom it is after, and the last attack it made).
function petContext(
  room: RoomParts,
  now: () => number,
  players: () => ServerPlayer[],
  dropRound: DungeonContext['dropRound'],
  petBlocked: IsSolid,
): PetContext {
  const { mobs } = room
  return {
    get tick() {
      return now()
    },
    get players() {
      return players()
    },
    blocked: petBlocked,
    foes: foeSet(mobs, (mob) => mobs.foe(mob, now())),
    aboard: (id) => {
      const aboard = room.player(id)?.aboard
      const boat = aboard ? room.boats.get(aboard.boat) : undefined
      return aboard && boat ? { boat: boat.id, pose: boat, at: { x: aboard.x, y: aboard.y } } : undefined
    },
    hurt: (id, damage, from, knockback, owner) => {
      const where = mobs.where(id)
      const dropped = mobs.damage(id, damage, from, now(), { knockback }, owner)
      if (dropped && where) dropRound(where, id, dropped)
    },
    poison: (id, perSecond, ticks, owner) => mobs.afflict(id, 'poison', perSecond, ticks, now(), owner),
  }
}

// Whether something `half` units across each way from its middle is over any of a tile.
function boxOverTile({ x, y }: PlayerPosition, half: number, tx: number, ty: number): boolean {
  return tileOfUnits(x - half) <= tx && tileOfUnits(x + half) >= tx && tileOfUnits(y - half) <= ty && tileOfUnits(y + half) >= ty
}

// What a command runs with: the world on the tick being worked on, and the player who asked.
function commandContext(room: RoomParts, drops: DropContext, player: CommandContext['player']): CommandContext {
  // A rope taken back off something: into the player's things, or at their feet if there is no room.
  const giveRope = (): void => {
    if (addItems(player.inventory, itemId('rope'), 1) > 0) return
    scatterAt(drops, drops.drops, player.position, player.id, itemId('rope'), 1)
  }
  return {
    world: room.world,
    seed: room.seed,
    terrain: room.terrain,
    get tick() {
      return room.now()
    },
    player,
    emit: drops.emit,
    nextEntityId: () => room.ids.entity++,
    nextLinkId: () => room.ids.link++,
    turnUp: (from, x, y) => room.bugs.turnUp(from === 'sand' ? 'sand' : biomeAt(room.terrain, x, y)?.key, x, y, room.now()),
    release: (item, x, y) => room.releaseBug(item, x, y, room.now()),
    drops: drops.drops,
    animals: room.mobs.animals,
    combat: room.combat,
    get itemSpawning() {
      return room.itemSpawning()
    },
    players: () => room.players().map((other) => other.position),
    onToolLent: (station, item) => room.upkeep.lent(station, player.id, item),
    onToolHandled: (station) => room.upkeep.handled(station),
    onDummyHit: (id, amount) => room.dummyHit(id, amount),
    onHive: (hive, what, by) => room.bees.onHive(room.world, hive, what, by),
    stoodOn: (x, y) =>
      room.players().some((other) => !other.aboard && other.fly === undefined && playerOverlapsTile(other.position, x, y)) ||
      room.mobs.list().some((mob) => !(isMonster(mob) && isBee(mob)) && boxOverTile(mob, mob.def.halfSize, x, y)) ||
      room.pets.list().some((pet) => !pet.riding && !pet.def.flies && boxOverTile(pet, pet.def.halfSize, x, y)),
    // Hurt by what they ate (a truesight flesh): everyone sees it, as any hurt.
    onHurtSelf: (amount) => tellAll(room.players(), { k: 'hurt', id: player.id, amount, died: false }),
    onTruesight: () => room.player(player.id)?.page.outbox.push({ k: 'sight' }),
    onEffects: () => room.player(player.id)?.page.outbox.push(effectsEvent(player, room.now())),
    onSlept: (bed) => {
      const sleeper = room.player(player.id)
      if (sleeper) room.sleptIn(sleeper, bed)
    },
    sit: (seat) => {
      const sitter = room.player(player.id)
      return sitter ? room.sit(sitter, seat) : undefined
    },
    teleport: (to) => {
      const traveller = room.player(player.id)
      return traveller ? room.teleport(traveller, to) : 'noPlace'
    },
    onWarp: (from, to) => {
      const traveller = room.player(player.id)
      if (traveller) room.warps.begin(traveller, from, to, room.players())
    },
    // The boats' commands (see Boats.place and the rest), for this player.
    boats: {
      poses: () => room.boats.list(),
      place: (pose) => room.boats.place(player.id, pose, room.moves.ashore),
      sail: (id, part, to) => room.boats.sail(room.player(player.id)?.aboard?.boat, id, part, to),
      row: (angle) => {
        const aboard = room.player(player.id)?.aboard
        if (aboard) room.boats.row(aboard.boat, player.position, angle)
      },
      rope: (id, slot) => room.boats.rope(player, id, slot, giveRope),
      tie: (id, fence) => room.boats.tie(player, id, fence),
      tiedTo: (fence) => room.boats.tiedTo(fence) !== undefined,
      untie: (fence) => room.boats.untie(fence, giveRope),
    },
  }
}
