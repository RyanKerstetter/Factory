import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
  laserAngle,
  laserSpin,
  laserTicks,
  PLAYER_SPEED,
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
import { checkSave } from '@factory/room/save-schema'
import { run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })
const tileOf = (position: { x: number; y: number }): { x: number; y: number } => ({ x: Math.floor(position.x / SUB), y: Math.floor(position.y / SUB) })
const { gravel: GRAVEL, stomp: STOMP, launch: LAUNCH, laser: LASER, rockfall: ROCKFALL } = GOLEM_ATTACKS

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

test("every way into the pyramid's rooms is walled off with sandstone three thick, which only a bronze pickaxe breaks, in three hits a block", () => {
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
})

test('the pyramid stays as it was left until the golem falls, guards dead and walls down, the world saved and loaded or not; then, once everyone is out, it is whole again', () => {
  const { room: first, client: delver, slot: went } = inPyramid('PYRSTAYS')
  let [room, client, slot] = [first, delver, went]
  const guards = (): Monster[] => room.mobs.monsters.list().filter((monster) => monster.fight.dungeon === slot && !monster.def.fight.boss)
  const wallsUp = (): number =>
    PYRAMID_LAYOUT.walls.filter((at) => {
      const tile = dungeonTile(slot, at)
      return room.world.entityAt(tile.x, tile.y)?.kind === 'sandstone-wall'
    }).length
  const where = (): string[] =>
    guards()
      .map((guard) => `${guard.def.kind} ${tileOf(guard).x - dungeonTile(slot, { x: 0, y: 0 }).x}`)
      .sort()
  const leave = (): void => {
    const exit = dungeonTile(slot, PYRAMID_LAYOUT.exit)
    client.player.position = center(exit.x, exit.y)
    run(room, [client], 25 * TPS)
    assert.ok(!isInDungeons(tileOf(client.player.position).x, tileOf(client.player.position).y), 'out')
  }
  const goIn = (): void => {
    const doorway = pyramidDoorway(room.terrain)!
    client.player.position = center(doorway.x, doorway.y)
    run(room, [client], 3)
    slot = dungeonSlotAt(tileOf(client.player.position).x, tileOf(client.player.position).y)!
  }
  const every = { guards: PYRAMID_LAYOUT.posts.length, walls: PYRAMID_LAYOUT.walls.length }
  assert.deepEqual({ guards: guards().length, walls: wallsUp() }, every)
  assert.equal(room.exportSave().dungeons, undefined, 'nothing to save of one nobody has fought through')

  // The first room's guards killed, and its wall down.
  const firstRoom = PYRAMID_LAYOUT.posts.at(-1)!.room
  killAll(room, (monster) => monster.fight.dungeon === slot && monster.fight.room === firstRoom && !monster.def.fight.boss)
  const lowest = Math.max(...PYRAMID_LAYOUT.walls.map((at) => at.y))
  for (const at of PYRAMID_LAYOUT.walls.filter((one) => one.y > lowest - 3)) {
    const tile = dungeonTile(slot, at)
    room.world.removeEntity(room.world.entityAt(tile.x, tile.y)!.id)
  }
  const left = { guards: guards().length, walls: wallsUp() }
  const standing = where()
  assert.ok(left.guards > 0 && left.guards < every.guards && left.walls > 0 && left.walls < every.walls)
  leave()
  goIn()
  assert.deepEqual({ guards: guards().length, walls: wallsUp() }, left, 'as it was left')

  // Saved and loaded, before anyone goes in and after.
  leave()
  for (let again = 0; again < 2; again++) {
    const checked = checkSave(JSON.parse(JSON.stringify(room.exportSave())))
    assert.ok(checked.ok, checked.ok ? '' : checked.why)
    room = GameRoom.fromSave(checked.save)
    client = new TestClient(room, 'Delver')
    run(room, [client], 2)
  }
  goIn()
  assert.deepEqual({ guards: guards().length, walls: wallsUp() }, left, 'as it was left, in the loaded world')
  assert.deepEqual(where(), standing, 'the same guards')

  // The golem killed: whole again once everyone is out.
  killAll(room, (monster) => monster.fight.dungeon === slot)
  run(room, [client], 2)
  assert.equal(room.exportSave().dungeons, undefined, 'nothing kept once the golem has fallen')
  leave()
  goIn()
  assert.deepEqual({ guards: guards().length, walls: wallsUp() }, every, 'whole again')
})

test('each room of the pyramid is held by two dust elementals and three or four mummies, with something standing in it', () => {
  const rooms = new Map<number, Array<(typeof PYRAMID_LAYOUT.posts)[number]>>()
  for (const post of PYRAMID_LAYOUT.posts) rooms.set(post.room, [...(rooms.get(post.room) ?? []), post])
  assert.equal(rooms.size, 3)
  const slot = dungeonSlotsOf('pyramid')[0]
  for (const [number, posts] of rooms) {
    const mummies = posts.filter((post) => post.monster === 'mummy').length
    assert.equal(posts.length - mummies, 2, `room ${number}'s elementals`)
    assert.ok(mummies === 3 || mummies === 4, `room ${number}'s mummies`)
    // Rock among its guards.
    const [xs, ys] = [posts.map((post) => post.x), posts.map((post) => post.y)]
    let pillars = 0
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
        const tile = dungeonTile(slot, { x, y })
        if (dungeonBlocks(tile.x, tile.y)) pillars++
      }
    }
    assert.ok(pillars > 0, `room ${number} is not bare`)
  }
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
  // Where each player was on each tick stepped.
  const history = new Map<number, Map<number, PlayerPosition>>()
  let now = 0
  const combat = {
    hostileShot: (item: ItemId, x: number, y: number, angle: number, _speed: number, damage: number, ttl: number, width?: number) =>
      fired.push({ kind: 'boulder', item, x, y, at: now, ttl, damage, angle, width }),
    icicle: (item: ItemId, x: number, y: number, ttl: number, radius: number, damage: number) =>
      fired.push({ kind: 'rock', item, x, y, at: now, ttl, damage, radius }),
  } as unknown as Combat
  const step = (tick: number, players: Player[]): void => {
    now = tick
    history.set(tick, new Map(players.map((player) => [player.id, { ...player.position }])))
    const context: GolemContext = {
      tick,
      slot,
      monsters,
      combat,
      hurtPlayer: (id, damage, from) => hurt.push({ id, damage, from, at: tick }),
      blocked: (x, y) => dungeonBlocks(x, y),
      playerWas: (id, ago) => history.get(tick - ago)?.get(id) ?? players.find((player) => player.id === id)?.position,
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

test('close in the golem throws gravel or stomps, further off it throws boulders or fires its laser; it waits before its first attack, and each winds up first for its windup', () => {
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
      const windup = { gravel: GRAVEL.windup, stomp: STOMP.windup, launch: LAUNCH.windup, laser: LASER.windup }[golem.fight.act!.k as 'gravel']
      assert.equal(golem.fight.act!.until - golem.fight.act!.at, windup, `${golem.fight.act!.k} winds up for its windup`)
    }
  }
  assert.deepEqual([...close].sort(), ['gravel', 'stomp'])
  assert.deepEqual([...far].sort(), ['laser', 'launch'])
})

test('which of its two attacks close in, and which of its two further off, the golem picks as often as their chances say', () => {
  const fights = 600
  for (const [tiles, first, second] of [
    [(GOLEM_ATTACKS.closeRange / SUB) * 0.5, 'gravel', 'stomp'],
    [FAR, 'launch', 'laser'],
  ] as const) {
    let firsts = 0
    for (let seed = 1; seed <= fights; seed++) {
      const { golem, step } = golemFight(seed, tiles)
      untilAttack(step, golem, [eastOf(golem, tiles)], 0)
      if (golem.fight.act!.k === first) firsts++
    }
    const share = GOLEM_ATTACKS[first].chance / (GOLEM_ATTACKS[first].chance + GOLEM_ATTACKS[second].chance)
    assert.ok(Math.abs(firsts / fights - share) < 0.08, `${first} ${firsts} of ${fights} times, against ${second}`)
  }
})

// A fight whose golem begins with an attack of a kind (a laser turning `way`), a player `tiles` east of it (trying seeds
// until one does).
function opening(kind: string, tiles: number, way?: 1 | -1): ReturnType<typeof golemFight> & { began: number; players: Player[] } {
  for (let seed = 1; seed < 100; seed++) {
    const made = golemFight(seed, tiles)
    const players = [eastOf(made.golem, tiles)]
    const began = untilAttack(made.step, made.golem, players, 0)
    if (made.golem.fight.act?.k === kind && (way === undefined || made.golem.fight.act.way === way)) return { ...made, began, players }
  }
  throw new Error(`no seed opens with ${kind}`)
}

test("the golem's gravel: scooped up for its windup, then flung in a fan aimed where the player was a moment before, not where they are", () => {
  const { golem, step, fired, hurt, began, players } = opening('gravel', 1.2)
  const act = golem.fight.act!
  // The player walks north all the while, so where they were a moment ago is not where they are.
  const walker = players[0]
  const moved = (tick: number): Player => ({ id: walker.id, position: { x: walker.position.x, y: walker.position.y - (tick - began) * 20 } })
  for (let tick = began + 1; tick < act.until; tick++) step(tick, [moved(tick)])
  assert.equal(fired.length, 0, 'nothing while it scoops')
  step(act.until, [moved(act.until)])
  assert.equal(fired.length, GRAVEL.count, 'a fan of gravel, all at once')
  assert.ok(
    fired.every((shot) => shot.item === GRAVEL.item && shot.damage === GRAVEL.damage && shot.at === act.until),
    'each a bit of gravel',
  )
  const angles = fired.map((shot) => shot.angle!).sort((a, b) => a - b)
  assert.ok(Math.abs(angles.at(-1)! - angles[0] - GRAVEL.arc) < 1e-6, 'spread over its cone')
  const was = moved(act.until - GRAVEL.behind).position
  const now = moved(act.until).position
  const middle = (angles[0] + angles.at(-1)!) / 2
  const toWas = Math.atan2(was.y - golem.y, was.x - golem.x)
  const toNow = Math.atan2(now.y - golem.y, now.x - golem.x)
  assert.ok(Math.abs(middle - toWas) < 1e-6, 'aimed where they were, behind them')
  assert.ok(Math.abs(toNow - toWas) > 0.01, '(which is not where they are now)')
  assert.equal(hurt.length, 0, 'it hurts only where it lands, as the bits fly')
  assert.equal(golem.fight.act, undefined, 'done')
})

test("the golem's stomp hurts everyone close round it, and the earthquake after it everyone further out as well, but nobody who has got clear", () => {
  const { golem, step, hurt, began } = opening('stomp', 1.2)
  const quake = STOMP.quake
  assert.ok(quake.radius > STOMP.radius, 'the earthquake reaches further')
  const at = { x: golem.x, y: golem.y }
  const out = (radius: number, by: number): number => radius + PLAYER_HALF_SIZE + Math.round(by * SUB)
  const near = { id: 1, position: { x: at.x, y: at.y + out(STOMP.radius, -0.2) } }
  const behind = { id: 2, position: { x: at.x - out(STOMP.radius, -0.2), y: at.y } }
  const further = { id: 3, position: { x: at.x, y: at.y - out(STOMP.radius, 0.2) } }
  const edge = { id: 4, position: { x: at.x + out(quake.radius, -0.2), y: at.y } }
  const clear = { id: 5, position: { x: at.x + out(quake.radius, 0.2), y: at.y } }
  const all = [near, behind, further, edge, clear]
  const blows = (from: number): number[][] => hurt.slice(from).map((blow) => [blow.id, blow.damage])

  const lands = golem.fight.act!.until
  for (let tick = began + 1; tick < lands; tick++) step(tick, all)
  assert.equal(hurt.length, 0, 'nothing while its foot is raised')
  step(lands, all)
  assert.deepEqual(
    blows(0),
    [1, 2].map((id) => [id, STOMP.damage]),
    'the stomp: those close, all round it',
  )
  const splitting = golem.fight.act!
  assert.equal(splitting.k, 'quake')
  assert.equal(splitting.until - splitting.at, quake.after)

  // One of those it hurt runs clear while the ground splits.
  behind.position = { x: at.x - out(quake.radius, 0.2), y: at.y }
  const before = hurt.length
  for (let tick = lands + 1; tick < splitting.until; tick++) step(tick, all)
  assert.equal(hurt.length, before, 'nothing until the earthquake')
  step(splitting.until, all)
  assert.deepEqual(
    blows(before),
    [1, 3, 4].map((id) => [id, quake.damage]),
    'the earthquake: everyone still within its reach',
  )
  assert.deepEqual({ x: golem.x, y: golem.y }, at, 'it stood still all the while')
  assert.equal(golem.fight.act, undefined, 'done')
})

test('the golem throws boulders at the player after drawing one back: one after another, each aimed at them and off by up to its miss', () => {
  const { golem, step, fired, began, players } = opening('launch', FAR)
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

test('with more players in the fight, the golem flings gravel at each within its range in turn, and throws its boulders at the one it is after and then fewer at each other', () => {
  // Steps the attack through, the players standing still; whom each throw was at (its angle nearest theirs), and when.
  const throwsOf = (kind: string, tiles: number, extra: (golem: Monster) => Player[], leaves?: number): Array<{ at: number; id: number }> => {
    const { golem, step, fired, began, players } = opening(kind, tiles)
    // (The others there as it begins: the opening's own tick played again with them.)
    const all = [...players, ...extra(golem)]
    const doing = (): string | undefined => golem.fight.act?.k
    golem.fight.act = undefined
    let tick = began
    while (doing() !== kind) {
      fired.length = 0
      step(++tick, all)
      if (doing() !== kind) golem.fight.act = undefined
    }
    while (doing() && tick < began + 60 * TPS) step(++tick, leaves !== undefined && fired.length > 0 ? all.filter(({ id }) => id !== leaves) : all)
    const seen = new Map<number, number[]>()
    for (const { at, angle } of fired) seen.set(at, [...(seen.get(at) ?? []), angle!])
    const off = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
    return [...seen].map(([at, angles]) => {
      const middle = (Math.min(...angles) + Math.max(...angles)) / 2
      const bearing = ({ position }: Player): number => Math.atan2(position.y - golem.y, position.x - golem.x)
      return { at, id: all.reduce((best, one) => (off(bearing(one), middle) < off(bearing(best), middle) ? one : best)).id }
    })
  }
  const north = (golem: Monster, tiles: number, id: number): Player => ({ id, position: { x: golem.x, y: golem.y - Math.round(tiles * SUB) } })
  const south = (golem: Monster, tiles: number, id: number): Player => north(golem, -tiles, id)

  const near = (GRAVEL.range / SUB) * 0.8
  const gravel = throwsOf('gravel', 1.2, (golem) => [north(golem, near, 2), south(golem, GRAVEL.range / SUB + 4, 3)])
  assert.deepEqual(
    gravel.map(({ id }) => id),
    [1, 2],
    'not the one out of its range',
  )
  assert.equal(gravel[1].at - gravel[0].at, GRAVEL.between, 'a pause between')

  const others = (golem: Monster): Player[] => [north(golem, 5, 2), south(golem, 5, 3)]
  const wanted = [...Array(LAUNCH.count).fill(1), ...Array(LAUNCH.others).fill(2), ...Array(LAUNCH.others).fill(3)] as number[]
  const boulders = throwsOf('launch', FAR, others)
  assert.deepEqual(
    boulders.map(({ id }) => id),
    wanted,
  )
  for (let i = 1; i < boulders.length; i++)
    assert.equal(boulders[i].at - boulders[i - 1].at, Math.max(1, boulders[i].id === boulders[i - 1].id ? LAUNCH.between : LAUNCH.pause))
  assert.deepEqual(
    throwsOf('launch', FAR, others, 2).map(({ id }) => id),
    wanted.filter((id) => id !== 2),
    'one who leaves is passed over',
  )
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

// Steps a laser that has begun through its windup: the act it fires as, and the tick it fires on.
function fireLaser(fight: ReturnType<typeof opening>): { act: NonNullable<Monster['fight']['act']>; at: number } {
  const { golem, step, began, players } = fight
  const windup = golem.fight.act!
  for (let tick = began + 1; tick <= windup.until; tick++) step(tick, players)
  const act = golem.fight.act!
  assert.equal(act.k, 'lasing', 'it fires once wound up')
  return { act, at: windup.until }
}

// A player `tiles` from the golem, at an angle (clockwise from east, as the screen shows it).
const round = (golem: Monster, tiles: number, angle: number, id = 1): Player => ({
  id,
  position: { x: golem.x + Math.round(Math.cos(angle) * tiles * SUB), y: golem.y + Math.round(Math.sin(angle) * tiles * SUB) },
})

test("the golem's laser: it starts a little counter-clockwise of the player and turns clockwise through its turn, speeding up and slowing to a stop; standing still, a player is hit once as it passes", () => {
  const fight = opening('laser', FAR, 1)
  const { golem, step, hurt, players } = fight
  const bearing = Math.atan2(players[0].position.y - golem.y, players[0].position.x - golem.x)
  assert.ok(Math.abs(golem.fight.act!.angle - (bearing - LASER.lead)) < 1e-6, 'it starts counter-clockwise of the player by its lead')
  const { act, at } = fireLaser(fight)
  assert.ok(Math.abs(act.angle - (bearing - LASER.lead)) < 1e-6)
  assert.equal(act.until - act.at, Math.ceil(laserTicks()), 'as long as its turn takes')
  const steps = Array.from({ length: act.until - act.at }, (_, i) => laserAngle(act, i + 1) - laserAngle(act, i))
  assert.ok(
    steps.every((step) => step >= 0 && step <= laserSpin() + 1e-9),
    'always clockwise, never faster than its spin',
  )
  assert.ok(
    Math.abs(laserAngle(act, 0) - act.angle) < 1e-9 && Math.abs(laserAngle(act, act.until - act.at) - (act.angle + LASER.turn)) < 1e-9,
    'from its start through its whole turn',
  )
  for (let tick = at + 1; tick <= act.until; tick++) step(tick, players)
  assert.deepEqual(
    hurt.map((blow) => [blow.id, blow.damage]),
    [[1, LASER.damage]],
    'hit once',
  )
  // When the beam came round to them: its lead, at its spin once up to speed (give or take its width).
  const reached = hurt[0].at - at
  const due = LASER.lead / laserSpin() + LASER.ease
  assert.ok(
    reached <= due + 1 && reached >= due - LASER.ease - (LASER.width + 2 * PLAYER_HALF_SIZE) / laserSpin() / (FAR * SUB) - 2,
    `as it reached them (${reached} of ${due.toFixed(1)} ticks)`,
  )
  assert.equal(golem.fight.act, undefined, 'done after its turn')
})

test('the laser turns either way, as often as its chance says, and the other way is the same the other way round', () => {
  let clockwise = 0
  let lasers = 0
  for (let seed = 1; seed <= 900; seed++) {
    const { golem, step } = golemFight(seed, FAR)
    untilAttack(step, golem, [eastOf(golem, FAR)], 0)
    if (golem.fight.act!.k !== 'laser') continue
    lasers++
    if (golem.fight.act!.way === 1) clockwise++
  }
  assert.ok(lasers > 100 && Math.abs(clockwise / lasers - LASER.clockwise / 100) < 0.1, `${clockwise} of ${lasers} clockwise`)

  const fight = opening('laser', FAR, -1)
  const { golem, step, hurt, players } = fight
  const bearing = Math.atan2(players[0].position.y - golem.y, players[0].position.x - golem.x)
  const { act, at } = fireLaser(fight)
  assert.ok(Math.abs(act.angle - (bearing + LASER.lead)) < 1e-6, 'it starts clockwise of the player')
  assert.ok(Math.abs(laserAngle(act, act.until - act.at) - (act.angle - LASER.turn)) < 1e-9, 'and turns counter-clockwise')
  const passed = { ...round(golem, FAR, act.angle - LASER.turn * 0.7, 2) }
  const spared = { ...round(golem, FAR, act.angle + LASER.turn * 0.3, 3) }
  for (let tick = at + 1; tick <= act.until; tick++) step(tick, [...players, passed, spared])
  assert.deepEqual(
    hurt.map((blow) => blow.id),
    [1, 2],
    'the player, then one further round, once each; nobody the way it came from',
  )
})

test('close enough, a player can keep ahead of the laser running round; further than its outrun, at full speed, they cannot', () => {
  const inside = LASER.outrun / SUB - 1
  const outside = LASER.outrun / SUB + 1.5
  assert.ok(laserSpin() * inside * SUB <= PLAYER_SPEED, 'keeping pace inside its outrun is no faster than a player runs')
  assert.ok(PLAYER_SPEED / (outside * SUB) < laserSpin(), 'outside it, a player at full speed goes round slower than it turns')
  for (const [tiles, turning, hit] of [
    [inside, (): number => laserSpin(), false],
    [outside, (): number => PLAYER_SPEED / (outside * SUB), true],
  ] as const) {
    const fight = opening('laser', FAR, 1)
    const { golem, step, hurt } = fight
    const { act, at } = fireLaser(fight)
    // From where it starts, its lead clockwise of the beam, running clockwise round it.
    let angle = act.angle + LASER.lead
    for (let tick = at + 1; tick <= act.until; tick++) {
      angle += turning()
      step(tick, [round(golem, tiles, angle)])
    }
    assert.equal(hurt.length > 0, hit, `${tiles} tiles out: ${hit ? 'caught' : 'kept ahead of it'}`)
  }
})

test('the laser hurts every player it passes, each once, however close to the golem they stand, and nobody beyond its turn', () => {
  const fight = opening('laser', FAR, 1)
  const { golem, step, hurt } = fight
  const { act, at } = fireLaser(fight)
  // (Back in the middle of the hall, so nobody it should reach stands beyond a wall.)
  const hall = dungeonTile(dungeonSlotsOf('pyramid')[0], PYRAMID_LAYOUT.boss)
  Object.assign(golem, center(hall.x, hall.y))
  const reach = (golem.def.halfSize + PLAYER_HALF_SIZE) / SUB
  const players = [
    round(golem, FAR, act.angle + LASER.turn * 0.4, 1),
    round(golem, reach + 0.1, act.angle + LASER.turn * 0.6, 2),
    round(golem, PYRAMID_HALL_SIDE / 2 - 2, act.angle + LASER.turn * 0.8, 3),
    round(golem, FAR, act.angle + (LASER.turn + Math.PI * 2) / 2, 4),
  ]
  for (let tick = at + 1; tick <= act.until; tick++) step(tick, players)
  assert.deepEqual(hurt.map((blow) => blow.id).sort(), [1, 2, 3], 'each once: far, right beside it, and at the edge of the hall')
})

test("the laser runs out to the hall's walls and no further: from one corner it reaches the far one, and not past the wall", () => {
  const fight = opening('laser', FAR, 1)
  const { golem, step, hurt } = fight
  const { act, at } = fireLaser(fight)
  // The golem near the hall's north-west corner (it stands still as it fires), one player in the far corner, and one
  // straight down the screen, beyond the hall's south wall.
  const hall = dungeonTile(dungeonSlotsOf('pyramid')[0], PYRAMID_LAYOUT.boss)
  const corner = PYRAMID_HALL_SIDE / 2 - 2.5
  Object.assign(golem, center(hall.x - corner, hall.y - corner))
  const far = { id: 1, position: center(hall.x + corner, hall.y + corner) }
  const behind = { id: 2, position: center(hall.x - corner, hall.y + corner + 5) }
  const tile = (at: { x: number; y: number }): { x: number; y: number } => tileOf(at)
  assert.ok(
    inBossHall(dungeonSlotsOf('pyramid')[0], tile(golem).x, tile(golem).y) &&
      inBossHall(dungeonSlotsOf('pyramid')[0], tile(far.position).x, tile(far.position).y),
    'both in the hall',
  )
  assert.ok(Math.hypot(far.position.x - golem.x, far.position.y - golem.y) <= LASER.length, 'the far corner within its length')
  let walled = false
  for (let y = tile(golem).y + 1; y < tile(behind.position).y; y++) walled ||= dungeonBlocks(tile(golem).x, y)
  assert.ok(behind.position.y - golem.y <= LASER.length, 'within its length but for the wall')
  assert.ok(walled, 'a wall between the golem and the one beyond it')
  for (let tick = at + 1; tick <= act.until; tick++) step(tick, [far, behind])
  assert.deepEqual(
    hurt.map((blow) => blow.id),
    [1],
    'the far corner hit, not past the wall',
  )
})

test('the swing and the leap are gone: the stomp and the laser are in their place', () => {
  const data = JSON.parse(readFileSync('data/creatures/mobs/golem.json', 'utf8')) as { attack: Record<string, unknown> }
  for (const gone of ['swing', 'leap', 'afterLeap']) {
    assert.ok(!(gone in GOLEM_ATTACKS) && !(gone in data.attack), gone)
  }
  assert.ok('stomp' in data.attack && 'laser' in data.attack)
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
