import metalsData from '../../../../res/icons/materials/metals/metals.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields } from '../core/data-check.ts'

// The metals' colours, for their pictures: a picture drawn once in the base palette (`base` in
// res/icons/materials/metals/metals.json: eight colours, each channel 0 or 255, one for each part of the shading, such as
// "highlight" or "edge-dark") is made into any metal's by swapping each base colour for the metal's colour of that
// part (`metals`, by name). So an ingot, a gear or a rod is drawn once, for every metal. Anything else in the picture
// (its outline) stays as it is. An item names its metal with `metal` in items.json, and its `icon` is the base picture.

// A palette: each part's colour (0xrrggbb), by name.
export type Palette = ReadonlyMap<string, number>

const fail = failIn('res/icons/materials/metals/metals.json')

function paletteOf(value: unknown, what: string, roles?: readonly string[]): Palette {
  const fields = fieldsOf(value, what, fail)
  if (roles) onlyFields(fields, roles, fail, `${what}: `)
  const palette = new Map<string, number>()
  for (const [role, color] of Object.entries(fields)) {
    if (typeof color !== 'string' || !/^[0-9a-fA-F]{6}$/.test(color)) fail(`${what}: "${role}" must be a colour like "a1b2c3"`)
    palette.set(role, Number.parseInt(color as string, 16))
  }
  for (const role of roles ?? []) if (!palette.has(role)) fail(`${what}: "${role}" is missing (every metal has a colour for each part of the base palette)`)
  return palette
}

const raw = fieldsOf(metalsData, 'it', fail)
onlyFields(raw, ['base', 'metals'], fail)

// The base palette: what a base picture is drawn in. No two parts may share a colour.
export const BASE_PALETTE: Palette = paletteOf(raw.base, '"base"')
if (new Set(BASE_PALETTE.values()).size !== BASE_PALETTE.size) fail('"base": two parts have the same colour')
const ROLES = [...BASE_PALETTE.keys()]

// Each metal's palette, by its name.
export const METAL_PALETTES: ReadonlyMap<string, Palette> = new Map(
  (Array.isArray(raw.metals) ? raw.metals : fail('"metals" must be a list of metals')).map((entry: unknown, index: number) => {
    const metal = fieldsOf(entry, `metal ${index + 1}`, fail)
    onlyFields(metal, ['name', 'colors'], fail, `metal ${index + 1}: `)
    if (typeof metal.name !== 'string' || metal.name === '') fail(`metal ${index + 1}: "name" must be some text`)
    return [metal.name as string, paletteOf(metal.colors, `${metal.name as string}`, ROLES)] as const
  }),
)

// The base palette's colours, swapped for a metal's: in place, in a picture's pixels (red, green, blue, alpha, four
// numbers a pixel). Only a colour that is exactly a base colour is swapped; see-through pixels and anything else are
// left alone.
const BY_BASE_COLOR = new Map([...BASE_PALETTE].map(([role, color]) => [color, role]))
export function recolorPixels(pixels: Uint8ClampedArray | Uint8Array, metal: string): void {
  const palette = METAL_PALETTES.get(metal)
  if (!palette) throw new Error(`There is no metal "${metal}" in metals.json.`)
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) continue
    const role = BY_BASE_COLOR.get((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2])
    if (role === undefined) continue
    const color = palette.get(role)!
    pixels[i] = (color >> 16) & 255
    pixels[i + 1] = (color >> 8) & 255
    pixels[i + 2] = color & 255
  }
}
