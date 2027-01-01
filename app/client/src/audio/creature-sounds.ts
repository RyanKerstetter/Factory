import type { SoundId } from './sounds.ts'

// The sound each kind of creature makes when it is hurt, by its kind (its file in data/creatures/mobs): a skeleton's
// bones rattle; the lich wails; a wisp tinkles like ice; the golem's stone cracks; a dust whirl's wind stutters; a goblin
// squeals; a mummy groans; a bee buzzes. Every kind in the data has one (a test checks: tests/engine.test.ts), so a new kind is not quietly given
// another's; a kind with none makes no sound.
export const CREATURE_SOUNDS: Readonly<Record<string, SoundId>> = {
  cow: 'animal/cow',
  chicken: 'animal/chicken',
  deer: 'animal/deer',
  wolf: 'animal/wolf',
  scarab: 'animal/scarab',
  skeleton: 'animal/skeleton',
  'skeleton-archer': 'animal/skeleton',
  'frost-lich': 'animal/lich',
  'frost-wisp': 'animal/wisp',
  goblin: 'animal/goblin',
  'goblin-archer': 'animal/goblin',
  'goblin-shaman': 'animal/shaman',
  mummy: 'animal/mummy',
  'dust-elemental': 'animal/dust',
  golem: 'animal/golem',
  bee: 'animal/bee',
  'queen-bee': 'animal/bee',
}

export function creatureSound(kind: string): SoundId | undefined {
  return CREATURE_SOUNDS[kind]
}
