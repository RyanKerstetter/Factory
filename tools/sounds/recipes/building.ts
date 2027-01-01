import { band, bubbles, creak, grains, hiss, hump, knock, line, low, mix, rush, shape, thump, strike } from '../dsp.ts'
import { sound } from '../recipe.ts'

export const building = {
  // A door swinging open: a soft tap of its latch, and its hinge giving one small squeak.
  'door/open': sound(-38, 4, (r) => {
    const seconds = r.range(0.13, 0.18)
    const from = r.range(300, 380)
    const hinge = creak(r, seconds, line([0, from], [seconds, from * r.range(1.25, 1.45)]), hump(seconds, 0.45, 1.5))
    return low(mix([knock(r, 'wood', r.vary(300), 0.4, 0.5), 0, 0.8], [hinge, 0.03, 0.45]), 2800)
  }),
  // A door shutting: a soft thud into its frame.
  'door/close': sound(-33, 4, (r) => low(mix([thump(r.vary(98), 66, 0.1), 0, 0.8], [knock(r, 'wood', r.vary(150, 0.08), 0.3, 0.8), 0, 0.8]), 1800)),
  // Something set down, by what it is made of.
  'place/wood': sound(-32, 4, (r) => mix([thump(120, 82, 0.08), 0, 0.6], [knock(r, 'wood', r.vary(200), 0.35, 0.8), 0, 0.8])),
  'place/stone': sound(-31, 4, (r) =>
    mix(
      [thump(105, 68, 0.1), 0, 0.9],
      [knock(r, 'stone', r.vary(300), 0.4, 1), 0, 0.7],
      [grains(r, 0.08, () => 200, hump(0.08, 0.3), 700, 2200, 0.004), 0.01, 0.4],
    ),
  ),
  'place/metal': sound(-32, 3, (r) => mix([thump(110, 76, 0.1), 0, 0.9], [knock(r, 'metal', r.vary(360), 0.45, 0.2), 0, 0.5])),
  // Cloth, straw or hide spread out.
  'place/soft': sound(-37, 3, (r) => low(shape(band(rush(r, 0.16), r.vary(1000), 0.7), hump(0.16, 0.25)), 2600)),
  // A boat pushed out onto the water.
  // Farmland: a spadeful of earth turned over.
  'place/soil': sound(-33, 3, (r) =>
    low(mix([grains(r, 0.16, () => 560, hump(0.16, 0.3), 380, 1800, 0.006, 1.8), 0, 1], [shape(low(hiss(r, 0.1), 330), strike(0.006, 0.09)), 0.02, 1.2]), 3000),
  ),
  'place/boat': sound(-31, 2, (r) =>
    mix(
      [thump(95, 60, 0.14), 0, 0.7],
      [shape(band(rush(r, 0.4), line([0, 1100], [0.4, 600]), 0.6), hump(0.4, 0.15, 1.5)), 0, 1.3],
      [bubbles(r, 0.25, () => 60, hump(0.25, 0.3, 1), 500, 1500), 0.06, 0.12],
    ),
  ),
  // A wrench on a pipe: one short clink.
  wrench: sound(-37, 3, (r) => low(knock(r, 'metal', r.vary(780), 0.5, 0.12), 4000)),
  // A trap's catch let go, and its spikes shooting up.
  'trap/click': sound(-35, 2, (r) => knock(r, 'stone', r.vary(900), 0.9, 0.8)),
  'trap/spikes': sound(-28, 3, (r) =>
    mix(
      [
        shape(
          band(hiss(r, 0.08), (t) => 1700 + 18_000 * t, 1.4),
          hump(0.08, 0.7),
        ),
        0,
        0.4,
      ],
      [knock(r, 'metal', r.vary(900), 0.8, 0.3), 0.055, 0.7],
    ),
  ),
}
