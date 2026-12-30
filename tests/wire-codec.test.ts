import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { decodeFrame, decodeWire, encodeFrame, encodeWire, itemId, type LogMessage, type StateMessage } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// What the server sends a page as bytes (see wire-codec.ts): what is sent comes back the same (as JSON would bring it
// back: a field that is undefined left out, -0 as 0), and smaller. (Every test's pages are sent everything through it
// too: see TestClient.)

// A random number generator with a seed, so a failing run can be run again.
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const state = (message: StateMessage): StateMessage => {
  const back = decodeFrame(encodeFrame({ k: 'state', message }))
  assert.equal(back.k, 'state')
  return back.message as StateMessage
}

test('a state message with every field comes back as it was sent, whole numbers and not, big and small, below 0 and above', () => {
  const message: StateMessage = {
    tick: 123_456_789,
    logSeq: 0,
    lastInput: 77,
    players: [
      [1, 8_191_744, -8_191_999],
      [2, 0, 1],
    ],
    health: 87.53333333333333,
    body: -412,
    hallAir: -40,
    mobs: [[3, -2944, 3200], 4, [5, 127, 128], 6, [100_000, 2_000_000_000, -3]],
    pets: [7],
    bugs: [[8, 1, 2]],
    shots: [
      [9, 120, 1500, -1500, 0],
      [10, 121, 1.5, 2.25, 1, 340.75],
    ],
    boats: [
      [11, 0, 600, 700, -3141, 0, 42],
      [12, 1, -600, 700, 3141, 1, 0, 1000, -1483, 1000],
    ],
    aboard: [
      [1, 11],
      [2, 12],
    ],
    fleet: [
      [11, 0, 600, 700],
      [13, 1, -90_000, 4],
    ],
    standingOn: [11, -30, 45],
    crafting: [
      17,
      [
        [3, 2],
        [5, 1],
      ],
    ],
    rope: [0.123, -4.567],
  }
  assert.deepEqual(state(message), message)
  // Numbers too big to be whole numbers here, and those that are not numbers at all, come back as they went.
  const odd: StateMessage = {
    tick: 2 ** 52 + 2,
    logSeq: Number.MAX_SAFE_INTEGER,
    lastInput: -(2 ** 49),
    players: [],
    health: Number.NaN,
    body: Number.POSITIVE_INFINITY,
  }
  assert.deepEqual(state(odd), odd)
})

test('random plain data comes back as JSON would bring it back: records (with names the game uses and others), lists, text, numbers, true, false and null', () => {
  const random = seeded(17)
  const number = (): number => {
    const roll = random()
    if (roll < 0.4) return Math.floor(random() * 300) - 150
    if (roll < 0.7) return Math.floor((random() - 0.5) * 2 ** (1 + Math.floor(random() * 50)))
    if (roll < 0.75) return -0
    return (random() - 0.5) * 10 ** Math.floor(random() * 8)
  }
  const texts = ['', 'oak-workbench', 'a "quoted" name', 'déjà vu 🌲', '\u0000\u001f', 'x'.repeat(300)]
  const names = ['id', 'kind', 'x', 'entity', 'hp', 'inv', 'events', 'zz-not-a-name', 'naïve', '']
  const value = (depth: number): unknown => {
    const roll = random()
    if (depth > 3 || roll < 0.35) return number()
    if (roll < 0.5) return texts[Math.floor(random() * texts.length)]
    if (roll < 0.6) return [true, false, null][Math.floor(random() * 3)]
    if (roll < 0.8) return Array.from({ length: Math.floor(random() * 5) }, () => (random() < 0.1 ? undefined : value(depth + 1)))
    const record: Record<string, unknown> = {}
    for (let i = Math.floor(random() * 5); i > 0; i--) record[names[Math.floor(random() * names.length)]] = random() < 0.1 ? undefined : value(depth + 1)
    return record
  }
  for (let i = 0; i < 3000; i++) {
    const sent = value(0)
    assert.deepEqual(decodeWire(encodeWire(sent)), JSON.parse(JSON.stringify(sent) ?? 'null'))
  }
})

test('what a game sends a page comes back as it went, and as bytes it is well under the size it is as JSON', () => {
  const room = new GameRoom('WIRE', 5)
  const client = new TestClient(room, 'Wired')
  const sent: LogMessage[] = []
  const states: StateMessage[] = []
  const send = { log: client.player.page.transport.sendLog, state: client.player.page.transport.sendState }
  client.player.page.transport.sendLog = (message) => {
    sent.push(structuredClone(message))
    send.log(message)
  }
  client.player.page.transport.sendState = (message) => {
    states.push(structuredClone(message))
    send.state(message)
  }
  client.player.inventory.slots[0] = { item: itemId('oak-log'), count: 5 }
  run(room, [client], 30)
  client.command({ k: 'drop', from: { id: 0, i: 0 }, count: 2, x: client.player.position.x + 400, y: client.player.position.y })
  run(room, [client], 30)
  let bytes = 0
  let json = 0
  for (const message of sent) {
    const back = decodeFrame(encodeFrame({ k: 'log', message }))
    assert.deepEqual(back.message, JSON.parse(JSON.stringify(message)))
    bytes += encodeFrame({ k: 'log', message }).length
    json += JSON.stringify(message).length
  }
  for (const message of states) assert.deepEqual(state(message), JSON.parse(JSON.stringify(message)))
  assert.ok(sent.length > 0 && bytes < json * 0.6, `the log: ${bytes} bytes, ${json} characters of JSON`)
})

test('a state message as bytes is well under half the size of it as JSON', () => {
  const message: StateMessage = {
    tick: 54_321,
    logSeq: 1_234,
    lastInput: 1_230,
    players: [[1, 1_536, -2_304]],
    health: 100,
    body: 370,
    mobs: [
      ...Array.from({ length: 15 }, (_, i): [number, number, number] => [i + 1, -3_000 + i * 371, 2_800 - i * 233]),
      ...Array.from({ length: 15 }, (_, i) => i + 20),
    ],
  }
  const bytes = encodeFrame({ k: 'state', message }).length
  const json = JSON.stringify(message).length
  assert.ok(bytes < json / 2, `${bytes} bytes, ${json} characters of JSON`)
})
