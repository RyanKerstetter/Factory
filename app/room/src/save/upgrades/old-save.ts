// For now (see upgrades.ts): what the upgrades touch in a save from an older version, which is checked through only once
// it is up to date (see checkSave).
export type OldSave = {
  version: number
  // Each list of keys the save names things by, by its name (see DataKeys).
  keys: Record<string, string[]>
  chunks: Array<{ entities: Array<{ kind: string; slots?: unknown[] }> }>
  // Each player's things, slot by slot: [item key, how many, what it carries], or null.
  players: Record<string, { inventory: Array<unknown[] | null> }>
  // How the pyramid was left (version 11), and each dungeon (from 12).
  pyramid?: unknown
  dungeons?: { pyramid?: unknown }
}

// An item's key renamed wherever a save names it by key: in each of its lists of keys (a recipe's key is what it makes,
// with "#2" and on after it for a second recipe of the same), and in each player's things.
export function renameKey(save: OldSave, from: string, to: string): void {
  for (const list of Object.values(save.keys)) {
    list.forEach((key, i) => {
      if (key === from || key.startsWith(`${from}#`)) list[i] = to + key.slice(from.length)
    })
  }
  for (const player of Object.values(save.players)) {
    for (const slot of player.inventory) if (slot && slot[0] === from) slot[0] = to
  }
}
