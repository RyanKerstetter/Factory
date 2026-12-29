// The data files the balance tool reads, as their text (so edits can go back into it: see json-numbers.ts), by their
// path from the repo ("data/mobs/goblin.json"). Vite reads them as the page loads, and loads the page again when one
// changes on disk.
const MOBS = import.meta.glob<string>('../../../data/mobs/*.json', { query: '?raw', import: 'default', eager: true })
const TOP = import.meta.glob<string>(
  [
    '../../../data/weapons.json',
    '../../../data/items.json',
    '../../../data/ammo.json',
    '../../../data/armor.json',
    '../../../data/armor-sets.json',
    '../../../data/accessories.json',
    '../../../data/food.json',
  ],
  { query: '?raw', import: 'default', eager: true },
)

export const DATA_FILES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries({ ...TOP, ...MOBS }).map(([path, text]) => [path.replace(/^(\.\.\/)+/, ''), text]),
)
