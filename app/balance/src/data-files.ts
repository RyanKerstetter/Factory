// The data files the balance tool reads, as their text (so edits can go back into it: see json-numbers.ts), by their
// path from the repo ("data/creatures/mobs/goblin.json"). Vite reads them as the page loads, and loads the page again
// when one changes on disk.
const MOBS = import.meta.glob<string>('../../../data/creatures/mobs/*.json', { query: '?raw', import: 'default', eager: true })
const TOP = import.meta.glob<string>(
  [
    '../../../data/items/weapons.json',
    '../../../data/items/items.json',
    '../../../data/items/ammo.json',
    '../../../data/items/armor.json',
    '../../../data/items/armor-sets.json',
    '../../../data/items/accessories.json',
    '../../../data/items/food.json',
  ],
  { query: '?raw', import: 'default', eager: true },
)

export const DATA_FILES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries({ ...TOP, ...MOBS }).map(([path, text]) => [path.replace(/^(\.\.\/)+/, ''), text]),
)
