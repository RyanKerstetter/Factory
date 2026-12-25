// The online check (npm run browser:online): the game server (on ports and a saves folder of its own), a new game made
// on it, and a headless Chrome joining it over Geckos (WebRTC), as a player does: the state messages (as bytes) arrive and
// are read (the player walks, and the creatures near are drawn), and nothing goes wrong on the page or the server.
import { check, openChrome, servePage, startGameServer, wait } from './browser.mjs'

await check('online', async ({ expect, keep }) => {
  const server = keep(await startGameServer())
  const page = keep(await servePage({ port: 5233, api: server.ports }))
  const game = await server.call('/api/games', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Wire check', seed: '11' }),
  })
  expect(typeof game.code === 'string', `a game was made (${game.code})`)
  const chrome = keep(await openChrome({ port: 9343 }))
  await chrome.goto(page.url(`/smoke.html?code=${game.code}&name=Wire`))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'joined the game')
  await wait(4000)
  await chrome.key('F3', 'F3', 114)
  const from = await chrome.position()
  await chrome.key('KeyD', 'd', 68, 1500)
  await wait(600)
  const to = await chrome.position()
  expect(from !== undefined && to !== undefined && to[0] > from[0] + 1, `the player walked, the server agreeing (${from} to ${to})`)
  const debug = await chrome.evaluate("document.querySelector('.debug-overlay')?.textContent ?? ''")
  expect(/animals\s+\d+ near/.test(debug), 'the creatures near are counted')
  console.log('screenshot:', await chrome.screenshot('online.png'))
  const serverErrors = server
    .log()
    .split('\n')
    .filter((line) => /error|failed/i.test(line))
  expect(serverErrors.length === 0, `nothing went wrong on the server${serverErrors.length ? `: ${serverErrors.slice(0, 5).join(' | ')}` : ''}`)
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
