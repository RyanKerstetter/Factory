import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  agroundBy,
  ashoreIn,
  BEACHED,
  countOf,
  createEntity,
  fencePost,
  floorDiv,
  LEAD_LENGTH,
  ROPE_HELD,
  HULLS,
  STATION_RECIPES,
  fromBoat,
  itemId,
  KEY_LEFT,
  KEY_RIGHT,
  overlapsSolid,
  PET_SLOT,
  PLAYER_SPAWN,
  WALK_SPEED,
  boatFits,
  solidIn,
  SUB,
  tileMiddle,
  tileOfUnits,
  TPS,
  waterAt,
  type BoatPose,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// A boat in the middle of a tile, square to the world.
const onTile = (x: number, y: number): BoatPose => ({ kind: 'raft', ...tileMiddle(x, y), angle: 0 })
const { half, deck } = HULLS.raft
// Nobody aboard anything, and no wind to speak of.
const ADRIFT = [{ angle: 0, speed: 0 }, new Set<number>()] as const

// A room with a boat and an oar in the first two slots of a player's inventory, and somewhere on the water near the
// spawn where a boat fits with land straight to its left (west), right against it: the boat's tile, and where a player
// stands on that land, just clear of the water, level with the boat's middle.
function shore(): { room: GameRoom; client: TestClient; tile: { x: number; y: number }; pose: BoatPose; land: { x: number; y: number } } {
  const room = new GameRoom('BOAT', 11, { wildAnimals: false, plants: false, animals: true, terrain: { radius: 110 } })
  const client = new TestClient(room, 'Sailor')
  run(room, [client], 5)
  client.player.inventory.slots[0] = { item: itemId('raft'), count: 1 }
  client.player.inventory.slots[1] = { item: itemId('oar'), count: 1 }
  const ashore = ashoreIn(room.world, () => room.terrain)
  const solid = solidIn(room.world, () => room.terrain)
  const sx = floorDiv(PLAYER_SPAWN.x, SUB)
  const sy = floorDiv(PLAYER_SPAWN.y, SUB)
  for (let r = 3; r < 120; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (const dx of [-r, r]) {
        const tile = { x: sx + dx, y: sy + dy }
        const pose = onTile(tile.x, tile.y)
        if (!boatFits(pose, ashore, [])) continue
        // The boat pushed west as far as it floats: right against the shore (open sea to the west: not here).
        const against = { ...pose }
        while (against.x >= pose.x - 3 * SUB && boatFits({ ...against, x: against.x - 4 }, ashore, [])) against.x -= 4
        if (against.x < pose.x - 3 * SUB) continue
        const land = { x: against.x - half.x - 80, y: against.y }
        if (overlapsSolid(land, solid)) continue
        return { room, client, tile, pose: against, land }
      }
    }
  }
  throw new Error('no shore found near the spawn')
}

const keys = (room: GameRoom, client: TestClient, pressed: number, ticks: number, from: { seq: number }): void => {
  for (let i = 0; i < ticks; i++) {
    room.receiveInputs(client.player, [[++from.seq, pressed]])
    run(room, [client], 1)
  }
}

test('a boat goes down on water only, on the rope of who put it down; pulled in to the shore, it is stepped onto and ridden as it is rowed', () => {
  const { room, client, tile, pose, land } = shore()
  // Not on land.
  client.player.position = { x: land.x, y: land.y }
  client.command({ k: 'place', x: floorDiv(land.x, SUB), y: floorDiv(land.y, SUB), slot: 0 })
  run(room, [client], 2)
  assert.equal(room.boats.list().length, 0, 'a boat does not go on land')
  client.command({ k: 'place', x: tile.x, y: tile.y, slot: 0 })
  run(room, [client], 2)
  assert.equal(room.boats.list().length, 1, 'a boat goes on water')
  assert.equal(client.player.inventory.slots[0].count, 0, 'the boat is used up')
  // Where it was put down (its middle on the tile's), on the player's rope.
  const boat = room.boats.list()[0]
  const placedAt = onTile(tile.x, tile.y)
  assert.deepEqual({ x: boat.x, y: boat.y }, { x: placedAt.x, y: placedAt.y })
  assert.equal(boat.leader, client.player.id, 'on their rope')
  // Walking away inland, the rope pulls it in, right up against the shore.
  const seq = { seq: 0 }
  keys(room, client, KEY_LEFT, 40, seq)
  assert.ok(boat.x <= pose.x + 8 && boat.x > pose.x - SUB / 2, `pulled in to the shore, and up onto it a little (${boat.x - pose.x})`)
  // Walking back, they step onto it, a step like any other (no jump).
  let before = { ...client.player.position }
  let boardedAfter = 0
  for (let n = 0; n < 80 && !client.player.aboard; n++) {
    before = { ...client.player.position }
    keys(room, client, KEY_RIGHT, 1, seq)
    boardedAfter = n
  }
  assert.ok(client.player.aboard, `walking onto the boat boards it (after ${boardedAfter} steps)`)
  assert.equal(client.player.aboard.boat, boat.id)
  const stepped = Math.hypot(client.player.position.x - before.x, client.player.position.y - before.y)
  assert.ok(stepped <= WALK_SPEED + 1, `stepping aboard moves them one step (${stepped} units)`)
  // And on in, a step at a time.
  before = { ...client.player.position }
  keys(room, client, KEY_RIGHT, 1, seq)
  assert.ok(Math.abs(client.player.position.x - before.x - WALK_SPEED) <= 1, 'on in at walking pace')

  // Walking on across it never takes them off into the water.
  keys(room, client, KEY_RIGHT, 30, seq)
  assert.ok(client.player.aboard, 'still aboard')
  assert.ok(client.player.aboard.x <= deck.x, 'at the far edge of its deck, no further')

  // Back to the middle, and an oar's strokes aimed east push the boat off the shore and away east, with them on it.
  client.player.aboard = { boat: boat.id, x: 0, y: 0 }
  const startX = boat.x
  for (let stroke = 0; stroke < 3; stroke++) {
    client.command({ k: 'attack', slot: 1, x: client.player.position.x + 4 * SUB, y: client.player.position.y })
    run(room, [client], 30)
  }
  assert.ok(boat.x > startX + SUB / 2, `the boat moved east (${boat.x - startX} units)`)
  assert.ok(Math.abs(boat.angle) < 0.01, 'pulled through its middle, it does not turn')
  const carried = fromBoat(boat, client.player.aboard!)
  assert.deepEqual(client.player.position, carried, 'the player goes with it')
  // The water slows it to a stop.
  run(room, [client], 400)
  assert.equal(boat.vx, 0, 'it comes to a stop')
})

test('a boat rowed from its edge turns (and the water slows its turning); it stops at the shore; a player steps off it onto land', () => {
  const { room, client, tile, pose, land } = shore()
  client.player.position = { x: land.x, y: land.y }
  client.command({ k: 'place', x: tile.x, y: tile.y, slot: 0 })
  run(room, [client], 2)
  const boat = room.boats.list()[0]
  // Aboard at its south edge, rowing east: off its middle, so it turns.
  client.player.aboard = { boat: boat.id, x: 0, y: deck.y }
  run(room, [client], 1)
  client.command({ k: 'attack', slot: 1, x: client.player.position.x + 4 * SUB, y: client.player.position.y })
  run(room, [client], 10)
  assert.ok(Math.abs(boat.angle) > 0.02, `it turns (${boat.angle})`)
  const turning = Math.abs(boat.spin)
  run(room, [client], 20)
  assert.ok(Math.abs(boat.spin) < turning, 'its turning slows')
  assert.deepEqual(client.player.position, fromBoat(boat, client.player.aboard!), 'the player turns with it')

  // Rowed back west into the shore, over and over: it never goes onto the land.
  const ashore = ashoreIn(room.world, () => room.terrain)
  client.player.aboard = { boat: boat.id, x: 0, y: 0 }
  // Square again, a little out from where it was put down.
  Object.assign(boat, { x: pose.x + 2 * SUB, y: pose.y, angle: 0, vx: 0, vy: 0, spin: 0 })
  assert.ok(boatFits(boat, ashore, []), 'out on the water')
  for (let stroke = 0; stroke < 6; stroke++) {
    client.command({ k: 'attack', slot: 1, x: client.player.position.x - 4 * SUB, y: client.player.position.y })
    for (let t = 0; t < 20; t++) {
      run(room, [client], 1)
      assert.ok(boatFits(boat, ashore, [], BEACHED), 'it runs no further up the shore than it can')
    }
  }
  assert.ok(boat.x < pose.x + SUB / 2, 'it is back at the shore')

  // Back flush against the shore where the player came aboard, walking west, they step off onto the land.
  Object.assign(boat, pose, { vx: 0, vy: 0, spin: 0 })
  run(room, [client], 1)
  const seq = { seq: 0 }
  // A step at a time, out over the edge and off, never a jump.
  for (let n = 0; n < 20; n++) {
    const before = { ...client.player.position }
    keys(room, client, KEY_LEFT, 1, seq)
    const stepped = Math.hypot(client.player.position.x - before.x, client.player.position.y - before.y)
    assert.ok(stepped <= WALK_SPEED + 1, `a step of ${stepped} units`)
  }
  assert.equal(client.player.aboard, undefined, 'stepped off')
  assert.ok(ashore(client.player.position.x, client.player.position.y) > 0, 'onto land')
})

test('boats are saved, and so is who is aboard', () => {
  const { room, client, tile, land } = shore()
  client.player.position = { x: land.x, y: land.y }
  client.command({ k: 'place', x: tile.x, y: tile.y, slot: 0 })
  run(room, [client], 2)
  const boat = room.boats.list()[0]
  client.player.aboard = { boat: boat.id, x: 20, y: -30 }
  run(room, [client], 1)
  const save = room.exportSave(0)
  const loaded = GameRoom.fromSave(save)
  assert.equal(loaded.boats.list().length, 1)
  const back = new TestClient(loaded, 'Sailor')
  assert.deepEqual(back.player.aboard, { boat: boat.id, x: 20, y: -30 }, 'back aboard where they were')
})

test('out in the deep sea, far from land, a boat is much slower than in the shallows', () => {
  const { room, pose } = shore()
  const ashore = ashoreIn(room.world, () => room.terrain)
  // A spot of deep sea: straight out from the spawn until the sea is deep.
  let deepPose: BoatPose | undefined
  for (let r = 10; r < 400 && !deepPose; r++) {
    const candidate = onTile(floorDiv(PLAYER_SPAWN.x, SUB) + r, floorDiv(PLAYER_SPAWN.y, SUB))
    if (room.boats.isDeep(candidate) && boatFits(candidate, ashore, [])) deepPose = { ...candidate, x: candidate.x + 20 * SUB }
  }
  assert.ok(deepPose && room.boats.isDeep(deepPose), 'there is deep sea out there')
  assert.ok(!room.boats.isDeep(pose), 'by the shore is not deep')
  const shallow = room.boats.add({ ...pose, x: pose.x + SUB })
  const deep = room.boats.add(deepPose!)
  const distance = (boat: typeof shallow): number => {
    const start = { x: boat.x, y: boat.y }
    room.boats.row(boat.id, boat, -Math.PI / 2)
    for (let t = 0; t < 60; t++) room.boats.step(ashore, ...ADRIFT)
    return Math.hypot(boat.x - start.x, boat.y - start.y)
  }
  const near = distance(shallow)
  const far = distance(deep)
  assert.ok(far < near * 0.4, `a stroke takes it much less far in the deep (${Math.round(far)} against ${Math.round(near)} units)`)
})

test('a pet rides the boat with its owner, staying on its deck as it is rowed, and steps off with them', () => {
  const { room, client, tile, land } = shore()
  client.player.position = { x: land.x, y: land.y }
  client.command({ k: 'place', x: tile.x, y: tile.y, slot: 0 })
  run(room, [client], 2)
  const boat = room.boats.list()[0]
  Object.assign(client.player.inventory.slots[PET_SLOT], { item: itemId('straw-golem'), count: 1 })
  run(room, [client], 3)
  const pet = room.pets.of(client.player.id)!
  assert.ok(pet, 'the pet is out')
  client.player.aboard = { boat: boat.id, x: 0, y: 0 }
  run(room, [client], 2)
  const onDeck = (): boolean => {
    const dx = pet.x - boat.x
    const dy = pet.y - boat.y
    const along = dx * Math.cos(boat.angle) + dy * Math.sin(boat.angle)
    const across = -dx * Math.sin(boat.angle) + dy * Math.cos(boat.angle)
    return Math.abs(along) <= half.x && Math.abs(across) <= half.y
  }
  assert.ok(onDeck(), 'aboard with its owner')
  const startX = boat.x
  client.command({ k: 'attack', slot: 1, x: client.player.position.x + 4 * SUB, y: client.player.position.y })
  for (let n = 0; n < 60; n++) {
    run(room, [client], 1)
    assert.ok(onDeck(), `still on the deck as it moves (tick ${n})`)
  }
  assert.ok(boat.x > startX + SUB / 2, 'the boat moved')
  client.player.aboard = undefined
  client.player.position = { x: land.x, y: land.y }
  run(room, [client], 2)
  assert.ok(!onDeck(), 'off again with its owner')
})

test('a boat and an oar are made at the stump (and so at the oak workbench too)', () => {
  assert.ok(STATION_RECIPES.stump.some((recipe) => recipe.output === itemId('raft')))
  assert.ok(STATION_RECIPES.stump.some((recipe) => recipe.output === itemId('oar')))
  assert.ok(STATION_RECIPES['oak-workbench'].some((recipe) => recipe.output === itemId('raft')))
})

test('a player aboard one boat walks across onto another right beside it', () => {
  const { room, client, pose } = shore()
  const ashore = ashoreIn(room.world, () => room.terrain)
  const first = room.boats.add(pose)
  // The second just east of it, a little gap between.
  let second
  for (let dy = 0; dy < 6 * SUB && !second; dy += SUB / 4) {
    for (const y of [pose.y + dy, pose.y - dy]) {
      const there = { ...pose, x: pose.x + 2 * half.x + 12, y }
      const firstThere = { ...pose, y }
      if (boatFits(there, ashore, []) && boatFits(firstThere, ashore, [])) {
        Object.assign(first, firstThere)
        second = room.boats.add(there)
        break
      }
    }
  }
  assert.ok(second, 'room for two boats side by side')
  client.player.aboard = { boat: first.id, x: 0, y: 0 }
  run(room, [client], 1)
  keys(room, client, KEY_RIGHT, 20, { seq: 0 })
  assert.equal(client.player.aboard?.boat, second.id, 'aboard the second boat')
  assert.deepEqual(client.player.position, fromBoat(second, client.player.aboard!))
})

test('a rope on a boat pulls it in after the player; tied to a fence, it is held there; untied, the rope comes back', () => {
  const { room, client, pose, land } = shore()
  const ashore = ashoreIn(room.world, () => room.terrain)
  client.player.inventory.slots[2] = { item: itemId('rope'), count: 2 }
  client.player.position = { ...land }
  // Out on the water, a few tiles from the shore.
  let out = { ...pose }
  while (out.x < pose.x + 3 * SUB && boatFits({ ...out, x: out.x + 8 }, ashore, [])) out = { ...out, x: out.x + 8 }
  assert.ok(out.x - pose.x > 2 * SUB, 'open water out from the shore')
  const boat = room.boats.add(out)
  client.command({ k: 'boatRope', boat: boat.id, slot: 2 })
  run(room, [client], 3)
  assert.equal(boat.leader, client.player.id, "on the player's rope")
  assert.equal(countOf(client.player.inventory, itemId('rope')), 1)
  run(room, [client], 2)
  assert.ok(out.x - boat.x < SUB / 2, 'not yanked in at once')
  run(room, [client], 2 * TPS)
  assert.ok(boat.x < out.x, 'pulled in')
  assert.ok(Math.hypot(boat.x - land.x, boat.y - land.y) <= LEAD_LENGTH + SUB / 4, 'to within a rope of the player')

  // A fence on the land by the player: right clicked, then the boat, it is tied there on the player's rope.
  const fence = createEntity(90_001, 'fence', floorDiv(land.x, SUB) - 1, floorDiv(land.y, SUB), 0, 0)
  room.world.addEntity(fence)
  client.command({ k: 'tie', fence: fence.id, boat: boat.id })
  run(room, [client], 3)
  assert.equal(boat.post, fence.id)
  assert.equal(boat.leader, 0)
  assert.equal(countOf(client.player.inventory, itemId('rope')), 1, 'the rope it was led on, moved to the fence')
  // Rowed hard away, it is held.
  for (let i = 0; i < 10; i++) room.boats.row(boat.id, boat, 0)
  run(room, [client], 90)
  const post = fencePost(fence)
  assert.ok(Math.hypot(boat.x - post.x, boat.y - post.y) <= ROPE_HELD + 2, 'held by the fence')
  // A fence holds one thing.
  client.command({ k: 'tie', fence: fence.id, boat: boat.id })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'postTaken')
  // Saved tied.
  const loaded = GameRoom.fromSave(room.exportSave(0))
  assert.equal(loaded.boats.get(boat.id)?.post, fence.id)
  // Untied at the fence, the rope back.
  client.command({ k: 'use', id: fence.id, slot: -1 })
  run(room, [client], 3)
  assert.equal(boat.post, 0)
  assert.equal(countOf(client.player.inventory, itemId('rope')), 2)
})

test('a page is told of every boat there is for its map, however far off', () => {
  const { room, client, pose } = shore()
  const near = room.boats.add(pose)
  const far = room.boats.add({ kind: 'sailboat', ...tileMiddle(room.terrain.reach.right + 400, 0), angle: 0 })
  run(room, [client], TPS + 1)
  assert.deepEqual(client.fleet?.map(([id]) => id).sort(), [near.id, far.id].sort())
  assert.deepEqual(client.fleet?.find(([id]) => id === far.id)?.slice(2), [Math.round(far.x), Math.round(far.y)])
})

test('a boat run into the shore stays there, up on the sand a little, with nobody aboard; and a few strokes push it off', () => {
  for (const kind of ['raft', 'sailboat'] as const) {
    const { room, pose } = shore()
    const ashore = ashoreIn(room.world, () => room.terrain)
    const boat = room.boats.add({ ...pose, kind, x: pose.x + 2 * SUB, angle: 0 })
    const adrift = (ticks: number): void => {
      for (let t = 0; t < ticks; t++) room.boats.step(ashore, ...ADRIFT)
    }
    for (let stroke = 0; stroke < 8; stroke++) {
      room.boats.row(boat.id, boat, Math.PI)
      adrift(20)
    }
    const up = agroundBy(boat, ashore)
    assert.ok(up > 0 && up <= BEACHED, `${kind}: up on the shore (${up})`)
    const lay = { x: boat.x, y: boat.y }
    adrift(600)
    assert.deepEqual({ x: boat.x, y: boat.y }, lay, `${kind}: it has not shifted`)
    let strokes = 0
    while (agroundBy(boat, ashore) > 0 && strokes < 8) {
      room.boats.row(boat.id, boat, 0)
      adrift(15)
      strokes++
    }
    assert.ok(agroundBy(boat, ashore) <= 0, `${kind}: afloat again`)
  }
})

test('the wind does not take a sailboat left on the shore with its sail up', () => {
  const { room, pose } = shore()
  const ashore = ashoreIn(room.world, () => room.terrain)
  const boat = room.boats.add({ ...pose, kind: 'sailboat', x: pose.x + 3 * SUB, angle: Math.PI })
  while (agroundBy(boat, ashore) <= 0) boat.x -= 2
  Object.assign(boat.sailing!, { sail: 1, set: 1, sheet: 1, boom: 1 })
  const lay = { x: boat.x, y: boat.y }
  for (let t = 0; t < 300; t++) room.boats.step(ashore, { angle: 0, speed: 12 }, new Set())
  assert.ok(Math.hypot(boat.x - lay.x, boat.y - lay.y) < SUB / 8, 'where it was left')
})

test('nothing solid is built where a boat lies on the shore', () => {
  const { room, client, pose } = shore()
  const ashore = ashoreIn(room.world, () => room.terrain)
  const boat = room.boats.add(pose)
  while (agroundBy(boat, ashore) < BEACHED * 0.9) boat.x -= 2
  const bow = { x: tileOfUnits(boat.x - half.x), y: tileOfUnits(boat.y) }
  if (waterAt(room.terrain, bow.x, bow.y)) bow.x--
  boat.x = bow.x * SUB + SUB - 20 + half.x
  client.player.position = tileMiddle(bow.x - 2, bow.y)
  client.player.inventory.slots[0] = { item: itemId('chest'), count: 1 }
  const entity = room.world.entityAt(bow.x, bow.y)
  if (entity) room.world.removeEntity(entity.id)
  client.command({ k: 'place', x: bow.x, y: bow.y, slot: 0 })
  run(room, [client], 2)
  assert.equal(room.world.entityAt(bow.x, bow.y), undefined)
})
