import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { createEntity, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_UP, overlapsSolid, RISE_TICKS, SUB, withPush } from '@factory/shared'
import { LocalPlayer } from '../app/client/src/net/local-player.ts'
import { run, TestClient } from './helpers.ts'

const middle = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })
const CHAIR = 70_000

// Bare ground with a chair at (2, 0) beside the spawn, and the players named there.
function arena(code: string, names = ['Sitter']): { room: GameRoom; clients: TestClient[]; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: false })
  const clients = names.map((name) => new TestClient(room, name))
  run(room, clients, 5)
  room.world.addEntity(createEntity(CHAIR, 'chair', 2, 0, 0))
  run(room, clients, 2)
  return { room, clients, client: clients[0] }
}

// Each player's next input number.
const seqs = new WeakMap<TestClient, number>()

// The player's keys for a few ticks, an input a tick.
function press(room: GameRoom, client: TestClient, keys: number, ticks = 1): void {
  for (let i = 0; i < ticks; i++) {
    const seq = (seqs.get(client) ?? 0) + 1
    seqs.set(client, seq)
    room.receiveInputs(client.player, [[seq, keys]])
    run(room, [client], 1)
  }
}

// Sits the player in the chair (a right click on it: the `use` command), nothing held down.
function sit(room: GameRoom, client: TestClient): void {
  client.command({ k: 'use', id: CHAIR, slot: -1 })
  run(room, [client], 3)
  press(room, client, 0)
}

test('a chair is sat on with a right click: the player is put on it, and every page is told who sits where', () => {
  const { room, clients } = arena('SIT1', ['Sitter', 'Watcher'])
  const [client, other] = clients
  client.command({ k: 'use', id: CHAIR, slot: -1 })
  run(room, clients, 3)
  assert.ok(client.results.at(-1)?.ok, `sat down (${client.results.at(-1)?.why})`)
  assert.deepEqual(client.player.position, middle(2, 0), 'on the chair')
  assert.deepEqual(other.seats, [[client.player.id, CHAIR]], 'the others are told')
  assert.equal(client.sittingIn?.[0], CHAIR, 'and the player themselves')
})

test('only one player sits in a chair at a time', () => {
  const { room, clients } = arena('SIT2', ['Sitter', 'Late'])
  const [client, late] = clients
  sit(room, client)
  late.command({ k: 'use', id: CHAIR, slot: -1 })
  run(room, clients, 3)
  assert.equal(late.results.at(-1)?.why, 'seatTaken')
  assert.equal(late.player.seat, undefined)
})

test('a movement key stands a seated player up onto the tile next to the chair the way it points', () => {
  const ways: Array<[number, [number, number]]> = [
    [KEY_RIGHT, [3, 0]],
    [KEY_LEFT, [1, 0]],
    [KEY_DOWN, [2, 1]],
    [KEY_UP, [2, -1]],
    [KEY_DOWN | KEY_RIGHT, [3, 1]],
  ]
  for (const [i, [keys, [x, y]]] of ways.entries()) {
    const { room, client } = arena(`SIT3${i}`)
    sit(room, client)
    press(room, client, 0, 3)
    assert.ok(client.player.seat, 'still seated with nothing pressed')
    press(room, client, keys)
    assert.equal(client.player.seat, undefined, `${keys}: up`)
    assert.deepEqual(client.player.position, middle(x, y), `${keys}: onto (${x}, ${y})`)
  }
})

test('stood up, the player is held still for a moment (RISE_TICKS) before they walk on', () => {
  const { room, client } = arena('SIT10')
  sit(room, client)
  press(room, client, KEY_RIGHT)
  assert.deepEqual(client.player.position, middle(3, 0), 'up, beside the chair')
  press(room, client, KEY_RIGHT, RISE_TICKS)
  assert.deepEqual(client.player.position, middle(3, 0), 'still, the key held')
  press(room, client, KEY_RIGHT)
  assert.ok(client.player.position.x > middle(3, 0).x, 'then walking')
  // The page the same.
  const local = new LocalPlayer({ seatAt: (id) => (id === CHAIR ? { x: 2, y: 0 } : undefined), canLand: () => true })
  local.place(middle(2, 0))
  local.reconcile(middle(2, 0), local.lastInput, undefined, undefined, { id: CHAIR, held: 0 })
  local.step(KEY_RIGHT)
  for (let i = 0; i < RISE_TICKS; i++) local.step(KEY_RIGHT)
  assert.deepEqual(local.position, middle(3, 0), 'the page holds them still as long')
  local.step(KEY_RIGHT)
  assert.ok(local.position.x > middle(3, 0).x)
  // The server's word two ticks before the end of it: played on from there, they land where the page had them.
  const before = { ...local.position }
  local.reconcile(middle(3, 0), local.lastInput - 3, undefined, undefined, undefined, 2)
  assert.deepEqual(local.position, before)
})

test('a key held down since before sitting does not stand them up; let go and pressed again, it does', () => {
  const { room, client } = arena('SIT4')
  press(room, client, KEY_UP, 2)
  client.command({ k: 'use', id: CHAIR, slot: -1 })
  run(room, [client], 3)
  press(room, client, KEY_UP, 5)
  assert.ok(client.player.seat, 'still seated, the key held all along')
  assert.deepEqual(client.player.position, middle(2, 0))
  press(room, client, 0)
  press(room, client, KEY_UP)
  assert.equal(client.player.seat, undefined)
  assert.deepEqual(client.player.position, middle(2, -1))
})

test('the way out blocked, they stay seated; another way works', () => {
  const { room, client } = arena('SIT5')
  room.world.addEntity(createEntity(70_001, 'chest', 3, 0, 0))
  sit(room, client)
  press(room, client, KEY_RIGHT, 3)
  assert.ok(client.player.seat, 'still seated: a chest is in the way')
  assert.deepEqual(client.player.position, middle(2, 0))
  press(room, client, 0)
  press(room, client, KEY_LEFT)
  assert.equal(client.player.seat, undefined)
  assert.deepEqual(client.player.position, middle(1, 0))
})

test("an attack's step forward does not move a seated player off the chair", () => {
  const { room, client } = arena('SIT6')
  sit(room, client)
  press(room, client, withPush(0, 0, 3 * 9))
  assert.ok(client.player.seat)
  assert.deepEqual(client.player.position, middle(2, 0))
})

test('a knockback stands a seated player up and knocks them off', () => {
  const { room, client } = arena('SIT7')
  sit(room, client)
  // Hit from the west: knocked east.
  room.testing.hurtPlayer(client.player.id, 5, middle(1, 0), SUB)
  run(room, [client], 10)
  assert.equal(client.player.seat, undefined)
  assert.ok(client.player.position.x > middle(2, 0).x + SUB / 2, `knocked off to the east (${client.player.position.x - middle(2, 0).x})`)
})

test('the chair gone, the player stands where it was, and nobody is told they sit', () => {
  const { room, clients } = arena('SIT8', ['Sitter', 'Watcher'])
  const [client, other] = clients
  sit(room, client)
  room.world.removeEntity(CHAIR)
  run(room, clients, 2)
  assert.equal(client.player.seat, undefined)
  assert.deepEqual(client.player.position, middle(2, 0))
  assert.equal(other.seats, undefined)
})

test('a player who leaves seated comes back standing, beside the chair', () => {
  const { room, client } = arena('SIT9')
  sit(room, client)
  room.leave(client.player)
  run(room, [], 2)
  const back = new TestClient(room, 'Sitter')
  run(room, [back], 3)
  assert.equal(back.player.seat, undefined)
  press(room, back, 0)
  assert.ok(!overlapsSolid(back.player.position, room.testing.solid), 'not stuck in the chair')
})

test('the page stands its player up where the server does, from the seat the server says they are in', () => {
  const local = new LocalPlayer({ seatAt: (id) => (id === CHAIR ? { x: 2, y: 0 } : undefined), canLand: () => true })
  local.place(middle(2, 0))
  local.reconcile(middle(2, 0), local.lastInput, undefined, undefined, { id: CHAIR, held: KEY_RIGHT })
  local.step(KEY_RIGHT)
  assert.deepEqual(local.position, middle(2, 0), 'held since before sitting: still seated')
  local.step(0)
  local.step(KEY_RIGHT)
  assert.deepEqual(local.position, middle(3, 0), 'pressed again: up, onto the tile to the right')
  assert.equal(local.seat, undefined)
  // The server, a tick behind, still has them seated: played again on top, they stand up the same.
  local.reconcile(middle(2, 0), local.lastInput - 2, undefined, undefined, { id: CHAIR, held: KEY_RIGHT })
  assert.deepEqual(local.position, middle(3, 0))
})
