import { el } from './dom.ts'
import type { Data } from './rules.ts'

// The game's item icons (res/icons/: its `icon` in items.json), drawn sharp: pixel art, the one bit of it in the tool.
const ICONS = import.meta.glob<string>('../../../res/icons/**/*.png', { query: '?url', import: 'default', eager: true })

// The URL of an item's icon, or '' for one with none.
export function iconUrl(data: Data, item: string): string {
  const icon = data.items.find((one) => one.key === item)?.icon
  return icon ? (ICONS[`../../../res/${icon}`] ?? '') : ''
}

// An item's icon as an image (or an empty square, for one with none).
export function iconOf(data: Data, item: string | undefined, small = false): HTMLElement {
  const url = item ? iconUrl(data, item) : ''
  if (!url) return el('span', 'icon-none')
  const image = el('img', `icon${small ? ' small' : ''}`)
  image.src = url
  image.alt = ''
  return image
}

// An item's name (its key, for one not in items.json).
export function itemName(data: Data, item: string): string {
  return data.items.find((one) => one.key === item)?.name ?? item
}
