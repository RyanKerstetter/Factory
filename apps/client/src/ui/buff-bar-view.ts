import { getItem, type EffectKind, type ItemId } from '../../../../packages/shared/src/index.ts'
import { element, pixelImage } from './dom.ts'
import { showIcon } from './icons.ts'

// A picture that greys out as something runs down, winding clockwise from the top like a clock's hand: `done` of it
// (0 to 1) grey, from 12 o'clock round (three quarters done: grey from 12 round to 9), the rest in colour. Used for
// what the player ate that is still working on them (the buff bar) and for the potion slot's cooldown.
export type CooldownPicture = { root: HTMLElement; show(item: ItemId, done: number, filling?: boolean): void; hide(): void }

export function cooldownPicture(className: string): CooldownPicture {
  const colour = pixelImage(`${className} cooldown-colour`)
  const grey = pixelImage(`${className} cooldown-grey`)
  const root = element('span', 'cooldown-picture', colour, grey)
  let shown = ''
  return {
    root,
    show(item, done, filling = false) {
      showIcon(colour, item)
      showIcon(grey, item)
      root.hidden = false
      // To a tenth of a percent, so it winds smoothly but is not set anew every frame for nothing.
      const percent = (Math.max(0, Math.min(1, done)) * 100).toFixed(1)
      if (`${percent}${filling}` === shown) return
      shown = `${percent}${filling}`
      // Greying out clockwise from the top; or, `filling`, grey to start with and the colour coming back clockwise.
      const mask = filling ? `conic-gradient(transparent 0 ${percent}%, #000 ${percent}% 100%)` : `conic-gradient(#000 0 ${percent}%, transparent ${percent}% 100%)`
      grey.style.maskImage = mask
      grey.style.setProperty('-webkit-mask-image', mask)
    },
    hide() {
      root.hidden = true
    },
  }
}

export type BuffView = { kind: EffectKind; item: ItemId; until: number; total: number }
export type BuffBarView = { root: HTMLElement; update(buffs: readonly BuffView[], now: number): void }

// What each kind of effect is called, for its tooltip.
const EFFECT_WORDS: Readonly<Record<EffectKind, string>> = { regen: 'Healing', armor: 'Armour', poison: 'Poisoned' }

// The buff bar, over the hotbar's left end: a picture of each food the player ate that is still working on them (healing
// them, giving armour, poisoning them), greying out clockwise as it wears off, with what it does and how long is left
// in its tooltip.
export function createBuffBarView(): BuffBarView {
  const root = element('div', 'buff-bar')
  const shown: Array<{ cell: HTMLElement; picture: CooldownPicture }> = []
  return {
    root,
    update(buffs, now) {
      const live = buffs.filter((buff) => buff.until > now)
      while (shown.length < live.length) {
        const picture = cooldownPicture('buff-icon')
        const cell = element('div', 'buff', picture.root)
        root.append(cell)
        shown.push({ cell, picture })
      }
      shown.forEach(({ cell, picture }, i) => {
        const buff = live[i]
        cell.hidden = !buff
        if (!buff) return
        const left = buff.until - now
        picture.show(buff.item, 1 - left / Math.max(1, buff.total))
        const def = getItem(buff.item)
        const amount = def.effect ? (buff.kind === 'armor' ? `+${def.effect.amount}` : `${def.effect.amount} a second`) : ''
        const tip = `${def.name}\n${EFFECT_WORDS[buff.kind]}: ${amount}\n${Math.ceil(left / 1000)} s left`
        if (cell.dataset.tip !== tip) cell.dataset.tip = tip
      })
      root.hidden = live.length === 0
    },
  }
}
