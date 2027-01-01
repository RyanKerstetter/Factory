import * as THREE from 'three'
import { CANNON_MOUNTS, HULLS, SUB, tiledChance, type BoatKind, type SailPart } from '@factory/shared'
import { mottled, plank, RAMPS, tone, type Ramp } from '../brushes.ts'
import type { SailsView } from '../frame.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { paintOver } from '../paint-over.ts'
import { paintedMesh, paintedSurface, painting, PaintedModel, type Painting } from '../painted.ts'
import { BARK, LOG_END, ROPE } from '../stuffs.ts'
import { bothSides, box, cylinder, geometry, group, PALETTE, PALM_WOOD, part, vary } from './parts.ts'

// The boats (see boats.ts), each its middle at the model's and its bow along +x, floating with its deck at the ground's
// level, so whoever stands on it stands as on land. Built of plain parts and painted over (see paint-over.ts), all but
// the sails, which have pictures of their own.

export function boatModel(kind: BoatKind): THREE.Group {
  return paintOver(kind === 'raft' ? raft() : sailboat())
}

// Where a rope on a boat is tied: how far towards its bow, and how high (tiles).
export const ROPE_AT: Readonly<Record<BoatKind, { x: number; height: number }>> = {
  raft: { x: 0, height: 0.4 },
  sailboat: { x: 0.4, height: 0.5 },
}

const PX = 1 / TILE
// The tops of its logs, hewn flat, one under another: each lit along its north edge and dark along its south, where it
// rounds off down to the next, with streaks of bark left on it, and lashings over them all at both ends.
const LOGS = 6
const LOG = 4
const RAFT = LOGS * LOG
const LASHINGS = [3, RAFT - 5]
const logTops = painting(RAFT, RAFT, (on) => {
  const { oak, bark, rope } = RAMPS
  for (let k = 0; k < LOGS; k++) {
    plank(on, 0, k * LOG, RAFT, LOG, oak, 1501 + k * 3, { base: 4 + (k % 3 === 1 ? 1 : 0) - (k % 3 === 2 ? 1 : 0), lit: [true, true] })
    for (let x = 0; x < RAFT; x++) on.set(x, k * LOG + LOG - 1, tone(bark, 1))
    for (let c = 0; c < 2; c++) {
      const [x, long] = [6 + Math.floor(tiledChance(k, c, 1521) * 10), 3 + Math.floor(tiledChance(k, c, 1522) * 4)]
      on.fill(x, k * LOG + 1 + c, long, 1, tone(bark, 3))
    }
  }
  for (const x of LASHINGS)
    for (let y = 0; y < RAFT; y++) {
      const dip = y % LOG === LOG - 1
      on.set(x, y, tone(rope, dip ? 2 : (y & 1) + 5))
      on.set(x + 1, y, tone(rope, dip ? 1 : 4 - (y & 1)))
      if (!dip) on.set(x + 2, y, tone(bark, 2))
    }
})
// A raft, after its icon (icons/entities/raft.png), 1.5 tiles a side, its middle at the model's, floating with its deck
// just over the ground's level (so whoever stands on it stands as on land) and its logs half under the water: logs side
// by side along x, hewn flat on top so they lie flush with one another, all cut to one length, and lashed together with
// rope at both ends over two beams across under them.
function raft(): THREE.Group {
  const made = new PaintedModel()
  const size = RAFT * PX
  const half = size / 2
  const top = 0.03
  made.quad(
    [
      [-half, top, -half],
      [half, top, -half],
      [half, top, half],
      [-half, top, half],
    ],
    RAFT,
    RAFT,
    { show: logTops, fit: true },
  )
  for (let k = 0; k < LOGS; k++) {
    const z = -half + (k + 0.5) * LOG * PX
    made.stick([-half, -0.1, z], [half, -0.1, z], LOG * PX, { ...BARK, from: [k * 9, k * 4] }, LOG_END, 8)
    // (Between the flat of its top and its round.)
    made.box([0, top - 0.05, z], [size, 0.1, LOG * PX - 0.004], { south: BARK, east: LOG_END, west: LOG_END, north: BARK }, { edges: false })
  }
  for (const x of LASHINGS) {
    const at = (x + 1) * PX - half
    made.box([at, -0.17, 0], [2 * PX, 0.08, size * 0.96], BARK)
    // (The rope over each end of the raft, and a knot where it is made fast.)
    for (const side of [-1, 1]) made.box([at, -0.05, side * (half + 0.012)], [2 * PX, 0.17, 0.03], ROPE)
    made.box([at, top + 0.02, half - 1.5 * PX], [2.6 * PX, 0.05, 2 * PX], ROPE)
  }
  // A short stick standing up from its middle, for a rope (RAFT_POST tall), with a groove cut round its top.
  made.stick([0, 0, 0], [0, RAFT_POST, 0], 1.4 * PX, { show: BARK.show, from: [4, 4] }, LOG_END)
  made.stick([0, RAFT_POST - 0.09, 0], [0, RAFT_POST - 0.03, 0], 1.7 * PX, ROPE)
  return group(made.mesh())
}
const RAFT_POST = 0.42

// ---- the sailboat

// Its colours, after its icon (icons/entities/sailboat.png): an orange hull, brown under it and dark blue below the
// water, a dark red mast, and cream sails with tan edges, the one at the bow shaded blue.
const HULL = { orange: 0xc4622b, brown: 0x7c3a26, blue: 0x1e2a4d, rim: 0x8a4526 }
const SPAR = 0x5c2029
const BRONZE = 0xb9793a

// Its hull, from the stern to the bow (tiles): how high its sides stand over the deck, how thick they are, and how low
// they are cut where a cannon could stand (see CANNON_MOUNTS).
const LONG = HULLS.sailboat.half.x / SUB
const WIDE = HULLS.sailboat.half.y / SUB
const SIDE = 0.18
const THICK = 0.09
const PORT = { low: 0.05, half: 0.2 }
const MOUNT_X = CANNON_MOUNTS[0].x / SUB
const MAST_X = 0.4
const MAST_TOP = 3.1
const BOOM_HEIGHT = 1.2
const BOOM_LONG = 1.75
// The tiller: how long it is from the rudder it turns, how high, and how far round it goes with the rudder hard over.
const TILLER_LONG = 0.85
const TILLER_HEIGHT = 0.26
const TILLER_TURN = 0.9
// The jib goes up with the last of the main sail, from this much of it.
const JIB_FROM = 0.5
// Where the rope that hauls the boom in comes down to the deck.
const SHEET_FOOT = new THREE.Vector3(-1.1, 0.06, 0)

// Where what is worked by hand on a sailboat is (each point tiles towards its bow, up, and to its right), with that part
// set to `value` (see SailPart): along what it can be taken hold of (`line`), and the point that goes with the hand
// (`grip`): the ends of the tiller and the boom, and how far up the mast the sail is.
type OnBoat = readonly [number, number, number]
export function sailHandle(part: SailPart, value: number): { line: readonly [OnBoat, OnBoat]; grip: OnBoat } {
  if (part === 'halyard')
    return {
      line: [
        [MAST_X, 0.1, 0],
        [MAST_X, MAST_TOP, 0],
      ],
      grip: [MAST_X, 0.3 + value * (MAST_TOP - 0.6), 0],
    }
  if (part === 'boom') {
    const grip: OnBoat = [MAST_X - Math.cos(value) * BOOM_LONG, BOOM_HEIGHT, Math.sin(value) * BOOM_LONG]
    return { line: [[MAST_X, BOOM_HEIGHT, 0], grip], grip }
  }
  const turned = value * TILLER_TURN
  const grip: OnBoat = [-LONG + Math.cos(turned) * TILLER_LONG, TILLER_HEIGHT, -Math.sin(turned) * TILLER_LONG]
  return { line: [[-LONG, TILLER_HEIGHT, 0], grip], grip }
}

// Half its width at `x` along it: square across at the stern, widest a little behind the middle, to a point at the bow.
function hullWidth(x: number): number {
  const along = Math.max(0, Math.min(1, (x + LONG) / (LONG * 2)))
  if (along <= 0.42) return WIDE * (0.74 + 0.26 * Math.sin((along / 0.42) * (Math.PI / 2)))
  return Math.max(0.02, WIDE * Math.pow(Math.max(0, 1 - Math.pow((along - 0.42) / 0.58, 2.1)), 0.85))
}

// The parts the view moves are named: the `boom` (turned about the mast, the `main` sail on it), the `jib` at the bow,
// the `rudder` and the `pennant` at the top of the mast. Both sails are made bellied out over the boat's right side:
// their z is scaled to fill, flatten or turn them over to the other.
function sailboat(): THREE.Group {
  const made = group()
  for (const [color, shape] of (hullShapes ??= hull())) {
    const side = new THREE.Mesh(shape, bothSides(color))
    side.castShadow = true
    side.receiveShadow = true
    made.add(side)
  }
  // The spar out over the bow.
  made.add(part(cylinder(6), SPAR, [LONG + 0.06, 0.22, 0], [0.07, 0.66, 0.07], [0, 0, Math.PI / 2 - 0.12]))
  // A cannon's place on each side: a heavy block on the deck with a bronze ring to turn on, at the gap in the side.
  for (const mount of CANNON_MOUNTS) {
    const x = mount.x / SUB
    const z = mount.y / SUB
    made.add(part(box(), PALM_WOOD.legDark, [x, 0.035, z], [0.34, 0.06, 0.26]))
    made.add(part(cylinder(12), BRONZE, [x, 0.07, z], [0.22, 0.02, 0.22]))
    made.add(part(cylinder(10), PALM_WOOD.legDark, [x, 0.074, z], [0.13, 0.02, 0.13]))
  }
  // The mast, a rope wound round its foot.
  made.add(part(cylinder(8), SPAR, [MAST_X, MAST_TOP / 2, 0], [0.12, MAST_TOP, 0.12]))
  for (const y of [0.46, 0.5, 0.54]) made.add(part(cylinder(8), PALETTE.rope, [MAST_X, y, 0], [0.16, 0.035, 0.16]))
  // The halyard down the mast, made fast at its foot; and the rope that hauls the boom in, its foot on the deck.
  made.add(part(cylinder(5), PALETTE.rope, [MAST_X - 0.085, MAST_TOP / 2 + 0.2, 0.03], [0.03, MAST_TOP - 0.5, 0.03]))
  made.add(part(box(), PALM_WOOD.legDark, [SHEET_FOOT.x, 0.03, 0], [0.12, 0.05, 0.12]))
  const sheet = part(cylinder(5), PALETTE.rope, [0, 0, 0], [0.03, 1, 0.03])
  sheet.name = 'sheet'
  made.add(sheet)

  const boom = group()
  boom.name = 'boom'
  boom.position.set(MAST_X, BOOM_HEIGHT, 0)
  boom.add(part(cylinder(6), SPAR, [-BOOM_LONG / 2, 0, 0], [0.07, BOOM_LONG, 0.07], [0, 0, Math.PI / 2]))
  boom.add(sailOf('main', () => sailCloth([-0.05, 0.03], [-0.05, MAST_TOP - BOOM_HEIGHT - 0.12], [-BOOM_LONG + 0.06, 0.03], 0, 0.34, mainPicture, mainBinding)))
  made.add(boom)

  // The jib, from the spar's end to near the top of the mast, its free corner out to the side.
  made.add(sailOf('jib', () => sailCloth([LONG + 0.3, 0], [MAST_X + 0.08, MAST_TOP - 0.8], [MAST_X + 0.3, 0.42], 0.42, 0.24, jibPicture, jibBinding)))
  made.getObjectByName('jib')!.position.y = 0.3

  const rudder = group(
    part(box(), HULL.brown, [-0.13, -0.08, 0], [0.24, 0.42, 0.05]),
    part(cylinder(6), PALM_WOOD.leg, [TILLER_LONG / 2 - 0.03, TILLER_HEIGHT, 0], [0.06, TILLER_LONG, 0.06], [0, 0, Math.PI / 2]),
    part(cylinder(7), PALM_WOOD.plankLight, [TILLER_LONG - 0.13, TILLER_HEIGHT, 0], [0.1, 0.26, 0.1], [0, 0, Math.PI / 2]),
  )
  rudder.name = 'rudder'
  rudder.position.set(-LONG, 0, 0)
  made.add(rudder)

  const pennant = group(part(box(), 0xd8432f, [-0.2, 0, 0], [0.4, 0.13, 0.015]))
  pennant.name = 'pennant'
  pennant.position.set(MAST_X, MAST_TOP - 0.02, 0)
  made.add(pennant)
  return made
}

// The deck: how wide its boards are, the seam between them, and how high they lie. Then the small foredeck over them:
// where it starts and ends, and how high it is.
const BOARD = { wide: 0.15, seam: 0.012, top: 0.01 }
const FOREDECK = { from: LONG - 0.79, to: LONG - 0.45, top: 0.105 }

// The hull's sides, in bands of colour up from the keel, its rim, its insides, its flat stern and its deck: a shape for
// each colour, made once and shared by every sailboat (as the sails' are).
let hullShapes: Array<[color: number, shape: THREE.BufferGeometry]> | undefined
function hull(): Array<[number, THREE.BufferGeometry]> {
  const stations: Array<{ x: number; top: number }> = []
  const steps = 18
  for (let i = 0; i <= steps; i++) {
    const x = -LONG + (LONG * 2 * i) / steps
    if (Math.abs(x - MOUNT_X) > PORT.half) stations.push({ x, top: SIDE + 0.1 * Math.max(0, x / LONG) ** 2 })
  }
  for (const [x, top] of [
    [MOUNT_X - PORT.half, SIDE],
    [MOUNT_X - PORT.half + 0.001, PORT.low],
    [MOUNT_X + PORT.half - 0.001, PORT.low],
    [MOUNT_X + PORT.half, SIDE],
  ])
    stations.push({ x, top })
  stations.sort((a, b) => a.x - b.x)
  const faces = new Map<number, number[]>()
  type Point = [number, number, number]
  const quad = (color: number, a: Point, b: Point, c: Point, d: Point): void => {
    let list = faces.get(color)
    if (!list) faces.set(color, (list = []))
    list.push(...a, ...b, ...c, ...a, ...c, ...d)
  }
  // Each band: from how high to how high, and how wide it is there (a share of the hull's width at the rim).
  const bands: Array<{ color: number; low: number; high: number | 'top'; in: number; out: number }> = [
    { color: HULL.blue, low: -0.34, high: -0.1, in: 0.55, out: 0.9 },
    { color: HULL.brown, low: -0.1, high: 0.02, in: 0.9, out: 0.97 },
    { color: HULL.orange, low: 0.02, high: 'top', in: 0.97, out: 1 },
  ]
  for (let i = 0; i + 1 < stations.length; i++) {
    const [a, b] = [stations[i], stations[i + 1]]
    const [wa, wb] = [hullWidth(a.x), hullWidth(b.x)]
    const [ia, ib] = [Math.max(0, wa - THICK), Math.max(0, wb - THICK)]
    for (const side of [-1, 1]) {
      for (const band of bands) {
        const high = (top: number): number => (band.high === 'top' ? top : band.high)
        quad(
          band.color,
          [a.x, band.low, side * wa * band.in],
          [b.x, band.low, side * wb * band.in],
          [b.x, high(b.top), side * wb * band.out],
          [a.x, high(a.top), side * wa * band.out],
        )
      }
      quad(HULL.rim, [a.x, a.top, side * wa], [b.x, b.top, side * wb], [b.x, b.top, side * ib], [a.x, a.top, side * ia])
      // (Under the boards, so no water shows between them and the sides.)
      if (side === 1) quad(PALM_WOOD.seam, [a.x, -0.015, -ia], [b.x, -0.015, -ib], [b.x, -0.015, ib], [a.x, -0.015, ia])
      quad(HULL.brown, [a.x, a.top, side * ia], [b.x, b.top, side * ib], [b.x, -0.02, side * ib], [a.x, -0.02, side * ia])
    }
  }
  // The boards, side by side along it, and the foredeck: each cut along the line of the sides, its edge hidden in their
  // thickness.
  const plank = (color: number, height: number, side: number, near: number, far: number, from: number, to: number): void => {
    for (let i = 0; i + 1 < stations.length; i++) {
      const [a, b] = [stations[i].x, stations[i + 1].x]
      const [start, end] = [Math.max(a, from), Math.min(b, to)]
      if (start >= end) continue
      const [wa, wb] = [hullWidth(a) - THICK / 2, hullWidth(b) - THICK / 2]
      const reach = (x: number): number => Math.max(near, Math.min(far, wa + ((wb - wa) * (x - a)) / (b - a)))
      // (Cut again where the side crosses either of its edges.)
      const crossings = [near, far].map((z) => a + ((z - wa) * (b - a)) / (wb - wa)).filter((x) => x > start && x < end)
      const cuts = [start, ...crossings.sort((p, q) => p - q), end]
      for (let n = 0; n + 1 < cuts.length; n++) {
        const [p, q] = [cuts[n], cuts[n + 1]]
        if (reach(p) <= near && reach(q) <= near) continue
        quad(color, [p, height, side * near], [q, height, side * near], [q, height, side * reach(q)], [p, height, side * reach(p)])
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; (i - 0.5) * BOARD.wide < WIDE; i++) {
      const shade = new THREE.Color(PALM_WOOD.plank).multiplyScalar(0.92 + vary(5 + side * i, 3, 7) * 0.14).getHex()
      const near = i === 0 ? 0 : (i - 0.5) * BOARD.wide + BOARD.seam / 2
      plank(shade, BOARD.top, side, near, (i + 0.5) * BOARD.wide - BOARD.seam / 2, -LONG + THICK / 2, LONG)
    }
    plank(PALM_WOOD.plankLight, FOREDECK.top, side, 0, WIDE, FOREDECK.from, FOREDECK.to)
  }
  for (const x of [FOREDECK.from, FOREDECK.to]) {
    const half = hullWidth(x) - THICK / 2
    quad(PALM_WOOD.plankLight, [x, 0, -half], [x, 0, half], [x, FOREDECK.top, half], [x, FOREDECK.top, -half])
  }
  // The stern: across it, outside and in, and the rim along it.
  const w = hullWidth(-LONG)
  for (const band of bands) {
    const high = band.high === 'top' ? SIDE : band.high
    quad(band.color, [-LONG, band.low, -w * band.in], [-LONG, band.low, w * band.in], [-LONG, high, w * band.out], [-LONG, high, -w * band.out])
  }
  const inner = -LONG + THICK
  quad(HULL.rim, [-LONG, SIDE, -w], [-LONG, SIDE, w], [inner, SIDE, w], [inner, SIDE, -w])
  quad(HULL.brown, [inner, SIDE, -w], [inner, SIDE, w], [inner, -0.02, w], [inner, -0.02, -w])
  return [...faces].map(([color, positions]) => {
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    shape.computeVertexNormals()
    return [color, shape]
  })
}

// ---- its sails

// A sail's picture, as it hangs in the boat's upright plane: panels of cloth sewn one over another, a little darker
// towards the seam under each, with patches sewn on it (where, as shares of it across and down).
function sailPicture(wide: number, high: number, patches: ReadonlyArray<readonly [number, number]>, salt: number): Painting {
  return painting(wide, high, (on) => {
    const { cloth } = RAMPS
    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        const row = y % 6
        const fold = mottled(x * 2 + salt, y + ((x >> 2) % 3))
        on.set(x, y, tone(cloth, 5 + (row === 0 ? 1 : row === 4 ? -1 : 0) + fold - (row === 5 ? 2 : 0)))
        if (row === 5 && x % 3 === 1) on.set(x, y, tone(cloth, 1))
      }
    }
    for (const [x, y] of patches) {
      const [px, py] = [Math.floor(x * wide), Math.floor(y * high)]
      on.fill(px, py, 4, 3, tone(cloth, 6))
      on.stamp(px - 1, py - 1, ['s.s.s.', '......', 's....s', '......', '.s.s.s'], { s: tone(cloth, 1) })
    }
  })
}
const mainPicture = sailPicture(
  28,
  29,
  [
    [0.55, 0.72],
    [0.3, 0.88],
  ],
  1471,
)
const jibPicture = sailPicture(12, 31, [], 1481)
const binding = (colors: Ramp): Painting => painting(8, 2, (on) => plank(on, 0, 0, 8, 2, colors, 1491, { base: 5, lit: [true, false] }))
const [mainBinding, jibBinding] = [binding(RAMPS.pale), binding(RAMPS.sky)]

// How many strips a sail is cut into each way, and how wide its bound edges are (a share of it).
const CUTS = 8
const BOUND = 0.07

// A three-cornered sail in the boat's upright plane (each corner [x, y]): its foot at the mast or stay (`tack`), its
// `head`, and its free corner (`clew`), pulled `out` to the side; bellied out `belly` at its fullest; showing `picture`,
// its edges by the mast and along the foot bound with `bound`. Seen from both sides.
function sailCloth(
  tack: [number, number],
  head: [number, number],
  clew: [number, number],
  out: number,
  belly: number,
  picture: Painting,
  bound: Painting,
): THREE.BufferGeometry {
  const made = new PaintedModel()
  const left = Math.min(tack[0], head[0], clew[0])
  const top = Math.max(tack[1], head[1], clew[1])
  // A point by its shares of the head and the free corner (the rest the foot's).
  type Point = readonly [number, number, number]
  const point = (h: number, c: number, lift = 0): Point => {
    const k = Math.max(0, 1 - h - c)
    const bulge = belly * 27 * h * c * k + belly * 1.6 * h * c
    return [tack[0] * k + head[0] * h + clew[0] * c, tack[1] * k + head[1] * h + clew[1] * c, bulge + out * c + lift]
  }
  const pixel = ([x, y]: Point): readonly [number, number] => [(x - left) * TILE, (top - y) * TILE]
  const both = (
    a: Point,
    b: Point,
    c: Point,
    pixels: readonly [readonly [number, number], readonly [number, number], readonly [number, number]],
    show: Painting,
  ): void => {
    made.triangle([a, b, c], pixels, { show })
    made.triangle([c, b, a], [pixels[2], pixels[1], pixels[0]], { show })
  }
  for (let i = 0; i < CUTS; i++) {
    for (let j = 0; j < CUTS - i; j++) {
      const at = (a: number, b: number): Point => point((i + a) / CUTS, (j + b) / CUTS)
      for (const [a, b, c] of [[at(0, 0), at(1, 0), at(0, 1)], ...(j < CUTS - i - 1 ? [[at(1, 0), at(1, 1), at(0, 1)]] : [])])
        both(a, b, c, [pixel(a), pixel(b), pixel(c)], picture)
    }
  }
  // The binding, on both sides of the cloth.
  for (const lift of [0.006, -0.006]) {
    for (let i = 0; i < CUTS; i++) {
      const [from, to] = [i / CUTS, (i + 1) / CUTS]
      const inner = (n: number): number => Math.min(BOUND, 1 - n)
      for (const edge of [
        [point(from, 0, lift), point(to, 0, lift), point(to, inner(to), lift), point(from, inner(from), lift)],
        [point(0, from, lift), point(0, to, lift), point(inner(to), to, lift), point(inner(from), from, lift)],
      ]) {
        const [a, b, c, d] = edge
        both(
          a,
          b,
          c,
          [
            [0, 0],
            [8, 0],
            [8, 2],
          ],
          bound,
        )
        both(
          a,
          c,
          d,
          [
            [0, 0],
            [8, 2],
            [0, 2],
          ],
          bound,
        )
      }
    }
  }
  const shape = made.geometry()
  // (Shared by every sailboat, not one boat's to let go of.)
  shape.userData.baked = false
  return shape
}

function sailOf(name: string, shape: () => THREE.BufferGeometry): THREE.Mesh {
  const mesh = paintedMesh(geometry(`sailboat ${name}`, shape))
  mesh.name = name
  return mesh
}

// Sets a sailboat's sails, rudder and pennant as they are now (`now`, ms, for what flaps).
export function trimSails(boat: THREE.Object3D, sails: SailsView, now: number): void {
  const find = (name: string): THREE.Object3D => boat.getObjectByName(name)!
  // It bellies out to the side the wind blows to, the fuller the better it pulls; flapping, it shakes from side to side.
  const side = Math.sign(sails.stream || sails.boom) || 1
  const flap = (Math.sin(now * 0.021) * 0.5 + Math.sin(now * 0.034) * 0.25) * sails.flapping
  const belly = side * sails.full * sails.full + flap
  const boom = find('boom')
  boom.rotation.y = sails.boom + (sails.set > 0 ? flap * 0.12 : 0)
  // The rope from the boom's end down to the deck.
  const [along, up, right] = sailHandle('boom', boom.rotation.y).grip
  boomEnd.set(along, up, right)
  const sheet = find('sheet')
  sheet.position.copy(boomEnd).add(SHEET_FOOT).multiplyScalar(0.5)
  sheet.scale.y = boomEnd.distanceTo(SHEET_FOOT)
  sheet.quaternion.setFromUnitVectors(UP, boomEnd.sub(SHEET_FOOT).normalize())
  const main = find('main')
  main.visible = sails.set > 0.02
  main.scale.set(1, Math.max(0.02, sails.set), belly || 0.01)
  const jib = find('jib')
  const raised = Math.max(0, (sails.set - JIB_FROM) / (1 - JIB_FROM))
  jib.visible = raised > 0.02
  jib.scale.set(1, Math.max(0.02, raised), belly || 0.01)
  for (const cloth of [main, jib] as THREE.Mesh[]) {
    cloth.material = paintedSurface(sails.seeThrough ? { opacity: SEE_THROUGH } : {})
  }
  find('rudder').rotation.y = sails.rudder * TILLER_TURN
  find('pennant').rotation.y = sails.stream + Math.sin(now * 0.012) * 0.15
}
const SEE_THROUGH = 0.6
const UP = new THREE.Vector3(0, 1, 0)
const boomEnd = new THREE.Vector3()

// A sailboat with its sails down (one about to be put on the water).
export function furlSails(boat: THREE.Object3D): void {
  for (const name of ['main', 'jib', 'sheet']) {
    const sail = boat.getObjectByName(name)
    if (sail) sail.visible = false
  }
}
