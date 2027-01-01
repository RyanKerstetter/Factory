// How a UI pack's pieces (a folder under res/ui/, as Ryan cuts them out of its ui-pack.png) are joined into the
// pictures the stylesheet draws the panels, slots, health bar, scroll bars, close buttons and switches with, and the
// border-image numbers for each: ui-pack.ts loads the pieces and hands both to the page, and the ui-pack classes in
// style.css draw with them. A piece is known by its file name, wherever it is in its pack's folder (see PACK_PIECES),
// and every part is worked out from its pieces' own sizes, so a piece redrawn at another size still fits. A pack draws
// each part it has every piece of; the rest are the default pack's (see `pieceSource`), so one can be made a part at a
// time. (No import.meta here: the tests load this in node.)

// CSS pixels to an art pixel: the inventory icons' size, so every interface size the Graphics tab offers keeps the art
// on whole screen pixels (see interfaceSteps in settings.ts).
export const PACK_SCALE = 2

// A pixel art icon's side, in art pixels: a slot's inside holds one at PACK_SCALE, a hotbar slot's one at
// HOTBAR_ICON_SCALE (64 CSS pixels: see .hotbar-icon in style.css).
const ICON_SIDE = 16
const HOTBAR_ICON_SCALE = 4
// What every pack is drawn to, in art pixels (its layout): the health bar's rim round the red, the same on every side;
// the scroll thumb's light outline, kept as drawn while the inside stretches; a framed box's border, past the frame's
// band (the shadow under the top one is cleared by each box's own padding), and how far in the band goes, its dark
// lines and all; and the rounded end of each of the scroll track's caps, which the thumb travels between.
const HEALTH_RIM = 5
const THUMB_OUTLINE = 1
const FRAME_BORDER = 8
const FRAME_BAND = 7
const TRACK_CAP = 4

// The special slots, each of which can have a square of its own (what goes in it drawn in it), drawn while it is empty
// (see `marked` in inventory-view.ts): the armour's (helmet, chest, boots), the ammunition's, the food's, the pet's,
// the accessories' and the trash's.
export const MARKED_SLOTS = ['helmet', 'chest', 'boots', 'ammo', 'food', 'pet', 'accessory', 'trash'] as const
export type MarkedSlot = (typeof MARKED_SLOTS)[number]

// The parts of the interface a pack can draw, and the pieces each takes, by file name: the frame's nine, row by row
// from the top left; a slot's square, and the same square under the mouse; each special slot's own square
// (inventory-slot-<which>.png), and under the mouse (inventory-slot-<which>-hovered.png); the health bar's two ends and
// its middle; the scroll track's two caps and its middle, and the thumb; a panel's close button; a switch, off and on.
export type PackPart = 'panel' | 'slot' | 'slot-hover' | `slot-${MarkedSlot}` | `slot-${MarkedSlot}-hover` | 'health' | 'scroll' | 'close' | 'switch'
const PANEL = ['top', 'middle', 'bottom'].flatMap((row) => ['left', 'middle', 'right'].map((column) => `panel-${row}-${column}.png`))
export const PACK_PIECES: Readonly<Record<PackPart, readonly string[]>> = {
  panel: PANEL,
  slot: ['inventory-slot.png'],
  'slot-hover': ['inventory-slot-hovered.png'],
  ...(Object.fromEntries(
    MARKED_SLOTS.flatMap((mark) => [
      [`slot-${mark}`, [`inventory-slot-${mark}.png`]],
      [`slot-${mark}-hover`, [`inventory-slot-${mark}-hovered.png`]],
    ]),
  ) as unknown as Record<`slot-${MarkedSlot}` | `slot-${MarkedSlot}-hover`, readonly string[]>),
  health: ['healthbar-left.png', 'healthbar-middle.png', 'healthbar-right.png'],
  scroll: ['scroll-top.png', 'scroll-middle.png', 'scroll-bottom.png', 'scrollbar.png'],
  close: ['x-button.png'],
  switch: ['switch-off.png', 'switch-on.png'],
}

export type PieceSize = { width: number; height: number }
// A picture made of pieces, each drawn as it is at (x, y), in art pixels; the page sets it as the custom property
// named.
export type PackPicture = { property: string; width: number; height: number; pieces: Array<{ file: string; x: number; y: number }> }
// The parts a pack draws, the pictures, and the custom properties (border-image cuts in art pixels, lengths in CSS
// pixels) that draw with them. All are named --pack-…, so they change nothing until the stylesheet's ui-pack classes
// take them up.
export type PackLayout = { parts: PackPart[]; pictures: PackPicture[]; properties: Record<string, string> }

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)
// Art pixels as a CSS length.
const length = (artPixels: number): string => `${artPixels * PACK_SCALE}px`
// A border-image cut (top, right, bottom, left, in art pixels), and the same as lengths for its border-image-width.
const cut = (sides: number[]): string => sides.join(' ')
const edge = (sides: number[]): string => sides.map(length).join(' ')
// A picture of one piece, drawn whole.
const whole = (property: string, file: string, size: PieceSize): PackPicture => ({ property, ...size, pieces: [{ file, x: 0, y: 0 }] })

// Where each piece a pack is drawn with comes from: the pack itself for the parts it has every piece of, the default
// pack for the rest (each part whole, so no part is a mix of two packs' pieces). Neither: undefined.
export function pieceSource<T>(piece: string, own: (file: string) => T | undefined, fallback: (file: string) => T | undefined): T | undefined {
  const part = Object.values(PACK_PIECES).find((pieces) => pieces.includes(piece))
  return part?.every((file) => own(file) !== undefined) ? own(piece) : fallback(piece)
}

// How a pack's pieces are joined, given each one's size by its file name (undefined for one the pack does not have).
export function uiPackLayout(sizeOf: (file: string) => PieceSize | undefined): PackLayout {
  const parts: PackPart[] = []
  const pictures: PackPicture[] = []
  const properties: Record<string, string> = {}
  const has = (part: PackPart): boolean => PACK_PIECES[part].every((file) => sizeOf(file) !== undefined)
  const size = (file: string): PieceSize => sizeOf(file)!

  // The frame: the nine in a 3 by 3 grid, its columns as wide as the top row's pieces and its rows as tall as the left
  // column's; the corners are cut out whole, so their stone wedges are never repeated. A box shorter than its top and
  // bottom corners together would have the whole frame shrunk to fit (as CSS does a border image too big for its box),
  // and its pixels drawn uneven.
  if (has('panel')) {
    const columns = PANEL.slice(0, 3).map((file) => size(file).width)
    const rows = [0, 3, 6].map((first) => size(PANEL[first]).height)
    parts.push('panel')
    pictures.push({
      property: '--pack-panel',
      width: sum(columns),
      height: sum(rows),
      pieces: PANEL.map((file, i) => ({ file, x: sum(columns.slice(0, i % 3)), y: sum(rows.slice(0, Math.floor(i / 3))) })),
    })
    const panelCut = [rows[0], columns[2], rows[2], columns[0]]
    Object.assign(properties, {
      '--pack-panel-cut': cut(panelCut),
      '--pack-panel-edge': edge(panelCut),
      '--pack-panel-least-height': length(rows[0] + rows[2]),
      '--pack-frame': length(FRAME_BORDER),
      // A bar down the inside of a box is the band of the frame's left side, between its corners.
      '--pack-bar-cut': cut([rows[0], 0, rows[2], FRAME_BAND]),
      '--pack-bar-width': length(FRAME_BAND),
    })
  }

  // A slot: its rim is what is left round a 16 pixel icon; under the mouse, its hovered picture, if as big.
  if (has('slot')) {
    const slot = size('inventory-slot.png')
    const rim = (slot.width - ICON_SIDE) / 2
    parts.push('slot')
    pictures.push(whole('--pack-slot', 'inventory-slot.png', slot))
    Object.assign(properties, {
      '--pack-slot-cut': cut([rim]),
      '--pack-slot-edge': edge([rim]),
      '--pack-slot-size': length(slot.width),
      '--pack-hotbar-slot-size': `${ICON_SIDE * HOTBAR_ICON_SCALE + 2 * rim * PACK_SCALE}px`,
    })
    const hovered = sizeOf('inventory-slot-hovered.png')
    if (hovered && hovered.width === slot.width && hovered.height === slot.height) {
      parts.push('slot-hover')
      pictures.push(whole('--pack-slot-hovered', 'inventory-slot-hovered.png', hovered))
    }
    // Each special slot's own square, and under the mouse, if as big as the slot (they are cut as it is).
    const fits = (file: string): boolean => {
      const own = sizeOf(file)
      return own !== undefined && own.width === slot.width && own.height === slot.height
    }
    for (const mark of MARKED_SLOTS) {
      const own = `inventory-slot-${mark}.png`
      if (!fits(own)) continue
      parts.push(`slot-${mark}`)
      pictures.push(whole(`--pack-slot-${mark}`, own, size(own)))
      const under = `inventory-slot-${mark}-hovered.png`
      if (!fits(under)) continue
      parts.push(`slot-${mark}-hover`)
      pictures.push(whole(`--pack-slot-${mark}-hovered`, under, size(under)))
    }
  }

  // The health bar: the ends cut out whole, the rim above and below the red repeated along the middle. A bar shorter
  // than its two ends together would have them shrunk to fit.
  if (has('health')) {
    const [left, middle, right] = PACK_PIECES.health.map(size)
    const height = Math.max(left.height, middle.height, right.height)
    parts.push('health')
    pictures.push({
      property: '--pack-health',
      width: left.width + middle.width + right.width,
      height,
      pieces: PACK_PIECES.health.map((file, i) => ({ file, x: sum([left.width, middle.width].slice(0, i)), y: 0 })),
    })
    const healthCut = [HEALTH_RIM, right.width, HEALTH_RIM, left.width]
    Object.assign(properties, {
      '--pack-health-cut': cut(healthCut),
      '--pack-health-edge': edge(healthCut),
      '--pack-health-rim': length(HEALTH_RIM),
      '--pack-health-height': length(height),
      '--pack-health-least-width': length(left.width + right.width),
    })
  }

  // The scroll track: the caps cut out whole, the middle repeated; its sides are as wide as what is left either side of
  // the thumb. The thumb is set in the middle of a picture as wide as the track, so it lines up with the channel.
  if (has('scroll')) {
    const [top, run, bottom, thumb] = PACK_PIECES.scroll.map(size)
    const sideRim = (run.width - thumb.width) / 2
    parts.push('scroll')
    pictures.push({
      property: '--pack-track',
      width: run.width,
      height: top.height + run.height + bottom.height,
      pieces: PACK_PIECES.scroll.slice(0, 3).map((file, i) => ({ file, x: 0, y: sum([top.height, run.height].slice(0, i)) })),
    })
    pictures.push({ property: '--pack-thumb', width: run.width, height: thumb.height, pieces: [{ file: 'scrollbar.png', x: sideRim, y: 0 }] })
    const trackCut = [top.height, sideRim, bottom.height, sideRim]
    const thumbCut = [THUMB_OUTLINE, sideRim + THUMB_OUTLINE, THUMB_OUTLINE, sideRim + THUMB_OUTLINE]
    Object.assign(properties, {
      '--pack-track-cut': cut(trackCut),
      '--pack-track-edge': edge(trackCut),
      '--pack-scroll-width': length(run.width),
      '--pack-track-inset': length(TRACK_CAP),
      '--pack-thumb-cut': cut(thumbCut),
      '--pack-thumb-edge': edge(thumbCut),
    })
  }

  // The close button and the switch: drawn whole, at their own size.
  if (has('close')) {
    const close = size('x-button.png')
    parts.push('close')
    pictures.push(whole('--pack-close', 'x-button.png', close))
    Object.assign(properties, { '--pack-close-width': length(close.width), '--pack-close-height': length(close.height) })
  }
  if (has('switch')) {
    const off = size('switch-off.png')
    parts.push('switch')
    pictures.push(whole('--pack-switch-off', 'switch-off.png', off), whole('--pack-switch-on', 'switch-on.png', size('switch-on.png')))
    Object.assign(properties, { '--pack-switch-width': length(off.width), '--pack-switch-height': length(off.height) })
  }

  return { parts, pictures, properties }
}
