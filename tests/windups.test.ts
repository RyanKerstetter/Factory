import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { animalDef, itemId, monsterDef, PET_SLOT, SUB } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

function arena(code: string): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Boxer')
  run(room, [client], 2)
  client.player.health = 100_000
  return { room, client }
}

test('a mummy winds up its plain blow first; a hit meanwhile stops it, and knocks the mummy back', () => {
  const { room, client } = arena('MUMMYWIND')
  const mummy = room.mobs.monsters.spawn(monsterDef('mummy'), client.player.position.x + SUB, client.player.position.y)
  mummy.target = client.player.id
  for (let i = 0; i < 60 && !mummy.windup; i++) run(room, [client], 1)
  assert.ok(mummy.windup, 'winding up its blow')
  assert.equal(room.mobs.monsters.info(mummy).act?.k, 'jab', 'and the pages are told')
  assert.equal(client.player.health, 100_000, 'not hit yet')
  const before = { x: mummy.x, y: mummy.y }
  room.mobs.monsters.damage(mummy.id, 1, client.player.position, room.tick, { knockback: SUB, stun: 10 }, client.player.id)
  assert.equal(mummy.windup, undefined, 'the blow is stopped')
  run(room, [client], 5)
  assert.ok(Math.hypot(mummy.x - before.x, mummy.y - before.y) > SUB / 4, 'knocked back')
  assert.equal(client.player.health, 100_000, 'and it did not land')
})

test('a wolf draws back before it bites; a hit meanwhile stops the bite', () => {
  const { room, client } = arena('WOLFWIND')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), client.player.position.x + SUB / 2, client.player.position.y)
  room.mobs.animals.damage(wolf.id, 0, client.player.position, room.tick, {}, client.player.id)
  wolf.readyAt = 0
  wolf.hunt.recoilUntil = 0
  for (let i = 0; i < 90 && !wolf.windup; i++) run(room, [client], 1)
  assert.ok(wolf.windup, 'drawing back to bite')
  assert.equal(room.mobs.animals.info(wolf).act?.k, 'windup', 'and the pages are told')
  room.mobs.animals.damage(wolf.id, 1, client.player.position, room.tick, { knockback: SUB, stun: 10 }, client.player.id)
  assert.equal(wolf.windup, undefined, 'the bite is stopped')
})

test("a mummy's plain blow, begun with the player in reach, goes through even if they step out of reach before it lands", () => {
  const { room, client } = arena('MUMMYTHROUGH')
  const mummy = room.mobs.monsters.spawn(monsterDef('mummy'), client.player.position.x + SUB, client.player.position.y)
  mummy.target = client.player.id
  for (let i = 0; i < 60 && !mummy.windup; i++) run(room, [client], 1)
  assert.ok(mummy.windup, 'winding up its blow')
  assert.equal(room.mobs.monsters.info(mummy).act?.k, 'jab', 'and the pages are told')
  // Stepped back, out of its reach, as it winds up.
  client.player.position = { x: client.player.position.x - Math.round(1.2 * SUB), y: client.player.position.y }
  for (let i = 0; i < 30 && client.player.health === 100_000; i++) run(room, [client], 1)
  assert.ok(client.player.health < 100_000, 'the blow landed all the same')
})

test('a wolf that has begun to bite bites even if the player gets out of reach before it lands', () => {
  const { room, client } = arena('WOLFTHROUGH')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), client.player.position.x + SUB / 2, client.player.position.y)
  room.mobs.animals.damage(wolf.id, 0, client.player.position, room.tick, {}, client.player.id)
  wolf.readyAt = 0
  wolf.hunt.recoilUntil = 0
  for (let i = 0; i < 90 && !wolf.windup; i++) run(room, [client], 1)
  assert.ok(wolf.windup, 'drawing back to bite')
  client.player.position = { x: client.player.position.x - Math.round(1.5 * SUB), y: client.player.position.y }
  for (let i = 0; i < 20 && client.player.health === 100_000; i++) run(room, [client], 1)
  assert.ok(client.player.health < 100_000, 'bitten all the same')
})

test('a pet chasing something on the move hits it as soon as it gets to it', () => {
  const { room, client } = arena('PETCHASE')
  Object.assign(client.player.inventory.slots[PET_SLOT], { item: itemId('straw-golem'), count: 1 })
  client.command({ k: 'pet', act: 'aggressive' })
  run(room, [client], 3)
  const at = client.player.position
  const skeleton = room.mobs.monsters.spawn(monsterDef('skeleton'), at.x + Math.round(1.5 * SUB), at.y)
  skeleton.hp = skeleton.maxHp = 100_000
  skeleton.fight.calmUntil = Number.MAX_SAFE_INTEGER
  skeleton.stunnedUntil = Number.MAX_SAFE_INTEGER
  // It walks steadily away at half the pet's speed (fast enough that by the next tick it is a step out of the reach the
  // pet closed to), and the pet goes after it.
  let hits = 0
  for (let i = 0; i < 110; i++) {
    const was = skeleton.hp
    skeleton.x += Math.round(room.pets.of(client.player.id)!.def.speed * 0.5)
    skeleton.vx = 0
    skeleton.vy = 0
    run(room, [client], 1)
    if (skeleton.hp < was) hits++
  }
  assert.ok(hits >= 2, `it kept hitting it (${hits} hits)`)
})

test('a wolf drawing back to bite someone who is knocked out lets the bite go: it does not land on whoever comes by next', () => {
  const { room, client } = arena('WOLFLEFT')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), client.player.position.x + SUB / 2, client.player.position.y)
  room.mobs.animals.damage(wolf.id, 0, client.player.position, room.tick, {}, client.player.id)
  wolf.readyAt = 0
  wolf.hunt.recoilUntil = 0
  for (let i = 0; i < 90 && !wolf.windup; i++) run(room, [client], 1)
  assert.ok(wolf.windup, 'drawing back to bite')
  room.mobs.animals.forgetPlayer(client.player.id)
  assert.equal(wolf.target, 0, 'it leaves off the chase')
  assert.equal(wolf.windup, undefined, 'and the bite')
  assert.equal(room.mobs.animals.info(wolf).act, undefined, 'and the pages are told')
})

test('a wolf whose prey gets well away as it draws back to bite has done with that bite by the time it is over', () => {
  const { room, client } = arena('WOLFAWAY')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), client.player.position.x + SUB / 2, client.player.position.y)
  room.mobs.animals.damage(wolf.id, 0, client.player.position, room.tick, {}, client.player.id)
  wolf.readyAt = 0
  wolf.hunt.recoilUntil = 0
  for (let i = 0; i < 90 && !wolf.windup; i++) run(room, [client], 1)
  const windup = wolf.windup
  assert.ok(windup, 'drawing back to bite')
  // Off to the far side of its flanking ring at once (a leap, a dash).
  client.player.position = { x: client.player.position.x - 7 * SUB, y: client.player.position.y }
  run(room, [client], windup.until - room.tick + 1)
  assert.equal(wolf.windup, undefined, 'it bit at nothing')
  assert.equal(client.player.health, 100_000)
})

test('a wolf put on a rope while it hunts leaves off the hunt, so it gets on with its life once it is let go', () => {
  const { room, client } = arena('WOLFROPE')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), client.player.position.x + SUB / 2, client.player.position.y)
  room.mobs.animals.damage(wolf.id, 0, client.player.position, room.tick, {}, client.player.id)
  assert.equal(wolf.target, client.player.id, 'it is after them')
  client.player.inventory.slots[0] = { item: itemId('rope'), count: 1 }
  client.command({ k: 'interact', animal: wolf.id, slot: 0 })
  run(room, [client], 2)
  assert.equal(wolf.life.leader, client.player.id, 'on their rope')
  assert.equal(wolf.target, 0)
  assert.equal(room.mobs.animals.info(wolf).angry, undefined, 'and angry no more')
})
