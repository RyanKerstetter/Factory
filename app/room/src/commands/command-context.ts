import type {
  BoatPose,
  Command,
  Entity,
  FactoryWorld,
  HiveEntity,
  ItemId,
  PlayerPosition,
  Refusal,
  SailPart,
  TeleportPlace,
  Terrain,
  WorldEvent,
} from '@factory/shared'
import type { DropPlacing } from '../combat/drops.ts'
import type { PlayerState } from '../players/server-player.ts'

// What running a command needs from the game (see commands.ts): the world as it is on the tick, who asked, what the
// room lends it, and somewhere to write down what it changed. `emit` applies a world event to the server's world and
// logs it for the chunks' clients. Every module that carries out a command (hits.ts, food.ts, rituals.ts, metalwork.ts,
// the animals' and the combat's) takes one, and gives a CommandOutcome.
export type CommandContext = {
  world: FactoryWorld
  seed: number
  // The land: where the water is.
  terrain: Terrain
  // The tick the command runs on.
  tick: number
  // Who asked (see PlayerState in server-player.ts).
  player: PlayerState
  // Whether the host has item spawning on (see the `give` command).
  itemSpawning?: boolean
  // Where every player is, for whether a gate is open.
  players?: () => ReadonlyArray<PlayerPosition>
  // A target dummy was hit (by a swing of this player's), this hard.
  onDummyHit?: (id: number, amount: number) => void
  // A tool went into a work station's tool slot from the player's things when they pressed Craft (to go back to them
  // when they leave it: see Upkeep.returnLentTools); or one was put in or taken out of a station by hand.
  onToolLent?: (station: number, item: ItemId) => void
  onToolHandled?: (station: number) => void
  // A player started travelling between two waystones.
  onWarp?: (from: Entity, to: Entity) => void
  // Something was done to a beehive by the player (see the room's bees.ts): hit (or, `destroyed`, broken), or punched
  // for a honeycomb. Its bees answer.
  onHive?: (hive: HiveEntity, what: 'hit' | 'destroyed' | 'punched', by: number) => void
  // Whether anyone (a player, an animal, a monster) stands on any of a tile.
  stoodOn?: (x: number, y: number) => boolean
  // The player ate something that hurt them (`amount`), and something that gave them truesight: the room tells the
  // pages.
  onHurtSelf?: (amount: number) => void
  onTruesight?: () => void
  // What the player ate is doing to them changed (see effects.ts): the room tells their page.
  onEffects?: () => void
  // The player slept in a bed: at night, the room brings the morning.
  onSlept?: (bed: { x: number; y: number }) => void
  // Sits the player in a seat (see the room's `sit`), or says why not.
  sit?: (seat: Entity) => Refusal | undefined
  // Takes the player somewhere at once (the cheat panel's teleport: see the room's `teleport`), or says why not.
  teleport?: (to: TeleportPlace) => Refusal | undefined
  emit: (event: WorldEvent) => void
  nextEntityId: () => number
  nextLinkId: () => number
  // How what a punch knocks loose lands on the ground round what was hit (see drops.ts).
  drops: DropPlacing
  // The animals, for the commands that act on them (the room's Animals: see CommandAnimals).
  animals: CommandAnimals
  // Attacks and what is in flight (the room's Combat: see CommandCombat).
  combat: CommandCombat
  // The boats (the room's): putting one down (on the rope of the player who asked: false if it does not fit there, see
  // `boatFits`); a part of the sailboat they are aboard set (see `setSail`); an oar's stroke by the player who asked,
  // pushing the boat they are aboard (if any) the way `angle` points; a rope on a boat's post (or off it again); tying one to a fence,
  // whether one is tied to a fence, and untying it; and where they all are.
  boats: {
    poses(): readonly BoatPose[]
    place(pose: BoatPose): boolean
    sail(boat: number, part: SailPart, to: number): CommandOutcome
    row(angle: number): void
    rope(boat: number, slot: number): CommandOutcome
    tie(boat: number, fence: { id: number; x: number; y: number }): CommandOutcome
    tiedTo(fence: number): boolean
    untie(fence: number): boolean
  }
  // The spade and the bugs (the room's: see bugs.ts): a tile dug up, or put back as it was if it is dug already (or why
  // not: turned too lately); and a bug (or a bee: by its item) let go at a point (units), false if it cannot be there.
  dig: (x: number, y: number) => Refusal | undefined
  release: (item: ItemId, x: number, y: number) => boolean
}

export type CommandOutcome = { ok: true; moved?: number } | { ok: false; why: Refusal }

// What the commands ask of the animals (leading, milking and tying them: the room's Animals, animals.ts) and of combat
// (an attack: the room's Combat, combat.ts). Declared here, so the context needs neither module.
export type CommandAnimals = {
  interact(context: CommandContext, id: number, slot: number): CommandOutcome
  milk(context: CommandContext, id: number, slot: number): CommandOutcome
  tie(context: CommandContext, id: number, fence: { id: number; x: number; y: number }): CommandOutcome
  tiedTo(fence: number): object | undefined
  untie(context: CommandContext, fence: number): boolean
}
export type CommandCombat = {
  attack(context: CommandContext, command: Extract<Command, { k: 'attack' }>): CommandOutcome
}
