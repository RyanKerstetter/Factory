import { el, short } from './dom.ts'
import type { Edits } from './edits.ts'
import { iconOf, itemName } from './icons.ts'
import { numberField } from './number-field.ts'
import { picture } from './pictures.ts'
import { attackName, KILL_CAP, killCreature, playerStats, weaponAttacks, type Kill } from './rules.ts'
import type { Choices } from './state.ts'

// The grid: a row for every weapon attack (each kind it shoots its own), a column for every creature, and in each cell
// how many of that attack kill that creature, with what each hit does after its armour; coloured from one hit (green)
// to many (red). A whole set worn in the duel adds its attack to every cell. A click on a cell opens the duel on it.

export function gridView(edits: Edits, choices: Choices, openDuel: (weapon: string, ammo: string | undefined, creature: string) => void): HTMLElement {
  const data = edits.data()
  const stats = playerStats(data, choices.now.loadout)
  const rows = weaponAttacks(data)
  const creatures = Object.keys(data.mobs)
  const setNames = stats.sets.map((key) => data.sets[key]?.name ?? key)
  const head = el(
    'div',
    'grid-head',
    stats.attack !== 0
      ? `Your gear adds ${stats.attack > 0 ? '+' : ''}${stats.attack} to every hit (${setNames.join(', ')} set worn whole). Change it in the duel.`
      : 'No set that adds attack is worn: hits are as the weapons have them. Pick your gear in the duel.',
  )

  const corner = el('th', 'corner row', el('div', 'dim', 'Weapon attack'), el('div', 'dim', 'hits to kill · each hit'))
  const headRow = el('tr', '', corner)
  for (const key of creatures) {
    const mob = data.mobs[key]
    const image = el('img', 'picture')
    image.src = picture(key)
    image.alt = ''
    const file = `data/creatures/mobs/${key}.json`
    headRow.append(
      el(
        'th',
        '',
        image,
        el('div', '', String(mob.name ?? key)),
        el('div', 'stat', el('span', 'label', 'HP'), numberField(edits, file, 'hp')),
        el('div', 'stat', el('span', 'label', 'Armour'), numberField(edits, file, 'armor')),
      ),
    )
  }
  const body = el('tbody')
  let last = ''
  for (const row of rows) {
    const label = el(
      'th',
      'row',
      el(
        'div',
        'row-name',
        row.weapon === last ? el('span', 'icon-none') : iconOf(data, row.weapon),
        el(
          'div',
          '',
          el('div', '', row.weapon === last ? '' : row.name),
          el(
            'div',
            'dim',
            attackName(row),
            row.ammo ? ` · ${itemName(data, row.ammo)}` : '',
            ' · dmg ',
            ...row.hits.map((hit) => numberField(edits, 'data/items/weapons.json', `${hit.path}/damage`)),
          ),
        ),
      ),
    )
    const line = el('tr', '', label)
    for (const key of creatures) {
      const mob = data.mobs[key]
      const kill = killCreature(row, stats.attack, { hp: Number(mob.hp ?? 0), armor: Number(mob.armor ?? 0) })
      const cell = el('td', 'cell', ...cellText(kill))
      cell.style.background = colourOf(kill)
      cell.title = kill
        ? `${row.name} (${attackName(row)}${row.ammo ? `, ${itemName(data, row.ammo)}` : ''}) on ${String(mob.name ?? key)}: ${row.hits.map((hit) => hit.damage).join(' / ')}${stats.attack ? ` + ${stats.attack}` : ''} − ${String(mob.armor ?? 0)} armour = ${kill.perHit.join(' / ')} a hit${kill.poisonDealt ? `, ${kill.poisonDealt} poison` : ''}; ${kill.capped ? `${KILL_CAP}+` : kill.hits} hits, ${short(kill.seconds)} s`
        : 'No damage'
      cell.addEventListener('click', () => openDuel(row.weapon, row.ammo, key))
      line.append(cell)
    }
    body.append(line)
    last = row.weapon
  }
  const table = el('table', 'grid', el('thead', '', headRow), body)
  const scroll = el('div', 'grid-scroll', table)
  scroll.dataset.scroll = 'grid'
  return el('div', 'view', head, scroll)
}

// A cell's text: the hits to kill, and under it each hit (and the poison).
function cellText(kill: Kill | undefined): HTMLElement[] {
  if (!kill) return [el('div', 'hits dim', '—')]
  return [
    el('div', 'hits', kill.capped ? `${KILL_CAP}+` : String(kill.hits)),
    el('div', 'per', `${kill.perHit.join(' ')}${kill.poisonDealt ? ` +${kill.poisonDealt} poison` : ''}`),
  ]
}

// A cell's colour: one hit green, KILL_CAP and more red, in between on a log scale.
function colourOf(kill: Kill | undefined): string {
  if (!kill) return 'transparent'
  const t = kill.capped ? 1 : Math.log(kill.hits) / Math.log(KILL_CAP)
  return `hsl(${Math.round(130 * (1 - Math.min(1, t * 1.6)))} 38% ${24 + 4 * (1 - t)}%)`
}
