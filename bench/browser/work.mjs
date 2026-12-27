// The work check (npm run browser:work): in the work scenario's world (see work-scenario.ts), the things a player does
// with buildings, as they do them. The oak workbench is right clicked open and Craft pressed (Ctrl: all it can): its
// bar fills smoothly (no jump or stall between samples 50 ms apart) and it makes one; the gate is right clicked (the
// `use` command): kept open, then shut; the altar's ritual is started: it does it, and again by itself.
import { check, openChrome, servePage, wait } from './browser.mjs'

const OAK_WORKBENCH = 60_000
const ALTAR = 60_001
const GATE = 60_002

await check('work', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/work-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Worker'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  await wait(2500)
  const fill = () =>
    chrome.evaluate(
      "(() => { const f = document.querySelector('.progress-fill'); return f ? Number(/scaleX\\(([\\d.e-]+)\\)/.exec(f.style.transform)?.[1] ?? NaN) : null })()",
    )
  // The first recipe that can be made now, its button pressed (`ctrl`: as many as can be).
  const craftFirst = (ctrl) =>
    chrome.evaluate(`(() => {
      const tile = [...document.querySelectorAll('.recipe-tile')].find((t) => !t.classList.contains('is-locked'))
      if (!tile) return undefined
      tile.click()
      document.querySelector('.recipe-action').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: ${ctrl} }))
      return tile.dataset.tip.split('\\n')[0]
    })()`)
  const outputs = () => chrome.evaluate("[...document.querySelectorAll('.panels .slot')].map((s) => s.dataset.tip?.split('\\n')[0]).filter(Boolean)")

  // The oak workbench.
  await chrome.rightClick(await chrome.screenOf(2.5, 0.5))
  const made = await craftFirst(true)
  expect(made !== undefined, `Craft pressed at the oak workbench (${made})`)
  const samples = []
  for (const start = Date.now(); Date.now() - start < 6000; await wait(50)) samples.push(await fill())
  let biggest = 0
  let stalls = 0
  let finished = 0
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]]
    if (a === null || b === null) continue
    if (b < a - 0.05) finished++
    else {
      biggest = Math.max(biggest, b - a)
      if (b === a && a > 0 && a < 1) stalls++
    }
  }
  expect(samples.filter((value) => value !== null).length > 50, 'its progress bar shows')
  expect(biggest < 0.05 && stalls < 3, `the bar fills smoothly (largest step ${biggest.toFixed(3)}, ${stalls} stalls)`)
  expect(finished >= 1 && (await outputs()).includes(made), `one was made (${finished} done)`)
  console.log('screenshot:', await chrome.screenshot('work-bench.png'))
  await chrome.key('Escape', 'Escape', 27)

  // The gate.
  const mode = () => chrome.evaluate(`window.zz.mirror.world.entity(${GATE})?.mode`)
  const modes = [await mode()]
  for (let i = 0; i < 2; i++) {
    await chrome.rightClick(await chrome.screenOf(2.5, 2.5))
    await wait(600)
    modes.push(await mode())
  }
  expect(modes.join() === '0,1,2', `a right click kept the gate open, another shut (${modes.join(' > ')})`)

  // The altar: started, it does its ritual, then again by itself.
  await chrome.rightClick(await chrome.screenOf(-2.5, -2.5))
  const ritual = await craftFirst(false)
  expect(ritual !== undefined, `a ritual started (${ritual})`)
  await chrome.key('Escape', 'Escape', 27)
  const madeTwo = await chrome.until(`window.zz.mirror.world.entity(${ALTAR})?.inv.slots[0].count === 2`, 40_000)
  expect(madeTwo, 'the altar did its ritual, and again by itself (two made)')
  console.log('screenshot:', await chrome.screenshot('work-altar.png'))
  expect(await chrome.evaluate(`!!window.zz.mirror.world.entity(${OAK_WORKBENCH})`), 'the oak workbench is still there')
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
