import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { mottled, RAMPS, tone, type Canvas, type Ramp } from '../brushes.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { painting, PaintedModel, partOf, type Fill } from '../painted.ts'
import { BARK } from '../stuffs.ts'
import { group, lump, vary } from './parts.ts'

// The oaks, the palms, the berry bushes and the long grass, and what grows into them, painted as the ground is.
// A tree's leaves are layers, one over another and smaller as they go up, each a shallow dome with a picture of leaves
// seen from above laid over it, ragged at its rim: so its top stands out from its sides, and each layer throws its shadow
// on the one below. Blades of grass are cards stood one behind another.

// ---- leaves

// Leaves seen from above, `wide` pixels across: clumps of them, those in the middle over those round it, each lit from
// the north west and dark along its other side, so they stand out from one another; `berries`: how many clusters of
// them, `ripe` (red) or not yet (small and green).
type Leaves = { wide: number; colors: Ramp; base: number; salt: number; berries?: number; ripe?: boolean }
function leaves(on: Canvas, { wide, colors, base, salt, berries = 0, ripe = true }: Leaves): void {
  const middle = (wide - 1) / 2
  const size = Math.max(1.4, Math.min(3.2, wide / 7))
  const count = Math.round((wide * wide) / (size * size * 1.9))
  const clumps = Array.from({ length: count }, (_, k) => {
    // (Evenly over it, by the golden angle, from the rim in.)
    const out = Math.sqrt(1 - (k + 0.5) / count) * (middle - size * 0.72)
    const turn = k * 2.39996 + salt
    return {
      x: middle + Math.cos(turn) * out,
      y: middle + Math.sin(turn) * out,
      r: size * (0.85 + 0.4 * tiledChance(k, 1, salt)),
      own: tiledChance(k, 2, salt),
    }
  })
  for (const { x: cx, y: cy, r, own } of clumps) {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const [dx, dy] = [(x - cx) / r, (y - cy) / r]
        const far = Math.hypot(dx, dy) + (tiledChance(x, y, salt + 3) - 0.5) * 0.42
        if (far > 1) continue
        const light = -(dx * 0.75 + dy) * 1.5
        on.set(x, y, tone(colors, base + light + (own > 0.7 ? 0.8 : own < 0.25 ? -0.7 : 0) - (far > 0.8 && light < 0 ? 1 : 0)))
      }
    }
  }
  // Berries, in twos and threes here and there, not one bunch by the next.
  const { berry, bush: green } = RAMPS
  const bunches: Array<readonly [number, number]> = []
  for (let tries = 0; bunches.length < berries && tries < 60; tries++) {
    const [turn, out] = [tiledChance(tries, 5, salt) * Math.PI * 2, Math.sqrt(tiledChance(tries, 6, salt)) * (middle - 2)]
    const [x, y] = [Math.round(middle + Math.cos(turn) * out), Math.round(middle + Math.sin(turn) * out)]
    if (bunches.some(([bx, by]) => Math.hypot(bx - x, by - y) < 4)) continue
    bunches.push([x, y])
    if (ripe)
      on.stamp(
        x,
        y,
        [
          ['wr', 'rd'],
          ['wr.', 'rdr', '..d'],
          ['.wr', 'r.d', 'd..'],
        ][tries % 3],
        { w: tone(berry, 6), r: tone(berry, 4), d: tone(berry, 2) },
      )
    else {
      on.set(x, y, tone(green, 7))
      on.set(x, y + 1, tone(green, 1))
    }
  }
}
const leafy = (look: Leaves): Fill => ({ show: painting(look.wide, look.wide, (on) => leaves(on, look)) })
const looks = <T>(count: number, make: (k: number) => T): readonly T[] => Array.from({ length: count }, (_, k) => make(k))

// A tree's layers, from the lowest: how high, how far its rim hangs, and its leaves, in a few looks.
const TREE_LOOKS = 3
const treeLayers = [
  { high: 1.62, drop: 0.34, wide: 29, base: 3.1 },
  { high: 2.02, drop: 0.32, wide: 25, base: 3.6 },
  { high: 2.4, drop: 0.3, wide: 19, base: 4.1 },
  { high: 2.72, drop: 0.22, wide: 12, base: 4.7 },
].map((layer, n) => ({ ...layer, looks: looks(TREE_LOOKS, (k) => leafy({ wide: layer.wide, colors: RAMPS.leaf, base: layer.base, salt: 1601 + n * 10 + k })) }))
const GREENS = [0xffffff, 0xf4f6e6, 0xe4efe6, 0xfbf3da]

// An oak: a trunk, a little leaning, under its leaves; each tree a little different (how tall, its leaves, its green).
export function tree(x: number, y: number): THREE.Group {
  const tall = 0.92 + vary(x, y, 2) * 0.26
  const lean = (vary(x, y, 1) - 0.5) * 0.3
  const made = new PaintedModel()
  const tint = GREENS[Math.floor(vary(x, y, 6) * GREENS.length)]
  made.stick([0, 0, 0], [lean * 0.6, 1.5 * tall, 0], 0.3, { ...BARK, from: [Math.floor(vary(x, y, 7) * 60), 0] }, undefined, 7)
  for (const [k, turn] of [0.4, 2.2, 3.6, 5.2].entries())
    made.stick([Math.cos(turn) * 0.08, 0.2, Math.sin(turn) * 0.08], [Math.cos(turn) * 0.27, -0.02, Math.sin(turn) * 0.27], 0.13, {
      ...BARK,
      from: [k * 9, k * 4],
    })
  treeLayers.forEach(({ high, drop, looks: pictures }, n) => {
    const off = (salt: number): number => (vary(x, y, salt + n) - 0.5) * (n ? 0.22 : 0.08)
    const { show } = pictures[Math.floor(vary(x, y, 20 + n) * TREE_LOOKS)]
    made.dome([lean * (0.6 + n * 0.15) + off(30), high * tall, off(40)], drop, { show, tint })
  })
  return group(made.mesh(true))
}

// A clump of leaves low on the ground: layers of them, as a tree's.
function clump(layers: ReadonlyArray<{ high: number; drop: number; leaves: Fill }>): THREE.Group {
  const made = new PaintedModel()
  for (const { high, drop, leaves: fill } of layers) made.dome([0, high, 0], drop, fill)
  return group(made.mesh(true))
}
const bushLooks = looks(3, (k) => [
  { high: 0.34, drop: 0.24, leaves: leafy({ wide: 17, colors: RAMPS.bush, base: 3, salt: 1641 + k * 40, berries: 7 }) },
  { high: 0.56, drop: 0.2, leaves: leafy({ wide: 13, colors: RAMPS.bush, base: 3.7, salt: 1642 + k * 40, berries: 5 }) },
  { high: 0.74, drop: 0.14, leaves: leafy({ wide: 8, colors: RAMPS.bush, base: 4.5, salt: 1643 + k * 40, berries: 2 }) },
])
// A berry bush: a full clump of leaves, red berries among them.
export const bush = (x = 0, y = 0): THREE.Group => clump(bushLooks[Math.floor(vary(x, y, 5) * bushLooks.length)])

// ---- what grows into them

// How many looks a sapling and a berry sprout go through before they are a tree and a bush (see `growthLook`).
export const GROWTH_LOOKS = 3

// Which of its GROWTH_LOOKS a sapling or sprout shows, from how far it has grown (`grown`, 0 to 1).
export function growthLook(grown: number): number {
  return Math.max(0, Math.min(GROWTH_LOOKS - 1, Math.floor(grown * GROWTH_LOOKS)))
}

// A twig with two leaves, just out of the ground.
const seedling: Fill = {
  show: painting(7, 6, (on) => {
    const { bush: green } = RAMPS
    on.stamp(0, 0, ['.ll....', 'lmd.ll.', '.ddllmd', '...smd.', '...s...', '...s...'], {
      l: tone(green, 7),
      m: tone(green, 5),
      d: tone(green, 3),
      s: tone(RAMPS.bark, 4),
    })
  }),
  fit: true,
}
const small = (wide: number, base: number, salt: number, colors: Ramp = RAMPS.leaf): Fill => leafy({ wide, colors, base, salt })
const saplingLayers = [
  [
    { high: 0.52, leaves: small(8, 4, 1651) },
    { high: 0.7, leaves: small(5, 5, 1652) },
  ],
  [
    { high: 0.86, leaves: small(15, 3.4, 1653) },
    { high: 1.1, leaves: small(11, 4, 1654) },
    { high: 1.32, leaves: small(7, 4.8, 1655) },
  ],
]
// A sapling, at each of its looks on the way to a tree: just planted, a twig with a few leaves; then a thin young trunk
// with a tuft of leaves; then a small tree.
export function sapling(look: number): THREE.Group {
  const made = new PaintedModel()
  if (look <= 0) return group(made.card([0, 0, 0.04], 7, 6, seedling).mesh(true))
  const layers = saplingLayers[Math.min(look, 2) - 1]
  made.stick([0, 0, 0], [0, layers[0].high, 0], look === 1 ? 0.07 : 0.14, BARK)
  for (const { high, leaves: fill } of layers) made.dome([0, high, 0], 0.16, fill)
  return group(made.mesh(true))
}
const sproutLayers = [
  [
    { high: 0.2, drop: 0.12, leaves: small(8, 4.4, 1661, RAMPS.bush) },
    { high: 0.32, drop: 0.08, leaves: small(5, 5.2, 1662, RAMPS.bush) },
  ],
  [
    { high: 0.28, drop: 0.18, leaves: leafy({ wide: 13, colors: RAMPS.bush, base: 3.6, salt: 1663, berries: 5, ripe: false }) },
    { high: 0.46, drop: 0.14, leaves: leafy({ wide: 9, colors: RAMPS.bush, base: 4.4, salt: 1664, berries: 3, ripe: false }) },
  ],
]
// A berry sprout, at each of its looks on the way to a bush: just planted, a tiny seedling of a few young leaves; then a
// small leafy clump; then nearly a bush, with small green berries not yet ripe.
export function sprout(look: number): THREE.Group {
  if (look <= 0) return group(new PaintedModel().card([0, 0, 0.04], 7, 6, seedling).mesh(true))
  return clump(sproutLayers[Math.min(look, 2) - 1])
}

// ---- long grass

// A blade from its foot up, bending over as it goes: dark at its foot and light at its tip.
export function blade(on: Canvas, x: number, foot: number, high: number, bend: number, colors: Ramp, lightest = 6, darkest = 1): void {
  let last = Math.round(x)
  for (let up = 0; up < high; up++) {
    const t = up / Math.max(1, high - 1)
    const at = Math.round(x + bend * t * t)
    // (Where it bends far over, along to where it has got to.)
    for (let along = last; along !== at; along += Math.sign(at - along))
      if (along !== last) on.set(along, foot - up, tone(colors, darkest + (lightest - darkest) * t))
    last = at
    on.set(at, foot - up, tone(colors, darkest + (lightest - darkest) * t))
    // (Thick at its foot.)
    if (t < 0.35 && high > 4) on.set(at + (bend < 0 ? 1 : -1), foot - up, tone(colors, darkest + (lightest - darkest) * t - 0.8))
  }
}
// A finer one, a pixel wide all the way up.
export function stalk(on: Canvas, x: number, foot: number, high: number, bend: number, colors: Ramp, darkest: number, lightest: number): void {
  for (let up = 0; up < high; up++) {
    const t = up / Math.max(1, high - 1)
    on.set(Math.round(x + bend * t * t), foot - up, tone(colors, darkest + (lightest - darkest) * t))
  }
}
const [TUFT_WIDE, TUFT_HIGH] = [19, 13]
const TUFTS = 4
const tufts = looks(TUFTS * 2, (k) => {
  const front = k >= TUFTS
  return painting(TUFT_WIDE, TUFT_HIGH, (on) => {
    const count = front ? 9 : 12
    for (let b = 0; b < count; b++) {
      // (Those further out bend further out, and are shorter; those in the middle in front of them.)
      const from = (b % 2 ? 1 : -1) * (1 - b / (count - 1)) * 0.5
      const high = Math.round((front ? 7 : 11) * (1 - Math.abs(from) * 0.7) + tiledChance(b, k, 1671) * 2.4 - 1.2)
      const bend = Math.max(-high * 0.6, Math.min(high * 0.6, from * 10 + (tiledChance(b, k, 1672) - 0.5) * 3))
      const own = [0, 1.1, -0.6][b % 3]
      const foot = TUFT_HIGH - 1 - Math.round(Math.abs(from) * (front ? 3 : 5))
      stalk(on, TUFT_WIDE / 2 - 0.5 + from * 8, foot, high, bend, RAMPS.blade, (front ? 1.4 : 0.4) + own, (front ? 6.4 : 5.2) + own)
    }
    // An ear of seed over one or two of them.
    if (!front) for (const x of k % 2 ? [7] : [6, 11]) on.stamp(x, 0, ['s', 'd', 's', 'd', 's'], { s: tone(RAMPS.flax, 7), d: tone(RAMPS.flax, 5) })
  })
})
// A tuft of long grass: a few blades in front of taller ones.
export function grass(x: number, y: number): THREE.Group {
  const look = Math.floor(vary(x, y, 10) * TUFTS)
  const [dx, dz] = [(vary(x, y, 11) - 0.5) * 0.2, (vary(x, y, 12) - 0.5) * 0.2]
  const made = new PaintedModel()
    .card([dx, 0, dz - 0.05], TUFT_WIDE, TUFT_HIGH, { show: tufts[look], fit: true })
    .card([dx, 0, dz + 0.1], TUFT_WIDE, TUFT_HIGH, { show: tufts[TUFTS + ((look + 1) % TUFTS)], fit: true })
  return group(made.mesh(true))
}

// ---- palms

// A palm's bark, ringed (its picture runs up the trunk), and its coconuts.
const palmBark: Fill = {
  show: painting(32, 8, (on) => {
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 32; x++)
        on.set(x, y, tone(RAMPS.palm, [1, 2.4, 3.4, 4][(x + (tiledChance(x >> 2, y >> 1, 1681) > 0.7 ? 1 : 0)) & 3] + 0.6 * mottled(x * 3, y * 5)))
  }),
}
const nut = small(5, 3, 1682, RAMPS.bark)
// A frond, from the crown out to its tip: a pale rib, and leaflets off both sides of it, slanting out and ragged at
// their ends; the side away from the light darker.
const [FROND_LONG, FROND_WIDE] = [18, 7]
const fronds = looks(3, (k) =>
  painting(FROND_LONG, FROND_WIDE, (on) => {
    const { leaf } = RAMPS
    const rib = FROND_WIDE >> 1
    for (let x = 0; x < FROND_LONG; x++) {
      const t = x / (FROND_LONG - 1)
      const half = Math.min(rib, Math.round(rib * Math.sin(Math.min(1, t * 1.6 + 0.35) * Math.PI * 0.5) * (1.25 - t * 0.75)))
      for (let off = 1; off <= half; off++) {
        for (const side of [-1, 1]) {
          // (Slanting: each leaflet's end is further out than where it leaves the rib.)
          const own = (x - off + 32) % 3
          if (own === 2 && (off > 1 || t > 0.75)) continue
          if (off === half && tiledChance(x, side + 1, 1683 + k) > 0.7) continue
          on.set(x, rib + side * off, tone(leaf, (side < 0 ? 5 : 3.4) + (own === 0 ? 0.8 : -0.4) - (off === half ? 0.5 : 0)))
        }
      }
      on.set(x, rib, tone(leaf, x < 3 ? 4 : 7 - (x > 14 ? 1 : 0)))
    }
  }),
)
// A palm's crown at `top`: `count` fronds, each `long` tiles, rising a little out of it and arching over to droop at
// their tips (the way each points varies with `salt`).
function palmFronds(made: PaintedModel, top: readonly [number, number, number], count: number, long: number, salt: number): void {
  const pieces = 4
  const wide = (FROND_WIDE / TILE / 2) * Math.min(1, long)
  for (let f = 0; f < count; f++) {
    const angle = (f / count) * Math.PI * 2 + salt * 6.28 + (f % 2) * 0.2
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const step = (long * (0.85 + 0.3 * (((f * 37 + Math.round(salt * 100)) % 7) / 7))) / pieces
    const show = fronds[f % fronds.length]
    let [out, up] = [0, 0]
    // (Turned over where it points away from the light, so the lit side of every one is the north's.)
    const [near, far] = cos >= 0 ? [-1, 1] : [1, -1]
    for (let p = 0; p < pieces; p++) {
      const slope = 0.4 - p * 0.42
      const [nextOut, nextUp] = [out + Math.cos(slope) * step, up + Math.sin(slope) * step]
      const at = (along: number, high: number, side: number): [number, number, number] => [
        top[0] + cos * along - sin * side * wide,
        top[1] + high,
        top[2] + sin * along + cos * side * wide,
      ]
      const corners = [at(out, up, near), at(nextOut, nextUp, near), at(nextOut, nextUp, far), at(out, up, far)] as const
      const from = (p * FROND_LONG) / pieces
      const fill: Fill = { show: partOf(show, Math.floor(from), 0, Math.ceil(FROND_LONG / pieces), FROND_WIDE), fit: true }
      // (Seen from above: whichever way round that is.)
      if (cos >= 0) made.quad(corners, FROND_LONG / pieces, FROND_WIDE, fill)
      else made.quad([corners[1], corners[0], corners[3], corners[2]], FROND_LONG / pieces, FROND_WIDE, { ...fill, mirror: true })
      ;[out, up] = [nextOut, nextUp]
    }
  }
}

// A palm tree, by the desert's shore: a tall trunk, ringed, curving up and leaning a little, under a crown of long
// fronds arching out and drooping, with coconuts clustered under them; each palm a little different (how tall, how it
// leans, which way).
export function palmTree(x: number, y: number): THREE.Group {
  const tall = 2 + vary(x, y, 91) * 0.5
  const lean = 0.18 + vary(x, y, 92) * 0.22
  const turn = vary(x, y, 93) * Math.PI * 2
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const made = new PaintedModel()
  const at = (t: number): [number, number, number] => [Math.sin(lean) * tall * t * t * cos, tall * t, Math.sin(lean) * tall * t * t * sin]
  const segments = 6
  for (let i = 0; i < segments; i++)
    made.stick(at(i / segments), at((i + 1) / segments), 0.24 - 0.09 * (i / segments), { ...palmBark, from: [i * 6, 0] }, undefined, 7)
  const top = at(1)
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.7 + vary(x, y, 95) * 6
    made.shape(lump(), [top[0] + Math.cos(angle) * 0.14, top[1] - 0.13 - (i % 2) * 0.06, top[2] + Math.sin(angle) * 0.14], [0.2, 0.22, 0.2], nut)
  }
  palmFronds(made, [top[0], top[1] + 0.02, top[2]], 9, 1.1, vary(x, y, 94))
  return group(made.mesh(true))
}

// A young palm, planted from a coconut on sand, as it grows (`look` 0 to GROWTH_LOOKS - 1): first the coconut half in
// the sand with a shoot of two leaves out of it; then a short trunk with a few small fronds; then nearly a palm.
export function youngPalm(look: number): THREE.Group {
  const stage = Math.max(0, Math.min(2, look))
  const made = new PaintedModel()
  if (stage === 0) {
    made.shape(lump(), [0.04, 0.05, 0], [0.24, 0.2, 0.22], nut)
    palmFronds(made, [0.02, 0.12, 0], 3, 0.32, 0.3)
    return group(made.mesh(true))
  }
  const tall = stage === 1 ? 0.3 : 0.65
  made.stick([0, 0, 0], [0.03, tall, 0], 0.12 + stage * 0.03, palmBark, undefined, 7)
  palmFronds(made, [0.03, tall + 0.02, 0], stage === 1 ? 5 : 7, stage === 1 ? 0.45 : 0.7, 0.6)
  return group(made.mesh(true))
}
