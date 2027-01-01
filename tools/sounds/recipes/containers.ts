import { band, creak, grains, hump, knock, line, low, mix, rush, shape, thump, type Rand, type Stuff, type Wave } from '../dsp.ts'
import { sound, type Recipe } from '../recipe.ts'

// What is heard as each kind of thing is opened, and as it is shut again (see the page's game/panel-sounds.ts for which is
// which): heard hundreds of times, so each is one short, quiet touch of what it is made of, over before it is noticed.
const [OPENING, SHUTTING] = [-40, -42]

const tap = (r: Rand, stuff: Stuff, pitch: number, long = 0.6): Wave => low(knock(r, stuff, r.vary(pitch, 0.07), 0.35, long), 3200)
const touch = (stuff: Stuff, pitch: number, long?: number): Recipe => sound(OPENING, 3, (r) => tap(r, stuff, pitch, long))
const settle = (stuff: Stuff, pitch: number, long?: number): Recipe => sound(SHUTTING, 3, (r) => tap(r, stuff, pitch * 0.82, long))
const brush = (r: Rand, seconds: number, pitch: number): Wave => low(shape(band(rush(r, seconds), r.vary(pitch), 0.7), hump(seconds, 0.3)), pitch * 2.2)
const flick = (r: Rand, seconds: number): Wave =>
  low(
    grains(r, seconds, () => 900, hump(seconds, 0.3), 1300, 4000, 0.003, 1.5),
    4500,
  )

export const containers = {
  // A chest: its lid gives one small creak.
  'open/chest': sound(-38, 3, (r) => {
    const seconds = r.range(0.13, 0.17)
    const from = r.range(215, 255)
    return low(
      mix(
        [creak(r, seconds, line([0, from], [seconds, from * r.range(1.3, 1.5)]), hump(seconds, 0.5, 1.4)), 0, 0.6],
        [knock(r, 'wood', r.vary(200), 0.25, 0.5), 0, 0.4],
      ),
      2200,
    )
  }),
  'close/chest': sound(-37, 3, (r) => low(mix([thump(105, 76, 0.07), 0, 0.6], [knock(r, 'wood', r.vary(150), 0.25, 0.7), 0, 0.8]), 1600)),
  // Your own pack: a brush of cloth, barely there.
  'open/bag': sound(-46, 3, (r) => brush(r, 0.07, 850)),
  'close/bag': sound(-47, 3, (r) => brush(r, 0.06, 700)),
  // The map and the quests: a sheet flicked.
  'open/paper': sound(-44, 3, (r) => flick(r, 0.07)),
  'close/paper': sound(-45, 3, (r) => flick(r, 0.05)),
  'open/bench': touch('wood', 310),
  'close/bench': settle('wood', 310),
  'open/anvil': touch('metal', 900, 0.16),
  'close/anvil': settle('metal', 900, 0.12),
  'open/pipes': touch('metal', 520, 0.14),
  'close/pipes': settle('metal', 520, 0.11),
  'open/clay': touch('clay', 560, 0.5),
  'close/clay': settle('clay', 560, 0.4),
  // An open fire: a stick nudged, and a spark.
  'open/fire': sound(OPENING, 3, (r) =>
    mix(
      [tap(r, 'wood', 380, 0.4), 0, 0.6],
      [
        grains(
          r,
          0.07,
          () => 60,
          () => 1,
          1100,
          3000,
          0.004,
        ),
        0.01,
        0.8,
      ],
    ),
  ),
  'close/fire': settle('wood', 380, 0.4),
  // An oven's iron door, or a kiln's.
  'open/oven': touch('metal', 330, 0.14),
  'close/oven': sound(SHUTTING, 3, (r) => mix([tap(r, 'metal', 260, 0.12), 0, 0.6], [thump(110, 80, 0.06), 0, 0.5])),
  // A barrel: hollow.
  'open/barrel': touch('wood', 185, 0.9),
  'close/barrel': settle('wood', 185, 0.7),
  'open/glass': touch('glass', 1500, 0.22),
  'close/glass': settle('glass', 1500, 0.16),
  'open/loom': touch('wood', 480),
  'close/loom': settle('wood', 480),
  // An armour stand: leather, and a buckle.
  'open/armor': sound(OPENING, 3, (r) => mix([brush(r, 0.08, 800), 0, 1.6], [tap(r, 'metal', 1300, 0.08), 0.01, 0.15])),
  'close/armor': sound(SHUTTING, 3, (r) => brush(r, 0.07, 700)),
  'open/hive': touch('wood', 250),
  'close/hive': settle('wood', 250),
  // An altar, a pedestal or a waystone: a dull touch of stone.
  'open/stone': touch('stone', 270, 1),
  'close/stone': settle('stone', 270, 1),
  'open/lunchbox': touch('wood', 640, 0.5),
  'close/lunchbox': settle('wood', 640, 0.5),
}
