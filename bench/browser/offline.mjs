// The offline check (npm run browser:offline): the real menu, in a Chrome with empty browser storage. Play offline,
// walk somewhere, leave; the world is in Load game's offline list, kept in the browser; loaded, the player is where they
// left.
import { check, openChrome, servePage, wait } from './browser.mjs'

await check('offline', async ({ expect, keep }) => {
  const page = keep(await servePage())
  const chrome = keep(await openChrome())
  const click = (selector, text) =>
    chrome.evaluate(
      `(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true })()`,
    )
  await chrome.goto(page.url('/'))
  expect(await chrome.until("!!document.querySelector('#menu-name')"), 'the menu is up')
  await chrome.evaluate(
    `(() => { for (const [id, value] of [['menu-name', 'Tester'], ['menu-world', 'Kept offline'], ['menu-solo-seed', 'check']]) { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })) } })()`,
  )
  expect(await click('button', 'Play offline'), 'Play offline pressed')
  expect(await chrome.until("!!document.querySelector('.hotbar-slot')"), 'the game started')
  await wait(2500)
  await chrome.key('F3', 'F3', 114)
  await chrome.key('KeyD', 'd', 68, 1200)
  await chrome.key('KeyS', 's', 83, 800)
  await wait(800)
  const left = await chrome.position()
  await chrome.key('Escape', 'Escape', 27)
  expect(await click('button', 'Leave game'), 'Leave game pressed')
  expect(await chrome.until("!!document.querySelector('#menu-name')"), 'back at the menu')
  await wait(1500)
  await click('.menu-tab', 'Load game')
  expect(
    await chrome.until("[...document.querySelectorAll('.world-row')].some((row) => row.textContent.includes('Kept offline'))", 10_000),
    'the world is in the offline list',
  )
  await chrome.evaluate(
    "(() => { const row = [...document.querySelectorAll('.world-row')].find((r) => r.textContent.includes('Kept offline')); [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Load').click() })()",
  )
  expect(await chrome.until("!!document.querySelector('.hotbar-slot')"), 'it loaded')
  await wait(2500)
  await chrome.key('F3', 'F3', 114)
  const back = await chrome.position()
  const same = left !== undefined && back !== undefined && Math.abs(left[0] - back[0]) < 0.6 && Math.abs(left[1] - back[1]) < 0.6
  expect(same, `back where they left (${left} and ${back})`)
  console.log('screenshot:', await chrome.screenshot('offline.png'))
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
