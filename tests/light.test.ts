import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '../apps/server/src/game-room.ts'
import {
  createEntity,
  GATE_AUTO,
  GATE_OPEN,
  GATE_SHUT,
  itemId,
  heldLightOf,
  LightMap,
  LIGHTS,
  lightSourceOf,
  lightSourcesNear,
  NO_ITEM,
  stopsLight,
  SUB,
  type Entity,
  type GateEntity,
  type LightSource,
} from '../packages/shared/src/index.ts'
import { run, TestClient } from './helpers.ts'

const torch = (x: number, y: number): LightSource => ({ x, y, ...LIGHTS.torch })
const walls = (...tiles: Array<[number, number]>) => {
  const set = new Set(tiles.map(([x, y]) => `${x},${y}`))
  return (x: number, y: number): boolean => set.has(`${x},${y}`)
}

test('a light is brightest on its own tile and fades out to its reach, round, and none past it', () => {
  const map = new LightMap(32)
  map.fill(0, 0, [torch(16, 16)], () => false)
  assert.equal(map.levelOf(16, 16), 1)
  assert.ok(map.levelOf(17, 16) > map.levelOf(19, 16) && map.levelOf(19, 16) > map.levelOf(21, 16), 'fading')
  assert.equal(map.levelOf(16 + Math.ceil(LIGHTS.torch.reach), 16), 0, 'none past its reach')
  // Round, not a diamond: a diagonal step is about 1.4.
  assert.ok(map.levelOf(18, 18) < map.levelOf(18, 16) && map.levelOf(18, 18) > map.levelOf(19, 16) * 0.5)
  // Lights add up, to full.
  const two = new LightMap(32)
  two.fill(0, 0, [torch(15, 16), torch(17, 16)], () => false)
  assert.ok(two.levelOf(16, 16) > map.levelOf(17, 16))
  assert.ok(two.levelOf(16, 16) <= 1)
})

test('walls stop light: it goes round them, the long way, and never slips between two that meet at a corner', () => {
  // A wall right across, with a gap far along: behind it, only what comes round through the gap.
  const wall = Array.from({ length: 13 }, (_, i) => [10 + i, 14] as [number, number]).filter(([x]) => x !== 22)
  const map = new LightMap(32)
  map.fill(0, 0, [torch(16, 16)], walls(...wall))
  assert.ok(map.levelOf(16, 15) > 0.5, 'in front of the wall')
  assert.equal(map.levelOf(16, 14), map.levelOf(16, 15), 'the wall itself has the light falling on it, its lit side\'s')
  assert.equal(map.levelOf(16, 13), 0, 'right behind it, none')
  // Two walls meeting at a corner, diagonally from the light: nothing through the corner.
  const corner = new LightMap(32)
  corner.fill(0, 0, [torch(16, 16)], walls([17, 16], [16, 17]))
  const open = new LightMap(32)
  open.fill(0, 0, [torch(16, 16)], () => false)
  assert.ok(corner.levelOf(17, 17) < open.levelOf(17, 17) * 0.7, 'only the long way round')
})

test('between tiles the light is smoothed, but never through a wall: its dark side stays dark', () => {
  // A wall along x = 17 (from y 10 to 22), a light at 15: west of it lit, east of it dark.
  const wall = Array.from({ length: 13 }, (_, i) => [17, 10 + i] as [number, number])
  const map = new LightMap(32)
  map.fill(0, 0, [torch(15, 16)], walls(...wall))
  const [lit] = map.at(16.9, 16.5)
  const [dark] = map.at(18.1, 16.5)
  assert.ok(lit > 0.3, `the lit side (${lit.toFixed(2)})`)
  assert.equal(dark, 0, 'the dark side, right against the wall')
  // Out in the open, the light between two tiles' middles is between theirs.
  const [between] = map.at(14, 16.5)
  assert.ok(between < map.levelOf(14, 16) && between > map.levelOf(13, 16))
})

test('torches always give light, fires only while lit; walls, the ice door and a shut wooden door stop it', () => {
  const at = (kind: Entity['kind']): Entity => createEntity(1, kind, 3, 4, 0, NO_ITEM)
  assert.ok(lightSourceOf(at('torch')))
  const campfire = at('campfire')
  assert.equal(lightSourceOf(campfire), undefined, 'unlit')
  assert.ok(lightSourceOf({ ...campfire, lit: 1 } as Entity), 'lit')
  assert.equal(lightSourceOf(at('chest')), undefined)
  for (const kind of ['wood-wall', 'stone-wall', 'brick-wall', 'door'] as const) assert.ok(stopsLight(at(kind), []), kind)
  assert.ok(!stopsLight(at('fence'), []), 'not a fence')
  const door = at('wood-door') as GateEntity
  assert.ok(stopsLight({ ...door, mode: GATE_SHUT }, []), 'a shut door')
  assert.ok(!stopsLight({ ...door, mode: GATE_OPEN }, []), 'an open one')
  assert.ok(stopsLight({ ...door, mode: GATE_AUTO }, []), 'shut by itself')
  assert.ok(!stopsLight({ ...door, mode: GATE_AUTO }, [{ x: 3 * SUB + SUB / 2, y: 4 * SUB + SUB / 2 }]), 'open for a player beside it')
})

test('a torch carried gives light from just where it is (moving smoothly, not a tile at a time), not through walls; nothing else held does', () => {
  assert.equal(heldLightOf('stick', 5.5, 5.5), undefined)
  const level = (x: number, stops: (x: number, y: number) => boolean = () => false): number => {
    const map = new LightMap(32)
    map.fill(0, 0, [heldLightOf('torch', x, 16.5)!], stops)
    return map.levelOf(20, 16)
  }
  // Walking east within a tile, towards a tile ahead: brighter there little by little.
  const steps = [15.1, 15.3, 15.5, 15.7, 15.9].map((x) => level(x))
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i] > steps[i - 1], `brighter as it nears (${steps.join(', ')})`)
  assert.ok(steps[4] - steps[0] < 0.25, 'by a little')
  // On into the next tile: no jump.
  assert.ok(Math.abs(level(16.1) - level(15.9)) < 0.06, 'no jump into the next tile')
  // A wall between: none.
  const wall = (x: number): boolean => x === 18
  assert.equal(level(15.5, wall), 0)
  // Laid over the lights that stay put.
  const base = new LightMap(32)
  base.fill(0, 0, [torch(8, 8)], () => false)
  const both = new LightMap(32)
  both.fill(0, 0, [heldLightOf('torch', 24.5, 24.5)!], () => false, base)
  assert.equal(both.levelOf(8, 8), 1, 'the torch put down still lights')
  assert.equal(both.levelOf(24, 24), 1, 'and the one carried')
})

test('a world works out its own light, as the server could: a torch put down lights round it, not through a wall', () => {
  const room = new GameRoom('LIGHTS', 11, { dropsOnGround: false, animals: false, plants: false })
  const client = new TestClient(room, 'Lamplighter')
  run(room, [client], 5)
  client.player.position = { x: 3 * SUB + SUB / 2, y: 5 * SUB + SUB / 2 }
  client.player.inventory.slots[0] = { item: itemId('torch'), count: 1 }
  client.player.inventory.slots[1] = { item: itemId('stone-wall'), count: 5 }
  client.command({ k: 'place', x: 2, y: 2, slot: 0 })
  for (let y = 0; y < 5; y++) client.command({ k: 'place', x: 4, y, slot: 1 })
  run(room, [client], 3)
  const world = room.world
  const sources = lightSourcesNear(world, -10, -10, 20, 20)
  assert.deepEqual(sources.map((source) => [source.x, source.y]), [[2, 2]])
  const map = new LightMap(32)
  map.fill(-10, -10, sources, (x, y) => stopsLight(world.entityAt(x, y), [client.player.position]))
  assert.ok(map.levelOf(3, 2) > 0.5, 'beside the torch')
  assert.equal(map.levelOf(5, 2), 0, 'behind the wall')
})
