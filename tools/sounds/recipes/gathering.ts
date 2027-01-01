import { band, grains, hiss, hump, knock, low, mix, rush, shape, strike, thump, type Rand, type Wave } from '../dsp.ts'
import { sound } from '../recipe.ts'

// Bits of stone dropping and knocking together, the later the quieter.
export const rubble = (r: Rand, count: number, seconds: number, from: number, to: number): Wave =>
  mix(
    ...Array.from({ length: count }, () => {
      const at = seconds * r.next() ** 1.4
      return [knock(r, 'stone', r.range(from, to), 0.7, 0.8), at, (1 - (0.8 * at) / seconds) * r.range(0.3, 1)] as const
    }),
  )

// Leaves shaken: a rush of them, dying away.
const leaves = (r: Rand, seconds: number): Wave =>
  low(
    mix(
      [grains(r, seconds, () => 750, strike(0.01, seconds * 1.2), 1100, 3600, 0.006, 1.6), 0, 1],
      [shape(band(rush(r, seconds), r.vary(1700), 0.8), strike(0.012, seconds)), 0, 0.5],
    ),
    4200,
  )

export const gathering = {
  // A blow on a trunk: a hollow knock with the weight of the tree behind it.
  'punch/wood': sound(-27, 4, (r) => mix([thump(r.vary(115), 72, 0.11), 0, 0.7], [knock(r, 'wood', r.vary(172, 0.08), 0.6, 0.8), 0, 0.9])),
  'punch/leaves': sound(-34, 4, (r) => leaves(r, 0.15)),
  // A pick on rock: a hard, short crack, and a chip or two.
  'punch/stone': sound(-29, 4, (r) =>
    mix([knock(r, 'stone', r.vary(620), 0.85, 0.9), 0, 0.8], [thump(150, 95, 0.06), 0, 0.5], [rubble(r, 2, 0.1, 1100, 2200), 0.03, 0.12]),
  ),
  // A blow on an anvil or a pipe: a clang, held short by its own weight.
  'punch/metal': sound(-31, 3, (r) => mix([knock(r, 'metal', r.vary(430), 0.65, 0.25), 0, 0.8], [thump(140, 90, 0.07), 0, 0.6])),
  // A tree coming down: its trunk cracks, and it lands.
  'break/tree': sound(-24, 3, (r) => {
    const fall = shape(
      band(rush(r, 0.5), (t) => 700 + 1200 * t, 0.7),
      hump(0.5, 0.75),
    )
    return mix(
      [knock(r, 'wood', r.vary(260), 0.9, 0.8), 0, 0.7],
      [fall, 0.05, 0.6],
      [thump(82, 42, 0.38), 0.4, 1],
      [shape(low(hiss(r, 0.25), 260), strike(0.004, 0.24)), 0.4, 1.1],
      [leaves(r, 0.3), 0.4, 0.35],
    )
  }),
  'break/bush': sound(-32, 3, (r) => mix([leaves(r, 0.28)], [knock(r, 'wood', r.range(420, 700), 0.9, 0.5), 0.02, 0.15])),
  // A rock breaking up: one crack through it, then a few pieces dropping.
  'break/rock': sound(-26, 3, (r) =>
    mix([knock(r, 'stone', r.vary(330), 0.85, 1.3), 0, 1], [thump(120, 56, 0.2), 0, 0.8], [rubble(r, 7, 0.36, 480, 1600), 0.06, 0.35]),
  ),
  // Something pressed into the ground: a pat of earth.
  plant: sound(-34, 3, (r) =>
    mix([shape(low(hiss(r, 0.09), r.vary(420)), strike(0.004, 0.08)), 0, 1.4], [grains(r, 0.06, () => 260, hump(0.06, 0.2), 450, 1600, 0.004), 0, 0.6]),
  ),
}
