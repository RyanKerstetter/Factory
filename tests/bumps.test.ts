import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom, type Mob } from '@factory/room'
import { animalDef, BUMP_GAP, itemId, monsterDef, PET_SLOT, PLAYER_HALF_SIZE, SUB, TPS } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

function arena(code: string): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Boxer')
  run(room, [client], 2)
  client.player.health = 100_000
  return { room, client }
}

for (const [kind, spawn] of [
  ['mummy', (room: GameRoom, x: number, y: number) => room.mobs.monsters.spawn(monsterDef('mummy'), x, y)],
  ['goblin', (room: GameRoom, x: number, y: number) => room.mobs.monsters.spawn(monsterDef('goblin'), x, y)],
  ['wolf', (room: GameRoom, x: number, y: number) => room.mobs.animals.spawn(animalDef('wolf'), x, y)],
] as const) {
  test(`a ${kind} hurts a player the moment it bumps into them, with nothing to see first, and again only after its cooldown`, () => {
    const { room, client } = arena(`BUMP${kind.toUpperCase()}`)
    const at = { ...client.player.position }
    const hunter: Mob = spawn(room, at.x + 3 * SUB, at.y)
    room.mobs.damage(hunter.id, 0, at, room.tick, {}, client.player.id)
    hunter.readyAt = 0
    if (hunter.hunt) hunter.hunt.recoilUntil = 0
    const touching = hunter.def.halfSize + PLAYER_HALF_SIZE + BUMP_GAP
    const hits: number[] = []
    for (let i = 0; i < 12 * TPS && hits.length < 2; i++) {
      // (Only bumping: no spear, no slam.)
      if (hunter.fight) Object.assign(hunter.fight, { next: 'bump', slamReadyAt: Number.MAX_SAFE_INTEGER })
      client.player.position = { ...at }
      const before = client.player.health
      run(room, [client], 1)
      assert.equal(room.mobs.info(hunter).act, undefined, 'the pages are told of nothing')
      if (client.player.health === before) continue
      assert.ok(Math.hypot(hunter.x - at.x, hunter.y - at.y) <= touching + 2, 'touching them')
      hits.push(room.tick)
    }
    const { cooldown } = kind === 'wolf' ? animalDef('wolf').hunt! : (monsterDef(kind).fight.attack as { cooldown: number })
    assert.equal(hits.length, 2, 'twice')
    assert.ok(hits[1] - hits[0] >= cooldown, 'its cooldown between')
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
