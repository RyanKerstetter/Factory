import { blendNoise, TILED, tiledChance, tiledNoise } from '@factory/shared'
import { packed, rgb } from './ground-textures.ts'

// What the pictures on the things people make are drawn with (see painted.ts): the few colours each stuff is painted in,
// from its darkest to its lightest, and how a plank, a stone, a row of cut stones and the rest are drawn with them, a
// pixel at a time. As the ground is (see ground-textures.ts): lit along the edges towards the north west and dark along
// the others, never plain and never speckled.

// A stuff's colours: eight tones, colder as they go dark and warmer as they go light.
export type Ramp = readonly number[]
const ramp = (...tones: number[]): Ramp => tones.map((hex) => packed(rgb(hex)))
export const RAMPS = {
  oak: ramp(0x2a1910, 0x402818, 0x5a3a22, 0x744e2d, 0x8d6439, 0xa77c49, 0xc3985f, 0xddb97f),
  bark: ramp(0x1c120c, 0x2d1d13, 0x412b1c, 0x573c27, 0x6c4e33, 0x836242, 0x9d7a55, 0xb8956c),
  pale: ramp(0x4b3421, 0x6b4c2f, 0x8a663f, 0xa67f50, 0xbf9865, 0xd5b17c, 0xe7c996, 0xf5e0b5),
  honey: ramp(0x4a2f1a, 0x634124, 0x7b5430, 0x92683d, 0xa57a4a, 0xb68b58, 0xc79e6a, 0xd9b482),
  palm: ramp(0x452c17, 0x654423, 0x855e33, 0xa27845, 0xbc9159, 0xd1a970, 0xe3c18a, 0xf2d9a8),
  timber: ramp(0x17110f, 0x261b17, 0x382821, 0x4b372b, 0x5f4736, 0x745843, 0x8c6c53, 0xa78567),
  slate: ramp(0x23262f, 0x343844, 0x484d5a, 0x5d6270, 0x737885, 0x8a8f9a, 0xa5a9b1, 0xc4c7cb),
  // (The floors': duller than what the walls are of, so the walls stand out from them.)
  floorboard: ramp(0x3c2b1c, 0x59432f, 0x6f553d, 0x82664a, 0x957657, 0xa68665, 0xb79877, 0xcaae90),
  flag: ramp(0x23252b, 0x43464e, 0x585c65, 0x6b6f79, 0x7c818b, 0x8d929c, 0xa1a5ae, 0xb9bcc3),
  stone: ramp(0x2b2e36, 0x3e424b, 0x535861, 0x696e77, 0x7e848b, 0x94999f, 0xadb0b3, 0xc9cbca),
  brick: ramp(0x33161a, 0x4c201f, 0x672c26, 0x82392d, 0x994837, 0xad5b45, 0xc0765a, 0xd69a78),
  mortar: ramp(0x35302f, 0x474140, 0x5a5350, 0x6e6660, 0x837a72, 0x988e84, 0xada398, 0xc3b9ad),
  iron: ramp(0x14151a, 0x22242b, 0x33363f, 0x484c56, 0x606671, 0x7d848d, 0xa1a7ad, 0xc9cdcf),
  brass: ramp(0x3f2710, 0x634018, 0x8a5f20, 0xb0812d, 0xcfa141, 0xe6c160, 0xf5dc8a, 0xfdf0bd),
  bronze: ramp(0x3a1712, 0x5c251a, 0x823a23, 0xa5532f, 0xc06d3d, 0xd68a50, 0xe9ab6c, 0xf8d199),
  copper: ramp(0x3c1a12, 0x642c1b, 0x8c4326, 0xb05c33, 0xcb7743, 0xde955b, 0xeeb57b, 0xfad7a6),
  tin: ramp(0x3c4148, 0x5a6066, 0x7b8286, 0x9ba2a3, 0xb7bdba, 0xcfd3cd, 0xe3e6de, 0xf6f8f1),
  clay: ramp(0x4d322b, 0x6b463c, 0x895d4f, 0xa47362, 0xba8976, 0xcda18d, 0xdfbba8, 0xf2dacb),
  sand: ramp(0x86683c, 0xa1804c, 0xb9985f, 0xccad72, 0xdabe84, 0xe6cd97, 0xf0dcae, 0xf9ebc8),
  cactus: ramp(0x16301f, 0x1f4427, 0x2b5a30, 0x3a7139, 0x4d8a45, 0x66a355, 0x86bb68, 0xadd388),
  bloomPink: ramp(0x5e1238, 0x861d4e, 0xae2e64, 0xd0467c, 0xe86596, 0xf488b0, 0xfcb0cb, 0xffd9e6),
  honeycomb: ramp(0x55300f, 0x774617, 0x9a5f20, 0xba7b2c, 0xd3973c, 0xe5b253, 0xf2cd74, 0xfbe5a3),
  // (A bee box's wood.)
  golden: ramp(0x4a2a12, 0x70471a, 0x966a22, 0xba8c2e, 0xd8ae40, 0xecc958, 0xf6de80, 0xfdf0b4),
  straw: ramp(0x4a3013, 0x6d4b1c, 0x906a28, 0xb18937, 0xcba44a, 0xdfbd63, 0xeed585, 0xf9e9b0),
  rope: ramp(0x3f2d18, 0x5b4425, 0x785d35, 0x947648, 0xad8f5d, 0xc4a875, 0xd9c192, 0xead8b4),
  soil: ramp(0x34231a, 0x483222, 0x5f442e, 0x75573b, 0x8a6a4a, 0x9e7e5b, 0xb29370, 0xc6aa88),
  wet: ramp(0x170f0a, 0x231710, 0x312117, 0x402d1f, 0x503a29, 0x624935, 0x765b45, 0x8d7259),
  compost: ramp(0x1f110a, 0x321c10, 0x472917, 0x5d3820, 0x74482a, 0x8a5b38, 0xa0714b, 0xb78b65),
  char: ramp(0x0b0a0b, 0x141214, 0x1f1c1d, 0x2c2828, 0x3b3534, 0x4d4543, 0x625855, 0x7a6e69),
  ash: ramp(0x2a2829, 0x3b3839, 0x4e4a4a, 0x625d5c, 0x777170, 0x8d8785, 0xa49e9b, 0xbdb7b3),
  hide: ramp(0x2f1512, 0x47211a, 0x613024, 0x7a4030, 0x92513d, 0xa9664e, 0xbe7f64, 0xd29b80),
  leaf: ramp(0x14261a, 0x1d3820, 0x294c27, 0x38612d, 0x4a7834, 0x61903d, 0x7da94b, 0xa0c25f),
  bush: ramp(0x12271c, 0x1a3a23, 0x255029, 0x34682f, 0x468136, 0x5d9a40, 0x7cb44f, 0xa3cd66),
  blade: ramp(0x26401a, 0x355621, 0x466d29, 0x588432, 0x6b9a3b, 0x82b048, 0x9dc55a, 0xbdd977),
  wheat: ramp(0x4a2a10, 0x6e4215, 0x93601f, 0xb5802c, 0xd19f3d, 0xe6bd58, 0xf4d77c, 0xfdeea9),
  flax: ramp(0x24391f, 0x35502a, 0x496837, 0x5f8045, 0x779854, 0x91af66, 0xaec67e, 0xccdc9d),
  frost: ramp(0x2f4a58, 0x456677, 0x5f8594, 0x7da5b0, 0x9cc3ca, 0xbbdce0, 0xdaf0f1, 0xf7ffff),
  bloom: ramp(0x21346b, 0x2f4f96, 0x3f6fbf, 0x5590dd, 0x72aef2, 0x92c7fa, 0xb7defd, 0xdcf1ff),
  berry: ramp(0x3a0a1a, 0x5a1024, 0x7e1a30, 0xa3263c, 0xc63a4b, 0xde5b62, 0xf08a88, 0xffc4bd),
  cloth: ramp(0x8a7358, 0xa88e6d, 0xc1a784, 0xd6bf9c, 0xe6d3b2, 0xf1e2c6, 0xf8eeda, 0xfef9ec),
  sky: ramp(0x3b4668, 0x505d84, 0x67759e, 0x7f8db5, 0x97a5c9, 0xafbbd9, 0xc6cfe6, 0xdde3f1),
  skin: ramp(0x5e3524, 0x844d33, 0xa86a47, 0xc4855c, 0xd89d74, 0xe6b38b, 0xf1c9a4, 0xfadfc0),
  fur: ramp(0x2b1a10, 0x432a19, 0x5c3c24, 0x754f31, 0x8c6340, 0xa37a52, 0xba9368, 0xd0ad83),
  hair: ramp(0x140d09, 0x20150e, 0x2f1f14, 0x402b1b, 0x533924, 0x68492f, 0x7f5c3d, 0x98724f),
  dried: ramp(0x5b4127, 0x7a5a37, 0x99754a, 0xb48f60, 0xcaa878, 0xdcbf93, 0xebd4ae, 0xf7e7cb),
} as const satisfies Record<string, Ramp>

const MASK = TILED - 1
export const tone = (colors: Ramp, t: number): number => colors[Math.max(0, Math.min(7, Math.round(t)))]

// A picture being drawn: some pixels, from the top left; what falls outside it is left out.
export class Canvas {
  readonly pixels: Uint32Array
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint32Array(width * height)
  }
  set(x: number, y: number, color: number): void {
    if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.pixels[y * this.width + x] = color
  }
  fill(x: number, y: number, width: number, height: number, color: number): void {
    for (let py = y; py < y + height; py++) for (let px = x; px < x + width; px++) this.set(px, py, color)
  }
  // Something drawn as text: a colour for each letter, "." left as it is.
  stamp(x: number, y: number, rows: readonly string[], colors: Readonly<Record<string, number>>): void {
    rows.forEach((row, dy) => [...row].forEach((letter, dx) => letter !== '.' && this.set(x + dx, y + dy, colors[letter])))
  }
}

// Soft blotches, as a stone's face or a cloth has: a tone up, one down, or neither, at a pixel.
let blotches: Float32Array | undefined
export function mottled(x: number, y: number): -1 | 0 | 1 {
  blotches ??= blendNoise([0.5, tiledNoise(40, 40, 801)], [0.5, tiledNoise(88, 88, 802)])
  const m = blotches[(y & MASK) * TILED + (x & MASK)]
  return m > 0.62 ? 1 : m < 0.37 ? -1 : 0
}

// A plank `long` by `wide` pixels, its grain running along it in streaks, with a knot in some: along x, or (`upright`)
// y. `lit`: whether its edges are, along its length and at its ends.
export function plank(
  on: Canvas,
  x: number,
  y: number,
  long: number,
  wide: number,
  colors: Ramp,
  salt: number,
  { upright = false, base = 4, lit = [true, true] }: { upright?: boolean; base?: number; lit?: readonly [sides: boolean, ends: boolean] } = {},
): void {
  const put = (along: number, across: number, t: number): void => on.set(x + (upright ? across : along), y + (upright ? along : across), tone(colors, t))
  const own = base + (tiledChance(salt, 1, 811) > 0.6 ? 1 : 0) - (tiledChance(salt, 2, 811) > 0.75 ? 1 : 0)
  for (let across = 0; across < wide; across++) {
    let along = 0
    while (along < long) {
      const run = 3 + Math.floor(tiledChance(along + salt * 7, across, 812) * 8)
      const pick = tiledChance(along + salt * 5, across, 813)
      const streak = pick > 0.72 ? 1 : pick < 0.3 ? -1 : 0
      for (const end = Math.min(long, along + run); along < end; along++) {
        const side = !lit[0] ? 0 : across === 0 ? 1 : across === wide - 1 && wide > 2 ? -1 : 0
        const end = !lit[1] ? 0 : along === 0 ? 1 : along === long - 1 ? -1 : 0
        put(along, across, own + streak + side + end)
      }
    }
  }
  if (wide >= 3 && long >= 9 && tiledChance(salt, 3, 811) > 0.5) {
    const [along, across] = [3 + Math.floor(tiledChance(salt, 4, 811) * (long - 6)), 1 + Math.floor(tiledChance(salt, 5, 811) * (wide - 2))]
    put(along, across, own - 3)
    put(along + 1, across, own - 2)
    put(along - 1, across, own + 1)
  }
}

// A cut stone, its corners chipped, its face blotched.
export function stoneBlock(on: Canvas, x: number, y: number, width: number, height: number, colors: Ramp, salt: number, base = 4): void {
  const own = base + (tiledChance(salt, 1, 821) > 0.6 ? 1 : 0) - (tiledChance(salt, 2, 821) > 0.8 ? 1 : 0)
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const edge = py === 0 || px === 0 ? 1 : py === height - 1 || px === width - 1 ? -1 : 0
      const corner = (px === 0 || px === width - 1) && (py === 0 || py === height - 1)
      const chipped = corner && width > 2 && height > 2 && tiledChance(salt, 3 + (px ? 1 : 0) + (py ? 2 : 0), 821) > 0.45
      on.set(x + px, y + py, tone(colors, chipped ? own - 2 : own + edge + mottled(x + px + salt * 13, y + py + salt * 29)))
    }
  }
}

// A row of cut stones (or bricks) `long` pixels long, that goes on end to end with itself: where each starts and how
// long it is, the last pixel of each the joint after it.
export function rowOfStones(long: number, salt: number, shortest: number, longest: number): Array<{ start: number; length: number }> {
  const row: Array<{ start: number; length: number }> = []
  let start = 0
  while (start < long) {
    let length = shortest + Math.floor(tiledChance(row.length, 1, salt) * (longest - shortest + 1))
    // (The last goes to the row's end, and takes in what would be too short a stone.)
    if (long - start - length < shortest) length = long - start
    row.push({ start, length })
    start += length
  }
  return row
}
