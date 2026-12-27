import { dataKey, getItem, HOTBAR_SLOTS, isFilled, itemName, type ItemId, type Slot } from '@factory/shared'
import { showIcon } from './icons.ts'
import { itemTip } from './item-tip.ts'
import { element, pixelImage } from './dom.ts'
import { cooldownPicture, createBuffBarView, type BuffView } from './buff-bar-view.ts'
import { healthBar } from './health-bars.ts'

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
  // The food slot, its key, and how far through the food cooldown the player is (1: ready to eat).
  food: Slot
  foodKey: string
  foodReady: number
  // The food eaten last while the cooldown runs (see Use.foodCooldown): shown over the food slot.
  foodCooldown?: { item: ItemId; done: number; left: number }
  // What the player ate that is still working on them (the buff bar), and the time now (page time, ms).
  buffs: readonly BuffView[]
  now: number
}

export type HotbarView = { update(state: HotbarState): void }

// The hotbar along the bottom: the first HOTBAR_SLOTS slots of the player's inventory, one of them picked (with its
// key, or a click), or none for bare hands; and at its right end the food slot. Just over it, apart from its panel,
// the player's health, from its left end: a bar as long as their most health makes it (the hotbar's whole width at its
// longest), yellow over the red past a bar's worth (see health-bars.ts). How warm their body is is shown only by the
// frost over the view (see frost-view.ts). Over those, the name of what is picked; and over the left end the buff bar
// (see buff-bar-view.ts).
export function createHotbarView(container: HTMLElement, onSelect: (slot: number) => void): HotbarView {
  const caption = element('div', 'hotbar-caption')
  // The health bar: red as far as the player's health, yellow over it from its left end past a whole bar's worth, and
  // marked every HEALTH_TICK (the marks shown over what is filled only).
  const healthFill = element('div', 'health-fill')
  const healthOver = element('div', 'health-over')
  const healthTicks = element('div', 'health-ticks')
  const healthBarView = element('div', 'health-bar', healthFill, healthOver, healthTicks)
  healthBarView.dataset.tip = 'Health'
  let ticksShown = ''
  const healthBarsRoot = element('div', 'health-bars', healthBarView)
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
  // The food slot, at the right end: what F eats. While the player cannot eat again yet, its picture is grey, its
  // colour coming back clockwise from the top as the cooldown runs (brighter and brighter); in full colour (and its
  // border gold) once they can.
  const foodKey = element('span', 'slot-key')
  const foodIcon = cooldownPicture('hotbar-icon')
  const foodCount = element('span', 'slot-count')
  const foodSlot = element('div', 'hotbar-slot food-slot', foodKey, foodIcon.root, foodCount)
  bar.append(element('div', 'hotbar-gap'), foodSlot)
  const buffBar = createBuffBarView()
  // Over the food slot, while the cooldown runs: the food eaten last (bread, a mushroom), grey when it is eaten and its
  // colour coming back clockwise from the top, brighter as the cooldown runs, until more can be eaten.
  const cooldownIcon = cooldownPicture('buff-icon')
  const foodCooldown = element('div', 'buff food-cooldown', cooldownIcon.root)
  foodCooldown.hidden = true
  // The health bars sit just over the hotbar's panel, apart from it; the buff bar, the name of what is picked and the
  // food cooldown (over the food slot) go over them.
  container.append(
    element('div', 'hotbar-wrap', element('div', 'hotbar-over', buffBar.root, caption, foodCooldown), healthBarsRoot, element('div', 'hotbar-panel', bar)),
  )

  let shown = ''
  return {
    update({ slots, selected, keys, health, maxHealth, food, foodKey: eatKey, foodReady, foodCooldown: cooling, buffs, now }) {
      buffBar.update(buffs, now)
      foodCooldown.hidden = !cooling
      if (cooling) {
        cooldownIcon.show(cooling.item, cooling.done, true)
        const tip = `${getItem(cooling.item).name}\nEat again in ${Math.ceil(cooling.left / 1000)} s`
        if (foodCooldown.dataset.tip !== tip) foodCooldown.dataset.tip = tip
      }
      const hasFood = isFilled(food)
      foodSlot.classList.toggle('is-empty', !hasFood)
      foodKey.textContent = eatKey
      const ready = Math.max(0, Math.min(1, foodReady))
      if (hasFood) foodIcon.show(food.item, ready, true)
      else foodIcon.hide()
      foodSlot.dataset.tip = hasFood ? itemTip(food.item, food.data) : 'Food'
      foodCount.textContent = hasFood && food.count > 1 ? String(food.count) : ''
      foodSlot.classList.toggle('is-ready', ready >= 1 && hasFood)
      const shape = healthBar(health, maxHealth)
      healthBarView.style.width = `${shape.length * 100}%`
      healthFill.style.transform = `scaleX(${shape.fill})`
      healthOver.style.transform = `scaleX(${shape.over})`
      healthTicks.style.clipPath = `inset(0 ${(1 - shape.fill) * 100}% 0 0)`
      const marks = shape.ticks.join(',')
      if (ticksShown !== marks) {
        ticksShown = marks
        healthTicks.replaceChildren(
          ...shape.ticks.map((at) => {
            const tick = element('i')
            tick.style.left = `${at * 100}%`
            return tick
          }),
        )
      }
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
