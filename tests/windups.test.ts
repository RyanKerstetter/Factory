import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { animalDef, itemId, monsterDef, PET_SLOT, SUB } from '@factory/shared'
import { CreatureTracks } from '../app/client/src/net/creature-tracks.ts'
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

test("a mummy's plain blow misses a player who gets out of its reach before it lands", () => {
  const { room, client } = arena('MUMMYMISS')
  const mummy = room.mobs.monsters.spawn(monsterDef('mummy'), client.player.position.x + SUB, client.player.position.y)
  mummy.target = client.player.id
  for (let i = 0; i < 60 && !mummy.windup; i++) run(room, [client], 1)
  assert.ok(mummy.windup, 'winding up its blow')
  assert.equal(room.mobs.monsters.info(mummy).act?.k, 'jab', 'and the pages are told')
  // Stepped back, well out of its reach (further than it throws itself forward), as it winds up.
  client.player.position = { x: client.player.position.x - 4 * SUB, y: client.player.position.y }
  run(room, [client], mummy.windup.until - room.tick + 1)
  assert.equal(mummy.windup, undefined, 'it struck')
  assert.equal(client.player.health, 100_000, 'at nothing')
})

test('a wolf that has begun to bite bites a player who stands there, throwing itself at them', () => {
  const { room, client } = arena('WOLFBITE')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), client.player.position.x + SUB / 2, client.player.position.y)
  room.mobs.animals.damage(wolf.id, 0, client.player.position, room.tick, {}, client.player.id)
  wolf.readyAt = 0
  wolf.hunt.recoilUntil = 0
  for (let i = 0; i < 90 && !wolf.windup; i++) run(room, [client], 1)
  assert.ok(wolf.windup, 'drawing back to bite')
  for (let i = 0; i < 20 && client.player.health === 100_000; i++) run(room, [client], 1)
  assert.ok(client.player.health < 100_000, 'bitten')
})

// Every kind that fights (but the bosses), at whatever it does: a hit meanwhile stops it, and it does nothing more
// until its stun is over.
for (const kind of ['mummy', 'goblin', 'goblin-archer', 'goblin-shaman', 'skeleton', 'skeleton-archer', 'dust-elemental']) {
  test(`a hit stops a ${kind} in the middle of its attack, whichever it is`, () => {
    const seen = new Set<string>()
    for (let round = 0; round < 6; round++) {
      const { room, client } = arena(`STOP-${kind}-${round}`)
      const { fight } = monsterDef(kind)
      assert.ok(!fight.boss)
      // From close up, or from further off (what throws or shoots, or charges, does so from there).
      const away = Math.round((round % 2 === 0 ? 1.2 : 4) * SUB)
      const monster = room.mobs.monsters.spawn(monsterDef(kind), client.player.position.x + away, client.player.position.y)
      monster.hp = monster.maxHp = 100_000
      room.mobs.monsters.provoke(monster.id, client.player.id, room.tick)
      for (let i = 0; i < 8 * 30 && !monster.windup && !monster.fight.act; i++) run(room, [client], 1)
      assert.ok(monster.windup || monster.fight.act, 'attacking')
      seen.add(monster.windup ? 'windup' : monster.fight.act!.k)
      const health = client.player.health
      const stun = 20
      room.mobs.monsters.damage(monster.id, 1, client.player.position, room.tick, { knockback: 0, stun }, client.player.id)
      assert.ok(!monster.windup && !monster.fight.act, 'called off')
      run(room, [client], stun - 1)
      assert.ok(!monster.windup && !monster.fight.act, 'and nothing begun while it is stunned')
      assert.equal(client.player.health, health, 'nor landed')
    }
    assert.ok(seen.size > 0)
  })
}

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

test('a creature goes on facing the way it attacked once its windup is over, until it walks', () => {
  const tracks = new CreatureTracks<{ id: number; kind: string; hp: number; act?: { at: number; ticks: number; angle?: number } }>()
  tracks.told({ id: 1, kind: 'mummy', hp: 5, act: { at: 10, ticks: 9, angle: 3 } }, 0)
  tracks.told({ id: 1, kind: 'mummy', hp: 5 }, 300)
  assert.equal(tracks.facingOf(1), 3)
  tracks.update(20, [[1, 0, 0]])
  tracks.update(22, [[1, 0, -200]])
  tracks.at(21)
  assert.equal(tracks.facingOf(1), -Math.PI / 2, 'walking off to the north')
})
