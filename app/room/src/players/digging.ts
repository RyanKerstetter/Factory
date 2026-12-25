import { BUGS, digTableAt, tileKey, tileMiddle, tileOfKey, type Refusal, type Rng, type StreamEvent, type Terrain } from '@factory/shared'
import type { Bugs } from '../creatures/bugs.ts'
import { tellAll, type ServerPlayer } from './server-player.ts'

// The spade: tiles dug up (only how they look, which every page is told), and the bugs digging turns up (see bugs.ts).
export class Digging {
  // The tiles dug up (by `tileKey`), and when each tile was last turned (not again for BUGS.spadeCooldown ticks).
  private readonly dug = new Set<number>()
  private readonly turnedAt = new Map<number, number>()

  // `rng`: the room's own random numbers for what it does by itself (shared with the wild: see wild-growth.ts).
  constructor(
    private readonly terrain: Terrain,
    private readonly bugs: Bugs,
    private readonly rng: Rng,
  ) {}

  // A tile dug up with a spade, or, dug already, put back as it was; every page is told. Dug up, it may turn up a bug.
  // Not a tile turned within BUGS.spadeCooldown.
  dig(x: number, y: number, tick: number, everyone: Iterable<ServerPlayer>): Refusal | undefined {
    const key = tileKey(x, y)
    const last = this.turnedAt.get(key)
    if (last !== undefined && tick < last + BUGS.spadeCooldown) return 'digTooSoon'
    this.turnedAt.set(key, tick)
    for (const [turned, at] of this.turnedAt) if (tick >= at + BUGS.spadeCooldown) this.turnedAt.delete(turned)
    const on = !this.dug.has(key)
    if (on) this.dug.add(key)
    else this.dug.delete(key)
    tellAll(everyone, { k: 'dug', tiles: [[x, y]], on })
    if (!on) return undefined
    const table = BUGS.digs.get(digTableAt(this.terrain, x, y) ?? '') ?? []
    for (const { bug, chance } of table) {
      if (this.rng.next() >= chance) continue
      const middle = tileMiddle(x, y)
      this.bugs.spawn(BUGS.bugs.get(bug)!, middle.x, middle.y, tick)
      return undefined
    }
    return undefined
  }

  // Every tile dug up, for a page that has just joined (none if nothing is).
  joinEvent(): StreamEvent | undefined {
    return this.dug.size > 0 ? { k: 'dug', tiles: this.tiles(), on: true } : undefined
  }

  toSave(): Array<[number, number]> {
    return [...this.dug]
      .sort((a, b) => a - b)
      .map((key) => {
        const tile = tileOfKey(key)
        return [tile.x, tile.y] as [number, number]
      })
  }

  loadSave(tiles: ReadonlyArray<readonly [number, number]>): void {
    for (const [x, y] of tiles) this.dug.add(tileKey(x, y))
  }

  private tiles(): Array<[number, number]> {
    return [...this.dug].map((key) => {
      const tile = tileOfKey(key)
      return [tile.x, tile.y] as [number, number]
    })
  }
}
