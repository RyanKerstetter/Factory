import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom, PUSH_ALLOWANCE, PUSH_REFILL } from '@factory/room'
import {
  animalDef,
  BUILDINGS,
  CHUNK_SIZE,
  countOf,
  createEntity,
  itemId,
  KEY_RIGHT,
  KEY_SLOW,
  PLAYER_SPEED,
  STATION_RECIPES,
  isFood,
  isPotion,
  STATION_LAYOUT,
  stepPlayer,
  PLAYER_MAX_HEALTH,
  PLAYER_SPAWN,
  SUB,
  TPS,
  WEAPONS,
  CHARGE_TICKS,
  KEY_CHARGE,
  KEY_LEFT,
  LUNGE_TICKS,
  PUSH_MAX,
  attackTicks,
  chainTicks,
  lungeOf,
  weaponIn,
  pushOf,
  withPush,
  HURT_GRACE_TICKS,
  HP_FROM_DATA,
  AMMO_SLOT,
  ammoFor,
  getItem,
  ITEMS,
  NO_ITEM,
  type Entity,
} from '@factory/shared'
import { itemTip } from '../app/client/src/ui/item-tip.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// Bare ground, no wild animals, a player at the spawn with what was asked for (slot by slot).
function arena(code: string, items: Record<string, number> = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Fighter')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

const attack = (client: TestClient, slot: number, at: { x: number; y: number }): void => {
  client.command({ k: 'attack', slot, x: at.x, y: at.y })
}
// What a hit does to a creature with some armour (never nothing).
const after = (damage: number, armor: number): number => Math.max(1, damage - armor)

test('a basic attack hits what is in front of the player, not behind, and chops the tree in front with an axe', () => {
  const { room, client } = arena('MELEE', { axe: 1 })
  const ahead = room.mobs.animals.spawn(animalDef('cow'), center(1, 0).x, center(1, 0).y)
  const behind = room.mobs.animals.spawn(animalDef('cow'), center(-1, 0).x, center(-1, 0).y)
  room.world.addEntity(createEntity(900, 'tree', 1, 1, 0, 0))
  attack(client, 0, center(2, 0.5))
  run(room, [client], 3)
  const axe = WEAPONS.get('axe')!
  assert.equal(ahead.hp, animalDef('cow').hp - after(axe.damage, animalDef('cow').armor))
  assert.equal(behind.hp, animalDef('cow').hp, 'the one behind is untouched')
  assert.equal((room.world.entity(900) as { hp: number }).hp, BUILDINGS.tree.maxHp - axe.harvest, 'the tree in the swing was chopped')
})

test('every weapon shares one cooldown, and attacking slows the player', () => {
  const { room, client } = arena('COOL', { club: 1, knife: 1 })
  attack(client, 0, center(2, 0))
  attack(client, 1, center(2, 0))
  run(room, [client], 3)
  assert.deepEqual(
    client.results.map((result) => result.why ?? 'ok'),
    ['ok', 'tooSoon'],
  )
  const free = stepPlayer({ x: 0, y: 0 }, KEY_RIGHT)
  const slowed = stepPlayer({ x: 0, y: 0 }, KEY_RIGHT | KEY_SLOW)
  assert.equal(free.x, PLAYER_SPEED)
  assert.ok(slowed.x < free.x && slowed.x > free.x / 2)
})

test('a bow shoots an arrow after a short windup, no charging: it hits the animal it flies at; one that misses lands to be picked up', () => {
  const { room, client } = arena('BOW', { bow: 1, arrow: 3 })
  const target = room.mobs.animals.spawn(animalDef('cow'), center(5, 0).x, center(5, 0).y)
  target.stunnedUntil = Number.MAX_SAFE_INTEGER
  const bow = WEAPONS.get('bow')!
  attack(client, 0, center(5, 0))
  run(room, [client], 3)
  assert.equal(countOf(client.player.inventory, itemId('arrow')), 2, 'the arrow is taken at once')
  assert.equal(target.hp, animalDef('cow').hp, 'but does not fly until the bow is drawn')
  run(room, [client], bow.windup + 20)
  assert.equal(target.hp, animalDef('cow').hp - after(bow.damage, animalDef('cow').armor))
  run(room, [client], bow.cooldown)
  attack(client, 0, center(0, -10))
  run(room, [client], 60)
  assert.ok(
    room.world.allDrops().some((drop) => drop.item === itemId('arrow')),
    'the missed arrow lies on the ground',
  )
})

test('a bow shoots the arrows in the ammo slot (if it shoots those), else the first kind of its arrows the player has; a poison arrow poisons what it hits, a plain one does not', () => {
  const poison = getItem(itemId('poison-arrow')).ammo?.poison
  assert.ok(poison && poison.perSecond > 0, 'a poison arrow poisons')
  const bow = WEAPONS.get('bow')!
  const { room, client } = arena('POISONSHOT', { bow: 1, arrow: 2, 'poison-arrow': 2 })
  const inventory = client.player.inventory
  assert.equal(ammoFor(bow, inventory), itemId('arrow'), 'both carried: the plain ones first')
  inventory.slots[AMMO_SLOT] = { item: itemId('poison-arrow'), count: 2 }
  inventory.slots[2] = { item: NO_ITEM, count: 0 }
  assert.equal(ammoFor(bow, inventory), itemId('poison-arrow'), 'the ones in the ammo slot')
  const cow = (x: number, y: number) => {
    const one = room.mobs.animals.spawn(animalDef('cow'), center(x, y).x, center(x, y).y)
    one.stunnedUntil = Number.MAX_SAFE_INTEGER
    return one
  }
  const hit = animalDef('cow').hp - after(bow.damage, animalDef('cow').armor)
  const first = cow(5, 0)
  attack(client, 0, center(5, 0))
  run(room, [client], bow.windup + 20)
  assert.equal(countOf(inventory, itemId('poison-arrow')), 1, 'a poison arrow shot')
  assert.ok(first.hp <= hit, 'it hit')
  run(room, [client], poison.ticks + TPS)
  assert.ok(first.hp < hit, `and poisoned: ${first.hp} of ${hit} left after the hit`)
  // The ammo slot empty: a plain arrow, which only hits.
  inventory.slots[AMMO_SLOT] = { item: NO_ITEM, count: 0 }
  const second = cow(0, 5)
  attack(client, 0, center(0, 5))
  run(room, [client], bow.windup + 20 + poison.ticks + TPS)
  assert.equal(countOf(inventory, itemId('arrow')), 1, 'a plain arrow shot')
  assert.equal(second.hp, hit, 'and it does not poison')
})

test('a crossbow shoots poison bolts as well as bolts, and a poison bolt poisons what it hits; poison bolts are made at the oak workbench, and the poison potion at the alchemy table, which is not drunk', () => {
  const potion = itemId('poison-potion')
  const bolts = itemId('poison-bolt')
  assert.ok(
    STATION_RECIPES['alchemy-table'].some((recipe) => recipe.output === potion),
    'the poison potion is made at the alchemy table',
  )
  assert.ok(
    STATION_RECIPES['oak-workbench'].some((recipe) => recipe.output === bolts),
    'poison bolts at the oak workbench',
  )
  assert.ok(!isPotion(potion) && !isFood(potion), 'the poison potion is not drunk')
  const crossbow = WEAPONS.get('bronze-crossbow')!
  assert.ok(crossbow.ammo?.includes(bolts), 'a crossbow shoots them')
  const poison = getItem(bolts).ammo?.poison
  assert.ok(poison && poison.perSecond > 0, 'a poison bolt poisons')
  const { room, client } = arena('POISONBOLT', { 'bronze-crossbow': 1 })
  client.player.inventory.slots[AMMO_SLOT] = { item: bolts, count: 2 }
  assert.equal(ammoFor(crossbow, client.player.inventory), bolts)
  // A cow standing still, with health enough to take the bolt and the poison.
  const cow = room.mobs.animals.spawn(animalDef('cow'), center(5, 0).x, center(5, 0).y)
  cow.stunnedUntil = Number.MAX_SAFE_INTEGER
  cow.hp = cow.maxHp = 10 * (crossbow.damage + poison.perSecond * poison.ticks)
  const hit = cow.hp - after(crossbow.damage, animalDef('cow').armor)
  attack(client, 0, center(5, 0))
  run(room, [client], crossbow.windup + 20)
  assert.equal(countOf(client.player.inventory, bolts), 1, 'a poison bolt shot')
  assert.ok(cow.hp <= hit, 'it hit')
  run(room, [client], poison.ticks + TPS)
  assert.ok(cow.hp < hit, `and poisoned: ${cow.hp} of ${hit} left after the hit`)
})

test('ammo.json is only for ammunition; a poison arrow says nothing of its poison, only its name', () => {
  for (const item of ITEMS) if (item.ammo) assert.ok(item.tags.includes('ammo'), `${item.key} is ammunition`)
  assert.deepEqual(itemTip(itemId('poison-arrow')).split('\n'), [getItem(itemId('poison-arrow')).name])
})

test('with PvP on, a poison arrow poisons the player it hits, and they are told', () => {
  const room = new GameRoom('PVPPOISON', 11, { wildAnimals: false, plants: false, animals: false })
  const host = new TestClient(room, 'Host')
  const guest = new TestClient(room, 'Guest')
  run(room, [host, guest], 5)
  const bow = WEAPONS.get('bow')!
  host.player.inventory.slots[0] = { item: itemId('bow'), count: 1 }
  host.player.inventory.slots[AMMO_SLOT] = { item: itemId('poison-arrow'), count: 3 }
  guest.player.position = { x: host.player.position.x + 5 * SUB, y: host.player.position.y }
  run(room, [host, guest], 2)
  attack(host, 0, guest.player.position)
  run(room, [host, guest], bow.windup + 20)
  assert.ok(guest.player.health < PLAYER_MAX_HEALTH, 'hit')
  assert.ok(
    guest.effects.some(([kind]) => kind === 'poison'),
    'poisoned, and told so',
  )
})

test('there are no right-click attacks: every hit a player lands knocks a creature back and stuns it for a moment', () => {
  const { room, client } = arena('KNOCK', { club: 1 })
  const cow = room.mobs.animals.spawn(animalDef('cow'), center(1, 0).x, center(1, 0).y)
  const startX = cow.x
  attack(client, 0, center(3, 0))
  run(room, [client], 2)
  assert.ok(cow.stunnedUntil > room.tick, 'stunned')
  run(room, [client], 6)
  assert.ok(cow.x - startX > SUB / 4, `knocked back (${(cow.x - startX) / SUB} tiles)`)
})

test('an animal that is hit runs away from whoever hit it', () => {
  const { room, client } = arena('FLEE')
  const chicken = room.mobs.animals.spawn(animalDef('chicken'), center(1, 0).x, center(1, 0).y)
  attack(client, -1, center(2, 0))
  run(room, [client], 2 * TPS)
  assert.ok(chicken.x > center(3, 0).x, `it ran off (${chicken.x / SUB})`)
})

test('a cow hurt by a player angers the bulls near it: they charge fast for a while, then slow down, butt the player, and once left far enough behind calm down and walk back', () => {
  const { room, client } = arena('BULLS', { club: 1 })
  client.player.health = 100_000
  const guard = animalDef('cow').guard!
  const me = client.player.position
  const at = (dx: number): { x: number; y: number } => ({ x: me.x + dx * SUB, y: me.y })
  const cow = room.mobs.animals.spawn(animalDef('cow'), at(1).x, at(1).y, { sex: 'f' })
  const bull = room.mobs.animals.spawn(animalDef('cow'), at(-7).x, at(-7).y, { sex: 'm' })
  const farBull = room.mobs.animals.spawn(animalDef('cow'), at(-7 - guard.radius / SUB - 6).x, at(0).y, { sex: 'm' })
  run(room, [client], TPS)
  const start = { x: bull.x, y: bull.y }
  attack(client, 0, at(2))
  run(room, [client], 2)
  assert.ok(cow.hp < animalDef('cow').hp, 'the cow was hit')
  assert.equal(bull.target, client.player.id, 'the bull near it is angry')
  assert.equal(farBull.target, 0, 'not one further off')
  // Fast at first.
  let was = bull.x
  run(room, [client], 10)
  assert.ok(bull.x - was >= 10 * Math.round(animalDef('cow').speed * guard.pace) * 0.8, `charging (${bull.x - was} units in 10 ticks)`)
  // It butts them.
  for (let i = 0; i < 4 * TPS && client.player.health === 100_000; i++) run(room, [client], 1)
  assert.ok(client.player.health < 100_000, 'butted')
  // After its fast while, slower.
  run(room, [client], guard.fast)
  client.player.position = { x: bull.x + 6 * SUB, y: bull.y }
  run(room, [client], 1)
  was = bull.x
  run(room, [client], 10)
  const slow = bull.x - was
  assert.ok(slow > 0 && slow <= 10 * Math.round(animalDef('cow').speed * guard.slowPace) * 1.2, `slower now (${slow} units in 10 ticks)`)
  // Out of its leash: it calms down and walks back to where it was angered.
  client.player.position = { x: bull.x + guard.leash + 4 * SUB, y: bull.y }
  run(room, [client], 2)
  assert.equal(bull.target, 0, 'calmed down')
  client.player.position = { x: start.x, y: start.y - 40 * SUB }
  for (let i = 0; i < 20 && Math.hypot(bull.x - start.x, bull.y - start.y) > SUB; i++) run(room, [client], TPS)
  assert.ok(Math.hypot(bull.x - start.x, bull.y - start.y) <= SUB, 'back where it was')
})

test('a hungry animal goes for the nearest grass in reach, every time', () => {
  const room = new GameRoom('HUNGRY', 11, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Watcher')
  run(room, [client], 5)
  room.world.addEntity(createEntity(800, 'grass', 9, 0, 0, 0))
  const cow = room.mobs.animals.spawn(animalDef('cow'), center(0, 0).x, center(0, 0).y)
  cow.life.hunger = animalDef('cow').life.hungryAt
  run(room, [client], 5)
  assert.equal(room.mobs.animals.info(cow).doing, 'going to grass')
})

test('a spear needs a knife: Craft puts the player’s knife into the oak workbench’s tool slot, and it is not used up', () => {
  const { room, client } = arena('SPEARS', { 'oak-workbench': 1, 'oak-log': 2 })
  client.command({ k: 'place', x: 2, y: 2, slot: 0 })
  run(room, [client], 5)
  const bench = room.world.entityAt(2, 2)!
  const spear = STATION_RECIPES['oak-workbench'].find((recipe) => recipe.output === itemId('wood-spear'))!
  client.command({ k: 'put', id: bench.id, item: itemId('oak-log'), max: 2 })
  client.command({ k: 'work', id: bench.id, recipe: spear.number })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'needsTool', 'no knife anywhere')
  // A knife on the player is enough: it goes into the oak workbench's tool slot.
  client.player.inventory.slots[5] = { item: itemId('knife'), count: 1 }
  client.command({ k: 'work', id: bench.id, recipe: spear.number })
  run(room, [client], spear.ticks + 5)
  assert.equal(client.results.at(-1)?.ok, true)
  const slots = (room.world.entity(bench.id) as { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots
  assert.equal(slots[STATION_LAYOUT['oak-workbench'].output].item, itemId('wood-spear'))
  assert.equal(slots[STATION_LAYOUT['oak-workbench'].tool!].item, itemId('knife'), 'the knife is in the tool slot, still there')
  assert.equal(countOf(client.player.inventory, itemId('knife')), 0)
})

test('a campfire warms a barrel over a chunk edge, and pages agree', () => {
  const { room, client } = arena('EDGE')
  // A fire on the last column of chunk 0 and a barrel on the first of chunk 1.
  const fire = createEntity(901, 'campfire', CHUNK_SIZE - 1, 3, 0, 0) as Entity &
    Record<string, number> & { inv: { slots: Array<{ item: number; count: number }> } }
  fire.inv.slots[0] = { item: itemId('charcoal'), count: 20 }
  fire.lit = 1
  room.world.addEntity(fire)
  room.world.addEntity(createEntity(902, 'barrel', CHUNK_SIZE, 3, 0, 0))
  client.player.position = center(CHUNK_SIZE, 3)
  run(room, [client], 5)
  room.resendChunk(client.player, 0)
  room.resendChunk(client.player, room.world.chunkOfEntity(902)!)
  run(room, [client], 30 * TPS)
  const barrel = room.world.entity(902) as unknown as { heat: number; border: number }
  assert.ok(barrel.border >= 700, `heat crossed the edge (${barrel.border})`)
  assert.ok(barrel.heat >= 700)
  assert.deepEqual(differingChunks(room, client), [])
})

test('a basic attack hits every plant and rock in its swing, not just the nearest', () => {
  const { room, client } = arena('MULTI', { axe: 1 })
  room.world.addEntity(createEntity(910, 'bush', 1, 0, 0, 0))
  room.world.addEntity(createEntity(911, 'bush', 1, 1, 0, 0))
  attack(client, 0, center(2, 0.5))
  run(room, [client], 3)
  const axe = WEAPONS.get('axe')!
  for (const id of [910, 911]) assert.equal((room.world.entity(id) as { hp: number }).hp, 10 - axe.harvest, `bush ${id} was hit`)
})

test('no weapon touches a placed building: it only comes down to the building hammer, a swing a hit', () => {
  const { room, client } = arena('HEAL', { axe: 1, 'building-hammer': 1 })
  const kinds = ['fence', 'gate', 'stump', 'plot', 'feeder', 'oak-workbench', 'campfire', 'barrel', 'rack', 'chest'] as const
  // Three tiles apart, so each swing reaches one.
  kinds.forEach((kind, i) => room.world.addEntity(createEntity(920 + i, kind, 1, i * 3 - 12, 0, 0)))
  for (const [i, kind] of kinds.entries()) {
    client.player.position = center(0, i * 3 - 12)
    attack(client, 0, center(1, i * 3 - 12))
    run(room, [client], WEAPONS.get('axe')!.cooldown + 1)
    assert.equal((room.world.entity(920 + i) as { hp: number } | undefined)?.hp, BUILDINGS[kind].maxHp, `the axe did nothing to the ${kind}`)
    client.hammerDown(920 + i, 1, BUILDINGS[kind].maxHp)
    assert.equal(room.world.entity(920 + i), undefined, `the ${kind} came down in ${BUILDINGS[kind].maxHp} swings`)
  }
})

test('the building hammer takes at least two swings to bring down anything a player built: one leaves it standing', () => {
  const { room, client } = arena('TWICE', { 'building-hammer': 1 })
  const built = HP_FROM_DATA.filter((kind) => BUILDINGS[kind].breakable)
  assert.ok(built.length > 0)
  for (const [i, kind] of built.entries()) {
    const id = 960 + i
    room.world.addEntity(createEntity(id, kind, 1, 0, 0, 0))
    client.command({ k: 'hammer', x: 1, y: 0, slot: 0 })
    run(room, [client], 2)
    assert.ok(client.results.at(-1)?.ok, `the ${kind} was swung at`)
    assert.ok(room.world.entity(id), `the ${kind} still stands after one swing`)
    client.hammerDown(id, 0, BUILDINGS[kind].maxHp)
    assert.equal(room.world.entity(id), undefined, `the ${kind} came down in ${BUILDINGS[kind].maxHp} swings`)
  }
})

test('an attack is judged against where the player saw the animals, up to half a second back', () => {
  const { room, client } = arena('REWIND')
  const chicken = room.mobs.animals.spawn(animalDef('chicken'), center(1, 0).x, center(1, 0).y)
  // Kept from wandering off by itself, so only the test moves it.
  chicken.stunnedUntil = Number.MAX_SAFE_INTEGER
  run(room, [client], 2)
  // It moves out of the punch before the punch gets to the server.
  chicken.y = center(1, 3).y
  run(room, [client], 2)
  const hp = animalDef('chicken').hp
  client.command({ k: 'attack', slot: -1, x: center(3, 0).x, y: center(3, 0).y })
  run(room, [client], 3)
  assert.equal(chicken.hp, hp, 'judged where it is now, it is missed')
  run(room, [client], TPS)
  client.command({ k: 'attack', slot: -1, x: center(3, 0).x, y: center(3, 0).y, seen: room.tick - 2 })
  run(room, [client], 3)
  assert.equal(chicken.hp, hp, 'it has been in its new place for a while, so where the player saw it, it is not')
  // Past the cooldown, it comes back in front of the player, is seen there, and moves away again.
  run(room, [client], TPS)
  chicken.y = center(1, 0).y
  run(room, [client], 2)
  const sawIt = room.tick
  chicken.y = center(1, 3).y
  run(room, [client], 2)
  client.command({ k: 'attack', slot: -1, x: center(3, 0).x, y: center(3, 0).y, seen: sawIt })
  run(room, [client], 3)
  assert.equal(chicken.hp, hp - after(WEAPONS.get('hand')!.damage, animalDef('chicken').armor), 'judged where the player saw it, it is hit')
})

test('with PvP on, players hurt each other, and one knocked out wakes up at the spawn healed; only the host turns it off', () => {
  const room = new GameRoom('PVP', 11, { wildAnimals: false, plants: false, animals: false })
  const host = new TestClient(room, 'Host')
  const guest = new TestClient(room, 'Guest')
  run(room, [host, guest], 5)
  guest.player.position = { x: host.player.position.x + SUB, y: host.player.position.y }
  const punch = (client: TestClient, at: { x: number; y: number }): void => {
    client.command({ k: 'attack', slot: -1, x: at.x, y: at.y })
  }
  punch(host, guest.player.position)
  run(room, [host, guest], 3)
  assert.equal(guest.player.health, PLAYER_MAX_HEALTH - WEAPONS.get('hand')!.damage, 'a punch hurts')
  // Down to nothing: back at the spawn, healed.
  guest.player.health = 1
  run(room, [host, guest], TPS)
  punch(host, guest.player.position)
  run(room, [host, guest], 3)
  assert.equal(guest.player.health, PLAYER_MAX_HEALTH)
  // At the spawn (nudged off the host, who stands there too).
  assert.ok(Math.hypot(guest.player.position.x - PLAYER_SPAWN.x, guest.player.position.y - PLAYER_SPAWN.y) < SUB, 'back at the spawn')
  // Only the host changes it.
  guest.command({ k: 'pvp', on: false })
  run(room, [host, guest], 3)
  assert.equal(guest.results.at(-1)?.why, 'notHost')
  host.command({ k: 'pvp', on: false })
  run(room, [host, guest], TPS)
  guest.player.position = { x: host.player.position.x + SUB, y: host.player.position.y }
  run(room, [host, guest], 2)
  punch(host, guest.player.position)
  run(room, [host, guest], 3)
  assert.equal(guest.player.health, PLAYER_MAX_HEALTH, 'with PvP off, nothing')
})

// A charged attack: the button held down (`charge`), long enough, then let go towards a point.
const chargedAttack = (room: GameRoom, client: TestClient, slot: number, at: { x: number; y: number }, held?: number): void => {
  client.command({ k: 'charge', slot })
  run(room, [client], held ?? weaponIn(client.player.inventory, slot).charged?.charge ?? CHARGE_TICKS)
  client.command({ k: 'attack', slot, x: at.x, y: at.y, charged: 1 })
}

test('a player who was just hurt is not hurt again for a moment: no being hit over and over at once', () => {
  const room = new GameRoom('GRACE', 11, { wildAnimals: false, plants: false, animals: false })
  const a = new TestClient(room, 'Host')
  const b = new TestClient(room, 'Guest')
  run(room, [a, b], 5)
  b.player.position = { x: a.player.position.x + SUB, y: a.player.position.y }
  const punch = (): void => {
    a.command({ k: 'attack', slot: -1, x: b.player.position.x, y: b.player.position.y })
  }
  const fist = WEAPONS.get('hand')!
  punch()
  run(room, [a, b], fist.cooldown + 1)
  b.player.position = { x: a.player.position.x + SUB, y: a.player.position.y }
  punch()
  run(room, [a, b], 2)
  assert.equal(b.player.health, PLAYER_MAX_HEALTH - fist.damage, 'the second punch, inside the grace, does nothing')
  run(room, [a, b], HURT_GRACE_TICKS)
  b.player.position = { x: a.player.position.x + SUB, y: a.player.position.y }
  punch()
  run(room, [a, b], 2)
  assert.equal(b.player.health, PLAYER_MAX_HEALTH - 2 * fist.damage, 'after it, a punch hurts again')
})

test('a charged attack needs the button held down for half a second; the tools have none, and hit standing still', () => {
  const { room, client } = arena('SPIN', { club: 1, axe: 1 })
  // Not held long enough: refused.
  chargedAttack(room, client, 0, center(2, 0), CHARGE_TICKS - 5)
  run(room, [client], 2)
  assert.equal(client.results.at(-1)?.why, 'tooSoon')
  // The knife, axe and pickaxe: no charged attack (held down, they just go on hitting), and no step forward.
  for (const key of ['knife', 'axe', 'pickaxe']) {
    const tool = WEAPONS.get(key)!
    assert.equal(tool.charged, undefined, `${key}: nothing charged`)
    assert.equal(lungeOf(tool, false), undefined, `${key}: no step`)
  }
  const cow = animalDef('cow')
  const ahead = room.mobs.animals.spawn(cow, client.player.position.x + SUB, client.player.position.y)
  ahead.vx = ahead.vy = 0
  const from = { ...client.player.position }
  run(room, [client], 30)
  client.command({ k: 'attack', slot: 1, x: from.x + 4 * SUB, y: from.y })
  run(room, [client], 10)
  assert.deepEqual(client.player.position, from, 'the axe does not move the player')
  assert.ok(ahead.hp < cow.hp, 'but it still hurts')
})

test('a spear held down is thrown: it sticks in the ground where it comes down, and a hit knocks it loose to be picked up again', () => {
  const { room, client } = arena('THROW', { 'wood-spear': 2 })
  const spear = WEAPONS.get('wood-spear')!.charged!
  assert.equal(spear.kind, 'throw')
  const from = { ...client.player.position }
  chargedAttack(room, client, 0, { x: from.x + 10 * SUB, y: from.y })
  run(room, [client], 2)
  assert.equal(countOf(client.player.inventory, itemId('wood-spear')), 1, 'one of the two thrown')
  run(room, [client], Math.ceil(spear.range / spear.speed) + 5)
  const stuck = [...room.world.chunkIds]
    .flatMap((id) => room.world.chunk(id)!.entities)
    .find((entity) => entity.kind === 'loose' && entity.item === itemId('wood-spear'))
  assert.ok(stuck, 'it stands in the ground')
  const out = Math.abs(stuck!.x * SUB + SUB / 2 - from.x) / SUB
  assert.ok(Math.abs(out - spear.range / SUB) <= 1.5, `about its range away (${out.toFixed(1)} tiles)`)
  assert.deepEqual(differingChunks(room, client), [], 'the pages see it too')
  // Walk up to it and hit it: back in hand.
  client.player.position = center(stuck!.x - 1, stuck!.y)
  run(room, [client], WEAPONS.get('wood-spear')!.cooldown)
  attack(client, -1, center(stuck!.x, stuck!.y))
  run(room, [client], 5)
  assert.equal(room.world.entity(stuck!.id), undefined, 'knocked loose')
  client.gather()
  assert.equal(countOf(client.player.inventory, itemId('wood-spear')), 2, 'and picked up again')
})

test('a bow drawn while the button is held shoots at once, harder and faster', () => {
  const { room, client } = arena('DRAW', { bow: 1, arrow: 5 })
  const bow = WEAPONS.get('bow')!
  assert.ok(bow.charged!.damage > bow.damage && bow.charged!.speed > bow.speed)
  const cow = animalDef('cow')
  const target = room.mobs.animals.spawn(cow, client.player.position.x + 8 * SUB, client.player.position.y)
  chargedAttack(room, client, 0, { x: target.x, y: target.y })
  run(room, [client], 2)
  assert.ok(
    room.combat.inChunks(client.player.page.chunks, room.tick).some(([, item]) => item === itemId('arrow')),
    'it flies at once, no windup',
  )
  run(room, [client], 10)
  assert.equal(target.hp, cow.hp - after(bow.charged!.damage, cow.armor))
})

test('a shot still being drawn is called off when its player is knocked out, and the arrow is theirs again', () => {
  const { room, client } = arena('CALLOFF', { bow: 1, arrow: 5 })
  assert.ok(WEAPONS.get('bow')!.windup > 3, 'a bow takes a while to draw')
  attack(client, 0, { x: client.player.position.x + 5 * SUB, y: client.player.position.y })
  run(room, [client], 2)
  assert.equal(countOf(client.player.inventory, itemId('arrow')), 4, 'the arrow is on the string')
  client.player.position = { x: client.player.position.x + 4 * SUB, y: client.player.position.y }
  room.testing.hurtPlayer(client.player.id, 100_000, client.player.position)
  assert.equal(countOf(client.player.inventory, itemId('arrow')), 5, 'and back in the quiver')
  let flew = false
  for (let i = 0; i < 2 * TPS; i++) {
    run(room, [client], 1)
    flew ||= room.combat.inChunks(client.player.page.chunks, room.tick).length > 0
  }
  assert.equal(flew, false, 'nothing is shot from where they wake')
  assert.equal(countOf(client.inventory!, itemId('arrow')), 5, 'and their page knows')
})

test('an arrow on the string goes home with a player who leaves', () => {
  const { room, client } = arena('LEAVEDRAW', { bow: 1, arrow: 5 })
  attack(client, 0, { x: client.player.position.x + 5 * SUB, y: client.player.position.y })
  run(room, [client], 2)
  room.leave(client.player)
  const back = new TestClient(room, 'Fighter')
  assert.equal(countOf(back.player.inventory, itemId('arrow')), 5)
})

test('a deer dies to one thrown spear (any spear) or one charged arrow from a bow, but not to one plain arrow from it', () => {
  // A deer put down just ahead of what the player let fly (one that has seen the player runs, and a deer outruns a
  // spear), and whether the one blow killed it.
  const kills = (code: string, weapon: string, charged: boolean): boolean => {
    const { room, client } = arena(code, { [weapon]: 1, arrow: 1 })
    if (charged) {
      client.command({ k: 'charge', slot: 0 })
      run(room, [client], weaponIn(client.player.inventory, 0).charged!.charge)
    }
    const from = client.player.position
    client.command({ k: 'attack', slot: 0, x: from.x + 10 * SUB, y: from.y, ...(charged ? { charged: 1 as const } : {}) })
    let flying: number[] | undefined
    for (let tick = 0; tick < TPS && !flying; tick++) {
      run(room, [client], 1)
      flying = room.combat.inChunks(client.player.page.chunks, room.tick).find(([, , , , ended]) => ended === 0)
    }
    assert.ok(flying, `${weapon}: it flies`)
    const deer = room.mobs.animals.spawn(animalDef('deer'), flying[2] + SUB, flying[3])
    run(room, [client], TPS)
    assert.ok(
      client.results.every((result) => result.ok),
      `${weapon}: ${client.results.map((result) => result.why ?? 'ok').join(', ')}`,
    )
    assert.ok(room.mobs.animals.get(deer.id) === undefined || room.mobs.animals.get(deer.id)!.hp < animalDef('deer').hp, `${weapon}: it was hit`)
    return room.mobs.animals.get(deer.id) === undefined
  }
  const spears = [...WEAPONS.entries()].filter(([, weapon]) => weapon.charged?.kind === 'throw').map(([key]) => key)
  assert.ok(spears.length > 0, 'there are spears to throw')
  for (const spear of spears) assert.ok(kills(`THROW-${spear}`, spear, true), `one ${spear} thrown kills it`)
  assert.ok(kills('DRAWN', 'bow', true), 'one charged arrow kills it')
  assert.ok(!kills('LOOSED', 'bow', false), 'one plain arrow does not')
})

test('melee attacks step the player forward, a pushed input moves the same on the page and the server, and the server only lets a player push so far', () => {
  // A push moves along its angle, not where the keys say.
  const pushed = stepPlayer({ x: 0, y: 0 }, withPush(KEY_LEFT, 0, WEAPONS.get('club')!.lunge / LUNGE_TICKS))
  assert.ok(pushed.x > 0 && pushed.y === 0, 'forward, though the player held left')
  assert.ok(Math.abs(pushOf(withPush(0, Math.PI / 2, PUSH_MAX))!.dy - PUSH_MAX) <= 1)
  // Charging slows the player down.
  assert.ok(stepPlayer({ x: 0, y: 0 }, KEY_RIGHT | KEY_CHARGE).x < stepPlayer({ x: 0, y: 0 }, KEY_RIGHT | KEY_SLOW).x)
  // The server plays pushes, up to the allowance.
  const { room, client } = arena('PUSH')
  const start = { ...client.player.position }
  const inputs: Array<[number, number]> = []
  for (let seq = 1; seq <= 60; seq++) inputs.push([seq, withPush(0, 0, PUSH_MAX)])
  for (const input of inputs) {
    room.receiveInputs(client.player, [input])
    run(room, [client], 1)
  }
  const went = (client.player.position.x - start.x) / SUB
  assert.ok(went > 3, `it moves (${went.toFixed(1)} tiles)`)
  // No further than the allowance and what refills of it over those two seconds (a tick's grace for rounding).
  const most = (PUSH_ALLOWANCE + Math.round(PUSH_REFILL / TPS) * 60 + PUSH_MAX) / SUB
  assert.ok(most < (60 * PUSH_MAX) / SUB, 'the allowance is less than sixty full pushes')
  assert.ok(went <= most, `but no further than the allowance lets it (${went.toFixed(1)} of ${most.toFixed(1)} tiles)`)
})

test('a lunging attack comes out from where the lunge takes the player, not from where they stood', () => {
  const { room, client } = arena('LUNGEHIT', { 'fist-wraps': 1 })
  const wraps = WEAPONS.get('fist-wraps')!
  const cow = animalDef('cow')
  // Just out of reach from where the player stands, within it once they have stepped forward.
  const start = { ...client.player.position }
  const far = wraps.range + cow.halfSize + wraps.lunge / 2
  const target = room.mobs.animals.spawn(cow, start.x + far, start.y)
  target.stunnedUntil = Number.MAX_SAFE_INTEGER
  run(room, [client], 2)
  const first = client.player.input.lastPlayed + 1
  // The attack at the last of the lunge's steps (as the page sends it), then the steps.
  client.command({ k: 'attack', slot: 0, x: start.x + 4 * SUB, y: start.y, at: first + LUNGE_TICKS - 1 })
  for (let i = 0; i < LUNGE_TICKS; i++) {
    room.receiveInputs(client.player, [[first + i, withPush(0, 0, wraps.lunge / LUNGE_TICKS)]])
    run(room, [client], 1)
  }
  run(room, [client], 3)
  assert.ok(client.player.position.x - start.x >= wraps.lunge - 2, 'it stepped forward')
  assert.ok(target.hp < cow.hp, 'and hit from there')
})

test("a lunge's hit comes out lungeHit of the way through it, and its end lag is a slide of endLag ticks after it", () => {
  for (const weapon of WEAPONS.values()) {
    const lunge = lungeOf(weapon, false)
    if (!lunge) continue
    assert.ok(weapon.lungeHit >= 0 && weapon.lungeHit <= 1, weapon.key)
    assert.equal(lunge.hit, Math.round(weapon.lungeHit * LUNGE_TICKS), `${weapon.key}: the hit's step`)
    assert.equal(lunge.brake, weapon.endLag, `${weapon.key}: its end lag`)
  }
})

test('the next step of an attack sequence can follow its chain after the one before, in its end lag; starting over waits out the cooldown', (t) => {
  if (![...WEAPONS.values()].some((w) => w.combo)) return t.skip('no weapon has an attack sequence ("comboSteps" is 1 in data/items/weapons.json)')
  // A sequence of lunges with end lags, each with a cooldown well past its lunge.
  const weapon = [...WEAPONS.values()].find((w) => w.combo?.steps.every((s) => s.lunge > 0 && s.endLag > 0 && attackTicks(s, false) > chainTicks(s) + 8))
  assert.ok(weapon, 'a weapon with such a sequence')
  const steps = weapon.combo!.steps
  const { room, client } = arena('CHAIN', { [weapon.key]: 1 })
  const ahead = { x: client.player.position.x + 3 * SUB, y: client.player.position.y }
  // An attack sent: the tick it was made at, if it was (commands take a tick or two to arrive).
  const strike = (step: number): number | undefined => {
    const before = client.player.attackReadyAt
    client.command({ k: 'attack', slot: 0, x: ahead.x, y: ahead.y, ...(step ? { step } : {}) })
    for (let i = 0; i < 5; i++) {
      run(room, [client], 1)
      if (client.player.attackReadyAt !== before) return client.player.attackReadyAt - attackTicks(steps[step], false)
    }
    return undefined
  }
  const untilChain = (): void => run(room, [client], Math.max(0, client.player.combo!.at - room.tick))
  let made = strike(0)!
  assert.notEqual(made, undefined, 'the first step')
  for (let step = 1; step < steps.length; step++) {
    untilChain()
    const next = strike(step)
    assert.ok(next !== undefined, `step ${step + 1} follows once the lunge before is over`)
    assert.ok(next < made + chainTicks(steps[step - 1]) + steps[step - 1].endLag, `within the end lag of the one before (ticks ${made} and ${next})`)
    made = next
  }
  // After the last step it starts over: not straight away, only once the cooldown is over.
  untilChain()
  assert.equal(strike(0), undefined, 'not straight after the last step')
  run(room, [client], Math.max(0, client.player.attackReadyAt - room.tick))
  assert.notEqual(strike(0), undefined, 'once the cooldown is over')
})

test('a weapon with an attack sequence goes on to its next step only if attacked again within its window, and starts over after the last', (t) => {
  if (!WEAPONS.get('wood-spear')?.combo) return t.skip('the wooden spear has no attack sequence ("comboSteps" is 1 in data/items/weapons.json)')
  const { room, client } = arena('COMBO', { 'wood-spear': 1 })
  const spear = WEAPONS.get('wood-spear')!
  const combo = spear.combo!
  assert.ok(combo.steps.length >= 2, 'the spear has a sequence')
  const ahead = { x: client.player.position.x + 2 * SUB, y: client.player.position.y }
  const strike = (step: number | undefined): void => {
    client.command({ k: 'attack', slot: 0, x: ahead.x, y: ahead.y, ...(step === undefined ? {} : { step }) })
    run(room, [client], 3)
  }
  // The next step can be made once the lunge before is over; starting over, once the cooldown is.
  const ready = (): void => run(room, [client], Math.max(0, client.player.attackReadyAt - room.tick))
  const chain = (): void => run(room, [client], Math.max(0, client.player.combo!.at - room.tick))
  strike(undefined)
  assert.equal(client.player.combo?.step, 0)
  for (let step = 1; step < combo.steps.length; step++) {
    chain()
    strike(step)
    assert.equal(client.player.combo?.step, step, 'made in time, the next step')
  }
  ready()
  strike(1)
  assert.equal(client.player.combo?.step, 0, 'after the last, the first again (a step skipped is not let through)')
  // Left too long, it starts over.
  ready()
  run(room, [client], combo.window + 10)
  strike(1)
  assert.equal(client.player.combo?.step, 0, 'too late: the first again')
  // A charged attack starts it over too.
  ready()
  client.command({ k: 'charge', slot: 0 })
  run(room, [client], spear.charged!.charge + 2)
  client.command({ k: 'attack', slot: 0, x: ahead.x, y: ahead.y, charged: 1 })
  run(room, [client], 3)
  assert.equal(client.player.combo, undefined)
})
