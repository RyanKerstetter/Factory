import { CHUNK_SIZE } from '../core/constants.ts'
import { chunkId } from '../core/geometry.ts'

// A fact about every tile of a world that never changes once the world is made (which island a tile is on, whether it
// is water), asked about all the time (every step anything takes looks at the tiles round it, the ground is painted
// from them), and slow to work out from the noise each time. It is worked out a whole chunk at a time, the first time
// any tile of the chunk is asked about, and kept as a byte a tile (a kilobyte a chunk) for as long as the world (`of`,
// the key: its Terrain) is. Only chunks something has asked about are kept.
//
// Whatever walks asks about the tiles round it, one after another, so the last chunk asked about (and its world) is
// kept to hand, and a question about it costs no more than reading the byte. (That keeps the last world asked about
// alive until another is asked about: one world's facts at most.)
export class TileFacts<Of extends object> {
  private readonly worlds = new WeakMap<Of, Map<number, Uint8Array>>()
  private lastOf: Of | undefined
  private lastKey = Number.NaN
  private lastTiles: Uint8Array | undefined

  // `workOut` gives the fact for one tile, 0 to 255. One that is best worked out for a whole chunk at once has
  // `prepare` too: called with the chunk's top left tile, it gives the `workOut` for that chunk's tiles.
  constructor(
    private readonly workOut: ((of: Of, x: number, y: number) => number) | undefined,
    private readonly prepare?: (of: Of, left: number, top: number) => (x: number, y: number) => number,
  ) {}

  at(of: Of, x: number, y: number): number {
    const cx = Math.floor(x / CHUNK_SIZE)
    const cy = Math.floor(y / CHUNK_SIZE)
    const key = chunkId(cx, cy)
    let tiles = of === this.lastOf && key === this.lastKey ? this.lastTiles : undefined
    if (!tiles) {
      tiles = this.chunk(of, key, cx, cy)
      this.lastOf = of
      this.lastKey = key
      this.lastTiles = tiles
    }
    return tiles[(y - cy * CHUNK_SIZE) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)]
  }

  // A chunk's facts, worked out the first time it is asked about.
  private chunk(of: Of, key: number, cx: number, cy: number): Uint8Array {
    let chunks = this.worlds.get(of)
    if (!chunks) this.worlds.set(of, (chunks = new Map()))
    let tiles = chunks.get(key)
    if (!tiles) {
      tiles = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE)
      const left = cx * CHUNK_SIZE
      const top = cy * CHUNK_SIZE
      const fact = this.prepare?.(of, left, top) ?? ((x: number, y: number): number => this.workOut?.(of, x, y) ?? 0)
      for (let ty = 0; ty < CHUNK_SIZE; ty++) {
        for (let tx = 0; tx < CHUNK_SIZE; tx++) tiles[ty * CHUNK_SIZE + tx] = fact(left + tx, top + ty)
      }
      chunks.set(key, tiles)
    }
    return tiles
  }
}
