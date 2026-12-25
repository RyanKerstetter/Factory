import {
  chunkDistance,
  chunkOfTile,
  chunksAround,
  copyValue,
  HASH_INTERVAL,
  infoChange,
  sameValue,
  SUBSCRIBE_RADIUS,
  tileOfUnits,
  UNSUBSCRIBE_RADIUS,
  SIGHTINGS,
  type ChunkSnapshot,
  type CreatureEvent,
  type CreatureInfos,
  type CreatureKind,
  type FactoryWorld,
  type InfoChange,
  type LinkResult,
  type Sighting,
  type StateMessage,
  type StreamEvent,
} from '@factory/shared'
import type { Creature, CreatureSet } from './creatures/creatures.ts'
import type { ServerPlayer } from './players/server-player.ts'

// Which pages simulate which chunks, and what they are sent of them: a chunk's snapshot when a page starts simulating
// it (or gets it wrong), what changes in it as it changes, its hash now and then to check against, and the creatures
// near each page.

// How many entities, links and items on the ground go in one part of a chunk snapshot, so no part is too long to send.
const SNAPSHOT_ENTITIES_PER_PART = 50
const SNAPSHOT_LINKS_PER_PART = 200
const SNAPSHOT_DROPS_PER_PART = 200
// How many of each chunk's dumps are kept.
const DUMPS_KEPT = 4

export class ChunkSync {
  // The players whose pages simulate each chunk.
  private readonly subscribers = new Map<number, Set<ServerPlayer>>()
  // A copy of each chunk at the ticks its hash was sent, so a page that disagrees can be shown the server's copy to
  // compare with (only with `keepDumps`, for development: it costs a snapshot per chunk per HASH_INTERVAL).
  private readonly dumps = new Map<number, Array<{ tick: number; snapshot: ChunkSnapshot }>>()

  constructor(
    private readonly world: FactoryWorld,
    readonly keepDumps: boolean,
  ) {}

  // The chunks some page simulates.
  watched(): number[] {
    return [...this.subscribers.keys()].filter((chunk) => this.subscribers.get(chunk)?.size)
  }

  // Starts and stops the player's client simulating chunks as the player moves: the chunks within SUBSCRIBE_RADIUS
  // of the player's are sent as they are now (each grown first, if it has not been: `grow`), and those further than
  // UNSUBSCRIBE_RADIUS are let go. Chunks it got wrong (see `resync`) are sent again.
  update(player: ServerPlayer, tick: number, grow: (chunk: number) => void): void {
    const centre = chunkOfTile(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
    for (const chunk of [...player.page.chunks].sort((a, b) => a - b)) {
      if (chunkDistance(centre, chunk) <= UNSUBSCRIBE_RADIUS) continue
      player.page.chunks.delete(chunk)
      this.subscribersOf(chunk).delete(player)
      player.page.resync.delete(chunk)
      player.page.outbox.push({ k: 'unload', tick, chunk })
    }
    for (const chunk of chunksAround(centre, SUBSCRIBE_RADIUS)) {
      if (player.page.chunks.has(chunk)) continue
      player.page.chunks.add(chunk)
      this.subscribersOf(chunk).add(player)
      grow(chunk)
      this.pushSnapshot(player, chunk, tick)
    }
    for (const chunk of [...player.page.resync].sort((a, b) => a - b)) {
      if (player.page.chunks.has(chunk)) this.pushSnapshot(player, chunk, tick)
    }
    player.page.resync.clear()
  }

  // A player who has left: their page simulates nothing now.
  forget(player: ServerPlayer): void {
    for (const chunk of player.page.chunks) this.subscribersOf(chunk).delete(player)
    player.page.chunks.clear()
  }

  // Logs an event to every page that simulates any of the chunks, once each.
  tell(chunks: Iterable<number>, event: StreamEvent): void {
    const told = new Set<ServerPlayer>()
    for (const chunk of chunks) {
      for (const player of this.subscribers.get(chunk) ?? []) {
        if (told.has(player)) continue
        told.add(player)
        player.page.outbox.push(event)
      }
    }
  }

  // A link's result goes to each page that simulates one end of it and not the other (one that simulates both works it
  // out itself).
  tellLinkResult(result: LinkResult, tick: number): void {
    const link = this.world.link(result.link)
    if (!link || link.fromChunk === link.toChunk) return
    const from = this.subscribers.get(link.fromChunk)
    const to = this.subscribers.get(link.toChunk)
    for (const player of from ?? []) {
      if (!to?.has(player)) player.page.outbox.push({ k: 'link', tick, result: result })
    }
    for (const player of to ?? []) {
      if (!from?.has(player)) player.page.outbox.push({ k: 'link', tick, result: result })
    }
  }

  // Sends each chunk's hash to the pages simulating it, every HASH_INTERVAL ticks (each chunk on a tick of its own, so
  // they are spread out), keeping a dump of it with `keepDumps`.
  sendHashes(tick: number): void {
    for (const chunk of this.world.chunkIds) {
      if ((tick + chunk) % HASH_INTERVAL !== 0) continue
      const subscribers = this.subscribers.get(chunk)
      if (!subscribers || subscribers.size === 0) continue
      const hash = this.world.hashChunk(chunk)
      for (const player of subscribers) player.page.outbox.push({ k: 'hash', tick, chunk, hash })
      if (this.keepDumps) {
        const kept = this.dumps.get(chunk) ?? []
        kept.push({ tick, snapshot: this.world.snapshotChunk(chunk) })
        this.dumps.set(chunk, kept.slice(-DUMPS_KEPT))
      }
    }
  }

  // The dump kept of a chunk at the tick its hash was sent, if it is still kept.
  dumpAt(chunk: number, tick: number): ChunkSnapshot | null {
    return this.dumps.get(chunk)?.find((entry) => entry.tick === tick)?.snapshot ?? null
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
      player.page.outbox.push({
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
}

// ---- the creatures near each page

// Where a creature near a page is goes to it in full (see Sighting) only once it is more than POSITION_BAND units (a
// 128th of a tile, under a pixel on the screen) from where the page was last told it is, along either axis: what walks
// moves further than that every tick, but a crowd pushing and shoving in a pen (see bodies.ts) only shifts each one by
// a unit or two, back and forth, and the page draws it where it was. Once it has moved, it is sent in full for
// POSITION_REPEAT ticks running (the state messages are not sent again if they are lost, so where it ended up goes out
// a few times over), and then as only its ID. And each one goes out in full every POSITION_REFRESH ticks anyway (each
// on a tick of its own), so one whose last few were all lost is put right within a second.
const POSITION_BAND = 2
const POSITION_REPEAT = 4
const POSITION_REFRESH = 30

// What a player's page has been told of a creature near it: which version of what it is (see CreatureNews), where it
// is (units), and the tick it was last told it had moved (or came near).
export type Told = { version: number; x: number; y: number; movedAt: number }

// A creature as the pages are told of it on a tick: what it is (a copy of its info, kept as it was) and which version
// of that, the version it changed from on this tick and what changed (none if it is new, or the same as on the last
// tick); and the events telling it, each made once (for whoever needs it).
type News<I> = {
  id: number
  info: I
  version: number
  from?: number
  change?: InfoChange<I>
  full?: StreamEvent
  changed?: StreamEvent
}

// One kind of creature's news, as the room hands it each page (see CreatureNews).
export type CreatureFeed = {
  readonly kind: CreatureKind
  begin(): void
  sightings(player: ServerPlayer, tick: number): Sighting[]
  forgetKills(): void
}

// What the pages are told of one kind of creature (see CreatureKind: the animals, the monsters, the pets or the bugs),
// from the room's set of them (none in a game without them): what each one near anyone is, worked out once a tick
// however many players are near it, and kept from one tick to the next, so a page that knew it on the last tick is told
// only what has changed of it (an InfoChange; each time a creature's info changes it is a new version); and where each
// one is (see `sightings`).
export class CreatureNews<K extends CreatureKind, C extends Creature> implements CreatureFeed {
  private last = new Map<number, News<CreatureInfos[K]>>()
  private now = new Map<number, News<CreatureInfos[K]>>()
  private versions = 0

  constructor(
    readonly kind: K,
    private readonly set: CreatureSet<C>,
    private readonly info: (creature: C) => CreatureInfos[K],
  ) {}

  // A new tick: each creature is compared with what it was on the last one. One nobody was near on the last tick is
  // forgotten (no page knew it then: see `sightings`, which lets go of one that is no longer near).
  begin(): void {
    this.last = this.now
    this.now = new Map()
  }

  // Tells a player's page about the creatures of this kind near it: what each it has not been told of is, what has
  // changed of each it knew, and that the ones it knew of that are no longer near have gone (with the damage of the
  // blow, if one was killed). Gives where the near ones are, for the state message: each in full while it moves, for its
  // first POSITION_REPEAT ticks near and now and then besides, else only its ID (see POSITION_BAND).
  sightings(player: ServerPlayer, tick: number): Sighting[] {
    const sent = player.page.sent[this.kind]
    const seen = new Set<number>()
    const sightings: Sighting[] = []
    for (const creature of this.set.inChunks(player.page.chunks)) {
      seen.add(creature.id)
      const now = this.of(creature)
      let told = sent.get(creature.id)
      const event = this.tell(now, told?.version)
      if (event) player.page.outbox.push(event)
      if (!told) sent.set(creature.id, (told = { version: now.version, x: creature.x, y: creature.y, movedAt: tick }))
      else {
        told.version = now.version
        if (Math.abs(creature.x - told.x) > POSITION_BAND || Math.abs(creature.y - told.y) > POSITION_BAND) {
          told.x = creature.x
          told.y = creature.y
          told.movedAt = tick
        }
      }
      const full = tick - told.movedAt < POSITION_REPEAT || (tick + creature.id) % POSITION_REFRESH === 0
      sightings.push(full ? [creature.id, told.x, told.y] : creature.id)
    }
    for (const id of [...sent.keys()]) {
      if (seen.has(id)) continue
      sent.delete(id)
      player.page.outbox.push(this.gone(id))
    }
    return sightings
  }

  // Forgets the tick's kills, once every page has been told of them.
  forgetKills(): void {
    this.set.forgetKills()
  }

  // What a creature is this tick, and what has changed of it since the last.
  private of(creature: C): News<CreatureInfos[K]> {
    let news = this.now.get(creature.id)
    if (news) return news
    const info = this.info(creature)
    const before = this.last.get(creature.id)
    if (before && sameValue(before.info, info))
      news = { id: creature.id, info: before.info, version: before.version, ...(before.full ? { full: before.full } : {}) }
    else {
      const change = before ? infoChange(before.info, info) : undefined
      news = { id: creature.id, info: copyValue(info), version: ++this.versions, ...(before ? { from: before.version } : {}), ...(change ? { change } : {}) }
    }
    this.now.set(creature.id, news)
    return news
  }

  // What to tell a page that has version `had` of a creature (undefined: it does not know it) of what it is now: what
  // has changed, if it has the version this one changed from, else the whole of it; nothing if it is up to date.
  private tell(news: News<CreatureInfos[K]>, had: number | undefined): StreamEvent | undefined {
    if (had === news.version) return undefined
    if (had !== undefined && had === news.from && news.change)
      return (news.changed ??= { k: `${this.kind}Change`, id: news.id, info: news.change } as CreatureEvent)
    return (news.full ??= { k: this.kind, info: news.info } as CreatureEvent)
  }

  // That one a page knew of has gone: out of range, or killed on this tick (with the damage of the killing blow, and
  // whether poison dealt it).
  private gone(id: number): StreamEvent {
    const died = this.set.killedBy(id)
    return { k: `${this.kind}Gone`, id, ...(died !== undefined ? { died } : {}), ...(this.set.killedByPoison(id) ? { poison: true } : {}) } as CreatureEvent
  }
}

// Tells a player's page about every kind of creature near it (see CreatureNews.sightings), and gives where they are,
// as the state message's fields (see SIGHTINGS; none for a kind with none near).
export function tellCreatures(feeds: readonly CreatureFeed[], player: ServerPlayer, tick: number): Pick<StateMessage, (typeof SIGHTINGS)[CreatureKind]> {
  const fields: Pick<StateMessage, (typeof SIGHTINGS)[CreatureKind]> = {}
  for (const feed of feeds) {
    const seen = feed.sightings(player, tick)
    if (seen.length > 0) fields[SIGHTINGS[feed.kind]] = seen
  }
  return fields
}
