import { getItem, isPotion, type ItemDef, type ItemId } from '@factory/shared'
import type { SoundId } from './sounds.ts'

// What pours slowly and heavily, by its name in a bucket.
const THICK: ReadonlySet<string> = new Set(['honey'])

type Change = ReadonlyArray<{ item: ItemId }>

// What is heard as a player's things change: a bucket filled (from a cow, it is milked into) or poured out, when an empty
// one became a full one or the other way about; else, with anything more than before, something picked up.
export function changeSound(gained: Change, lost: Change): SoundId | undefined {
  const full = (changed: Change): string | undefined =>
    changed.map(({ item }) => getItem(item).bucket).find((liquid) => liquid !== undefined && liquid !== 'empty')
  const empty = (changed: Change): boolean => changed.some(({ item }) => getItem(item).bucket === 'empty')
  const [filled, poured] = [full(gained), full(lost)]
  if (filled !== undefined && empty(lost)) return THICK.has(filled) ? 'bucket/thick' : filled === 'milk' ? 'bucket/milk' : 'bucket/fill'
  if (poured !== undefined && empty(gained)) return THICK.has(poured) ? 'bucket/thick' : 'bucket/pour'
  return gained.length > 0 ? 'pickup' : undefined
}

// What a food sounds like going down: a potion or a soup is drunk, bandages are wound on, and the rest is eaten.
export function eatSound(food: ItemDef): SoundId {
  if (isPotion(food.id) || food.key.endsWith('-soup')) return 'drink'
  return food.key === 'mummy-bandages' ? 'bandage' : 'eat'
}
