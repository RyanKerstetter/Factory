import { getItem, ITEMS, recolorPixels, type ItemId } from '@factory/shared'
import type { IconStyle } from '../settings.ts'
import { pixelImage } from './dom.ts'
import { iconPath, isSmoothPicture } from './icon-files.ts'

// Every item's picture: its `icon` in data/items.json (or icons/items/<key>.png), a PNG
// under res/. Vite gives each file its address, in development and in a build, and a new file is found on reload. An
// item with no file yet is drawn as a stand-in: a gem in its colour. A metal's item (`metal` in items.json) is its
// `icon`, a base picture, painted in the metal's colours (see metals.ts) by `prepareIcons` before the game starts.
// In the high resolution icon style (see the Graphics settings) each is the picture at the same path under
// res/high-res-icons/, where there is one (see icon-files.ts); a picture bigger than pixel art is drawn smooth.
const files = import.meta.glob('../../../../res/**/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const RES_PREFIX = '../../../../res/'
const fileUrls = new Map(Object.entries(files).map(([path, url]) => [path.slice(RES_PREFIX.length), url]))
const SIZE = 32
// How many pixels a side every icon is: anywhere one is shown, it is shown at twice this or four times (32, 64: see
// interfaceSteps in settings.ts, which keeps each pixel of it a whole number of the screen's).
export const ICON_PIXELS = 16
const made = new Map<ItemId, string>()
let style: IconStyle = 'pixel'

// The address of a file under res/, in the icon style shown.
function styledUrl(file: string): string | undefined {
  return fileUrls.get(iconPath(file, style, (path) => fileUrls.has(path)))
}

// The address of a picture under res/ that is not an item's (a liquid's, the fire's), in the icon style shown, if
// there is such a file.
export function pictureUrl(file: string): string | undefined {
  return styledUrl(file)
}

// The path under res/ an item's picture goes at (tests/client.test.ts looks for each the same way).
function iconFile(item: ItemId): string {
  const def = getItem(item)
  return def.icon ?? `icons/items/${def.key}.png`
}

// Shows an item's picture in an image, unless it already shows it (an image's `src` reads back as a whole address,
// not the one it was given, so it is compared as it was set). The image is marked with the item, so a change of icon
// style finds it (see `setIconStyle`), and is drawn smooth or as pixel art by how big the picture is, once it loads.
export function showIcon(image: HTMLImageElement, item: ItemId): void {
  const url = iconUrl(item)
  image.dataset.item = String(item)
  if (!image.dataset.scaled) {
    image.dataset.scaled = 'yes'
    image.addEventListener('load', () => image.classList.toggle('pixel', !isSmoothPicture(image.naturalWidth)))
  }
  if (image.getAttribute('src') !== url) image.src = url
}

// An image showing an item's picture.
export function itemImage(className: string, item: ItemId): HTMLImageElement {
  const image = pixelImage(className)
  showIcon(image, item)
  return image
}

const styleListeners = new Set<() => void>()

// Calls `listener` whenever the icon style changes (once the new pictures are ready). Gives back a function that stops it.
export function subscribeIcons(listener: () => void): () => void {
  styleListeners.add(listener)
  return () => styleListeners.delete(listener)
}

// Draws the icons in a style: the metals painted afresh from their base pictures in it, then every item's picture on the
// page shown in it, and whoever listens told (the world's pictures: see render3d/item-pictures.ts).
export async function setIconStyle(next: IconStyle): Promise<void> {
  if (next === style && preparing) return preparing
  style = next
  painted.clear()
  preparing = undefined
  await prepareIcons()
  if (style !== next) return
  for (const image of document.querySelectorAll<HTMLImageElement>('img[data-item]')) showIcon(image, Number(image.dataset.item) as ItemId)
  for (const listener of styleListeners) listener()
}

// Each metal item's picture, painted (see `prepareIcons`), as an address.
const painted = new Map<ItemId, string>()
let preparing: Promise<void> | undefined

// Paints every metal item's picture: each base picture's pixels read once, and painted once for each metal it is used
// for. Waited for before the game draws anything, so `iconUrl` has them all. (A base picture that cannot be read leaves
// its items drawn as stand-ins.)
export function prepareIcons(): Promise<void> {
  preparing ??= (async () => {
    // (Painted for the style it was started in: if it changes meanwhile, these are not kept.)
    const forStyle = style
    const bases = new Map<string, Promise<ImageData | undefined>>()
    const byLook = new Map<string, Promise<string | undefined>>()
    const paint = async (file: string, metal: string): Promise<string | undefined> => {
      let base = bases.get(file)
      if (!base) bases.set(file, (base = pixelsOf(styledUrl(file))))
      const pixels = await base
      if (!pixels) return undefined
      const copy = new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)
      recolorPixels(copy.data, metal)
      const canvas = document.createElement('canvas')
      canvas.width = copy.width
      canvas.height = copy.height
      canvas.getContext('2d')?.putImageData(copy, 0, 0)
      return canvas.toDataURL()
    }
    await Promise.all(
      ITEMS.filter((item) => item.metal !== undefined).map(async (item) => {
        const file = iconFile(item.id)
        const look = `${file}|${item.metal}`
        let url = byLook.get(look)
        if (!url) byLook.set(look, (url = paint(file, item.metal!)))
        const done = await url
        if (done && style === forStyle) painted.set(item.id, done)
      }),
    )
  })()
  return preparing
}

// A picture's pixels, from its address.
async function pixelsOf(url: string | undefined): Promise<ImageData | undefined> {
  if (!url) return undefined
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const g = canvas.getContext('2d', { willReadFrequently: true })
    if (!g) return undefined
    g.drawImage(image, 0, 0)
    return g.getImageData(0, 0, canvas.width, canvas.height)
  } catch {
    return undefined
  }
}

// An address for an item's picture.
export function iconUrl(item: ItemId): string {
  const metal = painted.get(item)
  if (metal) return metal
  // (A metal's base picture is never shown as it is: until it is painted, its stand-in is.)
  const file = getItem(item).metal === undefined ? styledUrl(iconFile(item)) : undefined
  if (file) return file
  let url = made.get(item)
  if (!url) {
    // Painted at SIZE, then taken down to 16 pixels a side (every other pixel), so it is pixel art of the same size as
    // every icon file and scales up the same.
    const canvas = document.createElement('canvas')
    canvas.width = SIZE
    canvas.height = SIZE
    const g = canvas.getContext('2d')
    if (g) gem(getItem(item).color)(g)
    const small = document.createElement('canvas')
    small.width = ICON_PIXELS
    small.height = ICON_PIXELS
    const s = small.getContext('2d')
    if (s) {
      s.imageSmoothingEnabled = false
      s.drawImage(canvas, 0, 0, ICON_PIXELS, ICON_PIXELS)
    }
    url = small.toDataURL()
    made.set(item, url)
  }
  return url
}

type Painter = (g: CanvasRenderingContext2D) => void

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`
// A colour made darker (amount below 1) or lighter (above 1).
const shade = (color: number, amount: number): string => {
  const channel = (shift: number): number => Math.max(0, Math.min(255, Math.round(((color >> shift) & 255) * amount)))
  return hex((channel(16) << 16) | (channel(8) << 8) | channel(0))
}
const rect = (g: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void => {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}

// A gem in a colour: the stand-in for any item without a picture of its own.
function gem(color: number): Painter {
  return (g) => {
    const diamond = (inset: number, fill: string): void => {
      g.fillStyle = fill
      g.beginPath()
      g.moveTo(16, inset)
      g.lineTo(32 - inset, 16)
      g.lineTo(16, 32 - inset)
      g.lineTo(inset, 16)
      g.closePath()
      g.fill()
    }
    diamond(3, shade(color, 0.5))
    diamond(6, hex(color))
    rect(g, shade(color, 1.35), 12, 11, 4, 3)
  }
}
