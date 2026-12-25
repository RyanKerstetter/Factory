import type { EffectKind, IsSolid, PlayerPosition } from '@factory/shared'
import type { HitEffects } from './creatures.ts'
import type { Mob } from './mob.ts'

// What the parts of what mobs do (the animals, the monsters) have of the set: every mob, by ID and in ID order; adding
// one (with the next ID) and taking one away; the tick being run; and what the set does to any mob (see CreatureSet):
// a knockback sliding on, ones of a kind spreading apart, a blow landing, and what is working on one.
export type MobStore = {
  list(): Mob[]
  get(id: number): Mob | undefined
  has(id: number): boolean
  add<M extends Mob>(mob: M): M
  remove(id: number): void
  newId(): number
  nextId(): number
  setNextId(next: number): void
  tick(): number
  slide(mob: Mob, blocked: IsSolid): void
  unclump<M extends Mob>(crowd: readonly M[], blockedFor: (mob: M) => IsSolid): void
  takeBlow(mob: Mob, amount: number, from: PlayerPosition, tick: number, effects: HitEffects, steady?: boolean): number
  effectKinds(mob: Mob): EffectKind[] | undefined
}
