// The gear check (npm run browser:gear): in the gear scenario's world (see gear-scenario.ts), the inventory opened (E)
// has the Gear panel first: the armour in a row, four accessory slots (real slots) under it, and the ammunition, food,
// pet and trash slots in a row under those; the inventory panel beside it has none of them, and there is no picture (no
// canvas in the panels), and over an empty one of them the tooltip is only its name; a click on ammunition, food or an
// accessory in the inventory puts it in its slot, and on other ammunition swaps it with what is loaded. Then a chest is right clicked open: Gear, the inventory, then the
// chest at the right; the chest's Sort and Top up on its left (nearest the inventory), Store all and Take all on its
// right. Screenshots are kept.
import { check, openChrome, servePage, wait } from './browser.mjs'

await check('gear', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/gear-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Gear'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  await wait(2500)

  // Where each part of the Gear panel is (the first panel), and which slots the inventory panel beside it shows.
  const layout = () =>
    chrome.evaluate(`(() => {
      const panels = [...document.querySelectorAll('.panels > .panel')].filter((panel) => panel.getClientRects().length > 0)
      const gear = panels.find((panel) => panel.querySelector('.panel-title')?.textContent === 'Gear')
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } }
      const slots = (selector) => gear ? [...gear.querySelectorAll(selector)].map(box) : []
      const indices = (panel) => panel ? [...panel.querySelectorAll('.slot[data-index]')].map((cell) => Number(cell.dataset.index)) : []
      const inventory = panels.find((panel) => panel.querySelector('.panel-title')?.textContent === 'Inventory')
      return {
        titles: panels.map((panel) => panel.querySelector('.panel-title')?.textContent),
        armour: slots('.gear-top .armour-row .slot'),
        accessories: slots('.accessory-row .slot'),
        bottom: slots('.gear-bottom .slot'),
        gear: indices(gear),
        inventory: indices(inventory),
      }
    })()`)

  await chrome.key('KeyE', 'e', 69)
  const open = await layout()
  expect(open.titles?.[0] === 'Gear', `the first panel is Gear (${open.titles})`)
  const row = (cells) => cells.length > 0 && cells.every((cell, i) => cell.y === cells[0].y && (i === 0 || cell.x > cells[i - 1].x))
  expect(open.armour.length === 3 && row(open.armour), `the armour is a row of three (${JSON.stringify(open.armour)})`)
  expect(open.accessories.length === 4 && row(open.accessories), `four accessory slots in a row (${open.accessories.length})`)
  expect(open.accessories.length > 0 && open.accessories[0].y > Math.max(...open.armour.map((cell) => cell.b)), 'under the armour')
  expect(open.bottom.length === 4 && row(open.bottom), `the ammunition, food, pet and trash in a row (${open.bottom.length})`)
  expect(open.bottom.length > 0 && open.accessories.length > 0 && open.bottom[0].y > open.accessories[0].b, 'under the accessory slots')
  expect(
    open.gear.length === 11 && open.inventory.length > 0 && Math.max(...open.inventory) < Math.min(...open.gear),
    `the inventory panel has none of the gear slots (gear ${open.gear}; inventory up to ${Math.max(...open.inventory)})`,
  )
  console.log('screenshot:', await chrome.screenshot('gear.png'))

  expect((await chrome.evaluate("document.querySelectorAll('.panels canvas').length")) === 0, 'no picture in the Gear panel')

  // Over an empty special slot the tooltip is only its name (Helmet, Pet...), and nothing round them has one of its
  // own.
  const tips = await chrome.evaluate(`(() => {
    const gear = [...document.querySelectorAll('.panels > .panel')].find((panel) => panel.querySelector('.panel-title')?.textContent === 'Gear')
    return { slots: [...gear.querySelectorAll('.slot.is-empty')].map((slot) => slot.dataset.tip ?? ''), around: gear.querySelectorAll('[data-tip]:not(.slot)').length }
  })()`)
  expect(
    tips.slots.length > 0 && tips.slots.every((tip) => tip !== '' && !/[:(·]/.test(tip) && tip.split(' ').length <= 2),
    `just a name over each empty one (${tips.slots.join(' | ')})`,
  )
  expect(tips.around === 0, `no tip of its own round them (${tips.around})`)

  // With nothing open, a click on ammunition, food or an accessory puts it in its slot, as armour goes on; a pet with
  // the pet slot taken moves as anything else does (into the hotbar).
  const special = (mark) => chrome.evaluate(`Number(document.querySelector(".panels .slot[data-mark='${mark}']").dataset.index)`)
  const held = (index) =>
    chrome.evaluate(`(() => { const s = window.zz.session.inventory.slots[${index}]; return s.count > 0 ? s.item + 'x' + s.count : '' })()`)
  const clickSlot = (index) => chrome.evaluate(`document.querySelector('.panels .slot[data-index="${index}"]').click()`)
  const [ammo, food, accessory, pet] = [await special('ammo'), await special('food'), await special('accessory'), await special('pet')]
  const before = { arrows: await held(12), bread: await held(13), band: await held(14), golem: await held(15), wolf: await held(pet) }
  for (const index of [12, 13, 14, 15]) {
    await clickSlot(index)
    await wait(300)
  }
  await wait(500)
  expect((await held(ammo)) === before.arrows && (await held(12)) === '', `the arrows into the ammo slot (${await held(ammo)})`)
  const bolts = await held(16)
  await clickSlot(16)
  await wait(500)
  expect((await held(ammo)) === bolts && (await held(16)) === before.arrows, `a click on poison bolts swaps them with the arrows loaded (${await held(ammo)})`)
  expect((await held(food)) === before.bread && (await held(13)) === '', `the bread into the food slot (${await held(food)})`)
  expect((await held(accessory)) === before.band && (await held(14)) === '', `the band into an accessory slot (${await held(accessory)})`)
  expect((await held(pet)) === before.wolf && (await held(15)) === '', `the golem, its slot taken, into the hotbar (the wolf still out: ${await held(pet)})`)

  // A stack dragged out of the inventory and let go just under it, beside the crafting book that reaches further down:
  // dropped on the ground there.
  const out = await chrome.evaluate(`(() => {
    const panels = [...document.querySelectorAll('.panels > .panel')].filter((panel) => panel.getClientRects().length > 0)
    const inventory = panels.find((panel) => panel.querySelector('.panel-title')?.textContent === 'Inventory')
    const slot = inventory.querySelector('.slot[data-index="0"]').getBoundingClientRect()
    const box = inventory.getBoundingClientRect()
    const lowest = Math.max(...panels.map((panel) => panel.getBoundingClientRect().bottom))
    return {
      from: { x: slot.left + slot.width / 2, y: slot.top + slot.height / 2 },
      to: { x: box.left + box.width / 2, y: Math.min(box.bottom + 40, lowest - 10) },
      beside: lowest > box.bottom + 20,
    }
  })()`)
  expect(out.beside, 'a panel beside the inventory reaches further down than it')
  await chrome.drag(out.from, out.to, 10)
  expect(await chrome.until('window.zz.session.inventory.slots[0].count === 0', 3000), 'a stack dragged out just under the inventory is dropped')

  // A slot's tooltip goes with its panel: closed with E, or with Escape.
  const tipShown = () => chrome.evaluate("!document.querySelector('.tooltip').hidden")
  const hoverASlot = async () => {
    const at = await chrome.evaluate(
      "(() => { const s = [...document.querySelectorAll('.panels .slot')].find((e) => e.dataset.tip && e.getClientRects().length); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()",
    )
    await chrome.mouseMove(at, false)
    await wait(300)
  }
  await hoverASlot()
  expect(await tipShown(), 'a tooltip over a slot')
  await chrome.key('KeyE', 'e', 69)
  await wait(300)
  expect(!(await tipShown()), 'gone with the inventory, closed with E')
  await chrome.key('KeyE', 'e', 69)
  await wait(300)
  await hoverASlot()
  await chrome.key('Escape', 'Escape', 27)
  await wait(300)
  expect(!(await tipShown()), 'and closed with Escape')

  // A chest.
  await chrome.rightClick(await chrome.screenOf(2.5, 2.5))
  const atChest = await layout()
  expect(atChest.titles?.join(',') === 'Gear,Inventory,Chest', `Gear, the inventory, then the chest at the right (${atChest.titles})`)
  const buttons = await chrome.evaluate(
    "[...document.querySelectorAll('.panels .panel-actions .btn')].map((b) => { const r = b.getBoundingClientRect(); return { text: b.textContent, x: Math.round(r.left), r: Math.round(r.right) } })",
  )
  const order = (buttons ?? []).map((b) => b.text)
  expect(order.join(',') === 'Sort,Top up,Store all,Take all', `the chest's buttons in order (${order})`)
  expect(buttons?.length === 4 && buttons[2].x - buttons[1].r >= 40, 'Sort and Top up apart on the left, nearest the inventory')
  console.log('screenshot:', await chrome.screenshot('gear-chest.png'))
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
