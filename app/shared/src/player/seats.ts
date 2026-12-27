import { TPS } from '../core/constants.ts'
import { tileMiddle, type PlayerPosition } from '../core/geometry.ts'
import type { BuildingKind } from '../buildings/kinds.ts'
import { KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_UP, keysDirection } from './movement.ts'

// Sitting: a right click on a seat (a chair) puts the player on it, one at a time (see the room's `sit`), and there
// they stay, not walking, until a movement key pressed stands them up, onto the tile next to the seat the way it points
// (see `stepSeated`). A key held down since before they sat does not count until it is let go and pressed again, so
// walking up to a chair and sitting does not stand them straight back up. Stood up, they are held still for RISE_TICKS
// (their keys move nothing) before they walk on, so getting up is not a jump. The page plays its own player's keys
// seated the same way, so getting up is at once.

// The movement keys.
export const MOVE_KEYS = KEY_UP | KEY_DOWN | KEY_LEFT | KEY_RIGHT
// How long a player who has just stood up is held still (a third of a second).
export const RISE_TICKS = Math.round(TPS / 3)

// Where a player sits: the seat's entity ID, and the movement keys still held down since they sat.
export type Seat = { id: number; held: number }

// Whether a kind of building is sat in.
export function isSeatKind(kind: BuildingKind | undefined): boolean {
  return kind === 'chair'
}

// The way a seat turned `dir` quarter turns faces, in radians (0 east, a quarter turn clockwise south): a chair faces
// south unturned, as its model does.
export function seatFacing(dir: number): number {
  return Math.PI / 2 + (dir * Math.PI) / 2
}

// A tick of keys for a player seated on the seat at tile x, y: still seated (with what is still held from when they sat
// down: a key let go no longer is), or up, onto the middle of the tile next to the seat the way the keys newly pressed
// point (across the corner for two at once), if they can stand there (`canStand`); if not, they stay seated, and
// another way may do.
export function stepSeated(
  seat: Seat,
  tile: { x: number; y: number },
  keys: number,
  canStand: (point: PlayerPosition) => boolean,
): { seat: Seat } | { off: PlayerPosition } {
  const held = seat.held & keys
  const { dx, dy } = keysDirection(keys & MOVE_KEYS & ~held)
  if (dx !== 0 || dy !== 0) {
    const off = tileMiddle(tile.x + dx, tile.y + dy)
    if (canStand(off)) return { off }
  }
  return { seat: held === seat.held ? seat : { id: seat.id, held } }
}
