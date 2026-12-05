import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { diffChunkSnapshots } from '../apps/client/src/desync-diff.ts'
import { Session } from '../apps/client/src/game/context.ts'
import { Prediction } from '../apps/client/src/prediction.ts'
import {
  countOf,
  createEntity,
  createInventory,
  addItems,
  crucibleWith,
  entityToState,
  FactoryWorld,
  getItem,
  itemId,
  ITEMS,
  playerInventory,
  type ChestEntity,
  type ItemId,
} from '../packages/shared/src/index.ts'

// Any two kinds of item.
const STONE = itemId('stone')
const LOG = itemId('oak-log')

test('every item has a picture under res/, but the few drawn as stand-ins', () => {
  // As ui/icons.ts finds them: an item's own `icon`, or icons/items/<key>.png. What only flies (a projectile: the ice,
  // hexes, twisters and sand that monsters and staffs send) has none.
  const standIns = new Set(ITEMS.filter((item) => item.category === 'projectile').map((item) => item.key))
  for (const item of ITEMS) {
    const file = item.icon ?? `icons/items/${item.key}.png`
    if (!standIns.has(item.key)) assert.ok(existsSync(`res/${file}`), `${item.key}: res/${file}`)
  }
})

test('the desync diff names what differs', () => {
  const world = new FactoryWorld()
  world.addEntity(createEntity(1, 'chest', 0, 0, 0, 0))
  const before = structuredClone(world.snapshotChunk(world.chunkIds[0]))
  addItems((world.entity(1) as ChestEntity).inv, LOG, 5)
  const lines = diffChunkSnapshots(before, world.snapshotChunk(world.chunkIds[0]))
  assert.equal(lines.length, 1)
  assert.match(lines[0], /building 1 \(chest at 0,0\) inv/)
  assert.deepEqual(diffChunkSnapshots(before, before), [])
  assert.ok(entityToState(world.entity(1)!))
})

test('the prediction shows a take as done until its result comes, without touching the world', () => {
  const world = new FactoryWorld()
  world.addEntity(createEntity(1, 'chest', 0, 0, 0, 0))
  addItems((world.entity(1) as ChestEntity).inv, STONE, 30)
  const prediction = new Prediction()
  prediction.add(7, { k: 'take', id: 1, item: STONE, max: 20 }, 0)
  const predicted = prediction.predictInventories(createInventory(4), world)
  assert.equal(countOf(predicted.player, STONE), 20)
  assert.equal(countOf(predicted.buildings.get(1)!, STONE), 10)
  assert.equal(countOf((world.entity(1) as ChestEntity).inv, STONE), 30, 'the factory itself is untouched')
  prediction.settle(7)
  assert.equal(countOf(prediction.predictInventories(createInventory(4), world).player, STONE), 0)
})

test('the pickup feed counts a crucible taking in copper as the same crucible, and one picked up as one more', () => {
  const crucible = itemId('crucible')
  const copper = itemId('copper-chunk')
  const holding = (...slots: Array<[ItemId, number]>) => {
    const inventory = playerInventory()
    slots.forEach(([item, count], i) => (inventory.slots[i] = { item, count }))
    return inventory
  }
  const session = new Session('World')
  // What the feed says the player gained, as [kind of item, how many], in item order.
  const gained = (...slots: Array<[ItemId, number]>): number[][] =>
    session
      .setInventory(holding(...slots))
      .map(({ item, count }) => [getItem(item).variantOf ?? item, count])
      .sort((a, b) => a[0] - b[0])
  const inOrder = (...gains: number[][]): number[][] => gains.sort((a, b) => a[0] - b[0])
  assert.deepEqual(gained([crucible, 1], [copper, 4]), inOrder([crucible, 1], [copper, 4]))
  // Copper put in: the crucible in hand is now an item of its own (a crucible holding copper), but no more crucibles.
  const withCopper = crucibleWith(crucible, copper) as ItemId
  assert.deepEqual(gained([withCopper, 1], [copper, 3]), [])
  // Another crucible picked up, and some logs.
  assert.deepEqual(gained([withCopper, 1], [copper, 3], [crucible, 1], [LOG, 2]), inOrder([crucible, 1], [LOG, 2]))
})

test('a W let go while Ctrl is down (zooming) is let go with Ctrl, as the browser may keep its letting go to itself', async () => {
  const { HeldKeys } = await import('../apps/client/src/input.ts')
  const { Settings } = await import('../apps/client/src/settings.ts')
  const { KEY_UP, KEY_RIGHT } = await import('../packages/shared/src/index.ts')
  const keys = new HeldKeys(new Settings())
  keys.press('KeyW')
  keys.press('KeyD')
  // Ctrl down, the wheel turned, W let go (unheard), Ctrl let go.
  keys.modifierUp('ControlLeft')
  assert.equal(keys.movement(), KEY_RIGHT, 'W is let go; D, whose letting go the page hears, is still held')
  keys.press('KeyW')
  assert.equal(keys.movement(), KEY_UP | KEY_RIGHT)
  // Cmd (on a Mac) let go: everything.
  keys.modifierUp('MetaLeft')
  assert.equal(keys.movement(), 0)
})
