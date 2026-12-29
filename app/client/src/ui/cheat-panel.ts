import { ITEMS, STACK_SIZE, stackLimit, TELEPORT_PLACES, type ItemCategory, type ItemId, type TeleportPlace } from '@factory/shared'
import { button, element } from './dom.ts'
import { itemImage } from './icons.ts'
import { itemTip } from './item-tip.ts'

// The cheat panel (for testing; the host turns it on in the settings, with item spawning): beside the inventory, a
// teleport (a place picked from a list, and a button to go there: see TELEPORT_PLACES), and every item in the game, by
// kind, to take out of nothing (but what only flies: a projectile is never had). A click takes as many as the amount
// box says (1 to start with); with Shift, a whole stack. The search box narrows the list to the items whose names have
// what is typed in them.
export type CheatPanel = { root: HTMLElement }

// What each place to teleport to is called.
const PLACE_NAMES: Readonly<Record<TeleportPlace, string>> = {
  crypt: 'Ice crypt entrance',
  lich: "Frost lich's hall",
  pyramid: 'Pyramid entrance',
  golem: "Golem's hall",
}
// The place picked last, kept while the panel is made again.
let picked: TeleportPlace = TELEPORT_PLACES[0]

const MOST = 10_000
// The kinds in the order they are listed, and what each is called.
const KINDS: ReadonlyArray<[ItemCategory, string]> = [
  ['weapon', 'Weapons'],
  ['armor', 'Armour'],
  ['tool', 'Tools'],
  ['structure', 'Buildings'],
  ['food', 'Food'],
  ['plant', 'Plants'],
  ['animal', 'Animal'],
  ['mineral', 'Minerals'],
  ['material', 'Materials'],
  ['pet', 'Pets'],
]

export function createCheatPanel(give: (item: ItemId, count: number) => void, teleport: (to: TeleportPlace) => void): CheatPanel {
  const place = element('select', 'field-input cheat-panel-place')
  for (const key of TELEPORT_PLACES) {
    const option = element('option', '', PLACE_NAMES[key])
    option.value = key
    place.append(option)
  }
  place.value = picked
  // Picked, it lets go of the keyboard, so the keys walk again (and the arrow keys do not change the pick unseen).
  place.addEventListener('change', () => {
    picked = place.value as TeleportPlace
    place.blur()
  })
  const go = button('btn btn-small btn-primary', 'Teleport', () => teleport(picked))
  const search = element('input', 'field-input cheat-panel-search')
  search.placeholder = 'Search items'
  const amount = element('input', 'field-input cheat-panel-amount')
  amount.type = 'number'
  amount.min = '1'
  amount.max = String(MOST)
  amount.value = '1'
  amount.dataset.tip = 'How many a click takes (Shift + click: a whole stack)'
  // Typing here is not playing: the keys are kept from the game.
  for (const input of [place, search, amount]) input.addEventListener('keydown', (event) => event.stopPropagation())
  const list = element('div', 'recipe-list cheat-panel-list')
  const tiles: Array<{ tile: HTMLButtonElement; name: string }> = []
  const groups: Array<{ heading: HTMLElement; grid: HTMLElement; items: number[] }> = []
  for (const [category, title] of KINDS) {
    const items = ITEMS.filter((item) => item.category === category)
    if (items.length === 0) continue
    const grid = element('div', 'recipe-grid')
    const heading = element('h3', 'recipe-category', title)
    const group = { heading, grid, items: [] as number[] }
    for (const item of items) {
      const tile = button('recipe-tile', '', (event) => {
        const typed = Math.floor(Number(amount.value))
        const count = event.shiftKey ? stackLimit(item.id, STACK_SIZE) : Math.max(1, Math.min(MOST, Number.isFinite(typed) ? typed : 1))
        give(item.id, count)
      })
      tile.append(itemImage('slot-icon', item.id))
      tile.dataset.tip = itemTip(item.id)
      grid.append(tile)
      group.items.push(tiles.length)
      tiles.push({ tile, name: item.name.toLowerCase() })
    }
    groups.push(group)
    list.append(heading, grid)
  }
  search.addEventListener('input', () => {
    const wanted = search.value.trim().toLowerCase()
    for (const { tile, name } of tiles) tile.hidden = wanted !== '' && !name.includes(wanted)
    for (const group of groups) group.heading.hidden = group.grid.hidden = group.items.every((i) => tiles[i].tile.hidden)
  })
  const root = element(
    'section',
    'panel recipe-book cheat-panel',
    element('header', 'panel-header', element('h2', 'panel-title', 'Cheat panel')),
    element('div', 'cheat-panel-controls', place, go),
    element('div', 'cheat-panel-controls', search, amount),
    list,
  )
  return { root }
}
