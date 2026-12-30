import { copyFileSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { check, freePort, openChrome, repo, wait } from './browser.mjs'

// The balance tool's check (npm run browser:balance): the tool's own page (app/balance), served on a port of its own,
// used as it is used. The grid has a row for every weapon attack and a column for every creature, each with its
// picture, and an edit shows at once; a click on a cell opens the duel on it, where gear goes on through the slots
// (a set worn whole adds its attack everywhere), weapons are added, effects of one kind take each other's place, and
// the creature changes with everything else kept; and the export gives back the file with only the edited number
// changed.

const read = (file) => JSON.parse(readFileSync(join(repo, file), 'utf8'))
const MOBS = readdirSync(join(repo, 'data/creatures/mobs'))
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.replace(/\.json$/, ''))
const SETS = read('data/items/armor-sets.json')
// How many attacks a creature's file has (everything in it with a damage).
const attacksIn = (value) =>
  !value || typeof value !== 'object' || Array.isArray(value)
    ? 0
    : (typeof value.damage === 'number' ? 1 : 0) + Object.values(value).reduce((sum, one) => sum + attacksIn(one), 0)
// The creature with the most attacks, to open the duel on.
const FIGHTER = MOBS.reduce((best, key) =>
  attacksIn(read(`data/creatures/mobs/${key}.json`)) > attacksIn(read(`data/creatures/mobs/${best}.json`)) ? key : best,
)
const ARMOR = read('data/items/armor.json')

// The tool's page from Vite, until `close`.
async function serveTool() {
  const port = await freePort()
  const { createServer } = await import(pathToFileURL(join(repo, 'node_modules/vite/dist/node/index.js')).href)
  const root = join(repo, 'app/balance')
  const vite = await createServer({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'error', server: { port, strictPort: true, open: false } })
  await vite.listen()
  return { url: `http://localhost:${port}/`, close: () => vite.close() }
}

await check('balance', async ({ expect, keep }) => {
  const tool = keep(await serveTool())
  const chrome = keep(await openChrome())
  await chrome.goto(tool.url)
  expect(await chrome.until('!!window.balance'), 'the page is up')
  // A fresh start: nothing picked, nothing edited.
  await chrome.evaluate('localStorage.clear(); location.reload(), 1')
  await wait(500)
  expect(await chrome.until("!!document.querySelector('table.grid')"), 'it opens on the grid')
  const rows = await chrome.evaluate("document.querySelectorAll('table.grid tbody tr').length")
  const columns = await chrome.evaluate("document.querySelectorAll('table.grid thead th').length - 1")
  const attacks = await chrome.evaluate(
    "(() => { const d = window.balance.edits.data(); return Object.values(d.weapons).filter((w) => w && typeof w === 'object').length })()",
  )
  expect(rows >= attacks, `a row for every weapon attack (${rows} rows, ${attacks} weapons)`)
  expect(columns === MOBS.length, `a column for every creature (${columns} of ${MOBS.length})`)
  const placeholder = await chrome.evaluate("window.balance.picture('no-such-creature')")
  const pictures = await chrome.evaluate("[...document.querySelectorAll('table.grid thead img.picture')].map((img) => img.src)")
  expect(
    pictures.length === MOBS.length && pictures.every((src) => src.startsWith('data:image/png') && src !== placeholder),
    'every creature drawn from its model',
  )
  expect(placeholder.startsWith('data:image/svg'), 'one with no model gets a plain shape')
  console.log('screenshot:', await chrome.screenshot('balance-grid.png'))

  // An edit shows at once: the first creature's health doubled.
  const firstCell = () => chrome.evaluate("document.querySelector('table.grid tbody td.cell .hits').textContent")
  const before = await firstCell()
  await chrome.evaluate(
    `(() => { const input = document.querySelector('table.grid thead input.num[data-path="hp"]'); input.focus(); input.value = String(Number(input.value) * 40); input.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`,
  )
  await wait(200)
  const after = await firstCell()
  expect(after !== before, `editing a creature's health changes its cells (${before} → ${after})`)
  expect(await chrome.evaluate("document.activeElement?.dataset?.path === 'hp'"), 'and the field being typed in keeps the keyboard')
  await chrome.evaluate('window.balance.edits.resetAll(), 1')

  // A click on a cell opens the duel on it.
  await chrome.evaluate(`document.querySelectorAll('table.grid tbody tr')[0].querySelectorAll('td.cell')[${MOBS.indexOf(FIGHTER)}].click(), 1`)
  await wait(300)
  const duel = await chrome.evaluate(
    "(() => ({ on: !!document.querySelector('.duel'), creature: window.balance.choices.now.creature, theirs: document.querySelectorAll('.half')[1]?.querySelectorAll('tbody tr').length ?? 0 }))()",
  )
  const attacksOf = attacksIn(read(`data/creatures/mobs/${FIGHTER}.json`))
  expect(duel.on && duel.creature === FIGHTER, `the cell opened the duel on its creature (${duel.creature})`)
  expect(attacksOf > 1 && duel.theirs === attacksOf, `a row in the bottom half for each of its attacks (${duel.theirs} of ${attacksOf})`)
  const card = await chrome.evaluate(
    "(() => { const r = [...document.querySelectorAll('.duel > .card')].at(-1).getBoundingClientRect(); return r.right <= window.innerWidth })()",
  )
  expect(card, "the creature's card is all on the screen")

  // A whole set through the slots: its attack goes on every hit; a piece off, and it is gone.
  const [setKey, set] = Object.entries(SETS).find(([, one]) => one.attack) ?? Object.entries(SETS)[0]
  const pick = async (slotIndex, name) => {
    await chrome.evaluate(`document.querySelectorAll('.card button.slot')[${slotIndex}].click(), 1`)
    await wait(100)
    return chrome.evaluate(
      `(() => { const choice = [...document.querySelectorAll('.picker .choice')].find((one) => one.textContent.includes(${JSON.stringify(name)})); choice?.click(); return !!choice })()`,
    )
  }
  const names = read('data/items/items.json')
  const nameOf = (key) => names.find((item) => item.key === key)?.name ?? key
  const parts = ['head', 'body', 'feet']
  for (const piece of set.pieces) expect(await pick(parts.indexOf(ARMOR[piece].slot), nameOf(piece)), `${nameOf(piece)} put on`)
  await wait(200)
  const worn = await chrome.evaluate(
    `(() => ({ sets: [...document.querySelectorAll('.set-bonus .set-name')].map((one) => one.textContent), bonus: document.querySelectorAll('.breakdown-table tbody tr')[0]?.children[2]?.textContent }))()`,
  )
  expect(worn.sets.length === 1 && worn.sets[0].startsWith(set.name ?? setKey), `the ${setKey} set's bonus shows (${worn.sets.join(', ')})`)
  if (set.attack) expect(worn.bonus === `+${set.attack}`, `its attack goes on each hit (${worn.bonus})`)
  console.log('screenshot:', await chrome.screenshot('balance-duel.png'))
  await pick(parts.indexOf(ARMOR[set.pieces[0]].slot), 'None')
  await wait(200)
  expect((await chrome.evaluate("document.querySelectorAll('.set-bonus .set-name').length")) === 0, 'a piece off, and there is no set bonus')

  // The quick swap: each set on whole in one click, and none.
  for (const [key, one] of Object.entries(SETS)) {
    await chrome.evaluate(`[...document.querySelectorAll('.swaps button')].find((b) => b.textContent === ${JSON.stringify(one.name ?? key)}).click(), 1`)
    await wait(150)
    const on = await chrome.evaluate('(() => { const l = window.balance.choices.now.loadout; return [l.head, l.body, l.feet].filter(Boolean) })()')
    expect(
      one.pieces.every((piece) => on.includes(piece)) && (await chrome.evaluate("document.querySelectorAll('.set-bonus .set-name').length")) === 1,
      `the ${key} set on in one click`,
    )
  }
  await chrome.evaluate("[...document.querySelectorAll('.swaps button')].find((b) => b.textContent === 'None').click(), 1")
  await wait(150)
  expect(
    (await chrome.evaluate('(() => { const l = window.balance.choices.now.loadout; return [l.head, l.body, l.feet].filter(Boolean).length })()')) === 0,
    'and all of it off in one',
  )

  // A second weapon, then another creature: everything picked is kept.
  await chrome.evaluate("[...document.querySelectorAll('.card button')].find((b) => b.textContent === '+ Add weapon').click(), 1")
  await wait(100)
  const added = await chrome.evaluate(
    "(() => { const shooter = [...document.querySelectorAll('.picker .choice')].find((one) => one.textContent.includes('Bow')); shooter?.click(); return !!shooter })()",
  )
  expect(added, 'a bow added')
  await wait(200)
  const ammoSlot = await chrome.evaluate(
    "[...document.querySelectorAll('.item-row')].some((row) => row.textContent.includes('Bow') && !!row.querySelector('.ammo'))",
  )
  expect(ammoSlot, 'with the ammo it shoots beside it')
  const weaponsBefore = await chrome.evaluate('window.balance.choices.now.weapons.length')
  await chrome.evaluate("[...document.querySelectorAll('.card button')].find((b) => b.textContent === 'Change').click(), 1")
  await wait(100)
  await chrome.evaluate("[...document.querySelectorAll('.picker .choice')].at(-1).click(), 1")
  await wait(200)
  const kept = await chrome.evaluate('(() => ({ weapons: window.balance.choices.now.weapons.length, creature: window.balance.choices.now.creature }))()')
  expect(
    kept.weapons === weaponsBefore && kept.weapons >= 2 && kept.creature === MOBS.at(-1),
    `another creature, both weapons kept (${kept.creature}, ${kept.weapons})`,
  )

  // Two effects of one kind: the later takes the place of the first.
  const addEffect = async (index) => {
    await chrome.evaluate("[...document.querySelectorAll('.card button')].find((b) => b.textContent === '+ Add effect').click(), 1")
    await wait(100)
    return chrome.evaluate(
      `(() => { const all = [...document.querySelectorAll('.picker .choice')].filter((one) => one.textContent.includes(' armour')); all[${index}]?.click(); return all.length })()`,
    )
  }
  const armourEffects = await addEffect(0)
  await wait(150)
  await addEffect(1)
  await wait(150)
  const effects = await chrome.evaluate('window.balance.choices.now.loadout.effects.length')
  expect(armourEffects >= 2 && effects === 1, `two armour effects: only the later is on (${effects})`)

  // Escape puts a number back as the file has it, and shows that.
  const escaped = await chrome.evaluate(`(() => {
    const input = document.querySelector('.duel > .card:last-child input.num[data-path="hp"]')
    input.focus()
    input.value = String(Number(input.value) + 11)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return input.value
  })()`)
  await chrome.key('Escape', 'Escape', 27)
  await wait(150)
  const back = await chrome.evaluate(
    `(() => { const input = document.querySelector('.duel > .card:last-child input.num[data-path="hp"]'); return { value: input.value, edited: input.classList.contains('is-edited'), count: window.balance.edits.count } })()`,
  )
  expect(back.value !== escaped && !back.edited && back.count === 0, `Escape: the file's number again (${escaped} → ${back.value})`)

  // Your card keeps where it is scrolled to as gear goes on.
  await chrome.evaluate('(() => { const card = document.querySelector(\'[data-scroll="you"]\'); card.scrollTop = card.scrollHeight; return 1 })()')
  const scrolled = await chrome.evaluate('document.querySelector(\'[data-scroll="you"]\').scrollTop')
  await chrome.evaluate("document.querySelectorAll('.card button.slot')[3].click(), 1")
  await wait(100)
  await chrome.evaluate("document.querySelectorAll('.picker .choice')[1]?.click(), 1")
  await wait(200)
  const still = await chrome.evaluate('document.querySelector(\'[data-scroll="you"]\').scrollTop')
  expect(scrolled > 0 && Math.abs(still - scrolled) < 2, `your card stays scrolled as an accessory goes on (${scrolled} → ${still})`)

  // A number an accessory leaves out, typed in: it goes into the accessory's own line.
  const typedIn = await chrome.evaluate(`(() => {
    const input = document.querySelector('input.num.is-default[data-file="data/items/accessories.json"]')
    if (!input) return undefined
    input.focus()
    input.value = '4'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return input.dataset.path
  })()`)
  await wait(150)
  const sets = await chrome.evaluate("window.balance.edits.changedFiles().find((one) => one.file === 'data/items/accessories.json')?.text")
  const setsFile = readFileSync(join(repo, 'data/items/accessories.json'), 'utf8')
  const [addedSet, addedKey] = (typedIn ?? '/').split('/')
  expect(
    typedIn !== undefined && sets !== undefined && JSON.parse(sets)[addedSet][addedKey] === 4 && sets.split('\n').length === setsFile.split('\n').length,
    `a number an accessory leaves out (${typedIn}) goes into its line`,
  )
  await chrome.evaluate('window.balance.edits.resetAll(), 1')
  await wait(150)

  // An edit in the duel, exported: only that number differs.
  const field = await chrome.evaluate(
    `(() => { const input = document.querySelector('.breakdown-table input.num[data-file="data/items/weapons.json"]'); input.focus(); input.value = String(Number(input.value) + 7); input.dispatchEvent(new Event('input', { bubbles: true })); return input.dataset.path })()`,
  )
  await wait(200)
  await chrome.evaluate("[...document.querySelectorAll('.topbar button')].find((b) => b.textContent.startsWith('Export')).click(), 1")
  await wait(200)
  const exported = await chrome.evaluate("[...document.querySelectorAll('.export .file')].map((row) => row.dataset.file)")
  expect(exported.length === 1 && exported[0] === 'data/items/weapons.json', `the export lists the file edited (${exported.join(', ')})`)
  const text = await chrome.evaluate('window.balance.edits.changedFiles()[0].text')
  const original = readFileSync(join(repo, 'data/items/weapons.json'), 'utf8')
  const keys = field.split('/')
  const expected = JSON.parse(original)
  let at = expected
  for (const key of keys.slice(0, -1)) at = at[key]
  at[keys.at(-1)] += 7
  expect(JSON.stringify(JSON.parse(text)) === JSON.stringify(expected), `only ${field} differs`)
  expect(text.split('\n').length === original.split('\n').length, 'and the layout is kept')
  await chrome.evaluate("[...document.querySelectorAll('.export button')].find((b) => b.textContent === 'Reset all edits').click(), 1")
  await wait(200)
  expect(await chrome.evaluate("document.querySelector('.export')?.textContent.includes('No changes')"), 'reset all: nothing to export')

  // A creature file added while the tool is open shows up (a copy of one, for a moment). (On the grid first: the page
  // loads again as the file is added, and a switch made just as it does is lost.)
  await chrome.evaluate("window.balance.choices.set({ view: 'grid' }), 1")
  const extra = join(repo, 'data/creatures/mobs/zz-balance-check.json')
  try {
    copyFileSync(join(repo, `data/creatures/mobs/${MOBS[0]}.json`), extra)
    const grew = await chrome.until(`document.querySelectorAll('table.grid thead th').length - 1 === ${MOBS.length + 1}`, 10_000)
    expect(grew, 'a creature file added shows up as a column')
  } finally {
    rmSync(extra, { force: true })
  }
  await chrome.until(`document.querySelectorAll('table.grid thead th').length - 1 === ${MOBS.length}`, 10_000)

  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
