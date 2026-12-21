import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import { HIT_KNOCKBACK } from '../apps/server/src/combat.ts'
import {
  animalDef,
  attackTicks,
  BARREL_CAPACITY,
  BARREL_RECIPES,
  fireRecipes,
  LIQUIDS,
  countOf,
  getItem,
  itemId,
  lungeOf,
  PUSH_MAX,
  STATION_LAYOUT,
  STATION_RECIPES,
  SUB,
  TPS,
  travelTicks,
  WEAPONS,
  withPush,
  type Entity,
  type StationKind,
} from '../packages/shared/src/index.ts'
import { differingChunks, run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })
const recipeFor = (station: StationKind, key: string) => STATION_RECIPES[station].find((recipe) => recipe.output === itemId(key))
const inputsOf = (station: StationKind, key: string): Set<number> => new Set(recipeFor(station, key)!.inputs.map(([item]) => item as number))
const keys = (...names: string[]): Set<number> => new Set(names.map(itemId))

// Bare ground (and animals only where put), a smith at the spawn carrying what was asked for (slot by slot).
function smithy(code: string, items: Record<string, number>): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { dropsOnGround: false, wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Smith')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}
const slotOf = (client: TestClient, key: string): number => client.player.inventory.slots.findIndex((held) => held.count > 0 && held.item === itemId(key))

test('the anvil works every metal: an ingot into a rod, ingots into a plate, a plate and rods into a gear, each painted from one base picture', () => {
  for (const metal of ['tin', 'copper', 'bronze']) {
    assert.deepEqual(inputsOf('anvil', `${metal}-rod`), keys(`${metal}-ingot`), `${metal} rod`)
    assert.deepEqual(inputsOf('anvil', `${metal}-plate`), keys(`${metal}-ingot`), `${metal} plate`)
    assert.deepEqual(inputsOf('anvil', `${metal}-gear`), keys(`${metal}-plate`, `${metal}-rod`), `${metal} gear`)
    for (const shape of ['rod', 'plate', 'gear']) {
      const item = getItem(itemId(`${metal}-${shape}`))
      assert.equal(item.metal, metal)
      assert.equal(item.icon, `icons/materials/metals/${shape}.png`)
    }
  }
  // Every one of its recipes needs the hammer in its tool slot (but the hammer's own).
  assert.ok(STATION_RECIPES.anvil.length > 0 && STATION_RECIPES.anvil.every((recipe) => recipe.tool === (recipe.output === itemId('hammer') ? undefined : 'hammer')))
})

test('the anvil is made at the workbench; the hammer (needing none itself), the wrench, copper pipes, bronze armour and bronze weapons at the anvil', () => {
  assert.deepEqual(inputsOf('anvil', 'hammer'), keys('bronze-ingot', 'stick', 'string'))
  assert.equal(recipeFor('anvil', 'hammer')!.tool, undefined, 'no hammer needed to make one')
  assert.equal(recipeFor('workbench', 'hammer'), undefined, 'not at the workbench')
  assert.equal(recipeFor('anvil', 'wrench')!.tool, 'hammer', 'everything else at the anvil needs one')
  assert.equal(getItem(itemId('hammer')).tool, 'hammer')
  assert.ok(recipeFor('workbench', 'anvil'))
  assert.equal(getItem(itemId('anvil')).places, 'anvil')
  assert.deepEqual(inputsOf('anvil', 'wrench'), keys('bronze-gear', 'bronze-ingot'))
  assert.equal(getItem(itemId('wrench')).tool, 'wrench')
  assert.deepEqual(inputsOf('anvil', 'copper-pipe'), keys('copper-plate'))
  assert.ok(recipeFor('anvil', 'copper-pipe')!.count > 1, 'a plate makes several')
  for (const piece of ['bronze-helmet', 'bronze-plate-armor', 'bronze-boots']) {
    assert.deepEqual(inputsOf('anvil', piece), keys('bronze-plate', 'leather', 'sheet', 'tempered-scarab-shell'), piece)
    assert.ok(getItem(itemId(piece)).armor, `${piece} is worn`)
  }
  assert.deepEqual(inputsOf('anvil', 'bronze-sword'), keys('bronze-plate', 'bronze-ingot', 'stick', 'string'))
  assert.deepEqual(inputsOf('anvil', 'bronze-crossbow'), keys('bronze-rod', 'bronze-gear', 'palm-plank'))
  assert.deepEqual(inputsOf('anvil', 'bronze-hammer'), keys('stick', 'bronze-plate', 'string'))
  for (const weapon of ['bronze-sword', 'bronze-crossbow', 'bronze-hammer']) assert.ok(WEAPONS.get(weapon), `${weapon} is a weapon`)
  for (const building of ['bronze-heater', 'bronze-boiler']) assert.ok(recipeFor('anvil', building), `${building} at the anvil`)
})

test('an anvil only works with a hammer in its tool slot: Craft puts one in from the inventory, and gives it back when the smith walks off', () => {
  const { room, client } = smithy('ANVIL', { anvil: 1, 'bronze-ingot': 4 })
  client.command({ k: 'place', x: 2, y: 0, slot: slotOf(client, 'anvil') })
  run(room, [client], 3)
  const anvil = room.world.entityAt(2, 0)!
  assert.equal(anvil.kind, 'anvil')
  const plate = recipeFor('anvil', 'bronze-plate')!
  // No hammer anywhere: it will not start.
  client.command({ k: 'put', id: anvil.id, item: itemId('bronze-ingot'), max: 2 })
  client.command({ k: 'work', id: anvil.id, recipe: plate.index })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'needsTool')
  // With one: in it goes, and it makes a plate.
  client.player.inventory.slots[10] = { item: itemId('hammer'), count: 1 }
  client.command({ k: 'use', id: anvil.id })
  client.command({ k: 'work', id: anvil.id, recipe: plate.index })
  run(room, [client], plate.ticks + 5)
  const slots = (room.world.entity(anvil.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots
  assert.equal(slots[STATION_LAYOUT.anvil.tool].item, itemId('hammer'), 'the hammer is in its tool slot')
  assert.deepEqual(slots[STATION_LAYOUT.anvil.output], { item: itemId('bronze-plate'), count: plate.count })
  // Walking off, the hammer comes back.
  client.player.position = center(30, 0)
  run(room, [client], 5)
  assert.equal(countOf(client.player.inventory, itemId('hammer')), 1)
  assert.deepEqual(differingChunks(room, client), [])
})

// A charged attack made as a page makes it: the button held (`charge`), then let go towards a point; and the steps the
// page then takes the player (a rush's dash, a leap), one input a tick.
function chargedAttack(room: GameRoom, client: TestClient, slot: number, at: { x: number; y: number }): void {
  const weapon = WEAPONS.get(getItem(client.player.inventory.slots[slot].item).key)!
  client.command({ k: 'charge', slot })
  run(room, [client], weapon.charged!.charge + 2)
  const from = client.player.position
  const angle = Math.atan2(at.y - from.y, at.x - from.x)
  client.command({ k: 'attack', slot, x: at.x, y: at.y, charged: 1 })
  run(room, [client], 1)
  const steps = lungeOf(weapon, true, Math.hypot(at.x - from.x, at.y - from.y))
  let seq = client.player.lastPlayedInput
  for (let i = 0; i < (steps?.ticks ?? 0); i++) {
    room.receiveInputs(client.player, [[++seq, withPush(0, angle, steps!.distance / steps!.ticks)]])
    run(room, [client], 1)
  }
}

test('the bronze sword rushes to the spot aimed at and swipes all round where it stops, not where it started', () => {
  const { room, client } = smithy('RUSH', { 'bronze-sword': 1 })
  const sword = WEAPONS.get('bronze-sword')!.charged!
  assert.equal(sword.kind, 'rush')
  const cow = animalDef('cow')
  const start = { ...client.player.position }
  const behind = room.animals!.spawn(cow, start.x - 1.2 * SUB, start.y)
  const there = room.animals!.spawn(cow, start.x + 3.6 * SUB, start.y + 0.8 * SUB)
  for (const animal of [behind, there]) animal.stunnedUntil = Number.MAX_SAFE_INTEGER
  chargedAttack(room, client, 0, { x: start.x + 3 * SUB, y: start.y })
  run(room, [client], 4)
  const went = (client.player.position.x - start.x) / SUB
  assert.ok(Math.abs(went - 3) < 0.3, `it dashed to the spot (${went.toFixed(2)} tiles)`)
  assert.ok(there.hp < cow.hp, 'what is round where it stopped is hurt')
  assert.equal(behind.hp, cow.hp, 'what was by where it started is not')
  assert.ok(sword.range / travelTicks(sword) <= PUSH_MAX, 'its whole range fits in a push a tick')
})

test('the bronze hammer comes down in a big circle after its windup (if it has one), and its leap knocks what it lands among much further than a hit does', () => {
  const { room, client } = smithy('LEAP', { 'bronze-hammer': 1 })
  const hammer = WEAPONS.get('bronze-hammer')!
  assert.equal(hammer.basic, 'strike')
  const cow = animalDef('cow')
  const start = { ...client.player.position }
  // The plain blow: nothing until the windup is over, then what is in the circle ahead is hurt.
  const ahead = room.animals!.spawn(cow, start.x + SUB, start.y)
  ahead.stunnedUntil = Number.MAX_SAFE_INTEGER
  client.command({ k: 'attack', slot: 0, x: start.x + 2 * SUB, y: start.y })
  run(room, [client], 2)
  if (hammer.windup > 2) assert.equal(ahead.hp, cow.hp, 'not yet')
  run(room, [client], hammer.windup + 2)
  assert.ok(ahead.hp < cow.hp, 'it came down')
  room.animals!.remove(ahead.id)
  run(room, [client], hammer.cooldown + 5)
  // The leap: up and over to the spot, and down among them, knocking them away.
  const leap = hammer.charged!
  assert.equal(leap.kind, 'leap')
  const from = { ...client.player.position }
  const landing = { x: from.x + 3 * SUB, y: from.y }
  const near = room.animals!.spawn(cow, landing.x + 0.9 * SUB, landing.y)
  // Too sturdy for the leap to kill, whatever its damage (a dead one is not knocked anywhere).
  near.hp = 1_000_000
  const nearAt = near.x
  chargedAttack(room, client, 0, landing)
  run(room, [client], 12)
  assert.ok(near.hp < 1_000_000, 'what it lands among is hurt')
  const knocked = (near.x - nearAt) / SUB
  assert.ok(knocked > (2 * HIT_KNOCKBACK) / SUB, `and knocked well away (${knocked.toFixed(2)} tiles, a hit knocks ${(HIT_KNOCKBACK / SUB).toFixed(2)})`)
  assert.deepEqual(differingChunks(room, client), [])
})

test('nothing hurts a player leaping with the hammer, rushing with the sword or dashing with the skewer, until they are there', () => {
  for (const key of ['bronze-hammer', 'bronze-sword', 'skewer']) {
    const { room, client } = smithy(`SAFE${key}`, { [key]: 1 })
    const hurt = (): void =>
      (room as unknown as { hurtPlayer(id: number, damage: number, from: { x: number; y: number }, knockback: number): void }).hurtPlayer(client.player.id, 30, client.player.position, 0)
    const at = { x: client.player.position.x + 3 * SUB, y: client.player.position.y }
    // Held down, let go, and (the attack made) on the way there.
    client.command({ k: 'charge', slot: 0 })
    run(room, [client], WEAPONS.get(key)!.charged!.charge + 2)
    client.command({ k: 'attack', slot: 0, x: at.x, y: at.y, charged: 1 })
    run(room, [client], 3)
    client.player.health = 100
    hurt()
    assert.equal(client.player.health, 100, `${key}: unhurt on the way`)
    run(room, [client], 2 * TPS)
    client.player.graceUntil = 0
    hurt()
    assert.ok(client.player.health < 100, `${key}: hurt once it is over`)
  }
})

test('scarab shells: dropped by scarabs, heated in the kiln (charcoal, not wood, is hot enough), quenched in a full barrel of water (all of it used up), and the tempered shells go into the bronze armour', () => {
  const scarab = animalDef('scarab')
  assert.ok(scarab.drops.some((drop) => drop.item === itemId('scarab-shell')), 'a scarab drops them')
  const heating = fireRecipes('kiln').find((recipe) => recipe.input === itemId('scarab-shell'))!
  assert.equal(heating.into, itemId('hot-scarab-shell'))
  assert.ok(heating.heat > getItem(itemId('oak-log')).fuel!.heat, 'wood is not hot enough')
  assert.ok(heating.heat <= getItem(itemId('charcoal')).fuel!.heat, 'charcoal is')
  const quench = BARREL_RECIPES.find((recipe) => recipe.output === itemId('tempered-scarab-shell'))!
  assert.equal(quench.liquid, LIQUIDS.indexOf('water'))
  assert.equal(quench.liquidMin, BARREL_CAPACITY, 'a full barrel: 8 buckets')
  assert.equal(quench.liquidUse, BARREL_CAPACITY, 'all used up')
  const shells = (piece: string): number => new Map(recipeFor('anvil', piece)!.inputs).get(itemId('tempered-scarab-shell')) ?? 0
  assert.ok(shells('bronze-helmet') > 0 && shells('bronze-plate-armor') > 0 && shells('bronze-boots') > 0)
})

test('the bronze crossbow shoots like a bow; drawn and let go, its bolt goes through everything in its way', () => {
  const { room, client } = smithy('PIERCE', { 'bronze-crossbow': 1, bolt: 10 })
  const crossbow = WEAPONS.get('bronze-crossbow')!
  assert.equal(crossbow.basic, 'shot')
  assert.equal(crossbow.charged?.pierce, true)
  const cow = animalDef('cow')
  const start = { ...client.player.position }
  const line = (): Array<ReturnType<NonNullable<GameRoom['animals']>['spawn']>> =>
    [3, 5, 7].map((tiles) => {
      const animal = room.animals!.spawn(cow, start.x + tiles * SUB, start.y)
      animal.stunnedUntil = Number.MAX_SAFE_INTEGER
      return animal
    })
  // A plain shot: the first in line only.
  const first = line()
  client.command({ k: 'attack', slot: 0, x: start.x + 10 * SUB, y: start.y })
  run(room, [client], crossbow.windup + 20)
  assert.deepEqual(first.map((animal) => animal.hp < cow.hp), [true, false, false], 'the plain shot stops in the first')
  for (const animal of first) room.animals!.remove(animal.id)
  run(room, [client], crossbow.cooldown + 5)
  // Charged: all three.
  const second = line()
  client.command({ k: 'charge', slot: 0 })
  run(room, [client], crossbow.charged!.charge + 2)
  client.command({ k: 'attack', slot: 0, x: start.x + 10 * SUB, y: start.y, charged: 1 })
  run(room, [client], 30)
  assert.deepEqual(second.map((animal) => animal.hp < cow.hp), [true, true, true], 'the charged one goes through them all')
})

test('bolts are made at the anvil, several at a time, from a bronze ingot, a stick and a feather; the crossbow shoots them, and nothing else', () => {
  assert.deepEqual(inputsOf('anvil', 'bolt'), keys('bronze-ingot', 'stick', 'feather'))
  assert.ok(recipeFor('anvil', 'bolt')!.count > 1, 'several at a time')
  assert.equal(WEAPONS.get('bronze-crossbow')!.ammo, itemId('bolt'))
  // With only arrows, it has nothing to shoot.
  const { room, client } = smithy('BOLTS', { 'bronze-crossbow': 1, arrow: 10 })
  const start = client.player.position
  client.command({ k: 'attack', slot: 0, x: start.x + 6 * SUB, y: start.y })
  run(room, [client], 5)
  assert.equal(client.results.at(-1)?.why, 'noAmmo')
  assert.equal(countOf(client.player.inventory, itemId('arrow')), 10, 'no arrow taken')
})

test('after a rush (or a leap) the next attack waits for its travel too, the same on the page as on the server', () => {
  for (const key of ['bronze-sword', 'bronze-hammer']) {
    const weapon = WEAPONS.get(key)!
    const charged = weapon.charged!
    assert.equal(attackTicks(weapon, true), charged.windup + travelTicks(charged) + charged.cooldown, key)
    assert.ok(travelTicks(charged) > 0, `${key}: it takes time to get there`)
  }
  const { room, client } = smithy('RUSHWAIT', { 'bronze-sword': 1 })
  const sword = WEAPONS.get('bronze-sword')!
  const start = { ...client.player.position }
  client.command({ k: 'charge', slot: 0 })
  run(room, [client], sword.charged!.charge + 2)
  const seq = client.command({ k: 'attack', slot: 0, x: start.x + 3 * SUB, y: start.y, charged: 1 })
  run(room, [client], 2)
  const made = client.results.find((result) => result.seq === seq)!
  assert.ok(made.ok, 'the rush')
  assert.equal(client.player.attackReadyAt, made.tick + attackTicks(sword, true), 'the server holds them as long as the page waits')
})

test('glass: an alchemy table from 10 palm planks at the workbench, a glass blowpipe from 2 copper rods at the anvil, and sand melted into molten glass in the kiln (charcoal, not wood, is hot enough)', () => {
  assert.deepEqual(new Map(recipeFor('workbench', 'alchemy-table')!.inputs), new Map([[itemId('palm-plank'), 10]]))
  assert.equal(getItem(itemId('alchemy-table')).places, 'alchemy-table')
  assert.deepEqual(new Map(recipeFor('anvil', 'glass-blowpipe')!.inputs), new Map([[itemId('copper-rod'), 2]]))
  const melting = fireRecipes('kiln').find((recipe) => recipe.input === itemId('sand'))!
  assert.equal(melting.into, itemId('molten-glass'))
  assert.ok(melting.heat > getItem(itemId('oak-log')).fuel!.heat, 'wood is not hot enough')
  assert.ok(melting.heat <= getItem(itemId('charcoal')).fuel!.heat, 'charcoal is')
})

test('the alchemy table is a station: four slots and a tool slot; with a glass blowpipe in it, molten glass makes empty potions', () => {
  const { room, client } = smithy('ALCHEMY', { 'alchemy-table': 1, 'molten-glass': 2 })
  assert.deepEqual(STATION_LAYOUT['alchemy-table'].inputs.length, 4)
  client.command({ k: 'place', x: 2, y: 0, slot: slotOf(client, 'alchemy-table') })
  run(room, [client], 3)
  const table = room.world.entityAt(2, 0)!
  assert.equal(table.kind, 'alchemy-table')
  const potions = recipeFor('alchemy-table', 'empty-potion')!
  assert.deepEqual(new Map(potions.inputs), new Map([[itemId('molten-glass'), 1]]))
  // No blowpipe: it will not start.
  client.command({ k: 'put', id: table.id, item: itemId('molten-glass'), max: 1 })
  client.command({ k: 'work', id: table.id, recipe: potions.index })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'needsTool')
  // With one: in it goes, and it makes the potions.
  client.player.inventory.slots[10] = { item: itemId('glass-blowpipe'), count: 1 }
  client.command({ k: 'use', id: table.id })
  client.command({ k: 'work', id: table.id, recipe: potions.index })
  run(room, [client], potions.ticks + 5)
  const slots = (room.world.entity(table.id) as Entity & { inv: { slots: Array<{ item: number; count: number }> } }).inv.slots
  assert.equal(slots[STATION_LAYOUT['alchemy-table'].tool].item, itemId('glass-blowpipe'), 'the blowpipe is in its tool slot')
  assert.deepEqual(slots[STATION_LAYOUT['alchemy-table'].output], { item: itemId('empty-potion'), count: potions.count })
  assert.deepEqual(differingChunks(room, client), [])
})
