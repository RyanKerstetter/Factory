import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import { animalDef, monsterDef, SUB } from '../packages/shared/src/index.ts'
import { run, TestClient } from './helpers.ts'

function arena(code: string): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: true, dropsOnGround: false })
  const client = new TestClient(room, 'Boxer')
  run(room, [client], 2)
  client.player.health = 100_000
  return { room, client }
}

test("a mummy winds up its plain blow first; a hit meanwhile stops it, and knocks the mummy back", () => {
  const { room, client } = arena('MUMMYWIND')
  const mummy = room.monsters!.spawn(monsterDef('mummy'), client.player.position.x + SUB, client.player.position.y)
  mummy.target = client.player.id
  for (let i = 0; i < 60 && mummy.act?.k !== 'jab'; i++) run(room, [client], 1)
  assert.equal(mummy.act?.k, 'jab', 'winding up its blow')
  assert.equal(client.player.health, 100_000, 'not hit yet')
  const before = { x: mummy.x, y: mummy.y }
  room.monsters!.damage(mummy.id, 1, client.player.position, room.tick, { knockback: SUB, stun: 10 }, client.player.id)
  assert.equal(mummy.act, undefined, 'the blow is stopped')
  run(room, [client], 5)
  assert.ok(Math.hypot(mummy.x - before.x, mummy.y - before.y) > SUB / 4, 'knocked back')
  assert.equal(client.player.health, 100_000, 'and it did not land')
})

test('a wolf draws back before it bites; a hit meanwhile stops the bite', () => {
  const { room, client } = arena('WOLFWIND')
  const wolf = room.animals!.spawn(animalDef('wolf'), client.player.position.x + SUB / 2, client.player.position.y)
  room.animals!.damage(wolf.id, 0, client.player.position, room.tick, {}, client.player.id)
  wolf.biteReadyAt = 0
  wolf.recoilUntil = 0
  for (let i = 0; i < 90 && !wolf.windup; i++) run(room, [client], 1)
  assert.ok(wolf.windup, 'drawing back to bite')
  assert.equal(room.animals!.info(wolf).act?.k, 'windup', 'and the pages are told')
  room.animals!.damage(wolf.id, 1, client.player.position, room.tick, { knockback: SUB, stun: 10 }, client.player.id)
  assert.equal(wolf.windup, undefined, 'the bite is stopped')
})
