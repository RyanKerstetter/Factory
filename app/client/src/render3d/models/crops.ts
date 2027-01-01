import * as THREE from 'three'
import { hashInts, tiledChance } from '@factory/shared'
import { Canvas, mottled, RAMPS, tone, type Ramp } from '../brushes.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { painting, PaintedModel, partOf, type Painting } from '../painted.ts'
import { blade, stalk } from './foliage.ts'
import { group, vary } from './parts.ts'

// The crops, and the sunflowers and frostgrass that grow wild, painted as the ground is: each a picture stood up on its
// foot and leaning back to face the view (a card: see painted.ts). A crop is a row of plants along each of its plot's
// ridges, one card a row, each row one of a few looks of it, so a field does not repeat. Each is painted after its icon
// (icons/food/crops, icons/food/sunflower.png).

// Where the ridges of a garden plot are across it (tiles from its middle), which crops stand on, and how high: see
// `plot` in homestead.ts.
export const PLOT_RIDGES = [-5 / 16, 0, 5 / 16]
const RIDGE_HIGH = 0.09

// How many stages a crop is drawn at as it grows (see cropStage in game/buildings/building-views.ts), the last of them
// only once it is ready.
export const CROP_GROWTH_STAGES = 6
// How many looks there are of a row at each stage.
const LOOKS = 4

// The pictures of a row of a crop at each stage, all its looks side by side: `draw` one a tile wide, its foot along the
// picture's bottom.
type Rows = ReadonlyArray<{ show: Painting; high: number }>
const rowsOf = (highs: readonly number[], draw: (on: Canvas, stage: number, look: number, high: number) => void): Rows =>
  highs.map((high, stage) => ({
    high,
    show: painting(TILE * LOOKS, high, (on) => {
      for (let look = 0; look < LOOKS; look++) {
        const one = new Canvas(TILE, high)
        draw(one, stage, look, high)
        one.pixels.forEach((color, k) => color && on.set(look * TILE + (k % TILE), Math.floor(k / TILE), color))
      }
    }),
  }))

// Wheat: shoots; then more of them and taller; then green heads; and at last a stand of heavy golden ones.
const WHEAT = { stalks: [5, 6, 7, 8, 8, 8], high: [2, 3, 5, 7, 8, 8] } as const
const EAR = ['.w.', 'whd', 'whd', 'hhd', '.d.']
const wheat = rowsOf([3, 5, 7, 9, 12, 13], (on, stage, look, high) => {
  const ripe = stage === CROP_GROWTH_STAGES - 1
  const stalk: Ramp = ripe ? RAMPS.wheat : stage === 4 ? RAMPS.flax : RAMPS.blade
  const [count, tall] = [WHEAT.stalks[stage], WHEAT.high[stage]]
  for (let n = 0; n < count; n++) {
    // (Every other one first, so the rest stand in front of those.)
    const k = ((n * 2) % count) + (n * 2 >= count && count % 2 === 0 ? 1 : 0)
    const x = 1 + Math.round((k * 13) / (count - 1))
    const own = Math.floor(tiledChance(k, look, 1701 + stage) * 3) - 1
    const up = Math.max(2, tall + own)
    blade(on, x, high - 1, up, (tiledChance(k, look, 1711) - 0.5) * 2, stalk, ripe ? 4 : 6, ripe ? 1 : 2)
    if (stage >= 1 && stage <= 3) blade(on, x, high - 1, Math.ceil(up * 0.6), k % 2 ? 2 : -2, RAMPS.blade, 5, 1)
    if (stage < 4) continue
    const colors = ripe ? RAMPS.wheat : RAMPS.flax
    on.stamp(Math.max(0, Math.min(TILE - 3, x - 1)), Math.max(0, high - up - 4), EAR, { w: tone(colors, 7), h: tone(colors, 5), d: tone(colors, 2) })
  }
})

// Flax: slender stems with narrow leaves up them, taller at each stage; budding; and at last in sky blue flower.
const FLAX = { stems: [5, 6, 7, 7, 8, 8], high: [2, 3, 5, 6, 8, 9] } as const
const flax = rowsOf([3, 4, 6, 8, 10, 12], (on, stage, look, high) => {
  const [count, tall] = [FLAX.stems[stage], FLAX.high[stage]]
  const { flax: green, bloom } = RAMPS
  for (let n = 0; n < count; n++) {
    const k = (n * 3) % count
    const x = 1 + Math.round((k * 13) / (count - 1))
    const up = Math.max(2, tall + Math.floor(tiledChance(k, look, 1721 + stage) * 3) - 1)
    const bend = (tiledChance(k, look, 1731) - 0.5) * 2.4
    blade(on, x, high - 1, up, bend, green, 5, 2)
    // (A leaf or two up it, not level with the next one's.)
    for (let leaf = 1 + (k % 3); leaf < up - 2; leaf += 4) on.set(x + (k % 2 ? 1 : -1), high - 1 - leaf, tone(green, 3 + (leaf >> 2)))
    const [tx, ty] = [Math.round(x + bend), high - up]
    if (stage === 4) on.stamp(tx, ty - 1, ['b', 'g'], { b: tone(bloom, 4), g: tone(green, 6) })
    if (stage === 5)
      on.stamp(Math.max(0, Math.min(TILE - 3, tx - 1)), Math.max(0, ty - 1), k % 2 ? ['.l.', 'lyb', '.d.'] : ['lb.', 'byb', '.bd'], {
        l: tone(bloom, 6),
        b: tone(bloom, 4),
        d: tone(bloom, 2),
        y: tone(RAMPS.wheat, 7),
      })
  }
})

// Frostgrass, as in its icon: a few short blue leaves, and out of them a pale stalk that curls over at its top as it
// grows into a big plume of frost hanging from the curl.
const FROST = [
  ['...t.t...', '..TtT....', '...dsd...'],
  ['..t...t..', '..Tt..T..', '...TtTs..', '...dsd...'],
  ['...iit...', '..iI.tT..', '..i..tT..', '.t...T.t.', '..Tt.TTs.', '...dsdd..'],
  ['...wWi...', '..wWIit..', '.WIi.tT..', '..i..tT..', '.t...tT.t', '..Tt.T.T.', '..sTTsTs.', '...dsdd..'],
  ['...wwWi..', '.wwWIWIi.', '.WIIiiIt.', '.IiI.itT.', '..i...tT.', '.t....tT.', '..Tt..T.t', '..sTt.TTs', '...dsdsd.'],
  ['..wwwWi..', 'wwWIWWIi.', 'wWIWIiWIt', 'WIWi.iIIt', 'WiI...itT', 'I.i...tT.', '.i....tT.', 't.....tT.', 'Tt.t..T.t', '.sTsT.TTs', '..dsdsdd.'],
] as const
const frostInks = {
  w: tone(RAMPS.frost, 7),
  W: tone(RAMPS.frost, 6),
  I: tone(RAMPS.frost, 5),
  i: tone(RAMPS.frost, 4),
  t: tone(RAMPS.frost, 4),
  T: tone(RAMPS.frost, 2),
  s: tone(RAMPS.frost, 2),
  d: tone(RAMPS.frost, 0),
}
// One plant, its foot on the row `foot`; its stalk `taller` pixels longer than it is drawn; turned the other way or not.
function plume(on: Canvas, stage: number, x: number, foot: number, taller: number, turned: boolean): void {
  const rows = FROST[stage] as readonly string[]
  // (Where its stalk is plain, over its leaves.)
  const stem = Math.max(0, rows.length - 4)
  const grown = stage < 2 ? rows : [...rows.slice(0, stem), ...Array.from({ length: taller }, () => '......tT.'), ...rows.slice(stem)]
  on.stamp(x, foot - grown.length + 1, turned ? grown.map((row) => [...row].reverse().join('')) : grown, frostInks)
}
const frostgrassRows = rowsOf([3, 5, 7, 9, 10, 12], (on, stage, look, high) => {
  // (Two of them in some rows, one between those in the others: see `crop`.)
  for (const [k, x] of (look % 2 ? [4] : [0, 7]).entries()) plume(on, stage, x, high - 1, stage > 1 ? Math.floor(tiledChance(k, look, 1741) * 2) : 0, false)
})

// Each row is a different look from the next, and from the same one of the plots beside it.
const rowsOfCrop: Readonly<Record<string, Rows>> = { wheat, flax, frostgrass: frostgrassRows }
// A crop in its plot at a stage of its growth.
export function crop(stage: number, kind = 'wheat', x = 0, y = 0): THREE.Group {
  const at = Math.max(0, Math.min(CROP_GROWTH_STAGES - 1, stage))
  const made = new PaintedModel()
  if (kind === 'sunflower') {
    const { show, wide, high } = sunflowerStages[at]
    return group(made.card([0, RIDGE_HIGH, 0.1], wide, high, { show, fit: true }).mesh(true))
  }
  const { show, high } = (rowsOfCrop[kind] ?? wheat)[at]
  PLOT_RIDGES.forEach((z, row) => {
    // (An even look and an odd one in turn, row after row.)
    const own = y * 3 + row
    const look = (hashInts(x, own, 1751) % (LOOKS / 2)) * 2 + (own & 1)
    made.card([0, RIDGE_HIGH, z], TILE, high, { show: partOf(show, look * TILE, 0, TILE, high), fit: true })
  })
  return group(made.mesh(true))
}

// ---- sunflowers

// Its head, facing the view: a dark middle in rings of seeds, and two rings of petals round it.
const HEAD = 11
function sunflowerHead(on: Canvas, left: number, top: number): void {
  const { wheat: gold, bark, honey, bush } = RAMPS
  const middle = (HEAD - 1) / 2
  for (let y = 0; y < HEAD; y++) {
    for (let x = 0; x < HEAD; x++) {
      const [dx, dy] = [x - middle, y - middle]
      const far = Math.hypot(dx, dy)
      const petal = Math.cos(Math.atan2(dy, dx) * 10 + 0.6)
      const lit = dx + dy < 0 ? 1 : 0
      if (far > 5.6 || (far > 4.3 && petal < -0.15)) continue
      const color =
        far > 2.9
          ? tone(gold, petal > 0 ? 5 + lit + (far > 4.3 ? 0 : 1) : 3 + lit)
          : far > 1.9
            ? tone(bark, 1 + (((x + y) & 1) as number))
            : far > 0.9
              ? tone(honey, 1 + lit)
              : tone(bush, 4)
      on.set(left + x, top + y, color)
    }
  }
}
const LEAF_LEFT = ['.ll...', 'llmm..', 'lmmmd.', '.ddddm']
const LEAF_RIGHT = LEAF_LEFT.map((row) => [...row].reverse().join(''))
const leafInks = { l: tone(RAMPS.blade, 5), m: tone(RAMPS.blade, 3), d: tone(RAMPS.blade, 1) }
// A sunflower `stem` pixels tall to its head, with leaves up it this many pixels over its foot (every other one to the
// other side); topped by `top`.
type Plant = { wide: number; high: number; stem: number; leaves: readonly number[]; top: 'leaf' | 'bud' | 'flower'; bend?: number }
function drawSunflower(on: Canvas, { wide, high, stem, leaves, top, bend = 0 }: Plant): void {
  const { blade: green } = RAMPS
  const x = wide >> 1
  for (let up = 0; up < stem; up++) {
    const at = x + Math.round(bend * (up / stem) ** 2)
    on.set(at, high - 1 - up, tone(green, 4 + Math.min(0, mottled(up * 5, wide))))
    if (stem > 6) on.set(at + 1, high - 1 - up, tone(green, 1))
  }
  leaves.forEach((up, k) => (k % 2 ? on.stamp(x + 1, high - up - 4, LEAF_RIGHT, leafInks) : on.stamp(x - 6, high - up - 4, LEAF_LEFT, leafInks)))
  const at = x + Math.round(bend)
  if (top === 'flower') sunflowerHead(on, at - (HEAD >> 1), high - stem - (HEAD >> 1) - 3)
  else if (top === 'bud') on.stamp(at - 2, high - stem - 3, ['.lyl.', 'lymml', 'lmmmd', '.ddd.'], { ...leafInks, y: tone(RAMPS.wheat, 6) })
  else on.stamp(at - 2, high - stem - 1, ['ll.ll', '.lml.'], leafInks)
}
const sunflowerOf = (plant: Plant): { show: Painting; wide: number; high: number } => ({
  show: painting(plant.wide, plant.high, (on) => drawSunflower(on, plant)),
  wide: plant.wide,
  high: plant.high,
})
const grown = (bend: number, stem: number): Plant => ({ wide: 15, high: stem + 9, stem, leaves: [2, 4], top: 'flower', bend })
const sunflowerStages = [
  sunflowerOf({ wide: 5, high: 3, stem: 2, leaves: [], top: 'leaf' }),
  sunflowerOf({ wide: 7, high: 6, stem: 4, leaves: [], top: 'leaf' }),
  sunflowerOf({ wide: 13, high: 9, stem: 7, leaves: [1], top: 'leaf' }),
  sunflowerOf({ wide: 13, high: 11, stem: 9, leaves: [1, 3], top: 'leaf' }),
  sunflowerOf({ wide: 13, high: 14, stem: 10, leaves: [1, 4], top: 'bud' }),
  sunflowerOf(grown(0, 11)),
]
const wildSunflowers = [grown(-1, 11), grown(1, 12), grown(0, 13), grown(1, 10)].map(sunflowerOf)
// A sunflower growing wild, each a little different (how tall, which way it leans).
export function sunflower(x: number, y: number): THREE.Group {
  const { show, wide, high } = wildSunflowers[Math.floor(vary(x, y, 71) * wildSunflowers.length)]
  return group(new PaintedModel().card([(vary(x, y, 70) - 0.5) * 0.2, 0, 0.12], wide, high, { show, fit: true }).mesh(true))
}

// ---- frostgrass growing wild

// A plume of it, as its icon draws it: a slender stalk from `x` up to `high` that bows over to one side (`way`), hung
// from there to its tip with feathery frost, longest in the middle.
function frostPlume(on: Canvas, x: number, foot: number, high: number, reach: number, way: 1 | -1, salt: number): void {
  const { frost } = RAMPS
  const steps = 60
  const arch = Array.from({ length: steps }, (_, k) => {
    const t = k / (steps - 1)
    const turn = t * Math.PI * 0.86
    return [x + way * (1.5 + (reach / 2) * (1 - Math.cos(turn))), high + reach * 0.42 * Math.sin(turn) - t * t * reach * 0.35, t] as const
  })
  for (let up = 0; up <= high; up++) on.set(Math.round(x + way * 1.5 * (up / high) ** 2), foot - up, tone(frost, 2.5 + (up / high) * 3.5))
  // (The frost first, then the stalk's bright back over it.)
  const hung = new Set<number>()
  for (const [ax, up, t] of arch) {
    const px = Math.round(ax)
    if (hung.has(px)) continue
    hung.add(px)
    const long = Math.round(1 + reach * 0.55 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) ** 0.8 + tiledChance(px + 20, salt, 1771) * 2 - 0.8)
    for (let down = 1; down <= long; down++)
      on.set(px - (down > 3 ? way : 0), foot - Math.round(up) + down, tone(frost, 6.4 - (down / long) * 3 - ((px + salt) & 1)))
  }
  for (const [ax, up] of arch) on.set(Math.round(ax), foot - Math.round(up), tone(frost, 7))
}
// At a skeletons' camp: a tuft of thin blue blades, and two or three plumes bowing out over it, no two the same height.
const [WILD_WIDE, WILD_HIGH] = [23, 22]
type WildPlume = readonly [x: number, high: number, reach: number, way: 1 | -1]
const wildFrostgrass = (
  [
    { back: [[12, 14, 11, -1]], front: [[13, 8, 7, 1]] },
    { back: [[9, 14, 11, 1]], front: [[8, 7, 7, -1]] },
    {
      back: [
        [12, 15, 8, -1],
        [13, 11, 8, 1],
      ],
      front: [[10, 6, 6, -1]],
    },
  ] as ReadonlyArray<{ back: readonly WildPlume[]; front: readonly WildPlume[] }>
).map(({ back, front }, k) => {
  const layer = (plumes: readonly WildPlume[], near: number): Painting =>
    painting(WILD_WIDE, WILD_HIGH, (on) => {
      const foot = WILD_HIGH - 1
      const blades = (count: number, tall: number, salt: number): void => {
        for (let b = 0; b < count; b++) {
          const from = (b % 2 ? 1 : -1) * (1 - b / (count - 1)) * 0.5
          const high = Math.round(tall * (1 - Math.abs(from) * 0.6) + tiledChance(b, k, salt) * 2)
          const own = [0, 1.2, -0.5][b % 3]
          stalk(on, 11 + from * 8, foot - Math.round(Math.abs(from) * 3), high, from * 0.9 * high, RAMPS.frost, 0.2 + near + own, 3.6 + near + own)
        }
      }
      if (!near) blades(6, 8, 1772)
      plumes.forEach(([x, high, reach, way], n) => frostPlume(on, x, foot, high, reach, way, k * 3 + n + near * 7))
      if (near) blades(7, 5, 1773)
    })
  return { back: layer(back, 0), front: layer(front, 1) }
})
export function frostgrass(x: number, y: number): THREE.Group {
  const { back, front } = wildFrostgrass[Math.floor(vary(x, y, 101) * wildFrostgrass.length)]
  const at = (vary(x, y, 102) - 0.5) * 0.15
  const made = new PaintedModel()
    .card([at, 0, 0.02], WILD_WIDE, WILD_HIGH, { show: back, fit: true })
    .card([at, 0, 0.17], WILD_WIDE, WILD_HIGH, { show: front, fit: true })
  return group(made.mesh(true))
}
