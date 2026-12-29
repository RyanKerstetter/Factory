import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The balance tool (`npm run balance`): a page of its own, apart from the game, on a port of its own so it never meets
// the game's. It reads the data files and the creature models from the rest of the repo; nothing of it is built into
// the game. The data and icon folders are outside its own, so they are watched as well: a file added there (a new
// creature) shows up as one changed does.
const watched = ['../../data', '../../res/icons'].map((dir) => fileURLToPath(new URL(dir, import.meta.url)))

export default defineConfig({
  server: { port: 5174, strictPort: true, open: true },
  plugins: [{ name: 'balance-watch-data', configureServer: (server) => void server.watcher.add(watched) }],
})
