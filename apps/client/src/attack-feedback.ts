import type { Entity, Weapon } from '../../../packages/shared/src/index.ts'
import type { SoundId } from './audio/sounds.ts'

// How a hit sounds and sparks, by what it hits, and how an attack sounds, by its weapon: the same for this player's own
// attacks and everyone else's (see game/attacks.ts).

// Rock and what is like it (copper, tin, clay, the pyramid's sandstone walls) knock like stone; what is green or soft
// (sunflowers, cacti, sand, a cobweb, a wild hive's comb, mushrooms, frostgrass) rustles; the rest knocks like wood. Each
// sparks in its own colour.
const STONY: ReadonlySet<string> = new Set(['rock', 'copper-rock', 'tin-rock', 'clay', 'tomb', 'sandstone-wall'])
const SOFT: ReadonlySet<string> = new Set(['bush', 'grass', 'plot', 'sunflower', 'seedling', 'cactus', 'young-cactus', 'young-palm', 'sand', 'cobweb', 'hive', 'skeleton-camp', 'goblin-camp', 'mushroom', 'frostgrass'])
const SPARKS: Readonly<Record<string, number>> = {
  rock: 0xb9bcc2,
  'copper-rock': 0xd27a3c,
  'tin-rock': 0xdcdfd4,
  tomb: 0xd2b47a,
  'skeleton-camp': 0x8a5a3a,
  'goblin-camp': 0x8a5a3a,
  clay: 0xa49a9a,
  sand: 0xe3cd94,
  cobweb: 0xf2f2ee,
  hive: 0xe8a020,
  sunflower: 0xf2c41c,
  mushroom: 0xd23a2a,
  frostgrass: 0xd8eef6,
  'sandstone-wall': 0xc8784a,
}
export const hitColor = (kind: Entity['kind']): number => SPARKS[kind] ?? (SOFT.has(kind) ? 0x6fbf4a : 0xc49562)
export const hitSound = (kind: Entity['kind']): SoundId => (STONY.has(kind) ? 'punch/stone' : SOFT.has(kind) ? 'punch/leaves' : 'punch/wood')

// A basic attack's: a shot's, a jab's, a thrust's, or else a swing's.
export const attackSound = (weapon: Weapon): SoundId =>
  weapon.basic === 'shot' ? 'attack/shoot' : weapon.basic === 'jab' ? 'attack/jab' : weapon.basic === 'thrust' ? 'attack/thrust' : 'attack/swing'

// A charged attack's: a spin's whirl, the heavy thud of a slam or big strike, a dash's rush, a throw's or a shot's.
export function chargedSound(weapon: Weapon): SoundId {
  switch (weapon.charged?.kind) {
    case 'spin':
      return 'attack/spin'
    case 'slam':
    case 'strike':
      return 'attack/slam'
    case 'dash':
    case 'rush':
      return 'attack/dash'
    case 'leap':
      return 'attack/spin'
    case 'throw':
      return 'attack/thrust'
    default:
      return 'attack/shoot'
  }
}

// What is heard once a rush or a leap gets where it goes: the swipe all round, the slam coming down (nothing for any
// other attack).
export const arrivalSound = (weapon: Weapon): SoundId | undefined =>
  weapon.charged?.kind === 'rush' ? 'attack/swing' : weapon.charged?.kind === 'leap' ? 'attack/slam' : undefined
