import type { OldSave } from './old-save.ts'

// For now (see upgrades.ts): version 11 to 12. How the pyramid was left is kept with how the ice crypt was, under
// `dungeons`.
export function toV12(save: OldSave): void {
  if (!save.pyramid) return
  save.dungeons = { pyramid: save.pyramid }
  delete save.pyramid
}
