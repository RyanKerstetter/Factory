import type { AnimalDef, FactoryWorld, Inventory, IsSolid, ItemId, PlayerPosition, Rng, Sex, Terrain, WorldEvent } from '@factory/shared'
import type { Animal } from '../mob.ts'

// What the animals need from the room on a tick.
export type AnimalContext = {
  world: FactoryWorld
  seed: number
  // The land (water, and which biome is where).
  terrain: Terrain
  tick: number
  emit: (event: WorldEvent) => void
  // Drops `count` of an item on the ground round a point.
  drop: (middle: PlayerPosition, salt: number, item: ItemId, count: number) => void
  // The players, whose positions the ropes pull on.
  // `rope`: how fast a rope is pulling them along (units a tick), while one is (see AnimalRopes.pull).
  players: ReadonlyArray<{ id: number; position: PlayerPosition; inventory: Inventory; rope?: { x: number; y: number }; aboard?: unknown; seat?: unknown }>
  // Whether a chunk has been grown yet; animals keep to ground that has.
  isGrown: (chunk: number) => boolean
  // Whether the animals in a chunk are run this tick: near a player, or where a player has built something (a farm keeps
  // going while they are away). Elsewhere they wait as they are.
  isActive: (chunk: number) => boolean
  // What players cannot walk into, for where a rope pulls a player.
  solidForPlayers: IsSolid
  // Hurts a player (bitten), from a point, pushing them `knockback` units away.
  hurtPlayer: (id: number, damage: number, from: PlayerPosition, knockback: number) => void
}

// What the parts of what an animal does (herd-life.ts, animal-hunting.ts, animal-ropes.ts) have of the rest of them:
// every animal (by ID, and in ID order), the animals' random numbers, the tick being run, what an animal cannot walk
// into, walking somewhere (straight, or round what is in the way), giving up what it is doing, leaving off whoever it is
// after, and a new one.
export type Herd = {
  get(id: number): Animal | undefined
  list(): Animal[]
  readonly rng: Rng
  random(): number
  tick(): number
  blockedFor(animal: Animal, context: AnimalContext): IsSolid
  moveToward(context: AnimalContext, animal: Animal, x: number, y: number, pace: number, near: number): boolean
  pursue(context: AnimalContext, animal: Animal, x: number, y: number, pace: number, near: number): boolean
  giveUp(animal: Animal): void
  letBe(animal: Animal): void
  spawn(def: AnimalDef, x: number, y: number, options: { sex?: Sex; stats?: number[]; baby?: boolean }): Animal
}
