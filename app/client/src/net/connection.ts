import geckos from '@geckos.io/client'
import {
  decodeFrame,
  type Frame,
  ReliableReceiver,
  ReliableSender,
  type Command,
  type ErrorMessage,
  type InputMessage,
  type LogMessage,
  type PongMessage,
  type Request,
  type RequestAckMessage,
  type RequestMessage,
  type StateMessage,
} from '@factory/shared'
import { lagConfigFromQuery, withLag, type LagConfig } from './lag-simulator.ts'
import type { DesyncReport } from './factory-mirror.ts'
import type { FromLocalServer, OfflineWorld, ToLocalServer } from './local-server.worker.ts'
import { TickClock } from './tick-clock.ts'

export type ConnectionHandlers = {
  onLog: (message: LogMessage) => void
  onState: (message: StateMessage) => void
  // The server turned the page away, or cannot go on: there is no game (any more), and why.
  onError: (message: string) => void
  onDisconnect: () => void
}

export type Connection = {
  readonly clock: TickClock
  // The simulated lag, which can be changed live (window.lag in the console).
  readonly lag: LagConfig
  // Sends a command to run on `tick`; gives back the number it was sent with, which its result will carry.
  sendCommand(tick: number, command: Command): number
  sendDesync(report: DesyncReport): void
  sendInputs(inputs: ReadonlyArray<[number, number]>): void
  // Starts it, handing what comes in to `handlers`: nothing comes in before (see startGame, which starts it once
  // everything it hands on to is made).
  start(handlers: ConnectionHandlers): void
  close(): void
}

const JOIN_RETRY_MS = 500
const PING_MS = 1_000
// How often requests waiting for an answer are looked at, and how long one waits before it is sent again (twice as long
// each time after).
const RESEND_CHECK_MS = 50
const REQUEST_RESEND_MS = 150
// How long a page that is leaving waits after saying so before it closes the connection (so the message gets out).
const LEAVE_GRACE_MS = 300
const NO_LAG: LagConfig = { latencyMs: 0, jitterMs: 0, loss: 0 }
// How long a page leaving an offline world waits for it to be saved before it ends the worker anyway.
const STOP_WAIT_MS = 10_000
// The offline world last left, saved (or given up on): a world started after it waits for that, so it never loads a
// save that is about to be written over.
let lastStopped: Promise<void> = Promise.resolve()

// What carries a connection's messages: a Geckos channel (connect), or the Web Worker the world runs in (connectLocal).
// Everything else is the same whichever it is (see openConnection).
type Wire = {
  sendRequest(message: RequestMessage): void
  sendLogAck(s: number): void
  sendPing(c: number): void
  sendInputs(inputs: InputMessage['i']): void
  close(): void
}

// What comes in over a wire, to be handed to `incoming`.
type Incoming = {
  log(message: LogMessage): void
  state(message: StateMessage): void
  requestAck(s: number): void
  pong(c: number): void
  error(message: string): void
}

// A connection over a wire: the log handed on strictly in order, and the page's requests sent until they are answered
// (see reliable-stream.ts); the clock kept in step with the server's ticks (from the state and pings); pings, and
// resends, on timers from `startTimers` (once the wire is up). Started (`begin`, with the handlers, which is where
// the wire starts listening), what comes in is handed on; once it is closed, nothing more is.
function openConnection(
  wire: Wire,
  lag: LagConfig,
  begin: (handlers: ConnectionHandlers) => void,
): { connection: Connection; incoming: Incoming; startTimers(): void; isClosed(): boolean } {
  const clock = new TickClock()
  const log = new ReliableReceiver<LogMessage>()
  const requests = new ReliableSender<{ r: Request }>((message) => wire.sendRequest(message), { resendMs: REQUEST_RESEND_MS })
  const timers: Array<ReturnType<typeof setInterval>> = []
  let closed = false
  let handlers: ConnectionHandlers | undefined
  const to = (): ConnectionHandlers => {
    if (!handlers) throw new Error('A connection heard something before it was started.')
    return handlers
  }

  const incoming: Incoming = {
    log: (message) => {
      if (closed) return
      for (const ready of log.receive(message)) to().onLog(ready)
      wire.sendLogAck(log.acknowledged)
    },
    state: (message) => {
      if (closed) return
      clock.observeTick(message.tick, performance.now())
      to().onState(message)
    },
    requestAck: (s) => requests.acknowledge(s),
    pong: (c) => clock.observePong(c, performance.now()),
    error: (message) => {
      if (!closed) to().onError(message)
    },
  }
  const startTimers = (): void => {
    const ping = (): void => wire.sendPing(performance.now())
    ping()
    timers.push(setInterval(ping, PING_MS))
    timers.push(setInterval(() => requests.resend(), RESEND_CHECK_MS))
  }
  const connection: Connection = {
    clock,
    lag,
    sendCommand: (tick, command) => requests.send({ r: { k: 'cmd', tick, c: command } }),
    sendDesync: (report) => {
      requests.send({ r: { k: 'desync', chunk: report.chunk, tick: report.tick, hash: report.hash } })
    },
    sendInputs: (inputs) => wire.sendInputs([...inputs]),
    start: (given) => {
      if (handlers) return
      handlers = given
      begin(given)
    },
    close: () => {
      if (closed) return
      closed = true
      for (const timer of timers) clearInterval(timer)
      wire.close()
    },
  }
  return { connection, incoming, startTimers, isClosed: () => closed }
}

// The page's connection to a game: one Geckos channel carrying the log (reliable and in order, see reliable-stream.ts),
// the page's requests (the same, the other way), and the unreliable state, pings and movement inputs. The page's
// address can ask for a simulated bad network: ?lag=100&jitter=30&loss=0.05.
export function connect(code: string, name: string): Connection {
  // Geckos' signalling (/.wrtc) goes to the page's own address and port (never Geckos' own, 9208): the game server that
  // serves the page takes it, or in development the dev server forwards it there.
  const raw = geckos({
    url: `${window.location.protocol}//${window.location.hostname}`,
    port: Number(window.location.port) || (window.location.protocol === 'https:' ? 443 : 80),
  })
  const { channel, config } = withLag(raw, lagConfigFromQuery(window.location.search))
  ;(window as unknown as { lag: LagConfig }).lag = config

  let joined = false
  let joining: ReturnType<typeof setInterval> | undefined
  // Leaving, the page says so, and the server takes the player out of the game at once (rather than when it notices
  // the connection has gone quiet). The page being closed says so too.
  const sayLeaving = (): void => {
    if (joined) channel.emit('leave', {}, { reliable: true })
  }
  const { connection, incoming, startTimers, isClosed } = openConnection(
    {
      sendRequest: (message) => channel.emit('req', message),
      sendLogAck: (s) => channel.emit('ack', { s }),
      sendPing: (c) => channel.emit('ping', { c }),
      sendInputs: (inputs) => channel.emit('input', { i: inputs } satisfies InputMessage),
      close: () => {
        clearInterval(joining)
        window.removeEventListener('pagehide', sayLeaving)
        sayLeaving()
        setTimeout(() => raw.close(), LEAVE_GRACE_MS)
      },
    },
    config,
    // (Listened to from here: the channel connects on its own, but what it hears only comes once this has run.)
    (handlers) => {
      raw.onConnect((error) => {
        if (isClosed()) return
        if (error) {
          handlers.onError(`Could not reach the game server (${error.message}).`)
          return
        }
        // Asking to join again and again until the log starts to come (an ask can be lost on the way).
        const join = (): void => channel.emit('join', { code, name })
        join()
        joining = setInterval(join, JOIN_RETRY_MS)
        startTimers()
      })
      // The log and the state come as bytes (see wire-codec.ts). One that cannot be read is let go of: a log message is
      // sent again (its stream waits for it), and the next state is a tick away.
      channel.onRaw((data) => {
        if (!(data instanceof ArrayBuffer)) return
        let frame: Frame
        try {
          frame = decodeFrame(new Uint8Array(data))
        } catch (error) {
          console.error('A message from the server that could not be read:', error)
          return
        }
        if (frame.k === 'state') return incoming.state(frame.message)
        // The log starting to come: asked to join, the page has been (an ask can be lost on the way).
        if (!joined) {
          joined = true
          clearInterval(joining)
        }
        incoming.log(frame.message)
      })
      channel.on('pong', (data) => incoming.pong((data as PongMessage).c))
      channel.on('req-ack', (data) => incoming.requestAck((data as RequestAckMessage).s))
      channel.on('error', (data) => incoming.error((data as Partial<ErrorMessage>).message ?? 'The server sent an error.'))
      raw.onDisconnect(() => {
        if (!isClosed()) handlers.onDisconnect()
      })
      window.addEventListener('pagehide', sayLeaving)
    },
  )
  return connection
}

// Singleplayer: a world run in the player's own browser, by the game server in a Web Worker (local-server.worker.ts),
// and the page's connection to it. It carries the same messages as a network connection, through the same reliable
// streams, so the rest of the page cannot tell the difference; nothing leaves the player's machine. The world is kept
// in the browser (see offline-worlds.ts): it is saved when the page goes into the background, and the page leaving it
// waits for it to be saved before it ends the worker.
export function connectLocal(world: OfflineWorld, name: string): Connection {
  const worker = new Worker(new URL('./local-server.worker.ts', import.meta.url), { type: 'module' })
  const post = (message: ToLocalServer): void => worker.postMessage(message)
  const onHidden = (): void => {
    if (document.visibilityState === 'hidden') post({ t: 'save' })
  }
  let stopped = (): void => worker.terminate()
  const { connection, incoming, startTimers } = openConnection(
    {
      sendRequest: (message) => post({ t: 'req', message }),
      sendLogAck: (s) => post({ t: 'ack', s }),
      sendPing: (c) => post({ t: 'ping', c }),
      sendInputs: (i) => post({ t: 'input', i }),
      close: () => {
        document.removeEventListener('visibilitychange', onHidden)
        post({ t: 'stop' })
        lastStopped = new Promise((resolve) => {
          const timer = setTimeout(() => stopped(), STOP_WAIT_MS)
          stopped = () => {
            clearTimeout(timer)
            worker.terminate()
            resolve()
          }
        })
      },
    },
    NO_LAG,
    // (The world is started from here: the worker says nothing until it is.)
    () => {
      worker.onmessage = (event: MessageEvent<FromLocalServer>) => {
        const message = event.data
        switch (message.t) {
          case 'stopped':
            return stopped()
          case 'log':
            return incoming.log(message.message)
          case 'state':
            return incoming.state(message.message)
          case 'req-ack':
            return incoming.requestAck(message.s)
          case 'pong':
            return incoming.pong(message.c)
          case 'error':
            return incoming.error(message.message)
        }
      }
      worker.onerror = (event) => incoming.error(`The world could not run in this browser (${event.message || 'the worker failed'}).`)
      document.addEventListener('visibilitychange', onHidden)
      void lastStopped.then(() => post({ t: 'start', name, world }))
      startTimers()
    },
  )
  return connection
}
