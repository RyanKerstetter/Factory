import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  attackTiming,
  glideLength,
  KEY_DOWN,
  KEY_GLIDE,
  KEY_LEFT,
  KEY_RIGHT,
  CARRY_SPEED,
  SPEED_PARTS,
  STANDING,
  stepMoving,
  stepPlayer,
  SUB,
  WALK_SPEED,
  weaponOf,
  WEAPONS,
  withPush,
  itemId,
  type IsSolid,
  type Moving,
} from '@factory/shared'
import { LocalPlayer } from '../app/client/src/net/local-player.ts'
import { run, TestClient } from './helpers.ts'

// How a player gets going, comes to a stop, and glides on through an attack (see `momentum` in data/player/movement.json,
// whose numbers these hold for).

type Going = { position: { x: number; y: number }; moving: Moving }
const START: Going = { position: { x: 0, y: 0 }, moving: STANDING }
const FULL: Moving = { x: WALK_SPEED * SPEED_PARTS, y: 0 }
// So many ticks of keys from `from`, and how far each went along x.
function play(from: Going, keys: number, ticks: number, solid?: IsSolid): Going & { steps: number[] } {
  const steps: number[] = []
  let at = from
  for (let i = 0; i < ticks; i++) {
    const next = stepMoving(at.position, at.moving, keys, solid)
    steps.push(next.position.x - at.position.x)
    at = next
  }
  return { ...at, steps }
}

test('a player gets up to a walk quickly, never past it, and slows to a stop once the keys are let go', () => {
  const going = play(START, KEY_RIGHT, 30)
  assert.equal(going.steps.at(-1), WALK_SPEED, 'at a walk')
  going.steps.forEach((step, i) => assert.ok(step <= WALK_SPEED && (i === 0 || step >= going.steps[i - 1]), `step ${i}`))
  assert.ok(going.steps.indexOf(WALK_SPEED) < 8, 'within a quarter of a second')
  const stopping = play(going, 0, 30)
  assert.deepEqual(stopping.moving, STANDING)
  assert.ok(stopping.steps.indexOf(0) >= 0 && stopping.steps.indexOf(0) < 10, 'soon stopped')
  stopping.steps.forEach((step, i) => assert.ok(step >= 0 && (i === 0 || step <= stopping.steps[i - 1]), `slowing, step ${i}`))
})

test('attacking, a player glides on, further than they stop in walking; one going somewhere is sent on that way', () => {
  const walking: Going = { ...START, moving: FULL }
  const glide = play(walking, KEY_GLIDE, 60)
  assert.deepEqual(glide.moving, STANDING)
  assert.ok(glide.position.x > play(walking, 0, 60).position.x)
  // From standing, with a way to go: off at once, then to a stop.
  const sent = stepMoving(START.position, STANDING, KEY_GLIDE | KEY_RIGHT)
  assert.ok(sent.position.x > 0 && sent.moving.x > 0)
  const on = play(sent, KEY_GLIDE, 60)
  assert.ok(on.position.x > 0 && Math.abs(on.position.x - glideLength(sent.moving)) < SUB / 4, 'about as far as it says')
  // Its own way, whichever way they were going; and no faster than a push at walking pace sends them.
  const turned = stepMoving(START.position, FULL, KEY_GLIDE | KEY_DOWN)
  assert.ok(turned.moving.x === 0 && turned.moving.y > 0)
  assert.ok(stepMoving(START.position, FULL, KEY_GLIDE | KEY_RIGHT).position.x <= Math.max(WALK_SPEED, CARRY_SPEED))
  // Standing still, nothing sends them anywhere.
  assert.deepEqual(stepMoving(START.position, STANDING, KEY_GLIDE), START)
})

test('a step an attack takes comes on top of the glide', () => {
  const lunge = stepMoving(START.position, FULL, withPush(KEY_GLIDE, 0, 40)).position.x
  assert.equal(lunge, stepMoving(START.position, FULL, KEY_GLIDE).position.x + stepPlayer(START.position, withPush(0, 0, 40)).x)
})

test('what is in the way takes their speed towards it, and leaves the rest', () => {
  const wall: IsSolid = (x) => x >= 1
  const diagonal = play(START, KEY_RIGHT | KEY_DOWN, 20, wall)
  assert.equal(diagonal.moving.x, 0)
  assert.ok(diagonal.moving.y > 0, 'sliding along it')
  const back = stepMoving(diagonal.position, diagonal.moving, KEY_LEFT, wall)
  assert.ok(back.position.x < diagonal.position.x, 'and away from it at once')
})

test('the page and the server have a player going alike, through starts, stops and attacks', () => {
  const room = new GameRoom('GLIDE', 11, { wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Glider')
  run(room, [client], 5)
  const local = new LocalPlayer()
  local.place(client.player.position)
  // (What the page numbers its inputs from is what the server has played.)
  const first = client.player.input.lastPlayed
  const keys = [
    KEY_RIGHT,
    KEY_RIGHT,
    KEY_RIGHT,
    KEY_RIGHT | KEY_GLIDE,
    withPush(KEY_GLIDE, 0.7, 60),
    KEY_GLIDE,
    KEY_GLIDE,
    0,
    KEY_LEFT,
    KEY_LEFT | KEY_DOWN,
    0,
    0,
  ]
  keys.forEach((held, i) => {
    local.step(held)
    room.receiveInputs(client.player, [[first + i + 1, held]])
    run(room, [client], 1)
    assert.deepEqual(client.player.position, local.position, `after input ${i}`)
    assert.deepEqual(client.player.moving, local.moving, `going, after input ${i}`)
  })
  // Told how they were going a few inputs ago, the page plays on from there to where it had them.
  const behind = new LocalPlayer()
  behind.place({ x: 0, y: 0 })
  let server: Going = START
  for (let i = 0; i < 6; i++) {
    behind.step(KEY_RIGHT)
    if (i < 3) server = stepMoving(server.position, server.moving, KEY_RIGHT)
  }
  const before = { ...behind.position }
  behind.reconcile(server.position, 3, { moving: server.moving })
  assert.deepEqual(behind.position, before)
})

test('a weapon drawn back while the button is held swings sooner, but is still seen to; a tool is made at once', () => {
  for (const [key, weapon] of WEAPONS) {
    for (const step of weapon.combo?.steps ?? [weapon]) {
      const plain = attackTiming(step, false)
      let last = plain.hit
      for (let drawn = 1; drawn < 30; drawn++) {
        const { start, hit } = attackTiming(step, false, drawn)
        assert.ok(hit <= last && start <= hit && start >= 0, `${key}, drawn ${drawn}`)
        assert.ok(hit > 0 || plain.hit === 0, `${key} is seen to swing`)
        last = hit
      }
    }
  }
  assert.equal(attackTiming(weaponOf(itemId('axe')), false).hit, 0)
})
