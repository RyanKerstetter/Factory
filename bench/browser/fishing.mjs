// The fishing check (npm run browser:fishing): a new singleplayer world, the player at the water's edge on the forest's
// east shore with a rod and bait (fishing-scenario.ts). A click casts (aimed out to sea by the screen: 55 pixels a tile
// at the start), and the bobber is seen flying out; a fish bites; the left button held pulls it in (let go when the
// line strains, so it eases off), and dragged across the line while held pulls it to that side; and it is landed into
// their things. Screenshots are kept of the cast in the air, the line out, the fish on it, the rod bent under the strain
// and the rod turned to a sideways pull.
import { check, openChrome, servePage, wait } from './browser.mjs'

await check('fishing', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/fishing-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Angler'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  await wait(3000)
  const middle = JSON.parse(
    await chrome.evaluate(
      'JSON.stringify((() => { const r = window.zz.view.canvas.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })())',
    ),
  )
  const clip = { x: middle.x - 120, y: middle.y - 180, width: 440, height: 280 }
  const line = () => chrome.evaluate('JSON.stringify(window.zz.session.fishing.get(window.zz.mirror.playerId) ?? null)').then(JSON.parse)
  const out = { x: middle.x + 5 * 55, y: middle.y }
  await chrome.leftClick(out)
  console.log('screenshot:', await chrome.screenshot('fish-cast-flying.png', clip))
  await wait(1200)
  expect((await line()) !== null, 'cast: a line is out')
  console.log('screenshot:', await chrome.screenshot('fish-cast-close.png', clip))
  for (let i = 0; i < 60 && !(await line())?.hooked; i++) await wait(250)
  expect((await line())?.hooked === true, 'a fish bit')
  console.log('screenshot:', await chrome.screenshot('fish-hooked-close.png', clip))

  // Held, and dragged down the screen (south: to the player's right, facing the fish out east): pulled that way, the rod
  // turned to it; then held on until the line strains: the rod bends.
  await chrome.mouseDown(out)
  for (let step = 1; step <= 8; step++) {
    await chrome.mouseMove({ x: out.x, y: out.y + step * 25 })
    await wait(30)
  }
  let side = 0
  for (let i = 0; i < 20 && (await line()); i++) {
    side = (await line())?.side ?? 0
    if (side > 0.5) break
    await wait(50)
  }
  console.log('screenshot:', await chrome.screenshot('fish-side-close.png', clip), 'side', side)
  expect(side > 0.5, `dragged across the line, it is pulled to that side (${side})`)
  let strain = 0
  for (let i = 0; i < 40 && (await line()); i++) {
    strain = (await line())?.tension ?? 0
    if (strain > 0.5) break
    await wait(100)
  }
  console.log('screenshot:', await chrome.screenshot('fish-strain-close.png', clip), 'tension', strain)
  await chrome.mouseUp({ x: out.x, y: out.y + 200 })
  expect(strain > 0.4, `holding the button strains the line (${strain})`)
  await wait(300)
  const after = await line()
  expect(after === null || after.side === undefined, 'let go, it is not pulled')

  // Pulled in, let go whenever the line strains.
  for (let i = 0; i < 160 && (await line()); i++) {
    const now = await line()
    if (!now) break
    if (now.tension < 0.6) {
      await chrome.mouseDown(out)
      await wait(400)
      await chrome.mouseUp(out)
    } else await wait(400)
  }
  const worms = await chrome.evaluate('window.zz.session.inventory.slots[1].count')
  const toast = await chrome.evaluate("document.querySelector('.toast, .hud-toast, .toasts')?.textContent ?? ''")
  const fish = await chrome.evaluate('JSON.stringify(window.zz.session.inventory.slots.filter((s) => s.count > 0).map((s) => [s.item, s.count]))')
  expect(worms === 29, `one bait used (${worms} left)`)
  expect(JSON.parse(fish).length === 3, `a fish landed into their things (${fish}${toast ? ', ' + toast : ''})`)
  console.log('screenshot:', await chrome.screenshot('fish-end.png'))
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
