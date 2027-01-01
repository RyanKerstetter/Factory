import { band, grains, hump, knock, line, low, mix, note, rush, shape, strike, thump, voice, type Cry, type Mouth, type Rand, type Wave } from '../dsp.ts'
import { sound } from '../recipe.ts'
import { rubble } from './gathering.ts'

// Bones knocking together: `count` of them over `seconds`.
const bones = (r: Rand, count: number, seconds: number, from = 480, to = 1100): Wave =>
  low(
    mix(
      ...Array.from(
        { length: count },
        (_, i) => [knock(r, 'bone', r.range(from, to), 0.5, 0.7), Math.max(0, (seconds * (i + r.range(-0.3, 0.3))) / count), r.range(0.5, 1)] as const,
      ),
    ),
    3500,
  )

// A mouth's three loudest pitches, each `width` of itself wide.
const mouth = (a: number, b: number, c: number, levels = [1, 0.5, 0.12], width = 0.22): Mouth => [
  [a, a * width + 50, levels[0]],
  [b, b * width, levels[1]],
  [c, c * width, levels[2]],
]
// One short cry: its note up and then down (each a share of `pitch`), through one mouth.
const cry = (r: Rand, seconds: number, pitch: number, [from, top, to]: readonly [number, number, number], mouths: Mouth[], more: Partial<Cry> = {}): Wave => {
  const middle = r.vary(pitch, 0.08)
  return voice(r, {
    seconds,
    pitch: line([0, middle * from], [seconds * 0.25, middle * top], [seconds, middle * to]),
    level: hump(seconds, 0.3, 1.4),
    mouths,
    soft: 0.8,
    breath: 0.25,
    rough: 0.08,
    shaky: 0.25,
    ...more,
  })
}

// What each creature cries when it is hurt.
export const creatures = {
  'animal/cow': sound(-31, 3, (r) =>
    cry(r, 0.42, 138, [0.9, 1.15, 0.75], [mouth(280, 800, 2200, [1, 0.15, 0.02]), mouth(520, 930, 2300), mouth(320, 760, 2200, [1, 0.2, 0.02])]),
  ),
  'animal/chicken': sound(-35, 4, (r) => cry(r, 0.13, 640, [1, 1.5, 0.95], [mouth(1300, 2400, 3800, [1, 0.5, 0.15], 0.35)], { rough: 0.15 })),
  'animal/deer': sound(-33, 3, (r) => cry(r, 0.22, 420, [0.95, 1.12, 0.85], [mouth(720, 1650, 2800)])),
  'animal/wolf': sound(-32, 3, (r) => cry(r, 0.18, 560, [1, 1.45, 0.8], [mouth(780, 1450, 2800), mouth(620, 1200, 2600)], { soft: 1 })),
  // A hollow knock on its shell.
  'animal/scarab': sound(-33, 3, (r) => knock(r, 'bone', r.vary(430), 0.5, 0.9)),
  // Its shell closing, and it going over the ground.
  'animal/curl': sound(-39, 2, (r) => mix([knock(r, 'bone', r.vary(620), 0.4, 0.6), 0, 0.6], [knock(r, 'bone', r.vary(480), 0.4, 0.7), 0.09, 0.8])),
  'animal/roll': sound(-36, 2, (r) => shape(low(rush(r, 0.5), 420), hump(0.5, 0.35, 1.2))),
  'animal/goblin': sound(-33, 4, (r) => cry(r, 0.18, 290, [1, 1.4, 0.85], [mouth(500, 1900, 2900), mouth(780, 1500, 2800)], { rough: 0.2 })),
  // An old goblin: lower and slower.
  'animal/shaman': sound(-33, 3, (r) => cry(r, 0.26, 205, [1, 1.3, 0.8], [mouth(520, 1600, 2700), mouth(600, 1150, 2600)], { breath: 0.4, rough: 0.2 })),
  // A breathy groan.
  'animal/mummy': sound(-33, 3, (r) =>
    cry(r, 0.42, 112, [1, 1.15, 0.8], [mouth(480, 920, 2300, [1, 0.4, 0.05]), mouth(380, 760, 2200, [1, 0.3, 0.03])], { breath: 0.6, soft: 1 }),
  ),
  'animal/bee': sound(-38, 3, (r) => cry(r, 0.18, 225, [1, 1.15, 0.95], [mouth(420, 1100, 2600, [1, 0.5, 0.15], 0.8)], { breath: 0.1 })),
  'animal/skeleton': sound(-34, 4, (r) => bones(r, 3, 0.12)),
  // The frost lich: a breath more than a voice.
  'animal/lich': sound(-31, 3, (r) => cry(r, 0.45, 165, [1, 1.3, 0.8], [mouth(520, 980, 2500), mouth(400, 780, 2400)], { breath: 0.75, soft: 1 })),
  // A dust whirl struck: a gust, thrown off its turn.
  'animal/dust': sound(-34, 3, (r) => shape(band(rush(r, 0.3), line([0, 1100], [0.3, 450]), 0.9), strike(0.02, 0.3))),
  // The golem: its stone cracking.
  'animal/golem': sound(-29, 3, (r) =>
    mix([knock(r, 'stone', r.vary(230), 0.65, 1.3), 0, 1], [thump(85, 52, 0.18), 0, 0.8], [rubble(r, 2, 0.14, 600, 1300), 0.05, 0.15]),
  ),
  // The frost wisp: a tinkle of ice.
  'animal/wisp': sound(-37, 3, (r) => mix(...[0, 0.05].map((at) => [knock(r, 'glass', r.range(1500, 2500), 0.5, 0.35), at, r.range(0.6, 1)] as const))),
}

// What the monsters are heard doing.
export const monsters = {
  // A skeleton raising its sword: its bones shifting.
  'monster/raise': sound(-38, 3, (r) => bones(r, 2, 0.1)),
  // A skeleton crouching to charge: a rattle, quicker and louder all the way.
  'monster/charge': sound(-35, 2, (r) =>
    low(mix(...Array.from({ length: 9 }, (_, i) => [knock(r, 'bone', r.range(480, 850), 0.45, 0.7), 0.85 * (i / 9) ** 0.75, 0.25 + i * 0.08] as const)), 3200),
  ),
  // A mummy lifting its arms: a breath drawn.
  'mummy/raise': sound(-37, 2, (r) => cry(r, 0.35, 105, [0.85, 0.95, 1.2], [mouth(380, 780, 2200, [1, 0.35, 0.03])], { breath: 0.75, soft: 1.1 })),
  // The golem: its arm or its foot coming up, stone heavy on stone.
  'golem/raise': sound(-32, 3, (r) => mix([shape(low(rush(r, 0.45), 330), hump(0.45, 0.6)), 0, 1.2], [knock(r, 'stone', r.vary(190), 0.35, 1.2), 0.02, 0.35])),
  // The golem drawing back a boulder, or its core glowing: a rumble rising.
  'golem/charge': sound(-31, 2, (r) => {
    const rise = line([0, 0.1], [0.85, 1], [1, 0])
    return mix(
      [
        shape(
          low(rush(r, 1), (t) => 160 + 380 * t),
          rise,
        ),
        0,
        1.2,
      ],
      [note(1, (t) => 70 + 50 * t, rise), 0, 0.2],
    )
  }),
  // The laser: a steady roar, quickly fading.
  'golem/laser': sound(-28, 2, (r) => {
    const level = line([0, 0], [0.03, 1], [0.4, 0.6], [1.1, 0])
    return mix([shape(band(rush(r, 1.1), 900, 0.7), level), 0, 1.1], [note(1.1, () => 110, level), 0, 0.14], [note(1.1, () => 165, level), 0, 0.08])
  }),
  // A boulder or an armful of gravel hurled.
  'golem/throw': sound(-32, 2, (r) =>
    mix(
      [
        shape(
          band(rush(r, 0.28), (t) => 260 + 600 * hump(0.28, 0.4, 1)(t), 1),
          hump(0.28, 0.4, 2),
        ),
        0,
        1.4,
      ],
      [rubble(r, 3, 0.15, 450, 1100), 0.02, 0.12],
    ),
  ),
  // The ground splitting all round it.
  'golem/quake': sound(-22, 2, (r) =>
    mix(
      [thump(76, 34, 0.7), 0, 1],
      [shape(low(rush(r, 0.8), 240), strike(0.01, 0.85)), 0, 1.8],
      [rubble(r, 9, 0.6, 340, 1300), 0.04, 0.3],
      [grains(r, 0.6, () => 160, strike(0.02, 0.6), 600, 2200, 0.005), 0.03, 0.3],
    ),
  ),
  // A rock come down from the roof.
  'golem/rock': sound(-27, 3, (r) =>
    mix([thump(98, 50, 0.22), 0, 1], [knock(r, 'stone', r.vary(200), 0.6, 1.2), 0, 0.7], [rubble(r, 4, 0.25, 450, 1400), 0.04, 0.25]),
  ),
}
