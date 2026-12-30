import { BOAT_KINDS, type BoatKind, type BoatPose, type BoatState, type Sailing, type StateMessage } from '@factory/shared'
import { bracket } from './remote-players.ts'

// The boats near the player (see boats.ts), drawn like the other players: a little in the past, between two poses the
// server sent, so they glide and turn smoothly whatever the network does. A sailboat's sail, boom and rudder move
// the same way.
const KEPT = 40
// How far back (ticks) a boat's speed is worked out over, so it does not flicker.
const SPEED_OVER = 6

type Sample = { tick: number; x: number; y: number; angle: number; set: number; boom: number; rudder: number }
type Track = { kind: BoatKind; samples: Sample[] }

export class BoatTracks {
  private readonly tracks = new Map<number, Track>()
  private fleet: ReadonlyArray<{ id: number; kind: BoatKind; x: number; y: number }> = []
  // Who is aboard which boat, as the server last said (player ID to boat ID).
  readonly riders = new Map<number, number>()
  // The boats on a rope, as the server last said: the player leading it, or the fence it is tied to (0 for neither).
  readonly ropes = new Map<number, { leader: number; post: number }>()

  // The boats near the player at a server tick (see BoatState), and who is aboard ([player, boat]).
  update(tick: number, boats: readonly BoatState[], riders: ReadonlyArray<[number, number]>): void {
    const present = new Set<number>()
    this.ropes.clear()
    for (const [id, kind, x, y, angle, leader, post, set = 0, boom = 0, rudder = 0] of boats) {
      present.add(id)
      if (leader !== 0 || post !== 0) this.ropes.set(id, { leader, post })
      let track = this.tracks.get(id)
      if (!track) this.tracks.set(id, (track = { kind: BOAT_KINDS[kind], samples: [] }))
      const { samples } = track
      if (samples.length > 0 && samples[samples.length - 1].tick >= tick) continue
      samples.push({ tick, x, y, angle: angle / 1000, set: set / 1000, boom: boom / 1000, rudder: rudder / 1000 })
      if (samples.length > KEPT) samples.shift()
    }
    for (const id of [...this.tracks.keys()]) if (!present.has(id)) this.tracks.delete(id)
    this.riders.clear()
    for (const [player, boat] of riders) this.riders.set(player, boat)
  }

  // A boat as it is at `tick` (a fraction), if it is known.
  private at(id: number, tick: number): (Omit<Sample, 'tick'> & { kind: BoatKind }) | undefined {
    const track = this.tracks.get(id)
    if (!track || track.samples.length === 0) return undefined
    const { before, after, t } = bracket(track.samples, tick)
    const between = (part: Exclude<keyof Sample, 'tick'>): number => before[part] + (after[part] - before[part]) * t
    return {
      kind: track.kind,
      x: between('x'),
      y: between('y'),
      angle: between('angle'),
      set: between('set'),
      boom: between('boom'),
      rudder: between('rudder'),
    }
  }

  // Where a boat is at `tick`, if it is known.
  poseAt(id: number, tick: number): BoatPose | undefined {
    const at = this.at(id, tick)
    return at && { kind: at.kind, x: at.x, y: at.y, angle: at.angle }
  }

  // Every boat there is, near or far, for the map (see StateMessage's `fleet`).
  heard(fleet: NonNullable<StateMessage['fleet']>): void {
    this.fleet = fleet.map(([id, kind, x, y]) => ({ id, kind: BOAT_KINDS[kind], x, y }))
  }

  // Every boat there is and where it is (units): near the player at `tick`, further off when last heard of.
  everywhere(tick: number): Array<{ kind: BoatKind; x: number; y: number }> {
    return [...this.posesAt(tick).map(({ pose }) => pose), ...this.fleet.filter((boat) => !this.tracks.has(boat.id))]
  }

  // Every boat near the player, and where it is at `tick`.
  posesAt(tick: number): Array<{ id: number; pose: BoatPose }> {
    const found: Array<{ id: number; pose: BoatPose }> = []
    for (const id of [...this.tracks.keys()].sort((a, b) => a - b)) {
      const pose = this.poseAt(id, tick)
      if (pose) found.push({ id, pose })
    }
    return found
  }

  // How fast a boat is going at `tick` (units a tick), over the last few ticks.
  velocityAt(id: number, tick: number): { vx: number; vy: number } {
    const now = this.at(id, tick)
    const before = this.at(id, tick - SPEED_OVER)
    const first = this.tracks.get(id)?.samples[0]
    if (!now || !before || !first) return { vx: 0, vy: 0 }
    const over = Math.max(1, Math.min(SPEED_OVER, tick - first.tick))
    return { vx: (now.x - before.x) / over, vy: (now.y - before.y) / over }
  }

  // How much of a sailboat's sail is up, and its boom and rudder, at `tick` (see Sailing); undefined for a boat without.
  sailingAt(id: number, tick: number): Pick<Sailing, 'set' | 'boom' | 'rudder'> | undefined {
    const at = this.at(id, tick)
    return at?.kind === 'sailboat' ? { set: at.set, boom: at.boom, rudder: at.rudder } : undefined
  }
}
