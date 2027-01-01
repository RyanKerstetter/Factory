import { band, bubble, grains, hiss, hump, knock, low, mix, note, push, ring, rush, shape, thump, type Rand, type Wave } from '../dsp.ts'
import { sound } from '../recipe.ts'

// A wooden bar struck with something soft: a round, warm note, for what the player should hear as good news.
const bar = (pitch: number, fall = 0.3): Wave =>
  ring(
    push(0.0014),
    [
      [pitch, 1, fall],
      [pitch * 3.98, 0.2, fall * 0.2],
    ],
    fall * 1.1,
  )
const work = (r: Rand): Wave => knock(r, 'wood', r.vary(340), 0.5, 0.5)
const [E5, A5, C6] = [659.3, 880, 1108.7]

export const items = {
  // Something new in the pack: a small, soft pop.
  pickup: sound(-37, 3, (r) => low(mix([bubble(r.vary(520, 0.06), 0.8), 0, 0.6], [shape(band(rush(r, 0.05), 900, 0.8), hump(0.05, 0.3)), 0, 0.6]), 2600)),
  // Something moved from one slot to another.
  move: sound(-43, 4, (r) => low(knock(r, 'wood', r.vary(480), 0.35, 0.4), 2600)),
  // Two bites.
  eat: sound(-37, 3, (r) => {
    const bite = (): Wave =>
      low(
        grains(r, 0.07, () => 560, hump(0.07, 0.25), 500, 2200, 0.006, 1.8),
        3000,
      )
    return mix([bite()], [bite(), r.range(0.15, 0.18), 0.75])
  }),
  // A bandage wound round.
  bandage: sound(-39, 2, (r) => low(shape(band(rush(r, 0.22), r.vary(1200), 0.8), hump(0.22, 0.45)), 3000)),
  // Settling down to sleep: the covers drawn up, over a low note.
  sleep: sound(-36, 1, (r) =>
    mix([low(shape(band(rush(r, 0.35), 750, 0.7), hump(0.35, 0.35)), 1600), 0, 0.8], [note(0.8, () => 196, hump(0.8, 0.3, 1.6)), 0.1, 0.25]),
  ),
  // An ingot knocked out of its mold.
  ingot: sound(-35, 2, (r) => low(knock(r, 'metal', r.vary(1000), 0.6, 0.35), 5000)),
}

export const crafting = {
  // One thing made, some, or all there is stuff for: a note for each.
  'craft/one': sound(-36, 3, (r) => mix([work(r), 0, 0.7], [bar(E5), 0.05, 0.4])),
  'craft/some': sound(-36, 3, (r) => mix([work(r), 0, 0.7], [bar(E5), 0.05, 0.35], [bar(A5), 0.12, 0.35])),
  'craft/all': sound(-36, 3, (r) => mix([work(r), 0, 0.7], [bar(E5), 0.05, 0.35], [bar(A5), 0.12, 0.35], [bar(C6), 0.19, 0.35])),
  // It cannot be done: two dull knocks, the second lower.
  'craft/fail': sound(-39, 2, (r) =>
    low(mix([thump(190, 170, 0.06), 0, 0.7], [thump(145, 128, 0.07), 0.09, 0.8], [shape(low(hiss(r, 0.03), 500), hump(0.03)), 0, 0.3]), 900),
  ),
}
