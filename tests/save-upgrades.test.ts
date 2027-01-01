import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { GameRoom, type WorldSave } from '@factory/room'
import { checkSave, SAVE_VERSION } from '@factory/room/save-schema'
import {
  colonyOf,
  createEntity,
  entityFromState,
  getItem,
  itemId,
  STATION_LAYOUT,
  STATION_RECIPES,
  withColony,
  type BeeBoxEntity,
  type Entity,
  type Slot,
} from '@factory/shared'
import { OLDEST_UPGRADED, UPGRADES } from '../app/room/src/save/upgrades/upgrades.ts'
import { fromBytes, SaveFolder } from '../app/server/src/save-folder.ts'
import { run, TestClient } from './helpers.ts'

// The save upgrades (for now: see app/room/src/save/upgrades): a world saved by an older version of the game is brought
// up to this one as it is read, wherever it is read from.

type Old = {
  version: number
  keys: Record<string, string[]>
  chunks: Array<{ entities: Array<{ id: number; kind: string; slots?: unknown[]; numbers?: Record<string, number> }> }>
  players: Record<string, { inventory: Array<unknown[] | null> }>
  pyramid?: unknown
  dungeons?: unknown
  boats?: unknown[][]
  rafts?: unknown[][]
}
type Held = Entity & { inv: { slots: Slot[] } }

const BENCH = 900_001
const TABLE = 900_002
const CHEST = 900_003
const BEES = 900_004
const SECOND = 900_005
const COLONY = { queen: true, workers: 4, honey: 2 }

// A world as this version saves it: an oak workbench part way through a recipe with planks in it, an alchemy table with
// glass in it, a chest of rejuvenation potions and glass, and a player carrying an oak workbench, a rejuvenation potion
// and glass; a second oak workbench on the same recipe, an axe in its tool slot; a bee box with a colony; a raft; and a pyramid left with a guard dead and a wall down.
function world(): { save: WorldSave; recipe: number } {
  const room = new GameRoom('UPGRADE', 11, { wildAnimals: false, plants: false })
  const client = new TestClient(room, 'Keeper')
  run(room, [client], 5)
  const recipe = STATION_RECIPES['oak-workbench'].find((one) => one.output === itemId('oak-workbench'))!.number
  const bench = createEntity(BENCH, 'oak-workbench', 2, 2, 0) as Held & { recipe: number }
  bench.recipe = recipe
  bench.inv.slots[STATION_LAYOUT['oak-workbench'].inputs[0]] = { item: itemId('oak-plank'), count: 5 }
  const second = createEntity(SECOND, 'oak-workbench', 10, 2, 0) as Held & { recipe: number }
  second.recipe = recipe
  second.inv.slots[STATION_LAYOUT['oak-workbench'].tool!] = { item: itemId('axe'), count: 1 }
  second.inv.slots[STATION_LAYOUT['oak-workbench'].inputs[3]] = { item: itemId('oak-plank'), count: 2 }
  second.inv.slots[STATION_LAYOUT['oak-workbench'].output] = { item: itemId('stump'), count: 1 }
  const table = createEntity(TABLE, 'alchemy-table', 4, 2, 0) as Held
  table.inv.slots[STATION_LAYOUT['alchemy-table'].inputs[0]] = { item: itemId('glass'), count: 2 }
  const chest = createEntity(CHEST, 'chest', 6, 2, 0) as Held
  chest.inv.slots[0] = { item: itemId('rejuvenation-potion'), count: 2 }
  chest.inv.slots[1] = { item: itemId('glass'), count: 3 }
  const box = entityFromState(withColony(createEntity(BEES, 'beebox', 8, 2, 0) as BeeBoxEntity, COLONY))
  for (const entity of [bench, second, table, chest, box]) room.world.addEntity(entity)
  room.boats.add({ kind: 'raft', x: 5000, y: 6000, angle: 1.5 })
  const slots = client.player.inventory.slots
  slots[0] = { item: itemId('oak-workbench'), count: 1 }
  slots[1] = { item: itemId('rejuvenation-potion'), count: 1 }
  slots[2] = { item: itemId('glass'), count: 1 }
  slots[3] = { item: itemId('oak-workbench'), count: 2 }
  const save = JSON.parse(JSON.stringify(room.exportSave())) as WorldSave
  return { save: { ...save, dungeons: { pyramid: { guards: [[1, 2]], walls: [[3, 4]] } } }, recipe }
}

// The same world as version `version` of the game (6 to 13) saved it, written by hand the way it wrote it: in 13 there
// was a palm workbench (the second one, and two the player carries); before 13 a bee box's colony in its numbers, and a raft with no kind; before 12
// only how the pyramid was left, on its own; before 11 not that either; before 10 no
// disassembly table (nor its list of recipe keys); before 9 the oak workbench was the workbench; before 8 the
// rejuvenation potion was the health potion; before 7 there was molten glass (the chest's and the player's glass was
// that), and an alchemy table had a tool slot first.
function savedBy(now: WorldSave, version: number): Old {
  const old = structuredClone(now) as unknown as Old
  const rename = (from: string, to: string): void => {
    for (const list of Object.values(old.keys))
      list.forEach((key, i) => {
        if (key === from || key.startsWith(`${from}#`)) list[i] = to + key.slice(from.length)
      })
    for (const player of Object.values(old.players)) for (const slot of player.inventory) if (slot && slot[0] === from) slot[0] = to
  }
  const entity = (id: number) => old.chunks.flatMap((chunk) => chunk.entities).find((one) => one.id === id)!
  if (version === 13) {
    // (Its slots were its tool, its four inputs, then its output.)
    const { tool, inputs, output } = STATION_LAYOUT['oak-workbench']
    const second = entity(SECOND)
    second.kind = 'palm-workbench'
    second.slots = [tool!, ...inputs, output].map((slot) => second.slots![slot])
    old.keys['palm-workbench'] = ['', 'sailboat', old.keys['oak-workbench'][second.numbers!.recipe]]
    second.numbers!.recipe = 2
    old.keys.items.push('palm-workbench')
    for (const player of Object.values(old.players)) player.inventory[3]![0] = 'palm-workbench'
  }
  if (version < 13) {
    const box = entity(BEES)
    delete box.slots
    box.numbers = { ...box.numbers, honey: COLONY.honey, bees: COLONY.workers, queen: 1 }
    old.rafts = old.boats!.map(([id, , ...rest]) => [id, ...rest])
    delete old.boats
  }
  if (version < 12) {
    if (version === 11) old.pyramid = now.dungeons!.pyramid
    delete old.dungeons
  }
  if (version < 10) delete old.keys['disassembly-table']
  if (version < 9) {
    rename('oak-workbench', 'workbench')
    old.keys.workbench = old.keys['oak-workbench']
    delete old.keys['oak-workbench']
    for (const id of [BENCH, SECOND]) entity(id).kind = 'workbench'
  }
  if (version < 8) rename('rejuvenation-potion', 'health-potion')
  if (version < 7) {
    old.keys.items.push('molten-glass')
    const molten = old.keys.items.length - 1
    ;(entity(CHEST).slots![1] as [number, number])[0] = molten
    for (const player of Object.values(old.players)) for (const slot of player.inventory) if (slot && slot[0] === 'glass') slot[0] = 'molten-glass'
    entity(TABLE).slots!.unshift(null)
  }
  old.version = version
  return old
}

test(`a world saved by an older version of the game (back to ${OLDEST_UPGRADED}) is brought up to this one as it is read, and loads as it was`, () => {
  const { save, recipe } = world()
  for (let version = OLDEST_UPGRADED; version < SAVE_VERSION; version++) {
    const checked = checkSave(savedBy(save, version))
    assert.ok(checked.ok, checked.ok ? '' : `version ${version}: ${checked.why}`)
    assert.equal(checked.save.version, SAVE_VERSION, `version ${version}`)
    assert.deepEqual(checked.save.dungeons, version < 11 ? undefined : save.dungeons, `version ${version}: how the pyramid was left`)
    const room = GameRoom.fromSave(checked.save, { wildAnimals: false })
    const held = (id: number): string[] =>
      (room.world.entity(id) as Held).inv.slots.filter((slot) => slot.count > 0).map((slot) => `${getItem(slot.item).key} ${slot.count}`)
    const bench = room.world.entity(BENCH) as Held & { recipe: number }
    assert.equal(bench.kind, 'oak-workbench', `version ${version}: the workbench is an oak workbench`)
    assert.equal(bench.recipe, recipe, `version ${version}: on the recipe it was on`)
    assert.deepEqual(held(BENCH), ['oak-plank 5'], `version ${version}`)
    const second = room.world.entity(SECOND) as Held & { recipe: number }
    assert.equal(second.kind, 'oak-workbench', `version ${version}: a palm workbench is an oak one`)
    assert.equal(second.recipe, recipe, `version ${version}: on the recipe it was on`)
    assert.deepEqual(
      second.inv.slots,
      (GameRoom.fromSave(save, { wildAnimals: false }).world.entity(SECOND) as Held).inv.slots,
      `version ${version}: each thing in its slot`,
    )
    assert.deepEqual(held(TABLE), ['glass 2'], `version ${version}: the alchemy table's slots as they are now`)
    assert.deepEqual(held(CHEST), ['rejuvenation-potion 2', 'glass 3'], `version ${version}`)
    assert.deepEqual(colonyOf(room.world.entity(BEES) as BeeBoxEntity), COLONY, `version ${version}: the bee box's colony in its slots`)
    assert.deepEqual(checked.save.boats, save.boats, `version ${version}: the raft a boat`)
    assert.deepEqual(
      checked.save.players.keeper.inventory.slice(0, 4),
      [
        ['oak-workbench', 1],
        ['rejuvenation-potion', 1],
        ['glass', 1],
        ['oak-workbench', 2],
      ],
      `version ${version}: what the player carries, by its key now`,
    )
  }
})

test('a world saved by a newer version of the game, or one older than any upgrade, is turned away', () => {
  const { save } = world()
  for (const version of [SAVE_VERSION + 1, OLDEST_UPGRADED - 1]) {
    const checked = checkSave({ ...save, version })
    assert.ok(!checked.ok && checked.why.includes('another version'), `version ${version}`)
  }
  for (let version = OLDEST_UPGRADED; version < SAVE_VERSION; version++) assert.ok(UPGRADES[version], `an upgrade from version ${version}`)
})

test('the saves folder writes a world it upgraded as it read it back as it is now, the file as it was kept beside it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'factory-upgrades-'))
  try {
    const { save } = world()
    const file = join(dir, `${save.code}.json.gz`)
    const before = gzipSync(JSON.stringify(savedBy(save, SAVE_VERSION - 1)))
    await writeFile(file, before)
    const folder = new SaveFolder(dir)
    assert.equal((await folder.read(save.code))?.version, SAVE_VERSION)
    assert.equal((fromBytes(await readFile(file)) as WorldSave).version, SAVE_VERSION, 'written back as it is now')
    assert.deepEqual(await readFile(`${file}.v${SAVE_VERSION - 1}-backup`), before, 'the file as it was, kept')
    assert.deepEqual(
      (await folder.list()).map((one) => one.code),
      [save.code],
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
