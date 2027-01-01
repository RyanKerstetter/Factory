import { SUB, tileOfUnits, toBoat } from '@factory/shared'
import { footstep, surfaceAt, type Surface } from '../../audio/sounds.ts'
import { tilesOf, type Game } from '../context.ts'

// How far a player walks between footsteps, in units, and this player between rustles while pushing through a bush.
const STEP_DISTANCE = 1.75 * SUB
const RUSTLE_DISTANCE = 1.1 * SUB

// The footsteps, sounding like the ground underfoot: this player's, and the other players' from where they walk (under
// the other players' volume). Only how far each really went counts, so walking into a wall is quiet.
export class Footsteps {
  // How far this player has walked since their last footstep, and pushed through a bush since its last rustle.
  private walked = 0
  private rustled = 0
  // Where each other player was when last heard, how far they have walked since their last footstep, and the boat they
  // were aboard (where they are is kept on the boat, so the boat carrying them is not walking).
  private readonly others = new Map<number, { x: number; y: number; boat: number; walked: number }>()

  constructor(private readonly game: Game) {}

  // After each tick this player steps: a footstep each time they have walked STEP_DISTANCE, and a quiet rustle every
  // RUSTLE_DISTANCE while they push through a bush. Aboard a boat, only walking about its deck counts (not the boat
  // carrying them), and it sounds of wood.
  step(): void {
    const { local, sounds } = this.game
    const aboard = local.aboard
    const before = local.previousAboard
    const onBoat = aboard !== undefined && before?.boat === aboard.boat
    const moved = onBoat
      ? Math.hypot(aboard.x - before.x, aboard.y - before.y)
      : Math.hypot(local.position.x - local.previous.x, local.position.y - local.previous.y)
    if (moved === 0) {
      // Stopping and starting again steps (and rustles) at once.
      this.walked = STEP_DISTANCE * 0.6
      this.rustled = RUSTLE_DISTANCE
      return
    }
    const tileX = tileOfUnits(local.position.x)
    const tileY = tileOfUnits(local.position.y)
    if (local.slow?.(tileX, tileY)) {
      this.rustled += moved
      if (this.rustled >= RUSTLE_DISTANCE) {
        this.rustled = 0
        sounds.play('rustle')
      }
    } else this.rustled = RUSTLE_DISTANCE
    this.walked += moved
    if (this.walked < STEP_DISTANCE) return
    this.walked -= STEP_DISTANCE
    sounds.play(footstep(aboard ? 'wood' : this.underfoot(tileX, tileY)))
  }

  // What a player on a tile walks on: the floor put down there, else the ground.
  private underfoot(x: number, y: number): Surface {
    const { mirror } = this.game
    const floor = mirror.world.floorAt(x, y)?.kind
    if (floor === 'pier' || floor === 'wood-floor') return 'wood'
    return floor === 'stone-floor' ? 'stone' : surfaceAt(mirror.terrain, x, y)
  }

  // The other players' footsteps as they are drawn at `tick`: one each time one of them has walked STEP_DISTANCE.
  othersAt(tick: number): void {
    const { boatTracks, remotes, sounds } = this.game
    const seen = new Set<number>()
    for (const remote of remotes.positionsAt(tick)) {
      seen.add(remote.id)
      const boat = boatTracks.riders.get(remote.id) ?? 0
      const pose = boat ? boatTracks.poseAt(boat, tick) : undefined
      const at = pose ? toBoat(pose, remote) : remote
      const last = this.others.get(remote.id)
      if (!last || last.boat !== boat) {
        this.others.set(remote.id, { x: at.x, y: at.y, boat, walked: last?.walked ?? STEP_DISTANCE * 0.6 })
        continue
      }
      const moved = Math.hypot(at.x - last.x, at.y - last.y)
      last.x = at.x
      last.y = at.y
      // A jump (a knockback, being taken into the dungeon) is not walking.
      if (moved === 0 || moved > SUB) continue
      last.walked += moved
      if (last.walked < STEP_DISTANCE) continue
      last.walked = 0
      const surface = boatTracks.riders.has(remote.id) ? 'wood' : this.underfoot(tileOfUnits(remote.x), tileOfUnits(remote.y))
      sounds.play(footstep(surface), { ...tilesOf(remote), other: true })
    }
    for (const id of [...this.others.keys()]) if (!seen.has(id)) this.others.delete(id)
  }
}
