// What the browser checks in this folder share: the page served by Vite as `npm run dev` serves it, a headless Chrome
// driven over its DevTools protocol, and the game server when a check plays online. Nothing here touches the project's
// files: a smoke page (/smoke.html: a game started at once) and a scenario's hooks into the singleplayer worker are
// added by a Vite plugin to the page as this Vite serves it, and nowhere else.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createSocketServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// (By its true spelling: on Windows it may have been started as `c:`, which Vite's file watching does not take for `C:`.)
export const repo = realpathSync.native(resolve(dirname(fileURLToPath(import.meta.url)), '../..'))
// Where the screenshots go (outside the project).
export const shots = join(tmpdir(), 'factory-browser')
export const wait = (ms) => new Promise((done) => setTimeout(done, ms))
// A port nothing is using, so checks can run side by side, and one left over from before is never in the way.
export const freePort = () =>
  new Promise((done, fail) => {
    const server = createSocketServer()
    server.on('error', fail)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => done(port))
    })
  })

const CHROME =
  process.env.CHROME ??
  {
    win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  }[process.platform] ??
  'google-chrome'

// The smoke page: a game started straight away, singleplayer (?solo=<seed>: a new offline world) or online
// (?code=<game>), saying how it went in #status.
const SMOKE_HTML = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Smoke</title></head>
<body style="margin:0"><div id="status" style="position:fixed;z-index:99;color:#fff">starting</div>
<div id="app" style="width:100vw;height:100vh"></div><script type="module" src="/@id/virtual:smoke"></script></body></html>`
const SMOKE_ENTRY = `import '/src/style.css'
import { startGame } from '/src/game.ts'
const params = new URLSearchParams(location.search)
const status = document.getElementById('status')
const solo = params.get('solo')
startGame({
  container: document.getElementById('app'),
  code: params.get('code') ?? 'SOLO',
  name: params.get('name') ?? 'Smoke',
  ...(solo ? { local: { code: 'SMOKE' + solo, make: { name: 'Smoke world', seed: Number(solo) } } } : {}),
  onLeave: (message) => { status.textContent = 'left: ' + (message ?? '') },
}).then(() => { status.textContent = 'started' }, (error) => { status.textContent = 'failed: ' + error })
`

// Puts `add` into `code` at `anchor` (before it, or after it), or says plainly that the anchor is gone (the file
// changed under the check: the anchor wants updating).
function hook(code, file, anchor, add, after = false) {
  if (!code.includes(anchor)) throw new Error(`The browser check's hook into ${file} no longer finds: ${anchor.trim()}`)
  return code.replace(anchor, () => (after ? anchor + add : add + anchor))
}

// The plugin: the smoke page, and, with a scenario (a module exporting `before(room)`, run on a new offline world
// before the player joins it, and `after(room, player)`, once they have), the worker's hooks into it; and the page's
// view, copy of the world and settings on `window.zz`, for a check to find tiles on the screen, read buildings and
// change a setting with a panel open.
function smoke(scenario) {
  return {
    name: 'factory-smoke',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/smoke.html')) return next()
        res.setHeader('Content-Type', 'text/html')
        res.end(await server.transformIndexHtml(req.url, SMOKE_HTML))
      })
    },
    resolveId: (id) => (id === 'virtual:smoke' ? '\0virtual:smoke' : undefined),
    load: (id) => (id === '\0virtual:smoke' ? SMOKE_ENTRY : undefined),
    transform(code, id) {
      const file = id.split('?')[0].replaceAll('\\', '/')
      if (file.endsWith('/src/game.ts'))
        return hook(code, 'game.ts', '  const mirror = new FactoryMirror()\n', '  window.zz = { view, mirror, session, settings }\n', true)
      if (!scenario || !file.endsWith('/src/net/local-server.worker.ts')) return undefined
      const from = `/@fs/${resolve(repo, scenario).replaceAll('\\', '/')}`
      let hooked = `import { before as __before, after as __after } from '${from}'\n${code}`
      hooked = hook(hooked, 'local-server.worker.ts', '  room = made\n', '  if (world.make) __before(made)\n')
      hooked = hook(hooked, 'local-server.worker.ts', '  // A tick that fails stops the world', '  if (world.make) __after(made, player)\n')
      return hooked
    },
  }
}

// The page, served on a port of its own (with a scenario, if given: see `smoke`), its bundled libraries cached in a
// folder of its own: servers sharing one (checks run side by side, or beside `npm run dev`) write over each other's as
// they start, and a page left asking for the old ones never starts. Online, `api` is the game server's ports: Vite's
// proxy (see vite.config.ts) forwards the page's /api and Geckos' signalling to its web port.
export async function servePage({ scenario, api } = {}) {
  const port = await freePort()
  if (api) Object.assign(process.env, { PORT: String(api.port) })
  const { createServer } = await import(pathToFileURL(join(repo, 'node_modules/vite/dist/node/index.js')).href)
  const root = join(repo, 'app/client')
  const cacheDir = mkdtempSync(join(tmpdir(), 'factory-vite-'))
  const vite = await createServer({
    root,
    cacheDir,
    // (All of them found as it starts, the singleplayer worker's too, which Vite does not look through by itself: one
    // found later has the page loaded again, in the middle of a check.)
    optimizeDeps: { entries: ['index.html', 'src/net/local-server.worker.ts'] },
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'error',
    plugins: [smoke(scenario)],
    server: { port, strictPort: true },
  })
  await vite.listen()
  return {
    url: (path) => `http://localhost:${port}${path}`,
    close: async () => {
      await vite.close()
      rmSync(cacheDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    },
  }
}

// The game server, on ports of its own, saving to a folder of its own (never the real saves), until `close`.
export async function startGameServer() {
  const [port, udp] = [await freePort(), await freePort()]
  const saves = mkdtempSync(join(tmpdir(), 'factory-saves-'))
  const env = {
    ...process.env,
    HOST: '127.0.0.1',
    PORT: String(port),
    UDP_PORT: String(udp),
    WEBRTC_ICE_SERVERS: '',
    DATA_DIR: saves,
  }
  const server = spawn(process.execPath, [join(repo, 'node_modules/tsx/dist/cli.mjs'), join(repo, 'app/server/src/index.ts')], {
    env,
    cwd: repo,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  server.stdout.on('data', (data) => (log += data))
  server.stderr.on('data', (data) => (log += data))
  const call = async (path, init) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, init)
    return response.json()
  }
  for (let i = 0; i < 60; i++) {
    try {
      await call('/api/games')
      break
    } catch {
      await wait(500)
    }
  }
  return {
    ports: { port },
    call,
    log: () => log,
    close: async () => {
      server.kill()
      await wait(500)
      rmSync(saves, { recursive: true, force: true })
    },
  }
}

// A headless Chrome with an empty profile of its own (its own empty browser storage), on a tab driven over the DevTools
// protocol: what the page and the singleplayer worker throw or log as an error is kept (`errors`).
export async function openChrome() {
  const port = await freePort()
  const profile = mkdtempSync(join(tmpdir(), 'factory-chrome-'))
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--window-size=1400,800',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  let targets = []
  for (let i = 0; i < 100 && !targets.some((target) => target.type === 'page'); i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
    } catch {
      // Not up yet.
    }
    await wait(200)
  }
  const socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((done) => socket.addEventListener('open', done))
  let next = 0
  const pending = new Map()
  const errors = []
  const send = (method, params = {}, sessionId) =>
    new Promise((done) => {
      const id = ++next
      const timer = setTimeout(() => done({ timeout: method }), 30_000)
      pending.set(id, (message) => {
        clearTimeout(timer)
        done(message)
      })
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message)
      pending.delete(message.id)
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(`exception: ${JSON.stringify(message.params.exceptionDetails).slice(0, 600)}`)
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')
      errors.push(
        `console: ${message.params.args
          .map((arg) => arg.value ?? arg.description)
          .join(' ')
          .slice(0, 400)}`,
      )
    // The worker too (the singleplayer world).
    if (message.method === 'Target.attachedToTarget') void send('Runtime.enable', {}, message.params.sessionId)
  })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true })
  const evaluate = async (expression) => {
    const answer = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (answer.timeout) throw new Error(`The page did not answer: ${expression.slice(0, 80)}`)
    return answer.result?.result?.value
  }
  const page = {
    errors,
    evaluate,
    goto: (url) => send('Page.navigate', { url }),
    // Waits until an expression is true on the page; false if it never is.
    async until(expression, ms = 20_000) {
      for (let waited = 0; waited < ms; waited += 250) {
        if (await evaluate(expression)) return true
        await wait(250)
      }
      return false
    },
    async key(code, key, keyCode, holdMs = 0) {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key, windowsVirtualKeyCode: keyCode })
      if (holdMs) await wait(holdMs)
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: keyCode })
      await wait(300)
    },
    async leftClick({ x, y }) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await wait(100)
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
      await wait(400)
    },
    // The left button pressed, the pointer moved with it held, and let go, each on its own (to hold it down a while).
    async mouseDown({ x, y }) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await wait(50)
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
    },
    async mouseMove({ x, y }, held = true) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, ...(held ? { button: 'left', buttons: 1 } : {}) })
    },
    async mouseUp({ x, y }) {
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 })
    },
    // A left-button drag from one point to another, in steps, as a hand moves.
    async drag(from, to, steps = 8) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y })
      await wait(100)
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 })
      for (let i = 1; i <= steps; i++) {
        const x = from.x + ((to.x - from.x) * i) / steps
        const y = from.y + ((to.y - from.y) * i) / steps
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 })
        await wait(30)
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1 })
      await wait(400)
    },
    // The right button dragged through points, each `every` ms, as a hand moves.
    async rightDrag([from, ...points], every = 40) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'right', buttons: 2, clickCount: 1 })
      for (const point of points) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, button: 'right', buttons: 2 })
        await wait(every)
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...points.at(-1), button: 'right', buttons: 0, clickCount: 1 })
      await wait(300)
    },
    async rightClick({ x, y }) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await wait(100)
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1 })
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1 })
      await wait(400)
    },
    // Where a tile's middle is on the screen: the ground under the camera is flat, so three picks of `window.zz.view`
    // (see the smoke plugin) work it out.
    screenOf: (tx, ty) =>
      evaluate(`(() => {
        const v = window.zz.view, r = v.canvas.getBoundingClientRect()
        const a = v.pick({ x: 0, y: 0 }), b = v.pick({ x: 100, y: 0 }), c = v.pick({ x: 0, y: 100 })
        const ux = (b.x - a.x) / 100, uy = (b.y - a.y) / 100, vx = (c.x - a.x) / 100, vy = (c.y - a.y) / 100
        const dx = ${tx} - a.x, dy = ${ty} - a.y, det = ux * vy - vx * uy
        return { x: r.left + (dx * vy - vx * dy) / det, y: r.top + (ux * dy - dx * uy) / det }
      })()`),
    // Where the player is, from the debug view (F3, which must be open), in tiles.
    async position() {
      const text = await evaluate("document.querySelector('.debug-overlay')?.textContent ?? ''")
      const found = /position\s+(-?[\d.]+), (-?[\d.]+)/.exec(text)
      return found ? [Number(found[1]), Number(found[2])] : undefined
    },
    async screenshot(name, clip) {
      mkdirSync(shots, { recursive: true })
      const answer = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })
      const file = join(shots, name)
      writeFileSync(file, Buffer.from(answer.result.data, 'base64'))
      return file
    },
    async close() {
      socket.close()
      chrome.kill()
      await wait(800)
      rmSync(profile, { recursive: true, force: true })
    },
  }
  return page
}

// A check: runs `body` with what it asks for open, closes it all whatever happens, prints what it found, and leaves the
// process with 0 if every `expect` held and nothing went wrong on the page, else 1.
export async function check(name, body) {
  const failures = []
  const opened = []
  const expect = (ok, what) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
    if (!ok) failures.push(what)
  }
  const keep = (thing) => {
    opened.push(thing)
    return thing
  }
  try {
    await body({ expect, keep })
  } catch (error) {
    failures.push(String(error))
    console.log(`FAIL ${error instanceof Error ? error.stack : error}`)
  } finally {
    for (const thing of opened.reverse()) await thing.close().catch(() => undefined)
  }
  console.log(failures.length === 0 ? `${name}: all good` : `${name}: ${failures.length} failed`)
  process.exit(failures.length === 0 ? 0 : 1)
}
