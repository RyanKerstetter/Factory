import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { mottled, RAMPS, tone, type Canvas, type Ramp } from '../brushes.ts'
import { WALL_HEIGHT } from '../dungeon-walls.ts'
import type { RockGround } from '../frame.ts'
import { packed, PIXELS_PER_TILE_3D as TILE, TEXTURES } from '../ground-textures.ts'
import { heaped, lightIn, type Lump, type Paint, type Seen } from '../heaps.ts'
import { paintOver } from '../paint-over.ts'
import { paintedMesh, painting, PaintedModel, partOf, shadowless, type BoxFaces, type Fill } from '../painted.ts'
import { lathed, type Facing } from '../rounds.ts'
import { blotched, shades } from '../stuffs.ts'
import { box, cylinder, geometry, group, lump, PALETTE, part, vary } from './parts.ts'

// What else grows (the desert's plants, mushrooms; the oaks, bushes, grass and crops are in foliage.ts and crops.ts),
// and what lies about on the ground (rocks, clay, ore, sand, loose items, the wild beehive): simple shapes with blotched
// pictures on them, as a campfire's stones are.

// One of a few looks of a thing, by where it is, each made once and shared by every one that has it.
function looked(kind: string, looks: number, x: number, y: number, make: (look: number) => PaintedModel, shadows = true): THREE.Group {
  const look = Math.floor(vary(x, y, 5) * looks)
  const shape = geometry(`${kind}${look}`, () => {
    const made = make(look).geometry()
    // (Shared, so not to be let go of with a model: see `unbake` in bake.ts.)
    made.userData.baked = false
    return made
  })
  return group(shadows ? paintedMesh(shape) : shadowless(paintedMesh(shape)))
}
// The same for a heap (see heaps.ts), which throws no shadow: what is under its picture is a little bigger than it, so one
// would show as a dark ring all round.
const heapOf = (kind: string, looks: number, x: number, y: number, make: (look: number) => PaintedModel): THREE.Group => looked(kind, looks, x, y, make, false)
type Vector = [number, number, number]

// ---- rocks, ore, clay and sand (heaps, painted as they are seen: see heaps.ts)

// How light a face is, from the way it looks: lit from the north west, as all that is painted is, and dark to the south
// east.
const lightOn = ({ nx, ny, nz }: Seen): number => Math.max(-0.1, -0.52 * nx + 0.8 * ny - 0.3 * nz)
const [STONE, METAL, SNOW] = [0, 1, 2]
// Snow in the ground's own colours (see ground-textures.ts), from the blue under its edge to its brightest.
const SNOWS = TEXTURES.snow().tones.slice(0, 8).map(packed)
// Rock is in the ground's own colours too, so it is of the stone it stands on.
const ROCKS = TEXTURES.rock().tones.slice(0, 8).map(packed)
const SANDSTONES = TEXTURES.sandstone().tones.slice(0, 8).map(packed)
const ROCK_LOOKS = 6
// How much bigger than a tile's own (1) the rocks and the clay are drawn.
const BIG = 1.22
const enlarged = (lumps: readonly Lump[]): Lump[] =>
  lumps.map((lump) => ({
    ...lump,
    at: [lump.at[0] * BIG, lump.at[1] * BIG, lump.at[2] * BIG],
    size: [lump.size[0] * BIG, lump.size[1] * BIG, lump.size[2] * BIG],
  }))
// A smooth, worn boulder with smaller ones sunk in the ground against it.
function stonesOf(look: number): Lump[] {
  const side = look % 2 ? -1 : 1
  const own = (k: number): number => tiledChance(look, k, 1531) * 0.06
  return enlarged([
    { at: [0, 0.1, -0.06], size: [0.66 + own(1), 0.44 + own(2) * 1.5, 0.52], salt: 1501 + look },
    { at: [side * 0.27, 0.07, 0.1], size: [0.4, 0.3 + own(3), 0.36], salt: 1511 + look },
    { at: [-side * 0.29, 0.06, 0.06], size: [0.36, 0.27 + own(4), 0.34], salt: 1521 + look },
    ...(look % 3 === 2 ? [] : [{ at: [-side * 0.04, 0.05, 0.24], size: [0.36, 0.2 + own(5), 0.26], salt: 1525 + look } as const]),
  ])
}
// How high the top of some stones is over a spot (tiles).
const topOf = (stones: readonly Lump[], x: number, z: number): number =>
  Math.max(
    0,
    ...stones.map(
      ({ at, size }) => at[1] + (size[1] / 2) * Math.sqrt(Math.max(0, 1 - ((x - at[0]) / (size[0] / 2)) ** 2 - ((z - at[2]) / (size[2] / 2)) ** 2)),
    ),
  )
// Snow lying on the tops of some stones, a little thicker than they are, down to a wandering line round each.
const snowOn = (stones: readonly Lump[]): Lump[] =>
  stones.slice(0, 1).map((stone) => {
    const { at, size, salt = 0 } = stone
    const line = at[1] + size[1] * 0.33
    return {
      ...stone,
      at: [at[0], at[1] + 0.035, at[2]],
      stuff: SNOW,
      least: (x, z) => line + (tiledChance((Math.round(x * TILE) >> 1) + 40, 3, salt) - 0.5) * 0.13 - (z - at[2]) * 0.1,
    }
  })
const rockPaint =
  (salt: number, stone: Ramp, metal: Ramp = RAMPS.copper): Paint =>
  (seen, beside, px, py) => {
    const light = lightOn(seen)
    const { stuff = STONE } = seen.lump
    if (stuff === SNOW) {
      const next = beside(0, 1)
      const edge = next?.lump.stuff !== SNOW ? -2 : beside(1, 0)?.lump.stuff !== SNOW ? -1 : 0
      return SNOWS[Math.max(0, Math.min(7, Math.round(3.2 + light * 3.6 + edge + 0.5 * mottled(px * 3 + salt, py * 3))))]
    }
    const next = beside(0, 1)
    const crease = next?.lump !== seen.lump || beside(1, 0)?.lump !== seen.lump ? -1.3 : 0
    if (stuff === METAL) return tone(metal, 2.4 + light * 4 + (crease ? -1.2 : beside(0, -1)?.lump !== seen.lump ? 1.2 : 0))
    // (In the shade of the snow, or of a chunk of ore, lying over it.)
    const shade = (beside(0, -1)?.lump.stuff ?? STONE) === STONE ? 0 : -1.2
    const shine = light > 0.93 && tiledChance(px & 63, py & 63, salt) > 0.35 ? 2 : 0
    return tone(stone, 2.3 + light * 3.8 + crease + shine + shade + 0.7 * mottled(px * 2 + salt * 8, py * 3))
  }
// Ore is the same rock with chunks of the metal (copper, tin) jutting out of it, by where over it each is.
const CHUNKS: ReadonlyArray<readonly [x: number, z: number, size: number]> = [
  [-0.12, -0.08, 0.25],
  [0.15, -0.02, 0.22],
  [-0.32, 0.12, 0.21],
  [0.02, 0.2, 0.22],
  [0.33, 0.14, 0.21],
]
const chunksOn = (stones: readonly Lump[], look: number): Lump[] =>
  CHUNKS.map(([cx, cz, size], k): Lump => {
    const big = size * BIG * (0.9 + 0.3 * tiledChance(k, look, 1543))
    const [x, z] = [(look % 2 ? -cx : cx) * BIG + (tiledChance(k, look, 1544) - 0.5) * 0.08, cz * BIG]
    return { at: [x, topOf(stones, x, z) + big * 0.08, z], size: [big, big * 1.25, big], turn: k * 1.7 + look, chipped: 7, salt: 1551 + k, stuff: METAL }
  })
// A rock, or one with ore in it, of the stone it lies on (`ground`); where that is snowy, with snow on it too.
const stoneHeap = (name: string, x: number, y: number, ground: RockGround, metal?: Ramp): THREE.Group =>
  heapOf(`${ground}-${name}`, ROCK_LOOKS, x, y, (look) => {
    const stones = stonesOf(look)
    return heaped(
      [...stones, ...(metal ? chunksOn(stones, look) : []), ...(ground === 'snowy' ? snowOn(stones) : [])],
      rockPaint(look * 5, ground === 'sandy' ? SANDSTONES : ROCKS, metal),
    )
  })
export const rock = (x: number, y: number, ground: RockGround = 'bare'): THREE.Group => stoneHeap('rock', x, y, ground)
export const oreRock = (x: number, y: number, metal: 'copper' | 'tin', ground: RockGround = 'bare'): THREE.Group =>
  stoneHeap(`${metal}-rock`, x, y, ground, RAMPS[metal])

// Clay on a river's bank: fat, soft lumps of it slumped one on another, earthy red and wet.
export const clay = (x: number, y: number): THREE.Group =>
  heapOf('clay', 4, x, y, (look) => {
    const side = look % 2 ? -1 : 1
    const own = (k: number): number => tiledChance(look, k, 1541) - 0.5
    const heap: Lump[] = [
      { at: [0, 0, 0.02], size: [1.12, 0.36, 0.84] },
      { at: [-side * 0.14, 0.12, -0.08], size: [0.74 + own(1) * 0.1, 0.62 + own(2) * 0.12, 0.56] },
      { at: [side * 0.26, 0.1, 0.02 + own(3) * 0.1], size: [0.52, 0.44 + own(4) * 0.1, 0.46] },
      { at: [-side * (0.12 + own(5) * 0.3), 0.06, 0.24], size: [0.44, 0.28, 0.32] },
    ]
    const light = lightIn(heap)
    return heaped(heap, (seen, beside, px, py) => {
      const lit = light(seen)
      const over = beside(0, -1)
      const crease = over && over.lump !== seen.lump && over.y > seen.y ? -0.9 : 0
      // (Wet: a gleam along its tops.)
      const gleam = lit > 0.72 && mottled(px * 2 + look * 40, py * 7) > 0 ? 1.2 : 0
      return tone(RAMPS.clay, 0.2 + lit * 6.4 + crease + gleam)
    })
  })

// A pocket of loose sand: poured into a low heap, steepest at its top and running out thin into the ground at its edge,
// where the wind has blown some of it off.
export const sandPile = (x: number, y: number): THREE.Group =>
  heapOf('sand', 4, x, y, (look) => {
    const side = look % 2 ? 1 : -1
    const own = (k: number): number => tiledChance(look, k, 1534) * 0.08
    const [px0, pz0] = [side * 0.05, -0.05]
    return heaped(
      [
        { at: [0, 0, 0], size: [0.94, 0.14, 0.72] },
        { at: [px0, 0, pz0], size: [0.76 + own(1), 0.34, 0.56] },
        { at: [px0, 0, pz0], size: [0.54, 0.54 + own(2), 0.4] },
        { at: [px0, 0, pz0], size: [0.32, 0.7 + own(2) * 2, 0.24] },
        { at: [-side * 0.27, 0, 0.13], size: [0.34, 0.3, 0.28] },
      ],
      (seen, _, px, py) => {
        const chance = tiledChance(px & 63, py & 63, 1535 + look)
        if (seen.y < 0.045 && chance > 0.35 + seen.y * 12) return 0
        // (Lit as the one smooth heap it is, not as each of the lumps it is made of.)
        const [dx, dz] = [(seen.x - px0) / 0.47, (seen.z - pz0) / 0.36]
        const across = seen.lump.at[0] === px0 || seen.lump.size[1] < 0.2 ? -0.62 * dx - 0.55 * dz : -0.9 * seen.nx - 0.5 * seen.nz
        const slid = mottled(px * 5 + look * 30, py * 2) * 0.7
        return tone(RAMPS.sand, 4.3 + across * 2.5 + slid + (chance > 0.93 ? -1 : chance < 0.06 ? 1 : 0))
      },
    )
  })

// ---- what lies on the ground

// Flint: flakes of it lying flat on the ground, three small ones of about a size. Each is a pointed chip with a
// ridge along its top and flat faces struck down from that to its sharp rim, every face its own grey by how it lies to
// the light. In finer pixels than the ground's, being small.
const FLINTS = [1.6, 2.4, 3.2, 4, 4.8, 5.6].map((base, k): Fill => ({ ...blotched(RAMPS.iron, 1514 + k, base, 0.7), fine: 2 }))
const FLINT_RIM = 0.02
// Its outline, from its point round to its point again, and the two ends of its ridge (all as shares of its size).
const FLAKE: ReadonlyArray<readonly [x: number, z: number]> = [
  [0.56, 0.04],
  [0.22, 0.4],
  [-0.2, 0.46],
  [-0.48, 0.2],
  [-0.44, -0.22],
  [-0.08, -0.48],
  [0.3, -0.32],
]
const RIDGE: ReadonlyArray<readonly [x: number, z: number]> = [
  [0.22, 0.02],
  [-0.2, -0.06],
]
function flake(made: PaintedModel, x: number, z: number, long: number, wide: number, turn: number, salt: number): void {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const placed = ([px, pz]: readonly [number, number], y: number, k: number): Vector => {
    const by = 0.88 + 0.24 * tiledChance(k, salt, 1513)
    return [x + (px * long * cos - pz * wide * sin) * by, y, z + (px * long * sin + pz * wide * cos) * by]
  }
  const rim = FLAKE.map((spot, k) => placed(spot, FLINT_RIM, k))
  const ridge = RIDGE.map((spot, k) => placed(spot, FLINT_RIM + long * 0.1, k + 10))
  const face = (corners: readonly Vector[], fill: Fill): void => {
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3))
    made.shape(shape, [0, 0, 0], [1, 1, 1], fill)
    shape.dispose()
  }
  rim.forEach((from, k) => {
    const to = rim[(k + 1) % rim.length]
    // (Each corner of the rim runs up to the end of the ridge it is by.)
    const [over, next] = [k, (k + 1) % rim.length].map((n) => ridge[FLAKE[n][0] > 0 ? 0 : 1])
    const [ex, ez] = [to[0] - from[0], to[2] - from[2]]
    // (Which way it falls, away from the ridge, against where the light comes from: the north west.)
    const lit = (-0.72 * ez + 0.7 * ex) / Math.hypot(ex, ez)
    const shade = Math.round(2.9 + lit * 2.1 + (tiledChance(k, salt, 1515) - 0.5) * 1.2)
    face([from, over, to, ...(over === next ? [] : [over, next, to])], FLINTS[Math.max(0, Math.min(FLINTS.length - 1, shade))])
    // Its rim, down to the ground.
    const [low, lower] = [from, to].map(([px, , pz]): Vector => [px, 0, pz])
    face([from, to, lower, from, lower, low], FLINTS[0])
  })
}
const flintOf = (look: number): PaintedModel => {
  const made = new PaintedModel()
  // (Its point to one side or the other: pointing away, it would look to be standing up.)
  const turn = (look % 2) * Math.PI + (tiledChance(look, 1, 1513) - 0.5) * 1.3
  const by = (way: number, out: number): [number, number] => [Math.cos(turn + way) * out, Math.sin(turn + way) * out]
  flake(made, ...by(0.4, 0.17), 0.3, 0.21, turn, look * 3)
  flake(made, ...by(2.5, 0.19), 0.26, 0.18, turn + 2.6, look * 3 + 1)
  flake(made, ...by(4.6, 0.19), 0.24, 0.17, turn + 3.7, look * 3 + 2)
  return made
}
// Something stuck in the ground, to be knocked loose: some flint, a
// thrown spear standing where it came down (leaning, its point buried), or anything else (a small lump).
export function loose(item: string, x: number, y: number): THREE.Group {
  if (item === 'flint') {
    const made = looked('flint', 6, x, y, flintOf, false)
    made.position.set((vary(x, y, 41) - 0.5) * 0.4, 0, (vary(x, y, 42) - 0.5) * 0.4)
    return group(made)
  }
  if (item.endsWith('spear')) {
    const turn = vary(x, y, 43) * Math.PI * 2
    const spear = group(
      part(cylinder(5), PALETTE.wood, [0, 0.55, 0], [0.045, 1.1, 0.045]),
      part(box(), PALETTE.rope, [0, 0.12, 0], [0.06, 0.06, 0.06]),
      part(cylinder(8), PALETTE.soil, [0, 0.01, 0], [0.16, 0.02, 0.16]),
    )
    spear.rotation.set(0.35, turn, 0.2)
    return paintOver(group(spear), 2)
  }
  return paintOver(group(part(lump(), PALETTE.stoneDark, [0, 0.06, 0], [0.2, 0.12, 0.2])), 2)
}

// ---- the desert's and the meadow's

// A clump of mushrooms (1 to 3 of them: `bulbs`), the first the biggest, the others smaller round it: each a plain red box
// of a cap with a few white spots on it, over a straight pale stem tall enough to be seen under it from above.
const STEM: Fill = { ...blotched(RAMPS.cloth, 1571, 4.4, 0.6), fine: 2 }
const capFill = (wide: number, high: number, base: number, spots: ReadonlyArray<readonly [x: number, y: number]>): Fill => ({
  show: painting(wide, high, (on) => {
    for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) on.set(x, y, tone(RAMPS.berry, base + 0.7 * mottled(x * 5 + 40, y * 5)))
    for (const [x, y] of spots) on.fill(x, y, 2, 2, tone(RAMPS.cloth, 6))
  }),
  fit: true,
})
const CAP_TOP = capFill(10, 10, 4.4, [
  [2, 2],
  [6, 3],
  [3, 6],
])
const CAP_SIDE = capFill(10, 4, 3.4, [
  [1, 1],
  [6, 2],
])
const CAP: BoxFaces = { top: CAP_TOP, south: CAP_SIDE, north: CAP_SIDE, east: CAP_SIDE, west: CAP_SIDE }
function mushroom(made: PaintedModel, x: number, z: number, size: number): void {
  const [stem, wide, tall] = [0.29 * size, 0.31 * size, 0.12 * size]
  made.box([x, stem / 2, z], [0.13 * size, stem, 0.13 * size], STEM, { edges: false })
  made.box([x, stem + tall / 2, z], [wide, tall, wide], CAP, { edges: false })
}
const MUSHROOMS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 1],
  [0.2, 0.12, 0.72],
  [-0.18, 0.15, 0.6],
]
export function mushrooms(bulbs: number, x: number, y: number): THREE.Group {
  const made = new PaintedModel()
  const side = vary(x, y, 90) > 0.5 ? 1 : -1
  for (const [dx, dz, size] of MUSHROOMS.slice(0, Math.max(1, Math.min(MUSHROOMS.length, bulbs)))) mushroom(made, dx * side, dz, size)
  return group(made.mesh())
}

// A sandstone wall across the way between two of the pyramid's rooms, which a bronze pickaxe breaks: a block filling
// its tile, as tall as the pyramid's walls, of rough reddish sandstone blocks laid in courses, each standing out from
// the dark mortar by its own amount, with cracks across them (so it reads as something to break, not the pyramid's own
// pale walls).
const REDSTONE = [0xc8784a, 0xb86a40, 0xd08a58, 0xa85e38].map(shades)
const MORTAR = shades(0x4a2a18)
const RED_COURSE = 5
const RED_LOOKS = 4
const RED_TALL = Math.round(WALL_HEIGHT * TILE)
const redStone = (on: Canvas, x: number, y: number, wide: number, high: number, colors: Ramp): void => {
  for (let py = y; py < y + high; py++) {
    for (let px = x; px < x + wide; px++) {
      const edge = py === y || px === x ? 1 : py === y + high - 1 || px === x + wide - 1 ? -1 : 0
      on.set(px, py, tone(colors, 4 + edge + 0.9 * mottled(px * 3 + x * 7, py * 3 + y * 11)))
    }
  }
}
// The stones of one face, along it and down it (pixels): in courses, no joint over another.
const redStones = (look: number): Array<{ x: number; y: number; wide: number; high: number; chance: number }> =>
  Array.from({ length: Math.ceil(RED_TALL / RED_COURSE) }, (_, course) => {
    const y = course * RED_COURSE
    const high = Math.min(RED_COURSE, RED_TALL - y)
    const joints = course % 2 ? [0, 4, 11, TILE] : [0, 8, TILE]
    return joints.slice(1).map((to, k) => ({ x: joints[k], y, wide: to - joints[k], high, chance: tiledChance(k + course * 5, look, 1651) }))
  }).flat()
const redWalls = Array.from({ length: RED_LOOKS }, (_, look) =>
  painting(TILE, RED_TALL, (on) => {
    on.fill(0, 0, TILE, RED_TALL, tone(MORTAR, 3))
    for (const { x, y, wide, high, chance } of redStones(look)) redStone(on, x, y, wide, high, REDSTONE[Math.floor(chance * 97) % REDSTONE.length])
    // Two cracks, wandering down it from its top.
    for (const [k, from] of [4, 11].entries()) {
      let x = from
      for (let y = 0; y < RED_TALL * (k ? 0.55 : 0.85); y++) {
        const step = tiledChance(y, k + look * 3, 1652)
        x += step > 0.72 ? 1 : step < 0.26 ? -1 : 0
        on.set(x, y, tone(MORTAR, 0))
        if (step > 0.9) on.set(x + 1, y, tone(MORTAR, 1))
      }
    }
  }),
)
const redTops = Array.from({ length: RED_LOOKS }, (_, look) =>
  painting(TILE, TILE, (on) => {
    on.fill(0, 0, TILE, TILE, tone(MORTAR, 3))
    for (const x of [0, 8]) for (const y of [0, 8]) redStone(on, x, y, 8, 8, REDSTONE[(x / 8 + (y / 8) * 3 + look) % REDSTONE.length])
    for (let x = 0; x < TILE; x++) on.set(x, 4 + Math.round(x * 0.4 + Math.sin(x * 0.9 + look)), tone(MORTAR, 0))
  }),
)
const SIDES: ReadonlyArray<readonly [side: 'south' | 'north' | 'east' | 'west', x: number, z: number]> = [
  ['south', 0, 1],
  ['north', 0, -1],
  ['east', 1, 0],
  ['west', -1, 0],
]
export const sandstoneWall = (x: number, y: number): THREE.Group =>
  looked('sandstone-wall', RED_LOOKS, x, y, (look) => {
    const px = 1 / TILE
    const high = RED_TALL * px
    const show = redWalls[look]
    const mortar: Fill = { show: partOf(redTops[look], 7, 7, 1, 1) }
    const made = new PaintedModel().box([0, high / 2, 0], [0.96, high - 0.02, 0.96], mortar, { edges: false })
    made.box([0, high - 0.03, 0], [0.98, 0.06, 0.98], { top: { show: redTops[look], fit: true } }, { edges: false })
    for (const stone of redStones(look)) {
      const out = 0.02 + 0.055 * stone.chance
      const [wide, tall] = [stone.wide * px - 0.012, stone.high * px - 0.012]
      const y = high - (stone.y + stone.high / 2) * px
      const front: Fill = { show: partOf(show, stone.x, stone.y, stone.wide, stone.high), fit: true }
      const edge: Fill = { show: partOf(show, stone.x + 1, stone.y + 1, 2, 2), tint: 0xd8ccc8 }
      const top: Fill = { show: partOf(show, stone.x, stone.y, stone.wide, 1) }
      for (const [side, sx, sz] of SIDES) {
        // (Along the face as it is seen from there.)
        const along = ((stone.x + stone.wide / 2) * px - 0.5) * (side === 'south' || side === 'west' ? 1 : -1)
        const at: Vector = sx ? [sx * (0.47 + out / 2), y, along] : [along, y, sz * (0.47 + out / 2)]
        const size: Vector = sx ? [out, tall, wide] : [wide, tall, out]
        made.box(at, size, { top, south: edge, north: edge, east: edge, west: edge, [side]: front }, { edges: false })
      }
    }
    return made
  })

// ---- cacti

// A cactus: a tall ribbed column rounded over at its top, with arms turned up, pale spines down its ribs, and a flower on
// top of some. `tall` and `wide` in tiles; `arms`: which side each is on, how high it leaves the column, and how far up
// it goes from there.
type Arm = { side: 1 | -1; from: number; up: number }
const RIBS = 8
const cactusSkin =
  (salt: number) =>
  (_: Facing, up: number, round: number, { y }: { y: number }): number => {
    const { cactus: green, cloth } = RAMPS
    const rib = (round * RIBS + 0.25) % 1
    const which = Math.floor(round * RIBS + 0.25)
    if (rib < 0.5 && y % 3 === which % 3 && tiledChance(which, y, salt) > 0.35) return tone(cloth, 6)
    return tone(green, (rib < 0.5 ? 4.8 : 2.8) + up * 0.6 + 0.6 * mottled(which * 9 + salt, y * 5) - (y === 0 ? 1 : 0))
  }
// (Rounded over at the top, as far down as it is wide.)
const rounding =
  (wide: number, high: number) =>
  (up: number): number =>
    (wide / 2) * Math.sqrt(Math.max(0.1, 1 - Math.max(0, 1 - ((1 - up) * high) / (wide * 0.6)) ** 2))
function cactusModel(tall: number, wide: number, arms: readonly Arm[], flower: boolean, salt: number): PaintedModel {
  const made = new PaintedModel()
  lathed(made, [0, 0, 0], tall, rounding(wide, tall), cactusSkin(salt), { sides: RIBS })
  const thick = wide * 0.58
  const green = blotched(RAMPS.cactus, 1559, 4)
  for (const { side, from, up } of arms) {
    const out = wide / 2 + thick * 0.62
    made.stick([side * wide * 0.3, from, 0], [side * (out + thick * 0.2), from + thick * 0.1, 0], thick * 0.86, green, green, RIBS)
    lathed(made, [side * out, from - thick * 0.35, 0], up + thick * 0.35, rounding(thick, up + thick * 0.35), cactusSkin(salt + side), { sides: RIBS })
  }
  if (flower)
    for (const [k, size] of [0.2, 0.12].entries())
      made.shape(lump(), [0, tall + k * 0.05, 0], [size, 0.1, size], { ...PETALS, from: [k * 9, 3] }, { turn: [0, k, 0] })
  return made
}
const PETALS = blotched(RAMPS.bloomPink, 1557, 4.6)
export const cactus = (x: number, y: number): THREE.Group =>
  looked('cactus', 6, x, y, (look) => {
    const own = (k: number): number => tiledChance(look, k, 1551)
    const arm = (side: 1 | -1, k: number): Arm => ({ side, from: 0.36 + own(k) * 0.24, up: 0.3 + own(k + 1) * 0.2 })
    const side = look % 2 ? 1 : -1
    return cactusModel(1 + own(1) * 0.38, 0.36, look % 3 ? [arm(side, 2), arm(side === 1 ? -1 : 1, 4)] : [arm(side, 2)], look > 3, 1561 + look)
  })

// A young cactus, at each of its looks on the way to a cactus (see `growthLook`): a little round green nub just out of
// the sand, a few spines on it; then a short, fat column; then a column nearly as tall as a grown one, an arm budding.
export function youngCactus(look: number): THREE.Group {
  const stage = Math.max(0, Math.min(2, look))
  return group(
    cactusModel([0.17, 0.44, 0.8][stage], [0.22, 0.28, 0.32][stage], stage === 2 ? [{ side: 1, from: 0.4, up: 0.12 }] : [], false, 1571 + stage).mesh(),
  )
}

// A wild beehive: a rounded heap of papery comb in tiers, banded darker between them, with a dark hole to fly in by at
// its foot, facing the camera, and honey running down its side.
const TIERS = 5
export function beehive(): THREE.Group {
  const { honeycomb, char, brass } = RAMPS
  const high = 0.92
  const made = lathed(
    new PaintedModel(),
    [0, 0, 0],
    high,
    (up) =>
      0.36 * Math.sqrt(Math.max(0.04, 1 - Math.max(0, up - 0.25) ** 2 * 1.65)) * (0.93 + 0.07 * Math.abs(Math.sin(up * TIERS * Math.PI))) -
      (up < 0.12 ? 0.05 : 0),
    (face, up, round, { x, y, z }) => {
      if (face === 'south' && y > 1 && y < 5 && Math.abs(x) <= (y === 4 ? 1 : 2) && z > 0) return tone(char, y === 4 ? 0 : 1)
      if ((x === 3 || x === 4) && z > 0 && y > (x === 4 ? 3 : 7) && y < 12) return tone(brass, y === 3 ? 7 : 6)
      const within = (up * TIERS) % 1
      return tone(
        honeycomb,
        (within < 0.22 ? 2.2 : within > 0.8 ? 5.4 : 4.2) +
          0.8 * mottled(Math.round(round * 40) * 4, y * 5) +
          (tiledChance(Math.round(round * 20), y, 1591) > 0.88 ? -1 : 0),
      )
    },
  )
  return group(made.mesh())
}
