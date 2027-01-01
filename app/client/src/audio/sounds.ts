// The game's sounds, by name: how loud each is, and what the ground underfoot sounds like. The attacks are made up as they
// are played (see live-sounds.ts), and everything else is played from its files
// in res/sounds/ (in whichever folder there): `step/grass` is step-grass.ogg, or step-grass-1.ogg, step-grass-2.ogg and
// so on, one picked at random each time (.ogg, .mp3 or .wav). See sound-player.ts for the playing.
//
// The files that come with the game are made by `npm run sounds`, each from its recipe (see tools/sounds/make.ts). A new
// sound is a line in SOUND_VOLUME, and a recipe there or files of its own (a test checks every sound has files).

import { biomeAt, dungeonKindAt, isSandAt, snowOnTile, type Terrain } from '@factory/shared'

// What the ground underfoot sounds like: grass in the forest and on the meadow, sand on the beaches and all over the
// desert, rock in the mountains and snow where it lies, the ice crypt's frozen flagstones, and the pyramid's sandstone.
// A new surface needs its footsteps (`step/<surface>`) and a place in `surfaceAt`.
export type Surface = 'grass' | 'sand' | 'stone' | 'snow' | 'ice' | 'wood'

// The surface a player standing on tile x, y walks on.
export function surfaceAt(terrain: Terrain | undefined, x: number, y: number): Surface {
  const dungeon = dungeonKindAt(x, y)
  if (dungeon) return dungeon === 'crypt' ? 'ice' : 'stone'
  if (!terrain) return 'grass'
  const biome = biomeAt(terrain, x, y)
  // Snow exactly where the ground is drawn white (a whole tile at a time: see isSnowAt), so what you hear is what you
  // see.
  if (biome?.key === 'mountain') return snowOnTile(terrain, x, y) ? 'snow' : 'stone'
  return isSandAt(terrain, x, y) ? 'sand' : 'grass'
}

export function footstep(surface: Surface): SoundId {
  return `step/${surface}`
}

// How loud each sound is, on top of the volume settings: 1 as its files are, 0.5 half as loud, 2 twice as loud. Tweak
// these to balance the sounds against each other.
export const SOUND_VOLUME = {
  // Hitting things and breaking them, and planting.
  'punch/wood': 1,
  'punch/leaves': 1,
  'punch/stone': 1,
  'punch/metal': 1,
  'break/tree': 1,
  'break/bush': 1,
  'break/rock': 1,
  plant: 1,
  // Attacks, a charge ready to let go, and blows landing.
  'attack/jab': 1,
  'attack/swing': 1,
  'attack/thrust': 1,
  'attack/shoot': 1,
  'attack/draw': 1,
  'attack/spin': 1,
  'attack/slam': 1,
  'attack/dash': 1,
  'charge/ready': 0.5,
  'hit/animal': 1,
  hurt: 1,
  // Creatures crying out when hurt, and a scarab curling up to roll, and rolling.
  'animal/cow': 1,
  'animal/chicken': 1,
  'animal/deer': 1,
  'animal/wolf': 1,
  'animal/scarab': 1,
  'animal/curl': 1,
  'animal/roll': 1,
  'animal/goblin': 1,
  'animal/shaman': 1,
  'animal/mummy': 1,
  'animal/bee': 0.8,
  'animal/skeleton': 1,
  'animal/lich': 1,
  'animal/dust': 1,
  'animal/golem': 1,
  'animal/wisp': 1,
  // A skeleton raising its sword, and crouching to charge; a mummy raising its arms.
  'monster/raise': 1,
  'monster/charge': 1,
  'mummy/raise': 1,
  // The golem winding up (a scoop, a stomp, its fists; a boulder or its laser), throwing, firing its laser, splitting the
  // ground, and its rocks landing.
  'golem/raise': 1,
  'golem/charge': 1,
  'golem/throw': 1,
  'golem/laser': 1,
  'golem/quake': 1,
  'golem/rock': 1,
  // Spells: the lich's, ice shattering, a goblin shaman's hex; and a waystone sending someone off, and their arriving.
  cast: 1,
  blizzard: 1,
  'ice/shatter': 1,
  'hex/cast': 1,
  'hex/burst': 1,
  'warp/charge': 1,
  'warp/arrive': 1,
  // Doors, things set down (by what they are made of), a wrench on a pipe, and spike traps.
  'door/open': 1,
  'door/close': 1,
  'place/wood': 1,
  'place/stone': 1,
  'place/metal': 1,
  'place/soft': 1,
  'place/soil': 1,
  'place/boat': 1,
  wrench: 1,
  'trap/click': 1,
  'trap/spikes': 1,
  // Things opened, and shut again (see game/panel-sounds.ts for which is which).
  'open/chest': 1,
  'close/chest': 1,
  'open/bag': 1,
  'close/bag': 1,
  'open/paper': 1,
  'close/paper': 1,
  'open/bench': 1,
  'close/bench': 1,
  'open/anvil': 1,
  'close/anvil': 1,
  'open/pipes': 1,
  'close/pipes': 1,
  'open/clay': 1,
  'close/clay': 1,
  'open/fire': 1,
  'close/fire': 1,
  'open/oven': 1,
  'close/oven': 1,
  'open/barrel': 1,
  'close/barrel': 1,
  'open/glass': 1,
  'close/glass': 1,
  'open/loom': 1,
  'close/loom': 1,
  'open/armor': 1,
  'close/armor': 1,
  'open/hive': 1,
  'close/hive': 1,
  'open/stone': 1,
  'close/stone': 1,
  'open/lunchbox': 1,
  'close/lunchbox': 1,
  // Liquids: a bucket filled, poured out, either with something thick, and filled from a cow; molten metal poured; and
  // drinking.
  'bucket/fill': 1,
  'bucket/pour': 1,
  'bucket/thick': 1,
  'bucket/milk': 1,
  'pour/metal': 1,
  drink: 1,
  // Fishing: a fish taking the bobber, and the rod creaking as the line nears snapping.
  'fish/splash': 1,
  'fish/creak': 1,
  // Items picked up and moved about, eating, winding on a bandage, sleeping, and an ingot out of its mold.
  pickup: 1,
  move: 1,
  eat: 1,
  bandage: 1,
  sleep: 1,
  ingot: 1,
  // Making one, some, or all there is stuff for, and what cannot be made.
  'craft/one': 1,
  'craft/some': 1,
  'craft/all': 1,
  'craft/fail': 1,
  // Footsteps, by what is underfoot, and pushing through a bush.
  'step/grass': 0.45,
  'step/sand': 0.45,
  'step/stone': 0.45,
  'step/snow': 0.45,
  'step/ice': 0.45,
  'step/wood': 0.45,
  rustle: 0.6,
  // What goes on and on in the background: fires, boilers and looms at work, the sea, and the wind (see game/ambience.ts).
  'loop/fire': 1,
  'loop/boiler': 1,
  'loop/loom': 1,
  'loop/sea': 1,
  'loop/wind': 1,
} as const satisfies Record<string, number>

// Every sound, by name.
export type SoundId = keyof typeof SOUND_VOLUME
// Those that go on and on.
export type LoopId = Extract<SoundId, `loop/${string}`>

// Which volume setting each sound is under: walking (footsteps and pushing through bushes), the background (what goes on
// and on), everything else, or (when played for them: see `play`) what the other players do.
export const SOUND_CHANNELS = ['effects', 'footsteps', 'others', 'ambience'] as const
export type SoundChannel = (typeof SOUND_CHANNELS)[number]

export function channelOf(id: SoundId): SoundChannel {
  if (id.startsWith('loop/')) return 'ambience'
  return id.startsWith('step/') || id === 'rustle' ? 'footsteps' : 'effects'
}

export type SoundLevels = Record<'master' | SoundChannel, number> & { muted: boolean }
