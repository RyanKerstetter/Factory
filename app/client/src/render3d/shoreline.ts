import { biomeSiteAt, CHUNK_SIZE, inDungeonDark, SUB, tileKey, waterAt, wetAt, type Terrain } from '@factory/shared'

// How far the sea is from its shoreline, for the waves to roll in by (see waves.ts): from the painted edge of the water
// (the shared shore.ts), not from the tiles it runs over.

// The furthest from land it is worked out (tiles).
export const WAVES_REACH = 36

// How far points of a chunk are from the shoreline, in tiles: over 0 out in the water, under 0 up on the land, and
// WAVES_REACH at most.
export type LandDistance = {
  // At each corner of its tiles, rows from the north, CHUNK_SIZE + 1 a row.
  corners: Float32Array
  // At any point of it (tiles from its top left).
  at(x: number, y: number): number
}

// The shoreline over a tile, as short straight lines: [x, y, x, y] each, in tiles from the tile's corner. The mouth of
// a river is closed by one across it, along the last of its tiles.
const LINES_A_TILE = 4
const lines = new WeakMap<Terrain, Map<number, Float32Array>>()
function linesOver(terrain: Terrain, x: number, y: number, isLand: (x: number, y: number) => boolean): Float32Array {
  let known = lines.get(terrain)
  if (!known) lines.set(terrain, (known = new Map()))
  const key = tileKey(x, y)
  let made = known.get(key)
  if (made) return made
  const found: number[] = []
  const n = LINES_A_TILE
  const wet: number[] = []
  for (let gy = 0; gy <= n; gy++) for (let gx = 0; gx <= n; gx++) wet.push(wetAt(terrain, (x + gx / n) * SUB, (y + gy / n) * SUB))
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      // Where the edge crosses the sides of this square, going round it: a line between each two.
      const round = [
        [gx, gy],
        [gx + 1, gy],
        [gx + 1, gy + 1],
        [gx, gy + 1],
      ]
      const crossings: number[] = []
      for (let i = 0; i < 4; i++) {
        const [ax, ay] = round[i]
        const [bx, by] = round[(i + 1) % 4]
        const a = wet[ay * (n + 1) + ax]
        const b = wet[by * (n + 1) + bx]
        if (a > 0 === b > 0) continue
        const t = a / (a - b)
        crossings.push((ax + (bx - ax) * t) / n, (ay + (by - ay) * t) / n)
      }
      for (let i = 0; i + 3 < crossings.length; i += 4) found.push(...crossings.slice(i, i + 4))
    }
  }
  if (isLand(x, y) && waterAt(terrain, x, y)) {
    if (!isLand(x, y - 1)) found.push(0, 0, 1, 0)
    if (!isLand(x, y + 1)) found.push(0, 1, 1, 1)
    if (!isLand(x - 1, y)) found.push(0, 0, 0, 1)
    if (!isLand(x + 1, y)) found.push(1, 0, 1, 1)
  }
  made = Float32Array.from(found)
  known.set(key, made)
  return made
}

// The square of how far a point is from the nearest of some lines.
function nearestLine(over: Float32Array, x: number, y: number): number {
  let least = Number.POSITIVE_INFINITY
  for (let i = 0; i < over.length; i += 4) {
    const dx = over[i + 2] - over[i]
    const dy = over[i + 3] - over[i + 1]
    const t = Math.max(0, Math.min(1, ((x - over[i]) * dx + (y - over[i + 1]) * dy) / (dx * dx + dy * dy || 1)))
    const [ox, oy] = [x - over[i] - dx * t, y - over[i + 1] - dy * t]
    least = Math.min(least, ox * ox + oy * oy)
  }
  return least
}

// How far a chunk's points are from the land; undefined if none of it is near any. As the crow flies, so the lines of
// the waves are smooth round a coast however ragged it is.
export function landDistance(terrain: Terrain, left: number, top: number): LandDistance | undefined {
  const { reach } = terrain
  const m = WAVES_REACH
  if (left > reach.right + m || left + CHUNK_SIZE < reach.left - m || top > reach.bottom + m || top + CHUNK_SIZE < reach.top - m) return undefined
  // Which tiles are land, over the chunk and all that is in reach of it.
  const from = m + 2
  const wide = CHUNK_SIZE + 2 * from
  const land = new Uint8Array(wide * wide)
  let any = false
  for (let y = 0; y < wide; y++) {
    for (let x = 0; x < wide; x++) {
      const [tx, ty] = [left - from + x, top - from + y]
      if (!biomeSiteAt(terrain, tx, ty) && !inDungeonDark(tx, ty)) continue
      land[y * wide + x] = 1
      any = true
    }
  }
  if (!any) return undefined
  // The tiles the shoreline runs over: those of the sea by the land, and of the land by the sea.
  const isLand = (tx: number, ty: number): boolean => land[(ty - top + from) * wide + tx - left + from] === 1
  // Kept by blocks of BLOCK tiles a side, so most of them are passed over at once.
  const BLOCK = 8
  const across = Math.ceil(wide / BLOCK)
  const blocks = new Map<number, Array<{ x: number; y: number; over: Float32Array }>>()
  for (let y = 1; y < wide - 1; y++) {
    for (let x = 1; x < wide - 1; x++) {
      const i = y * wide + x
      const round =
        land[i - wide - 1] +
        land[i - wide] +
        land[i - wide + 1] +
        land[i - 1] +
        land[i] +
        land[i + 1] +
        land[i + wide - 1] +
        land[i + wide] +
        land[i + wide + 1]
      if (round === 0 || round === 9) continue
      const over = linesOver(terrain, left - from + x, top - from + y, isLand)
      if (over.length === 0) continue
      const key = Math.floor(y / BLOCK) * across + Math.floor(x / BLOCK)
      const block = blocks.get(key)
      const tile = { x: x - from, y: y - from, over }
      if (block) block.push(tile)
      else blocks.set(key, [tile])
    }
  }
  const coast = [...blocks].map(([key, tiles]) => ({ x: (key % across) * BLOCK - from, y: Math.floor(key / across) * BLOCK - from, tiles }))
  // How far out a point is from a square, along one way.
  const out = (start: number, size: number, at: number): number => (at < start ? start - at : at > start + size ? at - start - size : 0)
  // How far a point is, known to be no further than `most`.
  const measured = (x: number, y: number, most: number): number => {
    let least = most * most
    for (const block of coast) {
      if (out(block.x, BLOCK, x) ** 2 + out(block.y, BLOCK, y) ** 2 >= least) continue
      for (const tile of block.tiles) {
        if (out(tile.x, 1, x) ** 2 + out(tile.y, 1, y) ** 2 < least) least = Math.min(least, nearestLine(tile.over, x - tile.x, y - tile.y))
      }
    }
    return Math.sqrt(least)
  }
  // (Up on the land, it counts down from the shoreline: near it the edge of the water says which side a point is.)
  const signed = (x: number, y: number, far: number): number => {
    const [px, py] = [left + x, top + y]
    const ashore = far < 1.5 ? wetAt(terrain, px * SUB, py * SUB) <= 0 : isLand(Math.floor(px), Math.floor(py))
    return ashore ? -far : far
  }
  const side = CHUNK_SIZE + 1
  const corners = new Float32Array(side * side)
  // (A point is no further than one beside it is, and the way between them: which leaves out most of the coast.)
  const besides = (x: number, y: number, way: number): number => Math.min(m, Math.abs(corners[y * side + x]) + way)
  let near = false
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const far = measured(x, y, x > 0 ? besides(x - 1, y, 1.01) : y > 0 ? besides(x, y - 1, 1.01) : m)
      near ||= far < m
      corners[y * side + x] = signed(x, y, far)
    }
  }
  return near ? { corners, at: (x, y) => signed(x, y, measured(x, y, besides(Math.floor(x), Math.floor(y), 1.5))) } : undefined
}
