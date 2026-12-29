import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The balance tool (`npm run balance`): a page of its own, apart from the game, on a port of its own so it never meets
// the game's. It reads the data files and the creature models from the rest of the repo; nothing of it is built into
// the game. The data and icon folders are outside its own, so they are watched as well: a file added there (a new
// creature) shows up as one changed does. (Each folder by its true spelling: on Windows a terminal may give the drive as
// `c:`, and a file added under `C:` is then not seen to be the page's.)
const folder = (dir: string): string => realpathSync.native(fileURLToPath(new URL(dir, import.meta.url)))
const watched = ['../../data', '../../res/icons'].map(folder)

export default defineConfig({
  root: folder('.'),
  server: { port: 5174, strictPort: true, open: true },
  plugins: [{ name: 'balance-watch-data', configureServer: (server) => void server.watcher.add(watched) }],
})
