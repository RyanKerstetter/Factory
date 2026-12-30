import { canAddNumber, numberSpans, withNumbers } from './json-numbers.ts'
import type { Data } from './rules.ts'

// The numbers changed in the balance tool: for each data file (by its path, "data/creatures/mobs/goblin.json"), what
// each number edited has been set to (by its path in the file: see json-numbers.ts). A number set back to what the file
// has is not an edit. A number the file leaves out can be set too where the object it goes in is (see `canAdd`), and
// set to what the game takes without it is not an edit. They are kept in the browser (`storage`) between visits; one
// whose number is no longer in its file (edited by hand meanwhile), or is now what the file has, is dropped, for good.

// Where the edits are kept.
const STORAGE_KEY = 'balance-edits'

// What keeps them: the browser's localStorage, or anything like it.
export type EditStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void }

export class Edits {
  private readonly originals = new Map<string, Map<string, number>>()
  private readonly edits = new Map<string, Map<string, number>>()
  private readonly listeners: Array<() => void> = []
  private parsed: Data | undefined

  constructor(
    private readonly files: Readonly<Record<string, string>>,
    private readonly storage?: EditStorage,
  ) {
    for (const [file, text] of Object.entries(files)) {
      const numbers = new Map<string, number>()
      try {
        for (const [path, span] of numberSpans(text)) numbers.set(path, Number(text.slice(span.start, span.end)))
      } catch (error) {
        throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
      }
      this.originals.set(file, numbers)
    }
    const stored = readStored(storage, STORAGE_KEY) as Record<string, Record<string, number>>
    for (const [file, numbers] of Object.entries(stored)) {
      for (const [path, value] of Object.entries(numbers)) {
        if (typeof value === 'number' && Number.isFinite(value)) this.put(file, path, value)
      }
    }
    // What was dropped is dropped from what is kept too, so it never comes back over a number tuned by hand later.
    this.save()
  }

  // A number as it is now: as edited, else as the file has it (undefined: no number there).
  value(file: string, path: string): number | undefined {
    return this.edits.get(file)?.get(path) ?? this.original(file, path)
  }
  // A number as the file has it.
  original(file: string, path: string): number | undefined {
    return this.originals.get(file)?.get(path)
  }
  isEdited(file: string, path: string): boolean {
    return this.edits.get(file)?.has(path) ?? false
  }
  // Whether a number the file leaves out can be set at a path: the object it would go in is there.
  canAdd(file: string, path: string): boolean {
    const text = this.files[file]
    return text !== undefined && this.original(file, path) === undefined && canAddNumber(text, path)
  }

  // A number set (left be where the file has no number at that path and it cannot go in: see `canAdd`). `fallback` is
  // what the game takes for one the file leaves out: set to that, it is no edit.
  set(file: string, path: string, value: number, fallback?: number): void {
    if (!this.put(file, path, value, fallback)) return
    this.changed()
  }
  reset(file: string, path: string): void {
    if (!this.edits.get(file)?.delete(path)) return
    if (this.edits.get(file)?.size === 0) this.edits.delete(file)
    this.changed()
  }
  resetAll(): void {
    this.edits.clear()
    this.changed()
  }

  // How many numbers are edited.
  get count(): number {
    let count = 0
    for (const numbers of this.edits.values()) count += numbers.size
    return count
  }

  // The data files parsed, with the edits in them.
  data(): Data {
    if (this.parsed) return this.parsed
    const parsed = (file: string, empty: unknown): unknown => {
      const text = this.files[file]
      if (text === undefined) return empty
      const value = JSON.parse(text) as unknown
      for (const [path, number] of this.edits.get(file) ?? []) setAt(value, path, number)
      return value
    }
    const mobs: Record<string, Record<string, unknown>> = {}
    for (const file of Object.keys(this.files).sort()) {
      const mob = /^data\/creatures\/mobs\/(.+)\.json$/.exec(file)
      if (mob) mobs[mob[1]] = parsed(file, {}) as Record<string, unknown>
    }
    this.parsed = {
      weapons: parsed('data/items/weapons.json', {}) as Data['weapons'],
      items: parsed('data/items/items.json', []) as Data['items'],
      ammo: parsed('data/items/ammo.json', {}) as Data['ammo'],
      mobs,
      armor: parsed('data/items/armor.json', {}) as Data['armor'],
      sets: parsed('data/items/armor-sets.json', {}) as Data['sets'],
      accessories: parsed('data/items/accessories.json', {}) as Data['accessories'],
      food: parsed('data/items/food.json', {}) as Data['food'],
    }
    return this.parsed
  }

  // Each file with edits, as its text with them in, in path order.
  changedFiles(): Array<{ file: string; text: string }> {
    return [...this.edits.keys()].sort().map((file) => ({ file, text: withNumbers(this.files[file], this.edits.get(file)!) }))
  }

  // Told whenever a number changes.
  onChange(listener: () => void): void {
    this.listeners.push(listener)
  }

  // An edit made (or, set back to the file's own number, or to what the game takes without one, taken away), if the
  // file has a number there or it can go in.
  private put(file: string, path: string, value: number, fallback?: number): boolean {
    const original = this.original(file, path) ?? (this.canAdd(file, path) ? fallback : undefined)
    if (original === undefined && !this.canAdd(file, path)) return false
    const numbers = this.edits.get(file) ?? new Map<string, number>()
    if (value === original) numbers.delete(path)
    else numbers.set(path, value)
    if (numbers.size > 0) this.edits.set(file, numbers)
    else this.edits.delete(file)
    return true
  }

  private changed(): void {
    this.parsed = undefined
    this.save()
    for (const listener of this.listeners) listener()
  }

  private save(): void {
    const kept: Record<string, Record<string, number>> = {}
    for (const [file, numbers] of this.edits) kept[file] = Object.fromEntries(numbers)
    this.storage?.setItem(STORAGE_KEY, JSON.stringify(kept))
  }
}

// What is kept in the browser under a key, parsed (nothing, as {}, if there is none or it is not JSON).
export function readStored(storage: EditStorage | undefined, key: string): Record<string, unknown> {
  try {
    const value = JSON.parse(storage?.getItem(key) ?? '{}') as unknown
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

// A number set at a path in a parsed value.
function setAt(value: unknown, path: string, number: number): void {
  const keys = path.split('/')
  let at = value as Record<string, unknown>
  for (const key of keys.slice(0, -1)) at = at[key] as Record<string, unknown>
  at[keys.at(-1)!] = number
}

// What was typed into a number field, as a number; undefined for anything that is not one (yet: "-", "1.").
export function parseEdit(input: string): number | undefined {
  const typed = input.trim()
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(typed)) return undefined
  const value = Number(typed)
  return Number.isFinite(value) ? value : undefined
}
