import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { mottled, plank, RAMPS, tone, type Canvas, type Ramp } from './brushes.ts'
import { packed } from './ground-textures.ts'
import { painting, type Fill } from './painted.ts'

// The stuffs things are made of, each a picture that goes on over and over: a board's grain, a stone's face, rope,
// iron... (see painted.ts), as what a face of a model is filled with.

const stuff = (width: number, height: number, draw: (on: Canvas) => void): Fill => ({ show: painting(width, height, draw) })
// Wood: streaks of grain along it.
const grain = (colors: Ramp, salt: number, base = 4): Fill =>
  stuff(64, 16, (on) => {
    for (let row = 0; row < 4; row++) plank(on, 0, row * 4, 64, 4, colors, salt + row, { base, lit: [false, false] })
  })
// Anything blotched: stone, iron, hide; `deep`: how strongly.
export const blotched = (colors: Ramp, salt: number, base = 4, deep = 1): Fill =>
  stuff(32, 32, (on) => {
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) on.set(x, y, tone(colors, base + deep * mottled(x * 2 + salt * 7, y * 2) - (tiledChance(x, y, salt) > 0.97 ? 1 : 0)))
  })

export const OAK = grain(RAMPS.oak, 1001)
export const OAK_PALE = grain(RAMPS.pale, 1011, 5)
export const BARK = grain(RAMPS.bark, 1021)
export const STONE = blotched(RAMPS.stone, 1031)
export const IRON = blotched(RAMPS.iron, 1041, 3)
// The iron things are bound in, lighter, so it stands out from the wood; the heads of the rivets in it; and brass.
export const IRON_BAND = blotched(RAMPS.iron, 1045, 4.4)
export const RIVET = stuff(1, 1, (on) => on.set(0, 0, tone(RAMPS.iron, 7)))
export const BRASS = blotched(RAMPS.brass, 1047, 4)
export const CHAR = blotched(RAMPS.char, 1051, 3)
export const ROPE = stuff(8, 8, (on) => {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) on.set(x, y, tone(RAMPS.rope, [5, 4, 2, 4][(x + y) & 3]))
})
// The dark inside something.
export const DARK = stuff(4, 4, (on) => on.fill(0, 0, 4, 4, packed([24, 17, 13])))
// The end of a log: rings.
export const LOG_END = stuff(4, 4, (on) => {
  on.fill(0, 0, 4, 4, tone(RAMPS.pale, 5))
  on.fill(1, 1, 2, 2, tone(RAMPS.pale, 3))
})

// A stuff in greys, to be tinted any colour (its middle grey becomes the colour, colder as it goes darker and warmer as
// it goes lighter): `tinted`.
const GREY = 0.62
const byte = (linear: number): number => 255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055)
const shadesOf = (red: number, green: number, blue: number): Ramp =>
  [0.3, 0.45, 0.63, 0.82, 1, 1.18, 1.38, 1.6].map((by) => {
    const cold = Math.max(0, 1 - by) * 0.16
    const warm = Math.max(0, by - 1) * 0.12
    return packed([
      byte(Math.min(1, red * by * (1 - cold + warm))),
      byte(Math.min(1, green * by * (1 - cold * 0.5 + warm * 0.5))),
      byte(Math.min(1, blue * by * (1 + cold))),
    ])
  })
export const greys = shadesOf(GREY, GREY, GREY)
// The same of any one colour, for what is painted by hand.
export function shades(hex: number): Ramp {
  const { r, g, b } = new THREE.Color(hex)
  return shadesOf(r, g, b)
}
