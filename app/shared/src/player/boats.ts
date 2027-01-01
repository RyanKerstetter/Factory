import { PLAYER_HALF_SIZE, SUB, TPS } from '../core/constants.ts'
import { floorDiv, tileMiddle, type Direction, type PlayerPosition } from '../core/geometry.ts'
import { getItem } from '../items/items.ts'
import { walkDelta } from './movement.ts'
import { NO_ITEM, type ItemId } from '../core/item-id.ts'

// Boats: a raft, a square deck of logs rowed with an oar, and a sailboat, which sails (see sailing.ts) and can be rowed
// a little. One is put down on water (see `boatFits`), and drifts, turns and is driven along there by the room's
// boats.ts (only the server moves them). Players walk onto one from the shore and ride it: while aboard, where a player
// stands is kept on the boat (`Aboard`, units from its middle, along its own unturned axes), so they move and turn with
// it, and walking moves them about its deck; they step off it only onto land (see `stepAboard`). The page plays its own
// player's steps aboard the same way, against the boat as it draws it, so riding is smooth.
export const BOAT_KINDS = ['raft', 'sailboat'] as const
export type BoatKind = (typeof BOAT_KINDS)[number]

// How big a boat is, along it (x: its bow is the way it points) and across it (y), each from its middle, in units:
// - `half`: to the edge of its hull, a rectangle.
// - `deck`: how far from the boat's middle a player's middle stays while aboard, so they stand on its deck and not over
//   its edge.
export type Hull = { half: { x: number; y: number }; deck: { x: number; y: number } }
const tiles = (x: number, y: number): { x: number; y: number } => ({ x: Math.round(x * SUB), y: Math.round(y * SUB) })
const RAFT_HALF = Math.round(1.5 * SUB) / 2
export const HULLS: Readonly<Record<BoatKind, Hull>> = {
  raft: { half: { x: RAFT_HALF, y: RAFT_HALF }, deck: { x: RAFT_HALF - 44, y: RAFT_HALF - 44 } },
  sailboat: { half: tiles(2.1, 0.8), deck: tiles(1.5, 0.48) },
}
// Where a cannon could stand on a sailboat, one to each side, and which way it would point (radians, from the bow): only
// the places for them, on the model, so far.
export const CANNON_MOUNTS = [
  { ...tiles(-0.35, -0.56), angle: -Math.PI / 2 },
  { ...tiles(-0.35, 0.56), angle: Math.PI / 2 },
] as const

// How near a boat's edge a player has to step (their middle, along each of its axes) to step aboard: their body over
// its edge, or across a small gap of water between the shore and it (it is put down right against the shore, but
// drifts).
const BOARD_REACH = PLAYER_HALF_SIZE + 8
// Stepping off, where a player's middle lands: just far enough out past the boat's edge that all of them is off it,
// or (across a small gap of water between it and the shore) up to STEP_GAP further.
const STEP_OFF = PLAYER_HALF_SIZE + 2
const STEP_GAP = SUB / 4
// How far out past a boat's edge a player aboard can be (their middle, along each of its axes), stepping on or off it
// a step at a time with land just past it: so getting on and off is a walk, never a jump.
const OVERHANG = STEP_OFF + STEP_GAP

// How a raft moves (the room's boats.ts): an oar's stroke speeds it up by ROW_PUSH units a tick the way it is pulled
// (and, pulled from anywhere but its middle, turns it: SPIN_PUSH times what that would spin a plain board); it goes no
// faster than RAFT_TOP_SPEED; the water slows it (BOAT_DRAG of its speed kept each tick, and BOAT_SPIN_DRAG of its
// turning: so it does not spin on and on). Any boat run into a pier or another boat stops, bouncing back BOAT_BOUNCE of
// its speed.
export const ROW_PUSH = Math.round((2 * SUB) / TPS)
export const SPIN_PUSH = 0.6
export const RAFT_TOP_SPEED = Math.round((6 * SUB) / TPS)
export const BOAT_DRAG = 0.98
export const BOAT_SPIN_DRAG = 0.94
export const BOAT_BOUNCE = 0.15
// Any boat runs up onto the shore a little, and stays there: its hull reaches at most BEACHED ashore (about that many
// tiles: see Ashore), and with any of it aground the ground takes most of its way off (GROUND_DRAG of its speed and its
// turning kept each tick), so a stroke or two of an oar pushes it off again. With nobody aboard, it does not shift at
// all once it is slower than HELD_FAST (units a tick).
export const BEACHED = 0.3
export const GROUND_DRAG = 0.8
export const HELD_FAST = Math.round((0.6 * SUB) / TPS)
// Out in the deep sea (off the shelf: see `shelfWidthAt` in terrain.ts; where the sea is drawn dark), a raft is much
// slower: a stroke pushes it only DEEP_ROW_SHARE as hard, it goes no faster than RAFT_DEEP_TOP_SPEED, and the water
// slows it more (RAFT_DEEP_DRAG of its speed kept each tick). A sailboat goes there as it goes anywhere.
export const DEEP_ROW_SHARE = 0.3
export const RAFT_DEEP_TOP_SPEED = Math.round((1.6 * SUB) / TPS)
export const RAFT_DEEP_DRAG = 0.94

// Where a boat is: its middle (units) and which way it is turned (radians, turning as a player's facing does).
export type BoatPose = { kind: BoatKind; x: number; y: number; angle: number }
// A player aboard a boat: which boat, and where on it (units from its middle, along its own axes).
export type Aboard = { boat: number; x: number; y: number }

// A point (units) as a boat has it: from its middle, along its own axes.
export function toBoat(pose: Omit<BoatPose, 'kind'>, point: PlayerPosition): { x: number; y: number } {
  const dx = point.x - pose.x
  const dy = point.y - pose.y
  const cos = Math.cos(pose.angle)
  const sin = Math.sin(pose.angle)
  return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos }
}

// A point on a boat (units from its middle, along its own axes) as it is in the world, in whole units.
export function fromBoat(pose: Omit<BoatPose, 'kind'>, local: { x: number; y: number }): PlayerPosition {
  const cos = Math.cos(pose.angle)
  const sin = Math.sin(pose.angle)
  return { x: Math.round(pose.x + local.x * cos - local.y * sin), y: Math.round(pose.y + local.x * sin + local.y * cos) }
}

// Whether a point (units) is on a boat, give or take `margin` units round its edge.
export function onBoat(pose: BoatPose, point: PlayerPosition, margin = 0): boolean {
  const local = toBoat(pose, point)
  const { half } = HULLS[pose.kind]
  return Math.abs(local.x) <= half.x + margin && Math.abs(local.y) <= half.y + margin
}

// Points round a boat's edge (and down its middle), every quarter of a tile, in units: what has to be over water for
// it to float there.
export function boatOutline(pose: BoatPose): PlayerPosition[] {
  const { half } = HULLS[pose.kind]
  const points: PlayerPosition[] = []
  // From one side to the other, both ends included.
  const across = (most: number): number[] => {
    const steps = Math.ceil((most * 2) / (SUB / 4))
    return Array.from({ length: steps + 1 }, (_, i) => -most + (most * 2 * i) / steps)
  }
  for (const x of across(half.x)) for (const y of [-half.y, half.y, 0]) points.push(fromBoat(pose, { x, y }))
  for (const y of across(half.y)) for (const x of [-half.x, half.x]) points.push(fromBoat(pose, { x, y }))
  return points
}

// How far ashore a point (units) is, to a boat: 0 or less over water, about how many tiles up from the water's edge on
// land, and Infinity where a boat can never be (see `ashoreIn` in commands.ts).
export type Ashore = (x: number, y: number) => number

// How far ashore a boat's hull reaches: over 0, it is aground.
export function agroundBy(pose: BoatPose, ashore: Ashore): number {
  let most = Number.NEGATIVE_INFINITY
  for (const point of boatOutline(pose)) most = Math.max(most, ashore(point.x, point.y))
  return most
}

// Whether a boat can be where `pose` puts it: afloat, or no further ashore than `upTo`; and clear of the other boats.
export function boatFits(pose: BoatPose, ashore: Ashore, others: readonly BoatPose[], upTo = 0): boolean {
  for (const point of boatOutline(pose)) if (ashore(point.x, point.y) > upTo) return false
  const reach = (boat: BoatPose): number => Math.hypot(HULLS[boat.kind].half.x, HULLS[boat.kind].half.y)
  for (const other of others) {
    if (Math.hypot(other.x - pose.x, other.y - pose.y) > reach(other) + reach(pose)) continue
    if (boatOutline(pose).some((point) => onBoat(other, point)) || boatOutline(other).some((point) => onBoat(pose, point))) return false
  }
  return true
}

// Whether a boat is over any of a tile.
export function boatOverTile(pose: BoatPose, x: number, y: number): boolean {
  if (boatOutline(pose).some((point) => floorDiv(point.x, SUB) === x && floorDiv(point.y, SUB) === y)) return true
  const middle = tileMiddle(x, y)
  return [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => onBoat(pose, { x: middle.x + (dx * SUB) / 2, y: middle.y + (dy * SUB) / 2 })))
}

// Where a boat put down at a point (units) goes: its middle there, square to the world, its bow the way it is turned.
export function boatAt(kind: BoatKind, x: number, y: number, dir: Direction = 0): BoatPose {
  return { kind, x: Math.round(x), y: Math.round(y), angle: (dir * Math.PI) / 2 }
}

// A tick of keys for a player aboard a boat (at `pose`): they walk about its deck the way the keys point in the world
// (whichever way the boat is turned), as fast as on land, but never off its edge, unless the way they walk takes them
// onto another boat (`others`, as `boardingBoat` boards one from land), which they step across onto (`board`), or onto
// land (`canLand`: whether a player can stand with their middle at a point, all of them clear of water and anything
// solid), where they step off (across a gap of up to STEP_GAP). Gives where they are on the boat now, or where they
// stepped across to.
export function stepAboard(
  local: { x: number; y: number },
  keys: number,
  pose: BoatPose,
  canLand: (point: PlayerPosition) => boolean,
  speedPercent = 100,
  others: ReadonlyArray<{ id: number; pose: BoatPose }> = [],
): { x: number; y: number } | { off: PlayerPosition } | { board: Aboard } {
  const { dx, dy } = walkDelta(keys, speedPercent)
  if (dx === 0 && dy === 0) return { x: local.x, y: local.y }
  const { half, deck } = HULLS[pose.kind]
  const cos = Math.cos(pose.angle)
  const sin = Math.sin(pose.angle)
  const x = local.x + Math.round(dx * cos + dy * sin)
  const y = local.y + Math.round(-dx * sin + dy * cos)
  // On its deck, anywhere; out over its edge (just stepped aboard), anywhere no further out than they are.
  const within = (along: number, before: number, most: number): boolean => Math.abs(along) <= Math.max(most, Math.abs(before))
  if (within(x, local.x, deck.x) && within(y, local.y, deck.y)) return { x, y }
  // Walking off its edge: onto another boat there.
  const onto = boardingBoat(fromBoat(pose, local), keys, others, speedPercent)
  if (onto) return { board: onto }
  // Onto land: once all of them is clear of the water where the step takes them, they are off it, just there.
  const there = fromBoat(pose, { x, y })
  if (canLand(there)) return { off: there }
  // With land just past the edge that way, they walk on out over the edge towards it, a step at a time (as far as
  // OVERHANG; past that, across a gap of water, they step over onto the land).
  for (let gap = 0; gap <= STEP_GAP; gap += STEP_GAP / 4) {
    const past = (along: number, axis: 'x' | 'y'): number => (Math.abs(along) <= deck[axis] ? along : Math.sign(along) * (half[axis] + STEP_OFF + gap))
    const landing = fromBoat(pose, { x: past(x, 'x'), y: past(y, 'y') })
    if (!canLand(landing)) continue
    return Math.abs(x) <= half.x + OVERHANG && Math.abs(y) <= half.y + OVERHANG ? { x, y } : { off: landing }
  }
  // No land that way: no further out than the deck's edge (or than they are, over it).
  const clamp = (along: number, before: number, most: number): number => Math.sign(along) * Math.min(Math.abs(along), Math.max(most, Math.abs(before)))
  return { x: clamp(x, local.x, deck.x), y: clamp(y, local.y, deck.y) }
}

// A tick of keys for a player on land: if it steps them onto a boat (their body over its edge, coming nearer it), the
// boat and where on it they are: just where the step takes them (still over its edge, so it is one step like any
// other; they walk on in from there); else undefined, and they walk as usual.
export function boardingBoat(
  position: PlayerPosition,
  keys: number,
  boats: ReadonlyArray<{ id: number; pose: BoatPose }>,
  speedPercent = 100,
): Aboard | undefined {
  const { dx, dy } = walkDelta(keys, speedPercent)
  if (dx === 0 && dy === 0) return undefined
  const target = { x: position.x + dx, y: position.y + dy }
  for (const { id, pose } of boats) {
    const { half } = HULLS[pose.kind]
    // How far out past its edge they are, along the axis they are furthest out on.
    const out = (at: { x: number; y: number }): number => Math.max(Math.abs(at.x) - half.x, Math.abs(at.y) - half.y)
    const next = toBoat(pose, target)
    if (out(next) > BOARD_REACH || out(next) >= out(toBoat(pose, position))) continue
    return { boat: id, x: Math.round(next.x), y: Math.round(next.y) }
  }
  return undefined
}

// The kind of boat an item is (put down on water, not as a building: see the room's boats.ts), if it is one.
export function boatOf(item: ItemId): BoatKind | undefined {
  return item === NO_ITEM ? undefined : BOAT_KINDS.find((kind) => kind === getItem(item).key)
}
