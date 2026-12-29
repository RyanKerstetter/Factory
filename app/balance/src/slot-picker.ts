import { el } from './dom.ts'

// One thing that can be picked: its key, name, picture (an element: an icon or a creature's picture) and a few words
// about it.
export type PickChoice = { key: string; name: string; image: HTMLElement; note?: string }

let open: { close(): void } | undefined

// A list to pick from under `anchor`, with a box to search it by name, and "None" first if `none`. Picking one (or
// "None", as undefined) calls `onChoose`; Escape or a click anywhere else closes it.
export function openPicker(
  anchor: HTMLElement,
  choices: readonly PickChoice[],
  current: string | undefined,
  onChoose: (key: string | undefined) => void,
  none = true,
): void {
  open?.close()
  const search = el('input', 'search')
  search.placeholder = 'Search'
  const list = el('div', 'choices')
  const root = el('div', 'picker', search, list)
  const show = (): void => {
    const words = search.value.trim().toLowerCase()
    const rows: HTMLElement[] = []
    if (none && !words) rows.push(row(undefined, el('span', 'icon-none'), 'None', undefined))
    for (const choice of choices) if (!words || choice.name.toLowerCase().includes(words)) rows.push(row(choice.key, choice.image, choice.name, choice.note))
    list.replaceChildren(...rows)
  }
  const row = (key: string | undefined, image: HTMLElement, name: string, note: string | undefined): HTMLElement => {
    const made = el('button', `choice${key === current ? ' is-current' : ''}`, image, el('span', 'grow', name), note ? el('span', 'dim', note) : undefined)
    made.type = 'button'
    made.addEventListener('click', () => {
      close()
      onChoose(key)
    })
    return made
  }
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close()
  }
  const onDown = (event: MouseEvent): void => {
    if (!root.contains(event.target as Node)) close()
  }
  const close = (): void => {
    root.remove()
    document.removeEventListener('keydown', onKey)
    document.removeEventListener('mousedown', onDown, true)
    open = undefined
  }
  search.addEventListener('input', show)
  show()
  document.body.append(root)
  // Under what was clicked, kept on the screen.
  const at = anchor.getBoundingClientRect()
  const left = Math.min(at.left, window.innerWidth - root.offsetWidth - 8)
  const below = at.bottom + 4
  root.style.left = `${Math.max(8, left)}px`
  root.style.top = `${below + root.offsetHeight > window.innerHeight - 8 ? Math.max(8, at.top - root.offsetHeight - 4) : below}px`
  document.addEventListener('keydown', onKey)
  document.addEventListener('mousedown', onDown, true)
  open = { close }
  search.focus()
}
