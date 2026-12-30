import type { OldSave } from './old-save.ts'

// For now (see upgrades.ts): version 12 to 13.
// - There is a palm workbench, a station, and a save keeps a list of each station's recipe keys: an empty one (as for the
//   disassembly table: see to-v10.ts).
// - A bee box has its queen, its workers and its honeycomb in slots, where it had their numbers.
// - A raft is saved as a boat, with its kind.
export function toV13(save: OldSave): void {
  save.keys['palm-workbench'] ??= ['']
  const { items } = save.keys
  // The number a save names an item by, added to its list if it has none.
  const numberOf = (key: string): number => (items.includes(key) ? items.indexOf(key) : items.push(key) - 1)
  for (const chunk of save.chunks) {
    for (const entity of chunk.entities) {
      if (entity.kind !== 'beebox' || !entity.numbers) continue
      const { honey = 0, bees = 0, queen = 0, ...numbers } = entity.numbers
      const slot = (key: string, count: number): [number, number] | null => (count > 0 ? [numberOf(key), count] : null)
      entity.numbers = numbers
      entity.slots = [slot('queen-bee', queen), slot('bee', bees), slot('honeycomb', honey)]
    }
  }
  if (!save.rafts) return
  save.boats = save.rafts.map(([id, ...rest]) => [id, 'raft', ...rest])
  delete save.rafts
}
