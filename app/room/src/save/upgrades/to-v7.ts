import { renameKey, type OldSave } from './old-save.ts'

// For now (see upgrades.ts): version 6 to 7. Molten glass is glass, and the alchemy table has no tool slot: its first
// slot, the tool slot, comes out (what was in it, a glass blowpipe, is gone from the game anyway).
export function toV7(save: OldSave): void {
  renameKey(save, 'molten-glass', 'glass')
  for (const chunk of save.chunks) {
    for (const entity of chunk.entities) if (entity.kind === 'alchemy-table' && entity.slots) entity.slots.splice(0, 1)
  }
}
