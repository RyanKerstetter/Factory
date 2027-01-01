import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { diffChunkSnapshots } from '../app/client/src/net/desync-diff.ts'
import { Session } from '../app/client/src/game/context.ts'
import { Prediction } from '../app/client/src/net/prediction.ts'
import { changedCells } from '../app/client/src/ui/map-cells.ts'
import {
  CHUNK_SIZE,
  countOf,
  createEntity,
  createInventory,
  addItems,
  crucibleWith,
  entityToState,
  FactoryWorld,
  itemId,
  ITEMS,
  playerInventory,
  type BuildingKind,
  type ChestEntity,
  type Thing,
} from '@factory/shared'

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
  const holding = (...slots: Array<[Thing, number]>) => {
    const inventory = playerInventory()
    slots.forEach(([thing, count], i) => (inventory.slots[i] = { ...thing, count }))
    return inventory
  }
  const session = new Session('World')
  // What the feed says the player gained, as [item, how many], in item order.
  const gained = (...slots: Array<[Thing, number]>): number[][] =>
    session
      .setInventory(holding(...slots))
      .gained.map(({ item, count }) => [item, count])
      .sort((a, b) => a[0] - b[0])
  const inOrder = (...gains: number[][]): number[][] => gains.sort((a, b) => a[0] - b[0])
  assert.deepEqual(gained([{ item: crucible }, 1], [{ item: copper }, 4]), inOrder([crucible, 1], [copper, 4]))
  // Copper put in: the crucible in hand carries it now, but it is no more crucibles.
  const withCopper = crucibleWith({ item: crucible }, copper) as Thing
  assert.ok(withCopper.data)
  assert.deepEqual(gained([withCopper, 1], [{ item: copper }, 3]), [])
  // Another crucible picked up, and some logs.
  assert.deepEqual(gained([withCopper, 1], [{ item: copper }, 3], [{ item: crucible }, 1], [{ item: LOG }, 2]), inOrder([crucible, 1], [LOG, 2]))
})

test('a W let go while Ctrl is down (zooming) is let go with Ctrl, as the browser may keep its letting go to itself', async () => {
  const { HeldKeys } = await import('../app/client/src/input.ts')
  const { Settings } = await import('../app/client/src/settings.ts')
  const { KEY_UP, KEY_RIGHT } = await import('@factory/shared')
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

test('the map paints again only where what stands on it has changed; a chunk just loaded, all of it', () => {
  const tree = [
    [0, 'tree'],
    [CHUNK_SIZE * CHUNK_SIZE - 1, 'rock'],
  ] as const
  const before = new Map<number, BuildingKind>(tree)
  assert.equal(changedCells(undefined, before), 'all')
  assert.deepEqual(changedCells(before, new Map(tree)), new Set())
  const felled = changedCells(before, new Map([tree[1]]))
  const built = changedCells(before, new Map<number, BuildingKind>([...tree, [1, 'chest']]))
  const swapped = changedCells(before, new Map<number, BuildingKind>([[0, 'chest'], tree[1]]))
  assert.ok(felled !== 'all' && built !== 'all' && swapped !== 'all')
  assert.deepEqual([felled.size, built.size, swapped.size], [1, 1, 1], 'one cell each')
  assert.deepEqual(felled, swapped, 'the cell the tree stood in')
})
