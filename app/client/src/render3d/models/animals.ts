import * as THREE from 'three'
import { painting, PaintedModel, partOf, type Fill } from '../painted.ts'
import { crawling, lumped } from '../rounds.ts'
import { tone } from '../brushes.ts'
import { COAT, covered, drawn, FUR, pied, STRAW } from '../hides.ts'
import { headed, paintCreature, pictured } from '../paint-over.ts'
import { shades } from '../stuffs.ts'
import { ball, box, cone, cylinder, group, lump, material, PALETTE, part, pivot, stick } from './parts.ts'

// Animals, pets and bugs: built of plain parts and painted over in pixels as fine as the player's (see paint-over.ts
// and hides.ts). What is big of them is all blocks; only small things (horns, antlers, ears, feelers) are any other shape.
// The bugs, tiny and smooth, are round (see rounds.ts).

const INK = 0x17130f
const GLINT = 0xf4f0e6

// The animals, each as a male or a female, told apart at a glance: a bull is dark, broad and long-horned, a cow pied
// with an udder; a rooster has a tall red comb and a long dark tail, a hen a small comb and brown feathers;
// a buck has antlers and a dark neck, a doe none; a male wolf is bigger and darker with a heavy mane, a female
// slighter and paler.
const COW_HIDES = covered([COAT, PALETTE.cowWhite, PALETTE.bull, PALETTE.bullDark, PALETTE.pink])
const COW = {
  top: pied(29, 14, PALETTE.cowWhite, PALETTE.cowPatch, [
    [5, 4, 11, 9],
    [17, 11, 12, 9],
    [26, 3, 8, 7],
  ]),
  side: pied(29, 13, PALETTE.cowWhite, PALETTE.cowPatch, [
    [5, 1, 11, 9],
    [17, 3, 12, 10],
    [27, 10, 7, 6],
  ]),
  other: pied(29, 13, PALETTE.cowWhite, PALETTE.cowPatch, [
    [4, 0, 8, 7],
    [14, 9, 11, 9],
    [25, 1, 9, 9],
  ]),
  // Dark round the eyes, a white blaze between.
  head: {
    front: drawn(11, 10, PALETTE.cowWhite, [
      [0, 0, PALETTE.cowPatch, 3, 6],
      [8, 0, PALETTE.cowPatch, 3, 6],
      [1, 3, INK, 1, 2],
      [9, 3, INK, 1, 2],
      [1, 3, GLINT],
      [9, 3, GLINT],
    ]),
    side: drawn(10, 10, PALETTE.cowWhite, [
      [2, 0, PALETTE.cowPatch, 6, 7],
      [3, 7, PALETTE.cowPatch, 4, 1],
      [6, 3, INK, 2, 2],
      [6, 3, GLINT],
    ]),
    top: drawn(10, 11, PALETTE.cowWhite, [
      [1, 0, PALETTE.cowPatch, 7, 3],
      [1, 8, PALETTE.cowPatch, 7, 3],
      [0, 4, PALETTE.cowPatch, 2, 3],
    ]),
  },
}
const BULL_HEAD = {
  front: drawn(11, 10, PALETTE.bull, [
    [3, 0, PALETTE.bullDark, 5, 3],
    [4, 3, PALETTE.bullDark, 3, 1],
    [1, 3, INK, 2, 2],
    [8, 3, INK, 2, 2],
    [1, 3, GLINT],
    [9, 3, GLINT],
  ]),
  side: drawn(10, 10, PALETTE.bull, [
    [0, 0, PALETTE.bullDark, 4, 6],
    [6, 3, INK, 2, 2],
    [6, 3, GLINT],
  ]),
  top: drawn(10, 11, PALETTE.bull, [
    [0, 2, PALETTE.bullDark, 5, 7],
    [5, 4, PALETTE.bullDark, 2, 3],
  ]),
}
const MUZZLE = drawn(7, 5, PALETTE.pink, [
  [1, 1, 0x8a4a4e, 1, 2],
  [5, 1, 0x8a4a4e, 1, 2],
  [2, 4, 0x8a4a4e, 3, 1],
])
export function cow(male: boolean): THREE.Group {
  const coat = male ? PALETTE.bull : PALETTE.cowWhite
  const patch = male ? PALETTE.bullDark : PALETTE.cowPatch
  const trunk = part(box(), coat, [0, 0.57, 0], male ? [0.96, 0.48, 0.52] : [0.9, 0.42, 0.45])
  const made = group(
    male ? trunk : pictured(trunk, { top: COW.top, south: COW.side, north: COW.other }),
    headed(part(box(), coat, [0.54, 0.7, 0], [0.32, 0.32, 0.34]), male ? BULL_HEAD : COW.head),
    headed(part(box(), PALETTE.pink, [0.72, 0.64, 0], [0.08, 0.16, 0.22]), { front: MUZZLE }),
    // Its tail, and the tuft at its end.
    part(box(), coat, [-0.5, 0.57, 0], [0.04, 0.32, 0.04], [0, 0, 0.3]),
    part(box(), patch, [-0.555, 0.38, 0], [0.07, 0.12, 0.07], [0, 0, 0.3]),
  )
  // Ears, out to the sides under its horns.
  for (const side of [-1, 1]) made.add(part(box(), patch, [0.46, 0.79, side * 0.22], [0.06, 0.07, 0.14], [side * 0.3, 0, 0]))
  if (male) {
    // Long horns sweeping out and then forward and up, a hump of muscle, and a ring in the nose.
    for (const side of [-1, 1]) made.add(...cowHorn(side, [0.5, 0.84, 0.15], [0.47, 0.87, 0.47], [0.66, 1.08, 0.44], 0.085, 0.03))
    made.add(part(box(), PALETTE.bullDark, [0.26, 0.86, 0], [0.34, 0.14, 0.4]))
    made.add(part(cylinder(8), PALETTE.ring, [0.77, 0.6, 0], [0.09, 0.02, 0.09], [0, 0, Math.PI / 2]))
  } else {
    // Shorter horns, out a little and curving up.
    for (const side of [-1, 1]) made.add(...cowHorn(side, [0.5, 0.85, 0.13], [0.49, 0.89, 0.28], [0.56, 1.03, 0.27], 0.07, 0.03))
    made.add(part(box(), PALETTE.pink, [-0.1, 0.32, 0], [0.22, 0.1, 0.2]))
  }
  // Its legs, on dark hooves.
  for (const [lx, lz] of [
    [-0.32, -0.15],
    [-0.32, 0.15],
    [0.32, -0.15],
    [0.32, 0.15],
  ])
    made.add(part(box(), coat, [lx, 0.21, lz], [0.12, 0.28, 0.12]), part(box(), 0x3a322c, [lx + 0.005, 0.035, lz], [0.13, 0.07, 0.13]))
  return paintCreature(made, 2, COW_HIDES)
}

// A cow's or a bull's horn on one `side` of its head (-1 or 1): one smooth tube along a curve from `from` (on the
// head) bending towards `bend` and ending at `to` (all given for the +z side), tapering from `thick` across to a
// point; pale, going darker towards the tip (three lengths of it, each a shade darker), on a boss where it grows out.
function cowHorn(
  side: number,
  from: [number, number, number],
  bend: [number, number, number],
  to: [number, number, number],
  thick: number,
  tip: number,
): THREE.Object3D[] {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(from[0], from[1], from[2] * side),
    new THREE.Vector3(bend[0], bend[1], bend[2] * side),
    new THREE.Vector3(to[0], to[1], to[2] * side),
  )
  const radius = (t: number): number => (thick + (tip * 0.3 - thick) * t ** 1.3) / 2
  const made: THREE.Object3D[] = []
  for (const [t0, t1, color] of [
    [0, 0.62, PALETTE.horn],
    [0.62, 0.84, 0x9a8a70],
    [0.84, 1, 0x4a3e30],
  ] as const) {
    const mesh = new THREE.Mesh(taperedTube(curve, t0, t1, radius), material(color))
    mesh.castShadow = true
    made.push(mesh)
  }
  made.push(part(ball(), PALETTE.horn, [from[0], from[1], from[2] * side], [thick * 1.3, thick, thick * 1.3]))
  return made
}

// A tube along part of a curve (`t0` to `t1` of it), `radius(t)` round at each point of it, closed at its far end
// when that comes to a point.
function taperedTube(curve: THREE.Curve<THREE.Vector3>, t0: number, t1: number, radius: (t: number) => number, rings = 8, sides = 8): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(64, false)
  const positions: number[] = []
  const index: number[] = []
  for (let i = 0; i <= rings; i++) {
    const t = t0 + ((t1 - t0) * i) / rings
    const frame = Math.min(64, Math.round(t * 64))
    const middle = curve.getPointAt(t)
    const r = radius(t)
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2
      const out = frames.normals[frame]
        .clone()
        .multiplyScalar(Math.cos(a))
        .add(frames.binormals[frame].clone().multiplyScalar(Math.sin(a)))
      positions.push(middle.x + out.x * r, middle.y + out.y * r, middle.z + out.z * r)
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j
      const b = i * sides + ((j + 1) % sides)
      index.push(a, a + sides, b, b, a + sides, b + sides)
    }
  }
  const made = new THREE.BufferGeometry()
  made.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  made.setIndex(index)
  made.computeVertexNormals()
  return made
}

const CHICKEN_HIDES = covered([COAT, PALETTE.chicken, PALETTE.hen])
// (The side of its head, facing right: plain but for an eye.)
const chickenHead = (feathers: number): Parameters<typeof headed>[1] => ({ side: drawn(6, 8, feathers, [[4, 2, INK, 1, 2]]) })
const CHICKEN_HEAD = { male: chickenHead(PALETTE.chicken), female: chickenHead(PALETTE.hen) }
export function chicken(male: boolean): THREE.Group {
  const feathers = male ? PALETTE.chicken : PALETTE.hen
  const made = group(
    part(box(), feathers, [0, 0.29, 0], [0.38, 0.26, 0.28]),
    headed(part(box(), feathers, [0.19, 0.48, 0], [0.19, 0.25, 0.19]), male ? CHICKEN_HEAD.male : CHICKEN_HEAD.female),
    part(box(), PALETTE.beak, [0.32, 0.47, 0], [0.08, 0.06, 0.08]),
    part(box(), PALETTE.beak, [0, 0.08, -0.07], [0.04, 0.16, 0.04]),
    part(box(), PALETTE.beak, [0, 0.08, 0.07], [0.04, 0.16, 0.04]),
  )
  // A rooster's comb is tall and its tail long and dark; a hen's are small.
  if (male)
    made.add(part(box(), PALETTE.comb, [0.19, 0.66, 0], [0.14, 0.12, 0.05]), part(box(), PALETTE.roosterTail, [-0.22, 0.46, 0], [0.11, 0.3, 0.1], [0, 0, 0.5]))
  else made.add(part(box(), PALETTE.comb, [0.19, 0.625, 0], [0.09, 0.05, 0.05]), part(box(), feathers, [-0.21, 0.4, 0], [0.1, 0.16, 0.18], [0, 0, 0.4]))
  return paintCreature(made, 2, CHICKEN_HIDES)
}

// A deer: slender and long-legged, with a pale belly and tail; a buck darker at the neck, with antlers. Jointed so it
// can walk and run (see `gaitDeer` in creature-poses.ts): all of it hangs from the middle of its back (`body`), so it
// can rise and pitch; its neck and head from the base of the neck (`head`); its tail from its rump (`tail`); and each
// straight leg from the hip or shoulder (`leg-fl`, `leg-fr`, `leg-hl`, `leg-hr`: front or hind, left or right).
const DEER_HIDES = covered([COAT, PALETTE.deer, PALETTE.deerDark, PALETTE.deerBelly])
const DAPPLE = 0xd8b58a
const DOE_BACK = drawn(22, 9, PALETTE.deer, [
  [0, 4, PALETTE.deerDark, 22, 1],
  ...(
    [
      [2, 2],
      [6, 1],
      [10, 2],
      [14, 1],
      [18, 2],
      [3, 6],
      [7, 7],
      [11, 6],
      [15, 7],
      [19, 6],
    ] as const
  ).map(([x, y]) => [x, y, DAPPLE] as const),
])
const DOE_SIDE = drawn(22, 9, PALETTE.deer, [
  ...(
    [
      [3, 1],
      [7, 2],
      [11, 1],
      [15, 2],
      [19, 1],
      [5, 4],
      [9, 4],
      [13, 4],
    ] as const
  ).map(([x, y]) => [x, y, DAPPLE] as const),
  [0, 8, PALETTE.deerBelly, 22, 1],
])
const BUCK_BACK = drawn(24, 10, PALETTE.deer, [
  [0, 4, PALETTE.deerDark, 24, 2],
  [18, 2, PALETTE.deerDark, 6, 6],
])
const BUCK_SIDE = drawn(24, 10, PALETTE.deer, [
  [20, 0, PALETTE.deerDark, 4, 7],
  [0, 9, PALETTE.deerBelly, 24, 1],
])
const DEER_HEAD = {
  front: drawn(5, 5, PALETTE.deer, [[1, 3, PALETTE.deerBelly, 3, 2]]),
  side: drawn(8, 5, PALETTE.deer, [
    [3, 1, INK, 2, 2],
    [3, 1, GLINT],
    [5, 3, PALETTE.deerBelly, 3, 2],
  ]),
  top: drawn(8, 5, PALETTE.deer, [[0, 2, PALETTE.deerDark, 5, 1]]),
}
export function deer(male: boolean): THREE.Group {
  // Antlers: a beam each side, out and up and then forward, and tines off it.
  const antlers = male
    ? [-1, 1].flatMap((side) => {
        const at = (x: number, y: number, z: number): [number, number, number] => [x, y, z * side]
        return [
          stick(PALETTE.antler, at(0.45, 1.08, 0.04), at(0.38, 1.28, 0.15), 0.045, 4),
          stick(PALETTE.antler, at(0.38, 1.27, 0.15), at(0.46, 1.5, 0.23), 0.04, 4),
          stick(PALETTE.antler, at(0.39, 1.24, 0.13), at(0.54, 1.33, 0.13), 0.034, 4),
          stick(PALETTE.antler, at(0.42, 1.39, 0.19), at(0.57, 1.45, 0.21), 0.034, 4),
          stick(PALETTE.antler, at(0.4, 1.33, 0.17), at(0.29, 1.46, 0.23), 0.034, 4),
        ]
      })
    : []
  const head = pivot(
    [0.28, 0.76, 0],
    // The neck, leaning forward, and the head.
    part(box(), male ? PALETTE.deerDark : PALETTE.deer, [0.36, 0.86, 0], male ? [0.18, 0.36, 0.18] : [0.12, 0.34, 0.12], [0, 0, -0.45]),
    headed(part(box(), PALETTE.deer, [0.5, 1.02, 0], [0.24, 0.15, 0.15]), DEER_HEAD),
    part(box(), PALETTE.nose, [0.63, 1.0, 0], [0.04, 0.06, 0.08]),
    part(cone(4), PALETTE.deer, [0.44, 1.12, -0.09], [0.05, 0.12, 0.03], [0.5, 0, 0]),
    part(cone(4), PALETTE.deer, [0.44, 1.12, 0.09], [0.05, 0.12, 0.03], [-0.5, 0, 0]),
    ...antlers,
  )
  head.name = 'head'
  const tail = pivot([-0.34, 0.8, 0], part(box(), PALETTE.deerBelly, [-0.38, 0.74, 0], [0.06, 0.12, 0.08], [0, 0, 0.5]))
  tail.name = 'tail'
  const legs = (
    [
      ['fl', 0.27, -0.1],
      ['fr', 0.27, 0.1],
      ['hl', -0.27, -0.1],
      ['hr', -0.27, 0.1],
    ] as const
  ).map(([name, lx, lz]) => {
    const leg = pivot(
      [lx, 0.52, lz],
      part(box(), PALETTE.deer, [lx, 0.29, lz], [0.075, 0.46, 0.075]),
      part(box(), 0x2e2620, [lx + 0.005, 0.03, lz], [0.085, 0.06, 0.08]),
    )
    leg.name = `leg-${name}`
    return leg
  })
  const body = pivot(
    [0, 0.66, 0],
    pictured(
      part(box(), PALETTE.deer, [0, 0.66, 0], male ? [0.76, 0.32, 0.32] : [0.68, 0.28, 0.28]),
      male
        ? { top: BUCK_BACK, south: BUCK_SIDE, north: { ...BUCK_SIDE, mirror: true } }
        : { top: DOE_BACK, south: DOE_SIDE, north: { ...DOE_SIDE, mirror: true } },
    ),
    part(box(), PALETTE.deerBelly, [0, 0.52, 0], [0.6, 0.04, 0.26]),
    head,
    tail,
    ...legs,
  )
  body.name = 'body'
  return paintCreature(group(body), 2, DEER_HIDES)
}

// A wolf: grey, low and long, with a pointed muzzle, pricked ears and a bushy tail; a male bigger and darker, with a
// heavy mane, a female slighter and paler.
const WOLF_HIDES = covered([FUR, PALETTE.wolf, PALETTE.wolfDark, PALETTE.wolfLight, PALETTE.wolfPale, PALETTE.wolfBlack])
export function wolf(male: boolean): THREE.Group {
  const coat = male ? PALETTE.wolfDark : PALETTE.wolfLight
  const made = group(
    part(box(), coat, [0, 0.46, 0], [0.7, 0.28, 0.28]),
    part(box(), PALETTE.wolfPale, [0.02, 0.33, 0], [0.56, 0.04, 0.22]),
    part(box(), male ? PALETTE.wolfBlack : PALETTE.wolf, [-0.05, 0.61, 0], [0.5, 0.04, 0.2]),
    // The ruff and head.
    part(box(), male ? PALETTE.wolfBlack : coat, [0.32, 0.54, 0], male ? [0.26, 0.44, 0.4] : [0.16, 0.3, 0.28]),
    part(box(), coat, [0.46, 0.6, 0], [0.22, 0.2, 0.22]),
    part(box(), PALETTE.wolfPale, [0.62, 0.55, 0], [0.16, 0.1, 0.12]),
    part(box(), PALETTE.nose, [0.71, 0.58, 0], [0.04, 0.05, 0.06]),
    part(cone(4), PALETTE.wolfBlack, [0.42, 0.77, -0.07], [0.06, 0.13, 0.04]),
    part(cone(4), PALETTE.wolfBlack, [0.42, 0.77, 0.07], [0.06, 0.13, 0.04]),
    // The tail, hanging back and down.
    part(box(), coat, [-0.46, 0.44, 0], [0.32, 0.1, 0.1], [0, 0, 0.5]),
    part(box(), PALETTE.wolfBlack, [-0.6, 0.35, 0], [0.1, 0.08, 0.08], [0, 0, 0.5]),
  )
  for (const [lx, lz] of [
    [-0.24, -0.09],
    [-0.24, 0.09],
    [0.24, -0.09],
    [0.24, 0.09],
  ])
    made.add(part(box(), coat, [lx, 0.17, lz], [0.08, 0.34, 0.08]))
  return paintCreature(made, 2, WOLF_HIDES)
}

// ---- pets

// The pets (see pets.ts), each made to look like its picture and about a tile tall (drawn at its `size`), facing +x.
// Each has named parts the view moves (see posePet in creature-poses.ts): `body` (all that bobs, leans and squashes), and
// its limbs; and each is soft and round, to be cute.

// A straw golem, after its icon (icons/pets/straw-golem.png): one plump bundle of golden straw, drawn up to a tied
// topknot, bound with twine at its neck and its waist, its hem flaring a little over its feet; two dark eyes, and stubs
// for arms (`arm-l`, `arm-r`, from the shoulder) and legs (`leg-l`, `leg-r`, from the hip).
const BUNDLE = { straw: 0xd9a94a, dark: 0xb88534, light: 0xeccb72, twine: 0x6e4b25 }
const BUNDLES = covered([STRAW, BUNDLE.straw, BUNDLE.dark, BUNDLE.light])
export function petStrawGolem(): THREE.Group {
  const { straw, dark, light, twine } = BUNDLE
  const body = group(
    part(box(), dark, [0, 0.21, 0], [0.66, 0.08, 0.66]),
    part(box(), straw, [0, 0.45, 0], [0.62, 0.42, 0.62]),
    part(box(), twine, [0, 0.3, 0], [0.645, 0.045, 0.645]),
    part(box(), straw, [0, 0.71, 0], [0.46, 0.14, 0.46]),
    part(box(), twine, [0, 0.8, 0], [0.3, 0.05, 0.3]),
    part(box(), light, [0, 0.89, 0], [0.26, 0.15, 0.26]),
    ...[-0.1, 0.1].map((z) => part(box(), 0x1d140c, [0.31, 0.53, z], [0.02, 0.11, 0.07])),
  )
  body.name = 'body'
  for (const [name, side] of [
    ['arm-l', -1],
    ['arm-r', 1],
  ] as const) {
    const arm = pivot(
      [0.02, 0.56, 0.3 * side],
      part(box(), straw, [0.02, 0.43, 0.38 * side], [0.14, 0.26, 0.13]),
      part(box(), twine, [0.02, 0.36, 0.38 * side], [0.15, 0.03, 0.14]),
    )
    arm.name = name
    body.add(arm)
  }
  const made = group(body)
  for (const [name, side] of [
    ['leg-l', -1],
    ['leg-r', 1],
  ] as const) {
    const leg = pivot([0, 0.2, 0.13 * side], part(box(), dark, [0, 0.1, 0.13 * side], [0.14, 0.2, 0.14]))
    leg.name = name
    made.add(leg)
  }
  return paintCreature(made, 2, BUNDLES)
}

// A wolf pup: a dark, soft coat with a pale chest and muzzle, a big head (`head`, from the neck) with pointed ears and
// bright eyes, a fluffy tail with a pale tip (`tail`, from its root, which wags), and four short legs (`leg-fl`,
// `leg-fr`, `leg-bl`, `leg-br`, from the shoulder and hip).
const PUP = { coat: 0x4d4d6e, coatDark: 0x34344c, pale: 0xe8eaf2 }
const PUP_HIDES = covered([FUR, PUP.coat, PUP.coatDark], [COAT, PUP.pale])
export function petWolf(): THREE.Group {
  const { coat, coatDark, pale } = PUP
  const ear = 0xc8a0b8
  const dark = 0x14141c
  const body = group(
    part(box(), coat, [0, 0.31, 0], [0.42, 0.25, 0.26]),
    part(box(), pale, [0.15, 0.27, 0], [0.14, 0.21, 0.22]),
    part(box(), coatDark, [-0.04, 0.44, 0], [0.32, 0.03, 0.18]),
  )
  const head = pivot(
    [0.16, 0.42, 0],
    part(box(), coat, [0.3, 0.53, 0], [0.3, 0.28, 0.33]),
    part(box(), pale, [0.37, 0.44, 0], [0.2, 0.1, 0.31]),
    part(box(), pale, [0.48, 0.47, 0], [0.12, 0.1, 0.15]),
    part(box(), dark, [0.545, 0.505, 0], [0.03, 0.045, 0.065]),
    part(box(), dark, [0.455, 0.57, -0.08], [0.02, 0.08, 0.065]),
    part(box(), dark, [0.455, 0.57, 0.08], [0.02, 0.08, 0.065]),
    part(box(), 0xffffff, [0.467, 0.592, -0.065], [0.01, 0.025, 0.022]),
    part(box(), 0xffffff, [0.467, 0.592, 0.095], [0.01, 0.025, 0.022]),
    part(cone(4), coatDark, [0.25, 0.75, -0.1], [0.11, 0.2, 0.07], [-0.15, 0, 0]),
    part(cone(4), coatDark, [0.25, 0.75, 0.1], [0.11, 0.2, 0.07], [0.15, 0, 0]),
    part(cone(4), ear, [0.27, 0.735, -0.1], [0.06, 0.13, 0.03], [-0.15, 0, 0]),
    part(cone(4), ear, [0.27, 0.735, 0.1], [0.06, 0.13, 0.03], [0.15, 0, 0]),
  )
  head.name = 'head'
  const tail = pivot(
    [-0.2, 0.37, 0],
    part(box(), coat, [-0.31, 0.47, 0], [0.24, 0.14, 0.14], [0, 0, -0.75]),
    part(box(), pale, [-0.4, 0.57, 0], [0.11, 0.12, 0.12], [0, 0, -0.75]),
  )
  tail.name = 'tail'
  body.add(head, tail)
  body.name = 'body'
  const made = group(body)
  for (const [name, lx, lz] of [
    ['leg-fl', 0.13, -0.08],
    ['leg-fr', 0.13, 0.08],
    ['leg-bl', -0.13, -0.08],
    ['leg-br', -0.13, 0.08],
  ] as const) {
    const leg = pivot([lx, 0.22, lz], part(box(), coat, [lx, 0.12, lz], [0.085, 0.2, 0.085]), part(box(), pale, [lx + 0.01, 0.025, lz], [0.095, 0.05, 0.095]))
    leg.name = name
    made.add(leg)
  }
  return paintCreature(made, 2, PUP_HIDES)
}

// A pet's model by its kind (a little box for one with none).
export function pet(kind: string): THREE.Group {
  if (kind === 'straw-golem') return petStrawGolem()
  if (kind === 'pet-wolf') return petWolf()
  return group(part(box(), 0xd0a060, [0, 0.3, 0], [0.5, 0.6, 0.5]))
}

// A scarab of the desert, cartoonish: a beetle with a huge, high back of hard wing cases, split down the middle and
// shining, a rim round its foot; a thorax before it, rimmed; a small head with a broad toothed scoop and two big eyes;
// clubbed feelers; and six short, stout legs, each knee a knob. A male is dark green-black, with a great horn curving up
// off his head and a short one on his thorax; a female is bronze-brown, hornless. Its body (`body`, turning about the
// middle of its shell) curls up and rolls, and each leg turns about its hip, named (`leg-l-0` to `leg-r-2`, front first; r
// is its right, +z) to walk and to be drawn in (see creature-poses.ts).
const SHELLS = { male: { shell: 0x25433e, rim: 0x3f7366, sheen: 0x5fb39a }, female: { shell: 0x74522c, rim: 0x9a7440, sheen: 0xcf9f58 } }
const SCARAB_HIDES = covered([COAT, ...[SHELLS.male, SHELLS.female].flatMap(({ shell, rim, sheen }) => [shell, rim, sheen])])
export function scarab(male: boolean): THREE.Group {
  const { shell, rim, sheen } = male ? SHELLS.male : SHELLS.female
  const dark = 0x2a221b
  const body = pivot(
    [-0.12, 0.34, 0],
    // The wing cases, stepping in as they go up, the split between them, and the light on them.
    part(box(), rim, [-0.15, 0.16, 0], [0.76, 0.08, 0.66]),
    part(box(), shell, [-0.15, 0.32, 0], [0.68, 0.28, 0.6]),
    part(box(), shell, [-0.17, 0.52, 0], [0.54, 0.14, 0.47]),
    part(box(), dark, [-0.17, 0.53, 0], [0.55, 0.13, 0.025]),
    part(box(), dark, [-0.15, 0.33, 0], [0.69, 0.27, 0.025]),
    ...[-1, 1].map((side) => part(box(), sheen, [-0.04, 0.585, side * 0.13], [0.16, 0.02, 0.07])),
    part(box(), sheen, [-0.27, 0.585, 0.15], [0.07, 0.02, 0.05]),
    // The thorax, rimmed, and the head, with an eye at each side.
    part(box(), rim, [0.24, 0.17, 0], [0.18, 0.07, 0.44]),
    part(box(), shell, [0.24, 0.27, 0], [0.17, 0.18, 0.4]),
    part(box(), dark, [0.36, 0.18, 0], [0.14, 0.14, 0.26]),
    ...[-1, 1].map((side) => part(box(), 0xf4f0e6, [0.4, 0.21, side * 0.12], [0.07, 0.07, 0.05])),
    // The teeth along its front.
    ...[-0.08, -0.027, 0.027, 0.08].map((z) => part(cone(3), dark, [0.435, 0.13, z], [0.03, 0.05, 0.03], [0, 0, -Math.PI / 2])),
  )
  // Its feelers: short, each ending in a little club. (What is added to it from here is placed from its middle.)
  for (const side of [-1, 1]) {
    body.add(stick(dark, [0.4, -0.1, side * 0.1], [0.48, -0.03, side * 0.17], 0.018, 3))
    body.add(part(lump(), 0x4a3a22, [0.49, -0.02, side * 0.175], [0.045, 0.035, 0.045]))
  }
  // A male's horns: a great one curving up off his head, and a short one on his thorax.
  if (male) {
    body.add(stick(dark, [0.38, -0.12, 0], [0.47, -0.01, 0], 0.07, 6))
    body.add(stick(dark, [0.47, -0.01, 0], [0.5, 0.12, 0], 0.055, 6))
    body.add(part(cone(6), dark, [0.495, 0.2, 0], [0.045, 0.16, 0.045], [0, 0, 0.3]))
    body.add(part(cone(5), shell, [0.29, 0.07, 0], [0.07, 0.13, 0.07], [0, 0, -0.6]))
  }
  body.name = 'body'
  const made = group(body)
  // Three legs a side from under it: out and up to a knob of a knee, down to the ground, stout.
  for (const side of [-1, 1]) {
    ;[0.18, 0.02, -0.16].forEach((along, i) => {
      const hip: [number, number, number] = [along, 0.14, side * 0.14]
      const knee: [number, number, number] = [along + (i === 0 ? 0.08 : i === 1 ? 0 : -0.08), 0.22, side * 0.33]
      const foot: [number, number, number] = [along + (i === 0 ? 0.16 : i === 1 ? 0.01 : -0.18), 0.01, side * 0.42]
      const leg = pivot(
        hip,
        stick(dark, hip, knee, 0.085, 6),
        part(ball(), rim, knee, [0.11, 0.11, 0.11]),
        stick(dark, knee, foot, 0.075, 6),
        part(ball(), dark, foot, [0.08, 0.05, 0.08]),
      )
      leg.name = `leg-${side > 0 ? 'r' : 'l'}-${i}`
      made.add(leg)
    })
  }
  return paintCreature(made, 2, SCARAB_HIDES)
}

// A bug turned up out of the grass or the sand (see the shared bugs.ts), by its kind, a tile long along +x (its head that
// way), low on the ground (the view scales it to its size), each painted after its icon (icons/materials/bug).
export function bug(kind: string): THREE.Group {
  return kind === 'beetle' ? beetle() : kind === 'sand-worm' ? sandWorm() : earthworm()
}

// (A tile long, and drawn much smaller: so about as fine as the player once it is.)
const BUG_FINE = 1.5
// A worm's body, winding along the ground: `wide` its winding, `turns` how many times it goes over and back.
const winding = (wide: number, turns: number): Array<readonly [number, number]> =>
  Array.from({ length: 19 }, (_, k) => [k / 18 - 0.5, Math.sin((k / 18) * Math.PI * 2 * turns + 0.4) * wide] as const)
// (Round at its ends, and thinner towards its tail.)
const tapering =
  (thick: number, tail: number) =>
  (along: number): number =>
    thick * (tail + (1 - tail) * Math.min(1, along * 1.6)) * Math.min(1, 0.35 + Math.sqrt(Math.min(along, 1 - along) * 9))
const painted = (made: PaintedModel): THREE.Group => group(made.mesh())

// An earthworm: thin, pink and smooth, faintly ringed, with the paler band round it behind its head.
function earthworm(): THREE.Group {
  const pink = shades(0xf29a94)
  return painted(
    crawling(
      new PaintedModel(),
      winding(0.15, 1.1),
      tapering(0.15, 0.55),
      (along, up, pixel) => {
        const band = along > 0.66 && along < 0.8
        return tone(pink, 3.6 + up * 1.7 + (band ? 1.4 : 0) - (along > 0.94 ? 1.2 : 0) - (!band && pixel % 3 === 0 ? 1 : 0))
      },
      { fine: BUG_FINE * 1.2 },
    ),
  )
}

// A sand worm: fat and sandy, in broad rings, dark round its mouth.
function sandWorm(): THREE.Group {
  const sandy = shades(0xe8b878)
  return painted(
    crawling(
      new PaintedModel(),
      winding(0.12, 0.8),
      tapering(0.27, 0.5),
      (along, up, pixel) =>
        along > 0.93 ? tone(sandy, 0) : tone(sandy, 3.8 + up * 1.8 - (pixel % 4 === 0 ? 1.7 : pixel % 4 === 1 ? -0.5 : 0) - (along > 0.86 ? 1 : 0)),
      { fine: BUG_FINE },
    ),
  )
}

// A beetle: a chestnut shell split down its back, shining on one side, a blue-black head and neck, six legs and two
// feelers.
function beetle(): THREE.Group {
  const [shell, ink] = [shades(0xa85a28), shades(0x3c385c)]
  const made = lumped(
    new PaintedModel(),
    [
      [
        [-0.12, 0.13, 0],
        [0.7, 0.36, 0.58],
      ],
      [
        [0.25, 0.12, 0],
        [0.26, 0.28, 0.44],
      ],
      [
        [0.41, 0.1, 0],
        [0.2, 0.2, 0.26],
      ],
    ],
    (k, face, on, { z }) => {
      if (k > 0) return tone(ink, (k === 1 ? 2.4 : 1.4) + on.y * 1.4 + (k === 1 && on.z < -0.2 && on.y > 0.4 ? 2 : 0))
      if (z === 0 && face === 'top') return tone(shell, 0)
      const shine = Math.hypot(on.x - 0.3, on.z + 0.42) < 0.26 ? 2.4 : 0
      return tone(shell, 2.4 + on.y * 1.8 - on.z * 0.7 + shine)
    },
    { fine: BUG_FINE * 0.9 },
  )
  const dark: Fill = { show: partOf(INK_BLACK, 0, 0, 1, 1) }
  for (const side of [-1, 1]) {
    // (Each leg out and down to its foot, those in front reaching forward, those behind back.)
    for (const [along, reach] of [
      [0.2, 0.16],
      [-0.04, 0.02],
      [-0.26, -0.16],
    ] as const) {
      made.stick([along, 0.1, side * 0.2], [along + reach * 0.5, 0.12, side * 0.36], 0.055, dark, undefined, 4)
      made.stick([along + reach * 0.5, 0.12, side * 0.36], [along + reach, 0, side * 0.44], 0.045, dark, undefined, 4)
    }
    made.stick([0.48, 0.13, side * 0.07], [0.64, 0.17, side * 0.17], 0.04, dark, undefined, 4)
  }
  return painted(made)
}
const INK_BLACK = painting(2, 2, (on) => on.fill(0, 0, 2, 2, tone(shades(0x34304e), 0)))

// A worker bee: a striped body, black and gold, a small dark head, and two pale, see-through wings. It flies, and the
// view bobs it.
export function bee(): THREE.Group {
  return beeModel(0.32, 0xf2b61c)
}

// A queen bee: bigger, with a longer, richer gold body.
const BEE_FINE = 3
export function queenBee(): THREE.Group {
  const made = beeModel(0.5, 0xe0961a)
  made.add(part(box(), 0xf6d860, [0.13, 0.62, 0], [0.09, 0.05, 0.09]))
  return paintCreature(made, BEE_FINE)
}

function beeModel(length: number, gold: number): THREE.Group {
  const [dark, thick] = [0x2a2218, length * 0.46]
  // Banded, black and gold, from its tail to its head, and thickest in the middle.
  const made = group(
    ...[0.72, 1, 1, 0.9].map((big, k) => part(box(), k % 2 ? gold : dark, [length * (-0.42 + k * 0.18), 0.5, 0], [length * 0.18, thick * big, thick * big])),
    part(box(), dark, [length * 0.28, 0.51, 0], [length * 0.24, thick * 0.7, thick * 0.74]),
    ...[-1, 1].map((side) => part(box(), 0xe8dcc0, [length * 0.34, 0.53, side * thick * 0.33], [length * 0.12, length * 0.12, length * 0.08])),
  )
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(box(), BEE_WING)
    wing.position.set(0, 0.5 + length * 0.3, side * length * 0.26)
    wing.scale.set(length * 0.36, length * 0.05, length * 0.36)
    wing.rotation.x = side * 0.4
    wing.name = 'wing'
    made.add(wing)
  }
  return paintCreature(made, BEE_FINE)
}

// Lit (not glowing): as dark as the bee at night.
const BEE_WING = new THREE.MeshStandardMaterial({ color: 0xf0f6ff, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.4, metalness: 0 })
