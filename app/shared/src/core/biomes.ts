import type { Fail } from './data-check.ts'

// The biomes' keys, as the data files name them, in the order players move through them. (What each is like is in
// world/terrain.ts.)
export const BIOME_KEYS = ['forest', 'mountain', 'meadow', 'desert'] as const
export type BiomeKey = (typeof BIOME_KEYS)[number]

// A biome named in a data file: a name there is no biome of stops the game at start-up, rather than what it is for
// (a drop, a herd) quietly never turning up.
export function biomeFromKey(key: unknown, fail: Fail): BiomeKey {
  return BIOME_KEYS.find((biome) => biome === key) ?? fail(`there is no biome ${JSON.stringify(key)} (they are ${BIOME_KEYS.join(', ')})`)
}
