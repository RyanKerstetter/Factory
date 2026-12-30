import { sailForces, SUB, windAt, type Wind } from '@factory/shared'
import type { BoatView, SailsView } from '../../render3d/frame.ts'
import { ropeEnd } from '../creatures/ropes.ts'
import type { Game } from '../context.ts'

// The boats as they are drawn. The wind is worked out here as on the server (see wind.ts), and what it does to a sail
// (how full it is, how it flaps, how far it leans the boat) from the same rules (see sailing.ts), with only where the
// boat is and how its sail, boom and rudder are sent.

// How far a boat leans over when it leans right over (radians: see SailForces).
const LEAN = 0.2

// Whether this player is aboard a sailboat.
export function isSailing({ boatTracks, local, remoteTick }: Pick<Game, 'boatTracks' | 'local' | 'remoteTick'>): boolean {
  return local.aboard !== undefined && boatTracks.sailingAt(local.aboard.boat, remoteTick) !== undefined
}

export class BoatViews {
  // The tiller as this player's hand has it, while it is on one (see rigging.ts): drawn at once, not when the server has
  // heard of it.
  steered: { boat: number; rudder: number } | undefined

  constructor(private readonly game: Game) {}

  // The wind at the tick the boats are drawn at; none before the world is there.
  wind(): Wind | undefined {
    const { mirror, remoteTick } = this.game
    return mirror.terrain && windAt(mirror.terrain.seed, remoteTick)
  }

  // Whether this player is aboard a sailboat.
  get sailing(): boolean {
    return isSailing(this.game)
  }

  views(): BoatView[] {
    const { boatTracks, remoteTick } = this.game
    return boatTracks.posesAt(remoteTick).map(({ id, pose }) => {
      const on = boatTracks.ropes.get(id)
      const rope = on ? ropeEnd(this.game, on.leader, on.post, remoteTick) : undefined
      const sails = this.sails(id)
      return { id, kind: pose.kind, x: pose.x / SUB, y: pose.y / SUB, angle: pose.angle, ...(rope ? { rope } : {}), ...(sails ? { sails } : {}) }
    })
  }

  // A sailboat's sails as they are drawn; undefined for a boat without.
  sails(id: number): SailsView | undefined {
    const { boatTracks, local, remoteTick } = this.game
    const pose = boatTracks.poseAt(id, remoteTick)
    const sailing = boatTracks.sailingAt(id, remoteTick)
    const wind = this.wind()
    if (!pose || !sailing || !wind) return undefined
    const { heel, full, flapping, stream } = sailForces({ angle: pose.angle, spin: 0, ...boatTracks.velocityAt(id, remoteTick) }, sailing, wind)
    return {
      set: sailing.set,
      boom: sailing.boom,
      rudder: this.steered?.boat === id ? this.steered.rudder : sailing.rudder,
      full,
      flapping,
      stream,
      lean: heel * LEAN,
      seeThrough: local.aboard?.boat === id,
    }
  }
}
