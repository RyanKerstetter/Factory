import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomInt } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import geckos, { type ServerChannel } from '@geckos.io/server'
import { cleanName, encodeFrame, seedFromText, type ErrorMessage, type GameInfo, type RequestMessage, type SavedWorldInfo } from '@factory/shared'
import {
  AckMessageSchema,
  InputMessageSchema,
  JoinMessageSchema,
  NewGameSchema,
  PingMessageSchema,
  RequestMessageSchema,
} from '@factory/shared/protocol-schemas'
import { GameRoom, type ServerPlayer, SAVE_EVERY_MS, savedInfo, startTicking, type WorldSave } from '@factory/room'
import { checkSave } from '@factory/room/save-schema'
import { log } from './log.ts'
import { defaultSavesDir, fromBytes, SaveFolder, toBytes } from './save-folder.ts'
import { serveFile } from './static-files.ts'

// The game server, on one web port (PORT, on the address HOST: every address if it is not set): the page itself (the
// client as built: see static-files.ts), `/health` (for a host to see it is up), a small HTTP API to make, find, load,
// export and import worlds, and the signalling of the Geckos server the games are played over; the games themselves go
// over WebRTC, every connection on the one UDP port UDP_PORT. Worlds are saved in DATA_DIR (see `saves`). So it runs
// as is on a host that gives a game those (see "Hosting" in README.md), and on a computer of its own with none of them.

const host = process.env.HOST || undefined
const port = readPort('PORT', 9300)
const udpPort = readPort('UDP_PORT', 10_000)
// The page as built (by `npm run build`): app/client/dist, beside this server's own folder (in its source or as built).
const clientDir = process.env.CLIENT_DIR ?? fileURLToPath(new URL('../../client/dist/', import.meta.url))
// A STUN server lets the server find its public address behind NAT (most clouds). Empty turns it off.
const iceServers = (process.env.WEBRTC_ICE_SERVERS ?? 'stun:stun.l.google.com:19302')
  .split(',')
  .map((urls) => urls.trim())
  .filter(Boolean)
  .map((urls) => ({ urls }))
// In development the server keeps copies of chunks so a client whose hash disagrees can compare its copy with the
// server's. Off in production (NODE_ENV=production) unless DESYNC_DUMPS=1.
const keepDumps = process.env.DESYNC_DUMPS ? process.env.DESYNC_DUMPS === '1' : process.env.NODE_ENV !== 'production'
// A player the server has heard nothing from for this long (no movement, acknowledgement or ping: their page has gone,
// without saying so) is taken out of their game. A page in the background still pings, and answers every log message.
const SILENT_MS = 12_000
// A game with nobody in it is saved and closed after this long (it can be loaded again from the menu).
const EMPTY_ROOM_MS = 10 * 60_000
// Running worlds are saved every SAVE_EVERY_MS, to the saves folder: SAVES_DIR, else the `saves` folder in DATA_DIR (the
// folder a host keeps for the game), else outside the project (see defaultSavesDir).
const saves = new SaveFolder(process.env.SAVES_DIR ?? (process.env.DATA_DIR ? join(process.env.DATA_DIR, 'saves') : defaultSavesDir()))
console.log(`Saving worlds in ${saves.dir}`)
// The longest world name, and the biggest file an import may be.
const NAME_LENGTH = 40
const IMPORT_LIMIT = 64 * 1024 * 1024
const CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 6

function readPort(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isInteger(value) || value < 1025 || value > 65_535) throw new Error(`${name} must be a whole number from 1025 to 65535.`)
  return value
}

const rooms = new Map<string, GameRoom>()

function newCode(): string {
  for (;;) {
    let code = ''
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]
    if (!rooms.has(code)) return code
  }
}

function info(room: GameRoom): GameInfo {
  return { code: room.code, name: room.name, seed: room.seed, players: room.playerCount, playerNames: room.playerNames }
}

// Saves a running world to its file. A failure is logged and the world carries on (it is tried again next time). Gives
// whether it was saved.
async function saveRoom(room: GameRoom): Promise<boolean> {
  try {
    await saves.write(room.exportSave())
    return true
  } catch (error) {
    log.error('save failed', { game: room.code, error: error instanceof Error ? error.message : String(error) })
    return false
  }
}

// A code no running world and no saved world has.
async function freshCode(): Promise<string> {
  const saved = new Set(await saves.codes())
  for (;;) {
    const code = newCode()
    if (!saved.has(code)) return code
  }
}

// The names of every world, running or saved, in lower case (no two worlds share a name, in any case).
async function worldNames(): Promise<Set<string>> {
  const names = new Set([...rooms.values()].map((room) => room.name.toLowerCase()))
  for (const save of await saves.list()) names.add(save.name.toLowerCase())
  return names
}

// A name for an imported world that no other world has: its own, or with a number after it.
async function freeName(name: string): Promise<string> {
  const taken = await worldNames()
  if (!taken.has(name.toLowerCase())) return name
  for (let n = 2; ; n++) {
    const candidate = `${name.slice(0, NAME_LENGTH - 5)} (${n})`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
}

// The worlds being loaded now, by code, so two asking to load the same one at once (two players pressing Load) get the
// one room, not one each (the second would replace the first, leaving anyone who joined it in a room nobody runs).
const loading = new Map<string, Promise<GameRoom | undefined>>()

// Starts a saved world running (or gives the one already running, or being started).
async function loadWorld(code: string): Promise<GameRoom | undefined> {
  const running = rooms.get(code)
  if (running) return running
  const pending = loading.get(code)
  if (pending) return pending
  const load = (async (): Promise<GameRoom | undefined> => {
    const save = await saves.read(code)
    if (!save) return undefined
    const room = GameRoom.fromSave(save, { keepDumps })
    rooms.set(room.code, room)
    for (const warning of room.loadWarnings) log.warn('loaded world differs', { game: room.code, warning })
    log.info('game loaded', { game: room.code, name: room.name, games: rooms.size })
    return room
  })()
  loading.set(code, load)
  try {
    return await load
  } finally {
    loading.delete(code)
  }
}

// ---- the HTTP API

function sendJson(response: ServerResponse, status: number, data: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' })
  response.end(JSON.stringify(data))
}

// A request's body as bytes, up to a limit.
async function readBytes(request: IncomingMessage, limit: number): Promise<Buffer> {
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > limit) throw new Error('The request is too large.')
    parts.push(chunk as Buffer)
  }
  return Buffer.concat(parts)
}

async function readJson(request: IncomingMessage, limit = 4_096): Promise<unknown> {
  // Read as bytes and decoded once, so a character split between two chunks comes through whole.
  const body = (await readBytes(request, limit)).toString('utf8')
  return body ? JSON.parse(body) : {}
}

// Sends a save as a file to download: gzipped JSON, as it is kept (any unzip tool opens it).
function sendSave(response: ServerResponse, save: WorldSave): void {
  const file = `${save.name.replace(/[^A-Za-z0-9 _-]/g, '').trim() || save.code}.json.gz`
  response.writeHead(200, {
    'Content-Type': 'application/gzip',
    'Content-Disposition': `attachment; filename="${file}"`,
    'Access-Control-Allow-Origin': '*',
  })
  response.end(toBytes(save))
}

// A request to the API (under /api/), or the CORS check before one.
async function serveApi(request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      })
      response.end()
      return
    }
    // The running worlds, for the join list.
    if (request.method === 'GET' && url.pathname === '/api/games') {
      return sendJson(response, 200, [...rooms.values()].map(info))
    }
    // A new world, by name (and seed).
    if (request.method === 'POST' && url.pathname === '/api/games') {
      const parsed = NewGameSchema.safeParse(await readJson(request))
      if (!parsed.success) return sendJson(response, 400, { error: 'That is not a valid new game.' })
      const name = parsed.data.name.replace(/\s+/g, ' ').trim().slice(0, NAME_LENGTH)
      if (!name) return sendJson(response, 400, { error: 'Give the world a name.' })
      if ((await worldNames()).has(name.toLowerCase())) return sendJson(response, 409, { error: 'There is already a world of that name.' })
      const seedText = parsed.data.seed?.trim()
      const seed = seedText ? seedFromText(seedText) : randomInt(1, 1_000_000_000)
      const terrain = parsed.data.radius !== undefined ? { radius: parsed.data.radius } : {}
      const room = new GameRoom(await freshCode(), seed, { keepDumps, name, terrain })
      rooms.set(room.code, room)
      await saveRoom(room)
      log.info('game created', { game: room.code, name, seed, games: rooms.size })
      return sendJson(response, 201, info(room))
    }
    const match = /^\/api\/games\/([A-Za-z0-9]{1,12})$/.exec(url.pathname)
    if (request.method === 'GET' && match) {
      const room = rooms.get(match[1].toUpperCase())
      return room ? sendJson(response, 200, info(room)) : sendJson(response, 404, { error: 'There is no game with that code.' })
    }
    // The saved worlds that are not running, for the load list.
    if (request.method === 'GET' && url.pathname === '/api/saves') {
      const list: SavedWorldInfo[] = (await saves.list()).filter((save) => !rooms.has(save.code)).map(savedInfo)
      return sendJson(response, 200, list)
    }
    // Start a saved world running.
    const load = /^\/api\/saves\/([A-Za-z0-9]{1,12})\/load$/.exec(url.pathname)
    if (request.method === 'POST' && load) {
      const room = await loadWorld(load[1].toUpperCase())
      return room ? sendJson(response, 200, info(room)) : sendJson(response, 404, { error: 'There is no saved world with that code.' })
    }
    // Delete a saved world for good. Not one that is running: everyone would have to leave it first.
    const deleted = /^\/api\/saves\/([A-Za-z0-9]{1,12})$/.exec(url.pathname)
    if (request.method === 'DELETE' && deleted) {
      const code = deleted[1].toUpperCase()
      if (rooms.has(code)) return sendJson(response, 409, { error: 'That world is being played: it can only be deleted once everyone has left.' })
      if (!(await saves.remove(code))) return sendJson(response, 404, { error: 'There is no saved world with that code.' })
      log.info('world deleted', { game: code })
      return sendJson(response, 200, { ok: true })
    }
    // A world as a file: as it is now if it is running, as last saved if not.
    const exported = /^\/api\/worlds\/([A-Za-z0-9]{1,12})\/export$/.exec(url.pathname)
    if (request.method === 'GET' && exported) {
      const code = exported[1].toUpperCase()
      const running = rooms.get(code)
      const save = running ? running.exportSave() : await saves.read(code)
      if (!save) return sendJson(response, 404, { error: 'There is no world with that code.' })
      if (running) await saves.write(save)
      return sendSave(response, save)
    }
    // A world from a file, added to the saved worlds (under a new code, and a new name if its own is taken).
    if (request.method === 'POST' && url.pathname === '/api/worlds/import') {
      // A save file as exported (gzipped), or its JSON unzipped.
      const checked = checkSave(fromBytes(await readBytes(request, IMPORT_LIMIT)))
      if (!checked.ok) return sendJson(response, 400, { error: checked.why })
      const save: WorldSave = {
        ...checked.save,
        code: await freshCode(),
        name: await freeName(checked.save.name.trim().slice(0, NAME_LENGTH) || 'Imported world'),
      }
      await saves.write(save)
      log.info('world imported', { game: save.code, name: save.name })
      return sendJson(response, 201, savedInfo(save))
    }
    sendJson(response, 404, { error: 'Not found.' })
  } catch (error) {
    log.error('api request failed', { error: error instanceof Error ? error.message : String(error) })
    sendJson(response, 400, { error: 'The request could not be read.' })
  }
}

// The one web server: `/health`, the API, and the page; Geckos' signalling (/.wrtc/...) is taken by Geckos itself before
// any of these see it (see `io.addServer`).
const server = createServer((request, response) => {
  const pathname = (request.url ?? '/').split('?')[0]
  if (pathname === '/health') {
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    response.end('ok')
    return
  }
  if (pathname.startsWith('/api/') || request.method === 'OPTIONS') return void serveApi(request, response)
  serveFile(clientDir, request, response, pathname)
    .then((sent) => {
      if (!sent) response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
    })
    .catch((error: unknown) => {
      log.error('page request failed', { path: pathname, error: error instanceof Error ? error.message : String(error) })
      if (!response.headersSent) response.writeHead(500).end()
    })
})

// ---- the game connection

// Every connection on the one UDP port (`multiplex`), so a host need open only that one.
const io = geckos({ multiplex: true, portRange: { min: udpPort, max: udpPort }, iceServers, cors: { origin: '*', allowAuthorization: false } })
io.addServer(server)

io.onConnection((channel: ServerChannel) => {
  let joined: { room: GameRoom; player: ServerPlayer } | undefined
  // Set once the player has left (or the connection has gone): nothing more is sent on it.
  let gone = false
  let heardAt = Date.now()
  const heard = (): void => {
    heardAt = Date.now()
  }
  // The player is out of the game: everyone else is told at once (and stops seeing them).
  const leave = (reason: string): void => {
    if (gone) return
    gone = true
    clearInterval(watch)
    if (!joined) return
    joined.room.leave(joined.player)
    log.info('player left', { game: joined.room.code, player: joined.player.id, reason, players: joined.room.playerCount })
    joined = undefined
  }
  const watch = setInterval(() => {
    if (Date.now() - heardAt <= SILENT_MS) return
    leave('silent')
    void channel.close().catch(() => undefined)
  }, 2_000)

  // Why the page cannot join, for it to show.
  const refuse = (message: string): void => void channel.emit('error', { message } satisfies ErrorMessage, { reliable: true })

  // A client sends `join` until it hears back, so a second one on the same connection is the same player.
  channel.on('join', (data) => {
    heard()
    if (joined || gone) return
    const parsed = JoinMessageSchema.safeParse(data)
    if (!parsed.success) return refuse('A game code and a name are needed.')
    const room = rooms.get(parsed.data.code.toUpperCase())
    if (!room) return refuse('There is no game with that code.')
    const name = cleanName(parsed.data.name)
    // A name is what links a player to what they had in a world, so two players in one game cannot share one.
    if (room.hasPlayerNamed(name)) return refuse(`Someone called ${name} is already playing in this world. Pick another name.`)
    const player = room.join(name, {
      // The log and the state as bytes (see wire-codec.ts), not JSON: they are nearly all a page is sent. Neither is
      // sent reliably: the log's own stream sends again what is not answered (see reliable-stream.ts), and a state lost
      // is a tick away from the next.
      sendLog: (message) => {
        if (!gone) channel.raw.emit(encodeFrame({ k: 'log', message }))
      },
      sendState: (message) => {
        if (!gone) channel.raw.emit(encodeFrame({ k: 'state', message }))
      },
    })
    joined = { room, player }
    log.info('player joined', { game: room.code, player: player.id, name, players: room.playerCount })
  })

  channel.on('req', (data) => {
    heard()
    if (!joined) return
    const parsed = RequestMessageSchema.safeParse(data)
    let request = parsed.success ? (parsed.data as RequestMessage) : undefined
    if (!request) {
      // One that cannot be read still has its place in the stream: it is answered as refused, so everything after it
      // is not held up waiting for it forever (which leaves the player able to walk, but nothing they do taking effect).
      const seq = (data as { s?: unknown } | null)?.s
      if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1) return
      log.warn('unreadable request', {
        game: joined.room.code,
        player: joined.player.id,
        data: JSON.stringify(data).slice(0, 400),
        problem: parsed.error?.issues[0]?.message,
      })
      request = { s: seq, r: { k: 'bad' } }
    }
    const ack = joined.room.receiveRequest(joined.player, request)
    channel.emit('req-ack', { s: ack })
  })

  channel.on('input', (data) => {
    heard()
    if (!joined) return
    const parsed = InputMessageSchema.safeParse(data)
    if (parsed.success) joined.room.receiveInputs(joined.player, parsed.data.i as Array<[number, number]>)
  })

  channel.on('ack', (data) => {
    heard()
    if (!joined) return
    const parsed = AckMessageSchema.safeParse(data)
    if (parsed.success) joined.room.receiveLogAck(joined.player, parsed.data.s)
  })

  channel.on('ping', (data) => {
    heard()
    const parsed = PingMessageSchema.safeParse(data)
    if (parsed.success) channel.emit('pong', { c: parsed.data.c, t: joined?.room.tick ?? 0 })
  })

  // The page says it is leaving (going back to the menu, or being closed).
  channel.on('leave', () => {
    leave('left')
    void channel.close().catch(() => undefined)
  })

  channel.onDisconnect(() => leave('disconnected'))
})
server.listen(port, host, () => log.info('game server listening', { host: host ?? 'every address', port, udp: udpPort, desyncDumps: keepDumps }))

// ---- the tick

// Every game ticks together (see startTicking). A tick that fails is logged, and the game goes on. One that fails is
// likely to fail again on the next, so a game's are logged once every FAILED_LOG_MS, with how many went by unlogged.
const FAILED_LOG_MS = 60_000
const failures = new WeakMap<GameRoom, { loggedAt: number; unlogged: number }>()
startTicking(
  () => rooms.values(),
  (room, error) => {
    const last = failures.get(room)
    const now = Date.now()
    if (last && now - last.loggedAt < FAILED_LOG_MS) {
      last.unlogged++
      return
    }
    failures.set(room, { loggedAt: now, unlogged: 0 })
    log.error('tick failed', {
      game: room.code,
      tick: room.tick,
      unlogged: last?.unlogged,
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
    })
  },
)

// Closes a game nobody has been in for EMPTY_ROOM_MS, once it is saved: if it cannot be, it is kept, and tried again the
// next time round, rather than losing what was done in it since its last good save.
const isLeft = (room: GameRoom): boolean => room.emptySince !== undefined && Date.now() - room.emptySince > EMPTY_ROOM_MS
async function closeIfLeft(room: GameRoom): Promise<void> {
  // (Asked again once it is saved: someone may have come in meanwhile.)
  if (!isLeft(room) || !(await saveRoom(room)) || !isLeft(room)) return
  rooms.delete(room.code)
  log.info('game closed', { game: room.code, reason: 'empty', games: rooms.size })
}
setInterval(() => {
  for (const room of rooms.values()) void closeIfLeft(room)
}, 60_000).unref()

// Every running world is saved now and then, and all of them on the way down (Ctrl+C, or the host stopping it).
setInterval(() => {
  for (const room of rooms.values()) void saveRoom(room)
}, SAVE_EVERY_MS).unref()

let stopping = false
async function stop(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  log.info('saving before stopping', { signal, games: rooms.size })
  await Promise.all([...rooms.values()].map(saveRoom))
  process.exit(0)
}
process.on('SIGINT', () => void stop('SIGINT'))
process.on('SIGTERM', () => void stop('SIGTERM'))
