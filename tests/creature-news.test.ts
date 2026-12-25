import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom, isAnimal } from '@factory/room'
import { RemotePlayers } from '../apps/client/src/net/remote-players.ts'
import { animalDef, infoChange, tileMiddle, withChange, type AnimalInfo, type StateMessage } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// What the pages are told of the creatures near them (see CreatureNews in the room's chunk-sync.ts): a
// creature's info whole when it comes near and then only what changes of it, and where it is in full only while it
// moves (else only its ID).

// A random number generator with a seed, so a failing run can be run again.
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

test('what changes of an info is its changed fields, null for one it no longer has, and made into it again gives the new info', () => {
  const before: AnimalInfo = {
    id: 7,
    kind: 'wolf',
    sex: 'f',
    stats: [1, 2],
    growth: 40,
    hp: 10,
    maxHp: 70,
    hunger: 3,
    fed: false,
    leader: 0,
    milk: 0,
    doing: 'standing',
    angry: true,
  }
  const after: AnimalInfo = { ...before, stats: [1, 3], hunger: 4, doing: 'walking', act: { k: 'windup', angle: 1.5, ticks: 9, at: 100 } }
  delete after.angry
  const change = infoChange(before, after)
  assert.deepEqual(change, { stats: [1, 3], hunger: 4, doing: 'walking', act: { k: 'windup', angle: 1.5, ticks: 9, at: 100 }, angry: null })
  const made = withChange(before, change!)
  assert.deepEqual(made, after)
  assert.notEqual(made, before, 'a new info, the one before left as it was')
  assert.equal(before.angry, true)
  assert.equal(infoChange(after, { ...after, stats: [1, 3] }), undefined, 'nothing changed')
})

test('a creature sent as only its ID is drawn where it was last sent, one never sent in full is not drawn, and one left out is gone', () => {
  const tracks = new RemotePlayers()
  tracks.update(10, [[1, 100, 200], 2], -1)
  assert.deepEqual(
    tracks.positionsAt(10).map(({ id, x, y }) => [id, x, y]),
    [[1, 100, 200]],
  )
  tracks.update(11, [1, [2, 50, 60]], -1)
  tracks.update(12, [[1, 120, 200], 2], -1)
  assert.deepEqual(
    tracks.positionsAt(11.5).map(({ id, x, y }) => [id, x, y]),
    [
      [1, 110, 200],
      [2, 50, 60],
    ],
  )
  tracks.update(13, [2], -1)
  assert.deepEqual(
    tracks.positionsAt(13).map(({ id }) => id),
    [2],
  )
})

test('over a lossy, shuffling network, a page knows every animal near it as the server has it, told whole once and then only what changes', () => {
  const room = new GameRoom('NEWS', 11)
  const wire = { loss: 0.2, shuffle: true, random: seeded(5) }
  const client = new TestClient(room, 'Watcher', wire)
  const kinds = new Map<string, number>()
  const transport = client.player.page.transport as { sendLog: (message: Parameters<typeof client.player.page.transport.sendLog>[0]) => void }
  const send = transport.sendLog
  transport.sendLog = (message) => {
    for (const event of message.events) kinds.set(event.k, (kinds.get(event.k) ?? 0) + 1)
    send(message)
  }
  // The player walks about the forest, so animals come near and go.
  let seq = 1
  for (let i = 0; i < 600; i++) {
    room.receiveInputs(client.player, [[seq++, i % 200 < 100 ? 8 : 4]])
    run(room, [client], 1)
  }
  wire.loss = 0
  run(room, [client], 20)
  const near = room.mobs.inChunks(client.player.page.chunks).filter(isAnimal)
  assert.ok(near.length > 5, `animals near: ${near.length}`)
  assert.deepEqual(
    [...client.animals.keys()].sort((a, b) => a - b),
    near.map((animal) => animal.id),
  )
  for (const animal of near) assert.deepEqual(client.animals.get(animal.id), JSON.parse(JSON.stringify(room.mobs.animals.info(animal))), `animal ${animal.id}`)
  assert.ok((kinds.get('mobChange') ?? 0) > (kinds.get('mob') ?? 0), `changes ${kinds.get('mobChange')}, whole ${kinds.get('mob')}`)
})

test('where each creature near a page is goes to it within a unit or two every tick, in full only while it moves', () => {
  const room = new GameRoom('SIGHT', 11, { plants: false, animals: true, wildAnimals: false })
  const client = new TestClient(room, 'Farmer')
  // A crowded pen's worth of cows, pushing and shoving, and a few wandering.
  for (let i = 0; i < 40; i++)
    room.mobs.animals.spawn(animalDef('cow'), tileMiddle(-4 + (i % 8), 3 + Math.floor(i / 8)).x, tileMiddle(0, 3 + Math.floor(i / 8)).y)
  const drawn = new Map<number, { x: number; y: number }>()
  let full = 0
  let bare = 0
  let worst = 0
  const transport = client.player.page.transport as { sendState: (message: StateMessage) => void }
  const send = transport.sendState
  transport.sendState = (message) => {
    const sightings = message.mobs ?? []
    for (const sighting of sightings) {
      if (typeof sighting === 'number') {
        bare++
        assert.ok(drawn.has(sighting), `animal ${sighting} sent as only its ID before its position`)
        continue
      }
      full++
      drawn.set(sighting[0], { x: sighting[1], y: sighting[2] })
    }
    const near = room.mobs.inChunks(client.player.page.chunks)
    assert.deepEqual(
      sightings.map((sighting) => (typeof sighting === 'number' ? sighting : sighting[0])),
      near.map((animal) => animal.id),
    )
    for (const animal of near) {
      const at = drawn.get(animal.id)!
      worst = Math.max(worst, Math.abs(at.x - animal.x), Math.abs(at.y - animal.y))
    }
    send(message)
  }
  run(room, [client], 900)
  assert.ok(worst <= 2, `drawn up to ${worst} units from where it is`)
  assert.ok(full > 0 && bare > 0, `${full} in full, ${bare} as only an ID`)
})

test('a creature standing still is sent as only its ID, but for a few ticks after it stops and once a second', () => {
  const room = new GameRoom('STILL', 11, { plants: false, animals: true, wildAnimals: false })
  const client = new TestClient(room, 'Watcher')
  // Cows well apart, stunned for good: none of them moves.
  const cows = Array.from({ length: 6 }, (_, i) => room.mobs.animals.spawn(animalDef('cow'), tileMiddle(-6 + i * 3, 4).x, tileMiddle(0, 4).y))
  for (const cow of cows) cow.stunnedUntil = Number.POSITIVE_INFINITY
  let full = 0
  let bare = 0
  const transport = client.player.page.transport as { sendState: (message: StateMessage) => void }
  const send = transport.sendState
  transport.sendState = (message) => {
    for (const sighting of message.mobs ?? []) {
      if (typeof sighting === 'number') bare++
      else full++
    }
    send(message)
  }
  run(room, [client], 300)
  // Each in full for its first 4 ticks near, then once every 30 ticks.
  assert.equal(full + bare, cows.length * 300)
  assert.ok(full <= cows.length * (4 + 300 / 30 + 1), `${full} in full, ${bare} as only an ID`)
})
