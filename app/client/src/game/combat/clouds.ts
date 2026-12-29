import type { PuffView } from '../../render3d/frame.ts'

// The clouds the game has the 3D view draw as soft puffs (see PuffView and puffs.ts), worked out from what they show,
// each covering the ground as far as what it shows reaches, with no hard edge: frost flowing out where ice lands, cold
// mist gathering where it is about to, poison billowing out of a hex, dust thrown up where a rock lands, and a blizzard
// (and the frost lich calling one).
// All in tiles; worked out afresh each frame from how far through each is and the time, the same every frame for the
// same `seed` (one per cloud), so nothing is kept.

const FROST = [0xf2f9ff, 0xd8ecff, 0xbfe0ff] as const
const POISON = [0x8fdc58, 0x6cbf3e, 0xa8ec74, 0x4f9a2c] as const
const SNOW = [0xffffff, 0xf2f8ff, 0xe4f0fb] as const
const DUST = [0xd8bf8a, 0xc4a670, 0xe6d2a4, 0xb08f5c] as const

// A number from 0 to 1 for a cloud (`seed`), a puff in it (`i`) and something about the puff (`k`), always the same.
function rand(seed: number, i: number, k: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(k + 7, 0xc2b2ae35)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

// Up quickly, then out slowly: how strong a cloud is `age` (0 to 1) of the way through, coming in over `rise` of it.
function swell(age: number, rise: number): number {
  return age < rise ? age / rise : Math.max(0, 1 - (age - rise) / (1 - rise))
}

// A cloud bursting out over the ground from where something came down: fast and then slowing (`slowing`: how much),
// swelling as it goes and fading away. How many puffs (`count`, and `perTile` more a tile of its reach), how big each is
// (tiles: `size` and up to `sizeSpread` more, times `start` at first, `grows` more by the end), how far in from its reach
// a puff's middle stops (`edge`, of its size, so its soft edge is just at the reach) and how far out it starts at least
// (`hollow`, of the reach), how far each rolls round as it goes, and how high it is (`low`, rising by `rise` and up to
// `riseSpread` more).
type Burst = {
  colors: readonly number[]
  slowing: number
  comesIn: number
  alpha: number
  count: number
  perTile: number
  size: number
  sizeSpread: number
  start: number
  grows: number
  hollow: number
  edge: number
  rolls: number
  low: number
  rise: number
  riseSpread: number
}
const FROST_BURST: Burst = {
  colors: FROST,
  slowing: 3,
  comesIn: 0.12,
  alpha: 0.6,
  count: 12,
  perTile: 16,
  size: 0.4,
  sizeSpread: 0.3,
  start: 0.6,
  grows: 0.6,
  hollow: 0.1,
  edge: 0.4,
  rolls: 0,
  low: 0.06,
  rise: 0,
  riseSpread: 0.12,
}
// Poison rolls as it spreads, and rises the most.
const POISON_BURST: Burst = {
  colors: POISON,
  slowing: 2.2,
  comesIn: 0.1,
  alpha: 0.62,
  count: 14,
  perTile: 14,
  size: 0.35,
  sizeSpread: 0.35,
  start: 0.5,
  grows: 0.9,
  hollow: 0,
  edge: 0.35,
  rolls: 0.8,
  low: 0.1,
  rise: 0.25,
  riseSpread: 0.45,
}
const DUST_BURST: Burst = {
  colors: DUST,
  slowing: 3,
  comesIn: 0.08,
  alpha: 0.6,
  count: 10,
  perTile: 10,
  size: 0.3,
  sizeSpread: 0.3,
  start: 0.6,
  grows: 0.7,
  hollow: 0,
  edge: 0.3,
  rolls: 0,
  low: 0.08,
  rise: 0.2,
  riseSpread: 0.35,
}
function billow(cloud: Burst, x: number, y: number, reach: number, age: number, seed: number): PuffView[] {
  const puffs: PuffView[] = []
  const out = 1 - (1 - age) ** cloud.slowing
  const strength = swell(age, cloud.comesIn)
  const count = Math.round(cloud.count + reach * cloud.perTile)
  for (let i = 0; i < count; i++) {
    const angle = ((i + rand(seed, i, 1)) / count) * Math.PI * 2 + age * (rand(seed, i, 5) - 0.5) * cloud.rolls
    const size = (cloud.size + cloud.sizeSpread * rand(seed, i, 3)) * (cloud.start + cloud.grows * age) * Math.max(0.6, Math.min(1.3, reach))
    const far = Math.max(0, reach * (cloud.hollow + (1 - cloud.hollow) * Math.sqrt(rand(seed, i, 2))) - size * cloud.edge)
    puffs.push({
      x: x + Math.cos(angle) * far * out,
      y: y + Math.sin(angle) * far * out,
      height: cloud.low + age * (cloud.rise + cloud.riseSpread * rand(seed, i, 4)),
      size,
      color: cloud.colors[i % cloud.colors.length],
      alpha: cloud.alpha * strength,
    })
  }
  return puffs
}

// Frost where ice has landed (x, y; it hurts within `reach`), `age` 0 to 1 through it: cold mist flowing out over the
// ground from where it hit, and glittering bits of ice thrown out with it.
export function frostBurst(x: number, y: number, reach: number, age: number, seed: number): PuffView[] {
  const puffs = billow(FROST_BURST, x, y, reach, age, seed)
  const out = 1 - (1 - age) ** FROST_BURST.slowing
  for (let i = 0; i < 10; i++) {
    const angle = rand(seed, i, 5) * Math.PI * 2
    const far = reach * (0.3 + 0.7 * rand(seed, i, 6)) * out
    puffs.push({
      x: x + Math.cos(angle) * far,
      y: y + Math.sin(angle) * far,
      height: 0.05 + 0.4 * (1 - age) * rand(seed, i, 7),
      size: 0.06,
      color: 0xffffff,
      alpha: 0.95 * (1 - age),
    })
  }
  return puffs
}

// Cold mist gathering on the ground where ice is falling (x, y; it will hurt within `reach`), thicker as it comes
// down (`fall`, 0 to 1), slowly turning, its edge where the reach is.
export function frostGathering(x: number, y: number, reach: number, fall: number, now: number, seed: number): PuffView[] {
  const puffs: PuffView[] = []
  const count = Math.round(8 + reach * 10)
  const turn = now / 2200
  for (let i = 0; i < count; i++) {
    const size = Math.max(0.35, reach * (0.55 + 0.25 * rand(seed, i, 3)))
    const far = Math.max(0, reach - size * 0.45) * Math.sqrt(rand(seed, i, 2))
    const angle = rand(seed, i, 1) * Math.PI * 2 + turn * (rand(seed, i, 4) < 0.5 ? 1 : -1)
    puffs.push({
      x: x + Math.cos(angle) * far,
      y: y + Math.sin(angle) * far,
      height: 0.04,
      size,
      color: FROST[i % FROST.length],
      alpha: (0.15 + 0.4 * fall) * (0.75 + 0.25 * Math.sin(now / 300 + i)),
    })
  }
  return puffs
}

// Poison billowing out where a hex burst (x, y; it hurts within `reach`), `age` 0 to 1 through it: green clouds rolling
// out to the reach and rising a little as they swell, then thinning away.
export function poisonBurst(x: number, y: number, reach: number, age: number, seed: number): PuffView[] {
  return billow(POISON_BURST, x, y, reach, age, seed)
}

// Dust thrown up where a rock fell (x, y; it hurt within `reach`), `age` 0 to 1 through it: sandy clouds bursting out to
// the reach and rising a little, then settling away.
export function dustBurst(x: number, y: number, reach: number, age: number, seed: number): PuffView[] {
  return billow(DUST_BURST, x, y, reach, age, seed)
}

// A wisp of steam off metal that has just hardened in a mold at x, y, `age` 0 to 1 through it: a few small puffs rising
// and spreading a little, fading as they go.
const STEAM = [0xffffff, 0xeef0f2, 0xdde2e6] as const
export function steamPuff(x: number, y: number, age: number, seed: number): PuffView[] {
  const puffs: PuffView[] = []
  const strength = swell(age, 0.15)
  for (let i = 0; i < 7; i++) {
    const angle = rand(seed, i, 1) * Math.PI * 2
    const far = 0.05 + 0.15 * rand(seed, i, 2) * (0.4 + age)
    puffs.push({
      x: x + Math.cos(angle) * far,
      y: y + Math.sin(angle) * far,
      height: 0.15 + age * (0.4 + 0.4 * rand(seed, i, 3)),
      size: (0.12 + 0.1 * rand(seed, i, 4)) * (0.6 + 0.8 * age),
      color: STEAM[i % STEAM.length],
      alpha: 0.55 * strength,
    })
  }
  return puffs
}

// A blizzard blowing round x, y out to `radius`: snow driven round and round in a whirl, fast, streaking past near the
// ground and up through the air, over a white haze of blown snow that covers the ground it reaches; `fade` (0 to 1) as
// it comes and goes. Calling one up (the frost lich casting, `fade` how far through) it is the same, coming on.
export function blizzard(x: number, y: number, radius: number, fade: number, now: number, seed: number): PuffView[] {
  const puffs: PuffView[] = []
  const seconds = now / 1000
  // The haze: big, faint, slowly turning.
  const hazes = Math.round(12 + radius * radius * 2.5)
  for (let i = 0; i < hazes; i++) {
    const size = 1.2 + 0.8 * rand(seed, i, 3)
    const far = Math.max(0, radius - size * 0.4) * Math.sqrt(rand(seed, i, 2))
    const angle = rand(seed, i, 1) * Math.PI * 2 + seconds * (0.9 - (0.5 * far) / Math.max(1, radius))
    puffs.push({
      x: x + Math.cos(angle) * far,
      y: y + Math.sin(angle) * far,
      height: 0.1 + 0.5 * rand(seed, i, 4),
      size,
      color: SNOW[i % SNOW.length],
      alpha: 0.16 * fade,
    })
  }
  // The snow: flakes driven round the whirl, each with a short streak behind it.
  const flakes = Math.round(60 + radius * 30)
  for (let i = 0; i < flakes; i++) {
    const far = Math.max(0.3, radius * Math.sqrt(rand(seed, i, 12)))
    // Tiles a second round the whirl, a few more or less for each.
    const speed = 5 + 4 * rand(seed, i, 13)
    const angle = rand(seed, i, 11) * Math.PI * 2 + (seconds * speed) / far
    // Up and down as it is blown about, and in and out a little.
    const height = 0.08 + 1.4 * (0.5 + 0.5 * Math.sin(seconds * (1.5 + rand(seed, i, 14) * 2) + i))
    const wander = 0.25 * Math.sin(seconds * 3 + i * 1.7)
    const size = 0.06 + 0.06 * rand(seed, i, 15)
    for (let trail = 0; trail < 5; trail++) {
      const back = angle - (trail * 0.03 * speed) / far
      const r = far + wander
      puffs.push({
        x: x + Math.cos(back) * r,
        y: y + Math.sin(back) * r,
        height,
        size: size * (1 - trail * 0.12),
        color: trail === 0 ? 0xffffff : 0xeef6ff,
        alpha: fade * (0.95 - trail * 0.18),
      })
    }
  }
  return puffs
}
