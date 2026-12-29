// The hand crafting check (npm run browser:craft): in the craft scenario's world (see craft-scenario.ts: the player has
// plenty for two hand recipes). Asked for in the crafting book, they wait in a tile each in the inventory's panel, with
// how many, and the Craft button stays where it is under the mouse. A click on a tile calls one off, Shift five, Ctrl
// all, and with none left it is all put away, with nothing taken for what was called off. A stack let go over a tile goes
// nowhere. A screenshot is kept.
import { check, openChrome, servePage, wait } from './browser.mjs'

await check('craft', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/craft-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Smith'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  await wait(2500)
  await chrome.key('KeyE', 'e', 69)
  await wait(300)

  const things = () => chrome.evaluate('JSON.stringify(window.zz.session.inventory.slots.map(({ item, count }) => [item, count]))')
  const waiting = () =>
    chrome.evaluate(`(() => {
      const root = document.querySelector('.hand-craft')
      if (root.hidden) return []
      return [...root.querySelectorAll('.recipe-tile')].map((tile) => {
        const at = tile.getBoundingClientRect()
        return { tip: tile.dataset.tip, count: Number(tile.textContent || 1), x: at.left + at.width / 2, y: at.top + at.height / 2 }
      })
    })()`)
  // Whether what waits comes to be these counts, in this order.
  const comesTo = async (...counts) => {
    for (const start = Date.now(); Date.now() - start < 3000; await wait(50))
      if ((await waiting()).map(({ count }) => count).join() === counts.join()) return true
    return false
  }
  // The nth recipe that can be made, picked, and Craft pressed.
  const craft = (n, keys = {}) =>
    chrome.evaluate(`(() => {
      const tile = [...document.querySelectorAll('.recipe-list .recipe-tile:not(.is-locked)')][${n}]
      tile.click()
      document.querySelector('.recipe-action').dispatchEvent(new MouseEvent('click', { bubbles: true, ...${JSON.stringify(keys)} }))
      return tile.dataset.tip.split('\\n')[0]
    })()`)
  const cancel = (n, keys) =>
    chrome.evaluate(
      `document.querySelectorAll('.hand-craft .recipe-tile')[${n}].dispatchEvent(new MouseEvent('click', { bubbles: true, ...${JSON.stringify(keys)} })), 1`,
    )

  const buttonAt = () => chrome.evaluate("(() => { const { x, y } = document.querySelector('.recipe-action').getBoundingClientRect(); return x + ',' + y })()")
  // (The first recipe picked already: the book is as tall as it will be once Craft is pressed.)
  await chrome.evaluate("document.querySelector('.recipe-list .recipe-tile:not(.is-locked)').click(), 1")
  await wait(200)
  const before = await things()
  const button = await buttonAt()
  expect((await waiting()).length === 0, 'nothing waits to begin with')
  const first = await craft(0, { shiftKey: true })
  expect((await comesTo(5)) && (await buttonAt()) === button, 'five wait, and the Craft button is where it was')
  await craft(0, { shiftKey: true })
  const second = await craft(1, { shiftKey: true })
  expect(await comesTo(10, 5), `ten of one wait, and five of the other (${first}, ${second})`)
  const tiles = await waiting()
  expect(tiles[0].tip.startsWith(first) && tiles[1].tip.startsWith(second), `each tile names what it makes (${tiles.map(({ tip }) => tip.split('\n')[0])})`)
  console.log('screenshot:', await chrome.screenshot('craft.png'))
  await chrome.leftClick(tiles[1])
  expect(await comesTo(10, 4), 'a click calls one off')
  await cancel(0, { shiftKey: true })
  expect(await comesTo(5, 4), 'Shift + click, five')

  const from = await chrome.evaluate(
    '(() => { const at = document.querySelector(\'.panels .slot[data-index="12"]\').getBoundingClientRect(); return { x: at.left + at.width / 2, y: at.top + at.height / 2 } })()',
  )
  await chrome.drag(from, tiles[0], 10)
  await wait(500)
  expect((await things()) === before && (await comesTo(5, 4)), 'a stack let go over a tile stays where it was, and calls nothing off')

  await cancel(0, { ctrlKey: true })
  expect(await comesTo(4), 'Ctrl + click, all of it, and the other is made next')
  await cancel(0, { ctrlKey: true })
  expect(await comesTo(), 'and with none left, it is all put away')
  await wait(500)
  expect((await things()) === before, 'nothing was taken for any of it')
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
