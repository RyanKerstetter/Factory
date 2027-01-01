import {
  ARMOR_SLOT,
  BODY_NORMAL,
  dungeonKindAt,
  FASTEST_LUNGING,
  getItem,
  jsonLength,
  MAX_PACKET_CHARS,
  PLAYER_MAX_HEALTH,
  PLAYER_SPAWN,
  playerInventory,
  PUNCH_COOLDOWN_TICKS,
  ReliableReceiver,
  ReliableSender,
  STANDING,
  SUB,
  tileOfUnits,
  type Aboard,
  type ComboState,
  type CreatureKind,
  type Inventory,
  type LogMessage,
  type Moving,
  type PipeNetInfo,
  type PlayerPosition,
  type RequestMessage,
  type Seat,
  type StateMessage,
  type StreamEvent,
  type Terrain,
  dungeonExit,
} from '@factory/shared'
import type { ActiveEffect } from '../combat/effects.ts'
import type { FishingLine } from './fishing.ts'
import type { PlayerSave } from '../save/save.ts'

// A player as the server keeps them (see GameRoom): who they are, where, what they have, and what their page has been
// told.

// What a player's page has been told of a creature near it (see chunk-sync.ts): which version of what it is (see
// CreatureNews), where it is (units), and the tick it was last told it had moved (or came near).
export type Told = { version: number; x: number; y: number; movedAt: number }
// How a room reaches one player. The Geckos channel in index.ts, or a pipe straight into a client in the tests.
export type PlayerTransport = {
  sendLog(message: LogMessage): void
  sendState(message: StateMessage): void
}

// A player in the game, as the rules see them (what commands, attacks and the room's steps work on).
export type PlayerState = {
  readonly id: number
  position: PlayerPosition
  // How they are going, on their feet (see `stepMoving`).
  moving: Moving
  inventory: Inventory
  health: number
  // The last tick this player punched on.
  lastPunchTick: number
  // The building this player has open (0 for none): see the `open` command.
  using: number
  // The tick the player can attack again (every weapon shares it), and when they started charging an attack.
  attackReadyAt: number
  chargeFrom?: number
  // Where they are in their weapon's combo (see weapons.ts).
  combo?: ComboState
  // Until when a hit does not hurt them, after one that did (see HURT_GRACE_TICKS).
  graceUntil: number
  // How warm their body is, in °C (see cold.ts).
  body: number
  // A push that moves them over a few ticks (a knockback): units a tick, for so many more ticks.
  slide?: Slide
  // Where they slept last (the tile of a bed: a sleeping bag, a straw mat, a bed), to wake up at when knocked out.
  bed?: { x: number; y: number }
  // The hotbar slot they have picked (-1: bare hands).
  holding: number
  // When they can eat again (see FOOD_COOLDOWN_TICKS), and what they ate that is still working on them (see
  // effects.ts).
  foodReadyAt?: number
  effects?: ActiveEffect[]
  // The healing their accessories have built up that is not yet a whole point, in hundredths of a point a tick, as an
  // effect's `carry` (see `stepBodies` in room-players.ts).
  regenCarry?: number
  // Flying (a setting the host has: see the `fly` command), at this percent of walking speed: over and through
  // everything, nothing in their way and nothing pushing them about.
  fly?: number
  // The boat they are aboard, and where on it they stand (see boats.ts): their position goes where the boat takes it.
  aboard?: Aboard
  // How fast the ropes they hold are pulling them along (units a tick), while they are (see `pull` in animal-ropes.ts).
  rope?: { x: number; y: number }
  // The seat they sit in (see seats.ts): they stay on it, not walking, until a movement key stands them up. Just stood
  // up, how many more ticks they are held still (see RISE_TICKS).
  seat?: Seat
  rising?: number
  // Hand crafting (see `handCraft` in commands.ts).
  readonly crafting: HandCrafting
  // Travelling between two waystones (see warps.ts).
  warp?: Warp
  // Their fishing line out, if they have one (see fishing.ts): while it is, they are rooted, and their keys pull.
  fishing?: FishingLine
  // Whether they have eaten a truesight flesh: the fog over the far islands is lifted for them (without it they cannot
  // set foot there: see `solidFor` in player-moves.ts). It also gives them more health for good (see `playerMaxHealth`).
  truesight?: boolean
  // Until when they go through creatures, dashing (see combat.ts and `separateBodies`).
  dashingUntil?: number
  // Until when (that tick included) nothing hurts them: leaping, rushing or dashing (see combat.ts and `hurtPlayer`).
  invulnerableUntil?: number
  // The most health they could have on the last tick (see `playerMaxHealth`).
  mostHealth?: number
}

// What is being made by hand: the recipes waiting to be made, and how many ticks have gone into the first.
export type HandCrafting = { readonly queue: number[]; ticks: number }

// That, as the player's page is told it (see StateMessage's `crafting`), if there is any.
export function craftingState({ queue, ticks }: HandCrafting): StateMessage['crafting'] {
  if (queue.length === 0) return undefined
  const waiting = new Map<number, number>()
  for (const recipe of queue) waiting.set(recipe, (waiting.get(recipe) ?? 0) + 1)
  return [ticks, [...waiting]]
}

// A trip between two waystones: from and to which, the tick it started, and where the player was then (to call it off
// if they are knocked away).
export type Warp = { from: number; to: number; at: number; start?: PlayerPosition }

// How a player's page is kept up to date: the way to it, the log to it (and what has been written to it on the tick
// being run), its requests, the chunks it simulates (and those to send it again, and when each last was, for a bad
// hash: so a page that keeps getting one wrong is not flooded), and what it has been told of the creatures near it (see
// CreatureNews in chunk-sync.ts), of what everyone holds and wears (`gear`: see sendGear), and of the network of the
// pipe it has open (see sendPipeInfo).
export type PageLink = {
  readonly transport: PlayerTransport
  readonly log: ReliableSender<{ throughTick?: number; events: StreamEvent[] }>
  outbox: StreamEvent[]
  readonly requests: ReliableReceiver<RequestMessage>
  readonly chunks: Set<number>
  readonly resync: Set<number>
  readonly lastResync: Map<number, number>
  readonly sent: { readonly [K in CreatureKind]: Map<number, Told> }
  gear?: Gear
  pipe?: { id: number; net: PipeNetInfo }
}

// A player's movement inputs: those waiting to be played, [sequence, keys], oldest first; the last one queued and the
// last played; how many ticks running two or more have been waiting (see the room's stepMovement); and how far they may
// still be pushed (a lunge, a dash: see `withPush` in movement.ts), in units: it fills up again by PUSH_REFILL a
// second, to at most PUSH_ALLOWANCE.
export type InputQueue = {
  waiting: Array<[number, number]>
  lastQueued: number
  lastPlayed: number
  // The keys of the input played last (what is held down when they sit: see Seat).
  lastKeys: number
  backlog: number
  pushAllowance: number
}

// A player as the server keeps them: who they are and what the rules work on, their page, and their inputs.
export type ServerPlayer = PlayerState & {
  readonly name: string
  readonly page: PageLink
  readonly input: InputQueue
}

// How far a player may push themselves (lunging, dashing) in a while, in units (more than a knife's dash, and a lunge
// at every attack), so a page cannot send pushes to fly about.
export const PUSH_ALLOWANCE = 5 * SUB
// Units a second: at least as fast as lunge after lunge pushes (a lunging attack is ready again once its lunge is over:
// see FASTEST_LUNGING).
export const PUSH_REFILL = Math.max(3 * SUB, FASTEST_LUNGING)

// A push spread over a few ticks, so a knockback is quick but smooth rather than a jump.
export type Slide = { vx: number; vy: number; ticks: number }

// A player who has just joined: at the spawn, with what a new player has.
export function newPlayer(id: number, name: string, transport: PlayerTransport): ServerPlayer {
  return {
    id,
    name,
    position: { ...PLAYER_SPAWN },
    moving: STANDING,
    inventory: playerInventory(),
    health: PLAYER_MAX_HEALTH,
    lastPunchTick: -PUNCH_COOLDOWN_TICKS,
    using: 0,
    attackReadyAt: 0,
    graceUntil: 0,
    body: BODY_NORMAL,
    holding: 0,
    crafting: { queue: [], ticks: 0 },
    page: {
      transport,
      log: new ReliableSender((message) => transport.sendLog(message)),
      outbox: [],
      requests: new ReliableReceiver(),
      chunks: new Set(),
      resync: new Set(),
      lastResync: new Map(),
      sent: { mob: new Map(), pet: new Map(), bug: new Map() },
    },
    input: { waiting: [], lastQueued: 0, lastPlayed: 0, lastKeys: 0, backlog: 0, pushAllowance: PUSH_ALLOWANCE },
  }
}

// Writes an event to the log of every player given, on the tick being run.
export function tellAll(players: Iterable<ServerPlayer>, event: StreamEvent): void {
  for (const player of players) player.page.outbox.push(event)
}

// Sends what was logged for the player on this tick, in as many messages as it takes, the last saying that the log
// is complete up to `tick`. A tick with nothing logged sends nothing: the state message says how far the log goes.
export function flush(player: ServerPlayer, tick: number): void {
  if (player.page.outbox.length === 0) return
  const events = player.page.outbox
  player.page.outbox = []
  let batch: StreamEvent[] = []
  let size = 0
  for (const event of events) {
    const length = jsonLength(event) + 1
    if (batch.length > 0 && size + length > MAX_PACKET_CHARS) {
      player.page.log.send({ events: batch })
      batch = []
      size = 0
    }
    batch.push(event)
    size += length
  }
  player.page.log.send({ throughTick: tick, events: batch })
}

// What a player holds and wears, as item IDs (0 for nothing).
export type Gear = { held: number; armor: number[] }
export function gearOf(player: ServerPlayer): Gear {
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
// and their inventory by item key (and what each item carries).
export function playerSave(player: ServerPlayer, terrain: Terrain): PlayerSave {
  const dungeon = dungeonKindAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
  const inDungeon = dungeon !== undefined
  const where = (inDungeon ? dungeonExit(terrain, dungeon) : undefined) ?? player.position
  return {
    x: where.x,
    y: where.y,
    ...(player.bed ? { bed: [player.bed.x, player.bed.y] as [number, number] } : {}),
    health: player.health,
    inventory: player.inventory.slots.map((slot) =>
      slot.count <= 0 ? null : slot.data ? [getItem(slot.item).key, slot.count, slot.data] : [getItem(slot.item).key, slot.count],
    ),
    ...(player.aboard && !inDungeon ? { aboard: [player.aboard.boat, player.aboard.x, player.aboard.y] as [number, number, number] } : {}),
    ...(player.truesight ? { truesight: true as const } : {}),
  }
}
