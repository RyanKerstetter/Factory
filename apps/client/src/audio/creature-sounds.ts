import type { SoundId } from './sounds.ts'

// The sound each kind of creature makes when it is hurt, by its kind (its file in data/mobs): a skeleton's bones
// rattle; a wisp tinkles like ice, and the golem cracks like stone; a goblin squeals; a mummy groans; a bee buzzes.
// Every kind in the data has one (a test checks: tests/engine.test.ts), so a new kind is not quietly given another's;
// a kind with none makes no sound.
export const CREATURE_SOUNDS: Readonly<Record<string, SoundId>> = {
  cow: 'animal/cow',
  chicken: 'animal/chicken',
  deer: 'animal/deer',
  wolf: 'animal/wolf',
  spider: 'animal/spider',
  scarab: 'animal/scarab',
  skeleton: 'animal/skeleton',
  'skeleton-archer': 'animal/skeleton',
  'frost-lich': 'animal/skeleton',
  'frost-wisp': 'punch/stone',
  goblin: 'animal/goblin',
  'goblin-archer': 'animal/skeleton',
  'goblin-shaman': 'animal/skeleton',
  mummy: 'animal/mummy',
  'dust-elemental': 'animal/skeleton',
  golem: 'punch/stone',
  bee: 'animal/bee',
  'queen-bee': 'animal/bee',
}

export function creatureSound(kind: string): SoundId | undefined {
  return CREATURE_SOUNDS[kind]
}
