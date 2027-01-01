import {
  bodyTenths,
  copyValue,
  HASH_INTERVAL,
  inventoryDataToWire,
  inventoryToWire,
  MAX_COMMAND_LEAD,
  MAX_QUEUED_INPUTS,
  sameValue,
  tileOfUnits,
  TPS,
  type FactoryWorld,
  type Inventory,
  type RequestMessage,
  type StateMessage,
  type StreamEvent,
} from '@factory/shared'
import type { Pipes } from '../buildings/pipes.ts'
import type { Combat } from '../combat/combat.ts'
import type { Fishing } from '../players/fishing.ts'
import type { PlayerMoves } from '../players/player-moves.ts'
import { craftingState, flush, gearOf, tellAll, type ServerPlayer } from '../players/server-player.ts'
import type { ChunkGrowth } from '../world/chunk-growth.ts'
import type { Dungeons } from '../world/dungeons.ts'
import { tellCreatures, type ChunkSync, type CreatureFeed } from './chunk-sync.ts'
import type { RoomState } from './room-state.ts'

// The fewest ticks between two resyncs of the same chunk for the same client.
const RESYNC_COOLDOWN = HASH_INTERVAL
// How often a player with a pipe open is told what its network holds (if that has changed), in ticks.
const PIPE_INFO_EVERY = 10

// What the session is handed of the room's parts.
export type SessionParts = {
  world: FactoryWorld
  sync: ChunkSync
  growth: ChunkGrowth
  pipes: Pipes
  dungeons: Dungeons
  combat: Combat
  fishing: Fishing
  moves: PlayerMoves
  // What the pages are told of the creatures near them, each kind (see CreatureNews), kept from tick to tick.
  creatureNews: readonly CreatureFeed[]
}

// The room's side of its connection with each page: what comes in (requests and commands, movement inputs, the log's
// acknowledgements), what goes out at the end of every tick (the log, what each page is to know of the creatures near
// it, and the state), and what everyone is told when it changes (who is playing, the room's settings, what each player
// holds and wears).
export class Session {
  constructor(
    private readonly state: RoomState,
    private readonly parts: SessionParts,
  ) {}

  // A request off the wire. Returns the answer to send back: the last request the room has everything up to.
  receiveRequest(player: ServerPlayer, message: RequestMessage): number {
    const { state } = this
    for (const { s, r } of player.page.requests.receive(message)) {
      if (r.k === 'bad') {
        player.page.outbox.push({ k: 'result', tick: state.tick + 1, seq: s, ok: false, why: 'invalid' })
      } else if (r.k === 'cmd') {
        // A command that arrives after its tick runs on the next one. One stamped too far ahead is turned down.
        const next = state.tick + 1
        const late = r.tick > state.tick + MAX_COMMAND_LEAD
        state.commands.push({ tick: late ? next : Math.max(next, r.tick), playerId: player.id, seq: s, command: r.c, late })
      } else if (player.page.chunks.has(r.chunk)) {
        const last = player.page.lastResync.get(r.chunk)
        if (last === undefined || state.tick - last >= RESYNC_COOLDOWN) {
          player.page.lastResync.set(r.chunk, state.tick)
          this.resendChunk(player, r.chunk)
          if (this.parts.sync.keepDumps)
            player.page.outbox.push({ k: 'dump', tick: state.tick + 1, chunk: r.chunk, at: r.tick, dump: this.parts.sync.dumpAt(r.chunk, r.tick) })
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
  resend(now: number): void {
    for (const player of this.state.players.values()) player.page.log.resend(now)
  }

  // The tick is done (the end of phase C): chunk hashes are sent, pages start and stop simulating chunks as they move,
  // and each page gets its batch of the log for the tick, what it is to know of the creatures near it, and the state:
  // where everyone is.
  endTick(tick: number): void {
    const players = this.state.playerList
    const { sync, creatureNews, combat, fishing, moves } = this.parts
    sync.sendHashes(tick)
    // What each creature near anyone is, worked out once this tick however many players are near it (and compared with
    // what it was on the last: see CreatureNews), and where those near each player are.
    for (const news of creatureNews) news.begin()
    const sightings = new Map<number, ReturnType<typeof tellCreatures>>()
    for (const player of players) {
      this.updateChunks(player, tick)
      this.sendPipeInfo(player, tick)
      sightings.set(player.id, tellCreatures(creatureNews, player, tick))
      flush(player, tick)
    }
    for (const news of creatureNews) news.forgetKills()
    this.sendGear(players)
    const positions: Array<[number, number, number]> = players.map((player) => [player.id, player.position.x, player.position.y])
    const aboard = players.flatMap(({ id, aboard: on }): Array<[number, number]> => (on ? [[id, on.boat]] : []))
    const seats: Array<[number, number]> = players.filter((player) => player.seat).map((player) => [player.id, player.seat!.id])
    const lines = fishing.lines(players, this.state.now)
    const fleet = tick % TPS === 0 ? moves.fleet() : undefined
    for (const player of players) {
      const flying = combat.inChunks(player.page.chunks, tick)
      player.page.transport.sendState({
        tick,
        logSeq: player.page.log.lastSeq,
        lastInput: player.input.lastPlayed,
        players: positions,
        health: player.health,
        body: bodyTenths(player.body),
        ...(player.moving.x !== 0 || player.moving.y !== 0 ? { moving: [player.moving.x, player.moving.y] as [number, number] } : {}),
        ...this.hallAirOf(player),
        ...sightings.get(player.id),
        ...(flying.length > 0 ? { shots: flying } : {}),
        ...moves.boatsNear(player),
        ...(aboard.length > 0 ? { aboard } : {}),
        ...(fleet ? { fleet } : {}),
        ...(lines.length > 0 ? { fishing: lines } : {}),
        ...(player.aboard ? { standingOn: [player.aboard.boat, player.aboard.x, player.aboard.y] as [number, number, number] } : {}),
        ...(seats.length > 0 ? { seats } : {}),
        ...(player.seat ? { sittingIn: [player.seat.id, player.seat.held] as [number, number] } : {}),
        ...(player.rising ? { rising: player.rising } : {}),
        ...(player.rope ? { rope: [Math.round(player.rope.x * 1000) / 1000, Math.round(player.rope.y * 1000) / 1000] as [number, number] } : {}),
        crafting: craftingState(player.crafting),
      })
    }
  }

  // Starts and stops the player's client simulating chunks as the player moves (see ChunkSync.update), growing each
  // chunk it starts simulating, if nobody has been near it before.
  updateChunks(player: ServerPlayer, tick: number): void {
    this.parts.sync.update(player, tick, (chunk) => this.parts.growth.grow(chunk))
  }

  sendRoom(): void {
    tellAll(this.state.players.values(), this.state.settings.event())
  }

  sendRoster(): void {
    const players = [...this.state.players.values()].map((player): [number, string] => [player.id, player.name])
    tellAll(this.state.players.values(), { k: 'roster', players })
  }

  // Tells everyone what each player holds and wears when it changes (and a new player about everyone: see
  // RoomPlayers.join).
  private sendGear(players: readonly ServerPlayer[]): void {
    for (const player of players) {
      const gear = gearOf(player)
      if (player.page.gear && sameValue(player.page.gear, gear)) continue
      player.page.gear = gear
      tellAll(this.state.players.values(), { k: 'gear', id: player.id, ...gear })
    }
  }

  // What the network of the pipe a player has open holds (see pipes.ts), every PIPE_INFO_EVERY ticks while it changes,
  // and at once when they open it. It is only shown: no page simulates a network.
  private sendPipeInfo(player: ServerPlayer, tick: number): void {
    const { world, pipes } = this.parts
    const open = player.using ? world.entity(player.using) : undefined
    if (open?.kind !== 'pipe') {
      player.page.pipe = undefined
      return
    }
    if (player.page.pipe?.id === open.id && tick % PIPE_INFO_EVERY !== 0) return
    const net = pipes.info(world, open.id)
    if (!net) return
    if (player.page.pipe?.id === open.id && sameValue(player.page.pipe.net, net)) return
    player.page.pipe = { id: open.id, net: copyValue(net) }
    player.page.outbox.push({ k: 'net', id: open.id, net })
  }

  // The air in the frost lich's rooms where a player is, while it is being fought (colder the longer it goes on: see
  // Dungeons.airAt), for their page to snow there by (`hallAir` in the state message).
  private hallAirOf(player: ServerPlayer): Partial<Pick<StateMessage, 'hallAir'>> {
    const air = this.parts.dungeons.airAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
    return air === undefined ? {} : { hallAir: air }
  }
}

// A player's inventory for their page ('pinv'): its slots, and what their items carry.
export function inventoryEvent(inventory: Inventory, tick: number): StreamEvent {
  const data = inventoryDataToWire(inventory)
  return { k: 'pinv', tick, inv: inventoryToWire(inventory), ...(data ? { data } : {}) }
}
