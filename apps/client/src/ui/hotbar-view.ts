import { BODY_MAX, COLD_AT, DEADLY_COLD_AT, FREEZING_AT, getItem, HOTBAR_SLOTS, isFilled, type ItemId, type Slot } from '../../../../packages/shared/src/index.ts'
import { showIcon } from './icons.ts'
import { itemTip } from './item-tip.ts'
import { element, pixelImage } from './dom.ts'
import { cooldownPicture, createBuffBarView, type BuffView } from './buff-bar-view.ts'

export type HotbarState = {
  // The player's whole inventory; the hotbar is its first HOTBAR_SLOTS slots.
  slots: readonly Slot[]
  // The slot picked, or -1 for none (bare hands: Q puts away what is held).
  selected: number
  // The key for each hotbar slot, as the player has bound it ("1"), or an empty string.
  keys: readonly string[]
  // The player's health, out of `maxHealth` (see playerMaxHealth), and how warm their body is, in °C (see cold.ts).
  health: number
  maxHealth: number
  body: number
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
// key, or a click), or none for bare hands; and at its right end the potion slot. Joined to it along its top, the player's health and, beside it, how warm their body
// is (a gauge from deadly cold to warm, its colour going from deep blue through pale blue to orange as it warms, and the
// degrees in it); over both, the name of what is picked; and over its left end the buff bar (see buff-bar-view.ts).
export function createHotbarView(container: HTMLElement, onSelect: (slot: number) => void): HotbarView {
  const caption = element('div', 'hotbar-caption')
  const healthFill = element('div', 'health-fill')
  const healthText = element('span', 'health-text')
  const healthBar = element('div', 'health-bar', healthFill, healthText)
  healthBar.dataset.tip = 'Health'
  const bodyFill = element('div', 'body-fill')
  const bodyText = element('span', 'body-text')
  const bodyBar = element('div', 'body-bar', bodyFill, bodyText)
  bodyBar.dataset.tip = 'Body temperature: below 0° you are cold and slow down; below the deep blue you freeze, and lose health'
  const vitals = element('div', 'vitals', healthBar, bodyBar)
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
  // The potion slot, at the right end: what F drinks. While the player cannot take another potion yet, its picture greys
  // out clockwise from the top as the cooldown runs down, as the buff bar's pictures do as they wear off; in full colour
  // again (and its border gold) once they can.
  const potionKey = element('span', 'slot-key')
  const potionIcon = cooldownPicture('hotbar-icon')
  const potionCount = element('span', 'slot-count')
  const potionSlot = element('div', 'hotbar-slot potion-slot', potionKey, potionIcon.root, potionCount)
  bar.append(element('div', 'hotbar-gap'), potionSlot)
  const buffBar = createBuffBarView()
  // Over the potion slot, while the cooldown runs: the potion last taken (a health potion, a mushroom), greying out
  // clockwise as the buff bar's pictures do, until another can be taken.
  const cooldownIcon = cooldownPicture('buff-icon')
  const potionCooldown = element('div', 'buff potion-cooldown', cooldownIcon.root)
  potionCooldown.hidden = true
  // The health bar is the top edge of the hotbar's own panel, so the two read as one; the buff bar sits over its left end.
  container.append(element('div', 'hotbar-wrap', element('div', 'hotbar-over', buffBar.root, caption, potionCooldown), element('div', 'hotbar-panel', vitals, bar)))

  let shown = ''
  return {
    update({ slots, selected, keys, health, maxHealth, body, potion, potionKey: drinkKey, potionReady, potionCooldown: cooling, buffs, now }) {
      buffBar.update(buffs, now)
      potionCooldown.hidden = !cooling
      if (cooling) {
        cooldownIcon.show(cooling.item, cooling.done)
        const tip = `${getItem(cooling.item).name}\nAnother potion in ${Math.ceil(cooling.left / 1000)} s`
        if (potionCooldown.dataset.tip !== tip) potionCooldown.dataset.tip = tip
      }
      // The body's warmth, from deadly cold (empty) to as warm as it gets (full).
      const low = DEADLY_COLD_AT - 5
      bodyFill.style.transform = `scaleX(${Math.max(0.02, Math.min(1, (body - low) / (BODY_MAX - low)))})`
      const tone = body >= COLD_AT ? 'is-warm' : body >= FREEZING_AT ? 'is-cold' : body >= DEADLY_COLD_AT ? 'is-freezing' : 'is-deadly'
      if (!bodyFill.classList.contains(tone)) bodyFill.className = `body-fill ${tone}`
      const degrees = `${Math.round(body)}°`
      if (bodyText.textContent !== degrees) bodyText.textContent = degrees
      const hasPotion = isFilled(potion)
      potionSlot.classList.toggle('is-empty', !hasPotion)
      potionKey.textContent = drinkKey
      const ready = Math.max(0, Math.min(1, potionReady))
      if (hasPotion) potionIcon.show(potion.item, ready >= 1 ? 0 : ready)
      else potionIcon.hide()
      potionSlot.dataset.tip = hasPotion ? itemTip(potion.item) : `Potion slot: put a potion (a mushroom) here to drink it with ${drinkKey}`
      potionCount.textContent = hasPotion && potion.count > 1 ? String(potion.count) : ''
      potionSlot.classList.toggle('is-ready', ready >= 1 && hasPotion)
      healthFill.style.transform = `scaleX(${Math.max(0, Math.min(1, health / Math.max(1, maxHealth)))})`
      if (healthText.textContent !== `${health}`) healthText.textContent = `${health}`
      const key = `${selected}|${keys.join(',')}|${slots
        .slice(0, HOTBAR_SLOTS)
        .map((slot) => `${slot.item}:${slot.count}`)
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
        if (filled) cell.slot.dataset.tip = itemTip(slot.item)
        else delete cell.slot.dataset.tip
      })
      const held = slots[selected]
      const holding = isFilled(held)
      caption.hidden = !holding
      caption.textContent = holding ? getItem(held.item).name : ''
      caption.classList.toggle('is-active', holding)
    },
  }
}
