import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import { KEY_DOWN, KEY_RIGHT, PLAYER_SPEED, SUB, walkDelta } from '../packages/shared/src/index.ts'
import { run, TestClient } from './helpers.ts'

test('a player goes as fast one way as another: diagonally, PLAYER_SPEED is shared between the two axes', () => {
  const straight = walkDelta(KEY_RIGHT)
  const diagonal = walkDelta(KEY_RIGHT | KEY_DOWN)
  assert.equal(straight.dx, PLAYER_SPEED)
  assert.equal(diagonal.dx, diagonal.dy)
  assert.ok(Math.abs(Math.hypot(diagonal.dx, diagonal.dy) - PLAYER_SPEED) <= 1, `${Math.hypot(diagonal.dx, diagonal.dy).toFixed(1)} units a tick diagonally`)
  // Faster or slower all alike (flying, freezing).
  assert.equal(walkDelta(KEY_RIGHT, 300).dx, PLAYER_SPEED * 3)
  assert.equal(walkDelta(KEY_RIGHT | KEY_DOWN, 300).dx, Math.round(PLAYER_SPEED * 3 * Math.SQRT1_2))
})

test('the host can fly, at the speed they set, over and through anything; nobody else can', () => {
  const room = new GameRoom('FLY', 11, { animals: false, plants: false })
  const host = new TestClient(room, 'Host')
  const guest = new TestClient(room, 'Guest')
  run(room, [host, guest], 5)
  guest.command({ k: 'fly', on: true, percent: 300 })
  run(room, [host, guest], 3)
  assert.equal(guest.results.at(-1)?.why, 'notHost')
  assert.equal(guest.fly, 0)
  host.command({ k: 'fly', on: true, percent: 300 })
  run(room, [host, guest], 3)
  assert.equal(host.fly, 300, 'the page is told')
  // A wall of stone right in front of them: walked through.
  const start = { ...host.player.position }
  for (let y = -2; y <= 2; y++) room.world.addEntity({ id: 900_000 + y, kind: 'stone-wall', x: Math.floor(start.x / SUB) + 1, y: Math.floor(start.y / SUB) + y, dir: 0, hp: 10 } as never)
  for (let n = 1; n <= 10; n++) {
    room.receiveInputs(host.player, [[n, KEY_RIGHT]])
    run(room, [host, guest], 1)
  }
  run(room, [host, guest], 5)
  assert.ok(host.player.position.x - start.x >= PLAYER_SPEED * 3 * 9, `through the wall, three times as fast (${host.player.position.x - start.x} units)`)
  host.command({ k: 'fly', on: false, percent: 300 })
  run(room, [host, guest], 3)
  assert.equal(host.fly, 0)
})
