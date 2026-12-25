import { defineConfig } from 'vite'

// In development (`npm run dev`) the page comes from here, and the game API and the Geckos signalling are forwarded to
// the game server's one web port (PORT, as the game server has it). Built (`npm run build`), the game server serves the
// page itself: see apps/server/src/static-files.ts.
const serverPort = process.env.PORT ?? '9300'
const webPort = Number(process.env.CLIENT_PORT ?? 5173)

const serverOptions = {
  host: true,
  port: webPort,
  strictPort: true,
  allowedHosts: true as const,
  proxy: {
    '/api': `http://127.0.0.1:${serverPort}`,
    '/.wrtc': `http://127.0.0.1:${serverPort}`,
  },
}

export default defineConfig({
  server: serverOptions,
  preview: serverOptions,
  build: {
    // three.js alone is about 540 kB (and the game's own code about 600): a file past this has grown.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      // three.js in a file of its own, which a browser keeps while the game's own code changes around it.
      output: { manualChunks: (id) => (id.replaceAll('\\', '/').includes('/node_modules/three/') ? 'three' : undefined) },
    },
  },
})
