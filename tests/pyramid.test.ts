import assert from 'node:assert/strict'
import test from 'node:test'
import { type Combat, BOSS_HP_PER_PLAYER, GameRoom, GolemFight, type GolemContext, Mobs, type Monster } from '@factory/room'
import {
  biomeAt,
  dungeonBlocks,
  dungeonEntrance,
  dungeonKindAt,
  dungeonSlotAt,
  dungeonSlotsOf,
  dungeonTile,
  getItem,
  GOLEM_ATTACKS,
  groundBlocks,
  itemId,
  inBossHall,
  isInDungeons,
  monsterDef,
  plantAt,
  PLAYER_HALF_SIZE,
  PYRAMID_HALL_SIDE,
  PYRAMID_LAYOUT,
  pyramidDoorway,
  pyramidSite,
  PUNCH_COOLDOWN_TICKS,
  Rng,
  SUB,
  TPS,
  type ItemId,
  type PlayerPosition,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })
const tileOf = (position: { x: number; y: number }): { x: number; y: number } => ({ x: Math.floor(position.x / SUB), y: Math.floor(position.y / SUB) })
const { stomp: STOMP, swing: SWING, launch: LAUNCH, leap: LEAP, rockfall: ROCKFALL } = GOLEM_ATTACKS

// A small world, and a player taken into a copy of its pyramid (its slot).
function inPyramid(code: string, name = 'Delver'): { room: GameRoom; client: TestClient; slot: number } {
  const room = new GameRoom(code, 7, { terrain: { radius: 70 } })
  const client = new TestClient(room, name)
  const doorway = pyramidDoorway(room.terrain)!
  client.player.position = center(doorway.x, doorway.y)
  run(room, [client], 3)
  const slot = dungeonSlotAt(tileOf(client.player.position).x, tileOf(client.player.position).y)!
  assert.notEqual(slot, undefined, 'taken into a copy')
  return { room, client, slot }
}

const killAll = (room: GameRoom, which: (monster: Monster) => boolean): void => {
  for (const monster of room.mobs.monsters.list())
    if (which(monster)) room.mobs.monsters.damage(monster.id, 1_000_000, monster, room.tick, { knockback: 0, stun: 0 }, 0)
}

test('the pyramid stands in the desert on 3 by 3 tiles nobody can walk onto but its doorway, the middle of its south side, with nothing growing round it', () => {
  const room = new GameRoom('PYRSITE', 7, { terrain: { radius: 70 } })
  const middle = pyramidSite(room.terrain)!
  assert.ok(middle, 'there is a pyramid')
  assert.equal(biomeAt(room.terrain, middle.x, middle.y)?.key, 'desert')
  const doorway = pyramidDoorway(room.terrain)!
  assert.deepEqual(doorway, { x: middle.x, y: middle.y + 1 })
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const door = dx === 0 && dy === 1
      assert.equal(groundBlocks(room.terrain, middle.x + dx, middle.y + dy), !door, `${dx},${dy}`)
    }
  }
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) assert.equal(plantAt(room.terrain, middle.x + dx, middle.y + dy), undefined)
})

test("stepping into the pyramid's doorway takes a player into a copy of its own, its mummies and dust elementals in their rooms and the golem in its square hall; the stairs take them back out in front of it", () => {
  const { room, client, slot } = inPyramid('PYRAMID')
  assert.equal(dungeonKindAt(tileOf(client.player.position).x, tileOf(client.player.position).y), 'pyramid')
  assert.ok(dungeonSlotsOf('pyramid').includes(slot))
  const start = dungeonTile(slot, PYRAMID_LAYOUT.start)
  assert.deepEqual(client.player.position, center(start.x, start.y))
  run(room, [client], 2)
  const monsters = room.mobs.monsters.list().filter((monster) => monster.fight.dungeon === slot)
  for (const kind of ['mummy', 'dust-elemental']) {
    const posts = PYRAMID_LAYOUT.posts.filter((post) => post.monster === kind).length
    assert.ok(posts > 0, `some ${kind}s`)
    assert.equal(monsters.filter((monster) => monster.def.kind === kind).length, posts)
  }
  assert.ok(
    monsters.some((monster) => monster.def.kind === 'golem'),
    'the golem is in its hall',
  )
  // Its hall is square: every tile PYRAMID_HALL_SIDE a side round the golem is its floor, and none round that (but the
  // way out cut into the wall at its top, and its mouth at the bottom).
  const boss = dungeonTile(slot, PYRAMID_LAYOUT.boss)
  const half = Math.floor(PYRAMID_HALL_SIDE / 2)
  for (let dy = -half - 1; dy <= half; dy++) {
    for (let dx = -half - 1; dx <= half + 1; dx++) {
      if (dy === -half - 1 && dx === -1) continue
      const inside = Math.abs(dx) <= half && Math.abs(dy) <= half
      assert.equal(inBossHall(slot, boss.x + dx, boss.y + dy) && !dungeonBlocks(boss.x + dx, boss.y + dy), inside, `${dx},${dy}`)
    }
  }
  // A friend going into the ice crypt now goes into a copy of that, not this one.
  const friend = new TestClient(room, 'Friend')
  const crypt = dungeonEntrance(room.terrain)!
  friend.player.position = center(crypt.x, crypt.y)
  run(room, [client, friend], 2)
  assert.equal(dungeonKindAt(tileOf(friend.player.position).x, tileOf(friend.player.position).y), 'crypt')
  // The stairs out: back to two tiles in front of the doorway.
  const exit = dungeonTile(slot, PYRAMID_LAYOUT.exit)
  client.player.position = center(exit.x, exit.y)
  run(room, [client, friend], 2)
  const doorway = pyramidDoorway(room.terrain)!
  assert.ok(!isInDungeons(tileOf(client.player.position).x, tileOf(client.player.position).y), 'back outside')
  assert.deepEqual(tileOf(client.player.position), { x: doorway.x, y: doorway.y + 2 })
})

test('the pyramid stands on the far side of the desert from the meadow', () => {
  for (const seed of [1, 2, 3, 7]) {
    const terrain = new GameRoom('PYRFAR', seed, { terrain: { radius: 70 }, plants: false, animals: false }).terrain
    const at = pyramidSite(terrain)!
    const desert = terrain.sites.find((site) => site.biome.key === 'desert')!
    const meadow = terrain.sites[desert.index - 1]
    assert.equal(meadow.biome.key, 'meadow')
    // Further from the meadow's middle than the desert's middle is, and nearer the desert's far side.
    assert.ok(Math.hypot(at.x - meadow.x, at.y - meadow.y) > Math.hypot(desert.x - meadow.x, desert.y - meadow.y), `seed ${seed}: past the middle`)
  }
})

test("every way between the pyramid's rooms is walled off with sandstone three thick, which only a bronze pickaxe breaks, in three hits a block; a fresh copy has them all again", () => {
  const { room, client, slot } = inPyramid('PYRWALLS')
  const walls = PYRAMID_LAYOUT.walls
  assert.ok(walls.length > 0)
  for (const at of walls) {
    const tile = dungeonTile(slot, at)
    assert.equal(room.world.entityAt(tile.x, tile.y)?.kind, 'sandstone-wall')
  }
  // No way from the stairs to the door but through them; and each is three thick.
  const wall = new Set(walls.map((at) => `${at.x},${at.y}`))
  const reaches = (through: boolean): boolean => {
    const { start, door } = PYRAMID_LAYOUT
    const seen = new Set([`${start.x},${start.y}`])
    const queue = [start]
    while (queue.length > 0) {
      const at = queue.shift()!
      if (at.x === door.x && at.y === door.y) return true
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const next = { x: at.x + dx, y: at.y + dy }
        const key = `${next.x},${next.y}`
        const tile = dungeonTile(slot, next)
        if (seen.has(key) || dungeonBlocks(tile.x, tile.y) || (!through && wall.has(key))) continue
        seen.add(key)
        queue.push(next)
      }
    }
    return false
  }
  assert.ok(!reaches(false), 'walled off')
  assert.ok(reaches(true), 'through the walls')
  // Each run of wall up and down a column is three thick at least (the ways between the rooms run north to south).
  for (const at of walls) {
    let top = at.y
    while (wall.has(`${at.x},${top - 1}`)) top--
    let bottom = at.y
    while (wall.has(`${at.x},${bottom + 1}`)) bottom++
    assert.ok(bottom - top + 1 >= 3, `three thick at ${at.x}, ${at.y}`)
  }
  // The lowest wall, from the way in.
  const lowest = walls.reduce((low, at) =>
    at.y > low.y || (at.y === low.y && Math.abs(at.x - PYRAMID_LAYOUT.start.x) < Math.abs(low.x - PYRAMID_LAYOUT.start.x)) ? at : low,
  )
  const block = dungeonTile(slot, lowest)
  client.player.position = center(block.x, block.y + 1)
  client.player.health = 1_000_000
  client.player.inventory.slots[0] = { item: itemId('pickaxe'), count: 1 }
  client.player.inventory.slots[1] = { item: itemId('axe'), count: 1 }
  client.player.inventory.slots[2] = { item: itemId('bronze-pickaxe'), count: 1 }
  run(room, [client], 3)
  const target = room.world.entityAt(block.x, block.y)!
  for (const slot_ of [0, 1, 5]) {
    client.command({ k: 'punch', id: target.id, slot: slot_ })
    run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
    assert.equal(
      client.results.at(-1)?.why,
      'needsBronzePickaxe',
      `not with ${slot_ === 5 ? 'bare hands' : getItem(client.player.inventory.slots[slot_].item).name}`,
    )
  }
  for (let hit = 1; hit <= 3; hit++) {
    assert.ok(room.world.entity(target.id), `standing before hit ${hit}`)
    client.command({ k: 'punch', id: target.id, slot: 2 })
    run(room, [client], PUNCH_COOLDOWN_TICKS + 1)
  }
  assert.equal(room.world.entity(target.id), undefined, 'broken in three hits')
  // Out, and the copy cleared away once nobody is in it; going in again, the walls are back.
  const exit = dungeonTile(slot, PYRAMID_LAYOUT.exit)
  client.player.position = center(exit.x, exit.y)
  run(room, [client], 25 * TPS)
  const doorway = pyramidDoorway(room.terrain)!
  client.player.position = center(doorway.x, doorway.y)
  run(room, [client], 3)
  const again = dungeonSlotAt(tileOf(client.player.position).x, tileOf(client.player.position).y)!
  const back = dungeonTile(again, lowest)
  assert.equal(room.world.entityAt(back.x, back.y)?.kind, 'sandstone-wall', 'whole again')
})

test('mummies drop their bandages, dust elementals essence, and the golem its core', () => {
  const keys = (kind: string): string[] => monsterDef(kind).drops.map((drop) => getItem(drop.item).key)
  assert.ok(keys('mummy').includes('mummy-bandages'))
  assert.ok(keys('dust-elemental').includes('essence'))
  assert.ok(keys('golem').includes('golem-core'))
})

test('hitting any one guard in the pyramid wakes every guard in its room', () => {
  const { room, client, slot } = inPyramid('PYRWAKE')
  const guards = room.mobs.monsters.list().filter((monster) => monster.fight.dungeon === slot && !monster.def.fight.boss)
  const rooms: Monster[][] = []
  for (const guard of guards) {
    const near = rooms.find((list) => list.some((other) => Math.hypot(other.x - guard.x, other.y - guard.y) < 14 * SUB))
    if (near) near.push(guard)
    else rooms.push([guard])
  }
  assert.equal(rooms.length, 3, 'three rooms of guards')
  for (const list of rooms) {
    for (const hit of list) {
      for (const guard of list) guard.target = 0
      room.mobs.monsters.damage(hit.id, 1, hit, room.tick, { knockback: 0, stun: 0 }, client.player.id)
      for (const guard of list) assert.equal(guard.target, client.player.id, `hitting the ${hit.def.kind} wakes the ${guard.def.kind}`)
    }
  }
})

test("the golem's fight: the door to its rooms opens once every guard is dead; crossing the line starts the fight, shuts the door, and its health grows with the players; it is not cold; once it falls both ways out open", () => {
  const { room, client, slot } = inPyramid('PYRFIGHT')
  const friend = new TestClient(room, 'Friend')
  friend.player.position = { ...client.player.position }
  client.player.health = friend.player.health = 1_000_000
  run(room, [client, friend], 2)
  const door = dungeonTile(slot, PYRAMID_LAYOUT.door)
  assert.equal(room.world.entityAt(door.x, door.y)?.kind, 'door', 'shut while guards stand')
  killAll(room, (monster) => monster.fight.dungeon === slot && !monster.def.fight.boss)
  run(room, [client, friend], 2)
  assert.equal(room.world.entityAt(door.x, door.y), undefined, 'open once they are dead')
  const line = dungeonTile(slot, { x: PYRAMID_LAYOUT.door.x, y: PYRAMID_LAYOUT.line - 1 })
  const waiting = dungeonTile(slot, { x: PYRAMID_LAYOUT.door.x, y: PYRAMID_LAYOUT.door.y - 2 })
  client.player.position = center(line.x, line.y)
  friend.player.position = center(waiting.x, waiting.y)
  run(room, [client, friend], 2)
  assert.ok(room.dungeons.fighting(slot), 'the fight is on')
  assert.equal(room.world.entityAt(door.x, door.y)?.kind, 'door', 'the door shut behind them')
  const golem = room.mobs.monsters.list().find((monster) => monster.fight.dungeon === slot && monster.def.kind === 'golem')!
  assert.equal(golem.maxHp, Math.round(monsterDef('golem').hp * (1 + BOSS_HP_PER_PLAYER)))
  assert.equal(room.dungeons.airAt(line.x, line.y), undefined, 'no cold of its own')
  const exit = dungeonTile(slot, PYRAMID_LAYOUT.hallExit)
  assert.equal(room.world.entityAt(exit.x, exit.y)?.kind, 'door', 'the way out at the back sealed')
  room.mobs.monsters.damage(golem.id, 100_000_000, client.player.position, room.tick, {}, client.player.id)
  run(room, [client, friend], 5)
  assert.equal(room.world.entityAt(door.x, door.y), undefined, 'the door open')
  assert.equal(room.world.entityAt(exit.x, exit.y), undefined, 'the back stairs unsealed')
  client.player.position = center(exit.x, exit.y)
  run(room, [client, friend], 3)
  assert.ok(!isInDungeons(tileOf(client.player.position).x, tileOf(client.player.position).y), 'back outside')
})

// ---- the golem's attacks, on their own: a golem in the first pyramid's hall, with a fight of its own, and what it
// shoots and brings down kept rather than flown.

type Fired = {
  kind: 'boulder' | 'rock'
  item: ItemId
  x: number
  y: number
  at: number
  ttl: number
  damage: number
  angle?: number
  width?: number
  radius?: number
}
type Hurt = { id: number; damage: number; from: PlayerPosition; at: number }
type Player = { id: number; position: PlayerPosition }

// (`room`: how far east of it, in tiles, the fight needs to keep in the hall: the golem starts that much west of the
// hall's middle, as far as it has to, so a player that far east of it is still in the hall.)
function golemFight(
  seed: number,
  room = 0,
): { golem: Monster; fight: GolemFight; step: (tick: number, players: Player[]) => void; fired: Fired[]; hurt: Hurt[] } {
  const monsters = new Mobs(seed, false).monsters
  const slot = dungeonSlotsOf('pyramid')[0]
  const tile = dungeonTile(slot, PYRAMID_LAYOUT.boss)
  const middle = center(tile.x, tile.y)
  const west = Math.max(0, room - (PYRAMID_HALL_SIDE / 2 - 1.5))
  const golem = monsters.spawn(monsterDef('golem'), middle.x - Math.round(west * SUB), middle.y, { dungeon: slot })
  const fight = new GolemFight(0, new Rng(seed))
  const fired: Fired[] = []
  const hurt: Hurt[] = []
  let now = 0
  const combat = {
    hostileShot: (item: ItemId, x: number, y: number, angle: number, _speed: number, damage: number, ttl: number, width?: number) =>
      fired.push({ kind: 'boulder', item, x, y, at: now, ttl, damage, angle, width }),
    icicle: (item: ItemId, x: number, y: number, ttl: number, radius: number, damage: number) =>
      fired.push({ kind: 'rock', item, x, y, at: now, ttl, damage, radius }),
  } as unknown as Combat
  const step = (tick: number, players: Player[]): void => {
    now = tick
    const context: GolemContext = {
      tick,
      slot,
      monsters,
      combat,
      hurtPlayer: (id, damage, from) => hurt.push({ id, damage, from, at: tick }),
      blocked: (x, y) => dungeonBlocks(x, y),
      playerWas: (id) => players.find((player) => player.id === id)?.position,
    }
    fight.step(context, golem, players)
  }
  return { golem, fight, step, fired, hurt }
}

// Far enough off that the golem walking towards a player there before its first attack does not bring it within its
// close range.
const FAR = GOLEM_ATTACKS.closeRange / SUB + ((monsterDef('golem').speed * GOLEM_ATTACKS.firstAttack) / SUB) * 1.2 + 1.5

// A player `tiles` east of the golem.
const eastOf = (golem: Monster, tiles: number, id = 1): Player => ({ id, position: { x: golem.x + Math.round(tiles * SUB), y: golem.y } })

// Steps a fight until the golem begins an attack (or `most` ticks go by): the tick it began on, and what.
function untilAttack(step: (tick: number, players: Player[]) => void, golem: Monster, players: Player[], from: number, most = 10 * TPS): number {
  for (let tick = from; tick < from + most; tick++) {
    step(tick, players)
    if (golem.fight.act) return tick
  }
  return -1
}

test('close in the golem stomps or swings, further off it throws boulders or leaps; it waits before its first attack, and each winds up first for its windup', () => {
  const close = new Set<string>()
  const far = new Set<string>()
  const near = (GOLEM_ATTACKS.closeRange / SUB) * 0.5
  const away = FAR
  assert.ok(away < PYRAMID_HALL_SIDE - 3, 'room for it in the hall')
  for (let seed = 1; seed <= 24; seed++) {
    for (const [tiles, seen] of [
      [near, close],
      [away, far],
    ] as const) {
      const { golem, step } = golemFight(seed, tiles)
      const began = untilAttack(step, golem, [eastOf(golem, tiles)], 0)
      assert.equal(began, GOLEM_ATTACKS.firstAttack, 'its first attack when it is ready')
      seen.add(golem.fight.act!.k)
      const windup = { stomp: STOMP.windup, pound: SWING.windup, launch: LAUNCH.windup, leap: LEAP.windup }[golem.fight.act!.k as 'stomp']
      assert.equal(golem.fight.act!.until - golem.fight.act!.at, windup, `${golem.fight.act!.k} winds up for its windup`)
    }
  }
  assert.deepEqual([...close].sort(), ['pound', 'stomp'])
  assert.deepEqual([...far].sort(), ['launch', 'leap'])
})

// A fight whose golem begins with an attack of a kind, a player `tiles` east of it (trying seeds until one does).
function opening(kind: string, tiles: number): ReturnType<typeof golemFight> & { began: number; players: Player[] } {
  for (let seed = 1; seed < 100; seed++) {
    const made = golemFight(seed, tiles)
    const players = [eastOf(made.golem, tiles)]
    const began = untilAttack(made.step, made.golem, players, 0)
    if (made.golem.fight.act?.k === kind) return { ...made, began, players }
  }
  throw new Error(`no seed opens with ${kind}`)
}

test("the golem's stomp hurts everyone round it once its foot comes down, not before, and knocks them away", () => {
  const { golem, step, hurt, began } = opening('stomp', 1.2)
  const reach = (STOMP.radius + PLAYER_HALF_SIZE) / SUB
  const inside = eastOf(golem, reach - 0.2, 1)
  const outside = eastOf(golem, reach + 0.3, 2)
  for (let tick = began + 1; tick < began + STOMP.windup; tick++) step(tick, [inside, outside])
  assert.equal(hurt.length, 0, 'nothing while it winds up')
  step(began + STOMP.windup, [inside, outside])
  assert.deepEqual(
    hurt.map((blow) => [blow.id, blow.damage]),
    [[1, STOMP.damage]],
    'only the one within its reach',
  )
  assert.equal(golem.fight.act, undefined, 'done')
})

test("the golem's swing: a straight blow (lunging, hurting along a strip in front), a sweep (round it), then at random another straight one, each after the first aimed afresh at the player", () => {
  const { golem, step, hurt, began, players } = opening('pound', 1.2)
  const first = golem.fight.act!
  const startX = golem.x
  for (let tick = began + 1; tick < first.until; tick++) step(tick, players)
  assert.equal(hurt.length, 0, 'nothing while it winds up')
  step(first.until, players)
  assert.equal(golem.x - startX, SWING.lunge, 'it lunged forward')
  // Hurt if in the strip straight out in front of it (east, the way it swung): from its middle to its reach past its
  // edge, its width across.
  const along = players[0].position.x - golem.x
  const side = Math.abs(players[0].position.y - golem.y)
  const reached =
    along >= -PLAYER_HALF_SIZE && along <= monsterDef('golem').halfSize + SWING.reach + PLAYER_HALF_SIZE && side <= SWING.width / 2 + PLAYER_HALF_SIZE
  assert.equal(hurt.length, reached ? 1 : 0)
  // The next, a sweep, aimed at the player; it does not lunge, and hurts everyone close round it.
  const second = golem.fight.act!
  assert.equal(second.k, 'sweep')
  assert.equal(second.until - second.at, SWING.between)
  assert.equal(second.to, undefined, 'nothing shown on the ground')
  assert.ok(
    Math.abs(second.angle - Math.atan2(players[0].position.y - golem.y, players[0].position.x - golem.x)) < 0.01,
    'aimed where the player was as the first landed',
  )
  const x = golem.x
  const sweep = SWING.sweep
  const reach = (sweep.radius + PLAYER_HALF_SIZE) / SUB
  const around = [
    { id: 1, position: { x: golem.x, y: golem.y + Math.round((reach - 0.2) * SUB) } },
    { id: 2, position: { x: golem.x - Math.round((reach - 0.2) * SUB), y: golem.y } },
    { id: 3, position: { x: golem.x, y: golem.y - Math.round((reach + 0.3) * SUB) } },
  ]
  const before = hurt.length
  for (let tick = second.at + 1; tick < second.until; tick++) step(tick, around)
  assert.equal(hurt.length, before, 'nothing while it winds up')
  step(second.until, around)
  assert.equal(golem.x, x, 'no lunge')
  assert.deepEqual(
    hurt.slice(before).map((blow) => [blow.id, blow.damage]),
    [
      [1, sweep.damage],
      [2, sweep.damage],
    ],
    'everyone close round it, behind it too',
  )
  // Then, at random, a third (straight again), or done.
  const kinds = ['pound', 'sweep']
  if (golem.fight.act) {
    kinds.push(golem.fight.act.k)
    const third = golem.fight.act
    for (let tick = third.at + 1; tick <= third.until; tick++) step(tick, players)
  }
  assert.equal(golem.fight.act, undefined, 'done')
  assert.ok(kinds.length >= SWING.blows.min && kinds.length <= SWING.blows.max, `${kinds.length} blows`)
  assert.deepEqual(kinds, ['pound', 'sweep', 'pound'].slice(0, kinds.length))
})

test("the golem's swing comes with 2 blows some of the time, and 3 the rest", () => {
  const counts = new Set<number>()
  for (let seed = 1; seed < 100 && counts.size < 2; seed++) {
    const made = golemFight(seed)
    const players = [eastOf(made.golem, 1.2)]
    if (untilAttack(made.step, made.golem, players, 0) < 0 || made.golem.fight.act?.k !== 'pound') continue
    let blows = 1
    for (let tick = made.golem.fight.act.at + 1; made.golem.fight.act && tick < 20 * TPS; tick++) {
      const was: typeof made.golem.fight.act = made.golem.fight.act
      made.step(tick, players)
      if (made.golem.fight.act && made.golem.fight.act !== was) blows++
    }
    counts.add(blows)
  }
  assert.deepEqual([...counts].sort(), [SWING.blows.min, SWING.blows.max])
})

test('the golem throws boulders at the player after drawing one back: one after another, each aimed at them and off by up to its miss', () => {
  const { golem, step, fired, began, players } = opening('launch', FAR)
  assert.equal(golem.fight.act!.to, undefined, 'nothing shown on the ground')
  const act = golem.fight.act!
  for (let tick = began + 1; tick < act.until; tick++) step(tick, players)
  assert.equal(fired.length, 0, 'not while it draws back')
  let tick = act.until
  step(tick, players)
  while (golem.fight.act && tick < act.until + LAUNCH.count * Math.max(1, LAUNCH.between) + 5) step(++tick, players)
  assert.equal(fired.length, LAUNCH.count, `${LAUNCH.count} boulders`)
  for (const [i, boulder] of fired.entries()) {
    assert.equal(boulder.kind, 'boulder')
    assert.equal(boulder.item, LAUNCH.item)
    assert.equal(boulder.damage, LAUNCH.damage)
    assert.equal(boulder.width, LAUNCH.width)
    const aim = Math.atan2(players[0].position.y - golem.y, players[0].position.x - golem.x)
    assert.ok(Math.abs(boulder.angle! - aim) <= LAUNCH.miss + 1e-9, `boulder ${i + 1} within ${LAUNCH.miss} of the player`)
    if (i > 0) assert.equal(boulder.at - fired[i - 1].at, Math.max(1, LAUNCH.between), 'one after another')
  }
  assert.ok(new Set(fired.map((boulder) => boulder.angle)).size > 1, 'not all the same way')
  assert.equal(golem.fight.act, undefined, 'done after the last')
})

test('the golem brings the rocks down sooner each time, down to its fastest', () => {
  const { golem, step } = golemFight(5)
  // The player keeps well away (so it keeps throwing and leaping), and nothing it does gets in the way of its rocks.
  const players = [eastOf(golem, 9, 1)]
  const starts: number[] = []
  const end = ROCKFALL.first + 6 * ROCKFALL.every
  for (let tick = 0; tick < end; tick++) {
    step(
      tick,
      players.map((player) => ({ ...player })),
    )
    if (golem.fight.act?.k === 'rockfall' && golem.fight.act.at === tick) starts.push(tick)
  }
  assert.ok(starts.length >= 4, `${starts.length} rockfalls`)
  for (let i = 1; i < starts.length; i++) {
    const due = ROCKFALL.windup + Math.max(ROCKFALL.fastest, ROCKFALL.every - (i - 1) * ROCKFALL.faster)
    // (It waits for the attack it is in the middle of to be over first.)
    assert.ok(starts[i] - starts[i - 1] >= due, `rockfall ${i + 1} ${starts[i] - starts[i - 1]} ticks after the last, due after ${due}`)
    assert.ok(starts[i] - starts[i - 1] < due + 5 * TPS, 'not much after it is due')
  }
})

test('the rockfall comes in between two attacks: it never cuts one short, and the wait for the next attack runs on through it', () => {
  const { golem, fight, step } = golemFight(7)
  const players = [eastOf(golem, 4, 1)]
  const readyAt = (): number => (fight as unknown as { readyAt: number }).readyAt
  let seen = 0
  let before: string | undefined
  for (let tick = 0; tick < ROCKFALL.first + 4 * ROCKFALL.every && seen < 3; tick++) {
    const ready = readyAt()
    step(
      tick,
      players.map((player) => ({ ...player })),
    )
    const act = golem.fight.act
    if (act?.k === 'rockfall' && act.at === tick) {
      seen++
      assert.equal(before, undefined, 'not in the middle of an attack')
      assert.equal(readyAt(), ready, 'no attack wait of its own')
      // Once it is done, the next attack comes when it would have, or (held up) at once.
      let next = tick + 1
      for (; next < tick + 10 * TPS; next++) {
        step(
          next,
          players.map((player) => ({ ...player })),
        )
        if (golem.fight.act && golem.fight.act.k !== 'rockfall') break
      }
      assert.equal(next, Math.max(ready, act.until + 1), 'the next attack, when it was due or as the pounding ends')
      tick = next
    }
    before = golem.fight.act?.k
  }
  assert.ok(seen >= 2, `${seen} rockfalls`)
})

test('the golem leaps at the player, crashing down where it aimed and hurting everyone round there, and can attack again sooner after a leap', () => {
  const { golem, step, hurt, began, players } = opening('leap', FAR)
  const act = golem.fight.act!
  assert.deepEqual(act.to, players[0].position, 'where the player is')
  for (let tick = began + 1; tick <= act.until; tick++) step(tick, players)
  const air = golem.fight.act!
  assert.equal(air.k, 'airborne')
  assert.equal(air.until - air.at, LEAP.air)
  for (let tick = air.at + 1; tick < air.until; tick++) step(tick, players)
  assert.equal(hurt.length, 0, 'nothing in the air')
  step(air.until, players)
  assert.ok(Math.hypot(golem.x - act.to!.x, golem.y - act.to!.y) < SUB / 4, 'landed where it aimed')
  assert.deepEqual(
    hurt.map((blow) => [blow.id, blow.damage]),
    [[1, LEAP.damage]],
  )
  const landed = air.until
  const next = untilAttack(step, golem, players, landed + 1)
  assert.equal(next, landed + Math.max(1, GOLEM_ATTACKS.afterLeap), 'sooner than after anything else')
  assert.ok(next - landed < GOLEM_ATTACKS.cooldown || GOLEM_ATTACKS.afterLeap >= GOLEM_ATTACKS.cooldown)
  assert.ok(golem.fight.act!.k === 'stomp' || golem.fight.act!.k === 'pound', 'a close attack, the player being right there')
})

test('now and then the golem brings rocks down in waves: one where each player stands and more all over its hall, each shown before it lands', () => {
  const { golem, step, fired } = golemFight(3)
  const players = [eastOf(golem, 4, 1), eastOf(golem, -5, 2)]
  let rockfallAt = -1
  const end = ROCKFALL.first + 12 * TPS + ROCKFALL.windup + ROCKFALL.waves.max * ROCKFALL.between + TPS
  for (let tick = 0; tick < end; tick++) {
    step(
      tick,
      players.map((player) => ({ ...player })),
    )
    if (rockfallAt < 0 && golem.fight.act?.k === 'rockfall') rockfallAt = tick
  }
  assert.ok(rockfallAt >= ROCKFALL.first, `not before it is due (${rockfallAt})`)
  // (Only this rockfall's: the next may have begun by the end.)
  const last = rockfallAt + ROCKFALL.windup + (ROCKFALL.waves.max - 1) * ROCKFALL.between
  const rocks = fired.filter((shot) => shot.kind === 'rock' && shot.at <= last)
  const waves = [...new Set(rocks.map((rock) => rock.at))]
  assert.ok(waves.length >= ROCKFALL.waves.min && waves.length <= ROCKFALL.waves.max, `in ${waves.length} waves`)
  for (let i = 0; i < waves.length; i++) {
    assert.equal(waves[i], rockfallAt + ROCKFALL.windup + i * ROCKFALL.between, 'once it has pounded the ground, a wave at a time')
    const wave = rocks.filter((rock) => rock.at === waves[i])
    assert.equal(wave.length, players.length + ROCKFALL.rocks)
    for (const rock of wave) {
      assert.equal(rock.ttl, ROCKFALL.warning, 'shown before it lands')
      assert.ok(inBossHall(dungeonSlotsOf('pyramid')[0], Math.floor(rock.x / SUB), Math.floor(rock.y / SUB)), 'in the hall')
    }
  }
})
