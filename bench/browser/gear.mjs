// The gear check (npm run browser:gear): in the gear scenario's world (see gear-scenario.ts), the inventory opened (E)
// has the Gear panel first: the armour in a row, four accessory slots under it, and the ammunition, potion, pet and
// trash slots in a row under those; the inventory panel beside it has none of them, and there is no picture (no canvas
// in the panels). Then a chest is right clicked open: Gear, the inventory, then the chest at the right; the chest's Sort
// and Top up on its left (nearest the inventory), Store all and Take all on its right. Screenshots are kept.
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
        accessories: slots('.accessory-slot'),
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
  expect(open.bottom.length === 4 && row(open.bottom), `the ammunition, potion, pet and trash in a row (${open.bottom.length})`)
  expect(open.bottom.length > 0 && open.accessories.length > 0 && open.bottom[0].y > open.accessories[0].b, 'under the accessory slots')
  expect(
    open.gear.length === 7 && open.inventory.length > 0 && Math.max(...open.inventory) < Math.min(...open.gear),
    `the inventory panel has none of the gear slots (gear ${open.gear}; inventory up to ${Math.max(...open.inventory)})`,
  )
  console.log('screenshot:', await chrome.screenshot('gear.png'))

  expect((await chrome.evaluate("document.querySelectorAll('.panels canvas').length")) === 0, 'no picture in the Gear panel')
  await chrome.key('Escape', 'Escape', 27)
  await chrome.key('KeyE', 'e', 69)
  await chrome.key('Escape', 'Escape', 27)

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
