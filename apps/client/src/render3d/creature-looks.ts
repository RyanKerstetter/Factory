import type * as THREE from 'three'
import * as models from './models.ts'

// Each kind of monster's model, and each kind of animal's (by its sex), by the kind's key in data/monsters.json and
// data/animals.json: a new kind there needs one here (a test checks every kind has one).
export const MONSTER_MODELS: Readonly<Record<string, () => THREE.Group>> = {
  skeleton: models.skeleton,
  'skeleton-archer': models.skeletonArcher,
  'frost-lich': models.frostLich,
  'frost-wisp': models.frostWisp,
  goblin: models.goblin,
  'goblin-archer': models.goblinArcher,
  'goblin-shaman': models.goblinShaman,
  'dust-elemental': models.dustElemental,
  mummy: models.mummy,
  golem: models.golem,
  bee: models.bee,
  'queen-bee': models.queenBee,
}

export const ANIMAL_MODELS: Readonly<Record<string, (male: boolean) => THREE.Group>> = {
  cow: models.cow,
  chicken: models.chicken,
  deer: models.deer,
  wolf: models.wolf,
  spider: models.spider,
  scarab: models.scarab,
}
