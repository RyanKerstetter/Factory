import { button, el } from './dom.ts'
import type { Edits } from './edits.ts'

// The export: each data file with edits in it, its text as the file has it but for the numbers edited (so its layout is
// kept), to copy or download and put in its place in the repo; and a way to drop every edit.
export function exportPanel(edits: Edits, close: () => void): HTMLElement {
  const files = edits.changedFiles()
  const panel = el('div', 'export', el('div', 'card-head', el('h2', '', 'Export'), button('×', close, 'quiet')))
  if (files.length === 0) {
    panel.append(el('p', 'dim', 'No changes.'))
    return panel
  }
  panel.append(el('p', 'dim', `${edits.count} numbers edited. Each file keeps its layout: only the edited numbers change.`))
  for (const { file, text } of files) {
    const copy = button('Copy', () => {
      navigator.clipboard.writeText(text).then(
        () => (copy.textContent = 'Copied'),
        () => (copy.textContent = 'Copy failed'),
      )
    })
    const download = button('Download', () => {
      const link = el('a')
      link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
      link.download = file.split('/').at(-1)!
      document.body.append(link)
      link.click()
      link.remove()
      // (Let go of once the browser has started saving it.)
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    })
    const row = el('div', 'file', el('span', 'path', file), copy, download)
    row.dataset.file = file
    panel.append(row)
  }
  panel.append(
    el(
      'p',
      '',
      button('Reset all edits', () => edits.resetAll()),
    ),
  )
  return panel
}
