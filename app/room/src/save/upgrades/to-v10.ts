import type { OldSave } from './old-save.ts'

// For now (see upgrades.ts): version 9 to 10. There is a disassembly table, a station, and a save keeps a list of
// each station's recipe keys: a world saved before has none of its recipes, so an empty one. (The altar's rituals that
// broke the frost lich's weapons down are gone: an altar saved in the middle of one loads with none, as its keys
// already allow.)
export function toV10(save: OldSave): void {
  save.keys['disassembly-table'] ??= ['']
}
