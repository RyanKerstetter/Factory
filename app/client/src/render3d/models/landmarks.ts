import * as THREE from 'three'
import { WARP_LIGHT_LEVELS } from '@factory/shared'
import { column, rounded, type Facing } from '../rounds.ts'
import { mottled, tone } from '../brushes.ts'
import { BONE, CARVED, COAT, COURSES, covered, RAGS } from '../hides.ts'
import { paintOver } from '../paint-over.ts'
import { shades } from '../stuffs.ts'
import { ball, box, cone, cylinder, geometry, group, PALETTE, part, SANDSTONE, stick } from './parts.ts'

// What the world has in it already: camps, tombs, the mausoleum and what is in it, the pyramid, and waystones: built of
// plain parts and painted over (see paint-over.ts), what is round of them (statues, columns, urns) turned or
// in lumps (see rounds.ts), in the ground's own pixels.

type Vector = [number, number, number]
const GROUND = { fine: 1 }
// How light a face of something round is, by how high up it (-1 to 1), a little worn.
const worn = (face: Facing, up: number, x: number, y: number, z: number): number =>
  (face === 'top' ? 5 : 3.5) + up * 0.6 + 0.7 * mottled(x * 5 + z * 3 + 60, y * 5 + z * 2 + 60)
// A rounded lump of stone; and an upright round one (a column), fluted.
const lumpOf = (color: number, at: Vector, size: Vector): THREE.Object3D => {
  const own = shades(color)
  return rounded([[at, size]], (_, face, on, { x, y, z }) => tone(own, worn(face, on.y, x, y, z)), GROUND)
}
const roundOf = (color: number, [x, y, z]: Vector, wide: number, high: number): THREE.Object3D => {
  const own = shades(color)
  return column(
    [x, y - high / 2, z],
    high,
    () => wide / 2,
    (face, _, round, block) => tone(own, worn(face, 0, block.x, block.y, block.z) - (Math.floor(round * 12) % 2)),
    GROUND,
  )
}

const SAND_COURSE = 0xcaab70
const SANDSTONES = covered([COURSES, SANDSTONE.main, SANDSTONE.light, SAND_COURSE], [CARVED, SANDSTONE.dark, SANDSTONE.deep])

// A smaller pyramid by the great one (see PYRAMID_GROUNDS): `size` tiles each way, stepped courses of sandstone as
// the great one's are, in the same shades, to a gilded capstone; no way in.
export function smallPyramid(size: number): THREE.Group {
  const made = group()
  const courses = Math.max(4, Math.round(PYRAMID_COURSES * (size / 3)) + 2)
  const height = PYRAMID_HEIGHT * (size / 3) * 1.05
  const course = height / courses
  for (let i = 0; i < courses; i++) {
    const half = size / 2 - (i * (size / 2) * 0.9) / courses
    const y = i * course + course / 2
    const shade = i % 3 === 0 ? SANDSTONE.main : i % 3 === 1 ? SANDSTONE.light : SAND_COURSE
    made.add(part(box(), shade, [0, y, 0], [half * 2, course, half * 2]))
    made.add(part(box(), SANDSTONE.dark, [0, i * course + 0.01, 0], [half * 2 + 0.02, 0.02, half * 2 + 0.02]))
  }
  made.add(part(cone(4), 0xe8c050, [0, height + 0.1 * size, 0], [0.14 * size, 0.13 * size, 0.14 * size], [0, Math.PI / 4, 0]))
  return paintOver(made, 1, SANDSTONES)
}

// A waystone: a squat block of blue-grey stone with a flat top, narrowing a little as it rises (WAYSTONE_TAPER), on a
// base of two steps of dark stone. Three marks are cut in its face to the right of its middle, each in a carved rim, two
// bars and a small square above them, which light up from the bottom as it charges (see waystone-effects.ts, which
// draws the light over them at WAYSTONE_LIGHTS).
const WAYSTONE = {
  stone: 0x6f7186,
  base: 0x2e2f37,
  step: 0x45474f,
  mark: 0x14131b,
  rim: 0x5a5d72,
}
const WAYSTONE_WIDTH = 0.48
const WAYSTONE_DEPTH = 0.34
const WAYSTONE_BASE = 0.11
const WAYSTONE_TOP = 0.66
// How wide its top is, as a share of its foot.
const WAYSTONE_TAPER = 0.84
// How far in front of its middle its face is at a height (tiles), as the face leans back while it narrows.
function waystoneFace(y: number): number {
  const up = (y - WAYSTONE_BASE) / (WAYSTONE_TOP - WAYSTONE_BASE)
  return (WAYSTONE_DEPTH / 2) * (1 - (1 - WAYSTONE_TAPER) * up)
}
// How far its face leans back (radians).
const WAYSTONE_LEAN = Math.atan(((WAYSTONE_DEPTH / 2) * (1 - WAYSTONE_TAPER)) / (WAYSTONE_TOP - WAYSTONE_BASE))
// Where each of a waystone's marks is (tiles, from its tile's middle on the ground; `z` just in front of its face), and
// how wide and high, level by level from the bottom (see WARP_LIGHT_LEVELS): the bars, then the square at the top, the
// keystone.
export const WAYSTONE_LIGHTS: ReadonlyArray<{ x: number; y: number; z: number; w: number; h: number; level: number }> = [
  ...Array.from({ length: WARP_LIGHT_LEVELS }, (_, level) => ({ x: 0.08, y: 0.28 + level * 0.11, w: 0.1, h: 0.035, level })),
  { x: 0.11, y: 0.28 + WARP_LIGHT_LEVELS * 0.11 + 0.01, w: 0.045, h: 0.045, level: WARP_LIGHT_LEVELS },
].map((light) => ({ ...light, z: waystoneFace(light.y) }))
export function waystone(): THREE.Group {
  const tall = WAYSTONE_TOP - WAYSTONE_BASE
  // The block: a four-sided frustum, a square at its foot narrowing to WAYSTONE_TAPER of it at its flat top, stretched
  // to its width and depth.
  const block = geometry('waystoneBlock', () => new THREE.CylinderGeometry((WAYSTONE_TAPER * Math.SQRT2) / 2, Math.SQRT2 / 2, 1, 4, 1).rotateY(Math.PI / 4))
  const made = group(
    part(box(), WAYSTONE.base, [0, 0.03, 0], [WAYSTONE_WIDTH + 0.18, 0.06, WAYSTONE_DEPTH + 0.16]),
    part(box(), WAYSTONE.step, [0, 0.085, 0], [WAYSTONE_WIDTH + 0.08, 0.05, WAYSTONE_DEPTH + 0.07]),
    part(block, WAYSTONE.stone, [0, WAYSTONE_BASE + tall / 2, 0], [WAYSTONE_WIDTH, tall, WAYSTONE_DEPTH]),
  )
  // The marks, cut dark into its face, each in a carved rim, leaning back with it.
  for (const light of WAYSTONE_LIGHTS) {
    made.add(part(box(), WAYSTONE.rim, [light.x, light.y, light.z + 0.002], [light.w + 0.024, light.h + 0.024, 0.008], [-WAYSTONE_LEAN, 0, 0]))
    made.add(part(box(), WAYSTONE.mark, [light.x, light.y, light.z + 0.004], [light.w, light.h, 0.008], [-WAYSTONE_LEAN, 0, 0]))
  }
  return paintOver(made)
}

// ---- camps

const MAUSOLEUM = { stone: 0x9a9ea6, light: 0xb3b7be, dark: 0x6c7078, deep: 0x4a4e56, roof: 0x5e626b, iron: 0x34343a }
const WEATHERED = covered(
  [COURSES, MAUSOLEUM.stone, MAUSOLEUM.roof],
  [BONE, PALETTE.bone],
  [CARVED, PALETTE.stone, PALETTE.stoneDark],
  [COAT, PALETTE.hide],
  [RAGS, 0x7a6a3a, 0x6a5a30],
)

// The camps (see `isCampKind`): what keeps each stands on its own tile (and only that tile stands in the way), and
// the rest of the camp lies round it, flat or small enough to walk over: the fire in front of it (towards the camera),
// and bones, stakes and blocks off to the sides. Its rocks lie two tiles out to the sides and back (see campRockSpots).
// The building itself is a group of its own (`shaken`), the only part that rocks when it is hit.
function campBuilding(...parts: THREE.Object3D[]): THREE.Group {
  const made = group(...parts)
  made.name = 'shaken'
  return made
}

// A ring of stones round a fire burnt down to ash and blackened logs, at a point.
function campFire(x: number, z: number): THREE.Group {
  const made = group()
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2
    made.add(lumpOf(i % 2 ? PALETTE.stone : PALETTE.stoneDark, [Math.cos(angle) * 0.42, 0.08, Math.sin(angle) * 0.42], [0.22, 0.17, 0.22]))
  }
  made.add(roundOf(PALETTE.ash, [0, 0.03, 0], 0.7, 0.06))
  for (const angle of [0.3, 1.4, 2.5]) made.add(part(box(), PALETTE.char, [0, 0.1, 0], [0.08, 0.08, 0.56], [0, angle, 0]))
  made.position.set(x, 0, z)
  return made
}

// A skeletons' camp, in line with the ice crypt's graveyard: in the snow, a statue (what keeps it, and what a pickaxe
// breaks to end the camp): the hooded mourner that stands before the mausoleum (`cryptStatue`); and round it, flat or
// low enough to walk over, a cold, blackened fire in front of it and bones lying about. (Its rocks, two tiles out to the
// sides and back, are left room: see campRockSpots. The coffins and broken railings round it are the world's, not the
// camp's, and stand in the way: see CAMP_GROUNDS in terrain.ts.)
export function camp(): THREE.Group {
  const statue = cryptStatue(0)
  statue.name = 'shaken'
  const made = group(statue)
  made.add(campFire(0, 1.9))
  for (const [bx, bz, turn] of [
    [0.9, 1.4, 0.4],
    [-0.8, 1.2, 1.7],
    [-2.6, 2.3, 2.6],
  ]) {
    made.add(part(box(), PALETTE.bone, [bx, 0.04, bz], [0.36, 0.05, 0.06], [0, turn, 0]))
  }
  return paintOver(made, 1, WEATHERED)
}

// A goblins' camp on the meadow: a lean-to of patched hides (what keeps it), its roof sloping from two poles at the
// front down to the ground at the back, open to the fire burnt down to ash in front of it; sharpened stakes stuck in the
// ground, and a heap of gnawed bones.
export function goblinCamp(): THREE.Group {
  const made = group(
    campBuilding(
      stick(PALETTE.bark, [-0.45, 0, 0.26], [-0.45, 0.84, 0.26], 0.06),
      stick(PALETTE.bark, [0.45, 0, 0.26], [0.45, 0.84, 0.26], 0.06),
      stick(PALETTE.bark, [-0.5, 0.82, 0.26], [0.5, 0.82, 0.26], 0.045),
      part(box(), PALETTE.hide, [0, 0.45, -0.05], [1.05, 0.05, 0.95], [-0.85, 0, 0]),
      part(box(), 0x7a6a3a, [-0.2, 0.47, -0.07], [0.4, 0.055, 0.4], [-0.85, 0, 0]),
      part(box(), 0x6a5a30, [0.28, 0.33, -0.2], [0.26, 0.055, 0.22], [-0.85, 0, 0]),
    ),
  )
  made.add(campFire(0, 1.9))
  for (const [sx, sz, tilt] of [
    [1.1, 1.2, 0.3],
    [-1.1, 1.3, -0.2],
    [1.0, 2.5, 0.25],
  ]) {
    const stake = group(part(cylinder(5), PALETTE.bark, [0, 0.4, 0], [0.08, 0.8, 0.08]), part(cone(5), PALETTE.woodLight, [0, 0.88, 0], [0.08, 0.18, 0.08]))
    stake.position.set(sx, 0, sz)
    stake.rotation.set(tilt, 0, tilt / 2)
    made.add(stake)
  }
  for (const [bx, bz, turn] of [
    [-0.9, 2.3, 0.4],
    [-0.75, 2.4, 1.9],
    [-1.0, 2.5, 2.8],
  ])
    made.add(part(box(), PALETTE.bone, [bx, 0.04, bz], [0.32, 0.05, 0.06], [0, turn, 0]))
  return paintOver(made, 1, WEATHERED)
}

// A mummies' tomb in the desert (what keeps it): a squat sandstone tomb on a low plinth, a heavy capstone on it, its
// doorway a dark hole between two pillars under a lintel (facing south, as the camera looks), a step before it, and
// blocks fallen from it lying in the sand.
export function tomb(): THREE.Group {
  const [sandstone, sandstoneDark] = [SANDSTONE.main, SANDSTONE.dark]
  const made = group(
    campBuilding(
      part(box(), sandstoneDark, [0, 0.05, 0], [1.08, 0.1, 1.08]),
      part(box(), sandstone, [0, 0.5, -0.04], [0.86, 0.8, 0.86]),
      part(box(), sandstoneDark, [0, 0.96, -0.04], [0.98, 0.12, 0.98]),
      part(box(), sandstone, [0, 1.1, -0.04], [0.68, 0.16, 0.68]),
      part(box(), PALETTE.void, [0, 0.38, 0.4], [0.3, 0.56, 0.02]),
      part(box(), sandstoneDark, [-0.23, 0.42, 0.44], [0.12, 0.72, 0.1]),
      part(box(), sandstoneDark, [0.23, 0.42, 0.44], [0.12, 0.72, 0.1]),
      part(box(), sandstone, [0, 0.82, 0.45], [0.62, 0.13, 0.13]),
      part(box(), sandstoneDark, [0, 0.06, 0.62], [0.44, 0.12, 0.24]),
    ),
  )
  for (const [bx, bz, turn] of [
    [0.9, 1.1, 0.4],
    [-1.0, 1.0, 1.1],
    [0.3, 1.8, 2.0],
  ])
    made.add(part(box(), sandstoneDark, [bx, 0.11, bz], [0.32, 0.22, 0.24], [0, turn, 0]))
  return paintOver(made, 1, SANDSTONES)
}

// The way into the ice crypt: a mausoleum of grey stone, 3 tiles across and 3 deep (see MAUSOLEUM_HALF in terrain.ts),
// its doorway the middle of its front (south) side, on the entrance's own tile (the model's middle): a dark doorway
// under a portico of four columns and a pediment with a skull carved in it, steps up to it, a pitched roof, urns at the
// corners of its base, and an iron gate standing open at either side of the doorway.
export function mausoleum(): THREE.Group {
  const made = group()
  // The base it stands on, the whole of it, and two steps up to the doorway.
  made.add(part(box(), MAUSOLEUM.dark, [0, 0.1, -1], [3, 0.2, 3]))
  made.add(part(box(), MAUSOLEUM.light, [0, 0.21, -1], [2.9, 0.02, 2.9]))
  made.add(part(box(), MAUSOLEUM.stone, [0, 0.05, 0.46], [1.3, 0.1, 0.16]))
  // The walls: from just behind the portico to the back.
  made.add(part(box(), MAUSOLEUM.stone, [0, 1.0, -1.35], [2.5, 1.6, 2.2]))
  // Courses of stone along the side walls (darker lines).
  for (const y of [0.55, 0.95, 1.35]) made.add(part(box(), MAUSOLEUM.dark, [0, y, -1.35], [2.52, 0.025, 2.22]))
  // The doorway: a dark opening in the front wall, framed, and steps going down into it.
  made.add(part(box(), MAUSOLEUM.dark, [0, 0.86, -0.24], [1.0, 1.32, 0.04]))
  made.add(part(box(), PALETTE.void, [0, 0.78, -0.21], [0.78, 1.14, 0.04]))
  for (let i = 0; i < 3; i++) made.add(part(box(), i % 2 ? MAUSOLEUM.dark : MAUSOLEUM.deep, [0, 0.215 - i * 0.004, -0.12 - i * 0.05], [0.74, 0.02, 0.06]))
  // An iron gate either side of the doorway, swung open against the wall.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      made.add(part(cylinder(4), MAUSOLEUM.iron, [side * (0.46 + i * 0.07), 0.7, -0.18], [0.02, 1.0, 0.02]))
      made.add(part(cone(4), MAUSOLEUM.iron, [side * (0.46 + i * 0.07), 1.24, -0.18], [0.035, 0.08, 0.035]))
    }
    for (const y of [0.32, 1.08]) made.add(part(box(), MAUSOLEUM.iron, [side * 0.565, y, -0.18], [0.26, 0.025, 0.02]))
  }
  // The portico: four columns before the front wall, on bases, under capitals.
  for (const x of [-1.1, -0.62, 0.62, 1.1]) {
    made.add(part(box(), MAUSOLEUM.light, [x, 0.27, 0.22], [0.24, 0.1, 0.24]))
    made.add(roundOf(MAUSOLEUM.stone, [x, 0.98, 0.22], 0.2, 1.32))
    made.add(part(box(), MAUSOLEUM.light, [x, 1.68, 0.22], [0.24, 0.08, 0.24]))
  }
  // Over the columns, the entablature right across the front, and on it the pediment, a skull carved in it.
  made.add(part(box(), MAUSOLEUM.stone, [0, 1.8, -0.05], [2.7, 0.18, 0.62]))
  made.add(part(box(), MAUSOLEUM.dark, [0, 1.71, 0.27], [2.7, 0.03, 0.02]))
  const pediment = geometry('mausoleumPediment', () => {
    const shape = new THREE.Shape()
    shape.moveTo(-1.38, 0)
    shape.lineTo(1.38, 0)
    shape.lineTo(0, 0.62)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false })
  })
  made.add(part(pediment, MAUSOLEUM.light, [0, 1.89, 0.14]))
  made.add(part(ball(), PALETTE.bone, [0, 2.1, 0.27], [0.15, 0.15, 0.06]))
  for (const x of [-0.035, 0.035]) made.add(part(box(), PALETTE.void, [x, 2.11, 0.3], [0.035, 0.04, 0.01]))
  // The roof: two slabs pitched along its length, from the pediment to the back.
  for (const side of [-1, 1]) {
    made.add(part(box(), MAUSOLEUM.roof, [side * 0.68, 2.2, -1.1], [1.56, 0.1, 2.7], [0, 0, -side * 0.42]))
  }
  made.add(part(box(), MAUSOLEUM.dark, [0, 2.5, -1.1], [0.1, 0.08, 2.72]))
  // The back wall's gable, closing the roof.
  made.add(part(pediment, MAUSOLEUM.stone, [0, 1.89, -2.45], [0.95, 1, 1]))
  // Urns at the corners of the base, and a stone cross on the roof's ridge at the back.
  for (const [x, z] of [
    [-1.35, 0.35],
    [1.35, 0.35],
    [-1.35, -2.35],
    [1.35, -2.35],
  ] as const) {
    made.add(part(box(), MAUSOLEUM.dark, [x, 0.27, z], [0.2, 0.12, 0.2]))
    made.add(lumpOf(MAUSOLEUM.light, [x, 0.45, z], [0.3, 0.3, 0.3]))
    made.add(part(box(), MAUSOLEUM.dark, [x, 0.61, z], [0.18, 0.06, 0.18]))
  }
  made.add(part(box(), MAUSOLEUM.stone, [0, 2.72, -2.3], [0.07, 0.4, 0.07]))
  made.add(part(box(), MAUSOLEUM.stone, [0, 2.8, -2.3], [0.24, 0.07, 0.07]))
  return paintOver(made, 1, WEATHERED)
}

// A statue in the ice crypt's graveyard, on a plinth, weathered grey: a hooded mourner with its head bowed and its hands
// together (`look` 0), or an angel with folded wings, one of them broken off short (1).
const STATUE = { stone: 0x8e9298, light: 0xa9adb3, dark: 0x6a6e75, moss: 0x5d6b52 }
const [STATUE_STONE, STATUE_LIGHT, STATUE_DARK] = [shades(STATUE.stone), shades(STATUE.light), shades(STATUE.dark)]
export function cryptStatue(look: number): THREE.Group {
  const made = group(
    part(box(), STATUE.dark, [0, 0.12, 0], [0.62, 0.24, 0.62]),
    part(box(), STATUE.stone, [0, 0.32, 0], [0.5, 0.16, 0.5]),
    part(box(), STATUE.light, [0, 0.42, 0], [0.56, 0.06, 0.56]),
    // Moss in the cracks of its plinth.
    part(box(), STATUE.moss, [0.18, 0.2, 0.31], [0.19, 0.07, 0.02]),
    part(box(), STATUE.moss, [-0.2, 0.44, 0.24], [0.13, 0.07, 0.1]),
    // The robe, in folds, wide at its foot and drawn in at its waist.
    column(
      [0, 0.44, 0],
      0.62,
      (up) => 0.24 - 0.09 * Math.sin(Math.min(1, up * 1.4) * (Math.PI / 2)) + (up > 0.8 ? 0.03 : 0),
      (face, up, round, { x, y, z }) => tone(STATUE_STONE, worn(face, up - 0.4, x, y, z) + [0.6, 0, -1.3][Math.floor(round * 15) % 3]),
      GROUND,
    ),
  )
  // Its arms, and its hands together before it.
  made.add(part(box(), STATUE.light, [0, 0.88, 0.2], [0.13, 0.16, 0.1]))
  for (const side of [-1, 1]) made.add(part(box(), STATUE.stone, [side * 0.13, 0.93, 0.12], [0.1, 0.26, 0.1], [0.6, 0, side * 0.3]))
  if (look === 0) {
    // Hooded, its head bowed, its face in the dark of the hood.
    made.add(
      rounded(
        [
          [
            [0, 1.05, -0.01],
            [0.4, 0.22, 0.34],
          ],
          [
            [0, 1.2, 0.02],
            [0.34, 0.38, 0.36],
          ],
        ],
        (k, face, on, { x, y, z }) =>
          k === 1 && face === 'south' && on.z > 0.4 && on.y < 0.3 && Math.abs(on.x) < 0.5
            ? tone(STATUE_DARK, 1)
            : tone(k ? STATUE_LIGHT : STATUE_STONE, worn(face, on.y, x, y, z)),
        GROUND,
      ),
    )
    return paintOver(made)
  }
  // An angel: a head bowed a little, and its wings folded behind it, feather over feather, the right one broken off
  // short, the piece lying at its foot.
  made.add(
    rounded(
      [
        [
          [0, 1.16, 0.02],
          [0.27, 0.32, 0.27],
        ],
        [
          [0, 1.22, -0.03],
          [0.31, 0.26, 0.27],
        ],
      ],
      (k, face, on, { x, y, z }) => tone(k ? STATUE_STONE : STATUE_LIGHT, worn(face, on.y, x, y, z)),
      GROUND,
    ),
  )
  for (const [k, high] of [0.7, 0.56, 0.4].entries())
    made.add(part(box(), k % 2 ? STATUE.stone : STATUE.light, [-0.16 - k * 0.075, 1.02 - k * 0.09, -0.19 - k * 0.02], [0.08, high, 0.1], [0.1, 0, 0.14]))
  for (const [k, high] of [0.3, 0.2].entries())
    made.add(part(box(), k % 2 ? STATUE.stone : STATUE.light, [0.16 + k * 0.075, 0.95 - k * 0.05, -0.19], [0.08, high, 0.1], [0.1, 0, -0.14]))
  made.add(part(box(), STATUE.light, [0.2, 0.48, 0.2], [0.08, 0.08, 0.28], [0, 0.6, 0]))
  return paintOver(made)
}

// A coffin lying in the ice crypt's graveyard, along z (its head north), of dark old wood, wider at the shoulders: shut,
// its lid on with a cross on it; or `open`, the lid slid half off across it and down on one side, the dark inside
// showing, and a skull in it.
const COFFIN = { wood: 0x4a3222, dark: 0x2e1f15, light: 0x6b4a32, inside: 0x150e0a, brass: 0x9c8450 }
function coffinShape(key: string, height: number, scale = 1): THREE.BufferGeometry {
  return geometry(`coffin${key}`, () => {
    const shape = new THREE.Shape()
    // From its foot (south, +z) round to its head: narrow at the foot, widest at the shoulders, narrower at the head.
    const points: Array<[number, number]> = [
      [-0.13, 0.42],
      [0.13, 0.42],
      [0.21, -0.18],
      [0.15, -0.44],
      [-0.15, -0.44],
      [-0.21, -0.18],
    ]
    shape.moveTo(points[0][0] * scale, points[0][1] * scale)
    for (const [x, z] of points.slice(1)) shape.lineTo(x * scale, z * scale)
    shape.closePath()
    // Drawn in x, y and stood up so y is up: its outline in the ground's plane.
    return new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, height, 0)
  })
}
export function coffin(open: boolean): THREE.Group {
  const made = group(part(coffinShape('box', 0.22), COFFIN.wood, [0, 0, 0]))
  // A darker band round its middle and brass handles on its sides.
  made.add(part(coffinShape('band', 0.03, 1.02), COFFIN.dark, [0, 0.08, 0]))
  for (const side of [-1, 1]) for (const z of [-0.12, 0.16]) made.add(part(box(), COFFIN.brass, [side * 0.2, 0.13, z], [0.025, 0.03, 0.1]))
  if (!open) {
    made.add(part(coffinShape('lid', 0.05, 1.04), COFFIN.light, [0, 0.22, 0]))
    made.add(part(box(), COFFIN.brass, [0, 0.28, -0.05], [0.04, 0.01, 0.34]))
    made.add(part(box(), COFFIN.brass, [0, 0.28, -0.14], [0.2, 0.01, 0.04]))
    return paintOver(made, 1, WEATHERED)
  }
  // Open: the dark inside, a skull lying in it, and the lid slid off to one side, its edge down on the ground.
  made.add(part(coffinShape('inside', 0.01, 0.82), COFFIN.inside, [0, 0.215, 0]))
  made.add(part(ball(), PALETTE.bone, [0.02, 0.25, -0.26], [0.11, 0.09, 0.12]))
  made.add(part(ball(), PALETTE.void, [-0.01, 0.26, -0.2], [0.03, 0.025, 0.02]))
  made.add(part(ball(), PALETTE.void, [0.05, 0.26, -0.2], [0.03, 0.025, 0.02]))
  made.add(part(box(), PALETTE.bone, [0.04, 0.23, 0.06], [0.03, 0.02, 0.2], [0, 0.3, 0]))
  const lid = part(coffinShape('lid', 0.05, 1.04), COFFIN.light, [0, 0, 0])
  const slid = group(lid, part(box(), COFFIN.brass, [0, 0.06, -0.05], [0.04, 0.01, 0.34]), part(box(), COFFIN.brass, [0, 0.06, -0.14], [0.2, 0.01, 0.04]))
  slid.position.set(0.3, 0.13, 0.08)
  slid.rotation.set(0, 0.35, -0.5)
  made.add(slid)
  return paintOver(made, 1, WEATHERED)
}

// Broken iron railings round the ice crypt's graveyard, along x across a tile: still standing but bent and missing bars
// (`look` 0), a length of it fallen flat (1), or just a post, a stub of rail hanging off it (2). Not in anyone's way.
const RAILING = { iron: 0x2f3036, rust: 0x6b4a32 }
export function brokenRailing(look: number): THREE.Group {
  const made = group()
  const bar = (x: number, tall: number, lean: number, rusty = false): void => {
    made.add(
      part(
        cylinder(4),
        rusty ? RAILING.rust : RAILING.iron,
        [x + Math.sin(lean) * tall * 0.5, (Math.cos(lean) * tall) / 2, 0],
        [0.025, tall, 0.025],
        [0, 0, -lean],
      ),
    )
    made.add(part(cone(4), RAILING.iron, [x + Math.sin(lean) * tall, Math.cos(lean) * tall + 0.04, 0], [0.045, 0.09, 0.045], [0, 0, -lean]))
  }
  if (look === 0) {
    // Its posts, and bars between them, some missing, one bent over.
    made.add(part(box(), RAILING.iron, [-0.46, 0.36, 0], [0.06, 0.72, 0.06]))
    made.add(part(box(), RAILING.iron, [0.46, 0.36, 0], [0.06, 0.72, 0.06]))
    for (const y of [0.16, 0.56]) made.add(part(box(), RAILING.iron, [0, y, 0], [0.9, 0.03, 0.03]))
    bar(-0.3, 0.64, 0)
    bar(-0.15, 0.64, 0, true)
    bar(0.15, 0.6, 0.5)
    bar(0.3, 0.64, 0)
    return paintOver(made)
  }
  if (look === 1) {
    // Fallen flat: its bars and rails lying on the ground, a little askew.
    const lying = group()
    for (const y of [0.16, 0.56]) lying.add(part(box(), RAILING.rust, [0, y, 0], [0.9, 0.03, 0.03]))
    for (const x of [-0.3, -0.15, 0, 0.15, 0.3]) lying.add(part(cylinder(4), RAILING.iron, [x, 0.34, 0], [0.025, 0.64, 0.025]))
    lying.rotation.set(-Math.PI / 2 + 0.06, 0.2, 0)
    lying.position.set(0, 0.03, 0.3)
    made.add(lying)
    made.add(part(box(), RAILING.iron, [-0.46, 0.3, 0], [0.06, 0.6, 0.06]))
    return paintOver(made)
  }
  // A post on its own, a stub of rail hanging down from it, and a bar lying in the snow.
  made.add(part(box(), RAILING.iron, [0, 0.36, 0], [0.06, 0.72, 0.06]))
  made.add(part(cone(4), RAILING.iron, [0, 0.76, 0], [0.08, 0.1, 0.08]))
  made.add(part(box(), RAILING.rust, [0.14, 0.44, 0], [0.3, 0.03, 0.03], [0, 0, -0.7]))
  made.add(part(cylinder(4), RAILING.iron, [0.25, 0.02, 0.18], [0.025, 0.6, 0.025], [Math.PI / 2, 0.8, 0]))
  return paintOver(made)
}

// The stairs out of the dungeon: steps going up, lit from above.
export function dungeonExit(): THREE.Group {
  const made = group()
  for (let i = 0; i < 4; i++)
    made.add(part(box(), i % 2 ? PALETTE.stone : PALETTE.stoneDark, [0, 0.06 + i * 0.12, 0.35 - i * 0.24], [0.9, 0.12 + i * 0.24, 0.26]))
  const light = new THREE.Mesh(cylinder(10), new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0.25, depthWrite: false }))
  light.position.set(0, 1.2, 0)
  light.scale.set(1, 2.4, 1)
  made.add(light)
  return paintOver(made, 1, WEATHERED)
}
const PYRAMID_COURSES = 9
const PYRAMID_HEIGHT = 2.4
const PYRAMID_DOOR = { half: 0.5, high: (PYRAMID_HEIGHT / PYRAMID_COURSES) * 4, back: 0.5 }
export function pyramid(): THREE.Group {
  const made = group()
  const course = PYRAMID_HEIGHT / PYRAMID_COURSES
  for (let i = 0; i < PYRAMID_COURSES; i++) {
    const half = 1.5 - (i * 1.35) / PYRAMID_COURSES
    const y = i * course + course / 2
    const shade = i % 3 === 0 ? SANDSTONE.main : i % 3 === 1 ? SANDSTONE.light : SAND_COURSE
    // Below the lintel, the course is cut round the doorway: the part behind it, and the parts either side of it. And a
    // dark seam under each course (a little wider, so it shows as a line round it), cut round the doorway the same way,
    // so none of it lies across the opening.
    const cut = y < PYRAMID_DOOR.high && half > PYRAMID_DOOR.back
    for (const [at, tall, grow, color] of [
      [y, course, 0, shade],
      [i * course + 0.01, 0.02, 0.01, SANDSTONE.dark],
    ] as const) {
      const out = half + grow
      if (cut) {
        const { back, half: inner } = PYRAMID_DOOR
        made.add(part(box(), color, [0, at, (back - out) / 2], [out * 2, tall, out + back]))
        for (const side of [-1, 1]) made.add(part(box(), color, [(side * (inner + out)) / 2, at, (back + out) / 2], [out - inner, tall, out - back]))
      } else made.add(part(box(), color, [0, at, 0], [out * 2, tall, out * 2]))
    }
  }
  // The capstone.
  made.add(part(cone(4), 0xe8c050, [0, PYRAMID_HEIGHT + 0.2, 0], [0.42, 0.4, 0.42], [0, Math.PI / 4, 0]))
  // The doorway: its dark back, and steps going down into the dark over the whole of its floor (the camera looks down
  // on them over the lintel, which hides the back), only the lip of each catching a little light, less the further in;
  // its pillars and its lintel.
  const { half, high, back } = PYRAMID_DOOR
  made.add(part(box(), PALETTE.void, [0, high / 2, back + 0.01], [half * 2, high, 0.02]))
  made.add(part(box(), PALETTE.void, [0, 0.012, (back + 1.5) / 2], [half * 2, 0.024, 1.5 - back]))
  for (const [z, shade] of [
    [1.36, 0x4a3822],
    [1.08, 0x33261a],
    [0.8, 0x21180f],
  ] as const)
    made.add(part(box(), shade, [0, 0.026, z], [half * 2, 0.006, 0.05]))
  for (const side of [-1, 1]) made.add(part(box(), SANDSTONE.dark, [side * (half + 0.07), high / 2, 1.42], [0.16, high, 0.18]))
  made.add(part(box(), SANDSTONE.main, [0, high + 0.08, 1.4], [half * 2 + 0.42, 0.18, 0.24]))
  // The passage's roof, from the lintel back to the courses over it.
  made.add(part(box(), SANDSTONE.dark, [0, high + 0.08, (back + 1.3) / 2], [half * 2, 0.18, 1.3 - back]))
  return paintOver(made, 1, SANDSTONES)
}
