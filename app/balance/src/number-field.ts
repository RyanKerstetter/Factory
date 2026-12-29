import type { Edits } from './edits.ts'
import { parseEdit } from './edits.ts'
import { formatNumber } from './json-numbers.ts'
import { el } from './dom.ts'

// A number in a data file, shown where it is used and edited there: whatever is typed that is a number goes into the
// edits at once (and everything shown is worked out again); what is not yet one is marked and left out. Edited, it is
// marked, and Escape puts back the file's own number. A number the file leaves out shows `fallback`: a number (what
// the game takes without it) can be typed over where the object it goes in is, adding it to the file; text just shows.
//
// The page is drawn again on every change (see main.ts), so each field says which number it is (`data-file`,
// `data-path`): the one being typed in is found again, and keeps its text and caret.
export function numberField(edits: Edits, file: string, path: string, fallback: number | string = '—'): HTMLElement {
  const given = edits.value(file, path)
  const addable = given === undefined && typeof fallback === 'number' && edits.canAdd(file, path)
  if (given === undefined && !addable) return el('span', 'dim', String(fallback))
  const value = given ?? (fallback as number)
  const input = el('input', `num${edits.isEdited(file, path) ? ' is-edited' : addable ? ' is-default' : ''}`)
  input.type = 'text'
  input.inputMode = 'decimal'
  input.spellcheck = false
  input.value = formatNumber(value)
  input.size = Math.max(2, input.value.length + 1)
  input.dataset.file = file
  input.dataset.path = path
  const original = edits.original(file, path)
  input.title = edits.isEdited(file, path)
    ? `In the file: ${original === undefined ? 'nothing (the game takes ' + formatNumber(fallback as number) + ')' : formatNumber(original)} (Esc puts it back)`
    : addable
      ? `Not in ${file}: the game takes ${formatNumber(value)}. Type to add it.`
      : `${file}: ${path}`
  input.addEventListener('input', () => {
    const typed = parseEdit(input.value)
    input.classList.toggle('is-bad', typed === undefined)
    if (typed !== undefined) edits.set(file, path, typed, typeof fallback === 'number' ? fallback : undefined)
  })
  input.addEventListener('keydown', (event) => {
    // (Let go of first, so the page drawn again on the reset shows the file's number, not what was typed.)
    if (event.key === 'Escape') {
      input.blur()
      edits.reset(file, path)
    }
    if (event.key === 'Enter') input.blur()
  })
  input.addEventListener('focus', () => input.select())
  return input
}
