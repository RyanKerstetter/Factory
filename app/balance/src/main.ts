import './style.css'
import { DATA_FILES } from './data-files.ts'
import { button, el } from './dom.ts'
import { duelView } from './duel-view.ts'
import { Edits, parseEdit } from './edits.ts'
import { exportPanel } from './export-view.ts'
import { gridView } from './grid-view.ts'
import { picture } from './pictures.ts'
import { Choices, type Choice } from './state.ts'

// The balance tool: every weapon attack against every creature (the grid), and one fight both ways in your gear (the
// duel), with every number in them editable and the files changed exported (see docs/adding-content.md). The page is
// drawn afresh on every change; the number being typed in keeps its text and caret, and what scrolls keeps its place.

const app = document.getElementById('app')!
// A data file that is not JSON (saved by hand halfway through a change) is named, with where, until it is put right
// (Vite loads the page again when it is).
let made: Edits | undefined
try {
  made = new Edits(DATA_FILES, localStorage)
} catch (error) {
  app.replaceChildren(el('div', 'nothing', el('h2', '', 'A data file cannot be read'), el('p', '', error instanceof Error ? error.message : String(error))))
  throw error
}
const edits = made
const first = edits.data()
const fallback: Choice = {
  view: 'grid',
  loadout: { accessories: [], effects: [] },
  weapons: Object.keys(first.weapons)
    .filter((key) => typeof first.weapons[key] === 'object')
    .slice(0, 1)
    .map((weapon) => ({ weapon })),
  creature: Object.keys(first.mobs)[0] ?? '',
}
const choices = new Choices(localStorage, fallback)
let exporting = false

// The duel on a creature, with a weapon among yours (added if it is not, with what it shoots), all else kept.
function openDuel(weapon: string, ammo: string | undefined, creature: string): void {
  const weapons = choices.now.weapons
  const has = weapons.some((one) => one.weapon === weapon && one.ammo === ammo)
  choices.set({ view: 'duel', creature, weapons: has ? weapons : [{ weapon, ...(ammo ? { ammo } : {}) }, ...weapons] })
}

function topbar(): HTMLElement {
  const tab = (view: Choice['view'], label: string): HTMLElement =>
    button(label, () => choices.set({ view }), `tab${choices.now.view === view ? ' is-on' : ''}`)
  const files = edits.changedFiles().length
  return el(
    'div',
    'topbar',
    el('span', 'title', 'Balance'),
    tab('grid', 'Grid'),
    tab('duel', 'Duel'),
    el('span', 'spacer'),
    el('span', 'dim', edits.count > 0 ? `${edits.count} edited` : 'No edits'),
    button(files > 0 ? `Export (${files} file${files === 1 ? '' : 's'})` : 'Export', () => {
      exporting = !exporting
      render()
    }),
  )
}

function render(): void {
  // What is being typed in, and where everything scrolls to.
  const active = document.activeElement
  const focus =
    active instanceof HTMLInputElement && active.dataset.path
      ? {
          file: active.dataset.file,
          path: active.dataset.path,
          nth: [...document.querySelectorAll<HTMLInputElement>('input.num')]
            .filter((one) => one.dataset.file === active.dataset.file && one.dataset.path === active.dataset.path)
            .indexOf(active),
          text: active.value,
          start: active.selectionStart,
          end: active.selectionEnd,
        }
      : undefined
  const scrolls = [...document.querySelectorAll<HTMLElement>('[data-scroll]')].map((one) => [one.dataset.scroll, one.scrollTop, one.scrollLeft] as const)

  const view = choices.now.view === 'duel' ? duelView(edits, choices) : gridView(edits, choices, openDuel)
  app.replaceChildren(topbar(), view)
  if (exporting)
    app.append(
      exportPanel(edits, () => {
        exporting = false
        render()
      }),
    )

  for (const [name, top, left] of scrolls) {
    const again = document.querySelector<HTMLElement>(`[data-scroll="${name}"]`)
    if (again) Object.assign(again, { scrollTop: top, scrollLeft: left })
  }
  if (focus) {
    const same = [...document.querySelectorAll<HTMLInputElement>('input.num')].filter(
      (one) => one.dataset.file === focus.file && one.dataset.path === focus.path,
    )
    const input = same[Math.max(0, focus.nth)] ?? same[0]
    if (input) {
      input.focus()
      input.value = focus.text
      input.classList.toggle('is-bad', parseEdit(focus.text) === undefined)
      input.setSelectionRange(focus.start, focus.end)
    }
  }
}

edits.onChange(render)
choices.onChange(render)
render()

// For the browser check (bench/browser/balance.mjs).
Object.assign(window, { balance: { edits, choices, picture } })
