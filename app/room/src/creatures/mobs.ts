import { isAnimalDef, isMonsterDef, type EffectKind, type IsSolid, type ItemId, type MobDef, type MobInfo, type PlayerPosition } from '@factory/shared'
import { Animals, type AnimalContext } from './animals/animals.ts'
import type { Body } from './bodies.ts'
import { CreatureSet, type HitEffects } from './creatures.ts'
import type { Dropped } from '../combat/drops.ts'
import { isAnimal, isMonster, type Mob } from './mob.ts'
import { Monsters, type MonsterContext } from './monsters/monsters.ts'
import type { Foe } from './pets.ts'

// The mobs: every creature the server runs but the pets and the bugs (see data/mobs), kept as one set, by one ID each
// (see mob.ts for what one is). What each does is by what its kind does (its def's blocks), in its part: the animals,
// which live with a herd (animals.ts: their life, hunting and ropes), and the monsters, which fight from where they
// keep (monsters.ts: the camps, the dungeons' guards, the bosses, the bees). Each part is lent the set (a MobStore) and
// goes through its own kind of mob; the rest of the room (combat, the pets, the pages' news) sees one set.

// What the mobs need from the room on a tick: what each part does (see AnimalContext and MonsterContext).
export type MobContext = AnimalContext & MonsterContext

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

export class Mobs extends CreatureSet<Mob> {
  // What the animals do, and the monsters.
  readonly animals: Animals
  readonly monsters: Monsters

  // `turnUp`: whether creatures turn up by themselves (a new world's herds and wild ones coming along, and a camp's
  // keepers: see GameRoomOptions).
  constructor(seed: number, turnUp = true) {
    super()
    const store: MobStore = {
      list: () => this.list(),
      get: (id) => this.all.get(id),
      has: (id) => this.all.has(id),
      add: (mob) => {
        this.add(mob)
        return mob
      },
      remove: (id) => this.remove(id),
      newId: () => this.nextId++,
      nextId: () => this.nextId,
      setNextId: (next) => {
        this.nextId = next
      },
      tick: () => this.tickNow,
      slide: (mob, blocked) => this.slide(mob, blocked),
      unclump: (crowd, blockedFor) => this.unclump(crowd, blockedFor as (mob: Mob) => IsSolid),
      takeBlow: (mob, amount, from, tick, effects, steady) => this.takeBlow(mob, amount, from, tick, effects, steady),
      effectKinds: (mob) => this.effectKinds(mob),
    }
    this.animals = new Animals(store, seed, turnUp)
    this.monsters = new Monsters(store, seed, turnUp)
  }

  // A new mob of a kind (see Animals.spawn and Monsters.spawn, for what else can be said of a new one).
  spawn(def: MobDef, x: number, y: number): Mob {
    if (isAnimalDef(def)) return this.animals.spawn(def, x, y)
    if (isMonsterDef(def)) return this.monsters.spawn(def, x, y)
    throw new Error(`${def.kind} is neither an animal nor a monster.`)
  }

  // A tick: the animals, then the monsters.
  step(context: MobContext): void {
    this.tickNow = context.tick
    this.animals.step(context)
    this.monsters.step(context)
  }

  // What the pages are told of one (see MobInfo).
  info(mob: Mob): MobInfo {
    if (isAnimal(mob)) return this.animals.info(mob)
    if (isMonster(mob)) return this.monsters.info(mob)
    throw new Error(`Mob ${mob.id} (${mob.def.kind}) is neither an animal nor a monster.`)
  }

  // One as a pet sees it on a tick, to fight (see Foe).
  foe(mob: Mob, tick: number): Foe {
    if (isAnimal(mob)) return this.animals.foe(mob)
    if (isMonster(mob)) return this.monsters.foe(mob, tick)
    throw new Error(`Mob ${mob.id} (${mob.def.kind}) is neither an animal nor a monster.`)
  }

  // A mob hurt (see each part's `damage`): what it drops, if that killed it.
  damage(id: number, amount: number, from: PlayerPosition, tick: number, effects: HitEffects = {}, by = 0): Dropped | undefined {
    const mob = this.all.get(id)
    if (!mob) return undefined
    return isAnimal(mob) ? this.animals.damage(id, amount, from, tick, effects, by) : this.monsters.damage(id, amount, from, tick, effects, by)
  }

  // A bug net's swing over one (only a bee is caught: see Monsters.capture).
  capture(id: number): ItemId | undefined {
    return this.monsters.capture(id)
  }

  // Each one that is run as a body (see bodies.ts).
  bodies(context: MobContext): Body[] {
    return [...this.animals.bodies(context), ...this.monsters.bodies(context)]
  }
}
