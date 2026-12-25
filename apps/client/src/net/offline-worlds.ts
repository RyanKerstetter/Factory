import type { WorldSave } from '@factory/room'
import type { SavedWorldInfo } from '@factory/shared'

// The worlds played offline, kept in this browser (IndexedDB), by code: each one's save as gzipped JSON, as the hosted
// server keeps its files (see the server's save-folder.ts), and beside it what the menu lists of it, so listing them
// reads no world. The worker running one loads and saves it here (see local-server.worker.ts), with what is listed of
// it (`savedInfo`); the menu lists and deletes them (and carries none of the room's code, which this does not import).
export type WorldStore = {
  // A world's save as it was kept (to be checked: see checkSave), or undefined if there is none, or it cannot be read.
  read(code: string): Promise<unknown>
  write(save: WorldSave, info: SavedWorldInfo): Promise<void>
  // Every world, newest first.
  list(): Promise<SavedWorldInfo[]>
  remove(code: string): Promise<void>
}

const DATABASE = 'offline-worlds'
const SAVES = 'saves'
const INFO = 'info'
const CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

// A code for a new offline world (eight letters and digits: no two worlds in one browser will share one).
export function newOfflineCode(): string {
  const picks = crypto.getRandomValues(new Uint32Array(8))
  return Array.from(picks, (pick) => CODE_CHARACTERS[pick % CODE_CHARACTERS.length]).join('')
}

export async function gzipText(text: string): Promise<Blob> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

export async function gunzipText(blob: Blob): Promise<string> {
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

// The worlds kept in this browser (IndexedDB is there in the page and in its workers alike).
export function browserWorlds(): WorldStore {
  let opened: Promise<IDBDatabase> | undefined
  const database = (): Promise<IDBDatabase> =>
    (opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(SAVES)
        request.result.createObjectStore(INFO)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('The browser would not open its storage.'))
    }))
  const finished = (transaction: IDBTransaction): Promise<void> =>
    new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('The browser could not store the world.'))
    })
  const answer = <T>(request: IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('The browser could not read its storage.'))
    })
  return {
    async read(code) {
      const blob = (await answer((await database()).transaction(SAVES).objectStore(SAVES).get(code))) as Blob | undefined
      if (!blob) return undefined
      try {
        return JSON.parse(await gunzipText(blob)) as unknown
      } catch {
        return undefined
      }
    },
    async write(save, info) {
      // Zipped first: a transaction ends as soon as it is left waiting on anything else.
      const blob = await gzipText(JSON.stringify(save))
      const transaction = (await database()).transaction([SAVES, INFO], 'readwrite')
      transaction.objectStore(SAVES).put(blob, save.code)
      transaction.objectStore(INFO).put(info, save.code)
      await finished(transaction)
    },
    async list() {
      const all = (await answer((await database()).transaction(INFO).objectStore(INFO).getAll())) as SavedWorldInfo[]
      return all.sort((a, b) => b.savedAt - a.savedAt)
    },
    async remove(code) {
      const transaction = (await database()).transaction([SAVES, INFO], 'readwrite')
      transaction.objectStore(SAVES).delete(code)
      transaction.objectStore(INFO).delete(code)
      await finished(transaction)
    },
  }
}
