import {
  agroundBy,
  BEACHED,
  DEEP_ROW_SHARE,
  GROUND_DRAG,
  HELD_FAST,
  isDeepSeaAt,
  LEAD_LENGTH,
  ropeForce,
  ropeMove,
  ropeStep,
  ROPE_HELD,
  itemId,
  PLAYER_MASS,
  PLAYER_REACH,
  BOAT_BOUNCE,
  RAFT_DEEP_DRAG,
  RAFT_DEEP_TOP_SPEED,
  BOAT_DRAG,
  tileOfUnits,
  BOAT_SPIN_DRAG,
  RAFT_TOP_SPEED,
  boatFits,
  HULLS,
  NEW_SAILING,
  SAILING,
  sailTick,
  setSail,
  TILES_A_SECOND,
  removeItems,
  ROW_PUSH,
  SPIN_PUSH,
  takeFromSlot,
  TIE_REACH,
  fencePost,
  type Ashore,
  type Inventory,
  type PlayerPosition,
  type BoatKind,
  type BoatPose,
  type Sailing,
  type SailPart,
  type Wind,
  type Terrain,
} from '@factory/shared'
import type { z } from 'zod'
import type { BoatSaveSchema } from '../save/save-schema.ts'
import type { CommandOutcome } from '../commands/command-context.ts'

// The boats (see the shared boats.ts): where each is, and how it is moving, which only the server works out; pages are
// told where each is with the players' positions, and draw them between. A raft drifts on as it was rowed, slowing in
// the water, and turns as it was turned, slowing faster; out in the deep sea, off the shelf, it is much slower (see
// DEEP_ROW_SHARE). A sailboat goes by its sail and rudder, as those aboard have set them (see the shared sailing.ts),
// and an oar moves it a little. Either runs up onto the shore a little and is held there, so it is not lost (see
// BEACHED), and stops against piers and other boats. A rope on it pulls
// it along after a player, or holds it to a fence (see `tow`).

export type Boat = BoatPose & {
  id: number
  // How fast it goes, in units a tick, and how fast it turns, in radians a tick.
  vx: number
  vy: number
  spin: number
  // The player leading it on a rope, or 0; the fence it is tied to (its entity ID), or 0.
  leader: number
  post: number
  // A sailboat's sail, boom and rudder.
  sailing?: Sailing
  // While it is on a rope: which (`of`, so a new rope starts afresh), how fast the rope is pulling it along (units a
  // tick, besides its own drifting), and how far from a fence it is held (see ROPE_HELD).
  rope?: { of: string; vx: number; vy: number; reach: number }
}

// Below these it has stopped (units a tick, radians a tick).
const STILL = 0.05
const STILL_SPIN = 0.0002
// How a boat is saved: [id, kind, x, y, angle, and the fence it is tied to, if it is]. Its sail is down when it is loaded. A rope a player leads it on is not
// kept (it goes back in their things: see GameRoom).
export type BoatSave = z.infer<typeof BoatSaveSchema>

// A player as the boats' commands see them: who, where, and what they have (the rope).
export type BoatHand = { id: number; position: PlayerPosition; inventory: Inventory }

export class Boats {
  private readonly boats = new Map<number, Boat>()
  private nextId = 1

  // The land, to tell the deep sea from the shallows; without it, there is no deep sea.
  constructor(private readonly terrain?: Terrain) {}

  // Whether a boat is out in the deep sea: its middle over sea off the shelf, exactly where the sea is drawn dark (the
  // shared coast.ts).
  isDeep(boat: BoatPose): boolean {
    return this.terrain !== undefined && isDeepSeaAt(this.terrain, tileOfUnits(Math.round(boat.x)), tileOfUnits(Math.round(boat.y)))
  }

  // Every boat, in ID order.
  list(): Boat[] {
    return [...this.boats.values()].sort((a, b) => a.id - b.id)
  }

  get(id: number): Boat | undefined {
    return this.boats.get(id)
  }

  // Each boat and where it is, for players stepping aboard.
  poses(): Array<{ id: number; pose: BoatPose }> {
    return this.list().map((boat) => ({ id: boat.id, pose: { kind: boat.kind, x: boat.x, y: boat.y, angle: boat.angle } }))
  }

  // Whether a boat put down where `pose` has it fits: afloat, clear of every other boat.
  fits(pose: BoatPose, ashore: Ashore): boolean {
    return boatFits(pose, ashore, this.list())
  }

  // Whether a boat can move to a pose: clear of the others, and no further ashore than BEACHED (or than it is).
  private mover(boat: Boat, ashore: Ashore): (pose: Omit<BoatPose, 'kind'>) => boolean {
    const others = this.list().filter((other) => other.id !== boat.id)
    const is = agroundBy(boat, ashore)
    const upTo = Number.isFinite(is) ? Math.max(BEACHED, is) : BEACHED
    return (pose) => boatFits({ kind: boat.kind, x: pose.x, y: pose.y, angle: pose.angle }, ashore, others, upTo)
  }

  // A new boat, still, where `pose` puts it (its sail down).
  add(pose: BoatPose, id = this.nextId, post = 0): Boat {
    const boat: Boat = { ...pose, id, vx: 0, vy: 0, spin: 0, leader: 0, post, ...(pose.kind === 'sailboat' ? { sailing: { ...NEW_SAILING } } : {}) }
    this.boats.set(id, boat)
    this.nextId = Math.max(this.nextId, id + 1)
    return boat
  }

  // An oar's stroke from `from` (units: where the player rowing stands on the boat), pulling the boat the way `angle`
  // points: it speeds up that way by ROW_PUSH (to at most RAFT_TOP_SPEED), and, pulled from off its middle, turns, the
  // more the further off its middle and the more across the pull is. In the deep sea, all of that is much less. A
  // sailboat is heavier to row (see `oar` in data/world/sailing.json), wherever it is, and one already going faster than
  // it can be rowed goes no slower for it.
  row(id: number, from: PlayerPosition, angle: number): void {
    const boat = this.boats.get(id)
    if (!boat) return
    const { push, top } = this.rowing(boat)
    const dvx = Math.cos(angle) * push
    const dvy = Math.sin(angle) * push
    boat.vx += dvx
    boat.vy += dvy
    const speed = Math.hypot(boat.vx, boat.vy)
    if (speed > top) {
      boat.vx *= top / speed
      boat.vy *= top / speed
    }
    // A push at a point off its middle turns a board by (where × push) × 12 / (length² + width²), as a solid one of even
    // weight turns.
    const rx = from.x - boat.x
    const ry = from.y - boat.y
    const { half } = HULLS[boat.kind]
    boat.spin += ((rx * dvy - ry * dvx) * 3 * SPIN_PUSH) / (half.x * half.x + half.y * half.y)
  }

  // How much an oar's stroke speeds a boat up, and the fastest it gets one going (units a tick).
  private rowing(boat: Boat): { push: number; top: number } {
    if (boat.sailing) {
      const { push, topSpeed } = SAILING.oar
      return { push: push / TILES_A_SECOND, top: Math.max(topSpeed / TILES_A_SECOND, Math.hypot(boat.vx, boat.vy)) }
    }
    return this.isDeep(boat) ? { push: ROW_PUSH * DEEP_ROW_SHARE, top: RAFT_DEEP_TOP_SPEED } : { push: ROW_PUSH, top: RAFT_TOP_SPEED }
  }

  // A tick: each boat moves on and turns, stopping against piers and the other boats (and bouncing back a little), and
  // running up on the shore, where the ground holds it; and the water slows it. A sailboat is driven by the `wind` in
  // its sail first; with nobody aboard (`aboard`: the boats somebody is), its sail comes down and it drifts to a stop
  // as a raft does.
  step(ashore: Ashore, wind: Wind, aboard: ReadonlySet<number>): void {
    for (const boat of this.list()) {
      const manned = aboard.has(boat.id)
      if (boat.sailing) {
        if (!manned) boat.sailing.sail = 0
        sailTick(boat, boat.sailing, wind)
      }
      if (Math.abs(boat.vx) < STILL && Math.abs(boat.vy) < STILL && Math.abs(boat.spin) < STILL_SPIN) {
        boat.vx = boat.vy = boat.spin = 0
        continue
      }
      const fits = this.mover(boat, ashore)
      // Along x, then along y, then turning, each stopped on its own, so it slides along what it runs into. What it
      // cannot run further up onto (the shore) only stops it; anything else throws it back a little.
      const back = (pose: Omit<BoatPose, 'kind'>): number => {
        const up = agroundBy({ ...pose, kind: boat.kind }, ashore)
        return Number.isFinite(up) && up > BEACHED ? 0 : -BOAT_BOUNCE
      }
      const { vx, vy, spin } = boat
      const across = { x: boat.x + vx, y: boat.y, angle: boat.angle }
      if (vx !== 0) {
        if (fits(across)) boat.x = across.x
        else boat.vx *= back(across)
      }
      const down = { x: boat.x, y: boat.y + vy, angle: boat.angle }
      if (vy !== 0) {
        if (fits(down)) boat.y = down.y
        else boat.vy *= back(down)
      }
      const turned = { x: boat.x, y: boat.y, angle: boat.angle + spin }
      if (spin !== 0) {
        if (fits(turned)) boat.angle = turned.angle
        else boat.spin *= back(turned)
      }
      if (agroundBy(boat, ashore) > 0) {
        boat.vx *= GROUND_DRAG
        boat.vy *= GROUND_DRAG
        boat.spin *= GROUND_DRAG
        if (!manned && Math.hypot(boat.vx, boat.vy) < HELD_FAST) boat.vx = boat.vy = boat.spin = 0
      }
      if (boat.sailing && manned) continue
      const drag = !boat.sailing && this.isDeep(boat) ? RAFT_DEEP_DRAG : BOAT_DRAG
      boat.vx *= drag
      boat.vy *= drag
      boat.spin *= BOAT_SPIN_DRAG
    }
  }

  // A rope pulls a boat towards what holds it (`anchor`, units: a player, or a fence's post; `of`, which rope it is),
  // as a spring (see LEAD_LENGTH in constants.ts: `ropeForce`, `ropeStep`; a boat weighs what a player does), as far as
  // the shore lets it (up onto it a little, and along it), and it stops drifting away. What holds it does not give: a
  // boat does not pull its player into the water. Tied to a fence, it is held within ROPE_HELD of it, once drawn in
  // that far.
  tow(boat: Boat, anchor: PlayerPosition, ashore: Ashore, of: string): void {
    if (boat.rope?.of !== of) boat.rope = { of, vx: 0, vy: 0, reach: Math.hypot(anchor.x - boat.x, anchor.y - boat.y) }
    const rope = boat.rope
    const fits = this.mover(boat, ashore)
    // As far along a move as the shore lets it (halving the move until it fits, down to a unit).
    const slide = (dx: number, dy: number): void => {
      while (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
        if (fits({ x: boat.x + dx, y: boat.y + dy, angle: boat.angle })) {
          boat.x += dx
          boat.y += dy
          return
        }
        dx = Math.trunc(dx / 2)
        dy = Math.trunc(dy / 2)
      }
    }
    // Straight that way, then the rest of the way along each axis on its own (sliding along the shore). Gives where
    // it got to.
    const move = (mx: number, my: number): { x: number; y: number } => {
      const startX = boat.x
      const startY = boat.y
      slide(mx, my)
      slide(startX + mx - boat.x, 0)
      slide(0, startY + my - boat.y)
      return { x: boat.x, y: boat.y }
    }
    const speed = ropeStep({ x: rope.vx, y: rope.vy }, ropeForce(boat, anchor), PLAYER_MASS)
    const moved = ropeMove({ x: boat.x, y: boat.y }, speed, move)
    rope.vx = moved.speed.x
    rope.vy = moved.speed.y
    const dx = anchor.x - boat.x
    const dy = anchor.y - boat.y
    const distance = Math.hypot(dx, dy)
    if (distance <= LEAD_LENGTH) return
    const ux = dx / distance
    const uy = dy / distance
    if (boat.post !== 0) {
      rope.reach = Math.max(ROPE_HELD, Math.min(rope.reach, distance))
      if (distance > rope.reach) move(Math.round(ux * (distance - rope.reach)), Math.round(uy * (distance - rope.reach)))
    }
    const away = boat.vx * ux + boat.vy * uy
    if (away < 0) {
      boat.vx -= away * ux
      boat.vy -= away * uy
    }
  }

  // The boat tied to a fence (its entity ID), if one is.
  tiedTo(fence: number): Boat | undefined {
    return this.list().find((boat) => boat.post === fence)
  }

  // ---- what players do with them (the commands: see commands.ts)

  // One put down by a player where `pose` has it, on their rope, so they can pull it in: false if it does not fit there
  // (see `fits`).
  place(player: number, pose: BoatPose, ashore: Ashore): boolean {
    if (!this.fits(pose, ashore)) return false
    this.add(pose).leader = player
    return true
  }

  // A part of a sailboat set by hand (see `setSail`), by a player aboard `aboard`: anyone on it, whatever else they do.
  sail(aboard: number | undefined, id: number, part: SailPart, to: number): CommandOutcome {
    const sailing = this.get(id)?.sailing
    if (!sailing) return { ok: false, why: 'boatGone' }
    if (aboard !== id) return { ok: false, why: 'notAboard' }
    setSail(sailing, part, to)
    return { ok: true }
  }

  // A rope from a player's slot onto a boat's post, to pull it along after them; or theirs taken off it again (`giveRope`
  // puts it back in their things).
  rope(player: BoatHand, id: number, slot: number, giveRope: () => void): CommandOutcome {
    const boat = this.get(id)
    if (!boat) return { ok: false, why: 'boatGone' }
    if (Math.hypot(boat.x - player.position.x, boat.y - player.position.y) > PLAYER_REACH + HULLS[boat.kind].half.x) return { ok: false, why: 'reach' }
    if (boat.leader === player.id) {
      boat.leader = 0
      giveRope()
      return { ok: true }
    }
    const held = player.inventory.slots[slot]
    if (!held || held.count === 0 || held.item !== itemId('rope')) return { ok: false, why: 'nothingToDo' }
    if (boat.leader !== 0 || boat.post !== 0) return { ok: false, why: 'leadTaken' }
    takeFromSlot(player.inventory, slot, 1)
    boat.leader = player.id
    return { ok: true }
  }

  // One tied to a fence by a player: on the rope they lead it on, or else on one from their things.
  tie(player: BoatHand, id: number, fence: { id: number; x: number; y: number }): CommandOutcome {
    const boat = this.get(id)
    if (!boat) return { ok: false, why: 'boatGone' }
    const post = fencePost(fence)
    if (Math.hypot(post.x - boat.x, post.y - boat.y) > TIE_REACH + HULLS[boat.kind].half.x) return { ok: false, why: 'tieFar' }
    if (boat.leader !== player.id) {
      if (boat.leader !== 0 || boat.post !== 0) return { ok: false, why: 'leadTaken' }
      if (removeItems(player.inventory, itemId('rope'), 1) === 0) return { ok: false, why: 'noRope' }
    }
    boat.leader = 0
    boat.post = fence.id
    return { ok: true }
  }

  // The one tied to a fence untied (`giveRope` puts the rope back in the player's things): false if none is.
  untie(fence: number, giveRope: () => void): boolean {
    const boat = this.tiedTo(fence)
    if (!boat) return false
    boat.post = 0
    giveRope()
    return true
  }

  toSave(): BoatSave {
    return this.list().map((boat) => {
      const saved: [number, BoatKind, number, number, number] = [
        boat.id,
        boat.kind,
        Math.round(boat.x),
        Math.round(boat.y),
        Math.round(boat.angle * 1000) / 1000,
      ]
      return boat.post !== 0 ? [...saved, boat.post] : saved
    })
  }

  loadSave(saved: BoatSave): void {
    for (const [id, kind, x, y, angle, post] of saved) this.add({ kind, x, y, angle }, id, post)
  }
}
