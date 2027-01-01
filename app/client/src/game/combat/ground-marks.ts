import { hashInts, isShore, LICH_SUMMON_RING, SUB, type IsSolid, type LichSpell } from '@factory/shared'
import type { GroundMark } from '../../render3d/frame.ts'

// The shapes the game paints on the ground (see GroundMark), worked out from what they show: the frost lich calling up
// its archers, the ground the golem splits, the shadows of the rocks falling in its rockfall, and the debug
// view's hitboxes. All in tiles.
// (Frost, poison and blizzards are soft clouds instead: see clouds.ts. A skeleton's attacks and the player's own
// charging show nothing on the ground: they are read from poses, sounds and timing, and so are the golem's others.)

type Point = { x: number; y: number }

// A circle as a polygon.
export function circle(x: number, y: number, radius: number, points = 40): Point[] {
  return Array.from({ length: points }, (_, i) => ({
    x: x + Math.cos((i / points) * Math.PI * 2) * radius,
    y: y + Math.sin((i / points) * Math.PI * 2) * radius,
  }))
}

// The frost lich casting at x, y: where the archers it calls up will come, drawn out, filling as the cast comes
// (`progress`). (A blizzard coming is a cloud: see clouds.ts. Nothing is drawn round the lich itself: its staff raised
// is plain enough.)
export function castMarks(x: number, y: number, spell: LichSpell, progress: number): GroundMark[] {
  if (spell !== 'summon') return []
  return [{ polygons: [circle(x, y, LICH_SUMMON_RING)], color: 0x9a7ad8, fill: 0, stroke: 0.4 + 0.5 * progress }]
}

// The cracks of the ground split round a point: how many run out from it, how many pieces each is in, how far each
// piece bends off its crack's way (radians, either way) and how wide the widest is where it starts (tiles).
const CRACKS = 5
const CRACK_PIECES = 7
// After which of its pieces each forks.
const CRACK_FORKS = [1, 2, 4]
const CRACK_BEND = 0.55
const CRACK_WIDTH = 0.17

// The ground split open by the golem's stomp at x, y (tiles): a few thin jagged cracks running out from it, each forking
// again and again, to `reach` (all the way when `spread`, 0 to 1, is 1), fading away after (`fade` 1 to 0). `seed` says how
// they run.
export function crackMarks(x: number, y: number, reach: number, spread: number, fade: number, seed: number): GroundMark[] {
  const rand = (...key: number[]): number => (hashInts(seed, ...key) >>> 0) / 2 ** 32
  const polygons: Point[][] = []
  // A crack from `from` tiles out along `angle` to `to` out, in pieces sharing their ends, narrowing to a point.
  const crack = (key: number, start: Point, angle: number, from: number, to: number, wide: number): Point[] => {
    const spine: Point[] = [start]
    for (let i = 1; i <= CRACK_PIECES; i++) {
      const out = ((to - from) * i) / CRACK_PIECES
      const turn = angle + (rand(key, i) - 0.5) * CRACK_BEND * (1 - (0.6 * i) / CRACK_PIECES)
      spine.push({ x: start.x + Math.cos(turn) * out, y: start.y + Math.sin(turn) * out })
    }
    // (Drawn as far as it has spread, its tip narrowing to nothing there.)
    const drawn = Math.min(1, Math.max(0, (spread * reach - from) / (to - from))) * CRACK_PIECES
    const sides = (i: number): [Point, Point] => {
      const whole = Math.min(CRACK_PIECES - 1, Math.floor(i))
      const [a, b] = [spine[whole], spine[whole + 1]]
      const at = { x: a.x + (b.x - a.x) * (i - whole), y: a.y + (b.y - a.y) * (i - whole) }
      // Across the way it runs there (at a bend, between the ways either side of it).
      const before = i === whole && whole > 0 ? spine[whole - 1] : a
      const way = Math.atan2(b.y - before.y, b.x - before.x)
      const taper = i >= drawn ? 0 : i === 0 ? 0.35 : 1 - (0.7 * i) / drawn
      const half = (wide * taper * (0.75 + 0.5 * rand(key, 50 + i))) / 2
      const [sx, sy] = [-Math.sin(way) * half, Math.cos(way) * half]
      return [
        { x: at.x + sx, y: at.y + sy },
        { x: at.x - sx, y: at.y - sy },
      ]
    }
    for (let i = 0; i < drawn; i++) {
      const [a, b] = sides(i)
      const [c, d] = sides(Math.min(i + 1, drawn))
      polygons.push(i + 1 >= drawn ? [a, c, b] : [a, c, d, b])
    }
    return spine
  }
  for (let i = 0; i < CRACKS; i++) {
    const angle = ((i + 0.6 * rand(i, 90)) / CRACKS) * Math.PI * 2
    const to = reach * (0.9 + 0.1 * rand(i, 91))
    const spine = crack(i, { x, y }, angle, 0, to, CRACK_WIDTH)
    // Its forks, one to each side in turn, the first soon after it starts.
    const side = rand(i, 92) < 0.5 ? -1 : 1
    for (const [n, piece] of CRACK_FORKS.entries()) {
      const turn = angle + side * (n % 2 === 0 ? 1 : -1) * (0.45 + 0.25 * rand(i, 93 + n))
      crack(100 + i * 10 + n, spine[piece], turn, (to * piece) / CRACK_PIECES, to * (0.85 + 0.1 * rand(i, 96 + n)), CRACK_WIDTH * (0.8 - 0.15 * n))
    }
  }
  return [{ polygons, color: 0x1a110a, fill: 0.85 * fade, stroke: 0, under: true }]
}

// A rock falling in the golem's rockfall, over where it will land (tiles): only its shadow on the ground, the rock's
// own size (`size`, tiles across), faint and small high above and darker and full size as it comes down (`fall` 0 to
// 1, landing). Nothing marks how far round it will hurt.
export function rockShadow(x: number, y: number, size: number, fall: number): GroundMark[] {
  return [{ polygons: [circle(x, y, (size / 2) * (0.55 + 0.45 * fall))], color: 0x1c140c, fill: 0.12 + 0.33 * fall, stroke: 0 }]
}

// The debug view's hitboxes: each body's round space (`half` units from its middle, in its colour), and the solid parts
// of what stands on the ground within `reach` tiles of `around`, as the player walks into them, and the water up to its
// edge (in strips).
export function hitboxMarks(
  bodies: ReadonlyArray<{ x: number; y: number; half: number; color: number }>,
  solid: IsSolid | undefined,
  around: Point,
  reach: number,
): GroundMark[] {
  const marks: GroundMark[] = bodies.map((body) => ({ polygons: [circle(body.x, body.y, body.half / SUB)], color: body.color, fill: 0.15, stroke: 0.9 }))
  const STRIPS = 16
  const boxes: Point[][] = []
  const shoreline: Point[][] = []
  const box = (left: number, top: number, right: number, bottom: number): Point[] => [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ]
  for (let ty = Math.floor(around.y) - reach; ty <= Math.floor(around.y) + reach; ty++) {
    for (let tx = Math.floor(around.x) - reach; tx <= Math.floor(around.x) + reach; tx++) {
      const found = solid?.(tx, ty)
      if (!found) continue
      if (isShore(found)) {
        for (let row = 0; row < STRIPS; row++) {
          let from = -1
          for (let i = 0; i <= STRIPS; i++) {
            const wet = i < STRIPS && found.wetAt((tx + (i + 0.5) / STRIPS) * SUB, (ty + (row + 0.5) / STRIPS) * SUB) > 0
            if (wet && from < 0) from = i
            if (wet || from < 0) continue
            shoreline.push(box(tx + from / STRIPS, ty + row / STRIPS, tx + i / STRIPS, ty + (row + 1) / STRIPS))
            from = -1
          }
        }
      }
      const solids = found === true ? [[0, 0, SUB, SUB] as const] : isShore(found) ? (found.boxes ?? []) : found
      for (const [x0, y0, x1, y1] of solids) boxes.push(box(tx + x0 / SUB, ty + y0 / SUB, tx + x1 / SUB, ty + y1 / SUB))
    }
  }
  if (boxes.length > 0) marks.push({ polygons: boxes, color: 0xff4fd8, fill: 0.12, stroke: 0.9 })
  if (shoreline.length > 0) marks.push({ polygons: shoreline, color: 0xff4fd8, fill: 0.3, stroke: 0 })
  return marks
}
