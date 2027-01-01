import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { attackTicks, attackTiming, chainTicks, getItem, itemId, monsterDef, SUB, WEAPONS, weaponIn, type Weapon } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// A weapon's combo (its attacks one after the other), the charged attack out of one, and
// how it holds what it hits (whatever their numbers in data/items/weapons.json).

// The weapons with a combo that hits what is near (not a bow's or a staff's, whose hits come when they get there).
const near = (weapon: Weapon): boolean => weapon.style !== 'shot' && weapon.style !== 'cast'
const COMBOS = [...WEAPONS.values()].filter((weapon) => weapon.combo)
const MELEE = COMBOS.filter(near)

function arena(code: string, weapon: string): { room: GameRoom; client: TestClient; attack: (more?: { step?: number; charged?: 1 }) => boolean } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Fighter')
  run(room, [client], 5)
  const { slots } = client.player.inventory
  if (weapon !== 'hand') slots[0] = { item: itemId(weapon), count: 1 }
  const ammo = weaponIn(client.player.inventory, 0).ammo
  if (ammo) slots[1] = { item: ammo[0], count: 100 }
  client.player.health = 1_000_000
  // An attack at what is to the east, and whether it was made.
  const attack = (more: { step?: number; charged?: 1 } = {}): boolean => {
    const { x, y } = client.player.position
    const before = client.results.length
    client.command({ k: 'attack', slot: 0, x: x + 2 * SUB, y, ...more })
    for (let i = 0; i < 6 && client.results.length === before; i++) run(room, [client], 1)
    return client.results.at(-1)!.ok
  }
  return { room, client, attack }
}

const until = (room: GameRoom, client: TestClient, tick: number): void => run(room, [client], Math.max(0, tick - room.tick))

test('every weapon has a combo of three; a tool or a bare hand has the one plain attack', () => {
  assert.ok(MELEE.length > 5)
  let tools = 0
  for (const weapon of WEAPONS.values()) {
    if (weapon.key === 'hand' || getItem(itemId(weapon.key)).category === 'tool') {
      tools++
      assert.deepEqual([weapon.combo, weapon.charged], [undefined, undefined], `${weapon.key}: one attack, over and over`)
      assert.deepEqual([weapon.windup, weapon.lunge], [0, 0], `${weapon.key}: at once, standing still`)
      continue
    }
    assert.equal(weapon.combo?.steps.length, 3, weapon.key)
  }
  assert.ok(tools > 3)
})

test('each attack of a combo follows its chain after the one before; starting it over waits out the cooldown', () => {
  for (const weapon of COMBOS) {
    const { steps } = weapon.combo!
    const { room, client, attack } = arena(`CHAIN-${weapon.key}`, weapon.key)
    assert.ok(attack(), `${weapon.key}: the first`)
    for (let step = 1; step < steps.length; step++) {
      const { combo } = client.player
      assert.equal(combo?.step, step - 1, `${weapon.key}: ${step} made`)
      assert.ok(chainTicks(steps[step - 1]) <= attackTicks(steps[step - 1], false), `${weapon.key}: going on is no slower than starting over`)
      until(room, client, combo!.at)
      assert.ok(attack({ step }), `${weapon.key}: ${step + 1}`)
      assert.equal(client.player.combo?.step, step)
    }
    // After the finisher, the first again, only once its cooldown is over.
    const ready = client.player.attackReadyAt
    if (ready - room.tick > 8) assert.ok(!attack({ step: 0 }), `${weapon.key}: not straight after the finisher`)
    until(room, client, ready)
    assert.ok(attack(), `${weapon.key}: again`)
    assert.equal(client.player.combo?.step, 0)
  }
})

test('a step made too late, or out of turn, is the first again', () => {
  const { room, client, attack } = arena('LATE', 'club')
  const { window } = WEAPONS.get('club')!.combo!
  attack()
  until(room, client, client.player.attackReadyAt)
  attack({ step: 2 })
  assert.equal(client.player.combo?.step, 0, 'out of turn')
  until(room, client, Math.max(client.player.attackReadyAt, client.player.combo!.at + window) + 10)
  attack({ step: 1 })
  assert.equal(client.player.combo?.step, 0, 'too late')
})

test('a charged attack can follow in a combo, sooner than starting over', () => {
  const { room, client, attack } = arena('CHARGED', 'club')
  const club = WEAPONS.get('club')!
  attack()
  client.command({ k: 'charge', slot: 0 })
  run(room, [client], club.charged!.charge + 2)
  until(room, client, client.player.combo!.at)
  assert.ok(attack({ charged: 1 }))
  assert.equal(client.player.combo?.step, undefined, 'the combo is over')
})

test('a melee weapon drawn back while the button is held hits sooner once it is let go, but only for the time it could have been made in', () => {
  const club = WEAPONS.get('club')!
  // How many ticks after it is made an attack hits a mummy, the button held for `held` ticks before it.
  const hitsIn = (code: string, held: number, straightAfter = false): number => {
    const { room, client, attack } = arena(code, 'club')
    const mummy = room.mobs.monsters.spawn(monsterDef('mummy'), client.player.position.x + Math.round(1.1 * SUB), client.player.position.y)
    mummy.hp = mummy.maxHp = 1_000_000
    const strike = (step?: number): number => {
      const hp = mummy.hp
      client.player.position = { x: mummy.x - Math.round(1.1 * SUB), y: mummy.y }
      assert.ok(attack(step ? { step } : {}))
      const made = room.tick
      while (mummy.hp === hp && room.tick < made + 30) run(room, [client], 1)
      return room.tick - made
    }
    if (straightAfter) strike()
    if (held > 0) client.command({ k: 'charge', slot: 0 })
    run(room, [client], held)
    // (A command takes a tick or two to be made in.)
    if (straightAfter) until(room, client, client.player.combo!.at - 2)
    return strike(straightAfter ? 1 : undefined)
  }
  const plain = hitsIn('DRAWN-NOT', 0)
  assert.equal(plain, attackTiming(club, false).hit)
  assert.ok(hitsIn('DRAWN', 10) < plain)
  assert.equal(hitsIn('DRAWN-NEXT', 1, true), attackTiming(club.combo!.steps[1], false).hit, 'held through the last one, it starts as that is over')
})

test('whoever is hit by a melee combo is stunned until the next hit of it lands, and all through it does nothing', () => {
  for (const weapon of MELEE) {
    const { steps } = weapon.combo!
    for (const [i, step] of steps.slice(0, -1).entries())
      assert.ok(step.stun >= step.chain + attackTiming(steps[i + 1], false).hit, `${weapon.key}: its hit ${i + 1} holds until the next`)
    const { room, client, attack } = arena(`STUN-${weapon.key}`, weapon.key)
    const mummy = room.mobs.monsters.spawn(monsterDef('mummy'), client.player.position.x + Math.round(1.1 * SUB), client.player.position.y)
    mummy.hp = mummy.maxHp = 1_000_000
    room.mobs.monsters.provoke(mummy.id, client.player.id, room.tick)
    const health = client.player.health
    for (let step = 0; step < steps.length; step++) {
      if (step > 0) until(room, client, client.player.combo!.at)
      // (Kept in reach: the page's lunge would follow it up.)
      client.player.position = { x: mummy.x - Math.round(1.1 * SUB), y: mummy.y }
      const hp = mummy.hp
      assert.ok(attack(step ? { step } : {}))
      for (let i = 0; i < 20 && mummy.hp === hp; i++) run(room, [client], 1)
      assert.ok(mummy.hp < hp, `${weapon.key}: hit ${step + 1}`)
      assert.ok(mummy.stunnedUntil > room.tick && !mummy.windup && !mummy.fight.act, `${weapon.key}: held by hit ${step + 1}`)
    }
    assert.equal(client.player.health, health, `${weapon.key}: nothing done to the player meanwhile`)
  }
})

test('after the finisher they get their turn: a mummy strikes back before the next combo can begin', () => {
  for (const weapon of MELEE) {
    const last = weapon.combo!.steps.at(-1)!
    // Out of its stun, there is time for a windup before the player can hit again.
    assert.ok(last.cooldown > last.stun, `${weapon.key}: its finisher leaves them time`)
  }
})

test('a boss is not stunned, knocked back or stopped by a combo', () => {
  const { room, client } = arena('BOSS', 'club')
  const lich = room.mobs.monsters.spawn(monsterDef('frost-lich'), client.player.position.x + 2 * SUB, client.player.position.y)
  const at = { x: lich.x, y: lich.y }
  room.mobs.monsters.damage(lich.id, 1, client.player.position, room.tick, { knockback: SUB, stun: 30 }, client.player.id)
  assert.ok(lich.stunnedUntil <= room.tick)
  assert.deepEqual({ x: lich.x, y: lich.y }, at)
})

test('those after the same player come at them bunched up, whatever their kinds', () => {
  const { room, client } = arena('FLOCK', 'club')
  const { x, y } = client.player.position
  // From all round.
  const pack = ['mummy', 'goblin', 'mummy', 'goblin'].map((kind, i) => {
    const angle = (i / 4) * Math.PI * 2
    const monster = room.mobs.monsters.spawn(monsterDef(kind), Math.round(x + Math.cos(angle) * 5 * SUB), Math.round(y + Math.sin(angle) * 5 * SUB))
    room.mobs.monsters.provoke(monster.id, client.player.id, room.tick)
    return monster
  })
  const together = (): number => {
    const angles = pack.map((one) => Math.atan2(one.y - y, one.x - x))
    const sum = (of: (angle: number) => number): number => angles.reduce((total, angle) => total + of(angle), 0)
    return Math.hypot(sum(Math.cos), sum(Math.sin)) / pack.length
  }
  assert.ok(together() < 0.01, 'evenly all round')
  let best = 0
  for (let i = 0; i < 8 * 30; i++) {
    run(room, [client], 1)
    client.player.position = { x, y }
    best = Math.max(best, together())
  }
  assert.ok(best > 0.7, `they gather to one side (${best.toFixed(2)})`)
})
