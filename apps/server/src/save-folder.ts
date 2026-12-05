import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { checkSave, type WorldSave } from './save.ts'

// A save as bytes: its JSON, gzipped (a save's JSON is mostly the same few words over and over, so it shrinks to about a
// tenth). What `fromBytes` reads back, gzipped or not (an exported save someone unzipped and edited, or an old one).
export function toBytes(save: WorldSave): Buffer {
  return gzipSync(JSON.stringify(save))
}

export function fromBytes(bytes: Buffer): unknown {
  const gzipped = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
  return JSON.parse((gzipped ? gunzipSync(bytes) : bytes).toString('utf8'))
}

// Where the worlds are saved unless SAVES_DIR says otherwise: outside the project, in the user's own data folder, so
// git never touches them (a pull or a checkout cannot overwrite or delete a world). (The folders keep the game's first
// name, Factory Game, so the worlds saved before it was renamed are still found.) On Windows %APPDATA%\FactoryGame\saves,
// on a Mac ~/Library/Application Support/FactoryGame/saves, elsewhere $XDG_DATA_HOME (or ~/.local/share)/factory-game/saves.
export function defaultSavesDir(): string {
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'FactoryGame', 'saves')
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'FactoryGame', 'saves')
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'factory-game', 'saves')
}

// Worlds saved where they used to be (`saves` where the server was run, in the project) are copied to the saves folder,
// each one that is not there already; the old files are left where they are. Gives the names of those copied.
export function adoptOldSaves(from: string, to: string): string[] {
  if (resolve(from) === resolve(to) || !existsSync(from)) return []
  const names = readdirSync(from).filter((name) => /^[A-Z0-9]{1,12}\.json(\.gz)?$/.test(name))
  const copied: string[] = []
  for (const name of names) {
    const code = name.replace(/\.json(\.gz)?$/, '')
    if (existsSync(join(to, `${code}.json.gz`)) || existsSync(join(to, `${code}.json`))) continue
    mkdirSync(to, { recursive: true })
    copyFileSync(join(from, name), join(to, name))
    copied.push(name)
  }
  return copied
}

// The saves folder: a file per world, `<code>.json.gz`, named by its code. (Saves from before they were gzipped, plain
// `<code>.json`, are read too, and replaced by a gzipped one the next time the world is saved.)
export class SaveFolder {
  // The write under way for each world, by code: a save of a world asked for while another of it is still being written
  // (the minute's save and an export at once) waits for it, as both go through the same temporary file; the last one
  // asked for is the one kept.
  private readonly writing = new Map<string, Promise<void>>()

  constructor(readonly dir: string) {}

  private file(code: string): string {
    return join(this.dir, `${code}.json.gz`)
  }

  private plainFile(code: string): string {
    return join(this.dir, `${code}.json`)
  }

  // Writes a save, through a file beside it that is then renamed over it, so a crash part way leaves the last good one.
  async write(save: WorldSave): Promise<void> {
    const before = this.writing.get(save.code) ?? Promise.resolve()
    const done = before.catch(() => undefined).then(() => this.writeNow(save))
    this.writing.set(save.code, done)
    try {
      await done
    } finally {
      if (this.writing.get(save.code) === done) this.writing.delete(save.code)
    }
  }

  private async writeNow(save: WorldSave): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const temporary = `${this.file(save.code)}.tmp`
    await writeFile(temporary, toBytes(save))
    await rename(temporary, this.file(save.code))
    await rm(this.plainFile(save.code), { force: true })
  }

  async read(code: string): Promise<WorldSave | undefined> {
    for (const file of [this.file(code), this.plainFile(code)]) {
      try {
        const checked = checkSave(fromBytes(await readFile(file)))
        if (checked.ok) return checked.save
      } catch {
        // Not there, or not a save: try the other, or give up.
      }
    }
    return undefined
  }

  // Deletes a save (both forms of its file). Gives whether there was one.
  async remove(code: string): Promise<boolean> {
    const had = (await this.read(code)) !== undefined
    for (const file of [this.file(code), this.plainFile(code), `${this.file(code)}.tmp`]) await rm(file, { force: true })
    return had
  }

  // Every save in the folder, newest first.
  async list(): Promise<WorldSave[]> {
    let names: string[]
    try {
      names = await readdir(this.dir)
    } catch {
      return []
    }
    const codes = new Set(names.flatMap((name) => /^([A-Z0-9]{1,12})\.json(\.gz)?$/.exec(name)?.[1] ?? []))
    const saves: WorldSave[] = []
    for (const code of codes) {
      const save = await this.read(code)
      if (save) saves.push(save)
    }
    return saves.sort((a, b) => b.savedAt - a.savedAt)
  }
}
