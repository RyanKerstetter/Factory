import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { itemId, jsonLength, type LogMessage } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// What is sent is sized by jsonLength (see flush in the room's server-player.ts), turned into JSON only once, when it
// goes: it must come to what JSON.stringify makes of it, to the character.
test('how long plain data is as JSON comes to what JSON.stringify makes of it, to the character', () => {
  const values: unknown[] = [
    0,
    -0,
    7,
    -7,
    10,
    99,
    100,
    -1000,
    123_456_789_012_345,
    1e15,
    1e21,
    -2.5,
    0.1 + 0.2,
    1 / 3,
    Number.NaN,
    Infinity,
    '',
    'plain',
    'a "quoted" word, a back\\slash',
    'tab\tnew\nline\r\u0001\u001f\u007f',
    'déjà vu 🌲',
    '\ud83c',
    '\udf32 alone',
    true,
    false,
    null,
    [],
    {},
    [1, undefined, null, 'x', () => 1],
    { a: 1, b: undefined, c: [{ d: 'e' }], f: () => 1, 'with "quote"': true },
    { nested: { deeper: [[[]], {}] } },
  ]
  for (const value of values) assert.equal(jsonLength(value), JSON.stringify(value).length, JSON.stringify(value))
})

test('every message a game sends a page is sized right', () => {
  const room = new GameRoom('JSONLEN', 5)
  const client = new TestClient(room, 'Sizer')
  const messages: LogMessage[] = []
  const send = client.player.page.transport.sendLog
  client.player.page.transport.sendLog = (message) => {
    messages.push(message)
    send(message)
  }
  client.player.inventory.slots[0] = { item: itemId('oak-log'), count: 5 }
  run(room, [client], 30)
  client.command({ k: 'drop', from: { id: 0, i: 0 }, count: 2, x: client.player.position.x + 400, y: client.player.position.y })
  run(room, [client], 30)
  assert.ok(messages.length > 0)
  for (const message of messages) {
    assert.equal(jsonLength(message), JSON.stringify(message).length)
    for (const event of message.events) assert.equal(jsonLength(event), JSON.stringify(event).length)
  }
})
