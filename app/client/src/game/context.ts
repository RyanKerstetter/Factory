import {
  BODY_NORMAL,
  BUILDINGS,
  HOTBAR_SLOTS,
  inventoryTotals,
  PLAYER_MAX_HEALTH,
  playerInventory,
  rotateCW,
  SUB,
  type BuildingKind,
  type Command,
  type Direction,
  type EffectKind,
  type Inventory,
  type ItemId,
  type MobInfo,
  type PipeNetInfo,
  type WaystoneInfo,
  type PetInfo,
} from '@factory/shared'
import type { Sounds } from '../audio/sound-player.ts'
import type { Connection } from '../net/connection.ts'
import type { CreatureTracks } from '../net/creature-tracks.ts'
import type { FactoryMirror, RoomSettings } from '../net/factory-mirror.ts'
import type { LocalPlayer } from '../net/local-player.ts'
import type { Prediction } from '../net/prediction.ts'
import type { BoatTracks } from '../net/boat-tracks.ts'
import type { RemotePlayers } from '../net/remote-players.ts'
import type { GameView } from '../render3d/game-view.ts'
import type { Settings } from '../settings.ts'
import type { HudView } from '../ui/hud-view.ts'
import type { PauseMenu } from '../ui/pause-menu-view.ts'

// A pet as the page keeps it (see creatures/pets.ts and CreatureTracks): a pet has no health to lose, so `hp` is 0.
export type TrackedPet = PetInfo & { hp: number }

// A running game as its parts (the files in this folder) see it: what they share. startGame (game.ts) makes it and the
// parts, and ties them to the server's messages, the player's input and each frame.
export type Game = {
  // The name the player asked for, the game's code, and whether the world is run in this browser (singleplayer).
  readonly name: string
  readonly code: string
  readonly solo: boolean
  readonly settings: Settings
  readonly view: GameView
  readonly sounds: Sounds
  readonly hud: HudView
  readonly pause: PauseMenu
  // The page's copy of the world (see factory-mirror.ts), and the connection to the server it comes over.
  readonly mirror: FactoryMirror
  readonly connection: Connection
  // This player (see local-player.ts), the others, and what this player has asked for that the server has not yet
  // answered (see prediction.ts).
  readonly local: LocalPlayer
  readonly remotes: RemotePlayers
  readonly prediction: Prediction
  // The mobs (the animals and the monsters) and the boats near the player, as the server last said (see
  // creature-tracks.ts and boat-tracks.ts).
  readonly mobTracks: CreatureTracks<MobInfo>
  // The pets near the player (see game/creatures/pets.ts).
  readonly petTracks: CreatureTracks<TrackedPet>
  readonly boatTracks: BoatTracks
  readonly session: Session
  readonly selection: Selection
  readonly open: OpenPanel
  readonly pointer: Pointer
  // The tick the other players, the creatures and the boats were drawn at on the last frame (a little in the past: see
  // REMOTE_DELAY_TICKS), which each frame sets (see frame-loop.ts).
  remoteTick: number
  // Sends a command; gives its number (undefined if not sent).
  send(command: Command): number | undefined
  // The player's inventory and the buildings', as they will be once what has been asked for is done; and the player's
  // alone.
  predicted(): Predicted
  predictedInventory(): Inventory
  // Whether a point (tiles) is under the far islands' fog for this player (no truesight): what is there is not drawn,
  // and cannot be used.
  inFog(x: number, y: number): boolean
  // Does `go` in `ms`, unless the game has ended by then.
  later(ms: number, go: () => void): void
}

export type Predicted = ReturnType<Prediction['predictInventories']>

// A point in units, in tiles (where something is drawn, or a sound comes from).
export function tilesOf(spot: { x: number; y: number }): { x: number; y: number } {
  return { x: spot.x / SUB, y: spot.y / SUB }
}

// How many of each item an inventory has, whatever they carry (a crucible holding metal is a crucible all the same).
function totalsByItem(inventory: Inventory): Map<ItemId, number> {
  const totals = new Map<ItemId, number>()
  for (const { item, count } of inventoryTotals(inventory)) totals.set(item, (totals.get(item) ?? 0) + count)
  return totals
}

export type ItemCount = { item: ItemId; count: number }

// What the server has said about the player and the room they are in, as it last said it.
export class Session {
  // Whether the server has welcomed the page (nothing is sent before it has), and whether the player has been put where
  // it first said they are (see LocalPlayer.place).
  welcomed = false
  placed = false
  // Who is in the game, by ID; and whether the page has heard yet (so those already here are not announced as joining).
  readonly roster = new Map<number, string>()
  private rosterHeard = false
  // The world's name (the server says it when the page joins).
  worldName: string
  // The room's settings: who the host is, whether players can hurt each other, item spawning, and day and night (the
  // host can change them); and the clock (see daylight.ts), all day until the server says.
  room: RoomSettings = { host: '', pvp: true, items: false, dayNight: true, clock: { time: 0, at: 0, speed: 0 } }
  inventory: Inventory = playerInventory()
  health = PLAYER_MAX_HEALTH
  // Whether the player has truesight (they ate a truesight flesh): until then the far islands are under fog, and
  // nothing on them is drawn or can be walked onto. And whether they have just eaten one (to say the fog lifts).
  truesight = false
  expectingSight = false
  // What the player ate that is still working on them (see `effects` in protocol.ts): each its kind, the food, and
  // when it wears off and how long it lasts all told (page time, ms).
  effects: Array<{ kind: EffectKind; item: number; until: number; total: number }> = []
  // Whether the player flies, and how fast (percent of walking speed; 0: not flying), as the server last said; and how
  // fast they have set it to fly (see the settings' Game tab).
  fly = 0
  flySpeed = 300
  // How warm the player's body is, in tenths of a °C, as the server last said (see cold.ts).
  bodyTenths = BODY_NORMAL * 10
  // How cold the air is in the frost lich's rooms where the player is, while it is fought (°C); undefined elsewhere.
  hallAir: number | undefined = undefined
  // Every waystone in the world.
  waystones: WaystoneInfo[] = []
  // Every fishing line out, by its player (see `fishing` in the state message): where its bobber, or the fish on it, is
  // (units), the line's tension (0 slack to 1 about to snap), whether a fish is on it, and the side its player is
  // pulling it to (-1 to 1: see `pullDirection`; undefined while they are not pulling), and the way the fish is running
  // (radians; undefined while it is not).
  fishing = new Map<number, { x: number; y: number; tension: number; hooked: boolean; side?: number; run?: number }>()
  // The seat each player sitting sits in, by player (see `seats` in the state message).
  seats = new Map<number, number>()
  // What the server last said the network of the open pipe holds (see `net` in protocol.ts), and of which pipe.
  pipeNet: { id: number; net: PipeNetInfo } | undefined

  constructor(worldName: string) {
    this.worldName = worldName
  }

  // Who is in the game now: gives who has come and who has gone since the last time (nobody, the first time).
  setRoster(players: ReadonlyArray<[number, string]>): { joined: Array<[number, string]>; left: string[] } {
    const before = new Map(this.roster)
    this.roster.clear()
    for (const [id, name] of players) this.roster.set(id, name)
    const heard = this.rosterHeard
    this.rosterHeard = true
    if (!heard) return { joined: [], left: [] }
    return {
      joined: [...this.roster].filter(([id]) => !before.has(id)),
      left: [...before].filter(([id]) => !this.roster.has(id)).map(([, name]) => name),
    }
  }

  // The player's inventory now: gives how many more of each item there are than before, and how many fewer. A crucible
  // holding something else now is the same crucible, not one more.
  setInventory(inventory: Inventory): { gained: ItemCount[]; lost: ItemCount[] } {
    const before = totalsByItem(this.inventory)
    const now = totalsByItem(inventory)
    this.inventory = inventory
    const more = (than: Map<ItemId, number>, has: Map<ItemId, number>): ItemCount[] =>
      [...has].map(([item, count]) => ({ item, count: count - (than.get(item) ?? 0) })).filter(({ count }) => count > 0)
    return { gained: more(before, now), lost: more(now, before) }
  }
}

// What the player has picked on the hotbar, and the way what they put down faces.
export class Selection {
  // The hotbar slot picked, 0 to HOTBAR_SLOTS - 1, or -1 for bare hands: what is held, and what a left click puts down.
  slot = 0
  // The slot that was picked before bare hands (Q), to go back to.
  private beforeHand = 0
  // The way what is put down faces, turned a quarter clockwise with R (see `rotatable`): kept from one thing put down
  // to the next.
  private placeDir: Direction = 0

  // Bare hands, or, already bare-handed, back to what was held before.
  toggleHand(): void {
    if (this.slot === -1) this.slot = this.beforeHand
    else {
      this.beforeHand = this.slot
      this.slot = -1
    }
  }

  // `steps` slots on (back, if less than 0), wrapping round; from bare hands, from the slot held before.
  scroll(steps: number): void {
    const from = this.slot === -1 ? this.beforeHand : this.slot
    this.slot = (((from + steps) % HOTBAR_SLOTS) + HOTBAR_SLOTS) % HOTBAR_SLOTS
  }

  rotate(): void {
    this.placeDir = rotateCW(this.placeDir)
  }

  // The way a kind of building goes down: turned with R, if it turns.
  facingFor(kind: BuildingKind): Direction {
    return BUILDINGS[kind].rotatable ? this.placeDir : 0
  }

  // The way a boat goes down.
  get boatFacing(): Direction {
    return this.placeDir
  }
}

// What the player can have open over the world, one at a time: their inventory; the panel of a building (a chest, a
// station, a pipe); a waystone's (see waystones.ts); a crucible's or a lunchbox's, the one in a slot of theirs (see
// crucible.ts, lunchbox.ts); the map; or the quests.
export type Opened =
  | { k: 'inventory' | 'map' | 'quests' }
  | { k: 'building'; id: number }
  | { k: 'waystone'; id: number }
  | { k: 'crucible'; slot: number }
  | { k: 'lunchbox'; slot: number }

export class OpenPanel {
  private opened: Opened | undefined
  // Told what is open whenever that changes (see panel-sounds.ts).
  onChange: ((opened: Opened | undefined) => void) | undefined

  // What is open: another object each time something is opened.
  get now(): Opened | undefined {
    return this.opened
  }

  get anything(): boolean {
    return this.opened !== undefined
  }

  get map(): boolean {
    return this.opened?.k === 'map'
  }

  get quests(): boolean {
    return this.opened?.k === 'quests'
  }

  get inventory(): boolean {
    return this.opened?.k === 'inventory'
  }

  get building(): number | undefined {
    return this.opened?.k === 'building' ? this.opened.id : undefined
  }

  get waystone(): number | undefined {
    return this.opened?.k === 'waystone' ? this.opened.id : undefined
  }

  get crucible(): number | undefined {
    return this.opened?.k === 'crucible' ? this.opened.slot : undefined
  }

  get lunchbox(): number | undefined {
    return this.opened?.k === 'lunchbox' ? this.opened.slot : undefined
  }

  // Opens one (closing whatever else was open).
  show(opened: Opened): void {
    this.opened = opened
    this.onChange?.(opened)
  }

  close(): void {
    if (!this.opened) return
    this.opened = undefined
    this.onChange?.(undefined)
  }
}

// The mouse over the world: where it is on the canvas (CSS pixels from its top left), while it is over it; and the
// animal under it, as last drawn.
export class Pointer {
  at: { x: number; y: number } | undefined
  animal: number | undefined

  constructor(private readonly view: GameView) {}

  // The tile under it.
  tile(): { x: number; y: number } | undefined {
    if (!this.at) return undefined
    const at = this.view.pick(this.at)
    return { x: Math.floor(at.x), y: Math.floor(at.y) }
  }
}
