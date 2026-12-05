import { KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_UP } from '../../../packages/shared/src/index.ts'
import type { Action, Settings } from './settings.ts'

const MOVEMENT: Partial<Record<Action, number>> = { up: KEY_UP, down: KEY_DOWN, left: KEY_LEFT, right: KEY_RIGHT }

// The keys Chrome keeps for itself with Ctrl held (see `modifierUp`).
const BROWSER_KEEPS: readonly string[] = ['KeyW', 'KeyT', 'KeyN', 'Tab', 'PageUp', 'PageDown', 'F4']

// The keys held down, by code, and the movement they make under the player's key bindings.
export class HeldKeys {
  private readonly held = new Set<string>()

  constructor(private readonly settings: Settings) {}

  press(code: string): void {
    this.held.add(code)
  }

  release(code: string): void {
    this.held.delete(code)
  }

  clear(): void {
    this.held.clear()
  }

  // A modifier let go: anything held whose own letting go the page may not have heard while it was down is let go
  // too. With Ctrl down, Chrome keeps Ctrl+W (and Ctrl+T, Ctrl+N, Ctrl+Tab, Ctrl+Page Up and Down, Ctrl+F4) for itself,
  // and so a W let go while Ctrl is held never comes, and the player would walk on for ever; with Cmd
  // (Meta) down, a Mac sends no key's letting go at all. (Pressed again, a key is held again.)
  modifierUp(code: string): void {
    if (code === 'MetaLeft' || code === 'MetaRight') this.held.clear()
    if (code === 'ControlLeft' || code === 'ControlRight') for (const key of BROWSER_KEEPS) this.held.delete(key)
  }

  // The movement keys held, as the bits an input is made of (see movement.ts).
  movement(): number {
    let keys = 0
    for (const code of this.held) {
      const action = this.settings.actionOf(code)
      if (action) keys |= MOVEMENT[action] ?? 0
    }
    return keys
  }
}

export function isMovementAction(action: Action | undefined): boolean {
  return action !== undefined && MOVEMENT[action] !== undefined
}

// Whether a key was pressed while typing in a field, where the game leaves it alone.
export function isTypingIn(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}
