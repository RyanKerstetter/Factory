import assert from 'node:assert/strict'
import { GameRoom, type PlayerTransport, type ServerPlayer } from '@factory/room'
import { FactoryMirror, type CommandResult } from '../app/client/src/net/factory-mirror.ts'
import {
  countOf,
  decodeFrame,
  encodeFrame,
  getItem,
  isDesertSandAt,
  itemId,
  ITEMS,
  matches,
  PICKUP_DELAY_TICKS,
  SUB,
  onPyramid,
  waterAt,
  attackTiming,
  WEAPONS,
  ReliableReceiver,
  ReliableSender,
  isAnimalInfo,
  type AnimalInfo,
  type MobInfo,
  type Command,
  type DropList,
  type Inventory,
  type LogMessage,
  type PipeNetInfo,
  type StateMessage,
  type StationRecipe,
  type RequestMessage,
  type WorldEvent,
} from '@factory/shared'

// A tile of the desert's sand with nothing on it (nearest the desert's middle), and the tile west of it, to stand on.
export function desertTile(room: GameRoom): { x: number; y: number } {
  const desert = room.terrain.sites.find((site) => site.biome.key === 'desert')
  if (!desert) throw new Error('no desert in this world')
  for (let ring = 0; ring < 60; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue
        const x = desert.x + dx
        const y = desert.y + dy
        const fine = (tx: number): boolean =>
          isDesertSandAt(room.terrain, tx, y) && !waterAt(room.terrain, tx, y) && !onPyramid(room.terrain, tx, y) && !room.world.entityAt(tx, y)
        if (fine(x) && fine(x - 1)) return { x, y }
      }
    }
  }
  throw new Error('no open desert sand')
}

// Checks that the player holds as many of an item as a list in drops.json gives, `times` over.
export function assertDropped(client: TestClient, list: DropList, key: string, times = 1): void {
  const entries = list.filter((entry) => entry.item === itemId(key))
  assert.ok(entries.length > 0, `${key} is on the list`)
  const least = entries.reduce((sum, entry) => sum + (entry.chance === 100 ? entry.min : 0), 0) * times
  const most = entries.reduce((sum, entry) => sum + entry.max, 0) * times
  const have = countOf(client.player.inventory, itemId(key))
  assert.ok(have >= least && have <= most, `${have} ${key}, not ${least} to ${most}`)
}

// How many ticks after an attack is sent its hit has surely landed: the longest any weapon's first attack takes to hit,
// and a few for it to get there.
export const LANDS = Math.max(...[...WEAPONS.values()].map((weapon) => attackTiming(weapon, false).hit)) + 4

// How many of an item one go of a station's recipe takes.
export function needOf(recipe: StationRecipe, key: string): number {
  const input = recipe.inputs.find(([match]) => matches(match, itemId(key)))
  assert.ok(input, `it takes ${key}`)
  return input[1]
}

// All that a station's recipe takes, `times` over, by the items' keys (the first there is of any with a tag).
export function ingredientsOf(recipe: StationRecipe, times = 1): Record<string, number> {
  return Object.fromEntries(recipe.inputs.map(([match, need]) => [getItem(ITEMS.find((item) => matches(match, item.id))!.id).key, need * times]))
}

// Puts things from the player's inventory in a building.
export function putIn(client: TestClient, id: number, things: Record<string, number>): void {
  for (const [key, max] of Object.entries(things)) client.command({ k: 'put', id, item: itemId(key), max })
}

// A pretend network: messages wait in a queue until `deliver`, may be dropped, and come out shuffled.
export type Wire = { loss?: number; shuffle?: boolean; random?: () => number }

// A client wired straight to a room, through the same reliable stream the real page uses.
export class TestClient {
  readonly mirror: FactoryMirror
  readonly results: CommandResult[] = []
  // How each of this player's fights with a fish ended (see `fished`), and the lines out in the last state message.
  readonly fished: string[] = []
  fishing: StateMessage['fishing']
  // Who sits in which seat, and the seat this player sits in, in the last state message (see `seats` in protocol.ts).
  seats: StateMessage['seats']
  sittingIn: StateMessage['sittingIn']
  // Every boat there is, as last told (see `fleet` in protocol.ts).
  fleet: StateMessage['fleet']
  // What this player is making by hand, in the last state message.
  crafting: StateMessage['crafting']
  inventory: Inventory | undefined
  readonly player: ServerPlayer
  desyncReports = 0
  // How many link results the server has sent this client (one per item over an edge it sees only one side of).
  linkResults = 0
  // What the server has told this client about the animals near it.
  readonly animals = new Map<number, AnimalInfo>()
  // Whether the server has told this client its player has truesight (the far islands' fog lifted).
  sight = false
  // What the server last said the player ate is still doing to them (see `effects` in protocol.ts), and how fast they
  // fly (0: not flying).
  effects: ReadonlyArray<readonly [string, number, number, number]> = []
  fly = 0
  // What the server has said the network of each pipe this client had open holds, and how many buckets it has said
  // were piped into or out of buildings this client simulates (see `pipe` in protocol.ts).
  readonly pipeNets = new Map<number, PipeNetInfo>()
  pipeResults = 0
  // Every change to the world the server has told this client of, in order.
  readonly worldEvents: WorldEvent[] = []
  private readonly receiver = new ReliableReceiver<LogMessage>()
  private readonly requests: ReliableSender<{ r: RequestMessage['r'] }>
  private inbox: LogMessage[] = []
  private states: Array<{ t: number; s: number }> = []
  private outbox: RequestMessage[] = []

  constructor(
    readonly room: GameRoom,
    name: string,
    readonly wire: Wire = {},
  ) {
    this.mirror = new FactoryMirror({
      onResult: (result) => this.results.push(result),
      onPlayerInventory: (inventory) => {
        this.inventory = inventory
      },
      onCreature: (kind, info) => {
        if (kind === 'mob' && isAnimalInfo(info as MobInfo)) this.animals.set(info.id, info as AnimalInfo)
      },
      onCreatureGone: (kind, id) => {
        if (kind === 'mob') this.animals.delete(id)
      },
      on: {
        sight: () => {
          this.sight = true
        },
        effects: ({ list }) => {
          this.effects = list
        },
        fly: ({ percent }) => {
          this.fly = percent
        },
        net: ({ id, net }) => {
          this.pipeNets.set(id, net)
        },
        fished: ({ outcome }) => {
          this.fished.push(outcome)
        },
      },
      onDesync: (report) => {
        this.desyncReports++
        this.requests.send({ r: { k: 'desync', chunk: report.chunk, tick: report.tick, hash: report.hash } })
      },
    })
    this.requests = new ReliableSender((message) => this.outbox.push(message as RequestMessage), { resendMs: 0 })
    const transport: PlayerTransport = {
      // (Through the bytes a page is sent over the network, so every test sends what it sends that way: see
      // wire-codec.ts.)
      sendLog: (message) => this.inbox.push(decodeFrame(encodeFrame({ k: 'log', message })).message as LogMessage),
      sendState: (message) => {
        const sent = decodeFrame(encodeFrame({ k: 'state', message })).message as StateMessage
        this.states.push({ t: sent.tick, s: sent.logSeq })
        this.fishing = sent.fishing
        this.seats = sent.seats
        this.sittingIn = sent.sittingIn
        this.crafting = sent.crafting
        this.fleet = sent.fleet ?? this.fleet
      },
    }
    this.player = room.join(name, transport)
  }

  command(command: Command, tick = this.room.tick + 1): number {
    return this.requests.send({ r: { k: 'cmd', tick, c: command } })
  }

  // Hands over whatever is on the wire both ways, losing and shuffling some if the wire says so.
  deliver(): void {
    const random = this.wire.random ?? Math.random
    const lose = (): boolean => (this.wire.loss ?? 0) > 0 && random() < this.wire.loss!
    let inbox = this.inbox
    this.inbox = []
    if (this.wire.shuffle)
      inbox = inbox
        .map((message) => ({ message, key: random() }))
        .sort((a, b) => a.key - b.key)
        .map((entry) => entry.message)
    for (const message of inbox) {
      if (lose()) continue
      for (const ready of this.receiver.receive(message)) {
        this.linkResults += ready.events.filter((event) => event.k === 'link').length
        this.pipeResults += ready.events.filter((event) => event.k === 'pipe').length
        for (const event of ready.events) if (event.k === 'world') this.worldEvents.push(event.event)
        this.mirror.receiveLog(ready)
      }
    }
    if (!lose()) this.room.receiveLogAck(this.player, this.receiver.acknowledged)
    for (const state of this.states) this.mirror.noteState(state.t, state.s)
    this.states = []
    const outbox = this.outbox
    this.outbox = []
    for (const message of outbox) {
      if (lose()) continue
      this.requests.acknowledge(this.room.receiveRequest(this.player, message))
    }
    this.requests.resend()
    this.room.resend(Number.POSITIVE_INFINITY)
  }

  // Does something (`act`, which runs the room) with the player stood just north of a tile (their middle a tile from
  // its middle, clear of it), so it is in their reach however far PLAYER_REACH is; then puts them back where they were.
  beside<T>(x: number, y: number, act: () => T): T {
    const was = this.player.position
    this.player.position = { x: x * SUB + SUB / 2, y: (y - 1) * SUB + SUB / 2 }
    try {
      return act()
    } finally {
      this.player.position = was
    }
  }

  // Swings the building hammer in slot `slot` at the tile of building `id` until it is gone (at most `most` swings).
  hammerDown(id: number, slot: number, most = 40): void {
    for (let i = 0; i < most; i++) {
      const target = this.room.world.entity(id)
      if (!target) return
      this.command({ k: 'hammer', x: target.x, y: target.y, slot })
      run(this.room, [this], 2)
    }
  }

  // Picks up what lies on the ground round the player (within `tiles`: by default, all a hit within their reach knocks
  // loose), as a player walking over it does: once it can be picked up (PICKUP_DELAY_TICKS), the player stands on each
  // item in turn (on the server), and is put back where they were. (What is knocked loose always lands on the ground.)
  gather(tiles = 12): void {
    run(this.room, [this], PICKUP_DELAY_TICKS)
    const home = { ...this.player.position }
    for (const drop of this.room.world.allDrops()) {
      if (Math.hypot(drop.x - home.x, drop.y - home.y) > tiles * SUB || !this.room.world.drop(drop.id)) continue
      this.player.position = { x: drop.x, y: drop.y }
      run(this.room, [this], 1)
    }
    this.player.position = home
    run(this.room, [this], 2)
  }

  // Simulates every tick the log is complete for.
  catchUp(): void {
    while (this.mirror.canStep()) this.mirror.step()
  }
}

// Runs the room `ticks` ticks, handing messages over and letting every client catch up after each.
export function run(room: GameRoom, clients: readonly TestClient[], ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    room.step()
    for (const client of clients) {
      client.deliver()
      client.catchUp()
    }
  }
}

// Every chunk the client simulates, compared with the server's: the chunks that differ.
export function differingChunks(room: GameRoom, client: TestClient): number[] {
  const differ: number[] = []
  for (const chunk of client.mirror.world.chunkIds) {
    if (client.mirror.desynced.has(chunk)) continue
    if (room.world.hashChunk(chunk) !== client.mirror.world.hashChunk(chunk)) differ.push(chunk)
  }
  return differ
}
