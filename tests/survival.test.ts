import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  animalDef,
  ARMOR_SLOT,
  ARMOR_SLOTS,
  CAMPFIRE_COOK,
  createEntity,
  damageAfterArmor,
  entityToState,
  fireRecipes,
  cookingOf,
  getItem,
  HIT_KNOCKBACK,
  isSeaAt,
  itemByKey,
  itemId,
  NO_ITEM,
  PLAYER_MAX_HEALTH,
  PLAYER_SPAWN,
  setSlot,
  FOOD_COOLDOWN_TICKS,
  countOf,
  SUB,
  TPS,
  waterAt,
  type RequestMessage,
  PLAYER_HALF_SIZE,
} from '@factory/shared'
import { differingChunks, run, TestClient } from './helpers.ts'

// How long (ticks) a hit here stuns what it hits, as a weapon's does.
const HIT_STUN = 10

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// Bare ground, no wild animals, a player at the spawn with what was asked for (slot by slot).
function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Survivor')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

const wear = (client: TestClient, key: string): void => {
  const part = getItem(itemId(key)).armor!.slot
  client.player.inventory.slots[ARMOR_SLOT + ARMOR_SLOTS.indexOf(part)] = { item: itemId(key), count: 1 }
}

test('armour takes a flat amount off each hit, but a hit always does at least 1', () => {
  assert.equal(damageAfterArmor(8, 6), 2)
  assert.equal(damageAfterArmor(3, 6), 1)
  const { room, client } = arena('ARMOR')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), client.player.position.x + 3 * SUB, client.player.position.y)
  const bite = animalDef('wolf').hunt!.damage
  room.mobs.animals.damage(wolf.id, 1, client.player.position, room.tick, {}, client.player.id)
  run(room, [client], 2 * TPS)
  const bare = PLAYER_MAX_HEALTH - client.player.health
  assert.ok(bare >= bite, 'bitten')
  // In leather armor (defense 2), the same bites do the least there is.
  const dressed = arena('ARMOR2')
  wear(dressed.client, 'leather-armor')
  const second = dressed.room.mobs.animals.spawn(animalDef('wolf'), dressed.client.player.position.x + 3 * SUB, dressed.client.player.position.y)
  dressed.room.mobs.animals.damage(second.id, 1, dressed.client.player.position, dressed.room.tick, {}, dressed.client.player.id)
  run(dressed.room, [dressed.client], 2 * TPS)
  const bites = PLAYER_MAX_HEALTH - dressed.client.player.health
  assert.ok(bites > 0 && bites < bare, `armour helps (${bites} against ${bare})`)
})

test('a potion (a mushroom) gives back health at once; not when unhurt, not again until its cooldown is over, and nothing is eaten that is not food', () => {
  const { room, client } = arena('EAT', { mushroom: 3, stick: 4, meat: 2 })
  const heals = getItem(itemId('mushroom')).heals!
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'fullHealth')
  client.player.health = 5
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.player.health, 5 + heals)
  assert.equal(client.player.inventory.slots[0].count, 2)
  client.command({ k: 'eat', slot: 1 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'notFood')
  client.command({ k: 'eat', slot: 2 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'notFood', 'raw meat is not eaten')
  // Not again until the cooldown is over; then never past full health.
  client.player.health = PLAYER_MAX_HEALTH - 1
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'eatTooSoon')
  run(room, [client], FOOD_COOLDOWN_TICKS)
  client.command({ k: 'eat', slot: 0 })
  run(room, [client], 3)
  assert.equal(client.player.health, PLAYER_MAX_HEALTH)
})

test('what a fire is cooking swapped for something else is cooked from the start', () => {
  const room = new GameRoom('SWAPCOOK', 3, { wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Cook')
  run(room, [client], 2)
  const fire = createEntity(900, 'campfire', 1, 1, 0)
  assert.ok(fire.kind === 'campfire')
  // Two different things a campfire cooks: one nearly done, the other in hand.
  const [first, second] = fireRecipes('campfire').filter((recipe) => !recipe.smoke)
  setSlot(fire.inv.slots[CAMPFIRE_COOK], first.input, 1)
  fire.cook = first.heat * first.ticks - 1
  room.testing.logWorldEvent({ t: 'add', entity: entityToState(fire) })
  setSlot(client.player.inventory.slots[0], second.input, 1)
  client.command({ k: 'slot', from: { id: 0, i: 0 }, to: { id: 900, i: CAMPFIRE_COOK }, count: 1 })
  run(room, [client], 3)
  const now = room.world.entity(900)
  assert.ok(now?.kind === 'campfire')
  assert.equal(now.inv.slots[CAMPFIRE_COOK].item, second.input, 'swapped')
  assert.equal(client.player.inventory.slots[0].item, first.input)
  assert.equal(now.cook, 0)
  assert.deepEqual(differingChunks(room, client), [])
})

test('a sleeping bag is where a player sleeps and wakes up when knocked out; gone, they wake at the spawn', () => {
  const recipe = getItem(itemId('sleeping-bag')).places === 'bed'
  assert.ok(recipe, 'a sleeping bag puts down a bed')
  const { room, client } = arena('BED', { 'sleeping-bag': 1 })
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  const bed = room.world.entityAt(2, 0)!
  assert.equal(bed.kind, 'bed')
  client.command({ k: 'use', id: bed.id, slot: -1 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  // Knocked out far away: back at the bag.
  client.player.position = center(30, 30)
  client.player.health = 1
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), center(32, 30).x, center(32, 30).y)
  room.mobs.animals.damage(wolf.id, 1, client.player.position, room.tick, {}, client.player.id)
  run(room, [client], 2 * TPS)
  assert.deepEqual(client.player.position, center(2, 0), 'woke up at the sleeping bag')
  // The bag taken away: the spawn again.
  room.world.removeEntity(bed.id)
  room.mobs.animals.remove(wolf.id)
  client.player.position = center(30, 30)
  client.player.health = 1
  const again = room.mobs.animals.spawn(animalDef('wolf'), center(32, 30).x, center(32, 30).y)
  room.mobs.animals.damage(again.id, 1, client.player.position, room.tick, {}, client.player.id)
  run(room, [client], 2 * TPS)
  assert.ok(Math.hypot(client.player.position.x - PLAYER_SPAWN.x, client.player.position.y - PLAYER_SPAWN.y) < 2 * SUB, 'woke up at the spawn')
})

test('a request the server cannot read is answered as refused, and does not hold up the ones after it', () => {
  const { room, client } = arena('BADREQ', { stick: 5 })
  // As the hosted server puts it in place of a request that failed its checks (see index.ts).
  const answered = room.receiveRequest(client.player, { s: 1, r: { k: 'bad' } } as RequestMessage)
  assert.equal(answered, 1, 'acknowledged, so the stream goes on')
  room.receiveRequest(client.player, {
    s: 2,
    r: { k: 'cmd', tick: room.tick + 1, c: { k: 'slot', from: { id: 0, i: 0 }, to: { id: 0, i: 5 }, count: 5 } },
  } as RequestMessage)
  room.step()
  room.step()
  assert.equal(client.player.inventory.slots[5].count, 5, 'the next command ran')
})

test('deer drop meat and hides; wolves drop hides and fangs; the items they used to drop are gone', () => {
  const drops = (kind: string): string[] =>
    animalDef(kind)
      .drops.map((drop) => getItem(drop.item).key)
      .sort()
  assert.deepEqual(drops('deer'), ['hide', 'meat'])
  assert.deepEqual(drops('wolf'), ['fang', 'hide'])
  for (const gone of ['venison', 'cooked-venison', 'wolf-pelt', 'cooked-egg']) assert.equal(itemByKey(gone), undefined, `${gone} is gone`)
  assert.equal(cookingOf(itemId('egg'), 'campfire')?.into, itemId('fried-egg'), 'an egg fries')
})

test('a wolf never gives up a hunt, however far the player gets, until they leave the game', () => {
  const { room, client } = arena('CALM')
  const wolf = room.mobs.animals.spawn(animalDef('wolf'), center(10, 0).x, center(10, 0).y)
  room.mobs.animals.damage(wolf.id, 1, client.player.position, room.tick, {}, client.player.id)
  run(room, [client], 2)
  client.player.position = center(-80, 0)
  run(room, [client], 10 * TPS)
  assert.equal(wolf.target, client.player.id, 'still after them, 90 tiles off')
  // Someone else nearby keeps the wolf's ground going (animals only run where players are).
  const watcher = new TestClient(room, 'Watcher')
  watcher.player.position = { x: wolf.x, y: wolf.y - 20 * SUB }
  room.leave(client.player)
  run(room, [watcher], 2 * TPS)
  assert.equal(wolf.target, 0, 'they left: it lets them be')
})

test('a deer on a rope runs, and drags whoever holds it', () => {
  const { room, client } = arena('ROPE', { rope: 1 })
  const deer = room.mobs.animals.spawn(animalDef('deer'), client.player.position.x + 2 * SUB, client.player.position.y)
  deer.life.leader = client.player.id
  const before = { ...client.player.position }
  run(room, [client], 2 * TPS)
  const dragged = Math.hypot(client.player.position.x - before.x, client.player.position.y - before.y)
  assert.ok(dragged > 3 * SUB, `the player was dragged (${(dragged / SUB).toFixed(1)} tiles)`)
  assert.ok(animalDef('deer').mass > 1, 'a deer outweighs a player on a rope')
})

test('grass stops spreading once its patch is 15 tufts big', () => {
  const room = new GameRoom('GRASS', 11, { wildAnimals: false, animals: false })
  const client = new TestClient(room, 'Gardener')
  // Clear the chunk round the player of its own plants, then plant one tuft and let it spread a long while.
  run(room, [client], 2)
  const everything = () => [...room.world.chunkIds].flatMap((chunk) => [...(room.world.chunk(chunk)?.entities ?? [])])
  for (const entity of everything()) if (Math.abs(entity.x) < 40 && Math.abs(entity.y) < 40) room.world.removeEntity(entity.id)
  room.world.addEntity(createEntity(99_999, 'grass', 8, 8, 0, NO_ITEM))
  run(room, [client], 300 * TPS)
  const grass = everything().filter((entity) => entity.kind === 'grass' && Math.abs(entity.x - 8) < 12 && Math.abs(entity.y - 8) < 12)
  assert.ok(grass.length > 3, `it spread (${grass.length})`)
  assert.ok(grass.length <= 16, `but no further than a patch of 15 (${grass.length})`)
})

test('an arrow that comes down over the sea sinks', () => {
  const room = new GameRoom('SINK', 7, { wildAnimals: false, plants: false, animals: true, terrain: { radius: 70 } })
  const client = new TestClient(room, 'Archer')
  // The shore due west of the forest.
  const forest = room.terrain.sites[0]
  let x = forest.x
  while (!isSeaAt(room.terrain, x - 1, forest.y)) x--
  client.player.position = center(x + 1, forest.y)
  run(room, [client], 3)
  client.player.inventory.slots[0] = { item: itemId('bow'), count: 1 }
  client.player.inventory.slots[1] = { item: itemId('arrow'), count: 5 }
  client.command({ k: 'attack', slot: 0, x: client.player.position.x - 20 * SUB, y: client.player.position.y })
  run(room, [client], 3 * TPS)
  assert.equal(client.player.inventory.slots[1].count, 4, 'shot')
  const lying = room.world.allDrops().filter((drop) => drop.item === itemId('arrow'))
  assert.ok(
    lying.every((drop) => !waterAt(room.terrain, Math.floor(drop.x / SUB), Math.floor(drop.y / SUB))),
    'nothing lies on the water',
  )
  assert.equal(lying.length, 0, 'the arrow sank')
})

test('respawning from the menu: back to the world spawn, or to the sleeping bag (refused without one), off any boat, health and things kept', () => {
  const { room, client } = arena('RESPAWN', { 'sleeping-bag': 1, stick: 7 })
  const stranded = center(40, 40)
  client.player.position = { ...stranded }
  client.player.health = 37
  // No sleeping bag yet: refused, and they stay put.
  client.command({ k: 'respawn', at: 'bed' })
  run(room, [client], 2)
  assert.equal(client.results.at(-1)?.why, 'noBed')
  assert.deepEqual(client.player.position, stranded)
  // To the world spawn.
  client.command({ k: 'respawn', at: 'spawn' })
  run(room, [client], 2)
  assert.ok(Math.hypot(client.player.position.x - PLAYER_SPAWN.x, client.player.position.y - PLAYER_SPAWN.y) < SUB, 'at the spawn')
  assert.equal(client.player.health, 37, 'not healed')
  assert.equal(countOf(client.player.inventory, itemId('stick')), 7, 'things kept')
  // A sleeping bag slept in: back to it, from wherever they are (aboard a boat, even).
  client.command({ k: 'place', x: 2, y: 0, slot: 0 })
  run(room, [client], 3)
  const bed = room.world.entityAt(2, 0)!
  client.command({ k: 'use', id: bed.id, slot: -1 })
  run(room, [client], 3)
  const boat = room.boats.add({ kind: 'raft', x: center(40, 40).x, y: center(40, 40).y, angle: 0 })
  client.player.position = { ...stranded }
  client.player.aboard = { boat: boat.id, x: 0, y: 0 }
  client.command({ k: 'respawn', at: 'bed' })
  run(room, [client], 2)
  assert.deepEqual(client.player.position, center(2, 0), 'at the sleeping bag')
  assert.equal(client.player.aboard, undefined, 'off the boat')
})

test('a wolf that is hit backs off and does not bite straight back; once its recoil is over, it comes again', () => {
  const { room, client } = arena('RECOIL')
  client.player.health = 1_000
  const wolf = animalDef('wolf')
  const at = client.player.position
  const biter = room.mobs.animals.spawn(wolf, at.x + Math.round(0.7 * SUB), at.y)
  // On the player, its bite ready.
  room.mobs.animals.damage(biter.id, 0, { x: at.x + 5 * SUB, y: at.y }, room.tick, {}, client.player.id)
  biter.hunt.recoilUntil = 0
  biter.readyAt = 0
  // Hit by the player, as a melee hit lands (knocked back, stunned a moment).
  room.mobs.animals.damage(biter.id, 1, at, room.tick, { knockback: HIT_KNOCKBACK, stun: HIT_STUN }, client.player.id)
  const recoil = biter.hunt.recoilUntil! - room.tick
  assert.ok(recoil >= wolf.hunt!.recoil, 'it recoils')
  let farthest = 0
  for (let tick = 0; tick < recoil - 1; tick++) {
    client.player.position = { ...at }
    run(room, [client], 1)
    farthest = Math.max(farthest, Math.hypot(biter.x - at.x, biter.y - at.y))
  }
  assert.equal(client.player.health, 1_000, 'not bitten while it recoils')
  assert.ok(farthest > 1.2 * SUB, `it backed off (${(farthest / SUB).toFixed(1)} tiles)`)
  for (let tick = 0; tick < 5 * TPS && client.player.health === 1_000; tick++) {
    client.player.position = { ...at }
    run(room, [client], 1)
  }
  assert.ok(client.player.health < 1_000, 'and then it bites again')
})

test('a scarab that is hit does not bite straight back, but does not back off either: it keeps coming at the player', () => {
  const { room, client } = arena('SCARAB-RECOIL')
  client.player.health = 1_000
  const scarab = animalDef('scarab')
  const at = client.player.position
  const biter = room.mobs.animals.spawn(scarab, at.x + Math.round(0.7 * SUB), at.y)
  // On the player, its bite ready, and no roll due for a good while.
  room.mobs.animals.damage(biter.id, 0, { x: at.x + 5 * SUB, y: at.y }, room.tick, {}, client.player.id)
  biter.hunt.recoilUntil = 0
  biter.readyAt = 0
  biter.hunt.rollReadyAt = room.tick + 30 * TPS
  room.mobs.animals.damage(biter.id, 1, at, room.tick, { knockback: HIT_KNOCKBACK, stun: HIT_STUN }, client.player.id)
  const recoil = biter.hunt.recoilUntil! - room.tick
  let farthest = 0
  for (let tick = 0; tick < recoil - 1; tick++) {
    client.player.position = { ...at }
    run(room, [client], 1)
    farthest = Math.max(farthest, Math.hypot(biter.x - at.x, biter.y - at.y))
  }
  assert.equal(client.player.health, 1_000, 'not bitten while it recoils')
  const reach = scarab.halfSize + PLAYER_HALF_SIZE + scarab.hunt!.reach
  assert.ok(farthest < 0.7 * SUB + HIT_KNOCKBACK + 0.25 * SUB, `no further than the hit knocked it (${(farthest / SUB).toFixed(2)} tiles)`)
  const away = (): number => Math.hypot(biter.x - at.x, biter.y - at.y)
  for (let tick = 0; tick < TPS && away() > reach + scarab.hunt!.lunge; tick++) {
    client.player.position = { ...at }
    run(room, [client], 1)
  }
  assert.ok(away() <= reach + scarab.hunt!.lunge + 0.1 * SUB, 'back up to the player, to bite')
})

test('an animal hurt heals by itself once it has gone a while without being hurt, back to whole, and the pages see it', () => {
  const { room, client } = arena('HEALING')
  const cow = animalDef('cow')
  const at = center(4, 4)
  client.player.position = center(2, 2)
  const animal = room.mobs.animals.spawn(cow, at.x, at.y)
  room.mobs.animals.damage(animal.id, Math.floor(cow.hp / 2), client.player.position, room.tick, {}, client.player.id)
  const hurt = animal.hp
  assert.ok(hurt < cow.hp && hurt > 0)
  // Not straight away.
  run(room, [client], 3 * TPS)
  assert.equal(animal.hp, hurt, 'not yet')
  // Hit again: it starts waiting again.
  room.mobs.animals.damage(animal.id, 1, client.player.position, room.tick, {}, client.player.id)
  const again = animal.hp
  run(room, [client], 8 * TPS)
  assert.equal(animal.hp, again, 'still waiting, after the second hit')
  // In time, whole.
  run(room, [client], 40 * TPS)
  assert.equal(animal.hp, cow.hp, 'whole again')
  assert.equal(client.animals.get(animal.id)?.hp, cow.hp, 'and the page sees it')
})
