import {
  applyWorldEvent,
  chunkOfDrop,
  dropFromState,
  chunkOfTile,
  creatureNewsOf,
  eventPhase,
  FactoryWorld,
  inventoryFromWire,
  playerInventory,
  NO_ITEM,
  pipeFlow,
  runningOn,
  runsOnServer,
  type ChunkSnapshot,
  type CreatureInfo,
  type CreatureInfos,
  type CreatureKind,
  type CreatureNewsOf,
  type Entity,
  type Inventory,
  type InfoChange,
  type ItemId,
  type LogMessage,
  type NowEvent,
  type Refusal,
  type StreamEvent,
  type Terrain,
  terrainOf,
  withChange,
} from '@factory/shared'

export type CommandResult = { tick: number; seq: number; ok: boolean; why?: Refusal; moved?: number }
export type DesyncReport = { chunk: number; tick: number; hash: number }

// The room's settings, as the server last said (see the `room` event).
export type RoomSettings = Omit<Extract<StreamEvent, { k: 'room' }>, 'k'>

// What is done with each event that is not part of the simulation, as it arrives (see `eventPhase`), by its kind: the
// event itself, as protocol.ts has it.
export type NowHandlers = { [K in NowEvent['k']]?: (event: Extract<NowEvent, { k: K }>) => void }

export type MirrorCallbacks = {
  // Each event that is not part of the simulation (the welcome, who is in the game, the room's settings, a player hurt
  // or swinging, a trap going off...), as it arrives, by its kind. (The welcome is the mirror's too: it starts it.)
  on?: NowHandlers
  // What a creature near the player is, whenever it changes (see CreatureEvent: what has changed of one is put together
  // with what it was, and handed on whole); and one that has gone, `died` (the damage of the killing blow) if killed.
  onCreature?: <K extends CreatureKind>(kind: K, info: CreatureInfos[K]) => void
  onCreatureGone?: (kind: CreatureKind, id: number, died: number | undefined, poison: boolean) => void
  // One of this page's commands has run (or been turned down), on the tick just simulated.
  onResult?: (result: CommandResult) => void
  // The player's inventory, as of the tick just simulated.
  onPlayerInventory?: (inventory: Inventory) => void
  // A chunk's copy here does not match the server's. The page should tell the server, which sends it again.
  onDesync?: (report: DesyncReport, local: ChunkSnapshot) => void
  // The server's copy of a chunk this page reported (development builds only).
  onDump?: (chunk: number, tick: number, server: ChunkSnapshot | null) => void
}

// This page's copy of the factory: the chunks near the player, simulated tick by tick from the server's log. It never
// guesses: it simulates a tick only when it has everything the server logged for it, so it is always a few ticks
// behind the server and never has to undo anything. What the player has just asked for is drawn over it as a
// prediction (see prediction.ts), not put in it. The buildings the server alone runs (the work stations, the altars:
// see `server` in sim/entity.ts) it does not simulate: it has each as the server last sent it, and draws its running
// numbers on from then (see `drawn`).
//
// The log is complete up to `through`: a log message says how far it completes it, and so does each state message,
// with the number of the last log message sent before it (`noteState`).
export class FactoryMirror {
  readonly world = new FactoryWorld()
  seed = 0
  // The land (biomes, sea, cold), worked out from the seed and the settings in the welcome.
  terrain: Terrain | undefined
  playerId = 0
  // The last tick simulated. Before the welcome, nothing has been.
  simTick = -1
  through = -1
  started = false
  // How many times a chunk has been found to differ from the server's, and the chunks waiting to be sent again.
  desyncs = 0
  readonly desynced = new Set<number>()
  private readonly pending = new Map<number, StreamEvent[]>()
  private readonly assembling = new Map<number, ChunkSnapshot>()
  // The tick each building the server alone runs was last sent whole (in a `set` or an `add`, or with its chunk), to
  // draw its running numbers on from (see `drawn`).
  private readonly told = new WeakMap<Entity, number>()
  private lastLogSeq = 0
  private stateMarks: Array<{ t: number; s: number }> = []
  // What each creature near the player is, by kind, as the server last said: of one it has told of, it says only what
  // has changed (see InfoChange), and each is handed on whole.
  private readonly creatures: { readonly [K in CreatureKind]: Map<number, CreatureInfos[K]> } = {
    mob: new Map(),
    pet: new Map(),
    bug: new Map(),
  }

  constructor(private callbacks: MirrorCallbacks = {}) {}

  // Where what the server tells of goes from now on (the page makes the parts it goes to after the mirror itself).
  listen(callbacks: MirrorCallbacks): void {
    this.callbacks = callbacks
  }

  // A log message, in order (the reliable receiver has put them in order).
  receiveLog(message: LogMessage): void {
    for (const event of message.events) {
      if (eventPhase(event) === 'now') this.applyNow(event)
      else {
        const tick = (event as { tick: number }).tick
        const list = this.pending.get(tick)
        if (list) list.push(event)
        else this.pending.set(tick, [event])
      }
    }
    this.lastLogSeq = message.s
    if (message.throughTick !== undefined) this.through = Math.max(this.through, message.throughTick)
    this.settleStateMarks()
  }

  // A state message said the server was on tick `t` after sending log message `s`.
  noteState(t: number, s: number): void {
    if (!this.started) return
    if (s <= this.lastLogSeq) this.through = Math.max(this.through, t)
    else {
      this.stateMarks.push({ t, s })
      if (this.stateMarks.length > 256) this.stateMarks.shift()
    }
  }

  canStep(): boolean {
    return this.started && this.simTick < this.through
  }

  // Simulates the next tick: the commands logged for it, phase A, phase B (with the server's results for the links
  // this page sees only one end of, and then what the pipes' networks piped into and out of its buildings), then the
  // hashes to check and the chunks to start or stop simulating.
  step(): void {
    const tick = this.simTick + 1
    const events = this.pending.get(tick) ?? []
    this.pending.delete(tick)

    for (const event of events) {
      if (event.k === 'world') {
        // The server only sends a building to pages that simulate its chunk; never start a chunk on a stray one.
        if (event.event.t === 'add' && !this.world.hasChunk(chunkOfTile(event.event.entity.x, event.event.entity.y))) continue
        if (event.event.t === 'dropAdd' && !this.world.hasChunk(chunkOfDrop(dropFromState(event.event.drop)))) continue
        applyWorldEvent(this.world, event.event)
        if (event.event.t === 'set' || event.event.t === 'add') this.sentWhole(event.event.entity.id, tick)
      } else if (event.k === 'result') this.callbacks.onResult?.(event)
      else if (event.k === 'pinv') this.callbacks.onPlayerInventory?.(playerInventory(inventoryFromWire(event.inv, event.data)))
    }

    this.world.stepInterior(tick, this.seed)

    const accepted = new Map<number, ItemId>()
    const blocked = new Map<number, boolean>()
    for (const event of events) {
      if (event.k !== 'link') continue
      if (event.result.kind === 'accepted') accepted.set(event.result.link, event.result.item)
      else blocked.set(event.result.link, event.result.kind === 'blocked')
    }
    this.world.exchange({
      accepted: (link) => accepted.get(link) ?? NO_ITEM,
      blocked: (link) => blocked.get(link),
      mismatch: (link) => this.reportDesync(this.world.hasChunk(link.fromChunk) ? link.fromChunk : link.toChunk, tick),
    })
    // The pipes' networks are the server's alone: what they did to buildings here comes as results, in the order done.
    for (const event of events) {
      if (event.k !== 'pipe') continue
      const entity = this.world.entity(event.id)
      if (entity) pipeFlow(entity, event.liquid, event.delta)
    }

    for (const event of events) {
      switch (event.k) {
        case 'hash':
          if (this.world.hasChunk(event.chunk) && !this.desynced.has(event.chunk) && this.world.hashChunk(event.chunk) !== event.hash) {
            this.reportDesync(event.chunk, tick)
          }
          break
        case 'chunk': {
          const part = this.assembling.get(event.chunk)
          const snapshot = part ?? { chunk: event.chunk, entities: [], links: [], drops: [] }
          snapshot.entities.push(...event.entities)
          snapshot.links.push(...event.links)
          snapshot.drops.push(...event.drops)
          if (event.last) {
            this.assembling.delete(event.chunk)
            this.world.loadChunk(snapshot)
            for (const entity of snapshot.entities) this.sentWhole(entity.id, tick)
            this.desynced.delete(event.chunk)
          } else this.assembling.set(event.chunk, snapshot)
          break
        }
        case 'unload':
          this.world.dropChunk(event.chunk)
          this.desynced.delete(event.chunk)
          break
        case 'dump':
          this.callbacks.onDump?.(event.chunk, event.at, event.dump)
          break
      }
    }
    this.simTick = tick
  }

  // A building as it is to be drawn, `alpha` of the way from the last tick simulated to the next: one the server alone
  // runs with its running numbers moved on from when it was last sent whole (see `runningOn`: exactly where the server
  // has them, as they only go on by themselves till it says otherwise); anything else as it is.
  drawn<E extends Entity>(entity: E, alpha: number): E {
    const since = this.told.get(entity)
    return since === undefined ? entity : runningOn(entity, this.simTick - since + alpha)
  }

  // A building has just been put in whole, on tick `tick`: if the server alone runs it, it is drawn on from then.
  private sentWhole(id: number, tick: number): void {
    const entity = this.world.entity(id)
    if (entity && runsOnServer(entity.kind)) this.told.set(entity, tick)
  }

  // An event that is not part of the simulation: the welcome starts the mirror; a creature's is put together (see
  // `creatureNews`); and each is handed on by its kind (see `on`).
  private applyNow(event: StreamEvent): void {
    const creature = creatureNewsOf(event)
    if (creature) return this.creatureNews(creature, event)
    if (event.k === 'welcome') {
      this.seed = event.seed
      this.terrain = terrainOf(event.seed, event.terrain)
      this.playerId = event.playerId
      this.simTick = event.tick - 1
      this.started = true
    }
    const handle = this.callbacks.on?.[event.k as NowEvent['k']] as ((event: StreamEvent) => void) | undefined
    handle?.(event)
  }

  // What the server says of a creature near the player (see CreatureEvent): what one is, kept, and handed on; what has
  // changed of one it told of before, put together with what it was and handed on whole (a new info: whoever kept the
  // one before can tell what changed); or that one has gone.
  private creatureNews({ kind, tells }: CreatureNewsOf, event: StreamEvent): void {
    const known = this.creatures[kind] as Map<number, CreatureInfo>
    if (tells === 'gone') {
      const { id, died, poison } = event as { id: number; died?: number; poison?: boolean }
      known.delete(id)
      this.callbacks.onCreatureGone?.(kind, id, died, poison === true)
      return
    }
    if (tells === 'seen') {
      const { info } = event as { info: CreatureInfo }
      known.set(info.id, info)
      this.callbacks.onCreature?.(kind, info)
      return
    }
    const { id, info: change } = event as { id: number; info: InfoChange<CreatureInfo> }
    const before = known.get(id)
    if (!before) return
    const info = withChange(before, change)
    known.set(id, info)
    this.callbacks.onCreature?.(kind, info)
  }

  private settleStateMarks(): void {
    if (this.stateMarks.length === 0) return
    const kept: Array<{ t: number; s: number }> = []
    for (const mark of this.stateMarks) {
      if (mark.s <= this.lastLogSeq) this.through = Math.max(this.through, mark.t)
      else kept.push(mark)
    }
    this.stateMarks = kept
  }

  private reportDesync(chunk: number, tick: number): void {
    if (this.desynced.has(chunk)) return
    this.desynced.add(chunk)
    this.desyncs++
    this.callbacks.onDesync?.({ chunk, tick, hash: this.world.hashChunk(chunk) }, this.world.snapshotChunk(chunk))
  }
}
