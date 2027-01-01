import { tiledChance } from '@factory/shared'
import { mottled, rowOfStones, stoneBlock, tone, type Canvas, type Ramp } from './brushes.ts'
import type { Stuffs } from './paint-over.ts'
import { painting, type Fill } from './painted.ts'
import { greys, shades } from './stuffs.ts'

// What animals and monsters are covered in (fur, skin, bone, linen) and what the dungeons and their guardians are carved
// of (sandstone, cut stones, lapis, ice), in greys to be tinted each part's own colour (see `Stuffs` in paint-over.ts), and how their faces are drawn.

const stuff = (width: number, height: number, draw: (x: number, y: number) => number): Fill => ({
  show: painting(width, height, (on) => {
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) on.set(x, y, tone(greys, draw(x, y)))
  }),
  hangs: true,
})

// Fur: soft patches, a darker tuft here and there.
export const FUR = stuff(32, 32, (x, y) => 4.2 + 0.7 * mottled(x * 2 + 9, y * 2 + 5) - (tiledChance(x >> 1, y >> 1, 1601) > 0.93 ? 0.8 : 0))
// A short coat: smooth, a few soft strokes along it.
export const COAT = stuff(32, 32, (x, y) => 4.2 + 0.7 * mottled(x * 3, y * 2) + (tiledChance(x >> 2, y, 1603) > 0.9 ? 0.8 : 0))
// Skin: smoother still.
export const SKIN = stuff(32, 32, (x, y) => 4.2 + 0.6 * mottled(x * 3 + 17, y * 3))
// Old bone: smooth, a stained patch and a hair of a crack here and there.
export const BONE = stuff(
  32,
  32,
  (x, y) => 4.3 + 0.6 * mottled(x * 3 + 40, y * 2) - ((x * 5 + (y >> 1)) % 23 === 0 && tiledChance(x, y >> 2, 1605) > 0.5 ? 1.6 : 0),
)
// Rough cloth: threads across it, folds hanging down.
export const RAGS = stuff(32, 32, (x, y) => 4 + (x % 6 === 5 ? -1.2 : x % 6 === 1 ? 0.8 : 0) - (tiledChance(x >> 1, y, 1607) > 0.88 ? 0.8 : 0))
// Old linen: soft, yellowed in patches.
export const LINEN = stuff(32, 32, (x, y) => 4.3 + 0.7 * mottled(x * 2 + 21, y * 3) - (tiledChance(x >> 2, y >> 1, 1609) > 0.93 ? 0.7 : 0))
// Straw: stalks hanging down, a few lit and a few dark.
export const STRAW = stuff(32, 32, (x, y) => 4.3 + (x % 5 === 0 ? -1 : (x * 3 + (y >> 3)) % 7 === 0 ? 0.9 : 0) + 0.4 * mottled(x * 3, y))
// Dust: blown along in soft streaks.
export const DUST = stuff(32, 32, (x, y) => 4.2 + 0.9 * mottled(x, y * 4) + 0.5 * mottled(x * 3 + 7, y * 5))
// Sandstone, cut and worn: chisel marks across it, chips out of it.
export const CARVED = stuff(
  32,
  32,
  (x, y) => 4.2 + 0.9 * mottled(x * 2 + 9, y * 2 + 23) - (tiledChance(x >> 1, y, 1611) > 0.93 ? 1.4 : 0) + (y % 8 === 0 ? 0.6 : 0),
)
// Cut stones laid in courses four pixels deep, no joint over another.
export const COURSES: Fill = {
  show: painting(64, 16, (on) => {
    on.fill(0, 0, 64, 16, tone(greys, 1.6))
    for (let row = 0; row < 4; row++)
      rowOfStones(64, 1621 + row, 6, 11).forEach(({ start, length }, k) => stoneBlock(on, start, row * 4, length - 1, 4, greys, 1625 + row * 17 + k))
  }),
  hangs: true,
}
// Lapis set in small squares.
export const LAPIS = stuff(32, 32, (x, y) => (x % 4 === 3 ? 2.6 : 4.4 + 1.4 * tiledChance(x >> 2, y >> 2, 1613)))
// Ice: light slanting through it.
export const ICE = stuff(32, 32, (x, y) => {
  const across = (x + y * 2) % 11
  return across < 2 ? 6.4 : across === 5 ? 3 : 4.3
})

// Which stuff each colour of a model is.
export const covered = (...list: ReadonlyArray<readonly [stuff: Fill, ...colors: number[]]>): Stuffs =>
  new Map(list.flatMap(([fill, ...colors]) => colors.map((color) => [color, fill] as const)))

// ---- faces

// A mark on a face: where, its colour, and how big it is (a pixel, if not said).
type Mark = readonly [x: number, y: number, color: number, wide?: number, high?: number]
const mark = (on: Canvas, marks: readonly Mark[]): void => {
  for (const [x, y, color, wide = 1, high = 1] of marks) on.fill(x, y, wide, high, tone(shades(color), 4))
}
// One side of a head, of so many pixels, fitted to it: its hide in `color`, lighter towards its top, and what is drawn on
// it (its eyes, its mouth, its markings). Seen from its right, a head's nose is to the right.
export const drawn = (width: number, height: number, color: number, marks: readonly Mark[]): Fill => ({
  show: painting(width, height, (on) => {
    const own = shades(color)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) on.set(x, y, tone(own, 4.8 - (1.8 * y) / height + 0.5 * mottled(x * 3 + width, y * 3)))
    mark(on, marks)
  }),
  fit: true,
})

// A hide with patches of another colour on it, of so many pixels, fitted to a side: each patch by its middle and how far
// across it is, its outline ragged.
export const pied = (
  width: number,
  height: number,
  color: number,
  patch: number,
  patches: ReadonlyArray<readonly [x: number, y: number, wide: number, high: number]>,
): Fill => ({
  show: painting(width, height, (on) => {
    const [own, other]: [Ramp, Ramp] = [shades(color), shades(patch)]
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const within = patches.some(
          ([px, py, wide, high]) => Math.hypot((x + 0.5 - px) / (wide / 2), (y + 0.5 - py) / (high / 2)) + (tiledChance(x >> 1, y >> 1, 1615) - 0.5) * 0.35 < 1,
        )
        on.set(x, y, tone(within ? other : own, 4.6 - (1.2 * y) / height + 0.6 * mottled(x * 3, y * 3)))
      }
    }
  }),
  fit: true,
})
