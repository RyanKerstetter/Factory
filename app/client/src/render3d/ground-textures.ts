import { blendNoise, SHORE_PIXELS, shoreBends, TILED, tiledChance, tiledNoise } from '@factory/shared'

// What each kind of ground is painted with (see ground-colors.ts): a swatch of its texture, SWATCH pixels a side, that
// goes on side by side with itself with no seam; the few colours it is painted in; and the small things strewn over it
// (tufts, pebbles, shells), a tile here and there. All drawn here once, the first time each is wanted, by the same
// rules for every world.
//
// Each has two, one giving way to the other as the ground goes on, so neither is seen to repeat.
//
// A swatch holds tones, not colours: 0 to 7 from the darkest to the lightest, so a stretch of ground can be painted a
// tone lighter or darker than the next, then 8 and up for colours of their own (a petal, a shell), which are not.

// Pixels a side per tile of the ground's picture.
export const PIXELS_PER_TILE_3D = SHORE_PIXELS
const TILE = PIXELS_PER_TILE_3D
export const SWATCH = TILED
const MASK = SWATCH - 1
const AREA = SWATCH * SWATCH
export const TONES = 16
export const RAMP = 8

export type Rgb = readonly [number, number, number]
export const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
export const mixed = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
// A colour as a pixel of a picture is kept (red first in memory, on the machines browsers run on).
export const packed = ([r, g, b]: Rgb): number => (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)

// Something strewn on the ground: its tones a pixel each, rows from the top, CLEAR where the ground shows.
export const CLEAR = 255
export type Stamp = { width: number; height: number; tones: Uint8Array }
// Drawn as text: a tone for each letter, as a hexadecimal digit, "." where the ground shows.
export const stamp = (...rows: string[]): Stamp => ({
  width: rows[0].length,
  height: rows.length,
  tones: Uint8Array.from(rows.join(''), (letter) => (letter === '.' ? CLEAR : parseInt(letter, 16))),
})
// Some of the stamps, and the share of tiles with one of them.
type Strewn = { chance: number; stamps: readonly Stamp[] }

export type Texture = { tones: readonly Rgb[]; swatches: readonly [Uint8Array, Uint8Array]; strewn: readonly Strewn[] }

// Stones fitted together: for each pixel, which it is on, and how far it is from the crack between that and the next.
// `count` to a side of the swatch.
function stones(count: number, salt: number): { stone: Int32Array; gap: Float32Array } {
  const size = SWATCH / count
  // The middle of each, and of those beyond the swatch's edges, which are the ones on its other side.
  const wide = count + 2
  const mids = new Float32Array(wide * wide * 2)
  for (let y = 0; y < wide; y++) {
    for (let x = 0; x < wide; x++) {
      const [wx, wy] = [(x - 1 + count) % count, (y - 1 + count) % count]
      mids[(y * wide + x) * 2] = (x - 1 + 0.15 + 0.7 * tiledChance(wx, wy, salt)) * size
      mids[(y * wide + x) * 2 + 1] = (y - 1 + 0.15 + 0.7 * tiledChance(wx, wy, salt + 1)) * size
    }
  }
  const stone = new Int32Array(AREA)
  const gap = new Float32Array(AREA)
  for (let y = 0; y < SWATCH; y++) {
    const cy = Math.floor(y / size)
    for (let x = 0; x < SWATCH; x++) {
      const cx = Math.floor(x / size)
      let first = Infinity
      let second = Infinity
      let on = 0
      for (let gy = cy; gy < cy + 3; gy++) {
        for (let gx = cx; gx < cx + 3; gx++) {
          const j = gy * wide + gx
          const dx = mids[j * 2] - x
          const dy = (mids[j * 2 + 1] - y) * 1.25
          const d = dx * dx + dy * dy
          if (d < first) {
            second = first
            first = d
            on = j
          } else if (d < second) second = d
        }
      }
      stone[y * SWATCH + x] = ((Math.floor(on / wide) - 1 + count) % count) * count + (((on % wide) - 1 + count) % count)
      gap[y * SWATCH + x] = Math.sqrt(second) - Math.sqrt(first)
    }
  }
  return { stone, gap }
}

const wrap = (x: number, y: number): number => (y & MASK) * SWATCH + (x & MASK)

// ---- the swatches

// Grass: soft patches of three greens, their edges broken into blades, and small blades all over it, each lit at its
// tip and dark at its foot.
function grass(salt: number): Uint8Array {
  const patch = blendNoise([0.6, tiledNoise(9, 11, salt)], [0.4, tiledNoise(27, 23, salt + 1)])
  const out = new Uint8Array(AREA)
  for (let y = 0; y < SWATCH; y++) {
    for (let x = 0; x < SWATCH; x++) {
      const v = patch[wrap(x, y + Math.floor(tiledChance(x, 0, salt + 2) * 5))]
      out[wrap(x, y)] = v < 0.4 ? 2 : v < 0.63 ? 3 : 4
    }
  }
  for (let i = 0; i < 1500; i++) {
    const x = Math.floor(tiledChance(i, 1, salt + 3) * SWATCH)
    const y = Math.floor(tiledChance(i, 2, salt + 3) * SWATCH)
    const tall = 2 + Math.floor(tiledChance(i, 3, salt + 3) * 3)
    const lean = Math.floor(tiledChance(i, 4, salt + 3) * 3) - 1
    const base = out[wrap(x, y)]
    for (let up = 0; up < tall; up++) out[wrap(x + (up > tall / 2 ? lean : 0), y - up)] = base + (up === 0 ? -1 : 1)
  }
  return out
}

// Sand: ripples the wind left, long and slanting, each a pale crest over a dark hollow, in some stretches and not in
// others; and a grain here and there. `lines`: how many ripples to the swatch, across and down.
function sand(salt: number, lines: readonly [number, number], bend: number, rippled: number): Uint8Array {
  const bends = blendNoise([0.8, tiledNoise(3, 4, salt)], [0.2, tiledNoise(9, 12, salt + 1)])
  const where = blendNoise([0.6, tiledNoise(7, 9, salt + 2)], [0.4, tiledNoise(30, 44, salt + 3)])
  const patch = blendNoise([0.65, tiledNoise(8, 10, salt + 4)], [0.35, tiledNoise(31, 37, salt + 5)])
  const out = new Uint8Array(AREA)
  const phase = (x: number, y: number): number => {
    const v = (lines[0] * x + lines[1] * y) / SWATCH + bends[wrap(x, y)] * bend
    return v - Math.floor(v)
  }
  for (let y = 0; y < SWATCH; y++) {
    for (let x = 0; x < SWATCH; x++) {
      const i = wrap(x, y)
      const base = patch[i] < 0.42 ? 3 : patch[i] < 0.68 ? 4 : 5
      const p = phase(x, y)
      const strong = where[i] - (1 - rippled)
      const step = strong <= 0 ? 0 : p < 0.13 + Math.min(0.12, strong * 0.4) ? 1 : p > 0.88 - Math.min(0.1, strong * 0.3) ? -1 : 0
      const grain = tiledChance(x, y, salt + 6)
      out[i] = base + (step !== 0 ? step : grain > 0.985 ? -1 : grain < 0.008 ? 1 : 0)
    }
  }
  return out
}

// Rock: slabs fitted together, each its own grey, lit along the edge towards the north west and dark along the other,
// the cracks between them closed up here and there (`cracks`: the more, the more of them open); pitted and streaked.
export function rock(salt: number, cracks: number): Uint8Array {
  const { stone, gap } = stones(9, salt)
  const open = blendNoise([0.65, tiledNoise(5, 6, salt + 3)], [0.35, tiledNoise(19, 17, salt + 7)])
  const patch = blendNoise([0.6, tiledNoise(13, 24, salt + 4)], [0.4, tiledNoise(36, 62, salt + 5)])
  const out = new Uint8Array(AREA)
  const cracked = (i: number): boolean => gap[i] < 1.7 && open[i] < cracks + 0.4 && cracks > 0
  for (let y = 0; y < SWATCH; y++) {
    for (let x = 0; x < SWATCH; x++) {
      const i = wrap(x, y)
      const own = Math.floor(tiledChance(stone[i], 5, salt) * 3) - 1
      let tone = 4 + (open[i] < cracks + 0.42 && cracks > 0 ? own : 0) + (patch[i] > 0.6 ? 1 : patch[i] < 0.4 ? -1 : 0)
      if (cracked(i)) tone = gap[i] < 0.8 && open[i] < cracks + 0.34 ? 1 : 2
      else if (cracked(wrap(x - 1, y - 1)) || cracked(wrap(x, y - 1))) tone += 1
      else if (cracked(wrap(x + 1, y + 1)) || cracked(wrap(x, y + 1))) tone -= 1
      else if (tiledChance(x, y, salt + 6) > 0.985) tone -= 1
      out[i] = Math.max(0, Math.min(6, tone))
    }
  }
  return out
}

// Snow: soft drifts, each lit along its top and blue in the hollow under it, and a glint here and there.
function snow(salt: number): Uint8Array {
  const drift = blendNoise([0.7, tiledNoise(8, 11, salt)], [0.3, tiledNoise(22, 27, salt + 1)])
  const out = new Uint8Array(AREA)
  for (let y = 0; y < SWATCH; y++) {
    for (let x = 0; x < SWATCH; x++) {
      const i = wrap(x, y)
      const v = drift[i]
      const lit = v - drift[wrap(x, y - 3)]
      let tone = v < 0.36 ? 3 : v < 0.62 ? 4 : 5
      if (lit > 0.075) tone += 1
      else if (lit < -0.085) tone -= 1
      if (tiledChance(x, y, salt + 2) > 0.996) tone = 7
      out[i] = tone
    }
  }
  return out
}

// ---- what is strewn on them

const TUFTS = [
  stamp('..6...6..', '..5..5..6', '6.5..5.5.', '.5.5.5.5.', '.5.44545.', '..444444.', '..244342.', '...2222..'),
  stamp('....6....', '.6..5..6.', '..5.5.5..', '..5.4.5..', '...444...', '..24442..', '...222...'),
  stamp('.6...', '.5.6.', '6.55.', '.545.', '.444.', '.222.'),
]
const DRY_TUFTS = [
  stamp('...8...8..', '.8.8..8...', '..859.8.8.', '8..595.8..', '.5..5455..', '..5445454.', '..2444442.', '...22222..'),
  stamp('..8....', '..9..8.', '8.5.9..', '.5.55.5', '.54545.', '..444..', '..222..'),
]
const CLOVER = [stamp('.5.5.', '55455', '.424.', '55.55', '.5.5.'), stamp('.55..', '5545.', '.4255', '..55.')]
const PEBBLES = [
  stamp('.ab.', 'aabb', '2bb2', '.22.'),
  stamp('.aab..', 'aaabb.', 'abbbb2', '.2222.'),
  stamp('ab...', 'bb2..', '.2.ab', '...22'),
  stamp('.ab', 'abb', '222'),
]
const SHELLS = [stamp('.8.8.', '89898', '.989.', '..8..', '..2..'), stamp('.88..', '8998.', '.9882', '..22.'), stamp('88.', '982', '.2.')]
// (Where worms and crabs have been.)
const HOLES = [stamp('2...2..2', '..2.....', '....2.2.', '.2......'), stamp('.222.', '2...2', '2.1.2', '.222.')]
const WEEDS = [
  stamp('..c....', '.c...c.', '.cc..c.', '..d.cc.', '.dd.d..', '..ddd.c', 'c..ddd.', '.ddd...', '..d....'),
  stamp('c..c.', '.c.cc', '.ccd.', '..dd.', '.dd..', '..d..'),
]
const FLOWERS = [stamp('.8.', '898', '.8.', '.4.', '.2.'), stamp('.a.', 'aba', '.a.', '.4.'), stamp('8...', '98..', '4.a.', '.aba', '..4.')]
const CRACKS = [
  stamp('1.........', '.11.......', '...1..1...', '...611.1..', '....6...1.', '........61'),
  stamp('...1...', '...1...', '..16...', '.1.....', '1.1....', '...11..', '.....1.'),
]
const LICHEN = [stamp('..88..', '.8898.', '889888', '.8889.', '..8...'), stamp('.88.', '8988', '.88.')]
const CHIPS = [stamp('.65..', '65541', '.5431', '..11.'), stamp('.65.', '6541', '.11.'), stamp('65...', '541.6', '.1.51')]
const DRIFTS = [stamp('...7777....', '.77666677..', '7666..56667', '.......2355'), stamp('..777..', '7766677', '....255')]
const BARE_ROCK = [stamp('..99..', '.9aab.', '9aabb8', '2bbb82', '.2222.'), stamp('.9a.', '9ab8', '2222')]

const texture = (tones: readonly number[], swatches: () => readonly [Uint8Array, Uint8Array], strewn: readonly Strewn[]): (() => Texture) => {
  let made: Texture | undefined
  return () => (made ??= { tones: tones.map(rgb), swatches: swatches(), strewn })
}

const SHELL = [0xf6ead6, 0xdba58a] as const
const PEBBLE = [0xa99a80, 0x8a7c66] as const
const WEED = [0x4f8a5c, 0x356a4c] as const

export const TEXTURES = {
  forest: texture([0x34521f, 0x426427, 0x4c702c, 0x547a30, 0x5c8335, 0x688f3b, 0x83a84a, 0xa0bf5c, 0xb9a94a, 0xd0bf5c], () => [grass(100), grass(110)], [
    { chance: 0.1, stamps: TUFTS },
    { chance: 0.05, stamps: DRY_TUFTS },
    { chance: 0.05, stamps: CLOVER },
  ]),
  meadow: texture(
    [0x4c7629, 0x5b8832, 0x679539, 0x709f3e, 0x79a744, 0x86b24c, 0xa4c861, 0xc0da78, 0xf4f1e4, 0xf0c83c, 0xf2cc3a, 0xc98a2a],
    () => [grass(140), grass(150)],
    [
      { chance: 0.1, stamps: TUFTS },
      { chance: 0.07, stamps: FLOWERS },
      { chance: 0.05, stamps: CLOVER },
    ],
  ),
  beach: texture(
    [0x8f7043, 0xa98853, 0xc2a066, 0xd2b276, 0xdcbf84, 0xe6cd94, 0xf0dcaa, 0xf8eac4, ...SHELL, ...PEBBLE, ...WEED],
    () => [sand(200, [5, 17], 3.1, 0.3), sand(210, [5, 17], 3.1, 0.62)],
    [
      { chance: 0.06, stamps: PEBBLES },
      { chance: 0.05, stamps: SHELLS },
      { chance: 0.07, stamps: HOLES },
    ],
  ),
  desert: texture(
    [0x9a7440, 0xb48c50, 0xcaa364, 0xd8b573, 0xe2c281, 0xebcf91, 0xf3dda6, 0xfaebc2, ...SHELL, ...PEBBLE, ...WEED],
    () => [sand(240, [-3, 13], 3.2, 0.35), sand(250, [-3, 13], 3.2, 0.68)],
    [
      { chance: 0.05, stamps: PEBBLES },
      { chance: 0.04, stamps: HOLES },
    ],
  ),
  rock: texture([0x4b5059, 0x5b616b, 0x6b717b, 0x787e88, 0x858b95, 0x949aa3, 0xa8adb5, 0xbcc1c8, 0x76855f, 0x8d9b6c], () => [rock(300, 0), rock(310, 0)], [
    { chance: 0.07, stamps: CRACKS },
    { chance: 0.05, stamps: CHIPS },
    { chance: 0.03, stamps: LICHEN },
  ]),
  // (The desert's own rock, where it shows through the sand: under its ore.)
  sandstone: texture([0x86683f, 0x9d7d4f, 0xb29160, 0xc1a16d, 0xccae7a, 0xd8bc89, 0xe5cc9f, 0xf0dcb8], () => [rock(320, 0), rock(330, 0)], [
    { chance: 0.07, stamps: CRACKS },
    { chance: 0.05, stamps: CHIPS },
  ]),
  snow: texture(
    [0x91aad2, 0xa4bbdf, 0xb5c9e8, 0xc4d6ef, 0xd1e1f6, 0xddeafc, 0xe9f3ff, 0xf8fbff, 0x5b616b, 0x949aa3, 0x858b95, 0x6b717b],
    () => [snow(340), snow(350)],
    [
      { chance: 0.09, stamps: DRIFTS },
      { chance: 0.025, stamps: BARE_ROCK },
    ],
  ),
  // The bed of a pond or a river: earth and gravel.
  silt: texture(
    [0x5a4a32, 0x6e5c3e, 0x83704b, 0x948058, 0xa38f65, 0xb39f74, 0xc4b188, 0xd4c49e, ...SHELL, ...PEBBLE, ...WEED],
    () => [sand(260, [3, 11], 2.6, 0.3), sand(270, [3, 11], 2.6, 0.5)],
    [
      { chance: 0.14, stamps: PEBBLES },
      { chance: 0.08, stamps: WEEDS },
    ],
  ),
  // The sea's bed.
  seabed: texture(
    [0x8a7450, 0xa38b60, 0xb9a072, 0xcab183, 0xd6be90, 0xe0ca9f, 0xebd8b2, 0xf4e6c8, ...SHELL, ...PEBBLE, ...WEED],
    () => [sand(200, [5, 17], 3.1, 0.3), sand(210, [5, 17], 3.1, 0.62)],
    [
      { chance: 0.08, stamps: PEBBLES },
      { chance: 0.05, stamps: SHELLS },
      { chance: 0.06, stamps: WEEDS },
      { chance: 0.05, stamps: HOLES },
    ],
  ),
  // A far island under its fog: the colours of the fog's lowest sheet (see fog.ts), so where the fog thins or parts
  // round the player nothing of the island shows.
  fog: texture([0xc3ccd4, 0xccd4db, 0xd5dce2, 0xdce2e7, 0xe3e8ec, 0xeaeef1, 0xf0f3f5, 0xf3f5f7], () => [snow(340), snow(350)], []),
} as const
export type TextureKey = keyof typeof TEXTURES

// ---- how edges wander, and what moves over the water

// How an edge between two grounds wanders (each 0 to 1): in slow bends (the shore's own: see the shared shore.ts); how
// its pixels are broken up a little; and, for grass, how far each of the blades along it hangs over.
let edges: { bends: Float32Array; blades: Float32Array; teeth: Float32Array } | undefined
export function edgeNoise(): { bends: Float32Array; blades: Float32Array; teeth: Float32Array } {
  if (edges) return edges
  const fine = blendNoise([0.6, tiledNoise(64, 48, 501)], [0.4, tiledNoise(128, 90, 502)])
  const blades = new Float32Array(AREA)
  for (let y = 0; y < SWATCH; y++)
    for (let x = 0; x < SWATCH; x++) blades[wrap(x, y)] = fine[wrap(x, y + Math.floor(tiledChance(x, 3, 503) * 4))] * 0.7 + tiledChance(x, y >> 1, 504) * 0.3
  const teeth = Float32Array.from(
    { length: AREA },
    (_, i) => tiledChance((i & MASK) >> 1, (i >> 8) >> 1, 507) * 0.65 + tiledChance(i & MASK, i >> 8, 508) * 0.35,
  )
  return (edges = { teeth, bends: shoreBends(), blades })
}

// The light on the bed of shallow water, in a net of thin broken lines (LINE), and the darker patches between
// (SHADE); out on the deep the same are the faint marks of the swell.
export const LINE = 1
export const SHADE = 2
let ripples: Uint8Array | undefined
export function waterLight(): Uint8Array {
  if (ripples) return ripples
  const { gap } = stones(19, 520)
  const broken = blendNoise([0.6, tiledNoise(15, 19, 523)], [0.4, tiledNoise(50, 46, 524)])
  const dark = blendNoise([0.6, tiledNoise(8, 12, 525)], [0.4, tiledNoise(26, 34, 526)])
  const bent = blendNoise([1, tiledNoise(26, 26, 527)])
  const out = new Uint8Array(AREA)
  for (let y = 0; y < SWATCH; y++) {
    for (let x = 0; x < SWATCH; x++) {
      const i = wrap(x, y)
      const g = gap[wrap(x + Math.floor(bent[i] * 9), y + Math.floor(bent[wrap(x + 90, y)] * 9))]
      out[i] = g < 1.05 && broken[i] > 0.5 ? LINE : dark[i] > 0.6 ? SHADE : 0
    }
  }
  return (ripples = out)
}

// ---- the dungeons' flagstones

// The flagstones a dungeon's floor is laid with, a tile each, in tones as a swatch is: lit along their north and west
// edges and dark along the others, chipped at the corners, some of them cracked or laid as smaller stones.
const FLAGS = 12
let flags: Uint8Array[] | undefined
export function flagstones(): readonly Uint8Array[] {
  if (flags) return flags
  const mottle = blendNoise([0.5, tiledNoise(30, 30, 601)], [0.5, tiledNoise(70, 70, 602)])
  return (flags = Array.from({ length: FLAGS }, (_, n) => {
    const out = new Uint8Array(TILE * TILE)
    // The stones it is laid as: [left, top, right, bottom], a line of grout to the right of and under each.
    const cut = 5 + Math.floor(tiledChance(n, 1, 610) * 6)
    const laid: Array<[number, number, number, number]> =
      n % 4 === 1
        ? [
            [0, 0, 15, cut],
            [0, cut + 1, 15, 15],
          ]
        : n % 4 === 3
          ? [
              [0, 0, cut, 15],
              [cut + 1, 0, 15, 15],
            ]
          : [[0, 0, 15, 15]]
    for (const [k, [left, top, right, bottom]] of laid.entries()) {
      const own = tiledChance(n, k, 611) > 0.5 ? 1 : 0
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const m = mottle[wrap(n * 37 + x, k * 50 + y)]
          let tone = 3 + own + (m > 0.64 ? 1 : m < 0.36 ? -1 : 0)
          if (y === top || x === left) tone += 1
          else if (y === bottom - 1 || x === right - 1) tone -= 1
          const [ex, ey] = [Math.min(x - left, right - 1 - x), Math.min(y - top, bottom - 1 - y)]
          if (ex + ey < 1 + Math.floor(tiledChance(x > (left + right) / 2 ? 1 : 0, y > (top + bottom) / 2 ? 1 : 0, 620 + n * 3 + k) * 2.4)) tone = 1
          out[y * TILE + x] = tone
        }
      }
    }
    // A crack, wandering down from the top.
    if (n % 3 === 2) {
      let x = 4 + Math.floor(tiledChance(n, 2, 610) * 8)
      const end = 6 + Math.floor(tiledChance(n, 3, 610) * 9)
      for (let y = 0; y < end; y++) {
        out[y * TILE + x] = 1
        if (x + 1 < 15 && y < 14) out[y * TILE + x + 1] = 5
        const step = tiledChance(n, y, 612)
        x = Math.max(1, Math.min(13, x + (step > 0.66 ? 1 : step < 0.3 ? -1 : 0)))
      }
    }
    return out
  }))
}
