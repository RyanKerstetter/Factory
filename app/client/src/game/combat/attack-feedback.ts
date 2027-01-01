import { BUILDINGS, type BuildingKind, type Entity, type Weapon } from '@factory/shared'
import type { SoundId } from '../../audio/sounds.ts'
import { hitLook } from '../../render3d/building-looks.ts'

// How a hit sounds and sparks, by what it hits, and how an attack sounds, by its weapon: the same for this player's own
// attacks and everyone else's (see attacks.ts).

// Rock and what is like it (copper, tin, clay, stone and brick walls) knocks like stone, an anvil or a pipe clangs, what is
// green or soft (sunflowers, cacti, sand, a wild hive's comb, a straw mat) rustles, and the rest knocks like wood. Each
// sparks in its own colour.
// (What each building is made of, and its sparks, are in its look: see `hitLook` in render3d/building-looks.ts.)
export const hitColor = (kind: Entity['kind']): number => hitLook(kind).sparks
const HIT_SOUNDS = { stone: 'punch/stone', metal: 'punch/metal', soft: 'punch/leaves', wood: 'punch/wood' } as const satisfies Record<string, SoundId>
export const hitSound = (kind: Entity['kind']): SoundId => HIT_SOUNDS[hitLook(kind).material]

// What putting a building down sounds like, by what it is made of; a plant or a garden plot goes into the ground.
export const placeSound = (kind: BuildingKind): SoundId =>
  kind === 'plot' ? 'place/soil' : BUILDINGS[kind].natural ? 'plant' : `place/${hitLook(kind).material}`

// A plain attack's: a shot's, a jab's, a thrust's, or else a swing's.
export const attackSound = (weapon: Weapon): SoundId =>
  weapon.style === 'shot' ? 'attack/shoot' : weapon.style === 'jab' ? 'attack/jab' : weapon.style === 'thrust' ? 'attack/thrust' : 'attack/swing'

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
