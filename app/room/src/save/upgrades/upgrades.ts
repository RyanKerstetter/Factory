import { toV7 } from './to-v7.ts'
import { toV8 } from './to-v8.ts'
import { toV9 } from './to-v9.ts'
import { toV10 } from './to-v10.ts'
import { toV11 } from './to-v11.ts'
import { toV12 } from './to-v12.ts'
import { toV13 } from './to-v13.ts'
import { toV14 } from './to-v14.ts'
import type { OldSave } from './old-save.ts'

// For now: the worlds the hosted server keeps were saved by older versions of the game, so a save read from an older
// version is brought up to this one as it is read (see checkSave), a version at a time, by the upgrade from each (one
// file each, here). When the server's worlds are all up to date, this folder goes, with the call to `upgradeSave` in
// save-schema.ts and the saves folder's writing back (see SaveFolder.read in the server).

// The upgrade from each version to the next.
export const UPGRADES: Readonly<Record<number, (save: OldSave) => void>> = { 6: toV7, 7: toV8, 8: toV9, 9: toV10, 10: toV11, 11: toV12, 12: toV13, 13: toV14 }
export const OLDEST_UPGRADED = Math.min(...Object.keys(UPGRADES).map(Number))

// A save brought up to version `to`, if it is from an older one there are upgrades from (a copy: what was read is left
// as it was); anything else as it is (checkSave turns away one it cannot load).
export function upgradeSave(data: object, to: number): object {
  const from = (data as { version?: unknown }).version
  if (typeof from !== 'number' || from >= to) return data
  for (let version = from; version < to; version++) if (!UPGRADES[version]) return data
  const save = structuredClone(data) as OldSave
  for (let version = from; version < to; version++) {
    UPGRADES[version](save)
    save.version = version + 1
  }
  return save
}
