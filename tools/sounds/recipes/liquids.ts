import { band, bubble, bubbles, creak, hiss, hump, line, low, mix, rush, shape, thump, type Rand, type Wave } from '../dsp.ts'
import { sound } from '../recipe.ts'

// Water moved: a soft rush, with a few small bubbles in it (kept well under it: on their own they are a cartoon).
const slosh = (r: Rand, seconds: number, from: number, to: number, early: number): Wave =>
  mix(
    [shape(band(rush(r, seconds), line([0, r.vary(from)], [seconds, to]), 0.7), hump(seconds, early, 1.4)), 0, 1],
    [bubbles(r, seconds * 0.7, () => 70, hump(seconds * 0.7, 0.4, 1), 600, 1800), seconds * 0.15, 0.1],
  )

export const liquids = {
  // A bucket dipped, and one tipped out.
  'bucket/fill': sound(-35, 3, (r) => low(slosh(r, 0.3, 700, 1200, 0.35), 3000)),
  'bucket/pour': sound(-35, 3, (r) => low(slosh(r, 0.36, 1500, 800, 0.25), 3600)),
  // Honey: slow and heavy, with no splash.
  'bucket/thick': sound(-37, 2, (r) => low(mix([shape(band(rush(r, 0.35), 330, 1), hump(0.35, 0.4)), 0, 1.4], [thump(140, 100, 0.1), 0.06, 0.3]), 900)),
  // A cow milked: two squirts into the pail.
  'bucket/milk': sound(-39, 3, (r) => {
    const squirt = (): Wave => shape(band(hiss(r, 0.1), r.vary(2300), 1.1), hump(0.1, 0.35, 1.3))
    return low(mix([squirt()], [squirt(), r.range(0.17, 0.2), 0.8]), 4500)
  }),
  // Molten metal poured into a mold: thick, with a little hiss.
  'pour/metal': sound(-35, 2, (r) =>
    mix([shape(low(rush(r, 0.5), 520), hump(0.5, 0.35)), 0, 1.4], [shape(band(hiss(r, 0.5), 3000, 0.8), hump(0.5, 0.3)), 0.02, 0.08]),
  ),
  // Drinking something down: two swallows.
  drink: sound(-37, 3, (r) => {
    const gulp = (pitch: number): Wave => low(mix([thump(pitch * 1.5, pitch, 0.07), 0, 0.8], [shape(band(rush(r, 0.06), 700, 1), hump(0.06)), 0, 0.8]), 1100)
    return mix([gulp(r.vary(150))], [gulp(r.vary(135)), r.range(0.19, 0.22), 0.8])
  }),
}

export const fishing = {
  // The rod bent nearly to breaking: one small creak (played over and over, faster as the line nears snapping).
  'fish/creak': sound(-41, 4, (r) => {
    const from = r.range(260, 330)
    return low(creak(r, 0.11, line([0, from], [0.11, from * 1.2]), hump(0.11, 0.5, 1.4)), 2400)
  }),
  // A fish taking the bobber under.
  'fish/splash': sound(-33, 3, (r) => mix([bubble(r.vary(420), 0.5), 0, 0.3], [slosh(r, 0.24, 1500, 800, 0.2), 0.01, 1])),
}
