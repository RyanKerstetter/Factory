import { ACCESSORY_SLOTS, CHARGE_TICKS, TPS } from '@factory/shared'
import { button, el, short } from './dom.ts'
import type { Edits } from './edits.ts'
import { iconOf, itemName } from './icons.ts'
import { numberField } from './number-field.ts'
import { picture } from './pictures.ts'
import {
  creatureAttacks,
  effectChoices,
  hitOnPlayer,
  hitsToDown,
  KILL_CAP,
  killCreature,
  playerStats,
  attackName,
  weaponAttacks,
  weaponName,
  withEffect,
  type Data,
  type EffectChoice,
  type Loadout,
  type PlayerStats,
} from './rules.ts'
import { openPicker, type PickChoice } from './slot-picker.ts'
import type { Choice, Choices } from './state.ts'

// The duel: your card on the left (your weapons, armour, accessories and what is working on you, picked by clicking
// them, and what they come to), the creature's card on the right, and between them the fight both ways: your attacks on
// it above, its attacks on you below, each with its damage before and after everything that changes it.

const ARMOR_PARTS = [
  ['head', 'Helmet'],
  ['body', 'Chestplate'],
  ['feet', 'Boots'],
] as const
// What each of a set's bonuses gives, in words.
const SET_BONUSES = [
  ['attack', 'attack on every hit'],
  ['health', 'health'],
  ['armor', 'armour'],
  ['healOnHit', 'health back for each one an attack hurts'],
] as const

// What an effect is, in a few words.
const KIND_NAMES: Readonly<Record<EffectChoice['kind'], string>> = {
  armor: 'armour',
  regen: 'regen a second',
  poison: 'poison a second',
  truesight: 'health, for good',
}

export function duelView(edits: Edits, choices: Choices): HTMLElement {
  const data = edits.data()
  const now = choices.now
  const creature = data.mobs[now.creature] ? now.creature : Object.keys(data.mobs)[0]
  const stats = playerStats(data, now.loadout)
  const weapons = now.weapons.filter((one) => isWeapon(data, one.weapon))
  return el(
    'div',
    'duel',
    yourCard(edits, data, choices, now, stats, weapons),
    breakdown(edits, data, creature, stats, weapons),
    theirCard(edits, data, choices, creature),
  )
}

// Whether weapons.json has a weapon of that key.
function isWeapon(data: Data, key: string): boolean {
  const entry = data.weapons[key]
  return entry !== null && typeof entry === 'object'
}

// The kinds a weapon shoots (none for one that shoots nothing).
function ammoOf(data: Data, weapon: string): string[] {
  const ammo = (data.weapons[weapon] as { ammo?: string | string[] } | undefined)?.ammo
  return ammo === undefined ? [] : [ammo].flat()
}

// ---- your card

function yourCard(edits: Edits, data: Data, choices: Choices, now: Choice, stats: PlayerStats, weapons: Choice['weapons']): HTMLElement {
  const loadout = now.loadout
  const wear = (change: Partial<Loadout>): void => choices.set({ loadout: { ...loadout, ...change } })
  const card = el('div', 'card', el('div', 'card-head', el('h2', '', 'You')))
  card.dataset.scroll = 'you'

  // Weapons: as many as you like, each with what it shoots.
  card.append(el('h3', '', 'Weapons'))
  for (const one of weapons) {
    const ammo = ammoOf(data, one.weapon)
    const shooting = one.ammo && ammo.includes(one.ammo) ? one.ammo : ammo[0]
    const ammoButton =
      ammo.length > 0
        ? button(
            el('span', 'ammo', iconOf(data, shooting, true), shooting ? itemName(data, shooting) : 'None'),
            (event) =>
              openPicker(
                event.currentTarget as HTMLElement,
                ammo.map((key) => ({ key, name: itemName(data, key), image: iconOf(data, key), note: ammoNote(data, key) })),
                shooting,
                (key) => {
                  if (!key) return
                  const next = [...now.weapons]
                  next[now.weapons.indexOf(one)] = { weapon: one.weapon, ammo: key }
                  choices.set({ weapons: next })
                },
                false,
              ),
            'quiet',
          )
        : undefined
    card.append(
      el(
        'div',
        'item-row',
        iconOf(data, one.weapon),
        el('span', 'grow', weaponName(data, one.weapon)),
        ammoButton,
        button('×', () => choices.set({ weapons: now.weapons.filter((other) => other !== one) }), 'quiet'),
      ),
    )
  }
  card.append(
    button('+ Add weapon', (event) =>
      openPicker(
        event.currentTarget as HTMLElement,
        Object.keys(data.weapons)
          .filter((key) => isWeapon(data, key))
          .map((key) => ({ key, name: weaponName(data, key), image: iconOf(data, key), note: weaponNote(data, key) })),
        undefined,
        (key) => key && choices.set({ weapons: [...now.weapons, { weapon: key, ...(ammoOf(data, key)[0] ? { ammo: ammoOf(data, key)[0] } : {}) }] }),
        false,
      ),
    ),
  )

  // Armour: a quick swap to a whole set (or to none), then a piece for each part, its defence beside it.
  const swaps = el('div', 'swaps')
  for (const [key, set] of Object.entries(data.sets)) {
    const pieces = Object.fromEntries(ARMOR_PARTS.map(([part]) => [part, set.pieces.find((piece) => data.armor[piece]?.slot === part)]))
    swaps.append(button(set.name ?? key, () => wear(pieces), `chip${stats.sets.includes(key) ? ' is-on' : ''}`))
  }
  swaps.append(button('None', () => wear({ head: undefined, body: undefined, feet: undefined }), 'chip'))
  card.append(el('div', 'section-head', el('h3', '', 'Armour'), swaps))
  for (const [part, label] of ARMOR_PARTS) {
    const worn = loadout[part]
    card.append(
      el(
        'div',
        'slot-row',
        slot(label, worn ? itemName(data, worn) : 'None', iconOf(data, worn), (anchor) =>
          openPicker(
            anchor,
            Object.entries(data.armor)
              .filter(([, piece]) => piece.slot === part)
              .map(([key, piece]) => ({ key, name: itemName(data, key), image: iconOf(data, key), note: `defence ${piece.defense}` })),
            worn,
            (key) => wear({ [part]: key }),
          ),
        ),
        worn && data.armor[worn]
          ? el('span', 'slot-stat', el('span', 'label', 'Defence'), numberField(edits, 'data/items/armor.json', `${worn}/defense`))
          : undefined,
      ),
    )
  }

  // Accessories: as many slots as the game has, each kind once.
  card.append(el('h3', '', 'Accessories'))
  const accessories = el('div', 'accessories')
  for (let i = 0; i < ACCESSORY_SLOTS; i++) {
    const worn = loadout.accessories[i]
    const others = loadout.accessories.filter((_, j) => j !== i)
    const cell = el(
      'div',
      '',
      slot('Accessory', worn ? itemName(data, worn) : 'None', iconOf(data, worn), (anchor) =>
        openPicker(
          anchor,
          Object.keys(data.accessories)
            .filter((key) => !others.includes(key))
            .map((key) => ({ key, name: itemName(data, key), image: iconOf(data, key), note: accessoryNote(data, key) })),
          worn,
          (key) => {
            const next = [...loadout.accessories]
            if (key) next[i < next.length ? i : next.length] = key
            else next.splice(i, 1)
            wear({ accessories: next })
          },
        ),
      ),
    )
    if (worn && data.accessories[worn]) {
      const fields = el('div', 'fields')
      for (const [name, label] of [
        ['armor', 'Armour'],
        ['regen', 'Regen'],
      ] as const) {
        fields.append(el('span', 'label', label), numberField(edits, 'data/items/accessories.json', `${worn}/${name}`, 0))
      }
      fields.style.marginLeft = '0'
      cell.append(fields)
    }
    accessories.append(cell)
  }
  card.append(accessories)

  // What is working on you: one list, added to from everything a food or potion can do, one of each kind at a time.
  card.append(el('h3', '', 'Active effects'))
  const effects = effectChoices(data)
  for (const key of loadout.effects) {
    const effect = effects.find((choice) => choice.key === key)
    if (!effect) continue
    const seconds = data.food[key]?.seconds
    card.append(
      el(
        'div',
        'item-row',
        iconOf(data, key),
        el(
          'span',
          'grow',
          itemName(data, key),
          el(
            'div',
            'dim',
            numberField(edits, 'data/items/food.json', effect.path),
            ` ${KIND_NAMES[effect.kind]}`,
            seconds !== undefined ? ' for ' : '',
            seconds !== undefined ? numberField(edits, 'data/items/food.json', `${key}/seconds`) : '',
            seconds !== undefined ? ' s' : '',
          ),
        ),
        button('×', () => wear({ effects: loadout.effects.filter((one) => one !== key) }), 'quiet'),
      ),
    )
  }
  card.append(
    button('+ Add effect', (event) =>
      openPicker(
        event.currentTarget as HTMLElement,
        effects.map((effect): PickChoice => {
          const replaces = loadout.effects.find((one) => one !== effect.key && effects.find((choice) => choice.key === one)?.kind === effect.kind)
          return {
            key: effect.key,
            name: itemName(data, effect.key),
            image: iconOf(data, effect.key),
            note: `${short(effect.amount)} ${KIND_NAMES[effect.kind]}${replaces ? ` · in place of ${itemName(data, replaces)}` : ''}`,
          }
        }),
        undefined,
        (key) => key && wear(withEffect(loadout, key, data)),
        false,
      ),
    ),
  )

  // The bonus of the set worn whole, if one is: what it gives, each number editable.
  card.append(el('h3', '', 'Set bonus'))
  if (stats.sets.length === 0) card.append(el('p', 'dim set-bonus', 'None: wear every piece of a set (or swap to one above) for its bonus.'))
  for (const key of stats.sets) {
    const set = data.sets[key]
    const bonus = el('div', 'set-bonus', el('div', 'set-name', `${set.name ?? key} set, worn whole`))
    for (const [name, what] of SET_BONUSES) {
      if (set[name] !== undefined) bonus.append(el('div', 'bonus-line', '+', numberField(edits, 'data/items/armor-sets.json', `${key}/${name}`), ` ${what}`))
    }
    card.append(bonus)
  }

  // What it all comes to, before and after.
  card.append(el('h3', '', 'Totals'))
  const parts = (named: Array<[number, string]>, total: number): string => {
    const shown = named.filter(([value], i) => value !== 0 || i === 0)
    return `${shown.map(([value, name]) => `${short(value)} ${name}`).join(' + ')} = ${short(total)}`
  }
  const armor = stats.armorParts
  const health = stats.healthParts
  card.append(
    el(
      'div',
      'sum',
      el('span', 'label', 'Armour'),
      el(
        'span',
        '',
        parts(
          [
            [armor.worn, 'worn'],
            [armor.set, 'set'],
            [armor.accessories, 'accessories'],
            [armor.effect, 'effect'],
          ],
          stats.armor,
        ),
      ),
      el('span', 'label', 'Health'),
      el(
        'span',
        '',
        parts(
          [
            [health.base, 'base'],
            [health.truesight, 'truesight'],
            [health.set, 'set'],
          ],
          stats.health,
        ),
      ),
      el('span', 'label', 'Attack bonus'),
      el('span', '', `${stats.attack >= 0 ? '+' : ''}${short(stats.attack)} to every hit`),
      el('span', 'label', 'Regen'),
      el('span', '', `${short(stats.regen)} a second`),
      el('span', 'label', 'Heal on hit'),
      el('span', '', short(stats.healOnHit)),
    ),
  )
  return card
}

// A slot: what goes there, what is in it, its picture; a click opens what can go in it.
function slot(kind: string, name: string, image: HTMLElement, open: (anchor: HTMLElement) => void): HTMLElement {
  const made = el('button', 'slot', image, el('span', 'slot-what', el('span', 'slot-kind', kind), el('span', '', name)))
  made.type = 'button'
  made.addEventListener('click', () => open(made))
  return made
}

function weaponNote(data: Data, key: string): string {
  const entry = data.weapons[key] as { combo?: Array<{ damage?: number }>; charged?: { damage?: number } }
  return `dmg ${(entry.combo ?? []).map((step) => step.damage ?? 0).join(' ')}${entry.charged ? ` / ${entry.charged.damage ?? 0}` : ''}`
}
function ammoNote(data: Data, key: string): string {
  const ammo = data.ammo[key]
  return ammo?.poison ? `poison ${ammo.poison}/s for ${ammo.seconds ?? 0} s` : ''
}
function accessoryNote(data: Data, key: string): string {
  const accessory = data.accessories[key]
  return [accessory.armor ? `armour ${accessory.armor}` : '', accessory.regen ? `regen ${accessory.regen}/s` : ''].filter(Boolean).join(' · ')
}

// ---- the creature's card

function theirCard(edits: Edits, data: Data, choices: Choices, creature: string): HTMLElement {
  const mob = data.mobs[creature]
  const file = `data/creatures/mobs/${creature}.json`
  const image = el('img', 'creature-picture')
  image.src = picture(creature)
  image.alt = ''
  const change = button('Change', (event) =>
    openPicker(
      event.currentTarget as HTMLElement,
      Object.entries(data.mobs).map(([key, one]) => {
        const small = el('img', 'picture')
        small.src = picture(key)
        return { key, name: String(one.name ?? key), image: small, note: `hp ${String(one.hp ?? 0)} · armour ${String(one.armor ?? 0)}` }
      }),
      creature,
      (key) => key && choices.set({ creature: key }),
      false,
    ),
  )
  const card = el(
    'div',
    'card',
    el('div', 'card-head', el('h2', '', String(mob.name ?? creature)), change),
    image,
    el('div', 'stats', el('span', 'label', 'Health'), numberField(edits, file, 'hp'), el('span', 'label', 'Armour'), numberField(edits, file, 'armor')),
    el('p', 'dim', `${creatureAttacks(creature, mob).length} attacks · ${file}`),
  )
  card.dataset.scroll = 'them'
  return card
}

// ---- the fight both ways

function breakdown(edits: Edits, data: Data, creature: string, stats: PlayerStats, weapons: Choice['weapons']): HTMLElement {
  const mob = data.mobs[creature]
  const name = String(mob.name ?? creature)
  const hp = Number(mob.hp ?? 0)
  const armor = Number(mob.armor ?? 0)
  const file = `data/creatures/mobs/${creature}.json`

  // Your attacks on it.
  const rows = weaponAttacks(data)
  const yours = el(
    'table',
    'breakdown-table',
    el(
      'thead',
      '',
      el(
        'tr',
        '',
        ...[
          'Attack',
          'Damage',
          '+ Gear',
          'Before armour',
          '− Its armour',
          '= Hit',
          'Poison',
          'Hits to kill',
          'Seconds',
          'Windup',
          'Next',
          'Cooldown',
          'Charge',
        ].map((head) => el('th', '', head)),
      ),
    ),
  )
  const yourBody = el('tbody')
  for (const one of weapons) {
    const ammo = ammoOf(data, one.weapon)
    const shooting = one.ammo && ammo.includes(one.ammo) ? one.ammo : ammo[0]
    const mine = rows.filter((row) => row.weapon === one.weapon && (row.ammo === undefined || row.ammo === shooting))
    mine.forEach((row, i) => {
      const kill = killCreature(row, stats.attack, { hp, armor })
      const poison = row.ammo && data.ammo[row.ammo]?.poison !== undefined
      // A line for each of its hits (a combo's, one after the other), the kill on the first.
      row.hits.forEach((hit, nth) => {
        const cells = [
          el('td', '', numberField(edits, 'data/items/weapons.json', `${hit.path}/damage`)),
          el('td', 'op', `+${short(stats.attack)}`),
          el('td', '', short(hit.damage + stats.attack)),
          el('td', 'op', `−${short(armor)}`),
          el('td', 'result', kill ? String(kill.perHit[nth]) : '—'),
        ]
        const times = [
          el('td', '', numberField(edits, 'data/items/weapons.json', `${hit.path}/windup`, 0)),
          el('td', '', row.kind !== 'charged' && nth < row.hits.length - 1 ? numberField(edits, 'data/items/weapons.json', `${hit.path}/chain`) : ''),
          el('td', '', numberField(edits, 'data/items/weapons.json', `${hit.path}/cooldown`, 0)),
          el('td', '', row.kind === 'charged' ? numberField(edits, 'data/items/weapons.json', `${hit.path}/charge`, CHARGE_TICKS / TPS) : ''),
        ]
        if (nth > 0) {
          yourBody.append(el('tr', '', el('td', 'dim', `then ${nth + 1}`), ...cells, el('td'), el('td'), el('td'), ...times))
          return
        }
        yourBody.append(
          el(
            'tr',
            i === 0 ? 'weapon-start' : '',
            el(
              'td',
              '',
              el(
                'span',
                'row-name',
                iconOf(data, one.weapon, true),
                `${row.name} · ${attackName(row)}`,
                row.ammo ? el('span', 'dim', ` (${itemName(data, row.ammo)})`) : '',
              ),
            ),
            ...cells,
            el(
              'td',
              '',
              poison
                ? el(
                    'span',
                    '',
                    numberField(edits, 'data/items/ammo.json', `${row.ammo}/poison`),
                    '/s × ',
                    numberField(edits, 'data/items/ammo.json', `${row.ammo}/seconds`),
                    ` s → ${kill?.poisonDealt ?? 0}`,
                  )
                : el('span', 'dim', '—'),
            ),
            el('td', 'result', kill ? (kill.capped ? `${KILL_CAP}+` : String(kill.hits)) : '—'),
            el('td', '', kill ? short(kill.seconds) : '—'),
            ...times,
          ),
        )
      })
    })
  }
  yours.append(yourBody)
  const topScroll = el('div', 'half-scroll', weapons.length > 0 ? yours : el('div', 'nothing', 'No weapons: add one on your card.'))
  topScroll.dataset.scroll = 'yours'
  const top = el(
    'div',
    'half',
    el(
      'div',
      'half-head',
      el('h2', '', `Your attacks on the ${name.toLowerCase()}`),
      el('span', 'dim', `its health ${short(hp)} · armour ${short(armor)} · your gear ${stats.attack >= 0 ? '+' : ''}${short(stats.attack)}`),
    ),
    topScroll,
  )

  // Its attacks on you.
  const attacks = creatureAttacks(creature, mob)
  const theirs = el(
    'table',
    'breakdown-table',
    el('thead', '', el('tr', '', ...['Attack', 'Damage', '− Your armour', '= Hit', 'Hits to down you'].map((head) => el('th', '', head)))),
  )
  const theirBody = el('tbody')
  for (const attack of attacks) {
    const hit = hitOnPlayer(attack, stats.armor)
    const down = hitsToDown(hit, stats.health)
    theirBody.append(
      el(
        'tr',
        '',
        el('td', '', attack.name),
        el('td', '', numberField(edits, file, `${attack.path}/damage`)),
        el('td', 'op', attack.throughArmor ? 'through armour' : `−${short(stats.armor)}`),
        el('td', 'result', String(hit)),
        el('td', 'result', Number.isFinite(down) ? String(down) : '—'),
      ),
    )
  }
  theirs.append(theirBody)
  const bottomScroll = el('div', 'half-scroll', attacks.length > 0 ? theirs : el('div', 'nothing', 'It has no attacks.'))
  bottomScroll.dataset.scroll = 'theirs'
  const bottom = el(
    'div',
    'half',
    el(
      'div',
      'half-head',
      el('h2', '', `The ${name.toLowerCase()}'s attacks on you`),
      el('span', 'dim', `your health ${short(stats.health)} · armour ${short(stats.armor)}`),
    ),
    bottomScroll,
  )
  return el('div', 'breakdown', top, bottom)
}
