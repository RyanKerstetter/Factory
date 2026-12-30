import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  animalDef,
  boatAt,
  boatFits,
  countOf,
  createEntity,
  floatsAt,
  floorDiv,
  groundStops,
  HULLS,
  isDeepSeaAt,
  isFloorKind,
  itemId,
  KEY_DOWN,
  KEY_UP,
  openWaterAt,
  PIER_WIDTH,
  PLAYER_SPAWN,
  solidIn,
  SUB,
  tileMiddle,
  tileOfUnits,
  waterAt,
  type BoatPose,
  type BuildingKind,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

type Tile = { x: number; y: number }

// A room with a player on the shore, holding what is asked for (in slot order), and three tiles in a row out from the
// land they stand on, all shallow water.
function shore(name: string, items: Record<string, number>): { room: GameRoom; client: TestClient; land: Tile; out: Tile[] } {
  const room = new GameRoom(name, 11, { wildAnimals: false, plants: false, terrain: { radius: 110 } })
  const client = new TestClient(room, 'Builder')
  run(room, [client], 5)
  Object.entries(items).forEach(([key, count], slot) => {
    client.player.inventory.slots[slot] = { item: itemId(key), count }
  })
  const sx = floorDiv(PLAYER_SPAWN.x, SUB)
  const sy = floorDiv(PLAYER_SPAWN.y, SUB)
  const shallow = (x: number, y: number): boolean => waterAt(room.terrain, x, y) && !isDeepSeaAt(room.terrain, x, y)
  for (let r = 3; r < 120; r++) {
    for (let y = sy - r; y <= sy + r; y++) {
      const land = { x: sx + r, y }
      const out = [1, 2, 3].map((n) => ({ x: land.x + n, y }))
      if (groundStops(room.world, room.terrain, land.x, land.y) || !out.every((tile) => shallow(tile.x, tile.y))) continue
      client.player.position = tileMiddle(land.x, land.y)
      return { room, client, land, out }
    }
  }
  throw new Error('no shore found near the spawn')
}

const place = (room: GameRoom, client: TestClient, tile: Tile, slot: number): string | undefined => {
  client.command({ k: 'place', x: tile.x, y: tile.y, slot })
  run(room, [client], 2)
  const result = client.results.at(-1)
  return result?.ok ? undefined : result?.why
}

test('a pier goes in shallow water only, and is walked on over it', () => {
  const { room, client, land, out } = shore('PIER', { pier: 5 })
  const solid = solidIn(room.world, () => room.terrain)
  assert.ok(isFloorKind('pier'))
  assert.equal(place(room, client, { x: land.x - 1, y: land.y }, 0), 'pierWater')
  assert.notEqual(solid(out[0].x, out[0].y), false, 'water stops them')
  assert.equal(place(room, client, out[0], 0), undefined)
  assert.equal(solid(out[0].x, out[0].y), false, 'the pier does not')
  assert.equal(openWaterAt(room.world, room.terrain, out[0].x, out[0].y), false)
  // Never out in the deep.
  let deep = out[0].x
  while (!isDeepSeaAt(room.terrain, deep, land.y)) deep++
  client.player.position = tileMiddle(deep - 1, land.y)
  client.player.fly = 1
  assert.equal(place(room, client, { x: deep, y: land.y }, 0), 'pierWater')
})

test('a fence goes on a pier, but nothing that grows does', () => {
  const { room, client, out } = shore('PIERTOP', { pier: 5, fence: 2, farmland: 1 })
  assert.equal(place(room, client, out[0], 1), 'water')
  assert.equal(place(room, client, out[0], 0), undefined)
  assert.equal(place(room, client, out[0], 2), 'barren')
  assert.equal(place(room, client, out[0], 1), undefined)
  assert.equal(room.world.entityAt(out[0].x, out[0].y)?.kind, 'fence' satisfies BuildingKind)
  assert.equal(room.world.floorAt(out[0].x, out[0].y)?.kind, 'pier' satisfies BuildingKind)
})

test('the building hammer takes up a pier, but not from under anyone; what lay on it comes to them', () => {
  const { room, client, land, out } = shore('PIERUP', { 'building-hammer': 1 })
  const [tile, next] = out
  room.world.addEntity(createEntity(960, 'pier', tile.x, tile.y, 0, 0))
  room.world.addEntity(createEntity(961, 'pier', next.x, next.y, 0, 0))
  const swing = (at: Tile): string | undefined => {
    client.command({ k: 'hammer', x: at.x, y: at.y, slot: 0 })
    run(room, [client], 2)
    const result = client.results.at(-1)
    return result?.ok ? undefined : result?.why
  }
  // Under the player themselves, or an animal.
  client.player.position = tileMiddle(tile.x, tile.y)
  assert.equal(swing(tile), 'pierInUse')
  client.player.position = tileMiddle(land.x, land.y)
  const chicken = room.mobs.animals.spawn(animalDef('chicken'), tileMiddle(tile.x, tile.y).x, tileMiddle(tile.x, tile.y).y)
  chicken.stunnedUntil = Number.MAX_SAFE_INTEGER
  assert.equal(swing(tile), 'pierInUse')
  room.mobs.remove(chicken.id)
  room.world.addDrop({ id: 9000, item: itemId('stone'), count: 3, ...tileMiddle(tile.x, tile.y), born: room.tick })
  for (let i = 0; i < 10 && room.world.entity(960); i++) assert.equal(swing(tile), undefined)
  assert.equal(room.world.entity(960), undefined)
  run(room, [client], 60)
  assert.equal(countOf(client.player.inventory, itemId('pier')), 1, 'given back, on land')
  assert.equal(countOf(client.player.inventory, itemId('stone')), 3)
  assert.ok(room.world.entity(961), 'only the one swung at')
})

test('a sailboat beside a pier is stepped onto from it, and off again', () => {
  const { room, client, out } = shore('PIERDOCK', {})
  const [, tile] = out
  room.world.addEntity(createEntity(960, 'pier', tile.x, tile.y, 0, 0))
  const at = tileMiddle(tile.x, tile.y)
  // Lying along its south or north side, clear of it, wherever there is water enough.
  const { half } = HULLS.sailboat
  const floats = (x: number, y: number): boolean => floatsAt(room.world, room.terrain, x, y)
  const spots = [1, -1].flatMap((side) =>
    [0, 1, 2].map((east) => ({ side, pose: boatAt('sailboat', at.x + east * SUB, at.y + side * (SUB / 2 + half.y + 6)) })),
  )
  const spot = spots.find(({ pose }) => boatFits(pose, floats, []))
  assert.ok(spot, 'room for a boat beside it')
  // It can lie right up against the boards, which are narrower than their tile, and no nearer.
  const off = (gap: number): BoatPose => ({ ...spot.pose, y: at.y + spot.side * Math.round((PIER_WIDTH / 2) * SUB + half.y + gap) })
  assert.ok(boatFits(off(2), floats, []), 'up against its boards')
  assert.ok(!boatFits({ ...off(-4), x: at.x }, floats, []), 'but not over them')
  spot.pose = off(2)
  const boat = room.boats.add(spot.pose)
  client.player.position = { ...at }
  let seq = 0
  const walk = (keys: number, until: () => boolean): void => {
    for (let i = 0; i < 60 && !until(); i++) {
      room.receiveInputs(client.player, [[++seq, keys]])
      run(room, [client], 1)
    }
  }
  const [towards, back] = spot.side === 1 ? [KEY_DOWN, KEY_UP] : [KEY_UP, KEY_DOWN]
  walk(towards, () => client.player.aboard !== undefined)
  assert.equal(client.player.aboard?.boat, boat.id)
  walk(towards, () => false)
  assert.ok(client.player.aboard, 'its far side is no way off')
  walk(back, () => client.player.aboard === undefined)
  assert.equal(client.player.aboard, undefined)
  assert.equal(room.world.floorAt(tileOfUnits(client.player.position.x), tileOfUnits(client.player.position.y))?.kind, 'pier')
})

test('a pier does not go down over a boat, nor a boat under a pier', () => {
  const { room, client, out } = shore('PIERBOAT', { pier: 5 })
  const middle = tileMiddle(out[2].x, out[2].y)
  room.boats.loadSave([[1, 'raft', middle.x, middle.y, 0]])
  assert.equal(place(room, client, out[2], 0), 'pierBoat')
})
