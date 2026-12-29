import { getItem, type ItemId } from '@factory/shared'
import { button, element } from './dom.ts'
import { itemImage } from './icons.ts'
import { timesFor } from './recipe-book.ts'

// What is being made by hand, at the foot of the inventory's panel: a bar that fills as it is made, and under it a tile for each
// recipe that waits (the one being made included) with how many of it do. A click on one calls it off: one of them,
// five with Shift, all with Ctrl, as Craft asks for them.

// A recipe waiting to be made by hand: what it makes, and how many times over it waits.
export type HandCraft = { recipe: number; output: ItemId; count: number }

export type HandCraftView = {
  readonly root: HTMLElement
  // What waits, the one being made first; nothing hides it.
  show(waiting: readonly HandCraft[]): void
  // How far along the one being made is (0 to 1), every frame, so its bar fills smoothly.
  setProgress(fraction: number): void
}

export function createHandCraftView(onCancel: (recipe: number, times: number) => void): HandCraftView {
  const fill = element('div', 'gauge-fill is-plain')
  const name = element('span', 'gauge-text')
  const queue = element('div', 'recipe-grid')
  const gauge = element('div', 'gauge', element('span', 'gauge-label', 'Making'), element('div', 'gauge-bar', fill), name)
  const root = element('div', 'hand-craft', gauge, queue)
  root.hidden = true
  // A recipe's tile stays the same one for as long as it waits, so a click is never lost to it being made again under
  // the mouse.
  const tiles = new Map<number, { tile: HTMLElement; count: HTMLElement }>()
  let shown = ''

  const tileOf = ({ recipe, output }: HandCraft): { tile: HTMLElement; count: HTMLElement } => {
    const made = tiles.get(recipe)
    if (made) return made
    const count = element('span', 'recipe-tile-count')
    const tile = button('recipe-tile', '', (event) => onCancel(recipe, timesFor(event)))
    tile.append(itemImage('slot-icon', output), count)
    tile.dataset.tip = `${getItem(output).name}\nClick to cancel one (Shift: five, Ctrl: all)`
    tiles.set(recipe, { tile, count })
    return { tile, count }
  }

  return {
    root,
    show(waiting) {
      const key = JSON.stringify(waiting)
      if (key === shown) return
      shown = key
      root.hidden = waiting.length === 0
      if (waiting.length > 0) name.textContent = getItem(waiting[0].output).name
      for (const recipe of tiles.keys()) if (!waiting.some((one) => one.recipe === recipe)) tiles.delete(recipe)
      const row = waiting.map((one) => {
        const { tile, count } = tileOf(one)
        count.textContent = one.count > 1 ? String(one.count) : ''
        return tile
      })
      // (Only when which there are has changed: a tile put back in its place loses the click that is on it.)
      if (row.length !== queue.children.length || row.some((tile, i) => tile !== queue.children[i])) queue.replaceChildren(...row)
    },
    setProgress(fraction) {
      fill.style.transform = `scaleX(${Math.min(1, Math.max(0, fraction))})`
    },
  }
}
