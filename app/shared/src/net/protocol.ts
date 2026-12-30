import type { MobInfo } from '../creatures/mobs.ts'
import type { LichSpell } from '../creatures/monsters.ts'
import type { Command } from './commands.ts'
import type { Clock } from '../world/daylight.ts'
import type { InfoChange } from '../core/info-change.ts'
import type { InventoryData } from '../items/inventory.ts'
import type { EffectKind } from '../items/items.ts'
import type { TerrainSettings } from '../world/terrain.ts'
import type { PipeNetInfo } from '../buildings/pipes.ts'
import type { PetInfo } from '../creatures/pets.ts'
import type { BugInfo } from '../creatures/bugs.ts'
import type { Numbered } from './reliable-stream.ts'
import type { EntityState } from '../sim/entity.ts'
import type { ChunkSnapshot, LinkResult } from '../sim/factory-world.ts'
import type { DropState } from '../sim/drops.ts'
import type { WaystoneInfo } from '../buildings/waystones.ts'
import type { LinkState } from '../sim/links.ts'
import type { WorldEvent } from '../sim/world-events.ts'
import type { Refusal } from '../core/refusals.ts'
import type { Aboard } from '../player/boats.ts'

// What goes between the server and a page. There are two kinds of traffic on the one Geckos channel:
//
// - The log: a reliable, ordered stream (see reliable-stream.ts) of what happens to the factory, tick by tick. A page
//   simulates a tick only once it has everything the server logged for it. It is sent on the `log` event, and each
//   message says, in `th`, the last tick it completes.
// - Everything else is sent unreliably and only the newest matters: where the players are (`state`), the clock
//   (`ping`/`pong`) and the movement keys (`input`). The state goes over the network as bytes, not JSON, as Geckos'
//   raw message (see wire-codec.ts): it is most of what a page is sent.

// ---- server to page: the log

export type StreamEvent =
  // The first thing in the log: who the page is and where the world starts, and how its land lies (with the seed, all
  // the page needs to work out the biomes, the sea and the cold). Everything after it is from `tick` on.
  | { k: 'welcome'; tick: number; playerId: number; seed: number; code: string; name: string; terrain: TerrainSettings }
  // Who is in the game, sent whenever it changes. Not part of the simulation, so used as soon as it arrives.
  | { k: 'roster'; players: Array<[number, string]> }
  // Who the host is (the player who made the game, who can change its settings), whether players can hurt each other,
  // whether item spawning is on, whether there is day and night (`dayNight`, false for always day), and the clock (see
  // daylight.ts: with how fast it runs); sent on joining and whenever any of it changes (the clock only when it is set:
  // someone sleeping through the night, the host setting the time, or how fast it runs).
  | { k: 'room'; host: string; pvp: boolean; items: boolean; dayNight: boolean; clock: Clock }
  // A player was hurt by another (`amount`), and whether that knocked them out (back to the spawn, healed).
  | { k: 'hurt'; id: number; amount: number; died: boolean; poison?: boolean }
  // A target dummy was hit, this hard (it never breaks: this is only to show the number).
  | { k: 'dummy'; id: number; amount: number }
  // The player has truesight (they ate a truesight flesh): the fog over the far islands is lifted for them. Sent on
  // joining, if they have it, and when they get it.
  | { k: 'sight' }
  // What the player has eaten that is still working on them (see `effect` in items.ts): each its kind, the food, and how
  // many ticks it has left of how many it lasts. Sent whenever that changes (eaten, worn off, or gone with a knock-out).
  | { k: 'effects'; list: Array<[EffectKind, number, number, number]> }
  // Whether the player is flying, and how fast (percent of walking speed; 0: not flying). Sent when it changes.
  | { k: 'fly'; percent: number }
  // The player's fight with a fish came to an end: the fish landed (`item`, now in their things, or at their feet), or
  // the line snapped.
  | { k: 'fished'; outcome: 'caught' | 'snapped'; item?: number }
  // What a player holds (an item ID, 0 for nothing) and wears (head, body, feet: item IDs, 0 for none), for drawing
  // them: sent to everyone when it changes, and of everyone to a player who joins.
  | { k: 'gear'; id: number; held: number; armor: number[] }
  // A player attacked (for drawing it on other pages): with what (the item ID, 0 for fists), which way (radians), and
  // whether it was a charged attack, or which step of the weapon's attack sequence it was (see `combo` in weapons.ts;
  // none for the first).
  | { k: 'swung'; id: number; item: number; angle: number; charged?: 1; step?: number }
  // A spike trap in a copy of the dungeon was set off (for drawing it): its spikes come up `delay` ticks from now (see
  // DUNGEON_TRAPS and the room's dungeons.ts).
  | { k: 'trap'; slot: number; trap: number; delay: number }
  // The frost lich cast a spell that the pages draw (a blizzard, a wisp or an archer called up): where (units), how far
  // it reaches (tiles), and for how long (ticks).
  | { k: 'spell'; spell: LichSpell; x: number; y: number; radius: number; ticks: number }
  // Every waystone in the world (see waystones.ts): sent on joining, and to everyone whenever one is put down, named or
  // taken away.
  | { k: 'waystones'; list: WaystoneInfo[] }
  // A player started travelling between two waystones (their tiles), arriving `ticks` from now; and the end of it,
  // `arrived` if they did (else it was called off).
  | { k: 'warp'; id: number; from: { x: number; y: number }; to: { x: number; y: number }; ticks: number }
  | { k: 'warpEnd'; id: number; arrived: boolean }
  // A player lay down in a bed (its tile): moved onto it, they lie there `ticks`, then get up on top of it.
  | { k: 'sleep'; id: number; x: number; y: number; ticks: number }
  // Tiles dug up with a spade (`on`), or put back as they were: every one dug on joining, then each as it changes (see
  // bugs.ts). Only how the ground looks.
  | { k: 'dug'; tiles: Array<[number, number]>; on: boolean }
  // The network of the pipe `id` (which the player has open: see the `open` command), as it is now (see PipeNetInfo):
  // only shown, sent every PIPE_INFO_EVERY ticks while it changes. Networks are the server's alone (see pipes.ts).
  | { k: 'net'; id: number; net: PipeNetInfo }
  // Before phase A of `tick`: what a command did to a chunk this page simulates.
  | { k: 'world'; tick: number; event: WorldEvent }
  // Before phase A of `tick`: what became of one of this page's own commands (`seq` is the number it was sent with),
  // and how many items it moved, if it moves items.
  | { k: 'result'; tick: number; seq: number; ok: boolean; why?: Refusal; moved?: number }
  // Before phase A of `tick`: the player's inventory, whenever a command changes it (as an inventory is sent: see
  // `inventoryToWire`, and `data`, what its slots' items carry).
  | { k: 'pinv'; tick: number; inv: number[]; data?: InventoryData }
  // Phase B of `tick`: what happened on a link that this page simulates only one end of.
  | { k: 'link'; tick: number; result: LinkResult }
  // Phase B of `tick`, after the links: a bucket of `liquid` (its number in LIQUIDS) piped into (`delta` 1) or out of
  // (`delta` -1) building `id`, which this page simulates, by a pipes' network (see `pipeFlow` in tanks.ts).
  | { k: 'pipe'; tick: number; id: number; liquid: number; delta: number }
  // After `tick`: a chunk's hash, to check the page's copy against.
  | { k: 'hash'; tick: number; chunk: number; hash: number }
  // After `tick`: a chunk the page now simulates, as it is at the end of `tick`. A big chunk comes in parts, its
  // buildings, links and items on the ground shared out between them; `last` marks the last.
  | { k: 'chunk'; tick: number; chunk: number; entities: EntityState[]; links: LinkState[]; drops: DropState[]; last: boolean }
  // After `tick`: a chunk the page no longer simulates.
  | { k: 'unload'; tick: number; chunk: number }
  // After `tick`: in a development build, the server's copy of a chunk as it was at the end of tick `at`, which the
  // page reported a different hash for (or null if the server no longer has it), for comparing the two.
  | { k: 'dump'; tick: number; chunk: number; at: number; dump: ChunkSnapshot | null }
  // What a creature near the player is, what has changed of it, and that it has gone (see CreatureEvent).
  | CreatureEvent

export type LogMessage = Numbered<{ throughTick?: number; events: StreamEvent[] }>

// ---- server to page: the creatures

// The creatures the server alone runs, which cross chunk edges freely, so no page simulates them (see the server's
// mobs.ts, pets.ts and bugs.ts): each page is told of those near its player. Each kind has its own info (what one is:
// its kind, its health, what it is doing): the mobs (the animals and the monsters: see MobInfo), the pets and the bugs.
export type CreatureInfos = { mob: MobInfo; pet: PetInfo; bug: BugInfo }
export type CreatureKind = keyof CreatureInfos
export type CreatureInfo = CreatureInfos[CreatureKind]
export const CREATURE_KINDS = ['mob', 'pet', 'bug'] as const satisfies ReadonlyArray<CreatureKind>
// (Every kind is in CREATURE_KINDS: this does not compile otherwise.)
const everyCreatureKind: [CreatureKind] extends [(typeof CREATURE_KINDS)[number]] ? true : never = true
void everyCreatureKind

// What a page is told of a creature near its player, on the log: what it is (`info`), when it comes near (`<kind>`: a
// `mob`, a `pet`...); while it stays near, what has changed of it since the last tick (`<kind>Change`: an
// InfoChange, see info-change.ts, which the page's FactoryMirror puts together again); and that it has gone
// (`<kind>Gone`): out of range, or killed (`died`, the damage of the killing blow, and `poison` if poison dealt it).
// Where each one is goes in the state message (see SIGHTINGS).
export type CreatureEvent = {
  [K in CreatureKind]:
    | { k: K; info: CreatureInfos[K] }
    | { k: `${K}Change`; id: number; info: InfoChange<CreatureInfos[K]> }
    | { k: `${K}Gone`; id: number; died?: number; poison?: boolean }
}[CreatureKind]

// What a creature event tells, and of which kind of creature: what one is (`seen`), what has changed of it, or that
// it has gone. Undefined for any other event.
export type CreatureNewsOf = { kind: CreatureKind; tells: 'seen' | 'changed' | 'gone' }
const CREATURE_EVENTS = new Map<string, CreatureNewsOf>()
for (const kind of CREATURE_KINDS) {
  CREATURE_EVENTS.set(kind, { kind, tells: 'seen' })
  CREATURE_EVENTS.set(`${kind}Change`, { kind, tells: 'changed' })
  CREATURE_EVENTS.set(`${kind}Gone`, { kind, tells: 'gone' })
}
export function creatureNewsOf(event: StreamEvent): CreatureNewsOf | undefined {
  return CREATURE_EVENTS.get(event.k)
}

// Which field of the state message says where each kind of creature near the player is.
export const SIGHTINGS = { mob: 'mobs', pet: 'pets', bug: 'bugs' } as const satisfies {
  readonly [K in CreatureKind]: keyof StateMessage
}

// The phase of a tick an event belongs to, which is the order a page applies them in: `now`, as soon as it arrives (it
// is not part of the simulation; every creature event is), `before` phase A, in phase B (`exchange`), or `after` the
// tick. Every event but the creatures' has its phase here: a new one does not compile until it has.
export type EventPhase = 'now' | 'before' | 'exchange' | 'after'
const PHASES = {
  welcome: 'now',
  roster: 'now',
  room: 'now',
  hurt: 'now',
  dummy: 'now',
  sight: 'now',
  effects: 'now',
  fly: 'now',
  fished: 'now',
  gear: 'now',
  swung: 'now',
  trap: 'now',
  spell: 'now',
  waystones: 'now',
  warp: 'now',
  warpEnd: 'now',
  sleep: 'now',
  dug: 'now',
  net: 'now',
  world: 'before',
  result: 'before',
  pinv: 'before',
  link: 'exchange',
  pipe: 'exchange',
  hash: 'after',
  chunk: 'after',
  unload: 'after',
  dump: 'after',
} as const satisfies { readonly [K in Exclude<StreamEvent['k'], CreatureEvent['k']>]: EventPhase }

export function eventPhase(event: StreamEvent): EventPhase {
  return creatureNewsOf(event) ? 'now' : PHASES[event.k as keyof typeof PHASES]
}

// The events (but the creatures') used as soon as they arrive (see `eventPhase`).
type NowKind = { [K in keyof typeof PHASES]: (typeof PHASES)[K] extends 'now' ? K : never }[keyof typeof PHASES]
export type NowEvent = Extract<StreamEvent, { k: NowKind }>

// ---- server to page: unreliable

// What a page is told once a tick, besides the log (sent as bytes: see wire-codec.ts, where each field's name costs
// nothing). Lists of numbers are kept as lists (it packs them tightly); `...FromState` below read them by name.
export type StateMessage = {
  // The server's tick, and the number of the last log message sent before it (so a page that has every log message up
  // to `logSeq` has the whole log up to `tick`).
  tick: number
  logSeq: number
  // The last of this page's movement inputs the server has played.
  lastInput: number
  // Where everyone is: [player ID, x, y] in units (see playerFromState).
  players: Array<[number, number, number]>
  // Where the creatures near the player are, each kind (each a Sighting: one that has stood still a while is only its
  // ID; see SIGHTINGS).
  mobs?: Sighting[]
  pets?: Sighting[]
  bugs?: Sighting[]
  // What is in flight near the player (arrows, stones, spells: [id, item, x, y, 1 once it has stopped], and for
  // something lobbed up and over, a goblin shaman's hex, how high it is, in units).
  shots?: Array<[number, number, number, number, number] | [number, number, number, number, number, number]>
  // The player's own health, and how warm their body is, in tenths of a °C (see cold.ts).
  health?: number
  body?: number
  // While they are in the frost lich's rooms as it is fought, how cold the air there is (°C: see the server's
  // Dungeons.airAt), for it to snow there.
  hallAir?: number
  // Where the boats near the player are (see BoatState), and which players are aboard which boat ([player ID, boat
  // ID]).
  boats?: BoatState[]
  aboard?: Array<[number, number]>
  // Every boat there is, wherever it is, for the map, once a second ([ID, its kind (its place in BOAT_KINDS), x, y]).
  fleet?: Array<[number, number, number, number]>
  // Every fishing line out (see the room's fishing.ts): [player ID, where its bobber, or the fish on it, is (units), the
  // line's tension (thousandths of what snaps it), 1 with a fish on it (else 0), the side its player is pulling it to
  // (thousandths: see `pullDirection`) or null while they are not pulling, the way the fish is running (thousandths of a
  // radian) or null while it is not].
  fishing?: Array<[number, number, number, number, number, number | null, number | null]>
  // While the player is aboard a boat, where on it they are after input `lastInput` ([boat ID, x, y], units
  // from its middle along its own axes: see aboardFromState).
  standingOn?: [number, number, number]
  // Which players sit in which seat ([player ID, the seat's entity ID]: see seats.ts); and, while the player sits, the
  // seat they sit in after input `lastInput`, and the movement keys still held since they sat ([seat ID, keys]).
  seats?: Array<[number, number]>
  sittingIn?: [number, number]
  // Just stood up from a seat, how many more ticks the player is held still after input `lastInput` (see RISE_TICKS).
  rising?: number
  // While the player is making something by hand: the ticks spent on it so far, and what waits to be made, it included,
  // by recipe, the one being made first ([recipe ID, how many times over]).
  crafting?: [number, Array<[number, number]>]
  // While a rope is pulling the player along, how fast (units a tick, [x, y]: see `ropeStep`), for the page to play its
  // inputs on from.
  rope?: [number, number]
}

// A boat, in a state message: [ID, its kind (its place in BOAT_KINDS), x, y, angle in thousandths of a radian, the player
// leading it on a rope or 0, the fence it is tied to or 0], and a sailboat's [how much sail is up, its boom in radians, its
// rudder], each in thousandths (see boats.ts, and Sailing in sailing.ts).
export type BoatState = [
  id: number,
  kind: number,
  x: number,
  y: number,
  angle: number,
  leader: number,
  post: number,
  ...sailing: [] | [sail: number, boom: number, rudder: number],
]

// The state's lists read by name.
export function playerFromState([id, x, y]: [number, number, number]): { id: number; x: number; y: number } {
  return { id, x, y }
}
export function aboardFromState([boat, x, y]: [number, number, number]): Aboard {
  return { boat, x, y }
}
// Where a creature near the player is, in a state message: [ID, x, y] (units) while it moves, for its first few ticks
// near, and now and then besides; else (it has stood still a while) only its ID: it is where it was last sent. (See
// CreatureNews.sightings in the room's chunk-sync.ts.)
export type Sighting = [number, number, number] | number
export type PongMessage = { c: number; t: number }
export type RequestAckMessage = { s: number }
export type ErrorMessage = { message: string }

// ---- page to server

// A command, or a report that a chunk's hash did not match.
export type Request =
  | { k: 'cmd'; tick: number; c: Command }
  | { k: 'desync'; chunk: number; tick: number; hash: number }
  // A request the server could not read (the server puts this in its place): it is answered as a command refused, so
  // the stream goes on past it rather than waiting for it forever.
  | { k: 'bad' }

export type RequestMessage = Numbered<{ r: Request }>
export type InputMessage = { i: Array<[number, number]> }

// The lobby API, over HTTP. A running game: its code (what invite links and the join box use), its world's name and
// seed, and who is in it. A saved world that is not running: the same, when it was last saved (ms since 1970), and
// everyone who has played in it.
export type GameInfo = { code: string; name: string; seed: number; players: number; playerNames: string[] }
export type SavedWorldInfo = { code: string; name: string; seed: number; savedAt: number; players: string[] }

// A player's name as the server keeps it: trimmed, and something if it is empty.
export function cleanName(name: string): string {
  const trimmed = name.replace(/\s+/g, ' ').trim().slice(0, 24)
  return trimmed || 'Cave dweller'
}
