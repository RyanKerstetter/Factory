import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  boatOf,
  isDeepSeaAt,
  itemId,
  KEY_LEFT,
  NEW_SAILING,
  offTheWind,
  RAFT_TOP_SPEED,
  sailForces,
  SAILING,
  sailTick,
  setSail,
  STATION_RECIPES,
  TILES_A_SECOND,
  tileMiddle,
  TPS,
  windAt,
  type BoatMotion,
  type Sailing,
  type SailPart,
  type Wind,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

const { least, most } = SAILING.wind
const MIDDLING: Wind = { angle: 0.7, speed: (least + most) / 2 }
const turn = (degrees: number): number => (degrees * Math.PI) / 180

// How fast a boat goes along its own length (tiles a second).
const ahead = (boat: BoatMotion): number => (boat.vx * Math.cos(boat.angle) + boat.vy * Math.sin(boat.angle)) * TILES_A_SECOND

// A boat held on a course so far off the wind (degrees from straight into it), its boom let out so far (degrees) and so
// much of its sail up, until it goes no faster.
function settled(off: number, wind: Wind, boom: number, sail = 1): { boat: BoatMotion; sailing: Sailing } {
  const boat = { angle: wind.angle + Math.PI + turn(off), vx: 0, vy: 0, spin: 0 }
  const sailing = { ...NEW_SAILING }
  setSail(sailing, 'halyard', sail)
  setSail(sailing, 'boom', turn(boom))
  for (let t = 0; t < 30 * TPS; t++) {
    boat.spin = 0
    sailTick(boat, sailing, wind)
  }
  return { boat, sailing }
}
const speedAt = (off: number, boom: number, wind = MIDDLING, sail = 1): number => ahead(settled(off, wind, boom, sail).boat)
// The boom (degrees) that goes fastest on a course.
const BOOMS = Array.from({ length: 17 }, (_, i) => i * 5)
const bestBoom = (off: number, wind = MIDDLING, sail = 1): number =>
  BOOMS.reduce((best, boom) => (speedAt(off, boom, wind, sail) > speedAt(off, best, wind, sail) ? boom : best), 0)
const bestAt = (off: number, wind = MIDDLING, sail = 1): number => speedAt(off, bestBoom(off, wind, sail), wind, sail)

test('a sailboat goes nowhere straight into the wind however it is set, fastest with it on its side, and slower running before it', () => {
  assert.ok(Math.abs(bestAt(0)) < 0.1, 'into the wind its sail only flaps')
  assert.ok(Math.abs(bestAt((SAILING.sail.noGo * 180) / Math.PI - 2)) < 0.1, 'and as near to it as the data says')
  const across = bestAt(100)
  assert.ok(across > bestAt(55) && across > bestAt(180), 'across the wind beats close to it, and running before it')
  assert.ok(bestAt(180) > 1, 'but it does run')
  for (const off of [60, 100, 150]) assert.ok(Math.abs(speedAt(off, 40) - speedAt(-off, 40)) < 0.05, 'the same on either side')
  assert.ok(bestAt(100, { ...MIDDLING, speed: most }) > across && bestAt(100, { ...MIDDLING, speed: least }) < across, 'the harder it blows, the faster')
  assert.ok(across > RAFT_TOP_SPEED * TILES_A_SECOND, 'well sailed, faster than a raft can be rowed')
})

test('the boom has to be set to the wind: let out too far or hauled in too far, it loses its speed, and each course wants its own', () => {
  const best = bestBoom(90)
  assert.ok(speedAt(90, best + 30) < bestAt(90) * 0.75, 'let out too far')
  assert.ok(speedAt(90, best - 25) < bestAt(90) * 0.75, 'hauled in too far')
  assert.ok(bestBoom(60) < best && best < bestBoom(125))
  const loose = settled(60, MIDDLING, 80)
  assert.ok(sailForces(loose.boat, loose.sailing, MIDDLING).flapping > 0.9, 'let right out, close to the wind, it only flaps')
  assert.ok(Math.abs(ahead(loose.boat)) < 0.1)
})

test('leaning over spills the wind: close to a hard one, less than all its sail goes faster', () => {
  const hard = { ...MIDDLING, speed: most }
  assert.ok(bestAt(60, hard, 0.8) > bestAt(60, hard))
  assert.ok(bestAt(60, { ...MIDDLING, speed: least }) > bestAt(60, { ...MIDDLING, speed: least }, 0.8), 'but in a light one, all of it')
})

test('its keel holds it: the wind on its side drives it ahead far more than over sideways', () => {
  const { boat } = settled(90, MIDDLING, bestBoom(90))
  const aside = (-boat.vx * Math.sin(boat.angle) + boat.vy * Math.cos(boat.angle)) * TILES_A_SECOND
  assert.ok(Math.abs(aside) < ahead(boat) * 0.25)
})

test('left to itself it comes round into the wind and stops; the rudder holds it off', () => {
  const sailed = (tiller: number): number => {
    const { boat, sailing } = settled(80, MIDDLING, bestBoom(80))
    setSail(sailing, 'tiller', tiller)
    for (let t = 0; t < 4 * TPS; t++) {
      sailTick(boat, sailing, MIDDLING)
      boat.angle += boat.spin
    }
    return offTheWind(boat.angle, MIDDLING)
  }
  assert.ok(sailed(0) < turn(76), 'towards the wind')
  assert.ok(sailed(0.4) > turn(84), 'held off it')
})

test('with way on it, it turns through the wind onto the other side; lying still, its rudder does nothing', () => {
  const { boat, sailing } = settled(60, MIDDLING, bestBoom(60))
  const side = Math.sign(sailing.boom)
  setSail(sailing, 'tiller', -1)
  let ticks = 0
  const tacked = (): boolean => Math.abs(boat.angle - (MIDDLING.angle + Math.PI) + turn(55)) < turn(3)
  for (; ticks < 10 * TPS && !tacked(); ticks++) {
    sailTick(boat, sailing, MIDDLING)
    boat.angle += boat.spin
  }
  assert.ok(tacked(), 'round onto the other side')
  setSail(sailing, 'tiller', 0)
  for (let t = 0; t < 2 * TPS; t++) sailTick(boat, sailing, MIDDLING)
  assert.equal(Math.sign(sailing.boom), -side, 'the wind has swung the boom over')
  assert.ok(ahead(boat) > 0, 'still going')
  const still = { angle: 0, vx: 0, vy: 0, spin: 0 }
  const moored = { ...NEW_SAILING, tiller: 1 }
  for (let t = 0; t < TPS; t++) sailTick(still, moored, MIDDLING)
  assert.equal(still.spin, 0)
})

test('running before the wind, the boom stays out on its side', () => {
  const { boat, sailing } = settled(178, MIDDLING, 80)
  const side = Math.sign(sailing.boom)
  boat.angle += turn(4)
  for (let t = 0; t < 5 * TPS; t++) sailTick(boat, sailing, MIDDLING)
  assert.equal(Math.sign(sailing.boom), side)
  assert.ok(sailForces(boat, sailing, MIDDLING).ahead > 0)
})

test('the wind is the same for everyone at a tick, keeps within what the data says, and turns slowly', () => {
  for (let tick = 0; tick < 60 * 60 * TPS; tick += 997) {
    const wind = windAt(11, tick)
    assert.deepEqual(wind, windAt(11, tick))
    assert.ok(wind.speed >= least && wind.speed <= most)
    const later = windAt(11, tick + 1)
    assert.ok(Math.abs(later.angle - wind.angle) < 0.01 && Math.abs(later.speed - wind.speed) < 0.05)
  }
})

// A room with a sailboat far out on the deep sea, across the wind, and a player aboard it.
function atSea(name: string): { room: GameRoom; client: TestClient; boat: ReturnType<GameRoom['boats']['add']>; hold: (keys: number, ticks: number) => void } {
  const room = new GameRoom(name, 11, { wildAnimals: false, plants: false, terrain: { radius: 110 } })
  const client = new TestClient(room, 'Sailor')
  run(room, [client], 5)
  const at = tileMiddle(room.terrain.reach.right + 200, 0)
  assert.ok(isDeepSeaAt(room.terrain, room.terrain.reach.right + 200, 0))
  const boat = room.boats.add({ kind: 'sailboat', ...at, angle: windAt(room.terrain.seed, room.tick).angle + Math.PI / 2 })
  client.player.aboard = { boat: boat.id, x: 0, y: 0 }
  client.player.position = { ...at }
  let seq = 0
  const hold = (keys: number, ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      room.receiveInputs(client.player, [[++seq, keys]])
      run(room, [client], 1)
    }
  }
  return { room, client, boat, hold }
}

test('worked by hand from anywhere aboard, while walking about: each part stays as it was left, and off it goes, in the deep sea too', () => {
  const { room, client, boat, hold } = atSea('HANDS')
  const set = (part: SailPart, to: number): void => void client.command({ k: 'sail', boat: boat.id, part, to: Math.round(to * 1000) })
  set('halyard', 1)
  set('boom', turn(40))
  hold(0, 15 * TPS)
  assert.equal(boat.sailing!.set, 1)
  assert.ok(Math.abs(Math.abs(boat.sailing!.boom) - turn(40)) < 0.01, 'the boom is out as far as it was let')
  assert.ok(ahead(boat) > RAFT_TOP_SPEED * TILES_A_SECOND * 0.5, `under way (${ahead(boat).toFixed(1)} tiles a second)`)
  const { x, y } = client.player.aboard!
  const { angle } = boat
  set('tiller', 1)
  hold(KEY_LEFT, 10)
  hold(0, TPS)
  assert.notDeepEqual({ x: client.player.aboard!.x, y: client.player.aboard!.y }, { x, y }, 'they walk about as they sail')
  assert.ok(boat.angle > angle, 'the rudder turns it')
  assert.equal(boat.sailing!.rudder, 1, 'and stays where it was put')
  // Off it (somewhere else at once): the sail comes down, and it drifts to a stop.
  client.player.aboard = undefined
  client.player.position = tileMiddle(0, 0)
  run(room, [client], 30 * TPS)
  assert.equal(boat.sailing!.set, 0)
  assert.ok(Math.abs(ahead(boat)) < 0.1)
})

test('anyone aboard works it, each a part of it, and nobody ashore', () => {
  const { room, client, boat } = atSea('CREW')
  const mate = new TestClient(room, 'Mate')
  run(room, [client, mate], 2)
  mate.command({ k: 'sail', boat: boat.id, part: 'tiller', to: 500 })
  run(room, [client, mate], 2)
  const refused = mate.results.at(-1)
  assert.equal(refused?.ok === false && refused.why, 'notAboard')
  assert.equal(boat.sailing!.tiller, 0)
  mate.player.aboard = { boat: boat.id, x: 0, y: 0 }
  mate.command({ k: 'sail', boat: boat.id, part: 'tiller', to: 500 })
  client.command({ k: 'sail', boat: boat.id, part: 'halyard', to: 700 })
  run(room, [client, mate], 2)
  assert.deepEqual([boat.sailing!.tiller, boat.sailing!.sail], [0.5, 0.7])
})

test('an oar gets it going and turns it, but slows it down no more than the water does', () => {
  const { room, client, boat } = atSea('OAR')
  boat.angle = 0
  room.boats.row(boat.id, client.player.position, 0)
  assert.ok(ahead(boat) > 0)
  room.boats.row(boat.id, { x: boat.x - 300, y: boat.y }, Math.PI / 2)
  assert.notEqual(boat.spin, 0, 'pulled across at the stern, it turns')
  boat.vx = (SAILING.oar.topSpeed * 2) / TILES_A_SECOND
  boat.vy = 0
  const before = ahead(boat)
  room.boats.row(boat.id, client.player.position, 0)
  assert.ok(ahead(boat) >= before - 1e-9)
})

test('a sailboat is made, put down turned as asked, and saved as what it is', () => {
  assert.equal(boatOf(itemId('sailboat')), 'sailboat')
  assert.ok(STATION_RECIPES['palm-workbench'].some((recipe) => recipe.output === itemId('sailboat')))
  const { room, client } = atSea('DOWN')
  client.player.inventory.slots[0] = { item: itemId('sailboat'), count: 1 }
  const at = { x: client.player.position.x, y: client.player.position.y + 1000 }
  client.command({ k: 'place', x: Math.floor(at.x / 256), y: Math.floor(at.y / 256), slot: 0, at, dir: 2 })
  run(room, [client], 2)
  const boat = room.boats.list().at(-1)!
  assert.equal(boat.kind, 'sailboat')
  assert.ok(offTheWind(boat.angle, { angle: 0, speed: 1 }) < 0.001, 'turned about, its bow to the west')
  assert.equal(boat.leader, client.player.id)
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(room.exportSave())), { wildAnimals: false })
  assert.deepEqual(
    loaded.boats.list().map(({ id, kind }) => ({ id, kind })),
    room.boats.list().map(({ id, kind }) => ({ id, kind })),
  )
})
