import assert from 'node:assert/strict'
import test from 'node:test'
import type { WorldSave } from '@factory/room'
import { FactoryMirror } from '../apps/client/src/net/factory-mirror.ts'
import { ReliableReceiver, type LogMessage, type SavedWorldInfo, type StateMessage } from '@factory/shared'
import type { FromLocalServer, ToLocalServer } from '../apps/client/src/net/local-server.worker.ts'
import type { WorldStore } from '../apps/client/src/net/offline-worlds.ts'

// The singleplayer server is a Web Worker; here its global scope is stood in for, so the very module the page loads
// runs in the test: it is started, ticks on its own, and answers as a network server would. The browser's storage it
// keeps its worlds in is stood in for too (`worlds`), by saves kept here, through JSON as through the real one.
const kept = new Map<string, string>()
const worlds: WorldStore = {
  read: async (code) => {
    const json = kept.get(code)
    return json === undefined ? undefined : (JSON.parse(json) as { save: unknown }).save
  },
  write: async (save, info) => void kept.set(save.code, JSON.stringify({ save, info })),
  list: async () => [...kept.values()].map((json) => (JSON.parse(json) as { info: SavedWorldInfo }).info),
  remove: async (code) => void kept.delete(code),
}
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

// A worker of its own (the module run afresh: a worker runs one world), and what it has sent.
let workers = 0
async function startWorker(): Promise<{ send: (data: ToLocalServer) => void; received: FromLocalServer[] }> {
  const received: FromLocalServer[] = []
  // (Over the real global object, which what loads the worker's modules looks things up on as `self`.)
  const scope = Object.assign(Object.create(globalThis) as object, {
    postMessage: (message: FromLocalServer) => received.push(structuredClone(message)),
    onmessage: null as ((event: { data: ToLocalServer }) => void) | null,
    worlds,
  })
  ;(globalThis as unknown as { self: typeof scope }).self = scope
  await import(`../apps/client/src/net/local-server.worker.ts?worker=${++workers}`)
  return { send: (data) => scope.onmessage!({ data }), received }
}

async function stopped(worker: Awaited<ReturnType<typeof startWorker>>): Promise<void> {
  worker.send({ t: 'stop' })
  for (let i = 0; i < 100 && !worker.received.some((message) => message.t === 'stopped'); i++) await wait(20)
  assert.ok(
    worker.received.some((message) => message.t === 'stopped'),
    'it stopped, saying so',
  )
}

test('the singleplayer server runs a world in a worker and talks to the page as a server would', async () => {
  const worker = await startWorker()
  const { send, received } = worker
  send({ t: 'start', name: 'Solo', world: { code: 'OFFLINE1', make: { name: 'Away', seed: 1234 } } })
  send({ t: 'ping', c: 42 })
  await wait(400)

  const logs = received.filter((message) => message.t === 'log')
  const states = received.filter((message) => message.t === 'state')
  assert.ok(logs.length > 0, 'it sent the log')
  assert.ok(states.length >= 8, `it ticked on its own, about 30 times a second (${states.length} states in 0.4 s)`)
  assert.ok(
    received.some((message) => message.t === 'pong' && message.c === 42),
    'it answered the ping',
  )

  // The page's copy of the world, fed from it, starts and matches the seed.
  const mirror = new FactoryMirror()
  const log = new ReliableReceiver<LogMessage>()
  for (const message of logs) for (const ready of log.receive(message.message as LogMessage)) mirror.receiveLog(ready)
  const last = states.at(-1)!.message as StateMessage
  mirror.noteState(last.tick, last.logSeq)
  assert.ok(mirror.started)
  assert.equal(mirror.seed, 1234)
  while (mirror.canStep()) mirror.step()
  assert.ok(mirror.world.chunkIds.length > 0, 'and has the chunks round the player')

  // A request is answered.
  send({ t: 'req', message: { s: 1, r: { k: 'cmd', tick: last.tick + 2, c: { k: 'slot', from: { id: 0, i: 0 }, to: { id: 0, i: 1 }, count: 1 } } } })
  assert.ok(received.some((message) => message.t === 'req-ack' && message.s === 1))
  await stopped(worker)
})

test('a world played offline is kept: saved as soon as it is made and when the player leaves, and loaded again where it was left', async () => {
  kept.clear()
  const first = await startWorker()
  first.send({ t: 'start', name: 'Solo', world: { code: 'OFFLINE2', make: { name: 'Kept', seed: 99 } } })
  await wait(100)
  assert.ok(kept.has('OFFLINE2'), 'saved as soon as it was made')
  await wait(300)
  await stopped(first)
  const saved = (JSON.parse(kept.get('OFFLINE2')!) as { save: WorldSave }).save
  const lastTick = (first.received.filter((message) => message.t === 'state').at(-1)!.message as StateMessage).tick
  assert.equal(saved.name, 'Kept')
  assert.equal(saved.seed, 99)
  assert.ok(saved.tick >= lastTick, `saved when it stopped (tick ${saved.tick}, the last state's ${lastTick})`)
  assert.ok(saved.players.solo, 'with the player in it')
  assert.deepEqual(
    (await worlds.list()).map((world) => world.name),
    ['Kept'],
  )

  // Loaded again: it goes on from where it was saved.
  const second = await startWorker()
  second.send({ t: 'start', name: 'Solo', world: { code: 'OFFLINE2' } })
  await wait(300)
  const states = second.received.filter((message) => message.t === 'state').map((message) => message.message as StateMessage)
  assert.ok(states.length > 0, 'it runs')
  assert.ok(states[0].tick >= saved.tick, `from the tick it was saved at (${states[0].tick}, saved at ${saved.tick})`)
  const mirror = new FactoryMirror()
  const log = new ReliableReceiver<LogMessage>()
  for (const message of second.received) if (message.t === 'log') for (const ready of log.receive(message.message)) mirror.receiveLog(ready)
  mirror.noteState(states.at(-1)!.tick, states.at(-1)!.logSeq)
  assert.equal(mirror.seed, 99, 'the same world')
  await stopped(second)

  // One that is not there is turned away, saying why.
  const third = await startWorker()
  third.send({ t: 'start', name: 'Solo', world: { code: 'NOSUCH' } })
  await wait(100)
  assert.ok(third.received.some((message) => message.t === 'error' && message.message.includes('no longer in this browser')))
})
