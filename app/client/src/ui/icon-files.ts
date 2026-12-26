import type { IconStyle } from '../settings.ts'

// Which file under res/ an icon is drawn from, in each icon style (see the Graphics settings), and how it is scaled.

// The high resolution pictures are in a folder of their own, under the same paths as the pixel art's.
const PIXEL_FOLDER = 'icons/'
const HIGH_FOLDER = 'high-res-icons/'

// The file an icon (a path under res/) is drawn from in a style: in high resolution, the picture at the same path under
// high-res-icons/, if `has` it; else the pixel art's, as given. (What is not under icons/ has no other picture.)
export function iconPath(file: string, style: IconStyle, has: (path: string) => boolean): string {
  if (style !== 'high' || !file.startsWith(PIXEL_FOLDER)) return file
  const high = HIGH_FOLDER + file.slice(PIXEL_FOLDER.length)
  return has(high) ? high : file
}

// Pixel art is at most this many pixels a side: a picture as small is scaled up with hard edges, a bigger one smoothly.
const PIXEL_ART_MOST = 32

// Whether a picture this many pixels wide is drawn smooth (rather than as pixel art, with hard edges).
export function isSmoothPicture(width: number): boolean {
  return width > PIXEL_ART_MOST
}
