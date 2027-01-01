import * as THREE from 'three'
import { PIXELS_PER_TILE_3D as TILE } from './ground-textures.ts'
import { paintedPart } from './paint-over.ts'
import { drawnOnce, PaintedModel, partOf, type Fill, type Painting } from './painted.ts'

// Round things: simple smooth shapes (a lump, a turned post, a hoop), a few flat sides each, with a picture in the
// ground's size of pixel painted all over them, so what is round has a round outline and a blotched, painted face (a
// hen's feathers, a barrel's staves, a statue's folds).

// Which way a bit of a round thing's face mostly looks.
export type Facing = 'top' | 'south' | 'north' | 'east' | 'west'
type Vector = readonly [number, number, number]
type Spot = { x: number; y: number; z: number }
type Fineness = { fine?: number }

// What has gaps in it (a hood open at the front) shows its insides through them, this dark.
const INSIDE = 0x6a6a72
// A lump smaller than this (tiles) has fewer sides.
const SMALL = 0.3
const lumps = new Map<number, THREE.BufferGeometry>()
function lumpShape(detail: number): THREE.BufferGeometry {
  let made = lumps.get(detail)
  if (!made) lumps.set(detail, (made = new THREE.IcosahedronGeometry(1, detail)))
  return made
}

// Something round made of rounded lumps run together (a bird's body, its head, its tail), as a part of a model that is
// painted over: each lump by its middle and its size (tiles). `color`: a pixel's colour (0 for a gap), by which lump it
// is of, which way it faces, where on that lump (-1 to 1 each way from its middle), and which pixel of them all it is
// (`z` 0 along the middle, `y` 0 the lowest).
export function rounded(
  parts: ReadonlyArray<readonly [at: Vector, size: Vector]>,
  color: (lump: number, face: Facing, on: Spot, pixel: Spot) => number,
  { fine = 2 }: Fineness = {},
): THREE.Object3D {
  return paintedPart(lumped(new PaintedModel(), parts, color, { fine }))
}

export function lumped(
  made: PaintedModel,
  parts: ReadonlyArray<readonly [at: Vector, size: Vector]>,
  color: (lump: number, face: Facing, on: Spot, pixel: Spot) => number,
  { fine = 1 }: Fineness = {},
): PaintedModel {
  const each = TILE * fine
  const least = [0, 1].map((k) => Math.min(...parts.map(([at, size]) => at[k] - size[k] / 2)))
  parts.forEach(([at, size], k) => {
    const many = size.map((long) => Math.max(1, Math.ceil(long * each - 1e-6)))
    let gaps = false
    // One side of it, as it is seen from there: `spot` gives where a pixel is, from -1 to 1 each way across the picture.
    const side = (face: Facing, wide: number, high: number, spot: (u: number, v: number) => Spot): Painting =>
      drawnOnce(wide, high, (on) => {
        for (let py = 0; py < high; py++) {
          for (let px = 0; px < wide; px++) {
            let [u, v] = [((px + 0.5) / wide) * 2 - 1, ((py + 0.5) / high) * 2 - 1]
            // (Past its rim: as at the rim, for the flat sides that reach a little into the corners.)
            const far = Math.hypot(u, v)
            if (far > 1) [u, v] = [u / far, v / far]
            const own = spot(u, v)
            const shown = color(k, face, own, {
              x: Math.floor((at[0] + (own.x * size[0]) / 2 - least[0]) * each),
              y: Math.max(0, Math.floor((at[1] + (own.y * size[1]) / 2 - least[1]) * each)),
              z: Math.round((at[2] + (own.z * size[2]) / 2) * each),
            })
            if (shown) on.set(px, py, shown)
            else gaps = true
          }
        }
      })
    const out = (u: number, v: number): number => Math.sqrt(Math.max(0, 1 - u * u - v * v))
    const sides: Record<Facing, Painting> = {
      top: side('top', many[0], many[2], (u, v) => ({ x: u, y: out(u, v), z: v })),
      south: side('south', many[0], many[1], (u, v) => ({ x: u, y: -v, z: out(u, v) })),
      north: side('north', many[0], many[1], (u, v) => ({ x: u, y: -v, z: -out(u, v) })),
      east: side('east', many[2], many[1], (u, v) => ({ x: out(u, v), y: -v, z: u })),
      west: side('west', many[2], many[1], (u, v) => ({ x: -out(u, v), y: -v, z: u })),
    }
    const position = lumpShape(Math.max(...size) < SMALL ? 1 : 2).getAttribute('position')
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    const middle = new THREE.Vector3()
    for (let i = 0; i < position.count; i += 3) {
      middle.set(0, 0, 0)
      corners.forEach((corner, n) => middle.add(corner.fromBufferAttribute(position, i + n)))
      const [nx, ny, nz] = [middle.x / size[0], middle.y / size[1], middle.z / size[2]]
      const [ax, ay, az] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)]
      const face: Facing = ay >= ax && ay >= az ? 'top' : az >= ax ? (nz > 0 ? 'south' : 'north') : nx > 0 ? 'east' : 'west'
      const show = sides[face]
      const [a, b, c] = corners.map(({ x, y, z }): readonly [Vector, readonly [number, number]] => {
        const [u, v] = face === 'top' ? [x, z] : face === 'south' || face === 'north' ? [x, -y] : [z, -y]
        return [
          [at[0] + (x * size[0]) / 2, at[1] + (y * size[1]) / 2, at[2] + (z * size[2]) / 2],
          [((u + 1) / 2) * show.width, ((v + 1) / 2) * show.height],
        ]
      })
      made.triangle([a[0], b[0], c[0]], [a[1], b[1], c[1]], { show })
      if (gaps) made.triangle([c[0], b[0], a[0]], [c[1], b[1], a[1]], { show, tint: INSIDE })
    }
    if (gaps) made.gappy = true
  })
  return made
}

// Something long and round lying on the ground (a worm), smooth all along: through these points (tiles, across the
// ground), `thick` at each share of the way along it. `color`: a pixel's colour, by how far along it is and how high up its
// side (-1 to 1), and which pixel it is along it. `fine`: as Fill's.
export function crawling(
  made: PaintedModel,
  points: ReadonlyArray<readonly [x: number, z: number]>,
  thick: (along: number) => number,
  color: (along: number, up: number, pixel: number) => number,
  { fine = 1, sides = 8 }: Fineness & { sides?: number } = {},
): PaintedModel {
  const [each, last] = [TILE * fine, points.length - 1]
  const long = points.slice(1).reduce((sum, [x, z], k) => sum + Math.hypot(x - points[k][0], z - points[k][1]), 0)
  const most = Math.max(...points.map((_, k) => thick(k / last)))
  const [wide, high] = [Math.max(2, Math.round(long * each)), Math.max(4, Math.round(most * Math.PI * each))]
  const show = drawnOnce(wide, high, (on) => {
    for (let py = 0; py < high; py++)
      for (let px = 0; px < wide; px++) on.set(px, py, color((px + 0.5) / wide, Math.sin(((py + 0.5) / high) * Math.PI * 2), px))
  })
  const at = (k: number, side: number): Vector => {
    const [from, to] = [points[Math.max(0, k - 1)], points[Math.min(last, k + 1)]]
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]]
    const [half, turn] = [thick(k / last) / 2, (side / sides) * Math.PI * 2]
    const out = (Math.cos(turn) * half) / Math.hypot(dx, dz)
    return [points[k][0] - dz * out, most / 2 + Math.sin(turn) * half - (most / 2 - half) * 0.6, points[k][1] + dx * out]
  }
  // (Shut at both ends.)
  for (const k of [0, last]) {
    const [x, z] = points[k]
    const end = [k === 0 ? 0.5 : wide - 0.5, 0.5] as const
    for (let side = 0; side < sides; side++) {
      const rim = [at(k, side), at(k, side + 1)] as const
      made.triangle([[x, (rim[0][1] + at(k, side + sides / 2)[1]) / 2, z], rim[k === 0 ? 1 : 0], rim[k === 0 ? 0 : 1]], [end, end, end], { show })
    }
  }
  for (let k = 0; k < last; k++) {
    for (let side = 0; side < sides; side++) {
      const pixel = (along: number, round: number): readonly [number, number] => [(along / last) * wide, (round / sides) * high]
      const [a, b, c, d] = [at(k, side), at(k + 1, side), at(k + 1, side + 1), at(k, side + 1)]
      const [pa, pb, pc, pd] = [pixel(k, side), pixel(k + 1, side), pixel(k + 1, side + 1), pixel(k, side + 1)]
      made.triangle([d, c, b], [pd, pc, pb], { show })
      made.triangle([d, b, a], [pd, pb, pa], { show })
    }
  }
  return made
}

// How far off a straight line (tiles) a turned thing's outline may go before it bends there.
const BEND = 0.006

// Something round about its upright (a robe, a sheaf, a cactus), the middle of its foot at `at`: how far out it goes
// (tiles) at each height up it (0 at its foot, 1 its top). `color`: a pixel's colour (0 for a gap), by which way it
// faces, how high up it is, which way round (0 to 1, from +x), and which pixel it is, from its middle. `inside`: it
// is open at its top, its insides showing in this tint.
export function column(
  at: Vector,
  high: number,
  radius: (up: number) => number,
  color: (face: Facing, up: number, round: number, pixel: Spot) => number,
  { fine = 2, sides, inside }: Fineness & { sides?: number; inside?: THREE.ColorRepresentation } = {},
): THREE.Object3D {
  return paintedPart(lathed(new PaintedModel(), at, high, radius, color, { fine, sides, inside }))
}

export function lathed(
  made: PaintedModel,
  at: Vector,
  high: number,
  radius: (up: number) => number,
  color: (face: Facing, up: number, round: number, pixel: Spot) => number,
  { fine = 1, sides, inside }: Fineness & { sides?: number; inside?: THREE.ColorRepresentation } = {},
): PaintedModel {
  const each = TILE * fine
  const rows = Math.max(1, Math.round(high * each))
  const out = Array.from({ length: rows + 1 }, (_, y) => Math.max(0.001, radius(y / rows)))
  const widest = Math.max(...out)
  const round = Math.max(6, Math.round(widest * Math.PI * 2 * each))
  const flats = sides ?? (widest * TILE < 2.5 ? 8 : 12)
  const show = drawnOnce(round, rows, (on) => {
    for (let py = 0; py < rows; py++) {
      const y = rows - 1 - py
      const far = ((out[y] + out[y + 1]) / 2) * each
      for (let px = 0; px < round; px++) {
        const turn = 1 - (px + 0.5) / round
        const [x, z] = [Math.cos(turn * Math.PI * 2) * far, Math.sin(turn * Math.PI * 2) * far]
        const face: Facing = Math.abs(z) >= Math.abs(x) ? (z > 0 ? 'south' : 'north') : x > 0 ? 'east' : 'west'
        const shown = color(face, (y + 0.5) / rows, turn, { x: Math.round(x), y, z: Math.round(z) })
        if (shown) on.set(px, py, shown)
        else made.gappy = true
      }
    }
  })
  // Its outline in as few rings as it bends in.
  const straight = (from: number, to: number): boolean => {
    for (let y = from + 1; y < to; y++) if (Math.abs(out[from] + ((out[to] - out[from]) * (y - from)) / (to - from) - out[y]) > BEND) return false
    return true
  }
  for (let from = 0; from < rows;) {
    let to = from + 1
    while (to < rows && straight(from, to + 1)) to++
    const fill: Fill = { show: partOf(show, 0, rows - to, round, to - from), fit: 'down', fine }
    const ends = [
      [(to / rows) * high, out[to] * 2],
      [(from / rows) * high, out[from] * 2],
    ] as const
    made.ring(at, ends[0], ends[1], round / fine, fill, { sides: flats })
    if (inside !== undefined || made.gappy) made.ring(at, ends[0], ends[1], round / fine, { ...fill, tint: inside ?? INSIDE }, { sides: flats, inside: true })
    from = to
  }
  // Its top, if it has any.
  const across = Math.round(out[rows] * 2 * each)
  if (across >= 2 && inside === undefined) {
    const top = drawnOnce(across, across, (on) => {
      const middle = (across - 1) / 2
      for (let py = 0; py < across; py++) {
        for (let px = 0; px < across; px++) {
          const [x, z] = [px - middle, py - middle]
          const shown = color('top', 1, (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1, { x: Math.round(x), y: rows - 1, z: Math.round(z) })
          if (shown) on.set(px, py, shown)
        }
      }
    })
    made.disc([at[0], at[1] + high, at[2]], out[rows] * 2, { show: top }, flats)
  }
  return made
}

// A hoop round something round, standing out from it: from `foot` up, `deep` of it (tiles), `across` at its foot and at
// its top on its outside, and so far in from there (`thick`), lit along its upper edge.
export function hoop(
  made: PaintedModel,
  at: Vector,
  foot: number,
  deep: number,
  across: readonly [foot: number, top: number],
  thick: number,
  fill: Fill,
  sides = 12,
): void {
  const round = Math.round(Math.PI * Math.max(...across) * TILE)
  made.ring(at, [foot + deep, across[1]], [foot, across[0]], round, fill, { sides, lit: true })
  made.ring(at, [foot + deep, across[1] - 2 * thick], [foot + deep, across[1]], round, { ...fill, from: [3, 7] }, { sides })
}
