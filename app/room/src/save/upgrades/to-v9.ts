import { renameKey, type OldSave } from './old-save.ts'

// For now (see upgrades.ts): version 8 to 9. The workbench is the oak workbench: the item, the building, and the
// station's own list of recipe keys (named by its kind).
export function toV9(save: OldSave): void {
  renameKey(save, 'workbench', 'oak-workbench')
  if (save.keys.workbench) {
    save.keys['oak-workbench'] = save.keys.workbench
    delete save.keys.workbench
  }
  for (const chunk of save.chunks) for (const entity of chunk.entities) if (entity.kind === 'workbench') entity.kind = 'oak-workbench'
}
