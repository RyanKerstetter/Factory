import { readStored, type EditStorage } from './edits.ts'
import type { Loadout } from './rules.ts'

// What is picked in the balance tool: the view showing, your gear and weapons (each weapon with what it shoots), and
// the creature you face. Kept in the browser between visits, and kept whole when any one part changes (changing the
// creature keeps the gear and the weapons).
export type Choice = {
  view: 'grid' | 'duel'
  loadout: Loadout
  weapons: Array<{ weapon: string; ammo?: string }>
  creature: string
}

const STORAGE_KEY = 'balance-picked'

export class Choices {
  private choice: Choice
  private readonly listeners: Array<() => void> = []

  constructor(
    private readonly storage: EditStorage,
    fallback: Choice,
  ) {
    const stored = readStored(storage, STORAGE_KEY) as Partial<Choice>
    this.choice = { ...fallback, ...stored, loadout: { ...fallback.loadout, ...stored.loadout } }
  }

  get now(): Choice {
    return this.choice
  }

  set(change: Partial<Choice>): void {
    this.choice = { ...this.choice, ...change }
    this.storage.setItem(STORAGE_KEY, JSON.stringify(this.choice))
    for (const listener of this.listeners) listener()
  }

  onChange(listener: () => void): void {
    this.listeners.push(listener)
  }
}
