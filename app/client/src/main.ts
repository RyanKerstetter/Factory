import './style.css'
import { GAME_TITLE, seedFromText, type GameInfo, type SavedWorldInfo } from '@factory/shared'
import type { OfflineWorld } from './net/local-server.worker.ts'
import { browserWorlds, newOfflineCode } from './net/offline-worlds.ts'
import { Settings } from './settings.ts'
import { createMenuView } from './ui/menu-view.ts'
import { applyInterfaceLook } from './ui/ui-pack.ts'

// The page: the main menu, and a game once one is started or joined. The address says which game the page is in
// (?game=ABC123), so it is the invite link, and opening it fills in the code to join.

const root = document.querySelector<HTMLElement>('#app')
if (!root) throw new Error('The page is missing its #app element.')
const app = root
const NAME_KEY = 'factory.name'
// What an offline world is called if it is not given a name.
const OFFLINE_NAME = 'Offline world'
// The worlds played offline, kept in this browser.
const offline = browserWorlds()
document.title = GAME_TITLE

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.trim())
  } catch {
    // A browser that keeps nothing asks for the name again next time.
  }
}

function setGameInAddress(code: string | undefined): void {
  const url = new URL(window.location.href)
  if (code) url.searchParams.set('game', code)
  else url.searchParams.delete('game')
  window.history.replaceState(null, '', url)
}

// A request to the game server's API: what it answered, or why not (in words to show). A body of text is JSON; anything
// else (a world's file) goes as it is.
async function api<T>(path: string, init?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const json = typeof init?.body === 'string'
    const response = await fetch(path, { ...init, ...(json ? { headers: { 'Content-Type': 'application/json' } } : {}) })
    const body = (await response.json().catch(() => ({}))) as T & { error?: string }
    return response.ok ? { ok: true, data: body } : { ok: false, error: body.error ?? `The server said ${response.status}.` }
  } catch {
    return { ok: false, error: 'Could not reach the server.' }
  }
}

// The scene behind the menu (see render3d/menu-scene.ts), drawn from when the menu comes up until a game starts. It is
// loaded after the menu is up, and fades in over the sea's colour; a browser that cannot draw it shows just that.
let stopScene: () => void = () => {}
function showScene(stage: HTMLElement): void {
  let stopped = false
  stopScene = () => {
    stopped = true
  }
  void import('./render3d/menu-scene.ts')
    .then(async ({ showMenuScene }) => {
      if (stopped) return
      const stop = await showMenuScene(stage, new Settings().graphics)
      if (stopped) return stop()
      stopScene = stop
      stage.classList.add('is-shown')
    })
    .catch((error: unknown) => console.warn('The scene behind the menu could not be drawn.', error))
}

// Whether the main menu is up (rather than a game, which sets the interface's look itself).
let menuUp = false
// The main menu is drawn at the interface size and in the UI pack the Graphics settings have, as the game is; the size
// worked out again when the screen's scaling changes (the window moved to another screen, or the page zoomed).
let menuPixelRatio = window.devicePixelRatio
window.addEventListener('resize', () => {
  if (!menuUp || window.devicePixelRatio === menuPixelRatio) return
  menuPixelRatio = window.devicePixelRatio
  void applyInterfaceLook(new Settings().graphics)
})

function showMenu(message?: string, isError = false): void {
  menuUp = true
  menuPixelRatio = window.devicePixelRatio
  void applyInterfaceLook(new Settings().graphics)
  const code = new URLSearchParams(window.location.search).get('game')?.toUpperCase() ?? ''
  const failed = (error: string): void => {
    menu.setBusy(false)
    menu.setMessage(error, true)
  }
  // Asks the server for a game (made, loaded from its save, or found running), saying so while it waits, and goes into
  // it as `name`.
  const enterFromServer = async (name: string, waiting: string, path: string, init?: RequestInit): Promise<void> => {
    saveName(name)
    menu.setBusy(true)
    menu.setMessage(waiting)
    const result = await api<GameInfo>(path, init)
    if (!result.ok) return failed(result.error)
    void enter(result.data.code, name)
  }
  const menu = createMenuView(
    app,
    { name: readName(), code, ...(message ? { message, isError } : {}) },
    {
      onCreate: async (name, worldName, seed, terrain) => {
        if (!worldName.trim()) return menu.setMessage('Give the world a name.', true)
        const body = { name: worldName.trim(), ...(seed.trim() ? { seed: seed.trim() } : {}), radius: terrain.radius }
        await enterFromServer(name, 'Making a world…', '/api/games', { method: 'POST', body: JSON.stringify(body) })
      },
      onLoad: (name, worldCode) => enterFromServer(name, 'Loading the world…', `/api/saves/${encodeURIComponent(worldCode)}/load`, { method: 'POST' }),
      onJoin: async (name, gameCode) => {
        if (!gameCode.trim()) return menu.setMessage('Type the code of the game to join.', true)
        await enterFromServer(name, 'Looking for the game…', `/api/games/${encodeURIComponent(gameCode.trim())}`)
      },
      // A world as a file: the server sends it as a download.
      onExport: (worldCode) => {
        const link = document.createElement('a')
        link.href = `/api/worlds/${encodeURIComponent(worldCode)}/export`
        link.download = ''
        document.body.append(link)
        link.click()
        link.remove()
      },
      onDelete: async (worldCode, worldName) => {
        if (!window.confirm(`Delete “${worldName}” for good? This cannot be undone. (Export it first to keep a copy.)`)) return
        menu.setBusy(true)
        const result = await api<{ ok: boolean }>(`/api/saves/${encodeURIComponent(worldCode)}`, { method: 'DELETE' })
        menu.setBusy(false)
        if (!result.ok) return failed(result.error)
        menu.setMessage(`Deleted “${worldName}”.`)
        menu.show('load')
      },
      onImport: async (file) => {
        menu.setBusy(true)
        menu.setMessage(`Importing ${file.name}…`)
        // The file as it is: a gzipped save as exported, or its JSON unzipped; the server reads either.
        const result = await api<SavedWorldInfo>('/api/worlds/import', { method: 'POST', body: file })
        menu.setBusy(false)
        if (!result.ok) return failed(result.error)
        menu.setMessage(`Imported “${result.data.name}”: it is in the list to load.`)
        menu.show('load')
      },
      listSaved: async () => {
        const result = await api<SavedWorldInfo[]>('/api/saves')
        return result.ok ? result.data : result.error
      },
      listRunning: async () => {
        const result = await api<GameInfo[]>('/api/games')
        return result.ok ? result.data : result.error
      },
      onSingleplayer: (name, worldName, seed, terrain) => {
        saveName(name)
        menu.setBusy(true)
        // A random seed, or the one typed (as a hosted game makes it).
        const typed = seed.trim()
        const made = { name: worldName.trim() || OFFLINE_NAME, seed: typed ? seedFromText(typed) : 1 + Math.floor(Math.random() * 999_999_999), terrain }
        void enter('SOLO', name, { code: newOfflineCode(), make: made })
      },
      onLoadOffline: (name, worldCode) => {
        saveName(name)
        menu.setBusy(true)
        void enter('SOLO', name, { code: worldCode })
      },
      onDeleteOffline: async (worldCode, worldName) => {
        if (!window.confirm(`Delete “${worldName}” from this browser for good? This cannot be undone.`)) return
        menu.setBusy(true)
        try {
          await offline.remove(worldCode)
          menu.setMessage(`Deleted “${worldName}”.`)
        } catch {
          menu.setMessage('The browser could not delete it.', true)
        }
        menu.setBusy(false)
        menu.show('load')
      },
      listOffline: async () => {
        try {
          return await offline.list()
        } catch {
          return 'This browser does not keep worlds (its storage is off).'
        }
      },
    },
  )
  showScene(menu.stage)
}

async function enter(code: string, name: string, local?: OfflineWorld): Promise<void> {
  menuUp = false
  // A singleplayer world has no code to share, so the address does not get one.
  setGameInAddress(local ? undefined : code)
  let left = false
  const leave = (message?: string, isError = false): void => {
    if (left) return
    left = true
    setGameInAddress(undefined)
    showMenu(message, isError)
  }
  try {
    // The game (three.js, the models, every part of it) is loaded only now, so the menu comes up without waiting for it.
    const { startGame } = await import('./game.ts')
    stopScene()
    await startGame({ container: app, code, name, onLeave: leave, ...(local ? { local } : {}) })
  } catch (error) {
    console.error(error)
    leave('The game could not start in this browser.', true)
  }
}

// Nothing is shown before the interface's pictures are loaded, so it is never seen without them.
void applyInterfaceLook(new Settings().graphics).finally(() => showMenu())
// The game fetched while the menu is up, so starting one does not wait for it (it is only run when one starts).
setTimeout(() => void import('./game.ts').catch(() => undefined), 1_000)
