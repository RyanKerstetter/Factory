import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import { BUGS, createEntity, itemId, LOOM_RECIPES, STATION_RECIPES, SUB, tileMiddle, WEAPONS } from '@factory/shared'
import { run, TestClient } from './helpers.ts'

function arena(code: string, items: Record<string, number> = {}, options: { animals?: boolean } = {}): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: options.animals ?? false })
  const client = new TestClient(room, 'Digger')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => (client.player.inventory.slots[slot] = { item: itemId(key), count }))
  return { room, client }
}

// Something wild put on the tile beside the player, broken by them with what is in `slot`, over and over until a bug turns up.
function breakUntilBug(room: GameRoom, client: TestClient, kind: 'grass' | 'sand', slot: number): string {
  const [x, y] = [Math.floor(client.player.position.x / SUB) + 1, Math.floor(client.player.position.y / SUB)]
  for (let i = 0; i < 300 && room.bugs.list().length === 0; i++) {
    const there = room.world.entityAt(x, y)
    if (!there) room.world.addEntity(createEntity(700_000 + i, kind, x, y, 0))
    client.player.attackReadyAt = 0
    client.command({ k: 'attack', slot, x: (x + 0.5) * SUB, y: (y + 0.5) * SUB })
    run(room, [client], 12)
  }
  return room.bugs.list()[0]?.kind.key ?? 'none'
}

const recipe = (station: keyof typeof STATION_RECIPES, output: string) => STATION_RECIPES[station].find((one) => one.output === itemId(output))

test('thread, sheets and fishing line at the loom; the reel, hook and rod at the anvil; the bug net at the oak workbench', () => {
  const loom = (output: string) => LOOM_RECIPES.find((one) => one.output === itemId(output))
  assert.ok(loom('thread'))
  assert.ok(loom('sheet'))
  assert.ok(loom('fishing-line'))
  for (const key of ['bronze-reel', 'bronze-hook', 'fishing-rod']) assert.ok(recipe('anvil', key), key)
  assert.ok(recipe('oak-workbench', 'bug-net'))
  assert.ok(WEAPONS.get('bug-net')?.catches)
  const net = WEAPONS.get('bug-net')!
  assert.deepEqual([net.damage, net.harvest, net.lunge], [0, 0, 0], 'it hurts and breaks nothing, and does not step in')
  assert.ok(net.range < WEAPONS.get('bronze-sword')!.range && net.arc < WEAPONS.get('bronze-sword')!.arc, 'a smaller swing than the sword')
  for (const key of ['earthworm', 'beetle', 'sand-worm']) assert.ok(BUGS.bugs.get(key)!.bait > 0, `${key} has a bait value`)
})

test('breaking sand turns up only what lives in sand', () => {
  const { room, client } = arena('SAND', { 'bronze-pickaxe': 1 })
  const found = breakUntilBug(room, client, 'sand', 0)
  assert.ok(
    BUGS.turnsUp.get('sand')!.some(({ bug }) => bug === found),
    found,
  )
})

test('breaking grass turns up bugs by where it grew; they crawl about, only a bug net catches them, and they go away in time', () => {
  const { room, client } = arena('GRASS', { stone: 1, 'bug-net': 1 })
  const found = breakUntilBug(room, client, 'grass', 0)
  const [bug] = room.bugs.list()
  assert.ok(bug, 'a bug turned up')
  assert.ok(
    BUGS.turnsUp.get('forest')!.some((one) => one.bug === found),
    `one of the starter island's (${found})`,
  )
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
  assert.ok(
    client.player.inventory.slots.some((slot) => slot.item === bug.kind.item && slot.count === 1),
    'into the inventory',
  )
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
  room.bees.release(false, at)
  run(room, [client], 1)
  const bee = room.mobs.monsters.list().find((monster) => monster.def.kind === 'bee')!
  assert.ok(bee)
  client.command({ k: 'attack', slot: 0, x: bee.x, y: bee.y })
  run(room, [client], 3)
  assert.equal(room.mobs.monsters.get(bee.id), undefined, 'caught')
  const slot = client.player.inventory.slots.findIndex((one) => one.item === itemId('bee'))
  assert.ok(slot >= 0, 'a bee in the inventory')
  const middle = tileMiddle(Math.floor(client.player.position.x / SUB) + 1, Math.floor(client.player.position.y / SUB))
  client.command({ k: 'release', slot, x: middle.x, y: middle.y })
  run(room, [client], 3)
  assert.ok(client.results.at(-1)?.ok)
  assert.ok(
    room.mobs.monsters.list().some((monster) => monster.def.kind === 'bee'),
    'a bee again',
  )
})
