import { element } from './dom.ts'

// How many hp each notch on a boss's health bar marks off.
const BOSS_NOTCH = 50

export type BossBar = {
  // Shows a boss's name and health (or hides the bar, with undefined).
  show(boss: { name: string; hp: number; maxHp: number } | undefined): void
}

// The health of a boss being fought, across the top of the screen: its name, its health as a number over the bar, and
// the bar marked off every BOSS_NOTCH hp.
export function createBossBar(container: HTMLElement): BossBar {
  const fill = element('div', 'boss-fill')
  const name = element('span', 'boss-name')
  const hp = element('span', 'boss-hp')
  const notches = element('div', 'boss-notches')
  const bar = element('div', 'boss-bar', name, element('div', 'boss-track', fill, notches, hp))
  // The most health the notches were last drawn for.
  let notchesFor = 0
  bar.hidden = true
  container.append(bar)
  return {
    show(boss) {
      bar.hidden = !boss
      if (!boss) return
      if (name.textContent !== boss.name) name.textContent = boss.name
      fill.style.transform = `scaleX(${Math.max(0, Math.min(1, boss.hp / boss.maxHp))})`
      const hpText = `${Math.max(0, boss.hp)} / ${boss.maxHp}`
      if (hp.textContent !== hpText) hp.textContent = hpText
      if (notchesFor === boss.maxHp) return
      notchesFor = boss.maxHp
      notches.replaceChildren()
      for (let at = BOSS_NOTCH; at < boss.maxHp; at += BOSS_NOTCH) {
        const notch = element('i')
        notch.style.left = `${(at / boss.maxHp) * 100}%`
        notches.append(notch)
      }
    },
  }
}
