import type { OldSave } from './old-save.ts'

// For now (see upgrades.ts): version 13 to 14. There is no palm workbench: one that was put down, or is kept anywhere,
// is an oak one, with what was in it and what it was making, if an oak one makes that.
const PALM = 'palm-workbench'
const OAK = 'oak-workbench'
// Which slot of an oak workbench each slot of a palm one is: its tool, its four inputs and its output.
const SLOTS = [4, 0, 1, 2, 5, 3]

export function toV14(save: OldSave): void {
  const made = save.keys[PALM] ?? []
  delete save.keys[PALM]
  save.keys.items = save.keys.items.map((key) => (key === PALM ? OAK : key))
  for (const player of Object.values(save.players)) for (const slot of player.inventory) if (slot && slot[0] === PALM) slot[0] = OAK
  for (const chunk of save.chunks) {
    for (const entity of chunk.entities) {
      if (entity.kind !== PALM) continue
      entity.kind = OAK
      if (entity.slots) {
        const slots: unknown[] = SLOTS.map(() => null)
        entity.slots.forEach((slot, i) => (slots[SLOTS[i]] = slot))
        entity.slots = slots
      }
      const { recipe = 0, progress = 0, active = 0, ...numbers } = entity.numbers ?? {}
      const now = Math.max(0, save.keys[OAK].indexOf(made[recipe] ?? ''))
      entity.numbers = { ...numbers, recipe: now, progress: now ? progress : 0, active: now ? active : 0 }
    }
  }
}
