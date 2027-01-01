// The sounds: that each has its files (res/sounds/), and that what is opened, filled and poured out is heard as what it is.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import {
  applyWorldEvent,
  biomeAt,
  BUILDING_KINDS,
  BUILDINGS,
  createEntity,
  entityToState,
  type EntityOf,
  FactoryWorld,
  hasInventory,
  isSeaAt,
  itemId,
  NO_ITEM,
  SUB,
  terrainOf,
} from '@factory/shared'
import { changeSound } from '../app/client/src/audio/item-sounds.ts'
import { LIVE_SOUNDS } from '../app/client/src/audio/live-sounds.ts'
import { SOUND_VOLUME, type SoundId } from '../app/client/src/audio/sounds.ts'
import { OpenPanel } from '../app/client/src/game/context.ts'
import { Ambience } from '../app/client/src/game/ambience.ts'
import { BUILDING_PANELS, hearPanels } from '../app/client/src/game/panel-sounds.ts'

const FILES = readdirSync(resolve(import.meta.dirname, '../res/sounds'), { recursive: true })
  .map(String)
  .filter((path) => /\.(ogg|mp3|wav)$/.test(path))
// The name a file is played for: `step-grass-2.ogg` is `step-grass`.
const nameOf = (path: string): string => basename(path).replace(/(-\d+)?\.\w+$/, '')

test('every sound has a file or is made on the spot, and every file is for a sound', () => {
  const names = new Set(Object.keys(SOUND_VOLUME).map((id) => id.replace('/', '-')))
  const made = new Set(Object.keys(LIVE_SOUNDS).map((id) => id.replace('/', '-')))
  const filed = new Set(FILES.map(nameOf))
  assert.deepEqual(
    [...names].filter((name) => !filed.has(name) && !made.has(name)),
    [],
    'sounds with no file: npm run sounds makes them',
  )
  assert.deepEqual(
    FILES.filter((path) => !names.has(nameOf(path))),
    [],
    'files no sound plays',
  )
})

test('every building with a panel is heard opening', () => {
  for (const kind of BUILDING_KINDS) {
    // (One a right click works, instead of opening, has no panel.)
    if (!hasInventory(createEntity(1, kind, 0, 0, 0, NO_ITEM)) || BUILDINGS[kind].use) continue
    assert.ok(BUILDING_PANELS[kind], `a sound for opening the ${kind}`)
  }
})

test('what is opened and shut is heard as what it is, and one thing opened over another only as itself', () => {
  const world = new FactoryWorld()
  applyWorldEvent(world, { t: 'add', entity: entityToState(createEntity(5, 'chest', 2, 2, 0, NO_ITEM)) })
  const heard: SoundId[] = []
  const open = new OpenPanel()
  hearPanels({ mirror: { world }, open, sounds: { play: (id: SoundId) => heard.push(id) } } as never)
  open.show({ k: 'building', id: 5 })
  open.show({ k: 'inventory' })
  open.close()
  open.close()
  assert.deepEqual(heard, ['open/chest', 'open/bag', 'close/bag'])
})

test('a bucket filled or poured out is heard as that, and one only picked up is not', () => {
  const things = (...keys: string[]) => keys.map((key) => ({ item: itemId(key) }))
  assert.equal(changeSound(things('water-bucket'), things('bucket')), 'bucket/fill')
  assert.equal(changeSound(things('bucket'), things('water-bucket')), 'bucket/pour')
  assert.equal(changeSound(things('milk'), things('bucket')), 'bucket/milk')
  assert.equal(changeSound(things('honey-bucket'), things('bucket')), 'bucket/thick')
  assert.equal(changeSound(things('water-bucket'), []), 'pickup')
  assert.equal(changeSound(things('stick'), things('bucket')), 'pickup')
  assert.equal(changeSound([], things('stick')), undefined)
})

test('the sea is heard on the shore and not inland, and a fire only while it burns', () => {
  const terrain = terrainOf(5, { radius: 110 })
  // Straight out from the middle of a meadow or a wood to the sea.
  const home = { x: 0, y: 0 }
  let shore = home.x
  while (!isSeaAt(terrain, shore + 1, home.y)) shore++
  assert.ok(biomeAt(terrain, home.x, home.y) && shore > 20, 'the start is well inland')
  const world = new FactoryWorld()
  const fire = createEntity(5, 'campfire', home.x + 2, home.y, 0, NO_ITEM) as EntityOf<'campfire'>
  const heardAt = (x: number): ReadonlyMap<string, { level: number; side: number }> => {
    let heard = new Map<string, { level: number; side: number }>()
    const game = { local: { position: { x: (x + 0.5) * SUB, y: (home.y + 0.5) * SUB } }, mirror: { terrain, world }, session: { placed: true }, remoteTick: 0 }
    new Ambience({ ...game, sounds: { hum: (now: typeof heard) => (heard = now) } } as never).update(1)
    return heard
  }
  applyWorldEvent(world, { t: 'add', entity: entityToState(fire) })
  assert.deepEqual([...heardAt(home.x).keys()], ['loop/wind'])
  applyWorldEvent(world, { t: 'set', entity: entityToState({ ...fire, lit: 1, burn: 50 }) })
  assert.deepEqual([...heardAt(home.x).keys()].sort(), ['loop/fire', 'loop/wind'])
  const atSea = heardAt(shore).get('loop/sea')
  assert.ok(atSea && atSea.level > 0.7 && atSea.side >= 0, 'loud on the shore, from the sea’s side')
})
