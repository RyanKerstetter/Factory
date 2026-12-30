import { goalCount, QUESTS, type Inventory, type Quest } from '@factory/shared'

// Which quests the player has done, and which goals of the others they have met (see quests.ts), kept in this browser for
// each world and player name (localStorage), as the map's explored ground is (see map-view.ts), so they are still done
// next time.

const STORAGE_PREFIX = 'factory-game.quests:'

export class QuestLog {
  private key: string | undefined
  private done = new Set<string>()

  // `finished`: called with each quest as it is done.
  constructor(private readonly finished: (quest: Quest) => void) {}

  // The quests done and the goals met, by key, in the order they were, with those the player has just met: `key` is what
  // they are kept under (the world and the player), `inventory` what the player has on them now.
  update(key: string, inventory: Inventory): ReadonlySet<string> {
    if (key !== this.key) {
      this.key = key
      this.done = load(key)
    }
    const { done } = this
    const before = done.size
    for (const quest of QUESTS) {
      if (done.has(quest.key)) continue
      for (const goal of quest.goals) if (!done.has(goal.key) && goalCount(goal, inventory) >= goal.count) done.add(goal.key)
      if (!quest.goals.every((goal) => done.has(goal.key))) continue
      done.add(quest.key)
      this.finished(quest)
    }
    if (done.size > before) this.save()
    return done
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_PREFIX + this.key, JSON.stringify([...this.done]))
    } catch {
      // Storage off or full: they are kept for this visit only.
    }
  }
}

function load(key: string): Set<string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_PREFIX + key) ?? '[]')
    return new Set(Array.isArray(kept) ? kept.filter((one) => typeof one === 'string') : [])
  } catch {
    // Not to be read: none done yet.
    return new Set()
  }
}
