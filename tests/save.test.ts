import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { GameRoom, entityFromSave, entityToSave, type WorldSave } from '@factory/room'
import { checkSave } from '@factory/room/save-schema'
import { fromBytes, SaveFolder, toBytes } from '../app/server/src/save-folder.ts'
import {
  animalDef,
  BUILDINGS,
  countOf,
  createEntity,
  entityToState,
  hasInventory,
  Hasher,
  hashEntity,
  isBeltLike,
  recordOf,
  type BuildingKind,
  type Entity,
  CROPS,
  LIQUIDS,
  CRUCIBLE,
  crucibleData,
  emptyLunchbox,
  isSeaAt,
  itemId,
  ITEMS,
  LUNCHBOX_SETUP,
  lunchData,
  PLAYER_SPAWN,
  setSlot,
  STATION_LAYOUT,
  STATION_RECIPES,
  SUB,
  type ChestEntity,
  type ItemData,
  type StationEntity,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

const center = (x: number, y: number): { x: number; y: number } => ({ x: x * SUB + SUB / 2, y: y * SUB + SUB / 2 })

// A JSON round trip, as through a file.
const throughFile = (save: WorldSave): WorldSave => JSON.parse(JSON.stringify(save)) as WorldSave

// A save's keys of a list, to change as if it were made with other data.
const keysOf = (save: WorldSave, list: keyof WorldSave['keys']): string[] => save.keys[list] as string[]
const itemKeysOf = (save: WorldSave): string[] => keysOf(save, 'items')

// A save writes every building its own way (see SavedEntity), not as pages are sent it: here every kind, with each of its
// numbers set, its lists filled, an item in each slot (one carrying something), a belt's items and a name, comes back
// from a save (through JSON, as through a file) just as it was.
test('every kind of building comes back from a save as it was: its numbers, lists, slots (and what they carry), items on a belt and name', () => {
  const carried = crucibleData({ contents: [itemId('copper-chunk')], molten: 0, amount: 0 })!
  for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
    const entity = createEntity(900_000, kind, 5, -3, 2, itemId('flint')) as Entity & Record<string, unknown>
    if (isBeltLike(entity)) entity.lane = [{ item: itemId('flint'), pos: 120, prev: 120 }]
    const record = recordOf(kind)
    record?.fields.forEach((field, i) => (entity[field] = 7 + i))
    for (const list of record?.lists ?? []) entity[list] = [1, 2, 3, 4]
    if (hasInventory(entity)) entity.inv.slots.forEach((slot, i) => setSlot(slot, i === 0 ? CRUCIBLE : itemId('flint'), 1, i === 0 ? carried : undefined))
    if (record?.named) entity.name = 'Home'
    const back = entityFromSave(JSON.parse(JSON.stringify(entityToSave(entity))))
    assert.deepEqual(entityToState(back), entityToState(entity), kind)
    const hash = (one: Entity): number => {
      const hasher = new Hasher()
      hashEntity(hasher, one)
      return hasher.value
    }
    assert.equal(hash(back), hash(entity), kind)
  }
})

test('a saved world names its recipes, liquids and crops by key: they load right after their lists change order, and a recipe taken out is let go of', () => {
  const room = new GameRoom('SAVEKEYS', 77, { wildAnimals: false, plants: false })
  const recipe = STATION_RECIPES['oak-workbench'].at(-1)!
  const crop = CROPS.at(-1)!
  // A liquid a barrel holds that is not the first of the list.
  const liquid = LIQUIDS.findIndex((name, i) => i > 1 && name !== 'steam')
  assert.ok(recipe.number > 1 && crop.id > 1 && liquid > 1, 'none is the first of its list')
  const bench = createEntity(900_020, 'oak-workbench', 2, 2, 0)
  const gone = createEntity(900_023, 'oak-workbench', 8, 2, 0)
  const barrel = createEntity(900_021, 'barrel', 4, 2, 0)
  const plot = createEntity(900_022, 'plot', 6, 2, 0)
  Object.assign(bench, { recipe: recipe.number, active: 1 })
  Object.assign(gone, { recipe: 2, active: 1 })
  Object.assign(barrel, { liquid, amount: 3 })
  Object.assign(plot, { crop: crop.id })
  for (const entity of [bench, gone, barrel, plot]) room.world.addEntity(entity)
  const save = throughFile(room.exportSave())
  // As if saved when each list was in another order (the recipe, the liquid and the crop the first of theirs), and with a
  // recipe since taken out.
  const swap = (list: keyof WorldSave['keys'], a: number, b: number): void => {
    const keys = keysOf(save, list)
    ;[keys[a], keys[b]] = [keys[b], keys[a]]
  }
  swap('oak-workbench', 1, recipe.number)
  swap('liquids', 1, liquid)
  swap('crops', 1, crop.id)
  keysOf(save, 'oak-workbench')[2] = 'no-such-thing'
  const state = (id: number): Record<string, number> => save.chunks.flatMap((chunk) => chunk.entities).find((entity) => entity.id === id)!.numbers!
  state(900_020).recipe = 1
  state(900_021).liquid = 1
  state(900_022).crop = 1
  const loaded = GameRoom.fromSave(throughFile(save), { wildAnimals: false, plants: false })
  const numbers = (id: number): Record<string, number> => loaded.world.entity(id) as unknown as Record<string, number>
  assert.equal(numbers(900_020).recipe, recipe.number, 'the same recipe')
  assert.equal(numbers(900_021).liquid, liquid, 'the same liquid')
  assert.equal(numbers(900_022).crop, crop.id, 'the same crop')
  assert.equal(numbers(900_023).recipe, 0, 'a recipe no longer in the game is let go of')
})

test('a world saved and loaded again is the same, chunk by chunk, with its animals', () => {
  const room = new GameRoom('SAVE01', 77, { name: 'Home', wildAnimals: false })
  const client = new TestClient(room, 'Ada')
  run(room, [client], 5)
  client.player.inventory.slots[0] = { item: itemId('fence'), count: 2 }
  client.command({ k: 'place', x: 2, y: 2, slot: 0 })
  room.mobs.animals.spawn(animalDef('cow'), center(3, 3).x, center(3, 3).y, { sex: 'f' })
  run(room, [client], 30)
  const save = throughFile(room.exportSave())
  assert.equal(save.name, 'Home')
  const loaded = GameRoom.fromSave(save, { wildAnimals: false })
  assert.equal(loaded.name, 'Home')
  assert.equal(loaded.seed, 77)
  assert.equal(loaded.tick, room.tick)
  assert.deepEqual([...loaded.world.chunkIds], [...room.world.chunkIds])
  for (const chunk of room.world.chunkIds) assert.equal(loaded.world.hashChunk(chunk), room.world.hashChunk(chunk), `chunk ${chunk}`)
  assert.equal(loaded.world.entityAt(2, 2)?.kind, 'fence')
  const cows = (r: GameRoom) => r.mobs.animals.list().map((animal) => [animal.def.kind, animal.x, animal.y, animal.life.sex, animal.life.stats])
  assert.deepEqual(cows(loaded), cows(room))
})

test("an animal's stats are saved by name: loaded after the stats in its kind's file were put in another order, each is still its own", () => {
  const room = new GameRoom('SAVESTATS', 77, { wildAnimals: false, plants: false, animals: true })
  const cow = room.mobs.animals.spawn(animalDef('cow'), center(3, 3).x, center(3, 3).y, { sex: 'f' })
  const save = throughFile(room.exportSave())
  const keys = save.animals!.statKeys.cow
  assert.deepEqual(
    keys,
    animalDef('cow').life.stats.map((stat) => stat.key),
  )
  // As if saved when the cow's stats were the other way round (and one more, since taken out).
  save.animals!.statKeys.cow = ['gone', ...[...keys].reverse()]
  const saved = save.animals!.animals.find((animal) => animal.id === cow.id)!
  saved.stats = [123, ...[...saved.stats].reverse()]
  const loaded = GameRoom.fromSave(save, { wildAnimals: false, plants: false, animals: true })
  assert.deepEqual(loaded.mobs.animals.get(cow.id)!.life.stats, cow.life.stats)
})

test('an animal saved with more health than its kind has now comes back with what its kind has', () => {
  const room = new GameRoom('SAVEHP', 77, { wildAnimals: false, plants: false, animals: true })
  const cow = room.mobs.animals.spawn(animalDef('cow'), center(3, 3).x, center(3, 3).y, { sex: 'f' })
  const save = room.exportSave(1)
  save.animals!.animals.find((animal) => animal.id === cow.id)!.hp = cow.def.hp + 50
  const loaded = GameRoom.fromSave(save, { wildAnimals: false, plants: false, animals: true })
  assert.equal(loaded.mobs.animals.get(cow.id)!.hp, cow.def.hp)
})

test('a building of a kind no longer in the game is left out of a save when it loads, with a warning, and the rest loads', () => {
  const room = new GameRoom('SAVEGONE', 77, { wildAnimals: false })
  const client = new TestClient(room, 'Ada')
  run(room, [client], 5)
  client.player.inventory.slots[0] = { item: itemId('fence'), count: 1 }
  client.command({ k: 'place', x: 2, y: 2, slot: 0 })
  run(room, [client], 3)
  const save = throughFile(room.exportSave())
  const chunk = save.chunks.find((saved) => saved.entities.some((state) => state.kind === 'fence'))!
  chunk.entities.push({ ...chunk.entities.find((state) => state.kind === 'fence')!, id: 999_999, x: 3, kind: 'casting' } as never)
  const loaded = GameRoom.fromSave(save, { wildAnimals: false })
  assert.equal(loaded.world.entityAt(2, 2)?.kind, 'fence')
  assert.equal(loaded.world.entity(999_999), undefined)
  assert.ok(loaded.loadWarnings.some((warning) => warning.includes('casting')))
})

test('what is stuck in the ground (a spear) keeps its item through a save, even with the items numbered otherwise; one whose item is gone is left out', () => {
  const room = new GameRoom('SAVELOOSE', 77, { wildAnimals: false, plants: false })
  room.world.addEntity(createEntity(900_010, 'loose', 2, 2, 0, itemId('wood-spear')))
  room.world.addEntity(createEntity(900_011, 'loose', 4, 2, 0, itemId('wood-spear')))
  const save = throughFile(room.exportSave())
  // As if saved when the spear was item 5000, and the second's item was one taken out of the game since.
  const states = save.chunks.flatMap((chunk) => chunk.entities)
  states.find((state) => state.id === 900_010)!.numbers!.item = 5000
  states.find((state) => state.id === 900_011)!.numbers!.item = 5001
  itemKeysOf(save)[5000] = 'wood-spear'
  itemKeysOf(save)[5001] = 'no-such-thing'
  const loaded = GameRoom.fromSave(throughFile(save), { wildAnimals: false, plants: false })
  assert.equal((loaded.world.entity(900_010) as { item?: number } | undefined)?.item, itemId('wood-spear'))
  assert.equal(loaded.world.entity(900_011), undefined)
  assert.ok(loaded.loadWarnings.some((warning) => warning.includes('loose')))
})

test('a work station saved while it was working goes on once the world is loaded, with nobody at it', () => {
  const room = new GameRoom('SAVEWORK', 77, { wildAnimals: false, plants: false })
  const recipe = STATION_RECIPES['oak-workbench'].find((one) => one.inputs.every(([match]) => typeof match === 'number'))!
  const layout = STATION_LAYOUT['oak-workbench']
  const bench = createEntity(900_020, 'oak-workbench', 3, 3, 0, 0) as StationEntity
  // Enough in it to go on making the recipe for a good while.
  recipe.inputs.forEach(([item, need], i) => (bench.inv.slots[layout.inputs[i]] = { item: item as number, count: need * 10 }))
  if (recipe.tool) bench.inv.slots[layout.tool!] = { item: ITEMS.find((one) => one.tool === recipe.tool)!.id, count: 1 }
  Object.assign(bench, { recipe: recipe.number, active: 1 })
  room.world.addEntity(bench)
  const loaded = GameRoom.fromSave(throughFile(room.exportSave()), { wildAnimals: false, plants: false })
  assert.equal((loaded.world.entity(bench.id) as StationEntity).active, 1, 'saved working')
  for (let tick = 0; tick < recipe.ticks + 1; tick++) loaded.step()
  const after = loaded.world.entity(bench.id) as StationEntity
  assert.equal(after.active, 1, 'still working, with nobody at it')
  assert.deepEqual(after.inv.slots[layout.output], { item: recipe.output, count: recipe.count }, 'and it made one')
})

test('a player is linked to what they had by their name: they come back where they were, with their things', () => {
  const room = new GameRoom('SAVE02', 5, { name: 'Linked', wildAnimals: false })
  const ada = new TestClient(room, 'Ada')
  run(room, [ada], 5)
  ada.player.inventory.slots[3] = { item: itemId('flint'), count: 7 }
  ada.player.position = center(4, -2)
  room.leave(ada.player)
  // Back in the same running world.
  const again = new TestClient(room, 'ada')
  run(room, [again], 5)
  assert.equal(countOf(again.player.inventory, itemId('flint')), 7)
  assert.deepEqual(again.player.position, center(4, -2))
  // And in the world loaded from a save after a restart.
  again.player.inventory.slots[4] = { item: itemId('stick'), count: 3 }
  const loaded = GameRoom.fromSave(throughFile(room.exportSave()), { wildAnimals: false })
  const back = new TestClient(loaded, 'ADA')
  run(loaded, [back], 5)
  assert.equal(countOf(back.player.inventory, itemId('flint')), 7)
  assert.equal(countOf(back.player.inventory, itemId('stick')), 3)
  const stranger = new TestClient(loaded, 'Bob')
  assert.equal(countOf(stranger.player.inventory, itemId('flint')), 0, 'someone new starts with nothing')
})

test('two players in one game cannot share a name, in any case', () => {
  const room = new GameRoom('SAVE03', 5)
  new TestClient(room, 'Ada')
  assert.ok(room.hasPlayerNamed('ADA'))
  assert.ok(!room.hasPlayerNamed('Bob'))
})

test('item numbers in a save are put right by key when the items have changed since', () => {
  const room = new GameRoom('SAVE04', 5, { wildAnimals: false })
  const client = new TestClient(room, 'Ada')
  run(room, [client], 5)
  client.player.inventory.slots[0] = { item: itemId('stump'), count: 1 }
  client.command({ k: 'place', x: 2, y: 2, slot: 0 })
  run(room, [client], 5)
  const stump = room.world.entityAt(2, 2) as { inv: { slots: Array<{ item: number; count: number }> } }
  stump.inv.slots[1] = { item: itemId('oak-log'), count: 4 }
  const save = throughFile(room.exportSave())
  // As if the save were made when oak logs were item 999, and an item no longer in the game was in the stump.
  const oldLog = 999
  itemKeysOf(save)[oldLog] = 'oak-log'
  itemKeysOf(save)[itemId('oak-log')] = 'gone-item'
  const chunk = save.chunks.find((candidate) => candidate.entities.some((entity) => entity.kind === 'stump'))!
  const slots = chunk.entities.find((entity) => entity.kind === 'stump')!.slots!
  slots[1] = [oldLog, 4]
  slots[2] = [itemId('oak-log'), 2]
  const loaded = GameRoom.fromSave(save)
  const loadedSlots = (loaded.world.entityAt(2, 2) as unknown as typeof stump).inv.slots
  assert.deepEqual(loadedSlots[1], { item: itemId('oak-log'), count: 4 }, 'the log came back as an oak log')
  assert.equal(loadedSlots[2].count, 0, 'the item that is gone left its slot empty')
})

test('a rope on an animal goes back in its leader’s things in the save', () => {
  const room = new GameRoom('SAVE05', 5, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Ada')
  run(room, [client], 5)
  client.player.inventory.slots[0] = { item: itemId('rope'), count: 1 }
  const cow = room.mobs.animals.spawn(animalDef('cow'), center(1, 0).x, center(1, 0).y)
  client.command({ k: 'interact', animal: cow.id, slot: 0 })
  run(room, [client], 5)
  assert.equal(cow.life.leader, client.player.id)
  const save = room.exportSave()
  assert.ok(save.players.ada.inventory.some((slot) => slot?.[0] === 'rope'))
  // With every slot full but one stack of ropes to go back onto.
  for (const slot of client.player.inventory.slots) if (slot.only === undefined) setSlot(slot, itemId('stone'), 1)
  client.player.inventory.slots[3] = { item: itemId('rope'), count: 1 }
  assert.deepEqual(room.exportSave().players.ada.inventory[3], ['rope', 2])
})

test('the saves folder keeps a file per world, lists them newest first, and turns away what is not a save', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'factory-saves-'))
  try {
    const folder = new SaveFolder(dir)
    const first = new GameRoom('AAAAAA', 1, { name: 'First' }).exportSave(1_000)
    const second = new GameRoom('BBBBBB', 2, { name: 'Second' }).exportSave(2_000)
    await folder.write(first)
    await folder.write(second)
    assert.deepEqual(
      (await folder.list()).map((save) => save.name),
      ['Second', 'First'],
    )
    assert.equal((await folder.read('AAAAAA'))?.seed, 1)
    assert.equal(await folder.read('NOPE'), undefined)
    assert.ok(!checkSave({ hello: 'world' }).ok)
    assert.ok(!checkSave({ ...first, version: 99 }).ok, 'a save from a newer game is turned away')
    // Checked through and through: a building whose slot is not what a slot is, deep in a chunk, and why says where.
    const broken = throughFile(first)
    broken.chunks.push({ chunk: 0, entities: [{ id: 999_999, kind: 'chest', x: 0, y: 0, dir: 0, slots: [['oak-log', 3] as never] }], drops: [] })
    const checked = checkSave(broken)
    assert.ok(!checked.ok && checked.why.includes('slots'), checked.ok ? 'it was let through' : checked.why)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a save read or deleted while it is being written: the read gives the one being written, and the deleted one stays deleted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'factory-saves-'))
  try {
    const folder = new SaveFolder(dir)
    const room = new GameRoom('AAAAAA', 1, { name: 'First' })
    await folder.write(room.exportSave(1_000))
    const again = folder.write(room.exportSave(2_000))
    assert.equal((await folder.read('AAAAAA'))?.savedAt, 2_000)
    await again
    const last = folder.write(room.exportSave(3_000))
    assert.equal(await folder.remove('AAAAAA'), true)
    await last
    assert.equal(await folder.read('AAAAAA'), undefined)
    assert.deepEqual(await folder.codes(), [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a save keeps only what differs from what the seed grows: it is small, and what was felled stays felled', () => {
  const room = new GameRoom('SAVE06', 12345, { name: 'Small', wildAnimals: false })
  const client = new TestClient(room, 'Ada')
  for (let cy = -2; cy <= 2; cy++) {
    for (let cx = -2; cx <= 2; cx++) {
      client.player.position = { x: (cx * 32 + 16) * SUB, y: (cy * 32 + 16) * SUB }
      run(room, [client], 3)
    }
  }
  // And over on the mountains' island, where the rocks are.
  const mountain = room.terrain.sites[1]
  client.player.position = { x: mountain.x * SUB, y: mountain.y * SUB }
  run(room, [client], 3)
  const entities = room.world.chunkIds.flatMap((id) => [...room.world.chunk(id)!.entities])
  const felled = entities.find((entity) => entity.kind === 'tree')!
  const hurt = entities.find((entity) => entity.kind === 'rock')!
  room.world.removeEntity(felled.id)
  ;(hurt as { hp: number }).hp = 3
  const save = throughFile(room.exportSave())
  const whole = save.chunks.reduce((sum, chunk) => sum + chunk.entities.length, 0)
  assert.ok(whole < entities.length / 20, `only what changed is saved whole (${whole} of ${entities.length})`)
  assert.ok(toBytes(save).length < 20_000, `the file is small (${toBytes(save).length} bytes)`)
  const loaded = GameRoom.fromSave(save)
  assert.equal(loaded.world.entity(felled.id), undefined, 'the felled tree stays felled')
  assert.equal((loaded.world.entity(hurt.id) as { hp: number }).hp, 3, 'the hurt rock stays hurt')
  for (const chunk of room.world.chunkIds) assert.equal(loaded.world.hashChunk(chunk), room.world.hashChunk(chunk))
  assert.deepEqual(loaded.loadWarnings, [])
})

test('a save unzipped (plain JSON, as someone editing an exported world might leave it) still loads', () => {
  const room = new GameRoom('SAVE07', 9, { name: 'Plain', wildAnimals: false })
  const client = new TestClient(room, 'Ada')
  run(room, [client], 5)
  const checked = checkSave(fromBytes(Buffer.from(JSON.stringify(room.exportSave()))))
  assert.ok(checked.ok)
  const loaded = GameRoom.fromSave(checked.save)
  for (const chunk of room.world.chunkIds) assert.equal(loaded.world.hashChunk(chunk), room.world.hashChunk(chunk))
  assert.ok(!checkSave({ ...room.exportSave(), version: 2 }).ok, 'one from an earlier version is turned away')
})

test('what an item carries (a crucible its metal, a lunchbox its food) is kept through a save, in a chest, on the ground and in a player’s things, its item numbers put right by key', () => {
  const room = new GameRoom('SAVEDATA', 5, { wildAnimals: false, plants: false })
  const ada = new TestClient(room, 'Ada')
  run(room, [ada], 5)
  const [copper, ingot, bread, berries] = ['copper-chunk', 'copper-ingot', 'bread', 'berries'].map(itemId)
  const holding = crucibleData({ contents: [copper, copper], molten: 0, amount: 0 })!
  const molten = crucibleData({ contents: [], molten: ingot, amount: 2 })!
  const contents = emptyLunchbox()
  contents.slots[1] = { item: bread, count: 3 }
  contents.slots[3] = { item: berries, count: 5 }
  const lunch = lunchData(contents)!
  const chest = createEntity(900_030, 'chest', 3, 3, 0, 0) as ChestEntity
  setSlot(chest.inv.slots[2], CRUCIBLE, 1, holding)
  room.world.addEntity(chest)
  room.world.addDrop({ id: 900_040, item: CRUCIBLE, count: 1, x: center(5, 3).x, y: center(5, 3).y, born: room.tick, data: molten })
  setSlot(ada.player.inventory.slots[5], LUNCHBOX_SETUP.item, 1, lunch)
  const save = throughFile(room.exportSave())
  // As if saved when copper chunks, copper ingots and bread had other numbers, and berries were an item since taken out.
  const renumbered = new Map([
    [copper, 7000],
    [ingot, 7001],
    [bread, 7002],
  ])
  for (const [now, then] of renumbered) itemKeysOf(save)[then] = itemKeysOf(save)[now]
  for (const now of [...renumbered.keys(), berries]) itemKeysOf(save)[now] = 'no-such-thing'
  const back = (data: ItemData): ItemData =>
    JSON.parse(JSON.stringify(data), (key, value) =>
      typeof value === 'number' && renumbered.has(value) && key !== 'amount' ? renumbered.get(value) : value,
    ) as ItemData
  const saved = save.chunks.flatMap((chunk) => chunk.entities).find((state) => state.id === chest.id)!
  assert.deepEqual(saved.slots![2], [CRUCIBLE, 1, holding], 'the chest is saved with what its crucible carries')
  saved.slots![2] = [CRUCIBLE, 1, back(holding)]
  const drop = save.chunks.flatMap((chunk) => chunk.drops).find((state) => state.id === 900_040)!
  assert.deepEqual(drop.data, molten, 'and the crucible on the ground')
  drop.data = back(drop.data!)
  const slot = save.players.ada.inventory[5]!
  assert.deepEqual(slot, ['lunchbox', 1, lunch], 'and the lunchbox in Ada’s things')
  slot[2] = back(slot[2]!)
  const loaded = GameRoom.fromSave(save, { wildAnimals: false, plants: false })
  const loadedChest = loaded.world.entity(chest.id) as ChestEntity
  assert.deepEqual(loadedChest.inv.slots[2], { item: CRUCIBLE, count: 1, data: holding })
  assert.deepEqual(loaded.world.drop(900_040)?.data, molten)
  for (const chunk of room.world.chunkIds) assert.equal(loaded.world.hashChunk(chunk), room.world.hashChunk(chunk), `chunk ${chunk}`)
  const again = new TestClient(loaded, 'Ada')
  run(loaded, [again], 5)
  const box = again.player.inventory.slots[5]
  assert.equal(box.item, LUNCHBOX_SETUP.item)
  const kept = emptyLunchbox()
  kept.slots[1] = { item: bread, count: 3 }
  assert.deepEqual(box.data, lunchData(kept), 'the bread is still in it; the berries, gone from the game, are not')
  assert.deepEqual(again.inventory?.slots[5].data, box.data, 'as the page is told')
})

test('a player who logged off aboard a boat that is gone when they come back wakes at their sleeping bag (or the spawn), not out at sea', () => {
  const room = new GameRoom('BOATGONE', 77, { wildAnimals: false })
  const sailor = new TestClient(room, 'Sailor')
  run(room, [sailor], 5)
  // Open sea a few tiles east of the forest's coast.
  const forest = room.terrain.sites[0]
  let x = forest.x
  while (!isSeaAt(room.terrain, x, forest.y) || !isSeaAt(room.terrain, x + 6, forest.y)) x++
  const at = center(x + 4, forest.y)
  const boat = room.boats.add({ kind: 'raft', x: at.x, y: at.y, angle: 0 })
  sailor.player.position = { ...at }
  sailor.player.aboard = { boat: boat.id, x: 0, y: 0 }
  run(room, [sailor], 2)
  room.leave(sailor.player)
  // The boat still there: back on it.
  const again = new TestClient(room, 'Sailor')
  run(room, [again], 2)
  assert.equal(again.player.aboard?.boat, boat.id, 'back aboard')
  room.leave(again.player)
  // Gone (as from a save without it): the spawn, with no sleeping bag.
  const save = throughFile(room.exportSave())
  delete save.boats
  const loaded = GameRoom.fromSave(save, { wildAnimals: false })
  const back = new TestClient(loaded, 'Sailor')
  run(loaded, [back], 2)
  assert.equal(back.player.aboard, undefined)
  assert.ok(!isSeaAt(loaded.terrain, Math.floor(back.player.position.x / SUB), Math.floor(back.player.position.y / SUB)), 'on land')
  assert.ok(Math.hypot(back.player.position.x - PLAYER_SPAWN.x, back.player.position.y - PLAYER_SPAWN.y) < SUB, 'at the spawn')
})
