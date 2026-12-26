import type { PetMode } from '@factory/shared'
import { element, interfaceScale } from './dom.ts'

// The menu over the player's own pet, held open with the right mouse button (pressed over the pet): a ring round where
// it was pressed, cut into four wedges, the one the mouse is towards lit and picked as the button is let go (let go in
// the hole in the middle for none): what the pet goes for (its mode; the one it is in marked), or petting it.
export type PetChoice = PetMode | 'pet'
export type PetMenu = {
  readonly root: HTMLElement
  readonly isOpen: boolean
  // Opened at a point over the game (CSS pixels from its top left), with the pet's mode marked.
  open(at: { x: number; y: number }, mode: PetMode): void
  // The mouse has moved to a point: the wedge it is towards lights up.
  move(at: { x: number; y: number }): void
  // The button let go: the choice lit up, if any; the menu closes.
  pick(): PetChoice | undefined
  close(): void
}

// The choices, each the way its wedge lies from the middle (radians: 0 to the right, going round clockwise on screen),
// with its name and a picture (outlines on a 24 by 24 grid): a sword, a shield, a pair of scales, a heart.
const CHOICES: ReadonlyArray<{ choice: PetChoice; angle: number; name: string; icon: string }> = [
  {
    choice: 'aggressive',
    angle: -Math.PI / 2,
    name: 'Aggressive',
    icon: '<path d="M19 3 9 13"/><path d="M15 3h4v4"/><path d="m6 14 4 4"/><path d="m4 20 4-4"/>',
  },
  { choice: 'defensive', angle: 0, name: 'Defensive', icon: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/>' },
  {
    choice: 'neutral',
    angle: Math.PI / 2,
    name: 'Neutral',
    icon: '<path d="M12 4v16"/><path d="M7 20h10"/><path d="M5 7h14"/><path d="m5 7-3 6h6z"/><path d="m19 7-3 6h6z"/>',
  },
  { choice: 'pet', angle: Math.PI, name: 'Pet', icon: '<path d="M12 20s-7-4.4-7-9.5A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.5C19 15.6 12 20 12 20z"/>' },
]
// The ring: its outer and inner radius (CSS pixels; the mouse has to be out past the inner one for a wedge to light),
// and the gap between wedges (radians).
const OUTER = 100
const INNER = 34
const GAP = 0.05

// A wedge of the ring, centred on `angle`, as an SVG path about the ring's middle.
function wedgePath(angle: number): string {
  const half = Math.PI / 4 - GAP / 2
  const at = (radius: number, a: number): string => `${(Math.cos(a) * radius).toFixed(2)} ${(Math.sin(a) * radius).toFixed(2)}`
  return `M ${at(OUTER, angle - half)} A ${OUTER} ${OUTER} 0 0 1 ${at(OUTER, angle + half)} L ${at(INNER, angle + half)} A ${INNER} ${INNER} 0 0 0 ${at(INNER, angle - half)} Z`
}

export function createPetMenu(): PetMenu {
  const root = element('div', 'pet-menu')
  root.hidden = true
  const size = OUTER * 2 + 4
  const ring = `<svg class="pet-ring" width="${size}" height="${size}" viewBox="${-size / 2} ${-size / 2} ${size} ${size}" aria-hidden="true">${CHOICES.map(({ choice, angle }) => `<path class="pet-wedge" data-choice="${choice}" d="${wedgePath(angle)}"/>`).join('')}</svg>`
  root.innerHTML = ring
  const wedges = new Map<PetChoice, Element>()
  for (const wedge of root.querySelectorAll('.pet-wedge')) wedges.set(wedge.getAttribute('data-choice') as PetChoice, wedge)
  const labels = new Map<PetChoice, HTMLElement>()
  const middle = (OUTER + INNER) / 2
  for (const { choice, angle, name, icon } of CHOICES) {
    const picture = element('span', 'pet-choice-icon')
    picture.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`
    const label = element('div', 'pet-choice', picture, element('span', 'pet-choice-name', name))
    label.style.left = `${Math.round(Math.cos(angle) * middle)}px`
    label.style.top = `${Math.round(Math.sin(angle) * middle)}px`
    labels.set(choice, label)
    root.append(label)
  }
  let centre = { x: 0, y: 0 }
  let lit: PetChoice | undefined
  const mark = (className: string, which: PetChoice | undefined): void => {
    for (const [choice, wedge] of wedges) wedge.classList.toggle(className, choice === which)
    for (const [choice, label] of labels) label.classList.toggle(className, choice === which)
  }
  const light = (choice: PetChoice | undefined): void => {
    lit = choice
    mark('is-lit', choice)
  }
  const menu: PetMenu = {
    root,
    get isOpen() {
      return !root.hidden
    },
    open(at, mode) {
      centre = { ...at }
      // (In the interface, drawn at its size: see interfaceScale.)
      const scale = interfaceScale()
      root.style.left = `${at.x / scale}px`
      root.style.top = `${at.y / scale}px`
      mark('is-current', mode)
      light(undefined)
      root.hidden = false
    },
    move(at) {
      if (root.hidden) return
      const dx = at.x - centre.x
      const dy = at.y - centre.y
      if (Math.hypot(dx, dy) < INNER) return light(undefined)
      const angle = Math.atan2(dy, dx)
      const off = (a: number): number => Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle)))
      let best = CHOICES[0]
      for (const option of CHOICES) if (off(option.angle) < off(best.angle)) best = option
      light(best.choice)
    },
    pick() {
      const picked = lit
      menu.close()
      return picked
    },
    close() {
      root.hidden = true
      light(undefined)
    },
  }
  return menu
}
