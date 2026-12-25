// The gear check (npm run browser:gear): in the gear scenario's world (see gear-scenario.ts), the inventory opened (E)
// has the Gear panel first: the armour in a column, four accessory slots under it, and the ammunition, potion, pet
// and trash slots in a row under those; the inventory panel beside it has none of them. Then a chest is right clicked
// open: Gear, the inventory, then the chest at the right; the chest's Sort and Top up on its left (nearest the
// inventory), Store all and Take all on its right. The Gear panel's picture of the player and their pet: a drag on the character turns the character (the pet
// stays as it was), and a drag on the pet turns the pet (the character stays); a stack let go over the picture stays
// in the inventory; and the picture is one canvas however often the panels are made again. Screenshots are kept.
import { readFileSync } from 'node:fs'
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
        armour: slots('.armour-column .slot'),
        accessories: slots('.accessory-slot'),
        bottom: slots('.gear-bottom .slot'),
        gear: indices(gear),
        inventory: indices(inventory),
      }
    })()`)

  await chrome.key('KeyE', 'e', 69)
  const open = await layout()
  expect(open.titles?.[0] === 'Gear', `the first panel is Gear (${open.titles})`)
  const column = (cells) => cells.length > 0 && cells.every((cell, i) => cell.x === cells[0].x && (i === 0 || cell.y > cells[i - 1].y))
  const row = (cells) => cells.length > 0 && cells.every((cell, i) => cell.y === cells[0].y && (i === 0 || cell.x > cells[i - 1].x))
  expect(open.armour.length === 3 && column(open.armour), `the armour is a column of three (${JSON.stringify(open.armour)})`)
  expect(open.accessories.length === 4 && row(open.accessories), `four accessory slots in a row (${open.accessories.length})`)
  expect(open.accessories.length > 0 && open.accessories[0].y > Math.max(...open.armour.map((cell) => cell.b)), 'under the armour')
  expect(open.bottom.length === 4 && row(open.bottom), `the ammunition, potion, pet and trash in a row (${open.bottom.length})`)
  expect(open.bottom.length > 0 && open.accessories.length > 0 && open.bottom[0].y > open.accessories[0].b, 'under the accessory slots')
  expect(
    open.gear.length === 7 && open.inventory.length > 0 && Math.max(...open.inventory) < Math.min(...open.gear),
    `the inventory panel has none of the gear slots (gear ${open.gear}; inventory up to ${Math.max(...open.inventory)})`,
  )
  console.log('screenshot:', await chrome.screenshot('gear.png'))

  // The picture: the character (up at its chest, left of the middle) and the pet (low, at the right).
  const picture = await chrome.evaluate(
    "(() => { const c = document.querySelector('.gear-picture canvas'); if (!c) return undefined; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height } })()",
  )
  expect(picture !== undefined, 'a picture in the Gear panel')
  // (Marked, to know it again once the panels have been made again.)
  await chrome.evaluate("(() => { const c = document.querySelector('.gear-picture canvas'); if (c) c.dataset.first = 'yes' })()")
  if (picture) {
    const part = (left, top, right, bottom) => ({
      x: picture.x + picture.width * left,
      y: picture.y + picture.height * top,
      width: picture.width * (right - left),
      height: picture.height * (bottom - top),
    })
    const CHARACTER = part(0.1, 0.05, 0.5, 0.45)
    const PET = part(0.55, 0.62, 1, 1)
    const shots = async (name) => ({
      character: readFileSync(await chrome.screenshot(`${name}-character.png`, CHARACTER)),
      pet: readFileSync(await chrome.screenshot(`${name}-pet.png`, PET)),
    })
    const middle = (clip) => ({ x: clip.x + clip.width / 2, y: clip.y + clip.height / 2 })
    const at = await shots('gear-0')
    await chrome.drag(middle(CHARACTER), { x: middle(CHARACTER).x + 70, y: middle(CHARACTER).y })
    const characterTurned = await shots('gear-1')
    expect(!characterTurned.character.equals(at.character), 'a drag on the character turns it')
    expect(characterTurned.pet.equals(at.pet), 'and not the pet')
    await chrome.drag(middle(PET), { x: middle(PET).x - 50, y: middle(PET).y })
    const petTurned = await shots('gear-2')
    expect(!petTurned.pet.equals(characterTurned.pet), 'a drag on the pet turns it')
    expect(petTurned.character.equals(characterTurned.character), 'and not the character')
    // The axe in the hotbar, dragged onto the picture and let go: it stays.
    const axe = await chrome.evaluate(
      '(() => { const r = document.querySelector(\'.slot[data-side="player"][data-index="0"]\').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()',
    )
    await chrome.drag(axe, middle(CHARACTER))
    const held = await chrome.evaluate('document.querySelector(\'.slot[data-side="player"][data-index="0"]\').dataset.tip?.split(\'\\n\')[0]')
    expect(held === 'Makeshift axe', `a stack let go over the picture stays (${held})`)
  }
  console.log('screenshot:', await chrome.screenshot('gear-turned.png'))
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
  const kept = await chrome.evaluate(
    "(() => { const c = document.querySelectorAll('.panels canvas'); return c.length === 1 && c[0].dataset.first === 'yes' && !!c[0].closest('.gear-picture') })()",
  )
  expect(kept === true, 'the picture is the same canvas after the panels were made again three times')
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
