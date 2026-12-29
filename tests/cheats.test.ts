import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  dungeonBlocks,
  dungeonEntrance,
  dungeonExit,
  dungeonKindOf,
  dungeonLayoutOf,
  dungeonSlotAt,
  dungeonTile,
  pyramidDoorway,
  SUB,
  tileMiddle,
  type PlayerPosition,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// The cheat panel's teleport (while the host has item spawning on): in front of either dungeon's entrance, or into a
// copy of it, just short of the line across the mouth of its boss's hall.

// A world with both dungeons in it, the host and (if asked) a guest in it, item spawning on (unless `off`).
function world(code: string, guest = false, off = false): { room: GameRoom; host: TestClient; guest?: TestClient } {
  const room = new GameRoom(code, 7, { terrain: { radius: 70 } })
  assert.ok(dungeonEntrance(room.terrain) && pyramidDoorway(room.terrain), 'both dungeons in this world')
  const host = new TestClient(room, 'Host')
  const other = guest ? new TestClient(room, 'Guest') : undefined
  const everyone = other ? [host, other] : [host]
  run(room, everyone, 3)
  if (!off) host.command({ k: 'items', on: true })
  run(room, everyone, 3)
  return { room, host, ...(other ? { guest: other } : {}) }
}

const tileOf = (at: PlayerPosition): { x: number; y: number } => ({ x: Math.floor(at.x / SUB), y: Math.floor(at.y / SUB) })

// Where a player lands in a copy: in its waiting room, one row short of the line, in line with the door.
function doorstep(slot: number): PlayerPosition {
  const layout = dungeonLayoutOf(slot)
  const tile = dungeonTile(slot, { x: layout.door.x, y: layout.line + 1 })
  return tileMiddle(tile.x, tile.y)
}

test("with item spawning on, the cheat teleport takes a player in front of each dungeon's entrance, or into a copy of it one row short of its boss's line, with no fight started", () => {
  const { room, host } = world('TELE1')
  const go = (to: 'crypt' | 'lich' | 'pyramid' | 'golem'): void => {
    host.command({ k: 'teleport', to })
    run(room, [host], 3)
    assert.ok(host.results.at(-1)?.ok, `${to}: ${host.results.at(-1)?.why ?? 'ok'}`)
  }
  for (const [entrance, hall, kind] of [
    ['crypt', 'lich', 'crypt'],
    ['pyramid', 'golem', 'pyramid'],
  ] as const) {
    go(entrance)
    assert.deepEqual(host.player.position, dungeonExit(room.terrain, kind), `${entrance}: in front of its entrance`)
    go(hall)
    const slot = dungeonSlotAt(tileOf(host.player.position).x, tileOf(host.player.position).y)
    assert.ok(slot !== undefined && dungeonKindOf(slot) === kind, `${hall}: in a copy of the ${kind}`)
    assert.deepEqual(host.player.position, doorstep(slot!), `${hall}: one row short of the line`)
    assert.ok(!dungeonBlocks(tileOf(host.player.position).x, tileOf(host.player.position).y), 'on floor')
    run(room, [host], 10)
    assert.ok(!room.dungeons.fighting(slot!), 'no fight started')
  }
})

test("a second player teleporting to a hall joins the first one's copy; one teleporting out leaves it", () => {
  const { room, host, guest } = world('TELE2', true)
  const everyone = [host, guest!]
  host.command({ k: 'teleport', to: 'golem' })
  run(room, everyone, 3)
  guest!.command({ k: 'teleport', to: 'golem' })
  run(room, everyone, 3)
  const slotOf = (client: TestClient): number | undefined => dungeonSlotAt(tileOf(client.player.position).x, tileOf(client.player.position).y)
  assert.notEqual(slotOf(host), undefined)
  assert.equal(slotOf(guest!), slotOf(host), 'the same copy')
  host.command({ k: 'teleport', to: 'crypt' })
  run(room, everyone, 3)
  assert.deepEqual(host.player.position, dungeonExit(room.terrain, 'crypt'), 'out, in front of the crypt')
  assert.equal(slotOf(host), undefined)
})

test('with item spawning off, the teleport is refused and nobody moves', () => {
  const { room, host } = world('TELE3', false, true)
  const before = { ...host.player.position }
  host.command({ k: 'teleport', to: 'golem' })
  run(room, [host], 3)
  assert.equal(host.results.at(-1)?.why, 'noSpawning')
  assert.deepEqual(host.player.position, before)
})
