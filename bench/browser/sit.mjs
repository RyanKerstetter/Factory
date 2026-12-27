// The sitting check (npm run browser:sit): in the placing scenario's world (see place-scenario.ts), the chair right
// clicked sits the player in it (the page told, and drawn sitting: a screenshot is kept); D stands them up onto the
// tile to its right, and walking on from there.
import { check, openChrome, servePage, wait } from './browser.mjs'

const CHAIR = 62_002

await check('sit', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/place-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Sitter'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  await wait(2500)
  const seated = () => chrome.evaluate(`window.zz.session.seats.get(window.zz.mirror.playerId) ?? null`)

  await chrome.rightClick(await chrome.screenOf(-1.5, -3.5))
  expect(
    await chrome.until(`window.zz.session.seats.get(window.zz.mirror.playerId) === ${CHAIR}`, 5000),
    `a right click sits the player in the chair (${await seated()})`,
  )
  await wait(800)
  const chair = await chrome.screenOf(-1.5, -3.5)
  console.log('screenshot:', await chrome.screenshot('sit.png', { x: chair.x - 90, y: chair.y - 130, width: 180, height: 180 }))

  await chrome.key('F3', 'F3', 114)
  await chrome.key('KeyD', 'd', 68, 150)
  await wait(600)
  const at = await chrome.position()
  expect((await seated()) === null, `D stands them up (${await seated()})`)
  expect(at !== undefined && at[0] > -1, `onto the tile to the chair's right, and on (${at})`)
  await chrome.key('F3', 'F3', 114)
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
