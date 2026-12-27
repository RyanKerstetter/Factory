import { renameKey, type OldSave } from './old-save.ts'

// For now (see upgrades.ts): version 7 to 8. The health potion is the rejuvenation potion.
export function toV8(save: OldSave): void {
  renameKey(save, 'health-potion', 'rejuvenation-potion')
}
