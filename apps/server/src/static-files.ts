import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

// The page itself (the client, as Vite builds it into apps/client/dist), served by the game server, so that one web
// port is all a host needs: whatever is not the API, /health or Geckos' signalling. The files under assets/ have a hash
// in their names and never change, so a browser keeps them; the rest (index.html) it asks for afresh each time, and so
// gets a new version as soon as it is out.

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}

// Sends the file a GET (or HEAD) asks for at `pathname` from the folder `root`, if it is there (`/`: index.html). Gives
// whether it did. Nothing outside `root` is ever sent.
export async function serveFile(root: string, request: IncomingMessage, response: ServerResponse, pathname: string): Promise<boolean> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false
  let path: string
  try {
    path = decodeURIComponent(pathname)
  } catch {
    return false
  }
  if (path.includes('\0')) return false
  const base = normalize(root).replace(/[\\/]+$/, '')
  const file = normalize(join(base, path === '/' ? 'index.html' : path))
  if (!file.startsWith(base + sep)) return false
  const found = await stat(file).catch(() => undefined)
  if (!found?.isFile()) return false
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': found.size,
    'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  if (request.method === 'HEAD') {
    response.end()
    return true
  }
  await new Promise<void>((done) => {
    const stream = createReadStream(file)
    stream.on('error', () => {
      response.destroy()
      done()
    })
    stream.on('end', done)
    stream.pipe(response)
  })
  return true
}
