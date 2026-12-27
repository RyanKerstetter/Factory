// The placing check (npm run browser:place): in the placing scenario's world (see place-scenario.ts), what is held is
// put down with the left button, never the right. An acorn: a right click on a free tile puts nothing down, a left
// click plants it, and a drag plants a row, a quick one too (every tile it crosses). Berries are planted by a left
// click, not eaten. A wheat seed goes in the farmland; held over the grown wheat beside it, the click is still the
// seed's (it cannot go there) and does not hit the wheat, and berries clicked there are neither planted nor eaten. A chest goes down. Berries in the food slot are
// taken with F, healing.
import { check, openChrome, servePage, wait } from './browser.mjs'

const PLOT = 62_000
const GROWN = 62_001

await check('place', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/place-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Placer'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  await wait(2500)

  const kindAt = (x, y) => chrome.evaluate(`window.zz.mirror.world.entityAt(${x}, ${y})?.kind ?? null`)
  const count = (slot) => chrome.evaluate(`window.zz.session.inventory.slots[${slot}].count`)
  const health = () => chrome.evaluate('window.zz.session.health')
  const at = (x, y) => chrome.screenOf(x + 0.5, y + 0.5)

  // Acorns (the first slot).
  await chrome.key('Digit1', '1', 49)
  const acorns = await count(0)
  await chrome.rightClick(await at(-2, 2))
  await wait(600)
  expect((await kindAt(-2, 2)) === null && (await count(0)) === acorns, `a right click puts nothing down (${await kindAt(-2, 2)}, ${await count(0)} acorns)`)
  await chrome.leftClick(await at(-2, 2))
  expect(await chrome.until("window.zz.mirror.world.entityAt(-2, 2)?.kind === 'sapling'", 5000), `a left click plants an acorn (${await kindAt(-2, 2)})`)
  expect((await count(0)) === acorns - 1, `one acorn used (${await count(0)} left)`)
  await chrome.drag(await at(-3, -2), await at(0, -2), 12)
  await wait(800)
  const row = [await kindAt(-3, -2), await kindAt(-2, -2), await kindAt(-1, -2), await kindAt(0, -2)]
  expect(
    row.every((kind) => kind === 'sapling'),
    `a drag plants a row (${row.join(', ')})`,
  )
  // Across four tiles in a single move of the mouse.
  await chrome.drag(await at(-4, 1), await at(-1, 1), 1)
  await wait(800)
  const quick = [await kindAt(-4, 1), await kindAt(-3, 1), await kindAt(-2, 1), await kindAt(-1, 1)]
  expect(
    quick.every((kind) => kind === 'sapling'),
    `a quick drag plants every tile it crosses (${quick.join(', ')})`,
  )

  // Berries (the second): planted, not eaten.
  await chrome.key('Digit2', '2', 50)
  const before = await health()
  await chrome.leftClick(await at(2, 2))
  expect(await chrome.until("window.zz.mirror.world.entityAt(2, 2)?.kind === 'sprout'", 5000), `a left click plants berries (${await kindAt(2, 2)})`)
  await wait(1500)
  expect((await count(1)) === 2 && (await health()) === before, `one planted, none eaten (${await count(1)} left, health ${before} > ${await health()})`)

  // A wheat seed (the third), in the farmland.
  await chrome.key('Digit3', '3', 51)
  await chrome.leftClick(await at(3, -2))
  expect(await chrome.until(`(window.zz.mirror.world.entity(${PLOT})?.crop ?? 0) !== 0`, 5000), 'a left click plants a seed in the farmland')
  // Over the grown wheat, still holding seeds: the click is the seed's, and does not hit (and so harvest) the wheat.
  await chrome.leftClick(await at(1, 0))
  await wait(1500)
  expect(await chrome.evaluate(`window.zz.mirror.world.entity(${GROWN})?.crop !== 0`), 'holding seeds, a left click on grown wheat does not hit it')
  // Berries clicked on the farmland: not planted there, not eaten.
  await chrome.key('Digit2', '2', 50)
  const berries = await count(1)
  const well = await health()
  await chrome.leftClick(await at(1, 0))
  await wait(1200)
  expect(
    (await count(1)) === berries && (await health()) === well && (await kindAt(1, 0)) === 'plot',
    `berries clicked on farmland: neither planted nor eaten (${await count(1)} of ${berries}, health ${await health()})`,
  )

  // A chest (the fourth).
  await chrome.key('Digit4', '4', 52)
  await chrome.leftClick(await at(0, 3))
  expect(await chrome.until("window.zz.mirror.world.entityAt(0, 3)?.kind === 'chest'", 5000), `a left click puts a chest down (${await kindAt(0, 3)})`)

  // Berries in the food slot, eaten with F.
  const hurt = await health()
  const potions = await chrome.evaluate('window.zz.session.inventory.slots.filter((s) => s.only === "food")[0]?.count')
  await chrome.key('KeyF', 'f', 70)
  expect(await chrome.until(`window.zz.session.health > ${hurt}`, 5000), `F eats berries from the food slot, healing (${hurt} > ${await health()})`)
  const left = await chrome.evaluate('window.zz.session.inventory.slots.filter((s) => s.only === "food")[0]?.count')
  expect(left === potions - 1, `one berry taken (${potions} > ${left})`)
  console.log('screenshot:', await chrome.screenshot('place.png'))
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
