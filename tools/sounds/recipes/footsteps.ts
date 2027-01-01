import { band, grains, hiss, hump, knock, low, mix, rush, shape, strike, thump, type Rand, type Wave } from '../dsp.ts'
import { sound } from '../recipe.ts'

// A foot coming down: the heel, then the rest of it. What it comes down on is the crunch or the tap over it; under them
// all is the soft weight of the step.
const weight = (r: Rand, seconds = 0.07): Wave => shape(low(hiss(r, seconds), r.vary(210)), strike(0.004, seconds))
const roll = (r: Rand): number => r.range(0.055, 0.085)
// A sole meeting something hard: a dull pat with no note in it (a note on every step is a beep).
const pat = (r: Rand, pitch: number, seconds: number): Wave => shape(low(hiss(r, seconds), r.vary(pitch, 0.15), 0.6), strike(0.002, seconds))

export const footsteps = {
  // A crunch of short clicks in the middle of the range (longer or brighter ones sound like hiss).
  'step/grass': sound(-37, 5, (r) => {
    const crunch = (seconds: number): Wave => grains(r, seconds, () => 420, hump(seconds, 0.25), 650, 2500, 0.004)
    return low(mix([weight(r), 0, 1.1], [crunch(0.06), 0, 1.5], [crunch(0.06), roll(r), 1]), 3200)
  }),
  // A soft shuffle: far finer than grass, pushed out from under the foot.
  'step/sand': sound(-39, 5, (r) => {
    const shuffle = (seconds: number): Wave => grains(r, seconds, () => 2200, hump(seconds, 0.35), 900, 3000, 0.0025, 1.6)
    return low(mix([weight(r, 0.06), 0, 0.9], [shuffle(0.08), 0, 0.7], [shuffle(0.09), roll(r), 0.5]), 3000)
  }),
  // A muffled crunch, lower and slower than grass: the snow packing down.
  'step/snow': sound(-37, 5, (r) => low(mix([weight(r, 0.09), 0, 0.5], [grains(r, 0.15, () => 380, hump(0.15, 0.35), 330, 1300, 0.009, 2), 0, 1.3]), 1800)),
  // A sole on rock: a dull pat of the heel and a softer one of the toe.
  'step/stone': sound(-39, 5, (r) => mix([weight(r, 0.045), 0, 0.8], [pat(r, 1100, 0.035), 0, 0.5], [pat(r, 1500, 0.025), roll(r), 0.22])),
  // The crypt's frozen flagstones: the same, softer still, with a little frost under it.
  'step/ice': sound(-40, 5, (r) =>
    low(mix([weight(r, 0.045), 0, 0.8], [pat(r, 900, 0.035), 0, 0.45], [grains(r, 0.08, () => 350, hump(0.08, 0.4), 800, 2200, 0.003), 0.03, 0.45]), 2200),
  ),
  // Boards: a soft, hollow knock with the space under them in it.
  'step/wood': sound(-36, 5, (r) =>
    low(mix([thump(105, 78, 0.08), 0, 0.5], [knock(r, 'wood', r.vary(165), 0.2, 0.8), 0, 0.7], [knock(r, 'wood', r.vary(205), 0.2, 0.6), roll(r), 0.25]), 1800),
  ),
  // Pushing through a bush: deep, slow and quiet, leaves dragging past.
  rustle: sound(-41, 4, (r) => {
    const seconds = r.range(0.35, 0.5)
    return low(
      mix(
        [shape(band(rush(r, seconds), r.vary(1000, 0.15), 0.8), hump(seconds, 0.4)), 0, 0.6],
        [grains(r, seconds, () => 200, hump(seconds, 0.45), 500, 1800, 0.009, 1.6), 0, 0.8],
      ),
      2200,
    )
  }),
}
