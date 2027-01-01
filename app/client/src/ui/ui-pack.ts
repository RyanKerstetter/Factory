import { DEFAULT_UI_PACK, interfaceScaleOn, type Graphics, type UiPack } from '../settings.ts'
import { PACK_PIECES, pieceSource, uiPackLayout, type PackPart } from './ui-pack-layout.ts'

// The UI pack the interface is drawn in (the Graphics settings): a folder under res/ui/ (its name the folder's). The
// first time one is chosen its pieces are loaded, joined into one picture each (see ui-pack-layout.ts) and set on the
// root element as custom properties, with the numbers that draw them, and its colours read from its own pictures (see
// `paletteOf`); then the root element's classes switch style.css over to them: ui-pack, and ui-pack-<part> for each
// part it draws (the rest stay as the stylesheet draws them without a pack).

// Vite gives each file its address, in development and in a build. Each pack: its files by name (a piece is known by
// its name wherever it is in the folder).
const UI_PREFIX = '../../../../res/ui/'
const files = import.meta.glob('../../../../res/ui/*/**/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const PACK_FILES = new Map<string, Map<string, string>>()
for (const [path, url] of Object.entries(files)) {
  const [folder, ...inside] = path.slice(UI_PREFIX.length).split('/')
  const name = inside.at(-1)
  if (!name) continue
  const pack = PACK_FILES.get(folder) ?? new Map<string, string>()
  PACK_FILES.set(folder, pack)
  if (!pack.has(name)) pack.set(name, url)
}
const KNOWN = new Set(Object.values(PACK_PIECES).flat())
const PARTS = Object.keys(PACK_PIECES) as PackPart[]
const PACK_CLASS = 'ui-pack'

// The packs to choose from: every folder with a piece of one in it, by its key (the folder's name) and its name, as the
// folder's name is written ("gray" is Gray).
export function uiPackChoices(): Array<{ key: UiPack; name: string }> {
  return [...PACK_FILES]
    .filter(([, pack]) => [...pack.keys()].some((name) => KNOWN.has(name)))
    .map(([key]) => ({ key, name: key.replace(/[-_]+/g, ' ').replace(/^./, (first) => first.toUpperCase()) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// The pack drawn for one chosen: itself, if there is such a pack; else DEFAULT_UI_PACK, or failing that the first
// there is (none, if res/ui/ has none).
export function uiPackFor(chosen: UiPack): UiPack | undefined {
  const keys = uiPackChoices().map((pack) => pack.key)
  return [chosen, DEFAULT_UI_PACK, ...keys].find((key) => keys.includes(key))
}

// The pack last asked for: a call still loading the pieces when another is made gives way to it.
let wanted: UiPack | undefined
// Each pack's loading, started the first time it is chosen: what it draws (and the custom properties it sets), or
// undefined if it could not be loaded.
const loads = new Map<UiPack, Promise<{ parts: PackPart[]; properties: Record<string, string> } | undefined>>()
// The custom properties the pack on now set on the root element (taken off when another is chosen).
let set: string[] = []

function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  return image.decode().then(() => image)
}

// A pixel of a picture, as CSS writes a colour, and how light it is; undefined where it is see-through.
type Pixel = { css: string; light: number; rgb: [number, number, number] }
function pixelsOf(image: HTMLImageElement): (x: number, y: number) => Pixel | undefined {
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context?.drawImage(image, 0, 0)
  const data = context?.getImageData(0, 0, canvas.width, canvas.height).data
  return (x, y) => {
    if (!data) return undefined
    const i = (Math.floor(y) * canvas.width + Math.floor(x)) * 4
    if (data[i + 3] < 255) return undefined
    const rgb: [number, number, number] = [data[i], data[i + 1], data[i + 2]]
    return { css: `rgb(${rgb.join(', ')})`, light: 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2], rgb }
  }
}

// A pack's colours, read from its pictures, for what the stylesheet colours by them (only those it has the pictures
// for): the panels' inside (the frame's middle piece) and a slot's; the lines from the frame's band, its colours down
// the middle of its top piece (or else a slot's rim), darkest to lightest: the ink on the accent, the line, the
// stronger line, the light stone round the small boxes; its accent from the scroll thumb's outline, and the darker
// accent from the thumb's inside (or else the stone and the stronger line).
function paletteOf(images: Map<string, HTMLImageElement>): Record<string, string> {
  const palette: Record<string, string> = {}
  const middle = (name: string): Pixel | undefined => {
    const image = images.get(name)
    return image ? pixelsOf(image)(image.naturalWidth / 2, image.naturalHeight / 2) : undefined
  }
  const panel = middle('panel-middle-middle.png')
  if (panel) {
    palette['--panel'] = panel.css
    palette['--panel-raised'] = `rgb(${panel.rgb.map((value) => Math.min(255, value + 8)).join(', ')})`
    palette['--plum-over'] = `rgba(${panel.rgb.join(', ')}, 0.9)`
  }
  const slot = middle('inventory-slot.png')
  if (slot) palette['--slot'] = slot.css
  // Each colour once, in the order met.
  const colours: Pixel[] = []
  const add = (pixel: Pixel | undefined): void => {
    if (pixel && !colours.some((seen) => seen.css === pixel.css)) colours.push(pixel)
  }
  const top = images.get('panel-top-middle.png')
  if (top && panel) {
    const at = pixelsOf(top)
    for (let y = 0; y < top.naturalHeight; y++) {
      const pixel = at(top.naturalWidth / 2, y)
      if (pixel?.css === panel.css) break
      add(pixel)
    }
  }
  const slotImage = images.get('inventory-slot.png')
  if (colours.length < 3 && slotImage) {
    const at = pixelsOf(slotImage)
    for (let x = 0; x < Math.max(1, (slotImage.naturalWidth - 16) / 2); x++) add(at(x, slotImage.naturalHeight / 2))
  }
  colours.sort((a, b) => a.light - b.light)
  if (colours.length > 0) {
    const pick = (i: number): string => colours[Math.max(0, Math.min(colours.length - 1, i))].css
    const lightest = colours.length - 1
    Object.assign(palette, {
      '--accent-ink': pick(0),
      '--line': pick(1),
      '--line-strong': pick(Math.max(2, lightest - 2)),
      '--stone': pick(lightest),
      '--muted': pick(lightest),
      '--accent': pick(lightest),
      '--accent-dark': pick(lightest - 1),
    })
  }
  const thumb = images.get('scrollbar.png')
  if (thumb) {
    const at = pixelsOf(thumb)
    const outline = at(0, thumb.naturalHeight / 2)
    const inside = at(thumb.naturalWidth / 2, thumb.naturalHeight / 2)
    if (outline) palette['--accent'] = outline.css
    if (inside) palette['--accent-dark'] = inside.css
  }
  return palette
}

// Loads a pack's pieces, joins each picture on a canvas, and works out its custom properties (named --pack-…, they
// change nothing until its classes are on) and its colours. Undefined if it has no such folder, or draws nothing.
async function loadPack(key: UiPack): Promise<{ parts: PackPart[]; properties: Record<string, string> } | undefined> {
  const urls = PACK_FILES.get(key)
  if (!urls) return undefined
  const images = new Map<string, HTMLImageElement>()
  await Promise.all(
    [...KNOWN].map(async (name) => {
      const url = pieceSource(
        name,
        (file) => urls.get(file),
        (file) => PACK_FILES.get(DEFAULT_UI_PACK)?.get(file),
      )
      if (url) images.set(name, await loadImage(url))
    }),
  )
  const layout = uiPackLayout((name) => {
    const image = images.get(name)
    return image ? { width: image.naturalWidth, height: image.naturalHeight } : undefined
  })
  if (layout.parts.length === 0) return undefined
  const properties: Record<string, string> = { ...layout.properties, ...paletteOf(images) }
  for (const picture of layout.pictures) {
    const canvas = document.createElement('canvas')
    canvas.width = picture.width
    canvas.height = picture.height
    const context = canvas.getContext('2d')
    if (!context) return undefined
    for (const piece of picture.pieces) context.drawImage(images.get(piece.file)!, piece.x, piece.y)
    properties[picture.property] = `url(${canvas.toDataURL('image/png')})`
  }
  return { parts: layout.parts, properties }
}

// The root element as no pack has it: no ui-pack classes, and none of a pack's custom properties.
function clearPack(): void {
  const root = document.documentElement
  root.classList.remove(PACK_CLASS, ...PARTS.map((part) => `${PACK_CLASS}-${part}`))
  for (const name of set) root.style.removeProperty(name)
  set = []
}

// Draws the interface in a UI pack (or, if there is none, the one drawn instead: see `uiPackFor`). One the first time
// waits for its pieces; one that cannot be loaded leaves the page with no pack, saying so once in the console.
export async function setUiPack(chosen: UiPack): Promise<void> {
  const pack = uiPackFor(chosen)
  wanted = pack
  if (pack === undefined) {
    clearPack()
    return
  }
  let load = loads.get(pack)
  if (!load) {
    load = loadPack(pack).catch(() => undefined)
    loads.set(pack, load)
    void load.then((loaded) => {
      if (!loaded) console.warn(`The UI pack "${pack}" could not be loaded (res/ui/${pack}/): the interface is drawn with no pack.`)
    })
  }
  const loaded = await load
  if (wanted !== pack) return
  clearPack()
  if (!loaded) return
  const root = document.documentElement
  for (const [name, value] of Object.entries(loaded.properties)) root.style.setProperty(name, value)
  set = Object.keys(loaded.properties)
  root.classList.add(PACK_CLASS, ...loaded.parts.map((part) => `${PACK_CLASS}-${part}`))
}

// The interface's size and UI pack, as the Graphics settings have them: the size the screen offers nearest the one
// chosen (see interfaceScaleOn), which the game's interface and the main menu are zoomed by.
export function applyInterfaceLook(graphics: Graphics): Promise<void> {
  document.documentElement.style.setProperty('--ui-scale', String(interfaceScaleOn(graphics.interfaceScale, window.devicePixelRatio)))
  return setUiPack(graphics.uiPack)
}
