import { BUSH_SPEED_PERCENT, PLAYER_HALF_SIZE, SUB, WORLD_MAX_TILE, WORLD_MIN_TILE } from '../core/constants.ts'
import { floorDiv, tileMiddle } from '../core/geometry.ts'
import type { Box, PlayerPosition } from '../core/geometry.ts'
import { ATTACK_SPEED_PERCENT, CARRY_SPEED, CHARGE_SPEED_PERCENT, GLIDE_KEEPS, SPEED_PARTS, STARTING, STOPPING, WALK_SPEED } from '../core/pace.ts'

// Player movement: one input a tick, which is the movement keys held, as bits. It is whole numbers only, so the
// page's prediction of its own player and the server's are the same for the same inputs, and replaying the inputs
// the server has not answered yet on top of where the server put the player lands where the page had it.
export const KEY_UP = 1
export const KEY_DOWN = 2
export const KEY_LEFT = 4
export const KEY_RIGHT = 8
// Held through an attack and for ATTACK_SLOW_TICKS after it: the player moves at ATTACK_SPEED_PERCENT of a walk (see
// pace.ts for this and the other speeds).
export const KEY_SLOW = 16
// Held while the attack button is held down to charge an attack (see weapons.ts): the player moves at
// CHARGE_SPEED_PERCENT of a walk.
export const KEY_CHARGE = 32
// Held while the player makes a weapon's attack: they do not walk, but glide on from how they were going (see
// `momentum`). With a way to go as well (on the attack's first tick), it sends them on that way first. (Past the
// bits of a push.)
export const KEY_GLIDE = 1 << 16

// A push: the player is moved along an angle this tick, besides what is left of how they were going: a melee attack's
// step forward, a knife's dash (see `lungeOf` in weapons.ts). It goes in the input with the keys, so the page and the
// server move the player the same, on the same input. Its angle is one of PUSH_ANGLES (bits 6 to 11), and how far it
// goes this tick PUSH_STEP units for each of its level (bits 12 to 15, 1 to 15; 0 is no push). The server only lets a
// player push so far in a while (see the room's push allowance), so a page cannot fly about.
const PUSH_ANGLE_SHIFT = 6
const PUSH_ANGLES = 64
const PUSH_LEVEL_SHIFT = 12
const PUSH_LEVELS = 16
export const PUSH_STEP = 9
const PUSH_BITS = ((PUSH_ANGLES - 1) << PUSH_ANGLE_SHIFT) | ((PUSH_LEVELS - 1) << PUSH_LEVEL_SHIFT)
// The furthest one tick's push goes, in units.
export const PUSH_MAX = (PUSH_LEVELS - 1) * PUSH_STEP
export const ALL_KEYS = KEY_UP | KEY_DOWN | KEY_LEFT | KEY_RIGHT | KEY_SLOW | KEY_CHARGE | KEY_GLIDE | PUSH_BITS

// Keys with a push along `angle` (radians) of `speed` units (rounded to a whole PUSH_STEP, at least one, at most
// PUSH_MAX) added.
export function withPush(keys: number, angle: number, speed: number): number {
  const level = Math.max(1, Math.min(PUSH_LEVELS - 1, Math.round(speed / PUSH_STEP)))
  const turn = ((Math.round((angle / (Math.PI * 2)) * PUSH_ANGLES) % PUSH_ANGLES) + PUSH_ANGLES) % PUSH_ANGLES
  return (keys & ~PUSH_BITS) | (turn << PUSH_ANGLE_SHIFT) | (level << PUSH_LEVEL_SHIFT)
}

// The push in some keys: how far it moves the player this tick along x and y (units), and how far that is; undefined
// for none.
export function pushOf(keys: number): { dx: number; dy: number; length: number } | undefined {
  const level = (keys >> PUSH_LEVEL_SHIFT) & (PUSH_LEVELS - 1)
  if (level === 0) return undefined
  const angle = (((keys >> PUSH_ANGLE_SHIFT) & (PUSH_ANGLES - 1)) / PUSH_ANGLES) * Math.PI * 2
  const length = level * PUSH_STEP
  return { dx: Math.round(Math.cos(angle) * length), dy: Math.round(Math.sin(angle) * length), length }
}

// Keys with any push taken out.
export function withoutPush(keys: number): number {
  return keys & ~PUSH_BITS
}

// What on a tile cannot be walked into: nothing (false), all of it (true), only some boxes (a fence's post and rails),
// or the water of a shore.
export type Solid = boolean | readonly Box[] | Shore
export type IsSolid = (x: number, y: number) => Solid

// The water's edge running over a tile (see shore.ts): `wetAt` is how wet a point of it is (units; over 0 is water, and
// near the edge it is about how many tiles in); `water`, whether the tile is water, for what goes by whole tiles; and
// `boxes`, what else stands on it.
//
// It is no box: whatever walks goes by its feet there, a ring round its middle FEET of its half size out, so it comes
// right up to the water it sees, and it slides along the edge however that bends.
export type Shore = { readonly wetAt: (x: number, y: number) => number; readonly water: boolean; readonly boxes?: readonly Box[] }
const FEET = 0.45
// How wet feet may be, and still stand (their places are whole units, so never quite on the line).
const DAMP = 0.01

export const isShore = (solid: Solid): solid is Shore => typeof solid === 'object' && 'wetAt' in solid

// Whether a tile is in the way of what goes by whole tiles (a way round something, a place to stand): with anything
// solid on it; one the shore runs over, by whether it is water.
export function stopsOnTile(solid: Solid): boolean {
  return isShore(solid) ? solid.water || solid.boxes !== undefined : solid !== false
}

// What a tile's ground and what stands on it make together.
const shoresWith = new WeakMap<readonly Box[], { land?: Shore; water?: Shore }>()
export function standingOn(ground: Solid, on: boolean | readonly Box[]): Solid {
  if (ground === true || on === true) return true
  if (!isShore(ground)) return ground === false ? on : ground
  if (on === false) return ground
  // (Asked all the time, so each is made once.)
  let made = shoresWith.get(on)
  if (!made) shoresWith.set(on, (made = {}))
  const key = ground.water ? 'water' : 'land'
  const known = made[key]
  return known?.wetAt === ground.wetAt ? known : (made[key] = { ...ground, boxes: on })
}
// Whether a tile slows whoever walks over it (a bush).
export type IsSlow = (x: number, y: number) => boolean

// How a player is going: along x and y, in SPEED_PARTS parts of a unit a tick (whole numbers, so the page and the
// server have it alike).
export type Moving = { readonly x: number; readonly y: number }
export const STANDING: Moving = { x: 0, y: 0 }

const MIN_UNITS = WORLD_MIN_TILE * SUB
const MAX_UNITS = (WORLD_MAX_TILE + 1) * SUB - 1

// Calls `each` with every solid box in the tiles from tx0, ty0 to tx1, ty1, in world units: left, top, right, bottom
// (the right and bottom edges not included). As numbers, not arrays: everything that walks calls this many times a tick,
// and it allocates nothing.
type EachBox = (left: number, top: number, right: number, bottom: number) => void
function eachBox(solid: IsSolid, tx0: number, ty0: number, tx1: number, ty1: number, each: EachBox): void {
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const found = solid(tx, ty)
      if (found === false) continue
      const ox = tx * SUB
      const oy = ty * SUB
      if (found === true) {
        each(ox, oy, ox + SUB, oy + SUB)
        continue
      }
      const boxes = isShore(found) ? found.boxes : found
      if (!boxes) continue
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i]
        each(ox + box[0], oy + box[1], ox + box[2], oy + box[3])
      }
    }
  }
}

// Which way the keys point, each -1, 0 or 1 (y grows downwards).
export function keysDirection(keys: number): { dx: number; dy: number } {
  return {
    dx: (keys & KEY_RIGHT ? 1 : 0) - (keys & KEY_LEFT ? 1 : 0),
    dy: (keys & KEY_DOWN ? 1 : 0) - (keys & KEY_UP ? 1 : 0),
  }
}

// How a player is going after a tick of keys, from how they were: towards the speed the keys ask for, by STARTING at
// most; with none held, towards a stop, by STOPPING; making an attack (KEY_GLIDE), fading to GLIDE_KEEPS of it, and on
// the attack's first tick, with keys held, sent on that way at CARRY_SPEED at least.
export function momentum(moving: Moving, keys: number, speedPercent = 100, slowed = false): Moving {
  const { dx, dy } = keysDirection(keys)
  const going = dx !== 0 || dy !== 0
  if (keys & KEY_GLIDE && going) {
    const speed = Math.max(Math.sqrt(moving.x * moving.x + moving.y * moving.y), (CARRY_SPEED * SPEED_PARTS * speedPercent) / 100)
    const each = Math.round(dx !== 0 && dy !== 0 ? speed * Math.SQRT1_2 : speed)
    return { x: dx * each, y: dy * each }
  }
  if (keys & KEY_GLIDE) {
    const [x, y] = [Math.round(moving.x * GLIDE_KEEPS), Math.round(moving.y * GLIDE_KEEPS)]
    return Math.abs(x) < SPEED_PARTS && Math.abs(y) < SPEED_PARTS ? STANDING : { x, y }
  }
  const speed = going ? walkSpeed(keys, speedPercent, slowed) * SPEED_PARTS : 0
  const by = going ? STARTING : STOPPING
  const [toX, toY] = [dx * speed - moving.x, dy * speed - moving.y]
  const off = Math.sqrt(toX * toX + toY * toY)
  if (off <= by) return { x: dx * speed, y: dy * speed }
  return { x: moving.x + Math.round((toX * by) / off), y: moving.y + Math.round((toY * by) / off) }
}

// How far a player sent on by an attack glides before they stop, going at `moving` (units).
export function glideLength(moving: Moving): number {
  const speed = Math.max(Math.sqrt(moving.x * moving.x + moving.y * moving.y), CARRY_SPEED * SPEED_PARTS)
  return speed / ((1 - GLIDE_KEEPS) * SPEED_PARTS)
}

// A tick of keys for a player on their feet, from where they are and how they are going (see `momentum`): where it
// takes them (as `stepPlayer` says: pushed out of what they are in, stopped by what is in the way), and how they are
// going after it. What stops them along an axis takes their speed along it.
export function stepMoving(
  start: PlayerPosition,
  moving: Moving,
  keys: number,
  solid?: IsSolid,
  slow?: IsSlow,
  speedPercent = 100,
): { position: PlayerPosition; moving: Moving } {
  const from = solid ? pushOut(start, solid) : start
  const slowed = slowedAt(from, slow)
  const now = momentum(moving, keys, speedPercent, slowed)
  const push = pushOf(keys)
  const dx = Math.round(now.x / SPEED_PARTS) + (push?.dx ?? 0)
  const dy = Math.round(now.y / SPEED_PARTS) + (push?.dy ?? 0)
  if (dx === 0 && dy === 0) return { position: from, moving: now }
  const to = go(from, dx, dy, push ? 0 : walkSpeed(keys, speedPercent, slowed), solid)
  const position = solid ? keepDry(from, to, PLAYER_HALF_SIZE, solid) : to
  return { position, moving: { x: speedLeft(now.x, dx, position.x - from.x), y: speedLeft(now.y, dy, position.y - from.y) } }
}
// What is left of a speed along an axis, once something going `asked` along it has gone `went`.
function speedLeft(speed: number, asked: number, went: number): number {
  if (asked === went) return speed
  return speed * went <= 0 ? 0 : Math.sign(speed) * Math.min(Math.abs(speed), Math.abs(went) * SPEED_PARTS)
}

// Plays one tick of keys, at their full speed from the first (flying; for one on their feet, see `stepMoving`). With `solid`, a player found inside something solid (a tree that has just grown where it
// stands, say) is first pushed out to the nearest place it fits; then it moves, stopping against anything solid: along
// x and then along y, so it slides along a wall it walks into at an angle, and at the water's edge (see `keepDry`).
// Only what the player is not already over can stop it, so a player boxed in where it cannot be pushed out can still
// walk out. With `slow`, a player whose middle is over a tile it says is slow (a bush) moves at BUSH_SPEED_PERCENT of
// its speed. `speedPercent` slows it further (a player freezing in the cold: see cold.ts).
export function stepPlayer(start: PlayerPosition, keys: number, solid?: IsSolid, slow?: IsSlow, speedPercent = 100): PlayerPosition {
  const from = solid ? pushOut(start, solid) : start
  const slowed = slowedAt(from, slow)
  const { dx, dy } = walkDelta(keys, speedPercent, slowed)
  if (dx === 0 && dy === 0) return from
  const to = go(from, dx, dy, pushOf(keys) ? 0 : walkSpeed(keys, speedPercent, slowed), solid)
  return solid ? keepDry(from, to, PLAYER_HALF_SIZE, solid) : to
}

const slowedAt = ({ x, y }: PlayerPosition, slow: IsSlow | undefined): boolean => slow !== undefined && slow(floorDiv(x, SUB), floorDiv(y, SUB))

// A player moved by dx, dy (units), stopping against anything solid (but not at the water's edge: see `keepDry`).
// `slip`: how fast they slip round the very edge of something they go straight into (the corner of a stump beside an oak
// workbench); 0 for one who is pushed, and does not.
function go(position: PlayerPosition, dx: number, dy: number, slip: number, solid: IsSolid | undefined): PlayerPosition {
  if (!solid) return { x: clampUnits(position.x + dx), y: clampUnits(position.y + dy) }
  const { x, y } = slideBox(position, dx, dy, PLAYER_HALF_SIZE, solid)
  if (slip > 0 && dy === 0 && x === position.x) return { x, y: slipAround(position.x, position.y, Math.sign(dx) * slip, slip, solid, false) }
  if (slip > 0 && dx === 0 && y === position.y) return { x: slipAround(position.y, position.x, Math.sign(dy) * slip, slip, solid, true), y }
  return { x, y }
}

// How far a player goes in a tick along each axis it moves on (units), for its keys: WALK_SPEED along the way the keys
// point, at `speedPercent` (the cold, or flying), through a bush (`slowed`), just after an attack and while charging
// one; going diagonally, that is shared out between the two axes (each gets it over the square root of two), so a
// player goes no faster one way than another. Whole units, rounded, as everything in the simulation moves by.
function walkSpeed(keys: number, speedPercent: number, slowed: boolean): number {
  const { dx, dy } = keysDirection(keys)
  let speed = WALK_SPEED
  if (speedPercent !== 100) speed = Math.floor((speed * speedPercent) / 100)
  if (slowed) speed = Math.floor((speed * BUSH_SPEED_PERCENT) / 100)
  if (keys & KEY_SLOW) speed = Math.floor((speed * ATTACK_SPEED_PERCENT) / 100)
  if (keys & KEY_CHARGE) speed = Math.floor((speed * CHARGE_SPEED_PERCENT) / 100)
  return dx !== 0 && dy !== 0 ? Math.round(speed * Math.SQRT1_2) : speed
}

// How far a tick of keys moves a player, along x and y (units), with nothing in the way, at their full speed from the
// first: its push if it has one, else its walk (see `stepPlayer`). What a player on a boat moves by.
export function walkDelta(keys: number, speedPercent = 100, slowed = false): { dx: number; dy: number } {
  const push = pushOf(keys)
  if (push) return { dx: push.dx, dy: push.dy }
  const { dx, dy } = keysDirection(keys)
  if (dx === 0 && dy === 0) return { dx: 0, dy: 0 }
  const speed = walkSpeed(keys, speedPercent, slowed)
  return { dx: dx * speed, dy: dy * speed }
}

// How near the edge of what it walks into (units) a player is slid round it rather than stopped.
export const CORNER_SLIP = 64

// A player walking straight along one axis (y if `vertical`), stopped dead by something it only just catches the edge
// of: where it goes across instead, to slip round the edge. `along`/`across` are where it is, `move` how far it tried to
// go along, `speed` how far it moves across at most this tick. If moving across by up to CORNER_SLIP (the way that is
// less far, the lower way on a tie) would leave its way clear, it moves that way; otherwise it stays where it is.
function slipAround(along: number, across: number, move: number, speed: number, solid: IsSolid, vertical: boolean): number {
  const STEP = 4
  for (let offset = STEP; offset <= CORNER_SLIP; offset += STEP) {
    for (const side of [-1, 1]) {
      const to = clampUnits(across + side * offset)
      // Its way along must be clear from there, and its way across to there too.
      if (stopAlong(along, clampUnits(along + move), to, solid, vertical) === along) continue
      const nudge = clampUnits(across + side * Math.min(offset, speed))
      if (stopAlong(across, nudge, along, solid, !vertical) !== nudge) continue
      return nudge
    }
  }
  return across
}

// Moves a square `half` units from its middle to each side by dx, dy, stopping against anything solid it was not over
// before: along x and then along y, so it slides along a wall it meets at an angle, and along the water's edge (see
// `keepDry`). What animals move with.
export function moveBox(start: PlayerPosition, dx: number, dy: number, half: number, solid: IsSolid): PlayerPosition {
  return keepDry(start, slideBox(start, dx, dy, half, solid), half, solid)
}
function slideBox(start: PlayerPosition, dx: number, dy: number, half: number, solid: IsSolid): PlayerPosition {
  let x = clampUnits(start.x + dx)
  if (x !== start.x) x = stopAlong(start.x, x, start.y, solid, false, half)
  let y = clampUnits(start.y + dy)
  if (y !== start.y) y = stopAlong(start.y, y, x, solid, true, half)
  return { x, y }
}

// Moving a square from `from` to `to` along one axis (y if `vertical`), with `across` its middle on the other: where it
// stops, which is `to` unless something solid it was not over before is in the way. The square covers from its middle
// - half to its middle + half, both included.
function stopAlong(from: number, to: number, across: number, solid: IsSolid, vertical: boolean, half = PLAYER_HALF_SIZE): number {
  const acrossLow = across - half
  const acrossHigh = across + half
  const low = Math.min(from, to) - half
  const high = Math.max(from, to) + half
  const t0 = floorDiv(low, SUB)
  const t1 = floorDiv(high, SUB)
  const a0 = floorDiv(acrossLow, SUB)
  const a1 = floorDiv(acrossHigh, SUB)
  let stop = to
  const each: EachBox = (left, top, right, bottom) => {
    // Along is the axis it moves on, across the other.
    const along0 = vertical ? top : left
    const along1 = vertical ? bottom : right
    const across0 = vertical ? left : top
    const across1 = vertical ? right : bottom
    if (acrossLow >= across1 || acrossHigh < across0) return
    // Already over it: it does not stop it.
    if (from - half < along1 && from + half >= along0) return
    if (to > from && along0 > from + half && stop + half >= along0) stop = along0 - 1 - half
    if (to < from && along1 <= from - half && stop - half < along1) stop = along1 + half
  }
  if (vertical) eachBox(solid, a0, t0, a1, t1, each)
  else eachBox(solid, t0, a0, t1, a1, each)
  return stop
}

// ---- the water's edge

// The points round the feet of what stands somewhere, as shares of how far out they are.
const ROUND_FEET: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
]

// The wettest point of the feet of something standing at a point, and how wet it is; undefined where there is no shore.
function wettest(x: number, y: number, half: number, solid: IsSolid): { shore: Shore; wet: number; x: number; y: number } | undefined {
  const out = half * FEET
  let worst: { shore: Shore; wet: number; x: number; y: number } | undefined
  let tileX = Number.NaN
  let tileY = Number.NaN
  let tile: Solid = false
  for (const [ux, uy] of ROUND_FEET) {
    const px = x + ux * out
    const py = y + uy * out
    const tx = floorDiv(px, SUB)
    const ty = floorDiv(py, SUB)
    if (tx !== tileX || ty !== tileY) {
      tile = solid(tx, ty)
      tileX = tx
      tileY = ty
    }
    if (!isShore(tile)) continue
    const wet = tile.wetAt(px, py)
    if (!worst || wet > worst.wet) worst = { shore: tile, wet, x: px, y: py }
  }
  return worst
}

// Whether something `half` units to each side, standing at `position`, has its feet in the water of a shore.
export function inWater(position: PlayerPosition, solid: IsSolid, half = PLAYER_HALF_SIZE): boolean {
  return (wettest(position.x, position.y, half, solid)?.wet ?? 0) > DAMP
}

// The nearest place to a point with dry feet: straight up the shore from where they are wettest, again and again until
// none of them is wet. Undefined if there is none near.
function dryNear(from: PlayerPosition, half: number, solid: IsSolid): PlayerPosition | undefined {
  const NEAR = SUB / 32
  let { x, y } = from
  for (let step = 0; step < 8; step++) {
    const at = wettest(x, y, half, solid)
    if (!at || at.wet <= DAMP / 2) return { x: clampUnits(Math.round(x)), y: clampUnits(Math.round(y)) }
    const { wetAt } = at.shore
    const dx = (wetAt(at.x + NEAR, at.y) - wetAt(at.x - NEAR, at.y)) / (2 * NEAR)
    const dy = (wetAt(at.x, at.y + NEAR) - wetAt(at.x, at.y - NEAR)) / (2 * NEAR)
    const steep = dx * dx + dy * dy
    // (Too flat to say which way, or too far to be sure of.)
    if (steep === 0 || (at.wet * at.wet) / steep > (SUB * SUB) / 4) return undefined
    x -= (at.wet * dx) / steep
    y -= (at.wet * dy) / steep
  }
  return undefined
}

// The least of its way (as a share) something slides along the water's edge: walking near enough straight at the water,
// it stands.
const SLIDES = 0.2

// Something that has moved from `start` to `to`, kept out of the water: where its feet would be wet, it slides along
// the edge instead, or stops there. (In the water already, it may go anywhere no wetter.)
function keepDry(start: PlayerPosition, to: PlayerPosition, half: number, solid: IsSolid): PlayerPosition {
  const wet = wettest(to.x, to.y, half, solid)?.wet ?? 0
  if (wet <= DAMP || (to.x === start.x && to.y === start.y)) return to
  if (wet <= (wettest(start.x, start.y, half, solid)?.wet ?? 0)) return to
  const [askedX, askedY] = [to.x - start.x, to.y - start.y]
  const asked = Math.hypot(askedX, askedY)
  const dry = dryNear(to, half, solid)
  const tries = [dry, { x: to.x, y: start.y }, { x: start.x, y: to.y }]
  for (const spot of tries) {
    if (!spot) continue
    const reached = slideBox(start, spot.x - start.x, spot.y - start.y, half, solid)
    const [wentX, wentY] = [reached.x - start.x, reached.y - start.y]
    const went = Math.hypot(wentX, wentY)
    // (Never back the way it came, nor further than it was going.)
    if (wentX * askedX + wentY * askedY <= 0 || went < asked * SLIDES || went > asked + 2) continue
    if (!inWater(reached, solid, half)) return reached
  }
  return start
}

// Whether a player can stand with their middle at a point: all of them clear of anything solid, and their feet dry.
export function canStandAt(position: PlayerPosition, solid: IsSolid): boolean {
  const tile = solid(floorDiv(position.x, SUB), floorDiv(position.y, SUB))
  return (tile === false || (isShore(tile) && !tile.boxes)) && !overlapsSolid(position, solid)
}

// Whether a player (or a square `half` units to each side) standing at `position` is over anything solid, or in the
// water of a shore.
export function overlapsSolid(position: PlayerPosition, solid: IsSolid, half = PLAYER_HALF_SIZE): boolean {
  const x0 = position.x - half
  const x1 = position.x + half
  const y0 = position.y - half
  const y1 = position.y + half
  let over = false
  eachBox(solid, floorDiv(x0, SUB), floorDiv(y0, SUB), floorDiv(x1, SUB), floorDiv(y1, SUB), (left, top, right, bottom) => {
    if (!over && x0 < right && x1 >= left && y0 < bottom && y1 >= top) over = true
  })
  return over || inWater(position, solid, half)
}

// The solid boxes a square standing at `position` is over.
function overlapping(position: PlayerPosition, solid: IsSolid, half: number): Box[] {
  const x0 = position.x - half
  const x1 = position.x + half
  const y0 = position.y - half
  const y1 = position.y + half
  const found: Box[] = []
  eachBox(solid, floorDiv(x0, SUB), floorDiv(y0, SUB), floorDiv(x1, SUB), floorDiv(y1, SUB), (left, top, right, bottom) => {
    if (x0 < right && x1 >= left && y0 < bottom && y1 >= top) found.push([left, top, right, bottom])
  })
  return found
}

// How far a player is pushed when it has to look further than the edges of what it is stuck in, in tiles.
const PUSH_SEARCH = 3

// Where a player inside something solid is pushed to: the nearest place, by moving straight out past an edge of a
// solid box it is over, where it is clear of everything solid; or, in the water of a shore, straight up out of it. If
// there is none (it is boxed in), the middle of the
// nearest clear tile within PUSH_SEARCH; if there is none of those either, it stays. Whole numbers and a fixed order,
// so the server and the page push it the same way.
export function pushOut(position: PlayerPosition, solid: IsSolid, half = PLAYER_HALF_SIZE): PlayerPosition {
  const over = overlapping(position, solid, half)
  if (over.length === 0) {
    if (!inWater(position, solid, half)) return position
    const dry = dryNear(position, half, solid)
    if (dry && !overlapsSolid(dry, solid, half)) return dry
  }
  const { x, y } = position
  const candidates: PlayerPosition[] = []
  for (const [x0, y0, x1, y1] of over) {
    candidates.push({ x: x0 - 1 - half, y }, { x: x1 + half, y }, { x, y: y0 - 1 - half }, { x, y: y1 + half })
  }
  const tileX = floorDiv(x, SUB)
  const tileY = floorDiv(y, SUB)
  for (let ty = tileY - PUSH_SEARCH; ty <= tileY + PUSH_SEARCH; ty++) {
    for (let tx = tileX - PUSH_SEARCH; tx <= tileX + PUSH_SEARCH; tx++) candidates.push(tileMiddle(tx, ty))
  }
  let best: PlayerPosition | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const candidate of candidates) {
    if (candidate.x < MIN_UNITS || candidate.x > MAX_UNITS || candidate.y < MIN_UNITS || candidate.y > MAX_UNITS) continue
    const distance = (candidate.x - x) ** 2 + (candidate.y - y) ** 2
    if (distance >= bestDistance || overlapsSolid(candidate, solid, half)) continue
    best = candidate
    bestDistance = distance
  }
  return best ?? position
}

// Whether a player standing at `position` is over the tile at x, y.
export function playerOverlapsTile(position: PlayerPosition, x: number, y: number): boolean {
  return (
    floorDiv(position.x - PLAYER_HALF_SIZE, SUB) <= x &&
    floorDiv(position.x + PLAYER_HALF_SIZE, SUB) >= x &&
    floorDiv(position.y - PLAYER_HALF_SIZE, SUB) <= y &&
    floorDiv(position.y + PLAYER_HALF_SIZE, SUB) >= y
  )
}

// Two round things on top of each other (an animal and a player, or two animals) are pushed apart: each by its share of
// how far they overlap, the lighter one more, at most PUSH_PER_TICK a tick (a firm shove: more than anything walks in a
// tick, so nothing can push its way onto another). `half` is how far each reaches from its middle. Gives how far each
// moves, or undefined if they do not overlap.
export const PUSH_PER_TICK = 48
export function pushApart(
  a: PlayerPosition,
  aHalf: number,
  aMass: number,
  b: PlayerPosition,
  bHalf: number,
  bMass: number,
): { a: PlayerPosition; b: PlayerPosition } | undefined {
  let dx = b.x - a.x
  let dy = b.y - a.y
  let distance = Math.hypot(dx, dy)
  const overlap = aHalf + bHalf - distance
  if (overlap <= 0) return undefined
  // Right on top of each other: apart along x.
  if (distance === 0) {
    dx = 1
    dy = 0
    distance = 1
  }
  const total = aMass + bMass
  const aShare = Math.min(PUSH_PER_TICK, (overlap * bMass) / total)
  const bShare = Math.min(PUSH_PER_TICK, (overlap * aMass) / total)
  const ux = dx / distance
  const uy = dy / distance
  return {
    a: { x: -Math.round(ux * aShare), y: -Math.round(uy * aShare) },
    b: { x: Math.round(ux * bShare), y: Math.round(uy * bShare) },
  }
}

function clampUnits(units: number): number {
  return Math.min(MAX_UNITS, Math.max(MIN_UNITS, units))
}
