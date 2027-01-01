import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { LocalPlayer } from '../app/client/src/net/local-player.ts'
import { RequestMessageSchema } from '@factory/shared/protocol-schemas'
import {
  CHUNK_SIZE,
  chunkOfTile,
  countOf,
  createEntity,
  EAST,
  entityToState,
  fromBoat,
  itemId,
  KEY_RIGHT,
  PLAYER_SPAWN,
  ReliableReceiver,
  ReliableSender,
  SOUTH,
  stepPlayer,
  SUB,
  TPS,
  WEST,
  withPush,
  type ChestEntity,
} from '@factory/shared'

// Any two kinds of item.
const STONE = itemId('stone')
const LOG = itemId('oak-log')
import { differingChunks, run, TestClient } from './helpers.ts'

// A random number generator with a seed, so a failing run can be run again.
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

// The factory's tests build near the spawn with no plants in the way (the world grows none in these rooms).
// The factory's tests build a few chunks out from the spawn: a big, round forest keeps it all on land.
const FACTORY = { plants: false, terrain: { radius: 160 } } as const

// No item puts a belt or an extractor down yet: they are built out of nothing, which item spawning lets a player do (as
// `give`). The host (the first player in) turns it on.
function letBuild(host: TestClient): void {
  host.command({ k: 'items', on: true })
}

// A chest put down from the player's things, as a player puts one down (one more in their slot for each, since the
// commands run later, together).
function placeChest(client: TestClient, x: number, y: number): void {
  const chest = itemId('chest')
  const slot = client.player.inventory.slots[1]
  client.player.inventory.slots[1] = { item: chest, count: (slot.item === chest ? slot.count : 0) + 1 }
  client.command({ k: 'place', x, y, slot: 1 })
}

// The start of a production line: the player is given some stone and puts it into a chest there, where an extractor
// pulls it out.
function stockedChest(client: TestClient, x: number, y: number, count: number): void {
  client.player.inventory.slots[0] = { item: STONE, count }
  placeChest(client, x, y)
}

test('an attack is made just after the input it was made at is played, before any later one (the step forward it takes), however the inputs have queued up', () => {
  const room = new GameRoom('ORDER', 7, { plants: false })
  const client = new TestClient(room, 'Fighter')
  run(room, [client], 3)
  client.player.inventory.slots[0] = { item: itemId('wood-spear'), count: 1 }
  // Where the server had the player as each attack was made.
  const madeAt: number[] = []
  room.testing.onCommand = (command) => {
    if (command.k === 'attack') madeAt.push(client.player.input.lastPlayed)
  }
  // A burst of inputs all at once (walking, then an attack's step forward): played two a tick to catch up. The attack
  // was made after the second.
  const first = client.player.input.lastPlayed + 1
  const inputs: Array<[number, number]> = [
    [first, KEY_RIGHT],
    [first + 1, KEY_RIGHT],
    [first + 2, KEY_RIGHT],
  ]
  for (let i = 0; i < 3; i++) inputs.push([first + 3 + i, withPush(0, 0, SUB / 5)])
  room.receiveInputs(client.player, inputs)
  client.command({ k: 'attack', slot: 0, x: client.player.position.x + SUB, y: client.player.position.y, at: first + 1 }, room.tick)
  run(room, [client], 8)
  assert.deepEqual(madeAt, [first + 1], 'made just after its input, before the next')
  // One made at an input that never comes is made anyway, a little late.
  client.player.attackReadyAt = 0
  client.command({ k: 'attack', slot: 0, x: client.player.position.x + SUB, y: client.player.position.y, at: first + 999 }, room.tick)
  run(room, [client], TPS)
  assert.equal(madeAt.length, 2, 'not held for ever')
})

test('the reliable stream hands messages on in order, once, whatever the wire does', () => {
  const random = seeded(7)
  const wire: Array<{ s: number; n: number }> = []
  const sender = new ReliableSender<{ n: number }>((message) => wire.push(message), { resendMs: 0 })
  const receiver = new ReliableReceiver<{ n: number }>()
  const got: number[] = []
  for (let n = 1; n <= 200; n++) sender.send({ n })
  for (let round = 0; round < 200 && got.length < 200; round++) {
    const batch = wire.splice(0).sort(() => random() - 0.5)
    for (const message of batch) {
      if (random() < 0.3) continue
      for (const ready of receiver.receive(message)) got.push(ready.n)
    }
    sender.acknowledge(receiver.acknowledged)
    sender.resend(Number.POSITIVE_INFINITY)
  }
  assert.deepEqual(
    got,
    Array.from({ length: 200 }, (_, i) => i + 1),
  )
})

test('a client building a production line sees the same factory as the server', () => {
  const room = new GameRoom('TEST01', 99, FACTORY)
  const client = new TestClient(room, 'Ada')
  run(room, [client], 2)
  // (Beside the line, in reach of all of it.)
  client.player.position = { x: 3 * SUB + SUB / 2, y: 2 * SUB + SUB / 2 }
  letBuild(client)
  stockedChest(client, 2, 0, 6)
  client.command({ k: 'build', x: 3, y: 0, kind: 'extractor', dir: EAST })
  client.command({ k: 'build', x: 4, y: 0, kind: 'belt', dir: EAST })
  placeChest(client, 5, 0)
  run(room, [client], 5)
  const source = room.world.entityAt(2, 0)!
  client.command({ k: 'put', id: source.id, item: STONE, max: 6 })
  run(room, [client], 200)
  assert.equal(client.results.filter((result) => result.ok).length, 6)
  assert.deepEqual(differingChunks(room, client), [])
  assert.equal(countOf((room.world.entityAt(5, 0) as ChestEntity).inv, STONE), 6, 'all six went down the line')
  assert.equal(client.desyncReports, 0)
})

test('a client that simulates one side of a chunk edge gets the link results and stays in step', () => {
  const seed = 5
  const room = new GameRoom('TEST02', seed, FACTORY)
  const builder = new TestClient(room, 'Builder')
  run(room, [builder], 2)
  // A loop of belts over a chunk edge. A second player at the spawn simulates the chunks up to two away from it
  // (tiles -64 to 95), so this edge, at x = 96, is the edge of what it simulates: it sees only half the loop.
  const edge = CHUNK_SIZE * 3
  // Walk the builder out to the edge (the server checks reach).
  for (let i = 0; i < 1_000 && builder.player.position.x < edge * SUB; i++) {
    room.receiveInputs(builder.player, [[i + 1, KEY_RIGHT]])
    run(room, [builder], 1)
  }
  const y = 0
  letBuild(builder)
  for (let x = edge - 3; x <= edge + 2; x++) builder.command({ k: 'build', x, y, kind: 'belt', dir: EAST })
  builder.command({ k: 'build', x: edge + 3, y, kind: 'belt', dir: SOUTH })
  builder.command({ k: 'build', x: edge + 3, y: y + 1, kind: 'belt', dir: WEST })
  for (let x = edge + 2; x >= edge - 3; x--) builder.command({ k: 'build', x, y: y + 1, kind: 'belt', dir: WEST })
  placeChest(builder, edge - 4, y + 1)
  run(room, [builder], 10)
  assert.ok(
    builder.results.every((result) => result.ok),
    JSON.stringify(builder.results.filter((result) => !result.ok)),
  )
  // Fill the loop's start with items straight on the server, as if something had put them there.
  const start = room.world.entityAt(edge - 3, y)
  assert.ok(start && start.kind === 'belt')
  start.lane.push({ item: STONE, pos: 0, prev: 0 })
  // That change was made behind the log's back, so the builder is sent the chunk again.
  room.resendChunk(builder.player, chunkOfTile(edge - 3, y))
  const watcher = new TestClient(room, 'Watcher')
  assert.ok(watcher.player.page.chunks.has(chunkOfTile(edge - 1, y)) && !watcher.player.page.chunks.has(chunkOfTile(edge, y)))
  const clients = [builder, watcher]
  run(room, clients, 400)
  for (const client of clients) assert.deepEqual(differingChunks(room, client), [], `${client.player.name} is in step`)
  assert.equal(watcher.desyncReports, 0)
  // The item went out over the edge and came back: the watcher was told both crossings, and the builder, which
  // simulates both sides, was told neither.
  assert.equal(watcher.linkResults, 2)
  assert.equal(builder.linkResults, 0)
  const chest = watcher.mirror.world.entityAt(edge - 4, y + 1) as ChestEntity
  assert.equal(countOf(chest.inv, STONE), 1, 'the item reached the chest in the copy of the watcher')
})

test('the factory stays in step over a lossy, shuffling wire', () => {
  const seed = 3
  const random = seeded(11)
  const room = new GameRoom('TEST03', seed, FACTORY)
  const client = new TestClient(room, 'Lossy', { loss: 0.25, shuffle: true, random })
  run(room, [client], 5)
  // (Beside the line, in reach of all of it.)
  client.player.position = { x: 5 * SUB + SUB / 2, y: 2 * SUB + SUB / 2 }
  letBuild(client)
  stockedChest(client, 2, 0, 20)
  client.command({ k: 'build', x: 3, y: 0, kind: 'extractor', dir: EAST })
  for (let x = 4; x < 8; x++) client.command({ k: 'build', x, y: 0, kind: 'belt', dir: EAST })
  placeChest(client, 8, 0)
  run(room, [client], 60)
  client.command({ k: 'put', id: room.world.entityAt(2, 0)!.id, item: STONE, max: 20 })
  run(room, [client], 600)
  assert.equal(client.results.filter((result) => result.ok).length, 9, 'every command went through')
  assert.ok(client.mirror.simTick > room.tick - 30, `the client kept up (${client.mirror.simTick} of ${room.tick})`)
  assert.deepEqual(differingChunks(room, client), [])
  assert.equal(client.desyncReports, 0)
})

test('take and put move items between a chest and the player, clamped to what there is', () => {
  const room = new GameRoom('TEST04', 1, FACTORY)
  const client = new TestClient(room, 'Hands')
  run(room, [client], 2)
  placeChest(client, 2, 0)
  run(room, [client], 5)
  const chest = room.world.entityAt(2, 0) as ChestEntity
  // Give the chest some stone, behind the log's back (so its chunk is sent again).
  chest.inv.slots[0] = { item: STONE, count: 30 }
  room.resendChunk(client.player, chunkOfTile(2, 0))
  run(room, [client], 5)
  client.command({ k: 'take', id: chest.id, item: STONE, max: 50 })
  run(room, [client], 5)
  const take = client.results.at(-1)!
  assert.equal(take.ok, true)
  assert.equal(take.moved, 30)
  assert.equal(countOf(client.inventory!, STONE), 30)
  client.command({ k: 'put', id: chest.id, item: STONE, max: 10 })
  run(room, [client], 5)
  assert.equal(client.results.at(-1)!.moved, 10)
  assert.equal(countOf((client.mirror.world.entity(chest.id) as ChestEntity).inv, STONE), 10)
  assert.equal(countOf(client.inventory!, STONE), 20)
  assert.deepEqual(differingChunks(room, client), [])
})

test('a client whose copy goes wrong reports it and is sent the chunk again', () => {
  const room = new GameRoom('TEST05', 1, FACTORY)
  const client = new TestClient(room, 'Drift')
  run(room, [client], 2)
  placeChest(client, 1, 1)
  run(room, [client], 5)
  const local = client.mirror.world.entityAt(1, 1) as ChestEntity
  local.inv.slots[0] = { item: LOG, count: 5 }
  run(room, [client], 70)
  assert.equal(client.desyncReports, 1)
  assert.deepEqual(differingChunks(room, client), [])
  assert.equal(countOf((client.mirror.world.entityAt(1, 1) as ChestEntity).inv, LOG), 0)
})

test('replaying unanswered inputs on the server position lands where the prediction was', () => {
  const local = new LocalPlayer()
  const server = { ...PLAYER_SPAWN }
  const inputs: Array<[number, number]> = []
  for (let i = 0; i < 10; i++) inputs.push(...local.step(KEY_RIGHT).slice(-1))
  // The server has played the first six.
  let position = server
  for (const [, keys] of inputs.slice(0, 6)) position = stepPlayer(position, keys)
  const predicted = { ...local.position }
  local.reconcile(position, 6)
  assert.deepEqual(local.position, predicted)
})

test('aboard a moving boat, the boat moving on is not taken for a correction: only where the player stands on its deck is eased', () => {
  const pose = { kind: 'raft' as const, x: 10 * SUB, y: 10 * SUB, angle: 0.3 }
  const local = new LocalPlayer({ boats: () => [{ id: 1, pose: { ...pose } }] })
  local.place(fromBoat(pose, { x: 0, y: 0 }), { boat: 1, x: 0, y: 0 })
  for (let tick = 0; tick < 30; tick++) {
    pose.x += 20
    pose.angle += 0.01
    local.follow()
    local.step(0)
    // The server agrees: they stand where they stood on it.
    local.reconcile(fromBoat(pose, { x: 0, y: 0 }), local.lastInput, { aboard: { boat: 1, x: 0, y: 0 } })
    assert.deepEqual(local.smoothing(performance.now()), { x: 0, y: 0 }, `tick ${tick}: nothing to ease`)
  }
  // Put right on its deck: that is eased.
  local.reconcile(fromBoat(pose, { x: 60, y: 0 }), local.lastInput, { aboard: { boat: 1, x: 60, y: 0 } })
  const eased = local.smoothing(performance.now())
  assert.ok(Math.abs(Math.hypot(eased.x, eased.y) - 60) < 2, `eased from where it was drawn (${Math.hypot(eased.x, eased.y).toFixed(1)})`)
})

test('the server reads a command naming an item only if it is an item in the game (or 0, every kind, where a command means that)', () => {
  const reads = (command: unknown): boolean => RequestMessageSchema.safeParse({ s: 1, r: { k: 'cmd', tick: 0, c: command } }).success
  assert.equal(reads({ k: 'put', id: 1, item: STONE, max: 1 }), true)
  assert.equal(reads({ k: 'take', id: 1, item: 0, max: 1 }), true, 'every kind')
  // An unknown number would throw where the command looks the item up, taking the whole tick down with it.
  assert.equal(reads({ k: 'put', id: 1, item: 99_999, max: 1 }), false)
  assert.equal(reads({ k: 'take', id: 1, item: 999, max: 1 }), false)
  assert.equal(reads({ k: 'give', item: 0, count: 1 }), false, 'nothing is no item to give')
  assert.equal(reads({ k: 'give', item: LOG, count: 1 }), true)
})

test('a building taken away takes its belts’ links with it, for the pages that only simulate the other end too', () => {
  const room = new GameRoom('TEST07', 5, FACTORY)
  const builder = new TestClient(room, 'Builder')
  run(room, [builder], 2)
  // Over the edge of what a player at the spawn simulates (see the test of a loop of belts over it).
  const edge = CHUNK_SIZE * 3
  builder.player.position = { x: edge * SUB, y: -2 * SUB }
  letBuild(builder)
  placeChest(builder, edge, 0)
  run(room, [builder], 2)
  builder.command({ k: 'build', x: edge - 1, y: 0, kind: 'belt', dir: EAST })
  run(room, [builder], 5)
  const watcher = new TestClient(room, 'Watcher')
  run(room, [builder, watcher], 5)
  assert.equal(watcher.mirror.world.linkIds.length, 1, 'the watcher has the link over the edge')
  builder.player.inventory.slots[2] = { item: itemId('building-hammer'), count: 1 }
  for (let i = 0; i < 40 && room.world.entityAt(edge, 0); i++) {
    builder.command({ k: 'hammer', x: edge, y: 0, slot: 2 })
    run(room, [builder, watcher], 2)
  }
  assert.equal(room.world.linkIds.length, 0)
  assert.equal(watcher.mirror.world.linkIds.length, 0, 'and is told it has gone')
  for (const client of [builder, watcher]) assert.deepEqual(differingChunks(room, client), [])
})

test('only the factory’s buildings are taken away without the building hammer, and only while item spawning is on', () => {
  const room = new GameRoom('TEST08', 1, FACTORY)
  const host = new TestClient(room, 'Host')
  run(room, [host], 2)
  letBuild(host)
  host.command({ k: 'build', x: 2, y: 0, kind: 'belt', dir: EAST })
  room.testing.logWorldEvent({ t: 'add', entity: entityToState(createEntity(900, 'altar', 0, 2, 0)) })
  run(room, [host], 5)
  host.command({ k: 'remove', id: 900 })
  run(room, [host], 2)
  assert.equal(host.results.at(-1)?.why, 'needsHammer')
  assert.ok(room.world.entity(900), 'the altar stands')
  const belt = room.world.entityAt(2, 0)!.id
  host.command({ k: 'items', on: false })
  host.command({ k: 'remove', id: belt })
  run(room, [host], 2)
  assert.equal(host.results.at(-1)?.why, 'noSpawning')
  host.command({ k: 'items', on: true })
  host.command({ k: 'remove', id: belt })
  run(room, [host], 2)
  assert.equal(room.world.entity(belt), undefined)
})

test("the factory's buildings are only built out of nothing while item spawning is on", () => {
  const room = new GameRoom('TEST06', 1, FACTORY)
  const host = new TestClient(room, 'Host')
  run(room, [host], 2)
  host.command({ k: 'build', x: 2, y: 0, kind: 'belt', dir: EAST })
  run(room, [host], 5)
  assert.deepEqual(
    host.results.map((result) => result.why),
    ['noSpawning'],
  )
  assert.equal(room.world.entityAt(2, 0), undefined)
  letBuild(host)
  host.command({ k: 'build', x: 2, y: 0, kind: 'belt', dir: EAST })
  run(room, [host], 5)
  assert.equal(room.world.entityAt(2, 0)?.kind, 'belt')
})
