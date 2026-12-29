import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { WorldSave } from '@factory/room'
import { checkSave } from '@factory/room/save-schema'

// A save as bytes: its JSON, gzipped (a save's JSON is mostly the same few words over and over, so it shrinks to about a
// tenth). What `fromBytes` reads back, gzipped or not (an exported save someone unzipped and edited).
export function toBytes(save: WorldSave): Buffer {
  return gzipSync(JSON.stringify(save))
}

export function fromBytes(bytes: Buffer): unknown {
  const gzipped = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b
  return JSON.parse((gzipped ? gunzipSync(bytes) : bytes).toString('utf8'))
}

// Where the worlds are saved unless SAVES_DIR says otherwise: outside the project, in the user's own data folder, so
// git never touches them (a pull or a checkout cannot overwrite or delete a world). On Windows
// %APPDATA%\FactoryGame\saves, on a Mac ~/Library/Application Support/FactoryGame/saves, elsewhere $XDG_DATA_HOME (or
// ~/.local/share)/factory-game/saves.
export function defaultSavesDir(): string {
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'FactoryGame', 'saves')
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'FactoryGame', 'saves')
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'factory-game', 'saves')
}

// The saves folder: a file per world, `<code>.json.gz`, named by its code.
export class SaveFolder {
  // The write under way for each world, by code: a save of a world asked for while another of it is still being written
  // (the minute's save and an export at once) waits for it, as both go through the same temporary file; the last one
  // asked for is the one kept.
  private readonly writing = new Map<string, Promise<void>>()

  constructor(readonly dir: string) {}

  private file(code: string): string {
    return join(this.dir, `${code}.json.gz`)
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
  }

  // Waits for whatever writes of a world are under way: what is read or deleted then is the last one asked for, not the
  // one before it.
  private async written(code: string): Promise<void> {
    for (let write = this.writing.get(code); write; write = this.writing.get(code)) await write.catch(() => undefined)
  }

  // A save, checked (see checkSave). For now (see the room's save/upgrades): one from an older version, upgraded as it
  // is read, is written back as it is now, the file as it was kept beside it (`<code>.json.gz.v<version>-backup`).
  async read(code: string): Promise<WorldSave | undefined> {
    await this.written(code)
    try {
      const bytes = await readFile(this.file(code))
      const data = fromBytes(bytes)
      const checked = checkSave(data)
      if (!checked.ok) return undefined
      const was = (data as { version?: unknown }).version
      if (was !== checked.save.version) {
        await writeFile(`${this.file(code)}.v${String(was)}-backup`, bytes, { flag: 'wx' }).catch(() => undefined)
        await this.write(checked.save)
      }
      return checked.save
    } catch {
      // Not there, or not a save.
      return undefined
    }
  }

  // Deletes a save (and a write of it left part way). Gives whether there was one.
  async remove(code: string): Promise<boolean> {
    const had = (await this.read(code)) !== undefined
    for (const file of [this.file(code), `${this.file(code)}.tmp`]) await rm(file, { force: true })
    return had
  }

  // The code of every save in the folder (whether or not it can be read).
  async codes(): Promise<string[]> {
    // (No folder yet: nothing has been saved.)
    const names = await readdir(this.dir).catch(() => [])
    return names.flatMap((name) => /^([A-Z0-9]{1,12})\.json\.gz$/.exec(name)?.[1] ?? [])
  }

  // Every save in the folder, newest first.
  async list(): Promise<WorldSave[]> {
    const saves: WorldSave[] = []
    for (const code of await this.codes()) {
      const save = await this.read(code)
      if (save) saves.push(save)
    }
    return saves.sort((a, b) => b.savedAt - a.savedAt)
  }
}
