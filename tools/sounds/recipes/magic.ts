import { WARP_LIGHT_LEVELS, WARP_SECONDS, warpLightAt } from '@factory/shared'
import { band, bubbles, hiss, hump, knock, line, low, mix, note, room, rush, shape, strike, thump, type Curve, type Rand, type Wave } from '../dsp.ts'
import { sound } from '../recipe.ts'

// A soft chord: each note doubled a hair out of tune, so it moves.
const chord = (seconds: number, pitches: readonly number[], glide: Curve, level: Curve): Wave =>
  mix(...pitches.flatMap((pitch, i) => [0.9985, 1.0015].map((off) => [note(seconds, (t) => pitch * off * glide(t), level), 0, 0.4 / (i + 1)] as const)))

const ice = (r: Rand, count: number, seconds: number): Wave =>
  mix(
    ...Array.from(
      { length: count },
      () => [knock(r, 'glass', r.range(1300, 2800), 0.55, r.range(0.2, 0.4)), seconds * r.next() ** 1.6, r.range(0.3, 1)] as const,
    ),
  )

export const magic = {
  // The frost lich beginning a spell: cold air drawn in, over a chord that rises with it.
  cast: sound(-31, 2, (r) => {
    const level = hump(0.8, 0.7, 1.4)
    return room(
      r,
      mix([chord(0.8, [330, 495], line([0, 0.8], [0.8, 1.2]), level), 0, 0.35], [shape(band(rush(r, 0.8), line([0, 600], [0.8, 1900]), 1), level), 0, 0.9]),
      0.4,
      0.5,
      3000,
    )
  }),
  // A blizzard: one long gust.
  blizzard: sound(-32, 2, (r) => {
    const [a, b] = [r.range(0.5, 0.8), r.range(1.1, 1.7)]
    const wander: Curve = (t) => 520 * (1 + 0.25 * Math.sin(2 * Math.PI * a * t) + 0.15 * Math.sin(2 * Math.PI * b * t))
    return low(shape(band(rush(r, 2.3), wander, 0.9), hump(2.3, 0.35, 1.2)), 3000)
  }),
  // Ice shattering.
  'ice/shatter': sound(-32, 3, (r) => mix([knock(r, 'stone', r.vary(760), 0.8, 0.8), 0, 0.7], [ice(r, 5, 0.18), 0.01, 0.35])),
  // A goblin shaman's hex going up: a low, wavering breath.
  'hex/cast': sound(-34, 2, (r) =>
    mix(
      [shape(band(rush(r, 0.32), line([0, 420], [0.32, 1100]), 1.1), hump(0.32, 0.5)), 0, 1.1],
      [note(0.32, line([0, 170], [0.32, 250]), hump(0.32, 0.5)), 0, 0.15],
    ),
  ),
  // The hex bursting: a wet thump, and its poison hissing off.
  'hex/burst': sound(-28, 3, (r) =>
    mix(
      [thump(130, 60, 0.2), 0, 1],
      [shape(band(hiss(r, 0.45), 1500, 0.7), strike(0.01, 0.45)), 0, 0.3],
      [bubbles(r, 0.3, () => 50, strike(0.01, 0.35), 350, 1000), 0.03, 0.12],
    ),
  ),
  // A waystone gathering itself to send someone off, exactly as long as it takes: a hum climbing, and a soft bell as each
  // of its marks lights.
  'warp/charge': sound(-33, 1, (r) => {
    const swell = (t: number): number => (0.1 + 0.9 * (t / WARP_SECONDS) ** 1.6) * Math.min(1, Math.max(0, (WARP_SECONDS - t) / 0.06))
    const steps = [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5, 3]
    const bells = Array.from({ length: WARP_LIGHT_LEVELS + 1 }, (_, level) => {
      const pitch = 392 * steps[level % steps.length] * 2 ** Math.floor(level / steps.length)
      return [
        shape(
          note(
            0.5,
            () => pitch,
            () => 1,
          ),
          strike(0.004, 0.45),
        ),
        warpLightAt(level) * WARP_SECONDS,
        0.12,
      ] as const
    })
    return mix(
      [chord(WARP_SECONDS, [110, 165, 220], (t) => 2 ** (t / WARP_SECONDS), swell), 0, 0.4],
      [
        shape(
          band(rush(r, WARP_SECONDS), (t) => 300 + 300 * t, 1),
          swell,
        ),
        0,
        0.7,
      ],
      ...bells,
    )
  }),
  // Arriving: a rush of air, and a chord fading in it.
  'warp/arrive': sound(-30, 1, (r) =>
    room(
      r,
      mix(
        [shape(band(rush(r, 0.4), line([0, 1600], [0.4, 420]), 0.8), strike(0.01, 0.4)), 0, 1.1],
        [chord(0.9, [392, 588, 784], () => 1, strike(0.02, 0.9)), 0, 0.35],
      ),
      0.35,
      0.5,
      3000,
    ),
  ),
}
