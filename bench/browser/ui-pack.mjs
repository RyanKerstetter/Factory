// The UI pack check (npm run browser:ui-pack): in the gear scenario's world (see gear-scenario.ts), the game starts in
// Gray, and Material chosen in the Graphics settings (Escape, Settings, Graphics, the UI pack list, which has no
// Default) puts its pictures on the page. With the inventory open, the panels have the pack's frame and the slots, the
// hotbar's slots and the health bar are the pack's sizes; the pack switched to Gray and back with it still open
// (through the game's settings, as the list does: the menu cannot be open over the inventory) changes them at once; a
// slot picked, or under the mouse, keeps its size. Then a chest opened in the pack, and Gray again. In both packs the
// health bar is over the hotbar's panel, not in it, as long, as full and as marked as health-bars.ts says (drawn by a
// hotbar made for the check, for health the player cannot have yet), and both are under the shade while the inventory is
// open; every kind of number is outlined; the inventory's close button is the pack's X button. Screenshots are kept.
import { check, openChrome, servePage, wait } from './browser.mjs'

await check('ui-pack', async ({ expect, keep }) => {
  const page = keep(await servePage({ scenario: 'bench/browser/gear-scenario.ts' }))
  const chrome = keep(await openChrome())
  await chrome.goto(page.url('/smoke.html?solo=11&name=Pack'))
  expect(await chrome.until("document.getElementById('status')?.textContent === 'started'"), 'the game started')
  await wait(2500)
  // Gray from the start.
  const panelPicture = () => chrome.evaluate("document.documentElement.style.getPropertyValue('--pack-panel')")
  const panelIs = (picture, same) =>
    `document.documentElement.classList.contains('ui-pack-panel') && (document.documentElement.style.getPropertyValue('--pack-panel') === ${JSON.stringify(picture)}) === ${same}`
  expect(await chrome.until(panelIs('', false), 5000), 'the game starts in a pack')
  expect((await chrome.evaluate('window.zz.settings.graphics.uiPack')) === 'gray', 'Gray, until another is chosen')
  const grayPanel = await panelPicture()

  // Material, chosen as a player chooses it.
  await chrome.key('Escape', 'Escape', 27)
  const chosen = await chrome.evaluate(`(() => {
    const byText = (selector, text) => [...document.querySelectorAll(selector)].find((each) => each.textContent === text)
    byText('.pause-card .btn', 'Settings')?.click()
    byText('.tab', 'Graphics')?.click()
    const row = [...document.querySelectorAll('.settings-row')].find((each) => each.querySelector('.controls-label')?.textContent === 'UI pack')
    const select = row?.querySelector('select')
    if (!select) return false
    select.value = 'material'
    select.dispatchEvent(new Event('change'))
    return true
  })()`)
  expect(chosen === true, 'the Graphics tab has a UI pack list')
  expect(await chrome.until(panelIs(grayPanel, false), 5000), 'Material puts its pictures on the page')
  // The list names every pack under res/ui by its folder's name, and nothing else; Material's switches stand in for
  // the checkboxes.
  const names = await chrome.evaluate(
    "[...[...document.querySelectorAll('.settings-row')].find((each) => each.querySelector('.controls-label')?.textContent === 'UI pack').querySelectorAll('option')].map((option) => option.textContent)",
  )
  expect(['Gray', 'Material'].every((name) => names?.includes(name)) && !names.includes('Default'), `the packs by their names, no Default (${names})`)
  const box = () =>
    chrome.evaluate(
      "(() => { const box = document.querySelector('.settings-row input[type=checkbox]'); const s = getComputedStyle(box); return { appearance: s.appearance, picture: s.backgroundImage.startsWith('url(') } })()",
    )
  const asSwitch = await box()
  expect(asSwitch.appearance === 'none' && asSwitch.picture, `a checkbox is the pack's switch (${JSON.stringify(asSwitch)})`)
  console.log('screenshot:', await chrome.screenshot('ui-pack-settings.png'))
  await chrome.key('Escape', 'Escape', 27)
  await chrome.key('Escape', 'Escape', 27)

  // What the pack sets, and the boxes it sets it on (the interface at 100%, so a CSS pixel is a pixel of the page).
  const look = () =>
    chrome.evaluate(`(() => {
      const root = getComputedStyle(document.documentElement)
      const px = (name) => parseFloat(root.getPropertyValue(name))
      const size = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { w: r.width, h: r.height } }
      const panels = [...document.querySelectorAll('.panels > .panel')].filter((panel) => panel.getClientRects().length > 0)
      return {
        pixel: document.documentElement.classList.contains('ui-pack'),
        frames: panels.map((panel) => getComputedStyle(panel).borderImageSource !== 'none'),
        hotbarFrame: getComputedStyle(document.querySelector('.hotbar-panel')).borderImageSource !== 'none',
        slotSize: px('--slot-size'),
        packSlotSize: px('--pack-slot-size'),
        hotbarSize: px('--hotbar-slot-size'),
        healthHeight: px('--pack-health-height'),
        slots: [...document.querySelectorAll('.panels .slot')].map(size),
        hotbar: [...document.querySelectorAll('.hotbar-slot')].map(size),
        health: size([...document.querySelectorAll('.health-bar')].find((bar) => bar.getClientRects().length > 0)),
        healthAt: (() => {
          const panel = document.querySelector('.hotbar-panel')
          const bars = document.querySelector('.health-bars')
          const shade = document.querySelector('.screen-shade')
          if (!bars || !shade) return null
          // (The shade covers what comes before it on the page.)
          const under = (what) => (shade.compareDocumentPosition(document.querySelector(what)) & Node.DOCUMENT_POSITION_PRECEDING) !== 0
          const outer = panel.getBoundingClientRect()
          const box = bars.getBoundingClientRect()
          return { inPanel: panel.contains(bars), gap: outer.top - box.bottom, left: box.left - outer.left, share: box.width / outer.width, shaded: !shade.hidden && under('.hotbar-wrap') && !under('.panels') }
        })(),
        // Every kind of number label: a crisp black outline (a shadow each way, none blurred).
        outlined: ['slot-count', 'slot-key', 'recipe-tile-count', 'recipe-need-count', 'gauge-text', 'boss-hp'].filter((name) => {
          const probe = document.createElement('span')
          probe.className = name
          document.querySelector('.game-hud').append(probe)
          const shadow = getComputedStyle(probe).textShadow
          probe.remove()
          return !['-1px -1px', '1px -1px', '-1px 1px', '1px 1px'].every((offset) => shadow.includes('rgb(0, 0, 0) ' + offset + ' 0px'))
        }),
        picked: size(document.querySelector('.panels .slot.is-selected')),
        closeSize: { w: px('--pack-close-width'), h: px('--pack-close-height') },
        close: (() => {
          const button = [...document.querySelectorAll('.panels .panel-close')].find((each) => each.getClientRects().length > 0)
          if (!button) return null
          const style = getComputedStyle(button)
          return { ...size(button), picture: style.backgroundImage !== 'none', text: style.color !== 'rgba(0, 0, 0, 0)' }
        })(),
      }
    })()`)
  // In either pack: the health bars just over the hotbar's panel rather than in it, from its left end and no wider,
  // and shaded with it while a panel is open; every number outlined.
  const healthOver = (seen, what) => {
    const at = seen.healthAt
    expect(
      at && !at.inPanel && at.gap > 0 && Math.abs(at.left) <= 0.5 && at.share <= 1 + 1e-6 && at.shaded,
      `${what}: the health bars over the hotbar's panel, not in it, from its left end and no wider, shaded with it (${JSON.stringify(at)})`,
    )
    expect(seen.outlined.length === 0, `${what}: every number outlined in black (not: ${seen.outlined.join(', ')})`)
  }

  // The health bars for a player's health out of their most (see health-bars.ts), as a hotbar draws them: each as long,
  // as full and marked where the numbers say, the second over the first, and no number on them.
  const bars = (health, maxHealth) =>
    chrome.evaluate(`(async () => {
      const { createHotbarView } = await import('/src/ui/hotbar-view.ts')
      const { healthBar } = await import('/src/ui/health-bars.ts')
      const hud = document.querySelector('.game-hud')
      const real = hud.querySelector('.hotbar-wrap')
      real.style.visibility = 'hidden'
      const holder = document.createElement('div')
      holder.style.display = 'contents'
      hud.append(holder)
      const empty = { item: 0, count: 0 }
      createHotbarView(holder, () => {}).update({
        slots: Array.from({ length: 9 }, () => empty), selected: -1, keys: [], health: ${health}, maxHealth: ${maxHealth},
        food: empty, foodKey: 'F', foodReady: 1, buffs: [], now: 0,
      })
      const shape = healthBar(${health}, ${maxHealth})
      const full = holder.querySelector('.health-bars').getBoundingClientRect()
      const shown = [...holder.querySelectorAll('.health-bar')].filter((bar) => bar.getClientRects().length > 0)
      const wrong = []
      if (shown.length !== 1) wrong.push(\`\${shown.length} bars shown, not one\`)
      const bar = shown[0]
      if (bar) {
        const box = bar.getBoundingClientRect()
        const ticks = bar.querySelector('.health-ticks')
        const inside = ticks.getBoundingClientRect()
        const share = (selector) => bar.querySelector(selector).getBoundingClientRect().width / inside.width
        const marks = [...bar.querySelectorAll('.health-ticks i')].map((tick) => { const r = tick.getBoundingClientRect(); return ((r.left + r.right) / 2 - inside.left) / inside.width })
        const clipped = Number(/inset\\(0(?:px)? ([\\d.]+)%/.exec(ticks.style.clipPath)?.[1] ?? 0) / 100
        if (Math.abs(box.width - shape.length * full.width) > 1) wrong.push(\`\${box.width}px long, not \${shape.length} of \${full.width}px\`)
        if (Math.abs(share('.health-fill') - shape.fill) > 0.01) wrong.push(\`\${share('.health-fill')} red, not \${shape.fill}\`)
        if (Math.abs(share('.health-over') - shape.over) > 0.01) wrong.push(\`\${share('.health-over')} yellow, not \${shape.over}\`)
        if (marks.length !== shape.ticks.length || marks.some((at, j) => Math.abs(at - shape.ticks[j]) * inside.width > 1.5)) wrong.push(\`marked at \${marks.map((at) => at.toFixed(3))}, not \${shape.ticks.map((at) => at.toFixed(3))}\`)
        if (Math.abs(clipped - (1 - shape.fill)) > 0.005) wrong.push(\`marks shown over \${1 - clipped} of it, not the red's \${shape.fill}\`)
        if (bar.textContent.trim() !== '') wrong.push(\`it says "\${bar.textContent}"\`)
      }
      // The food cooldown, while it runs: over the food slot, clear of the bars however long they are.
      const cooling = holder.querySelector('.food-cooldown')
      cooling.hidden = false
      const cool = cooling.getBoundingClientRect()
      const food = holder.querySelector('.food-slot').getBoundingClientRect()
      if (Math.abs((cool.left + cool.right) / 2 - (food.left + food.right) / 2) > 1) wrong.push('the food cooldown not over the food slot')
      if (cool.bottom > food.top) wrong.push('the food cooldown not over the hotbar')
      for (const bar of shown) {
        const box = bar.getBoundingClientRect()
        if (cool.left < box.right && box.left < cool.right && cool.top < box.bottom && box.top < cool.bottom) wrong.push('the food cooldown over a health bar')
      }
      const heights = shown.map((bar) => bar.getBoundingClientRect().height)
      holder.remove()
      real.style.visibility = ''
      return { wrong, heights }
    })()`)
  const barsRight = async (what, height) => {
    for (const [health, maxHealth] of [
      [60, 100],
      [100, 100],
      [200, 200],
      [250, 300],
      [450, 500],
    ]) {
      const seen = (await bars(health, maxHealth)) ?? { wrong: ['the page could not draw them'], heights: [] }
      const tall = height === undefined || seen.heights.every((each) => each === height)
      expect(
        seen.wrong.length === 0 && tall,
        `${what}: ${health} of ${maxHealth} health drawn as the bars say (${[...seen.wrong, ...(tall ? [] : [`heights ${seen.heights}`])].join('; ') || 'ok'})`,
      )
    }
  }
  const allOf = (boxes, side) => boxes.length > 0 && boxes.every((box) => box.w === side && box.h === side)
  const inPack = (seen, what) => {
    expect(seen.pixel, `${what}: ui-pack on the page`)
    expect(seen.frames.length > 0 && seen.frames.every(Boolean) && seen.hotbarFrame, `${what}: every panel and the hotbar framed (${seen.frames})`)
    expect(
      seen.slotSize === seen.packSlotSize && allOf(seen.slots, seen.slotSize),
      `${what}: every slot the slot piece's size, ${seen.slotSize}px (${JSON.stringify(seen.slots[0])})`,
    )
    expect(allOf(seen.hotbar, seen.hotbarSize), `${what}: every hotbar slot ${seen.hotbarSize}px (${JSON.stringify(seen.hotbar[0])})`)
    expect(seen.health?.h === seen.healthHeight, `${what}: the health bar ${seen.healthHeight}px tall (${seen.health?.h})`)
    healthOver(seen, what)
    expect(
      seen.close?.picture && !seen.close.text && seen.close.w === seen.closeSize.w && seen.close.h === seen.closeSize.h,
      `${what}: the close button is the X button, its size, its × hidden (${JSON.stringify(seen.close)})`,
    )
  }

  await chrome.key('KeyE', 'e', 69)
  inPack(await look(), 'the inventory')
  // Lines a pixel of the art wide; a slot under the mouse drawn in the pack's hovered square, not outlined.
  const lines = await chrome.evaluate("getComputedStyle(document.querySelector('.panels .panel-header')).borderBottomWidth")
  expect(lines === '2px', `a panel's line a pixel of the art (${lines})`)
  const hoverSlot = await chrome.evaluate(
    "(() => { const s = [...document.querySelectorAll('.panels .slot.is-movable')].find((e) => e.getClientRects().length); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()",
  )
  const plainSquare = await chrome.evaluate("getComputedStyle(document.querySelector('.panels .slot')).borderImageSource")
  await chrome.mouseMove(hoverSlot, false)
  await wait(200)
  const hovered = await chrome.evaluate(
    `(() => { const s = document.elementFromPoint(${hoverSlot.x}, ${hoverSlot.y}).closest('.slot'); const c = getComputedStyle(s); return { square: c.borderImageSource, outline: c.outlineStyle } })()`,
  )
  expect(
    hovered.square !== plainSquare && hovered.square.startsWith('url(') && hovered.outline === 'none',
    `a hovered slot swaps to the hovered square (${hovered.outline})`,
  )
  // An empty slot under the mouse too (a click on it moves nothing, but it is a slot all the same).
  const middleOf = (selector) =>
    chrome.evaluate(
      `(() => { const s = [...document.querySelectorAll("${selector}")].find((e) => e.getClientRects().length); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`,
    )
  const squareAt = (at) => chrome.evaluate(`getComputedStyle(document.elementFromPoint(${at.x}, ${at.y}).closest('.slot')).borderImageSource`)
  const emptySlot = await middleOf('.panels .slot.is-empty:not([data-mark])')
  await chrome.mouseMove(emptySlot, false)
  await wait(200)
  expect((await squareAt(emptySlot)) === hovered.square, 'an empty slot under the mouse swaps to the hovered square too')
  // An empty special slot (the ammunition's) in its own square, and under the mouse in its own hovered one.
  const ammoSlot = await middleOf(".panels .slot.is-empty[data-mark='ammo']")
  const ammoSquare = await squareAt(ammoSlot)
  await chrome.mouseMove(ammoSlot, false)
  await wait(200)
  const ammoHovered = await squareAt(ammoSlot)
  expect(
    ammoSquare.startsWith('url(') && ![plainSquare, hovered.square, ammoSquare].includes(ammoHovered),
    'an empty ammunition slot in its own square, and its own hovered one under the mouse',
  )
  await chrome.mouseMove({ x: 5, y: 5 }, false)
  // A recipe picked in the crafting book, and the held slot both on the hotbar and in the inventory's hotbar row: drawn
  // in the hovered square, not outlined.
  await chrome.evaluate("[...document.querySelectorAll('.panels .recipe-tile')].filter((t) => t.getClientRects().length)[1].click()")
  await wait(200)
  const recipePick = await chrome.evaluate(`(() => {
    const tile = getComputedStyle(document.querySelector('.panels .recipe-tile.is-selected'))
    const held = getComputedStyle(document.querySelector('.hotbar-slot.is-active'))
    const row = getComputedStyle(document.querySelector('.panels .slot.is-selected'))
    return {
      square: tile.borderImageSource,
      outline: tile.outlineStyle,
      held: [held.borderImageSource, held.outlineStyle],
      row: [row.borderImageSource, row.outlineStyle],
    }
  })()`)
  expect(recipePick.square === hovered.square && recipePick.outline === 'none', `the picked recipe drawn in the hovered square (${recipePick.outline})`)
  expect(recipePick.held[0] === hovered.square && recipePick.held[1] === 'none', `the held hotbar slot in the hovered square (${recipePick.held[1]})`)
  expect(recipePick.row[0] === hovered.square && recipePick.row[1] === 'none', `the inventory's held slot in the hovered square (${recipePick.row[1]})`)
  await barsRight('Material', (await look()).healthHeight)
  const materialPanel = await panelPicture()

  // A slot piece redrawn bigger (the game reads its size from the file): every slot and recipe tile follows it.
  const followed = await chrome.evaluate(`(() => {
    const style = document.documentElement.style
    const was = style.getPropertyValue('--pack-slot-size')
    style.setProperty('--pack-slot-size', '52px')
    const sides = [...document.querySelectorAll('.panels .slot, .panels .recipe-tile')].map((el) => el.getBoundingClientRect().width)
    style.setProperty('--pack-slot-size', was)
    return sides.length > 0 && sides.every((side) => side === 52)
  })()`)
  expect(followed, 'a bigger slot piece: every slot and recipe tile follows it')

  // The box shown while connecting: its words in its middle, though the frame makes it taller than they are.
  const centred = await chrome.evaluate(`(() => {
    const box = document.createElement('div')
    box.className = 'connecting'
    box.textContent = 'Connecting…'
    document.querySelector('.game-hud').append(box)
    const outer = box.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(box)
    const words = range.getBoundingClientRect()
    box.remove()
    return Math.abs((words.top + words.bottom) / 2 - (outer.top + outer.bottom) / 2) <= 1
  })()`)
  expect(centred, "the connecting box's words in its middle")

  // Switched to Gray with the inventory open (its own pictures, every part drawn), and back.
  await chrome.evaluate("window.zz.settings.setGraphics({ uiPack: 'gray' })")
  expect(await chrome.until(panelIs(grayPanel, true), 5000), 'Gray, the inventory open')
  const inGray = await look()
  inPack(inGray, 'Gray, the inventory open')
  await barsRight('Gray', inGray.healthHeight)
  await chrome.evaluate("window.zz.settings.setGraphics({ uiPack: 'material' })")
  expect(await chrome.until(panelIs(materialPanel, true), 5000), 'back to Material')
  inPack(await look(), 'Material again, the inventory open')

  // A slot picked (the second hotbar slot), and one under the mouse: the same size as the rest.
  await chrome.key('Digit2', '2', 50)
  const picked = await look()
  expect(picked.picked?.w === picked.slotSize && picked.picked?.h === picked.slotSize, `the picked slot keeps its size (${JSON.stringify(picked.picked)})`)
  expect(allOf(picked.hotbar, picked.hotbarSize), 'the picked hotbar slot keeps its size')
  const first = await chrome.evaluate(
    "(() => { const r = document.querySelector('.panels .slot.is-movable').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()",
  )
  await chrome.mouseMove(first, false)
  await wait(200)
  expect(allOf((await look()).slots, picked.slotSize), 'a slot under the mouse keeps its size')
  console.log('screenshot:', await chrome.screenshot('ui-pack-inventory.png'))

  // A chest, in the pack; then Gray with it open.
  await chrome.key('Escape', 'Escape', 27)
  await chrome.rightClick(await chrome.screenOf(2.5, 2.5))
  const atChest = await look()
  expect(atChest.frames.length === 3, `Gear, the inventory and the chest open (${atChest.frames.length} panels)`)
  inPack(atChest, 'the chest')
  console.log('screenshot:', await chrome.screenshot('ui-pack-chest.png'))
  await chrome.evaluate("window.zz.settings.setGraphics({ uiPack: 'gray' })")
  expect(await chrome.until(panelIs(grayPanel, true), 5000), 'Gray, the chest open')
  inPack(await look(), 'Gray, the chest open')
  expect(chrome.errors.length === 0, `nothing went wrong on the page${chrome.errors.length ? `: ${chrome.errors.slice(0, 5).join(' | ')}` : ''}`)
})
