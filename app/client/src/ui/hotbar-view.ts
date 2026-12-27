import { dataKey, getItem, HOTBAR_SLOTS, isFilled, itemName, type ItemId, type Slot } from '@factory/shared'
import { showIcon } from './icons.ts'
import { itemTip } from './item-tip.ts'
import { element, pixelImage } from './dom.ts'
import { cooldownPicture, createBuffBarView, type BuffView } from './buff-bar-view.ts'
import { HEALTH_BARS, healthBars } from './health-bars.ts'

export type HotbarState = {
  // The player's whole inventory; the hotbar is its first HOTBAR_SLOTS slots.
  slots: readonly Slot[]
  // The slot picked, or -1 for none (bare hands: Q puts away what is held).
  selected: number
  // The key for each hotbar slot, as the player has bound it ("1"), or an empty string.
  keys: readonly string[]
  // The player's health, out of `maxHealth` (see playerMaxHealth).
  health: number
  maxHealth: number
  // The potion slot, its key, and how far through the potion cooldown the player is (1: ready to drink).
  potion: Slot
  potionKey: string
  potionReady: number
  // The potion last taken while the cooldown runs (see Use.potionCooldown): shown over the potion slot.
  potionCooldown?: { item: ItemId; done: number; left: number }
  // What the player ate that is still working on them (the buff bar), and the time now (page time, ms).
  buffs: readonly BuffView[]
  now: number
}

export type HotbarView = { update(state: HotbarState): void }

// The hotbar along the bottom: the first HOTBAR_SLOTS slots of the player's inventory, one of them picked (with its
// key, or a click), or none for bare hands; and at its right end the potion slot. Just over it, apart from its panel,
// the player's health, from its left end part of the way across: a bar as long as their most health makes it, and past
// a bar's worth a second over it (see health-bars.ts). How warm their body is is shown only by the frost over the view
// (see frost-view.ts). Over those, the name of what is picked; and over the left end the buff bar (see
// buff-bar-view.ts).
export function createHotbarView(container: HTMLElement, onSelect: (slot: number) => void): HotbarView {
  const caption = element('div', 'hotbar-caption')
  // The health bars, the first along the bottom: each filled red, and marked every HEALTH_TICK of health.
  const healthBarViews = Array.from({ length: HEALTH_BARS }, () => {
    const fill = element('div', 'health-fill')
    const ticks = element('div', 'health-ticks')
    const root = element('div', 'health-bar', fill, ticks)
    root.dataset.tip = 'Health'
    return { root, fill, ticks, ticksShown: '' }
  })
  const healthBarsRoot = element('div', 'health-bars', ...healthBarViews.map((bar) => bar.root).reverse())
  const cells = Array.from({ length: HOTBAR_SLOTS }, (_, index) => {
    const key = element('span', 'slot-key')
    const icon = pixelImage('hotbar-icon')
    const count = element('span', 'slot-count')
    const slot = element('button', 'hotbar-slot', key, icon, count)
    slot.type = 'button'
    slot.addEventListener('click', () => onSelect(index))
    return { slot, key, icon, count }
  })
  const bar = element('div', 'hotbar', ...cells.map((cell) => cell.slot))
  // The potion slot, at the right end: what F drinks. While the player cannot take another potion yet, its picture is
  // grey, its colour coming back clockwise from the top as the cooldown runs (brighter and brighter); in full colour
  // (and its border gold) once they can.
  const potionKey = element('span', 'slot-key')
  const potionIcon = cooldownPicture('hotbar-icon')
  const potionCount = element('span', 'slot-count')
  const potionSlot = element('div', 'hotbar-slot potion-slot', potionKey, potionIcon.root, potionCount)
  bar.append(element('div', 'hotbar-gap'), potionSlot)
  const buffBar = createBuffBarView()
  // Over the potion slot, while the cooldown runs: the potion last taken (a health potion, a mushroom), grey when it is
  // taken and its colour coming back clockwise from the top, brighter as the cooldown runs, until another can be taken.
  const cooldownIcon = cooldownPicture('buff-icon')
  const potionCooldown = element('div', 'buff potion-cooldown', cooldownIcon.root)
  potionCooldown.hidden = true
  // The health bars sit just over the hotbar's panel, apart from it, and the potion cooldown at the same height over
  // the potion slot; the buff bar and the name of what is picked go over them.
  const vitals = element('div', 'vitals', healthBarsRoot, potionCooldown)
  container.append(element('div', 'hotbar-wrap', element('div', 'hotbar-over', buffBar.root, caption), vitals, element('div', 'hotbar-panel', bar)))

  let shown = ''
  return {
    update({ slots, selected, keys, health, maxHealth, potion, potionKey: drinkKey, potionReady, potionCooldown: cooling, buffs, now }) {
      buffBar.update(buffs, now)
      potionCooldown.hidden = !cooling
      if (cooling) {
        cooldownIcon.show(cooling.item, cooling.done, true)
        const tip = `${getItem(cooling.item).name}\nAnother potion in ${Math.ceil(cooling.left / 1000)} s`
        if (potionCooldown.dataset.tip !== tip) potionCooldown.dataset.tip = tip
      }
      const hasPotion = isFilled(potion)
      potionSlot.classList.toggle('is-empty', !hasPotion)
      potionKey.textContent = drinkKey
      const ready = Math.max(0, Math.min(1, potionReady))
      if (hasPotion) potionIcon.show(potion.item, ready, true)
      else potionIcon.hide()
      potionSlot.dataset.tip = hasPotion ? itemTip(potion.item, potion.data) : 'Potion'
      potionCount.textContent = hasPotion && potion.count > 1 ? String(potion.count) : ''
      potionSlot.classList.toggle('is-ready', ready >= 1 && hasPotion)
      const shapes = healthBars(health, maxHealth)
      healthBarViews.forEach((bar, index) => {
        const shape = shapes[index]
        bar.root.hidden = !shape
        if (!shape) return
        bar.root.style.width = `${shape.length * 100}%`
        bar.fill.style.transform = `scaleX(${shape.fill})`
        const marks = shape.ticks.join(',')
        if (bar.ticksShown === marks) return
        bar.ticksShown = marks
        bar.ticks.replaceChildren(
          ...shape.ticks.map((at) => {
            const tick = element('i')
            tick.style.left = `${at * 100}%`
            return tick
          }),
        )
      })
      const key = `${selected}|${keys.join(',')}|${slots
        .slice(0, HOTBAR_SLOTS)
        .map((slot) => `${slot.item}:${slot.count}:${dataKey(slot.data)}`)
        .join(',')}`
      if (key === shown) return
      shown = key
      cells.forEach((cell, index) => {
        const slot = slots[index]
        const filled = isFilled(slot)
        cell.slot.classList.toggle('is-active', index === selected)
        cell.key.textContent = keys[index] ?? ''
        cell.key.hidden = !keys[index]
        cell.icon.hidden = !filled
        if (filled) showIcon(cell.icon, slot.item)
        cell.count.textContent = filled && slot.count > 1 ? String(slot.count) : ''
        if (filled) cell.slot.dataset.tip = itemTip(slot.item, slot.data)
        else delete cell.slot.dataset.tip
      })
      const held = slots[selected]
      const holding = isFilled(held)
      caption.hidden = !holding
      caption.textContent = holding ? itemName(held) : ''
      caption.classList.toggle('is-active', holding)
    },
  }
}
