// How the pixel art UI pack's pieces (res/ui/material/, as Ryan cut them out of res/ui/ui-pack.png) are joined into the
// pictures the stylesheet draws the panels, slots, health bar, scroll bars and close buttons with, and the border-image
// numbers for each: ui-pack.ts loads the pieces and hands both to the page, and .ui-pixel in style.css draws with them.
// All of it is worked out from the pieces' own sizes, so a piece redrawn at another size still fits. (No import.meta
// here: the tests load this in node.)

// CSS pixels to an art pixel: the inventory icons' size, so every interface size the Graphics tab offers keeps the art
// on whole screen pixels (see interfaceSteps in settings.ts).
export const PACK_SCALE = 2

// A pixel art icon's side, in art pixels: a slot's inside holds one at PACK_SCALE, a hotbar slot's one at
// HOTBAR_ICON_SCALE (64 CSS pixels: see .hotbar-icon in style.css).
const ICON_SIDE = 16
const HOTBAR_ICON_SCALE = 4
// The health bar's stone rim round the red, in art pixels, the same on every side (in healthbar-*.png the red runs from
// the 6th row to the 13th).
const HEALTH_RIM = 5
// The scroll thumb's light outline, in art pixels: kept as drawn while the blue inside it stretches.
const THUMB_OUTLINE = 1
// A framed box's border, in art pixels: past the frame's stone band (6 or 7 pixels in panel-*.png; the shadow under the
// top one, to the 10th row, is cleared by each box's own padding).
const FRAME_BORDER = 8
// The rounded end of each of the scroll track's caps, in art pixels (in scroll-top.png the channel opens on the 5th
// row): the thumb travels between them.
const TRACK_CAP = 4

// The frame's nine pieces, row by row from the top left.
const PANEL = ['top', 'middle', 'bottom'].flatMap((row) => ['left', 'middle', 'right'].map((column) => `panel/panel-${row}-${column}.png`))
// A slot's square: a stone rim round a flat inside.
const SLOT = 'inventory-background.png'
// The health bar's two ends and its middle, which repeats along it.
const HEALTH = ['left', 'middle', 'right'].map((part) => `healthbar/healthbar-${part}.png`)
// The scroll track's two caps and its middle, which repeats down it; and the thumb, narrower, in the track's channel.
const TRACK = ['top', 'middle', 'bottom'].map((part) => `scroll/scroll-${part}.png`)
const THUMB = 'scroll/scrollbar.png'
// A panel's close button, its X drawn on it.
const CLOSE = 'x-button.png'

// Every piece, as a path under res/ui/material/.
export const UI_PACK_FILES: readonly string[] = [...PANEL, SLOT, ...HEALTH, ...TRACK, THUMB, CLOSE]

export type PieceSize = { width: number; height: number }
// A picture made of pieces, each drawn as it is at (x, y), in art pixels; the page sets it as the custom property
// named.
export type PackPicture = { property: string; width: number; height: number; pieces: Array<{ file: string; x: number; y: number }> }
// The pictures, and the custom properties (border-image cuts in art pixels, lengths in CSS pixels) that draw with them.
// All are named --pack-…, so they change nothing until the stylesheet's .ui-pixel takes them up.
export type PackLayout = { pictures: PackPicture[]; properties: Record<string, string> }

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)
// Art pixels as a CSS length.
const length = (artPixels: number): string => `${artPixels * PACK_SCALE}px`
// A border-image cut (top, right, bottom, left, in art pixels), and the same as lengths for its border-image-width.
const cut = (sides: number[]): string => sides.join(' ')
const edge = (sides: number[]): string => sides.map(length).join(' ')

// How the pieces are joined, given each one's size (by its path under res/ui/material/), or undefined if a piece has no
// size (it is missing): then the page keeps the Default pack.
export function uiPackLayout(sizeOf: (file: string) => PieceSize | undefined): PackLayout | undefined {
  const sizes = new Map<string, PieceSize>()
  for (const file of UI_PACK_FILES) {
    const size = sizeOf(file)
    if (!size) return undefined
    sizes.set(file, size)
  }
  const size = (file: string): PieceSize => sizes.get(file)!

  // The frame: the nine in a 3 by 3 grid, its columns as wide as the top row's pieces and its rows as tall as the left
  // column's; the corners are cut out whole, so their stone wedges are never repeated.
  const columns = PANEL.slice(0, 3).map((file) => size(file).width)
  const rows = [0, 3, 6].map((first) => size(PANEL[first]).height)
  const panel: PackPicture = {
    property: '--pack-panel',
    width: sum(columns),
    height: sum(rows),
    pieces: PANEL.map((file, i) => ({ file, x: sum(columns.slice(0, i % 3)), y: sum(rows.slice(0, Math.floor(i / 3))) })),
  }
  const panelCut = [rows[0], columns[2], rows[2], columns[0]]
  // A box shorter than its frame's top and bottom corners together would have the whole frame shrunk to fit (as CSS
  // does a border image too big for its box), and its pixels drawn uneven.
  const panelLeastHeight = rows[0] + rows[2]

  // A slot: its rim is what is left round a 16 pixel icon.
  const slot = size(SLOT)
  const slotRim = (slot.width - ICON_SIDE) / 2
  const slotPicture: PackPicture = { property: '--pack-slot', width: slot.width, height: slot.height, pieces: [{ file: SLOT, x: 0, y: 0 }] }

  // The health bar: the ends cut out whole, the rim above and below the red repeated along the middle.
  const [left, middle, right] = HEALTH.map(size)
  const health: PackPicture = {
    property: '--pack-health',
    width: left.width + middle.width + right.width,
    height: Math.max(left.height, middle.height, right.height),
    pieces: HEALTH.map((file, i) => ({ file, x: sum([left.width, middle.width].slice(0, i)), y: 0 })),
  }
  const healthCut = [HEALTH_RIM, right.width, HEALTH_RIM, left.width]
  // A bar shorter than its two ends together would have them shrunk to fit (see panelLeastHeight).
  const healthLeastWidth = left.width + right.width

  // The scroll track: the caps cut out whole, the middle repeated; its sides are as wide as what is left either side of
  // the thumb. The thumb is set in the middle of a picture as wide as the track, so it lines up with the channel.
  const [top, run, bottom] = TRACK.map(size)
  const thumb = size(THUMB)
  const sideRim = (run.width - thumb.width) / 2
  const track: PackPicture = {
    property: '--pack-track',
    width: run.width,
    height: top.height + run.height + bottom.height,
    pieces: TRACK.map((file, i) => ({ file, x: 0, y: sum([top.height, run.height].slice(0, i)) })),
  }
  const trackCut = [top.height, sideRim, bottom.height, sideRim]
  const thumbPicture: PackPicture = { property: '--pack-thumb', width: run.width, height: thumb.height, pieces: [{ file: THUMB, x: sideRim, y: 0 }] }
  const thumbCut = [THUMB_OUTLINE, sideRim + THUMB_OUTLINE, THUMB_OUTLINE, sideRim + THUMB_OUTLINE]

  // The close button: drawn whole, at its own size.
  const close = size(CLOSE)
  const closePicture: PackPicture = { property: '--pack-close', width: close.width, height: close.height, pieces: [{ file: CLOSE, x: 0, y: 0 }] }

  return {
    pictures: [panel, slotPicture, health, track, thumbPicture, closePicture],
    properties: {
      '--pack-panel-cut': cut(panelCut),
      '--pack-panel-edge': edge(panelCut),
      '--pack-panel-least-height': length(panelLeastHeight),
      '--pack-frame': length(FRAME_BORDER),
      '--pack-slot-cut': cut([slotRim]),
      '--pack-slot-edge': edge([slotRim]),
      '--pack-slot-size': length(slot.width),
      '--pack-hotbar-slot-size': `${ICON_SIDE * HOTBAR_ICON_SCALE + 2 * slotRim * PACK_SCALE}px`,
      '--pack-health-cut': cut(healthCut),
      '--pack-health-edge': edge(healthCut),
      '--pack-health-rim': length(HEALTH_RIM),
      '--pack-health-height': length(health.height),
      '--pack-health-least-width': length(healthLeastWidth),
      '--pack-track-cut': cut(trackCut),
      '--pack-track-edge': edge(trackCut),
      '--pack-scroll-width': length(run.width),
      '--pack-track-inset': length(TRACK_CAP),
      '--pack-thumb-cut': cut(thumbCut),
      '--pack-thumb-edge': edge(thumbCut),
      '--pack-close-width': length(close.width),
      '--pack-close-height': length(close.height),
    },
  }
}
