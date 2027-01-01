// The map and quests check (npm run browser:quests): in the gear scenario's world (see gear-scenario.ts: the player
// holds a makeshift axe, and there is a chest beside them). The quest that makes done is told of at the top right. The
// map (M) is a square, filled to its frame, with nothing painted where it is unexplored; at every interface size it is
// clear of the hotbar and of the health bar over it, is dragged as far as the mouse goes, and at every zoom has a pixel
// for each of the screen's, none blended at the edge of what is explored. Only one of the map, the quests, the
// inventory and a chest is open at a time, the world shaded behind it. The quests (L): the axe's is done; they open at
// the one done last, which, clicked, opens its panel, which its X closes; dragging looks around, begun on a quest too,
// without opening it; a double click brings the tree back; Escape closes it. Of the areas beside them, past a bar like
// the card's frame, only the first is to be picked, until its last quest is done: then the quests open at the next, and
// either can be. The pause menu is over all of the hotbar, its numbers too. Screenshots are kept.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, openChrome, repo, servePage, wait } from './browser.mjs'

await check('quests', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/gear-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Quests'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  expect(await chrome.until("document.documentElement.classList.contains('ui-pack-panel')"), 'in a UI pack')
  await wait(2500)

  // ---- the quest done (the axe's), told at the top right
  const told = await chrome.evaluate(`(() => {
    const card = document.querySelector('.quest-done')
    if (!card) return null
    const at = card.getBoundingClientRect(), picture = card.querySelector('.quest-done-icon').getBoundingClientRect()
    return { text: card.textContent, right: innerWidth - at.right, top: at.top, picture: picture.width }
  })()`)
  expect(told?.text.startsWith('Quest complete') && told.picture > 0, `a quest done is told of: ${told?.text}`)
  expect(told?.right < 40 && told.top < 120, 'at the top right')
  console.log('screenshot:', await chrome.screenshot('quest-done.png'))

  // ---- the map
  const mapNow = () =>
    chrome.evaluate(`(() => {
      const box = (el) => el.getBoundingClientRect()
      const canvas = document.querySelector('.map-canvas'), card = canvas.closest('.map-card')
      const outer = box(card), inner = box(canvas), scale = outer.width / card.offsetWidth
      const frame = parseFloat(getComputedStyle(card).borderLeftWidth) * scale
      const { width, height } = canvas
      const { data } = canvas.getContext('2d').getImageData(0, 0, width, height)
      let left = -1
      for (let x = 0; x < width && left < 0; x++) for (let y = 0; y < height; y++) if (data[(y * width + x) * 4 + 3] > 0) { left = x; break }
      let blended = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0 && data[i] < 255) blended++
      return {
        width: outer.width,
        height: outer.height,
        gap: Math.max(Math.abs(inner.left - outer.left - frame), outer.bottom - frame - inner.bottom, outer.right - frame - inner.right),
        corner: data[3],
        blended,
        perPixel: width / (inner.width * devicePixelRatio),
        // The left edge of the ground explored, on the screen.
        ground: inner.left + left / devicePixelRatio,
        others: card.children.length,
        top: outer.top,
        clear: box(document.querySelector('.health-bar')).top - outer.bottom,
      }
    })()`)
  const wheel = (dy) =>
    chrome.evaluate(`(() => {
      const canvas = document.querySelector('.map-canvas'), at = canvas.getBoundingClientRect()
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: ${dy}, clientX: at.left + at.width / 3, clientY: at.top + at.height / 3, cancelable: true }))
      return 1
    })()`)
  await chrome.key('KeyM', 'm', 77)
  const map = await mapNow()
  expect(map.width > 100 && Math.abs(map.width - map.height) < 0.5, `the map is a square (${map.width} by ${map.height})`)
  expect(map.corner === 0 && map.ground > 0, 'nothing painted where it is unexplored')
  expect(map.others === 1, 'and nothing else on it')
  console.log('screenshot:', await chrome.screenshot('map.png'))
  const sizeOf = async (scale) => {
    await chrome.evaluate(`window.zz.settings.setGraphics({ interfaceScale: ${scale} }), 1`)
    await wait(400)
  }
  for (const scale of [0.5, 1, 1.5, 2]) {
    await sizeOf(scale)
    // (Back to the player.)
    await chrome.evaluate("document.querySelector('.map-canvas').dispatchEvent(new MouseEvent('dblclick')), 1")
    const from = await mapNow()
    const at = `the interface at ${scale * 100}%`
    expect(from.clear >= 0 && from.top >= 0, `${at}: the map is clear of the hotbar and of the health bar (by ${from.clear} px)`)
    expect(from.gap <= 0.5, `${at}: filled to its frame (${from.gap} px short)`)
    const middle = { x: 692, y: from.top + from.height / 2 }
    // (Once first, so the edge of the ground explored is in sight, however small the map is.)
    await chrome.drag(middle, { x: middle.x + 40, y: middle.y })
    const seenFrom = await mapNow()
    await chrome.drag(middle, { x: middle.x + 40, y: middle.y })
    const to = await mapNow()
    expect(Math.abs(to.ground - seenFrom.ground - 40) <= 2, `${at}: dragged with the mouse (40 px: ${to.ground - seenFrom.ground})`)
    // (Not all the way out, where the player's arrow is bigger than the ground explored.)
    const seen = []
    for (const turn of [0, -100, -100, 100, 100, 100]) {
      if (turn) await wheel(turn)
      seen.push(await mapNow())
    }
    expect(
      seen.every(({ blended, perPixel }) => blended === 0 && Math.abs(perPixel - 1) < 0.002),
      `${at}: no edge of it blended, zoomed in or out (${seen.map(({ blended }) => blended)})`,
    )
  }
  await sizeOf(1)

  // ---- one thing open at a time, the world shaded behind it
  const openNow = () =>
    chrome.evaluate(`(() => {
      const shown = (selector) => [...document.querySelectorAll(selector)].some((el) => el.getClientRects().length > 0)
      const open = [shown('.map-canvas') && 'map', shown('.quest-card') && 'quests', shown('.panels') && 'panels'].filter(Boolean)
      return [...open, shown('.screen-shade') && 'shade'].filter(Boolean).join(' ')
    })()`)
  const chest = await chrome.screenOf(2.5, 2.5)
  const steps = [
    ['M again', () => chrome.key('KeyM', 'm', 77), ''],
    ['E', () => chrome.key('KeyE', 'e', 69), 'panels shade'],
    ['L, over the inventory', () => chrome.key('KeyL', 'l', 76), 'quests shade'],
    ['M, over the quests', () => chrome.key('KeyM', 'm', 77), 'map shade'],
    ['E, over the map', () => chrome.key('KeyE', 'e', 69), 'panels shade'],
    ['E again', () => chrome.key('KeyE', 'e', 69), ''],
    ['a chest', () => chrome.rightClick(chest), 'panels shade'],
    ['M, over the chest', () => chrome.key('KeyM', 'm', 77), 'map shade'],
    ['Escape', () => chrome.key('Escape', 'Escape', 27), ''],
  ]
  for (const [what, act, want] of steps) {
    await act()
    const open = await openNow()
    expect(open === want, `${what}: ${want || 'nothing open'}${open === want ? '' : ` (but: ${open})`}`)
  }

  // ---- the pause menu, over the hotbar
  await chrome.key('Escape', 'Escape', 27)
  const over = await chrome.evaluate(`[...document.querySelectorAll('.slot-key')].filter((el) => el.getClientRects().length > 0).map((el) => {
    const at = el.getBoundingClientRect()
    return document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)?.closest('.pause') !== null
  })`)
  expect(over.length > 0 && over.every(Boolean), "the pause menu is over the hotbar's numbers")
  await chrome.key('Escape', 'Escape', 27)

  // ---- the quests
  const questsNow = () =>
    chrome.evaluate(`(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width } }
      const nodes = [...document.querySelectorAll('.quest-tree:not([hidden]) .quest-node')]
      const panel = document.querySelector('.quest-panel')
      return {
        shown: nodes.length > 0 && nodes[0].getClientRects().length > 0,
        nodes: nodes.map((node) => ({ tip: node.dataset.tip, done: node.classList.contains('is-done'), ...box(node) })),
        panel: panel.getClientRects().length > 0 ? panel.querySelector('.panel-title').textContent : undefined,
        text: panel.textContent,
        close: box(panel.querySelector('.panel-close')),
        areas: [...document.querySelectorAll('.quest-area')].map((area) => ({
          name: area.textContent,
          picked: area.querySelector('.slot').classList.contains('is-selected'),
          locked: area.getAttribute('aria-disabled') === 'true',
          tip: area.dataset.tip,
          ...box(area.querySelector('.slot')),
        })),
      }
    })()`)
  await chrome.key('KeyL', 'l', 76)
  for (const scale of [0.5, 2, 1]) {
    await sizeOf(scale)
    // (How far the bar goes into the frame, top and bottom, in CSS pixels, and whether it is drawn in the frame's art.)
    const bar = await chrome.evaluate(`(() => {
      const card = document.querySelector('.quest-card'), bar = document.querySelector('.quest-bar')
      const outer = card.getBoundingClientRect(), box = bar.getBoundingClientRect(), scale = outer.width / card.offsetWidth
      const frame = parseFloat(getComputedStyle(card).borderTopWidth)
      return {
        into: [box.top - outer.top, outer.bottom - box.bottom].map((from) => frame - from / scale),
        frame,
        art: getComputedStyle(bar).borderImageSource === getComputedStyle(card).borderImageSource,
      }
    })()`)
    expect(
      bar.art && bar.into.every((by) => by > 0 && by < bar.frame),
      `the bar beside the areas is the card's frame again, joined to it at both ends (${bar.into.map((by) => by.toFixed(1))} of ${bar.frame} px)`,
    )
    const clear = await chrome.evaluate(
      "(() => { const box = (what) => document.querySelector(what).getBoundingClientRect(), card = box('.quest-card'); return Math.min(card.top, box('.health-bar').top - card.bottom) })()",
    )
    expect(clear >= 0, `the quests are clear of the hotbar and of the health bar, the interface at ${scale * 100}% (by ${clear} px)`)
  }
  const tree = await questsNow()
  const areas = ['lich', 'golem'].map((area) => JSON.parse(readFileSync(join(repo, `data/quests/${area}.json`), 'utf8')))
  const quests = Object.values(areas[0].quests)
  const nodeOf = (quest) => tree.nodes.find((node) => node.tip === quest.name)
  const axe = nodeOf(quests.find((quest) => quest.make?.axe))
  const first = nodeOf(quests.find((quest) => !quest.after))
  expect(axe.done && !first.done, 'the axe the player holds is done, and the first quest is not')
  expect(tree.panel === undefined, 'no panel until one is clicked')
  // (In view: as those clicked have to be.)
  const card = await chrome.evaluate(
    "(() => { const { left, right, top, bottom } = document.querySelector('.quest-window').getBoundingClientRect(); return { left, right, top, bottom } })()",
  )
  const inView = ({ x, y, w }) => x - w > card.left && x + w < card.right && y - w > card.top && y + w < card.bottom
  const latest = tree.nodes.findLast((node) => node.done)
  expect(inView(latest) && Math.abs(latest.x - (card.left + card.right) / 2) <= 1, `they open at the one done last (${latest.tip})`)
  const other = tree.nodes.find((node) => !node.done && inView(node))
  await chrome.leftClick(latest)
  const picked = await questsNow()
  expect(picked.panel === latest.tip && picked.text.includes('Done'), `clicked, its panel opens (${picked.text})`)
  await chrome.leftClick(other)
  const next = await questsNow()
  expect(next.panel === other.tip && /0 \/ \d/.test(next.text), `and another's in its place (${next.text})`)
  console.log('screenshot:', await chrome.screenshot('quests.png'))
  // (The longest name there is, in its place.)
  const x = await chrome.evaluate(`(() => {
    const title = document.querySelector('.quest-panel .panel-title'), name = title.textContent
    title.textContent = ${JSON.stringify(
      areas
        .flatMap((area) => Object.values(area.quests))
        .map(({ name }) => name)
        .reduce((a, b) => (b.length > a.length ? b : a)),
    )}
    const { offsetWidth, offsetHeight } = document.querySelector('.quest-panel .panel-close')
    title.textContent = name
    const want = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pack-close-width'))
    return { width: offsetWidth, height: offsetHeight, want }
  })()`)
  expect(x.width === x.want, `its X is its full width beside the longest name (${x.width} by ${x.height}, of ${x.want})`)
  await chrome.leftClick(next.close)
  expect((await questsNow()).panel === undefined, 'its X closes it')
  const moved = async (from, what) => {
    const before = (await questsNow()).nodes[0]
    await chrome.drag(from, { x: from.x + 50, y: from.y + 30 })
    const after = await questsNow()
    const by = [after.nodes[0].x - before.x, after.nodes[0].y - before.y]
    expect(Math.abs(by[0] - 50) <= 1 && Math.abs(by[1] - 30) <= 1 && after.panel === undefined, `dragged from ${what} (${by})`)
    return after
  }
  await moved({ x: latest.x + latest.w * 0.65, y: latest.y }, 'beside a quest')
  const away = await moved({ x: latest.x + 50, y: latest.y + 30 }, 'on a quest, which does not open')
  await chrome.evaluate("document.querySelector('.quest-window').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 1")
  const back = await questsNow()
  expect(back.nodes[0].x === tree.nodes[0].x && away.nodes[0].x !== back.nodes[0].x, 'a double click brings it back')

  // ---- their areas
  const namesOf = (area) => Object.values(area.quests).map(({ name }) => name)
  const shows = ({ nodes }, area) => JSON.stringify(nodes.map(({ tip }) => tip)) === JSON.stringify(namesOf(area))
  const { areas: tabs } = back
  expect(
    JSON.stringify(tabs.map(({ name }) => name)) === JSON.stringify(areas.map(({ name }) => name)),
    `the areas are beside them (${tabs.map(({ name }) => name)})`,
  )
  expect(tabs[0].picked && !tabs[0].locked && tabs.slice(1).every((tab) => tab.locked && !tab.picked), 'the first is shown, and the others are locked')
  const ends = areas[0].quests[areas[0].last]
  expect(tabs[1].tip.includes(ends.name), `the next says what opens it (${tabs[1].tip})`)
  await chrome.leftClick(tabs[1])
  expect(shows(await questsNow(), areas[0]), 'clicked, it stays shut')
  // What the first area's last quest asks for is in the chest.
  await chrome.key('KeyL', 'l', 76)
  await chrome.rightClick(chest)
  await chrome.evaluate("[...document.querySelectorAll('.panels button')].find((one) => one.textContent === 'Take all').click(), 1")
  await wait(500)
  await chrome.key('KeyL', 'l', 76)
  const opened = await questsNow()
  expect(!opened.areas[1].locked && opened.areas[1].tip === undefined, "the first area's last quest done, the next is open")
  expect(opened.areas[1].picked && !opened.areas[0].picked && shows(opened, areas[1]), 'and the quests open at it')
  console.log('screenshot:', await chrome.screenshot('quests-next-area.png'))
  await chrome.leftClick(opened.areas[0])
  const again = await questsNow()
  expect(again.areas[0].picked && shows(again, areas[0]), 'the first clicked, it is shown')
  await chrome.key('KeyL', 'l', 76)
  await chrome.key('KeyL', 'l', 76)
  expect(shows(await questsNow(), areas[0]), 'and still is, the quests opened again')
  await chrome.key('Escape', 'Escape', 27)
  expect(!(await questsNow()).shown && (await chrome.evaluate("document.querySelector('.pause-card')?.getClientRects().length ?? 0")) === 0, 'Escape closes it')
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
