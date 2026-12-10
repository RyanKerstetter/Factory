import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  BUGS,
  dugGroundAt,
  getItem,
  isSandAt,
  isSeaAt,
  itemId,
  LOOM_RECIPES,
  STATION_RECIPES,
  SUB,
  tileMiddle,
  WEAPONS,
} from '../packages/shared/src/index.ts'
import { run, TestClient } from './helpers.ts'

function arena(code: string, items: Record<string, number> = {}, options: { animals?: boolean } = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: options.animals ?? false, dropsOnGround: false })
  const client = new TestClient(room, 'Digger')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

// A tile a spade can dig, next to the player.
function diggable(room: GameRoom, client: TestClient): { x: number; y: number } {
  const px = Math.floor(client.player.position.x / SUB)
  const py = Math.floor(client.player.position.y / SUB)
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
    const x = px + dx
    const y = py + dy
    if (dugGroundAt(room.terrain, x, y) && !room.world.entityAt(x, y)) return { x, y }
  }
  throw new Error('no tile to dig by the player')
}

const recipe = (station: keyof typeof STATION_RECIPES, output: string) => STATION_RECIPES[station].find((one) => one.output === itemId(output))
const inputsOf = (inputs: ReadonlyArray<readonly [unknown, number]>) => new Set(inputs.map(([item]) => item))

test('thread, sheets and fishing line at the loom; the spade, reel, hook and rod at the anvil; the bug net at the workbench', () => {
  const loom = (output: string) => LOOM_RECIPES.find((one) => one.output === itemId(output))
  assert.deepEqual(inputsOf(loom('thread')!.inputs), new Set([itemId('string')]))
  assert.deepEqual(inputsOf(loom('sheet')!.inputs), new Set([itemId('thread')]))
  assert.deepEqual(inputsOf(loom('fishing-line')!.inputs), new Set([itemId('thread')]))
  assert.ok(recipe('anvil', 'bronze-spade'))
  assert.deepEqual(inputsOf(recipe('anvil', 'bronze-reel')!.inputs), new Set(['bronze-gear', 'bronze-plate'].map(itemId)))
  assert.deepEqual(inputsOf(recipe('anvil', 'bronze-hook')!.inputs), new Set([itemId('bronze-rod')]))
  assert.deepEqual(inputsOf(recipe('anvil', 'fishing-rod')!.inputs), new Set(['palm-plank', 'bronze-reel', 'bronze-hook', 'fishing-line'].map(itemId)))
  assert.deepEqual(inputsOf(recipe('workbench', 'bug-net')!.inputs), new Set(['thread', 'palm-plank'].map(itemId)))
  assert.equal(getItem(itemId('bronze-spade')).tool, 'spade')
  assert.ok(WEAPONS.get('bug-net')?.catches)
  const net = WEAPONS.get('bug-net')!
  assert.deepEqual([net.damage, net.harvest, net.lunge], [0, 0, 0], 'it hurts and breaks nothing, and does not step in')
  assert.ok(net.range < WEAPONS.get('bronze-sword')!.range && net.arc < WEAPONS.get('bronze-sword')!.arc, 'a smaller swing than the sword')
  for (const key of ['earthworm', 'beetle', 'sand-worm']) assert.ok(BUGS.bugs.get(key)!.bait > 0, `${key} has a bait value`)
})

test('a spade digs grass and the desert\'s sand, not a beach', () => {
  const room = new GameRoom('BEACH', 11, { wildAnimals: false, plants: false, animals: false })
  const forest = room.terrain.sites[0]
  let x = forest.x
  while (!isSeaAt(room.terrain, x + 1, forest.y)) x++
  assert.ok(isSandAt(room.terrain, x, forest.y), 'a beach')
  assert.equal(dugGroundAt(room.terrain, x, forest.y), undefined, 'not dug')
  assert.equal(dugGroundAt(room.terrain, x - 3, forest.y), 'grass')
  const desert = room.terrain.sites.find((site) => site.biome.key === 'desert')!
  assert.equal(dugGroundAt(room.terrain, desert.x + 6, desert.y), 'sand')
})

test('a spade digs a tile up near the player, and digging it again puts it back; every page is told, and a save keeps it', () => {
  const { room, client } = arena('DIG1', { 'bronze-spade': 1, stone: 1 })
  const tile = diggable(room, client)
  // Not with a stone in hand, nor too far off.
  client.command({ k: 'dig', ...tile, slot: 1 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'noSpade')
  const far = { x: tile.x + 10, y: tile.y }
  client.command({ k: 'dig', ...far, slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'reach')
  client.command({ k: 'dig', ...tile, slot: 0 })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  assert.deepEqual(client.dug.at(-1), [tile.x, tile.y, true])
  const saved = room.exportSave()
  assert.deepEqual(saved.dug, [[tile.x, tile.y]])
  const loaded = GameRoom.fromSave(JSON.parse(JSON.stringify(saved)), { wildAnimals: false })
  const again = new TestClient(loaded, 'Digger')
  run(loaded, [again], 5)
  assert.deepEqual(again.dug, [[tile.x, tile.y, true]], 'told on joining')
  // Not turned again at once.
  client.command({ k: 'dig', ...tile, slot: 0 })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'digTooSoon')
  run(room, [client], BUGS.spadeCooldown)
  client.command({ k: 'dig', ...tile, slot: 0 })
  run(room, [client], 3)
  assert.deepEqual(client.dug.at(-1), [tile.x, tile.y, false], 'put back')
  assert.equal(room.exportSave().dug, undefined)
})

test('digging turns up bugs by the ground; they crawl about, only a bug net catches them, and they go away in time', () => {
  const { room, client } = arena('DIG2', { 'bronze-spade': 1, 'bug-net': 1 })
  const tile = diggable(room, client)
  // Dig and put back until something turns up.
  for (let i = 0; i < 200 && room.bugs.list().length === 0; i++) {
    client.command({ k: 'dig', ...tile, slot: 0 })
    run(room, [client], BUGS.spadeCooldown + 1)
  }
  const [bug] = room.bugs.list()
  assert.ok(bug, 'a bug turned up')
  assert.ok(['earthworm', 'beetle'].includes(bug.kind.key), `the starter island has earthworms and beetles (${bug.kind.key})`)
  run(room, [client], 2 * 30)
  // A punch goes through it.
  client.command({ k: 'attack', slot: 2, x: bug.x, y: bug.y })
  run(room, [client], 3)
  assert.ok(room.bugs.get(bug.id), 'a punch does nothing to it')
  // The net catches it.
  client.player.attackReadyAt = 0
  client.player.position = { x: bug.x - SUB / 2, y: bug.y }
  client.command({ k: 'attack', slot: 1, x: bug.x, y: bug.y })
  run(room, [client], 3)
  assert.equal(room.bugs.get(bug.id), undefined, 'caught')
  assert.ok(client.player.inventory.slots.some((slot) => slot.item === bug.kind.item && slot.count === 1), 'into the inventory')
  // Let go again, near the player: it crawls off, and goes away when its time is up.
  const slot = client.player.inventory.slots.findIndex((one) => one.item === bug.kind.item)
  client.command({ k: 'release', slot, x: client.player.position.x + SUB, y: client.player.position.y })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  assert.equal(room.bugs.list().length, 1)
  assert.equal(client.player.inventory.slots[slot].count, 0)
  run(room, [client], BUGS.lifetime + 2)
  assert.equal(room.bugs.list().length, 0, 'gone in time')
})

test('a bug net catches a bee, and it is let go as a bee again', () => {
  const { room, client } = arena('BEE1', { 'bug-net': 1 }, { animals: true })
  const at = { x: client.player.position.x + SUB, y: client.player.position.y }
  room.bees!.release(false, at)
  run(room, [client], 1)
  const bee = room.monsters!.list().find((monster) => monster.def.kind === 'bee')!
  assert.ok(bee)
  client.command({ k: 'attack', slot: 0, x: bee.x, y: bee.y })
  run(room, [client], 3)
  assert.equal(room.monsters!.get(bee.id), undefined, 'caught')
  const slot = client.player.inventory.slots.findIndex((one) => one.item === itemId('bee'))
  assert.ok(slot >= 0, 'a bee in the inventory')
  const middle = tileMiddle(Math.floor(client.player.position.x / SUB) + 1, Math.floor(client.player.position.y / SUB))
  client.command({ k: 'release', slot, x: middle.x, y: middle.y })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  assert.ok(room.monsters!.list().some((monster) => monster.def.kind === 'bee'), 'a bee again')
})
