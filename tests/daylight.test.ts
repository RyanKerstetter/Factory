import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  DAY_TICKS,
  daylightAt,
  lightFromAt,
  getItem,
  isNight,
  itemId,
  NIGHT_START,
  RECIPES,
  timeOfDay,
  type Clock,
} from '../packages/shared/src/index.ts'
import { run, TestClient } from './helpers.ts'

function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { dropsOnGround: false, wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Sleeper')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

// Sets the room's clock to a time of day (as if it had come round to it).
function setTime(room: GameRoom, time: number): void {
  ;(room as unknown as { clock: Clock }).clock = { time, at: room.tick, speed: 1 }
}

test('the light rises from sunrise to noon and falls to sunset, then the night falls (easing in at dusk and out at dawn) and the morning comes round again', () => {
  const noon = NIGHT_START / 2
  assert.ok(Math.abs(daylightAt(noon) - 1) < 1e-9, 'brightest at noon')
  assert.ok(daylightAt(0) < daylightAt(noon / 2) && daylightAt(noon / 2) < daylightAt(noon), 'rising through the morning')
  assert.ok(daylightAt(noon) > daylightAt(noon * 1.5) && daylightAt(noon * 1.5) > daylightAt(NIGHT_START - 1), 'falling through the afternoon')
  assert.ok(daylightAt(0) > 0, 'light at sunrise')
  assert.ok(!isNight(NIGHT_START - 1) && isNight(NIGHT_START))
  // The sun: east in the morning, south and highest at noon, west at sunset; the moon by night, never jumping.
  const sun = (time: number) => lightFromAt(time)
  assert.ok(sun(0).x > 0.5 && sun(NIGHT_START - 1).x < -0.5, 'east to west')
  assert.ok(sun(noon).z > 0.4 && sun(noon).y > sun(0).y, 'south and high at noon')
  const step = (a: number, b: number): number => Math.hypot(sun(a).x - sun(b).x, sun(a).y - sun(b).y, sun(a).z - sun(b).z)
  for (let time = 0; time < DAY_TICKS; time += 600) assert.ok(step(time, (time + 600) % DAY_TICKS) < 0.2, `no jump at ${time}`)
  const middle = (NIGHT_START + DAY_TICKS) / 2
  assert.equal(daylightAt(middle), 0, 'the depth of the night')
  const dusk = daylightAt(NIGHT_START + 1)
  assert.ok(dusk > 0 && dusk < 1, 'fading at dusk')
  const dawn = daylightAt(DAY_TICKS - 1)
  assert.ok(dawn > 0 && dawn < 1, 'coming back at dawn')
  assert.ok(NIGHT_START > DAY_TICKS - NIGHT_START, 'more day than night')
  // The clock runs on, round and round.
  const clock: Clock = { time: DAY_TICKS - 10, at: 100, speed: 1 }
  assert.equal(timeOfDay(clock, 110), 0)
  assert.equal(timeOfDay(clock, 115), 5)
  assert.equal(timeOfDay({ ...clock, speed: 30 }, 101), (DAY_TICKS - 10 + 30) % DAY_TICKS)
})

test('sleeping in any bed at night brings the morning for everyone; by day it only sets where you wake', () => {
  const { room, client } = arena('NIGHTS', { 'sleeping-bag': 1, 'straw-mat': 1, bed: 1 })
  for (const [slot, x] of [[0, 2], [1, 3], [2, 4]] as const) client.command({ k: 'place', x, y: 0, slot })
  run(room, [client], 3)
  for (const x of [2, 3, 4]) {
    const bed = room.world.entityAt(x, 0)!
    // By day: the time goes on as it was.
    setTime(room, 1000)
    client.command({ k: 'sleep', id: bed.id })
    run(room, [client], 3)
    assert.ok(room.timeOfDay() > 1000 && room.timeOfDay() < 1100, `${bed.kind}: still the day`)
    // At night: the morning.
    setTime(room, NIGHT_START + 500)
    client.command({ k: 'sleep', id: bed.id })
    run(room, [client], 3)
    assert.ok(room.timeOfDay() < 100, `${bed.kind}: the morning`)
  }
  // With day and night off (the host's), sleeping changes nothing.
  client.command({ k: 'dayNight', on: false })
  run(room, [client], 3)
  setTime(room, NIGHT_START + 500)
  client.command({ k: 'sleep', id: room.world.entityAt(2, 0)!.id })
  run(room, [client], 3)
  assert.ok(isNight(room.timeOfDay()), 'still the night')
})

test('only the host turns day and night off, or makes the clock run fast; the time of day is kept in the save', () => {
  const room = new GameRoom('CLOCKS', 11, { dropsOnGround: false, wildAnimals: false, plants: false, animals: false })
  const host = new TestClient(room, 'Host')
  const guest = new TestClient(room, 'Guest')
  run(room, [host, guest], 5)
  guest.command({ k: 'clockSpeed', speed: 30 })
  run(room, [host, guest], 3)
  assert.equal(guest.results.at(-1)?.why, 'notHost')
  setTime(room, 0)
  run(room, [host, guest], 10)
  assert.ok(room.timeOfDay() <= 10, 'a tick a tick')
  host.command({ k: 'clockSpeed', speed: 25 })
  run(room, [host, guest], 3)
  const before = room.timeOfDay()
  run(room, [host, guest], 10)
  assert.equal(Math.round(room.timeOfDay() - before), 10 * 25, 'as fast as the host says')
  // Saved and loaded: the same time of day, at the ordinary pace; day and night off stays off.
  host.command({ k: 'clockSpeed', speed: 1 })
  // The time of day set by the host.
  host.command({ k: 'setTime', time: 1234 })
  run(room, [host, guest], 3)
  assert.ok(room.timeOfDay() >= 1234 && room.timeOfDay() < 1240, 'set')
  host.command({ k: 'dayNight', on: false })
  run(room, [host, guest], 3)
  const saved = JSON.parse(JSON.stringify(room.exportSave()))
  const loaded = GameRoom.fromSave(saved, { wildAnimals: false })
  assert.equal(Math.floor(loaded.timeOfDay()), Math.floor(room.timeOfDay()))
  assert.equal(saved.dayNight, false)
})

test('a torch is made by hand from sticks and fiber, and put down it stands, burning', () => {
  const recipe = RECIPES.find((one) => one.output === itemId('torch'))
  assert.ok(recipe, 'made by hand')
  assert.deepEqual(recipe.inputs.map(([item]) => (typeof item === 'number' ? getItem(item).key : item)).sort(), ['fiber', 'stick'])
  const { room, client } = arena('TORCH', { torch: 2 })
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  assert.equal(room.world.entityAt(2, 0)?.kind, 'torch')
  assert.equal(getItem(itemId('torch')).places, 'torch')
})
