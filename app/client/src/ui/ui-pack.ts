import { interfaceScaleOn, type Graphics, type UiPack } from '../settings.ts'
import { UI_PACK_FILES, uiPackLayout } from './ui-pack-layout.ts'

// The UI pack the panels, slots, health bar, scroll bars and close buttons are drawn in (the Graphics settings).
// Default is the stylesheet as it is. Pixel art is Ryan's pieces under res/ui/material/: the first time it is chosen
// they are loaded, joined into one picture each (see ui-pack-layout.ts) and set on the root element as custom
// properties, with the numbers that draw them; then the ui-pixel class on the root element switches style.css over to
// them.

// Vite gives each file its address, in development and in a build.
const MATERIAL_PREFIX = '../../../../res/ui/material/'
const files = import.meta.glob('../../../../res/ui/material/**/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const fileUrls = new Map(Object.entries(files).map(([path, url]) => [path.slice(MATERIAL_PREFIX.length), url]))
const PIXEL_CLASS = 'ui-pixel'

// The pack last asked for: a call still loading the pieces when another is made gives way to it.
let wanted: UiPack = 'default'
// The pieces' loading, started the first time Pixel art is chosen: whether they were set on the page.
let loaded: Promise<boolean> | undefined

function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  return image.decode().then(() => image)
}

// Loads the pieces, joins each picture on a canvas and sets the pictures and their numbers on the root element (named
// --pack-…, they change nothing until the class is on). Whether it could: not if a piece is missing.
async function loadPack(): Promise<boolean> {
  const images = new Map<string, HTMLImageElement>()
  await Promise.all(
    UI_PACK_FILES.map(async (file) => {
      const url = fileUrls.get(file)
      if (url) images.set(file, await loadImage(url))
    }),
  )
  const layout = uiPackLayout((file) => {
    const image = images.get(file)
    return image ? { width: image.naturalWidth, height: image.naturalHeight } : undefined
  })
  if (!layout) return false
  const style = document.documentElement.style
  for (const picture of layout.pictures) {
    const canvas = document.createElement('canvas')
    canvas.width = picture.width
    canvas.height = picture.height
    const context = canvas.getContext('2d')
    if (!context) return false
    for (const piece of picture.pieces) context.drawImage(images.get(piece.file)!, piece.x, piece.y)
    style.setProperty(picture.property, `url(${canvas.toDataURL('image/png')})`)
  }
  for (const [property, value] of Object.entries(layout.properties)) style.setProperty(property, value)
  return true
}

// Draws the interface in a UI pack. Pixel art waits for its pieces the first time; if they cannot be loaded the page
// stays on Default and says so once in the console.
export async function setUiPack(pack: UiPack): Promise<void> {
  wanted = pack
  if (pack === 'default') {
    document.documentElement.classList.remove(PIXEL_CLASS)
    return
  }
  if (!loaded) {
    loaded = loadPack().catch(() => false)
    void loaded.then((ok) => {
      if (!ok) console.warn('The pixel art UI pack could not be loaded (res/ui/material/): the interface stays on Default.')
    })
  }
  const ok = await loaded
  if (ok && wanted === pack) document.documentElement.classList.add(PIXEL_CLASS)
}

// The interface's size and UI pack, as the Graphics settings have them: the size the screen offers nearest the one
// chosen (see interfaceScaleOn), which the game's interface and the main menu are zoomed by.
export function applyInterfaceLook(graphics: Graphics): void {
  document.documentElement.style.setProperty('--ui-scale', String(interfaceScaleOn(graphics.interfaceScale, window.devicePixelRatio)))
  void setUiPack(graphics.uiPack)
}
