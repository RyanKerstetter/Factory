import { DUNGEON_TRAPS, dungeonCorner, TICK_MS } from '../../../../packages/shared/src/index.ts'
import type { Sounds } from '../audio/sounds.ts'
import type { TrapView } from '../render3d/frame.ts'

// A spike trap's spikes come up over TRAP_RISE_MS, stay up until TRAP_UP_MS (the server's TRAP_ACTIVE), and go back
// down over TRAP_DOWN_MS.
const TRAP_RISE_MS = 70
const TRAP_UP_MS = 1_000
const TRAP_DOWN_MS = 220

// The middle of a trap's floor in a copy of the dungeon, in tiles.
function trapMiddle(slot: number, index: number): { x: number; y: number } {
  const tiles = DUNGEON_TRAPS[index].tiles
  const corner = dungeonCorner(slot)
  return {
    x: corner.x + tiles.reduce((sum, tile) => sum + tile.x, 0) / Math.max(1, tiles.length) + 0.5,
    y: corner.y + tiles.reduce((sum, tile) => sum + tile.y, 0) / Math.max(1, tiles.length) + 0.5,
  }
}

// The spike traps set off in the dungeons: by copy of the dungeon and trap, when their spikes come up (page time), and
// whether that has been heard.
export class Traps {
  private readonly setOff = new Map<string, { slot: number; trap: number; upAt: number; sounded: boolean }>()

  constructor(private readonly sounds: Sounds) {}

  // A trap set off (it clicks): its spikes come up `delay` ticks later.
  heard({ slot, trap, delay }: { slot: number; trap: number; delay: number }): void {
    this.setOff.set(`${slot}:${trap}`, { slot, trap, upAt: performance.now() + delay * TICK_MS, sounded: false })
    this.sounds.play('trap/click', trapMiddle(slot, trap))
  }

  // The spike traps going off: set off, then up for a second (the server's TRAP_ACTIVE), then back down.
  views(now: number): TrapView[] {
    const views: TrapView[] = []
    for (const [key, fired] of this.setOff) {
      const since = now - fired.upAt
      if (since > TRAP_UP_MS + TRAP_DOWN_MS) {
        this.setOff.delete(key)
        continue
      }
      if (since >= 0 && !fired.sounded) {
        fired.sounded = true
        this.sounds.play('trap/spikes', trapMiddle(fired.slot, fired.trap))
      }
      const trap = DUNGEON_TRAPS[fired.trap]
      const corner = dungeonCorner(fired.slot)
      const world = (tile: { x: number; y: number }): { x: number; y: number } => ({ x: corner.x + tile.x, y: corner.y + tile.y })
      const up = since < 0 ? 0 : since < TRAP_RISE_MS ? since / TRAP_RISE_MS : since < TRAP_UP_MS ? 1 : 1 - (since - TRAP_UP_MS) / TRAP_DOWN_MS
      views.push({
        tiles: trap.tiles.map(world),
        ...(trap.wall ? { wall: { tiles: trap.wall.tiles.map(world), dir: trap.wall.dir } } : {}),
        up: Math.max(0, Math.min(1, up)),
        arming: since < 0,
      })
    }
    return views
  }
}
