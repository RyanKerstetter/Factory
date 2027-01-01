import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { PIXELS_PER_TILE_3D as TILE } from './ground-textures.ts'
import { drawnOnce, PaintedModel } from './painted.ts'

// Heaps of things lying on the ground (rocks, clay, sand), as one picture of the whole heap from where the camera looks,
// laid over it from there. The camera never turns and has no perspective, so every pixel of the picture is one of the
// ground's, square on the ground's own grid, whichever way the face it falls on lies; and the heap's outline is in whole
// pixels as well. What is under the picture is only a few plain round shapes, a little bigger than what is painted, for
// it to stand up and be walked behind. Its light is painted in, so they are lit evenly, as the ground is.

type Vector = readonly [number, number, number]
type Face = readonly [x: number, y: number, z: number, out: number]

// A lump of a heap: its middle and size (tiles), turned about its upright, `chipped` into flat faces (how many) or left
// round. `stuff`: what it is of, for whoever paints it. `least`: it is only there from this high up, by how far across
// (snow lying on something).
export type Lump = {
  at: Vector
  size: Vector
  turn?: number
  chipped?: number
  salt?: number
  stuff?: number
  least?: (x: number, z: number) => number
}
// What a pixel shows: which lump, which of its flat faces (-1: its roundness), where (tiles), and which way that looks.
export type Seen = { lump: Lump; face: number; x: number; y: number; z: number; nx: number; ny: number; nz: number }
// A pixel's colour (0 for a gap), by what it shows, what is seen `dx`, `dy` pixels from it, and where it is on the ground's
// grid.
export type Paint = (seen: Seen, beside: (dx: number, dy: number) => Seen | undefined, px: number, py: number) => number

// How far up its picture a thing a tile high reaches, against how far a tile of ground does: as from about 50 degrees
// up, between where the camera looks from zoomed out and zoomed in (see camera.ts).
const RISE = 0.84
// How much bigger the shapes under the picture are than what is painted, each way (pixels): enough that they are never
// seen past its outline as the camera levels off.
const SPARE = 1.6

const facesOf = ({ chipped = 0, salt = 0 }: Lump): readonly Face[] =>
  Array.from({ length: chipped }, (_, k): Face => {
    // (Evenly over its top half, by the golden angle, each knocked a little off that.)
    const y = 1 - ((k + 0.5) / chipped) * 1.02
    const turn = k * 2.39996 + tiledChance(k, 1, salt) * 0.9 + salt
    const flat = Math.sqrt(Math.max(0, 1 - y * y))
    return [Math.cos(turn) * flat, y, Math.sin(turn) * flat, 0.7 + tiledChance(k, 2, salt) * 0.2]
  })

// What is seen of a lump down the line of sight that meets the ground at `x`, `z`.
function sight(lump: Lump, faces: readonly Face[], x: number, z: number): Seen | undefined {
  const { at, size, turn = 0, least } = lump
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2]
  // (Along the line by how high it is, in the lump's own terms, where it is a ball 1 across each way: `a` + `b` y.)
  const [dx, dz] = [x - at[0], z - at[2]]
  const a = [(dx * cos + dz * sin) / hx, -at[1] / hy, (dz * cos - dx * sin) / hz]
  const b = [(RISE * sin) / hx, 1 / hy, (RISE * cos) / hz]
  const [bb, ab, aa] = [b[0] * b[0] + b[1] * b[1] + b[2] * b[2], a[0] * b[0] + a[1] * b[1] + a[2] * b[2], a[0] * a[0] + a[1] * a[1] + a[2] * a[2] - 1]
  const under = ab * ab - bb * aa
  if (under <= 0) return undefined
  let high = (-ab + Math.sqrt(under)) / bb
  let low = (-ab - Math.sqrt(under)) / bb
  let face = -1
  for (const [k, [fx, fy, fz, out]] of faces.entries()) {
    const toward = fx * b[0] + fy * b[1] + fz * b[2]
    const y = (out - (fx * a[0] + fy * a[1] + fz * a[2])) / toward
    if (toward > 0 && y < high) [high, face] = [y, k]
    else if (toward < 0 && y > low) low = y
  }
  if (high <= low || high < 0) return undefined
  const seenAt = z + high * RISE
  if (least && high < least(x, seenAt)) return undefined
  const [lx, ly, lz] = face < 0 ? [a[0] + b[0] * high, a[1] + b[1] * high, a[2] + b[2] * high] : faces[face]
  const [nx, ny, nz] = [lx / hx, ly / hy, lz / hz]
  const long = Math.hypot(nx, ny, nz)
  return { lump, face, x, y: high, z: seenAt, nx: (nx * cos - nz * sin) / long, ny: ny / long, nz: (nx * sin + nz * cos) / long }
}

// Whether a lump is in the way, looking from a spot along a line.
function blocks({ at, size, turn = 0 }: Lump, faces: readonly Face[], from: Vector, along: Vector): boolean {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const own = ([x, y, z]: Vector): Vector => [((x * cos + z * sin) * 2) / size[0], (y * 2) / size[1], ((z * cos - x * sin) * 2) / size[2]]
  const [a, b] = [own([from[0] - at[0], from[1] - at[1], from[2] - at[2]]), own(along)]
  const dot = (p: Vector, q: readonly number[]): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
  const [bb, ab] = [dot(b, b), dot(a, b)]
  const under = ab * ab - bb * (dot(a, a) - 1)
  if (under <= 0) return false
  let [near, far] = [(-ab - Math.sqrt(under)) / bb, (-ab + Math.sqrt(under)) / bb]
  for (const face of faces) {
    const [toward, left] = [dot(b, face), face[3] - dot(a, face)]
    if (toward > 0) far = Math.min(far, left / toward)
    else if (toward < 0) near = Math.max(near, left / toward)
    else if (left < 0) return false
  }
  return far > Math.max(near, 0.02)
}
// Where the light comes from: high in the north west.
const LIGHT: Vector = [-0.5, 0.74, -0.45]
// The sky, in a few looks up at it.
const SKY = Array.from({ length: 16 }, (_, k): Vector => {
  const [up, turn] = [0.12 + (0.86 * (k + 0.5)) / 16, k * 2.39996]
  const flat = Math.sqrt(1 - up * up)
  return [Math.cos(turn) * flat, up, Math.sin(turn) * flat]
})
// How light it is at a spot of a heap, from 0 to 1: by how squarely it faces the light, unless another lump is in the way
// of it, and by how much of the sky it sees past the others and the ground.
export function lightIn(lumps: readonly Lump[]): (seen: Seen) => number {
  const faces = lumps.map(facesOf)
  return ({ x, y, z, nx, ny, nz }) => {
    const from: Vector = [x + nx * 0.03, y + ny * 0.03, z + nz * 0.03]
    const open = (along: Vector): boolean => !lumps.some((lump, k) => blocks(lump, faces[k], from, along))
    const facing = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2])
    let [seen, all] = [0, 0]
    for (const way of SKY) {
      const much = nx * way[0] + ny * way[1] + nz * way[2]
      all += Math.abs(much)
      if (much > 0 && open(way)) seen += much
    }
    return (open(LIGHT) ? 0.68 * facing : 0) + (0.32 * seen) / all
  }
}

const balls = new Map<number, THREE.BufferGeometry>()
function ball(detail: number): THREE.BufferGeometry {
  let made = balls.get(detail)
  if (!made) balls.set(detail, (made = new THREE.IcosahedronGeometry(1, detail)))
  return made
}
// A lump smaller than this (tiles) has fewer sides under its picture.
const SMALL = 0.3
const UP: Vector = [0, 1, 0]

// A heap of lumps, painted.
export function heaped(lumps: readonly Lump[], paint: Paint): PaintedModel {
  const reach = lumps.map(({ at, size }) => ({ at, out: Math.max(size[0], size[2]) / 2, up: size[1] / 2 }))
  const left = Math.floor(Math.min(...reach.map(({ at, out }) => at[0] - out)) * TILE) - 2
  const right = Math.ceil(Math.max(...reach.map(({ at, out }) => at[0] + out)) * TILE) + 2
  const top = Math.floor(Math.min(...reach.map(({ at, out, up }) => at[2] - out - (at[1] + up) * RISE)) * TILE) - 2
  const bottom = Math.ceil(Math.max(...reach.map(({ at, out }) => at[2] + out)) * TILE) + 2
  const [wide, high] = [right - left, bottom - top]
  const faces = lumps.map(facesOf)
  const seen = Array.from({ length: wide * high }, (_, i) => {
    const [x, z] = [(left + (i % wide) + 0.5) / TILE, (top + Math.floor(i / wide) + 0.5) / TILE]
    let nearest: Seen | undefined
    lumps.forEach((lump, k) => {
      const found = sight(lump, faces[k], x, z)
      if (found && (!nearest || found.y > nearest.y)) nearest = found
    })
    return nearest
  })
  const show = drawnOnce(wide, high, (on) => {
    // (Its rim is left clear, which is what goes on past it.)
    for (let y = 1; y < high - 1; y++) {
      for (let x = 1; x < wide - 1; x++) {
        const here = seen[y * wide + x]
        const color = here && paint(here, (dx, dy) => seen[(y + dy) * wide + x + dx], left + x, top + y)
        if (color) on.set(x, y, color)
      }
    }
  })
  const made = new PaintedModel()
  const corners = [0, 1, 2].map(() => new THREE.Vector3())
  for (const { at, size, turn = 0 } of lumps) {
    const position = ball(Math.max(...size) < SMALL ? 0 : 1).getAttribute('position')
    const spare = (SPARE / TILE) * 2
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    for (let i = 0; i < position.count; i += 3) {
      const placed = corners.map((corner, k): Vector => {
        corner.fromBufferAttribute(position, i + k)
        const [x, z] = [(corner.x * (size[0] + spare)) / 2, (corner.z * (size[2] + spare)) / 2]
        return [at[0] + x * cos - z * sin, at[1] + (corner.y * (size[1] + spare)) / 2, at[2] + x * sin + z * cos]
      })
      if (placed.every(([, y]) => y <= 0)) continue
      const pixels = placed.map(([x, y, z]) => [x * TILE - left, (z - y * RISE) * TILE - top] as const)
      made.triangle([placed[0], placed[1], placed[2]], [pixels[0], pixels[1], pixels[2]], { show }, UP)
    }
  }
  return made
}
