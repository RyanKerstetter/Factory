import type { InputMessage, LogMessage, RequestMessage, StateMessage, TerrainSettings } from '@factory/shared'
import { GameRoom, SAVE_EVERY_MS, savedInfo, startTicking, type ServerPlayer } from '@factory/room'
import { checkSave } from '@factory/room/save-schema'
import { browserWorlds, type WorldStore } from './offline-worlds.ts'

// Singleplayer: the game server, run in a Web Worker in the player's own browser. It is the very GameRoom the hosted
// server runs (app/room/src/game-room/game-room.ts), ticking on the same timer (see startTicking), so a world plays the
// same alone as online; only the wire is different: messages to and from the page (see connectLocal in connection.ts)
// instead of a network. The worker keeps the room ticking while the page draws, so neither holds the other up.
//
// The world is kept in this browser (see offline-worlds.ts), as the hosted server keeps its worlds: saved as soon as it
// is made, every SAVE_EVERY_MS while it runs, when the page goes into the background (it may be closed from there),
// and when the player leaves; and loaded from there to play it again.

// Which world: a new one (its name, seed and land), kept by this code; or the one kept by it.
export type OfflineWorld = { code: string; make?: { name: string; seed: number; terrain?: Partial<TerrainSettings> } }

// What the page sends: start a world (once), and then what a network connection would carry.
export type ToLocalServer =
  | { t: 'start'; name: string; world: OfflineWorld }
  | { t: 'req'; message: RequestMessage }
  | { t: 'input'; i: InputMessage['i'] }
  | { t: 'ack'; s: number }
  | { t: 'ping'; c: number }
  // Save now (the page has gone into the background).
  | { t: 'save' }
  // Stop ticking, save, and say so (`stopped`): the page is leaving the game, and ends the worker then.
  | { t: 'stop' }

// What it sends back: the log and the state (as a server would), answers to requests and pings, a failure, and that it
// has stopped (with the world saved).
export type FromLocalServer =
  | { t: 'log'; message: LogMessage }
  | { t: 'state'; message: StateMessage }
  | { t: 'req-ack'; s: number }
  | { t: 'pong'; c: number; tick: number }
  | { t: 'error'; message: string }
  | { t: 'stopped' }

// A worker's global scope, with only what is used here (the page's TypeScript settings know a window, not a worker).
// `worlds` stands in for the browser's storage where there is none (in the tests).
const scope = self as unknown as {
  postMessage(message: FromLocalServer): void
  onmessage: ((event: MessageEvent<ToLocalServer>) => void) | null
  worlds?: WorldStore
}
const worlds = scope.worlds ?? browserWorlds()

let started = false
let room: GameRoom | undefined
let player: ServerPlayer | undefined
let stopTicking: (() => void) | undefined
let saveTimer: ReturnType<typeof setInterval> | undefined
// The save being written (one at a time, in the order asked for).
let writing: Promise<void> = Promise.resolve()

// Saves the world as it is now. A save that fails is reported in the console, and the world goes on (it is tried again
// next time), as on the hosted server.
function save(): Promise<void> {
  if (!room) return writing
  const now = room.exportSave()
  writing = writing
    .then(() => worlds.write(now, savedInfo(now)))
    .catch((error: unknown) => console.error('The world could not be saved in this browser.', error))
  return writing
}

async function start(name: string, world: OfflineWorld): Promise<void> {
  let made: GameRoom
  if (world.make) {
    const { name: worldName, seed, terrain } = world.make
    made = new GameRoom(world.code, seed, { name: worldName, ...(terrain ? { terrain } : {}) })
  } else {
    const kept = await worlds.read(world.code)
    const found = kept === undefined ? { ok: false as const, why: 'That world is no longer in this browser.' } : checkSave(kept)
    if (!found.ok) {
      scope.postMessage({ t: 'error', message: found.why })
      return
    }
    made = GameRoom.fromSave(found.save, {}, world.code)
  }
  room = made
  player = made.join(name, {
    sendLog: (log) => scope.postMessage({ t: 'log', message: log }),
    sendState: (state) => scope.postMessage({ t: 'state', message: state }),
  })
  // A tick that fails stops the world (the page goes back to the menu, saying so).
  let failed = false
  stopTicking = startTicking(
    () => (failed ? [] : [made]),
    (_, error) => {
      failed = true
      scope.postMessage({ t: 'error', message: `The world stopped: ${error instanceof Error ? error.message : String(error)}` })
    },
  )
  // Saved at once, so a new world is there to load again however the page is left.
  void save()
  saveTimer = setInterval(() => void save(), SAVE_EVERY_MS)
}

scope.onmessage = (event) => {
  const message = event.data
  if (message.t === 'start') {
    if (started) return
    started = true
    start(message.name, message.world).catch((error: unknown) =>
      scope.postMessage({ t: 'error', message: `The world could not start: ${error instanceof Error ? error.message : String(error)}` }),
    )
    return
  }
  if (message.t === 'stop') {
    stopTicking?.()
    clearInterval(saveTimer)
    void save().then(() => {
      room = undefined
      player = undefined
      scope.postMessage({ t: 'stopped' })
    })
    return
  }
  if (!room || !player) return
  switch (message.t) {
    case 'save':
      void save()
      return
    case 'req':
      scope.postMessage({ t: 'req-ack', s: room.receiveRequest(player, message.message) })
      return
    case 'input':
      room.receiveInputs(player, message.i)
      return
    case 'ack':
      room.receiveLogAck(player, message.s)
      return
    case 'ping':
      scope.postMessage({ t: 'pong', c: message.c, tick: room.tick })
      return
  }
}
