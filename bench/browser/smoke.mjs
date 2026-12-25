// The smoke check (npm run browser:smoke): a new singleplayer world in a headless Chrome. It starts, the player walks
// (the page's position moves), and nothing goes wrong on the page or in its worker. A screenshot is kept.
import { check, openChrome, servePage, wait } from './browser.mjs'

await check('smoke', async ({ expect, keep }) => {
  const page = keep(await servePage())
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Smoke'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  expect(await chrome.until("!!document.querySelector('.hotbar-slot')"), 'the hotbar is up')
  await wait(2500)
  await chrome.key('F3', 'F3', 114)
  const from = await chrome.position()
  await chrome.key('KeyD', 'd', 68, 1200)
  await wait(500)
  const to = await chrome.position()
  expect(from !== undefined && to !== undefined && to[0] > from[0] + 1, `the player walked (${from} to ${to})`)
  console.log('screenshot:', await chrome.screenshot('smoke.png'))
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
