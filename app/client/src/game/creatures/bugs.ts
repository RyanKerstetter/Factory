import { BUGS, SUB, type BugInfo, type Sighting } from '@factory/shared'
import { CreatureTracks } from '../../net/creature-tracks.ts'
import type { BugView } from '../../render3d/frame.ts'
import type { Game } from '../context.ts'

// The bugs near the player, as the server tells of them (see bugs.ts), drawn a little in the past like the animals.
export class Bugs {
  private readonly tracks = new CreatureTracks<BugInfo & { hp: number }>()

  constructor(private readonly game: Game) {}

  heard(info: BugInfo): void {
    this.tracks.told({ ...info, hp: 0 }, performance.now())
  }

  gone(id: number): void {
    this.tracks.gone(id, undefined, performance.now())
  }

  // Where they are, from the state message.
  update(tick: number, positions: ReadonlyArray<Sighting>): void {
    this.tracks.update(tick, positions)
  }

  // Those in view as drawn at `tick` (none in the fog).
  views(tick: number): BugView[] {
    const views: BugView[] = []
    for (const track of this.tracks.at(tick)) {
      if (this.game.inFog(track.x / SUB, track.y / SUB)) continue
      const kind = BUGS.bugs.get(track.info.kind)
      views.push({
        id: track.id,
        kind: track.info.kind,
        x: track.x / SUB,
        y: track.y / SUB,
        size: kind?.size ?? 0.4,
        facing: this.tracks.facingOf(track.id, 0),
      })
    }
    return views
  }
}
