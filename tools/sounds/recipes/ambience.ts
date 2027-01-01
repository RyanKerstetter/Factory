import { band, grains, knock, low, mix, rush, shape, silence, type Curve, type Wave } from '../dsp.ts'
import { loop } from '../recipe.ts'

// What goes on and on in the background, each round and round with no seam: quiet, and with nothing in it that stands out,
// for that would be heard again every time round.

// Slow swells: `count` of them in `seconds`, coming round to where they began.
const swell =
  (seconds: number, count: number, turn = 0): Curve =>
  (t) =>
    0.5 - 0.5 * Math.cos(2 * Math.PI * ((count * t) / seconds + turn))

// A wave running up a beach and drawing back: quick up, slow down.
const surf =
  (every: number, offset: number): Curve =>
  (t) => {
    const along = (((t + offset) % every) + every) % every
    const up = every * 0.3
    return (along < up ? Math.sin(((along / up) * Math.PI) / 2) : Math.cos((((along - up) / (every - up)) * Math.PI) / 2)) ** 2
  }

export const ambience = {
  // A fire: all crackle. Fine spitting that comes in flurries, snaps over it at no set beat, a pop of the wood here and
  // there, and only the least steady breath under them (one that swells is a wave on a beach).
  'loop/fire': loop(-38, 14, (r, seconds) => {
    const flurries = Array.from({ length: 24 }, () => r.next() ** 2)
    const busy: Curve = (t) => 5 + 46 * flurries[Math.floor(t / 0.6) % flurries.length]
    const even: Curve = () => 1
    const pops = Array.from(
      { length: 13 },
      (_, k) => [knock(r, 'wood', r.range(420, 900), 0.8, 0.35), ((k + r.range(0.1, 0.9)) * seconds) / 13, r.range(0.05, 0.16)] as const,
    )
    const fire = mix(
      [low(rush(r, seconds), 220), 0, 0.045],
      [grains(r, seconds, busy, even, 1500, 5200, 0.002, 1.4), 0, 0.7],
      [grains(r, seconds, () => 5, even, 700, 2600, 0.006, 1.6), 0, 1.5],
      ...pops,
    )
    // (None of it far louder than the rest, or that one snap would be what is heard, every time round.)
    const middling = 5 * Math.sqrt(fire.reduce((sum, value) => sum + value * value, 0) / fire.length)
    return fire.map((value) => middling * Math.tanh(value / middling))
  }),
  // A boiler on the boil: a low simmer and a breath of steam.
  'loop/boiler': loop(-42, 6, (r, seconds) => {
    const air = rush(r, seconds)
    return mix([shape(band(air, 300, 0.8), (t) => 0.75 + 0.25 * swell(6, 9)(t)), 0, 1], [band(air, 2400, 0.8), 0, 0.12])
  }),
  // A loom weaving: its shuttle across, and back.
  'loop/loom': loop(-47, 5.6, (r, seconds) => {
    const beats = Array.from({ length: 16 }, (_, i) => i * 0.4)
      .filter((at) => at < seconds)
      .map((at, i) => [knock(r, 'wood', r.vary(i % 2 === 0 ? 330 : 260, 0.03), 0.25, 0.5), at + 0.05, i % 2 === 0 ? 0.8 : 1] as const)
    return low(mix([silence(seconds)], ...beats), 1600).slice(0, Math.round(seconds * 44_100))
  }),
  // The sea on the shore: one wave after another, never two quite together.
  'loop/sea': loop(-40, 21, (r, seconds) => {
    const wave = (every: number, offset: number): Wave => {
      const rise = surf(every, offset)
      return shape(
        band(rush(r, seconds), (t) => 380 + 700 * rise(t), 0.6),
        (t) => 0.12 + 0.88 * rise(t),
      )
    }
    return low(mix([wave(7, 0)], [wave(5.25, 2.1), 0, 0.6]), 3200)
  }),
  // The wind: low, and always changing a little.
  'loop/wind': loop(-42, 20, (r, seconds) => {
    const gusts: Curve = (t) => 0.35 + 0.65 * (0.6 * swell(20, 3)(t) + 0.4 * swell(20, 5, 0.3)(t))
    return low(
      shape(
        band(rush(r, seconds), (t) => 260 + 240 * gusts(t), 0.9),
        gusts,
      ),
      1500,
    )
  }),
}
