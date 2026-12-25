import * as THREE from 'three'
import { ball, blob, box, capsule, cone, cylinder, geometry, group, lump, material, PALETTE, part, pivot, roundBall, soft, stick } from './parts.ts'

// Animals, pets and bugs.

// The animals, each as a male or a female, told apart at a glance: a bull is dark, broad and long-horned, a cow pied
// with an udder; a rooster has a tall red comb, wattles and a sweeping dark tail, a hen a small comb and brown
// feathers; a buck has antlers and a dark neck, a doe none; a male wolf is bigger and darker with a heavy mane, a female
// slighter and paler.
export function cow(male: boolean): THREE.Group {
  const coat = male ? PALETTE.bull : PALETTE.cowWhite
  const made = group(
    part(box(), coat, [0, 0.57, 0], male ? [0.96, 0.48, 0.52] : [0.9, 0.42, 0.45]),
    part(box(), PALETTE.cowWhite === coat ? PALETTE.cowPatch : PALETTE.bullDark, [-0.1, 0.64, male ? 0.261 : 0.226], [0.3, 0.22, 0.01]),
    part(box(), PALETTE.cowWhite === coat ? PALETTE.cowPatch : PALETTE.bullDark, [0.2, 0.54, male ? -0.261 : -0.226], [0.26, 0.2, 0.01]),
    part(box(), coat, [0.54, 0.7, 0], [0.32, 0.32, 0.34]),
    part(box(), PALETTE.pink, [0.71, 0.64, 0], [0.06, 0.16, 0.22]),
    part(box(), coat, [-0.5, 0.57, 0], [0.04, 0.32, 0.04], [0, 0, 0.3]),
  )
  if (male) {
    // Long horns sweeping out and then forward and up, a hump of muscle, and a ring in the nose.
    for (const side of [-1, 1]) made.add(...cowHorn(side, [0.5, 0.84, 0.15], [0.47, 0.87, 0.47], [0.66, 1.08, 0.44], 0.085, 0.016))
    made.add(part(box(), coat, [0.28, 0.86, 0], [0.3, 0.14, 0.4]))
    made.add(part(cylinder(8), PALETTE.ring, [0.75, 0.6, 0], [0.09, 0.02, 0.09], [0, 0, Math.PI / 2]))
  } else {
    // Shorter horns, out a little and curving up.
    for (const side of [-1, 1]) made.add(...cowHorn(side, [0.5, 0.85, 0.13], [0.49, 0.89, 0.28], [0.56, 1.03, 0.27], 0.055, 0.012))
    made.add(part(box(), PALETTE.pink, [-0.1, 0.32, 0], [0.22, 0.1, 0.2]))
  }
  for (const [lx, lz] of [
    [-0.32, -0.15],
    [-0.32, 0.15],
    [0.32, -0.15],
    [0.32, 0.15],
  ])
    made.add(part(box(), coat, [lx, 0.17, lz], [0.11, 0.34, 0.11]))
  return made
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

export function chicken(male: boolean): THREE.Group {
  const feathers = male ? PALETTE.chicken : PALETTE.hen
  const made = group(
    part(ball(), feathers, [0, 0.3, 0], [0.42, 0.32, 0.3]),
    part(ball(), feathers, [0.18, 0.48, 0], [0.2, 0.22, 0.2]),
    part(cone(4), PALETTE.beak, [0.31, 0.47, 0], [0.06, 0.12, 0.06], [0, 0, -Math.PI / 2]),
    part(cylinder(4), PALETTE.beak, [0, 0.08, -0.07], [0.03, 0.16, 0.03]),
    part(cylinder(4), PALETTE.beak, [0, 0.08, 0.07], [0.03, 0.16, 0.03]),
  )
  if (male) {
    // A tall comb, long wattles, a copper neck, and a high, sweeping tail of dark feathers.
    made.add(part(box(), PALETTE.comb, [0.17, 0.66, 0], [0.18, 0.16, 0.035]))
    made.add(part(box(), PALETTE.comb, [0.27, 0.37, 0], [0.05, 0.13, 0.04]))
    made.add(part(ball(), PALETTE.rooster, [0.12, 0.42, 0], [0.18, 0.18, 0.22]))
    made.add(part(box(), PALETTE.roosterTail, [-0.26, 0.52, 0], [0.08, 0.36, 0.05], [0, 0, 0.55]))
    made.add(part(box(), PALETTE.roosterTailGreen, [-0.32, 0.5, 0.04], [0.06, 0.3, 0.04], [0, 0, 0.9]))
    made.add(part(box(), PALETTE.roosterTail, [-0.3, 0.46, -0.04], [0.06, 0.28, 0.04], [0, 0, 1.15]))
  } else {
    made.add(part(box(), PALETTE.comb, [0.18, 0.61, 0], [0.09, 0.05, 0.03]))
    made.add(part(box(), feathers, [-0.22, 0.38, 0], [0.12, 0.16, 0.18], [0, 0, 0.5]))
  }
  return made
}

// A deer: slender and long-legged, with a pale belly and tail; a buck darker at the neck, with antlers. Jointed so it
// can walk and run (see `gaitDeer` in creature-poses.ts): all of it hangs from the middle of its back (`body`), so it can rise
// and pitch; its neck and head from the base of the neck (`head`); its tail from its rump (`tail`); and each straight
// leg from the hip or shoulder (`leg-fl`, `leg-fr`, `leg-hl`, `leg-hr`: front or hind, left or right).
export function deer(male: boolean): THREE.Group {
  // Antlers: a tall beam and three tines each side.
  const antlers = male
    ? [-1, 1].flatMap((side) => [
        part(cylinder(4), PALETTE.antler, [0.44, 1.3, side * 0.1], [0.03, 0.36, 0.03], [side * -0.45, 0, 0.15]),
        part(cylinder(4), PALETTE.antler, [0.52, 1.34, side * 0.14], [0.022, 0.16, 0.022], [0, 0, -0.7]),
        part(cylinder(4), PALETTE.antler, [0.47, 1.45, side * 0.19], [0.022, 0.14, 0.022], [side * -0.3, 0, -0.5]),
        part(cylinder(4), PALETTE.antler, [0.4, 1.47, side * 0.17], [0.02, 0.12, 0.02], [side * -0.6, 0, 0.3]),
      ])
    : []
  const head = pivot(
    [0.28, 0.76, 0],
    // The neck, leaning forward, and the head.
    part(box(), male ? PALETTE.deerDark : PALETTE.deer, [0.36, 0.86, 0], male ? [0.18, 0.36, 0.18] : [0.12, 0.34, 0.12], [0, 0, -0.45]),
    part(box(), PALETTE.deer, [0.5, 1.02, 0], [0.24, 0.15, 0.15]),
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
    const leg = pivot([lx, 0.52, lz], part(box(), PALETTE.deer, [lx, 0.26, lz], [0.07, 0.52, 0.07]))
    leg.name = `leg-${name}`
    return leg
  })
  const body = pivot(
    [0, 0.66, 0],
    part(box(), PALETTE.deer, [0, 0.66, 0], male ? [0.76, 0.32, 0.32] : [0.68, 0.28, 0.28]),
    part(box(), PALETTE.deerBelly, [0, 0.52, 0], [0.6, 0.04, 0.26]),
    head,
    tail,
    ...legs,
  )
  body.name = 'body'
  return group(body)
}

// A wolf: grey, low and long, with a pointed muzzle, pricked ears and a bushy tail; a male bigger and darker, with a
// heavy mane, a female slighter and paler.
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
  return made
}

// ---- pets

// The pets (see pets.ts), each made to look like its picture and about a tile tall (drawn at its `size`), facing +x.
// Each has named parts the view moves (see posePet in creature-poses.ts): `body` (all that bobs, leans and squashes), and
// its limbs; and each is soft and round, to be cute.

// A straw golem, after its icon (icons/pets/straw-golem.png): one smooth, plump bundle of golden straw, round below
// and drawn up to a tied topknot, bound with twine at its neck and its waist, its hem flaring a little over its feet;
// two dark oval eyes, and soft round stubs for arms (`arm-l`, `arm-r`, from the shoulder) and legs (`leg-l`,
// `leg-r`, from the hip). Smooth all over, with no single straws.
const GOLEM_PROFILE: Array<[number, number]> = [
  [0, 0.2],
  [0.2, 0.21],
  [0.3, 0.25],
  [0.33, 0.33],
  [0.335, 0.45],
  [0.32, 0.56],
  [0.28, 0.66],
  [0.21, 0.76],
  [0.14, 0.84],
  [0.09, 0.9],
  [0, 0.93],
]
export function petStrawGolem(): THREE.Group {
  const straw = 0xd9a94a
  const strawDark = 0xb88534
  const strawLight = 0xeccb72
  const twine = 0x6e4b25
  const hole = 0x1d140c
  const shape = geometry(
    'strawGolem',
    () =>
      new THREE.LatheGeometry(
        GOLEM_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)),
        20,
      ),
  )
  const hem = geometry('strawGolemHem', () => new THREE.CylinderGeometry(0.33, 0.355, 1, 20))
  const bodyMesh = soft(shape, straw, [0, 0, 0])
  const body = group(
    bodyMesh,
    // The hem, flaring a little.
    soft(hem, strawDark, [0, 0.215, 0], [1, 0.05, 1]),
    // Twine at its waist and its neck.
    soft(cylinder(20), twine, [0, 0.3, 0], [0.665, 0.04, 0.665]),
    soft(cylinder(16), twine, [0, 0.82, 0], [0.31, 0.035, 0.31]),
    // The topknot above the neck: a lighter tuft, flaring out.
    soft(
      geometry(
        'strawGolemTuft',
        () =>
          new THREE.LatheGeometry(
            [
              [0, 0],
              [0.05, 0],
              [0.1, 0.05],
              [0.14, 0.11],
              [0.12, 0.15],
              [0, 0.17],
            ].map(([r, y]) => new THREE.Vector2(r, y)),
            14,
          ),
      ),
      strawLight,
      [0, 0.83, 0],
    ),
    // Its eyes: two dark ovals, a little apart.
    soft(roundBall(), hole, [0.305, 0.53, -0.09], [0.04, 0.11, 0.07]),
    soft(roundBall(), hole, [0.305, 0.53, 0.09], [0.04, 0.11, 0.07]),
  )
  body.name = 'body'
  for (const [name, side] of [
    ['arm-l', -1],
    ['arm-r', 1],
  ] as const) {
    // A short, soft bundle hanging at its side, tied near its end.
    const arm = pivot(
      [0.02, 0.56, 0.3 * side],
      soft(capsule(), straw, [0.02, 0.42, 0.36 * side], [0.14, 0.24, 0.14]),
      soft(cylinder(12), twine, [0.02, 0.36, 0.375 * side], [0.145, 0.03, 0.145]),
    )
    arm.children[0].rotation.x = 0.25 * side
    arm.children[1].rotation.x = 0.25 * side
    arm.name = name
    body.add(arm)
  }
  const made = group(body)
  for (const [name, side] of [
    ['leg-l', -1],
    ['leg-r', 1],
  ] as const) {
    const leg = pivot([0, 0.2, 0.13 * side], soft(capsule(), strawDark, [0, 0.09, 0.13 * side], [0.13, 0.17, 0.13]))
    leg.name = name
    made.add(leg)
  }
  return made
}

// A wolf pup: a dark, soft coat with a pale chest and muzzle, a big head (`head`, from the neck) with pointed ears and
// bright eyes, a fluffy tail with a pale tip (`tail`, from its root, which wags), and four short legs (`leg-fl`,
// `leg-fr`, `leg-bl`, `leg-br`, from the shoulder and hip).
export function petWolf(): THREE.Group {
  const coat = 0x4d4d6e
  const coatDark = 0x34344c
  const pale = 0xe8eaf2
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
  return made
}

// A pet's model by its kind (a little box for one with none).
export function pet(kind: string): THREE.Group {
  if (kind === 'straw-golem') return petStrawGolem()
  if (kind === 'pet-wolf') return petWolf()
  return group(part(box(), 0xd0a060, [0, 0.3, 0], [0.5, 0.6, 0.5]))
}

// A spider of the desert, cartoonish: a huge round abdomen, striped, a small head with two big eyes (and little ones
// round them) and a pair of fangs, and eight thick legs arched high at the knee, each knee a knob. A male is slighter,
// with a pale stripe. Each leg turns about its hip, named (`leg-l-0` to `leg-r-3`, front first; r is its right, +z) to
// walk (see gaitCrawler in creature-poses.ts).
export function spider(male: boolean): THREE.Group {
  const coat = male ? 0x9a7a4a : 0x7a5a34
  const stripe = male ? 0xd8b878 : 0x4a3220
  const dark = 0x3a2a1a
  const made = group(
    // The abdomen: big, round, tipped up a little at the back, striped across.
    part(ball(), coat, [-0.26, 0.38, 0], [0.64, 0.56, 0.58], [0, 0, -0.25]),
    part(ball(), stripe, [-0.26, 0.38, 0], [0.46, 0.58, 0.6], [0, 0, -0.25]),
    part(ball(), coat, [-0.26, 0.38, 0], [0.28, 0.6, 0.61], [0, 0, -0.25]),
    // The head, small, low before it.
    part(ball(), coat, [0.1, 0.24, 0], [0.24, 0.2, 0.24]),
    // Two dark eyes, and four little ones round them.
    part(ball(), 0x1a1410, [0.21, 0.3, -0.05], [0.06, 0.065, 0.06]),
    part(ball(), 0x1a1410, [0.21, 0.3, 0.05], [0.06, 0.065, 0.06]),
    ...(
      [
        [0.17, 0.35, -0.1],
        [0.17, 0.35, 0.1],
        [0.2, 0.25, -0.09],
        [0.2, 0.25, 0.09],
      ] as const
    ).map((at) => part(ball(), 0x1a1410, [...at], [0.03, 0.03, 0.03])),
    // Fangs.
    part(cone(4), 0xe8dcc0, [0.21, 0.16, -0.035], [0.03, 0.07, 0.03], [0, 0, Math.PI]),
    part(cone(4), 0xe8dcc0, [0.21, 0.16, 0.035], [0.03, 0.07, 0.03], [0, 0, Math.PI]),
  )
  // Four legs each side: up from the body, arched high to a knob of a knee, and down to a point on the ground.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const along = 0.2 - i * 0.13
      const hip: [number, number, number] = [0.06 - i * 0.03, 0.24, side * 0.1]
      const knee: [number, number, number] = [along + 0.02, 0.46, side * 0.3]
      const foot: [number, number, number] = [along + (i < 2 ? 0.14 : -0.1), 0.02, side * 0.46]
      const leg = pivot(
        hip,
        stick(dark, hip, knee, 0.08, 6),
        part(ball(), coat, knee, [0.12, 0.12, 0.12]),
        stick(dark, knee, foot, 0.07, 6),
        part(ball(), dark, foot, [0.07, 0.05, 0.07]),
      )
      leg.name = `leg-${side > 0 ? 'r' : 'l'}-${i}`
      made.add(leg)
    }
  }
  return made
}

// A scarab of the desert, cartoonish: a beetle with a huge, high-domed back of hard wing cases, split down the middle,
// shining, and swelling out round and full behind; a little dome of a thorax before it, rimmed; a small head with a
// broad toothed scoop and two big eyes; clubbed feelers; and six short, stout legs, each knee a knob. A male is dark
// green-black, with a great horn curving up off his head and a short one on his thorax; a female is bronze-brown,
// hornless. Its body (`body`, turning about the middle of its shell) curls up and rolls, and each leg turns about its
// hip, named as a spider's are (`leg-l-0` to `leg-r-2`, front first), to walk and to be drawn in (see creature-poses.ts).
export function scarab(male: boolean): THREE.Group {
  const shell = male ? 0x1f3a36 : 0x5e4426
  const sheen = male ? 0x4f9a84 : 0xb88a4a
  const rim = male ? 0x2c524a : 0x7a5a32
  const dark = 0x1c1712
  const body = pivot(
    [-0.12, 0.34, 0],
    // The wing cases: a big, high dome, fuller behind, its rim a band round its foot.
    part(ball(), shell, [-0.08, 0.35, 0], [0.64, 0.62, 0.6]),
    part(ball(), shell, [-0.26, 0.32, 0], [0.5, 0.56, 0.58]),
    part(ball(), rim, [-0.14, 0.17, 0], [0.8, 0.14, 0.64]),
    // (The split: thin slices of the dome and its back a little bigger than them, so it follows the curve.)
    part(ball(), dark, [-0.08, 0.35, 0], [0.648, 0.628, 0.02]),
    part(ball(), dark, [-0.26, 0.32, 0], [0.508, 0.568, 0.02]),
    // Where the light catches it, either side of the split.
    part(ball(), sheen, [-0.04, 0.6, -0.13], [0.24, 0.08, 0.13], [0, 0, -0.15]),
    part(ball(), sheen, [-0.04, 0.6, 0.13], [0.24, 0.08, 0.13], [0, 0, -0.15]),
    part(ball(), 0xffffff, [0.02, 0.635, -0.13], [0.07, 0.03, 0.05], [0, 0, -0.3]),
    // The thorax, rimmed.
    part(ball(), shell, [0.22, 0.26, 0], [0.22, 0.22, 0.36]),
    part(ball(), rim, [0.22, 0.2, 0], [0.25, 0.08, 0.39]),
    part(ball(), sheen, [0.24, 0.33, 0], [0.09, 0.04, 0.16]),
    // The head, a broad scoop toothed along its front, and dark eyes at its sides.
    part(ball(), dark, [0.34, 0.16, 0], [0.14, 0.1, 0.24]),
    ...[-0.08, -0.027, 0.027, 0.08].map((z) => part(cone(3), dark, [0.415, 0.15, z], [0.03, 0.05, 0.03], [0, 0, -Math.PI / 2])),
    part(ball(), 0x101010, [0.37, 0.2, -0.1], [0.05, 0.05, 0.04]),
    part(ball(), 0x101010, [0.37, 0.2, 0.1], [0.05, 0.05, 0.04]),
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
  return made
}

// A bug a spade turned up (see bugs.ts), by its kind, a tile long along +x (its head that way), low on the ground (the
// view scales it to its size): an earthworm, a pink worm of beads, darker round its middle; a sand worm, the same,
// thicker and sandy, with a dark mouth; a beetle, a domed dark green shell split down its back, a dark head and six
// thin legs.
export function bug(kind: string): THREE.Group {
  if (kind === 'beetle') return beetle()
  return worm(
    kind === 'sand-worm' ? { body: 0xd6b47a, band: 0xb08850, thick: 0.2, mouth: 0x4a2e1c } : { body: 0xe08f8f, band: 0xc0646c, thick: 0.15, mouth: 0xb05660 },
  )
}

function worm(look: { body: number; band: number; thick: number; mouth: number }): THREE.Group {
  const made = group()
  const beads = 7
  for (let i = 0; i < beads; i++) {
    const along = -0.45 + (0.9 * i) / (beads - 1)
    // Thinner to the tail, a wiggle side to side along it.
    const thick = look.thick * (0.7 + 0.3 * (i / (beads - 1)))
    const side = Math.sin(i * 1.3) * 0.05
    made.add(part(ball(), i === 3 ? look.band : look.body, [along, thick / 2, side], [0.2, thick, thick]))
  }
  made.add(part(ball(), look.mouth, [0.52, look.thick / 2, Math.sin(6 * 1.3) * 0.05], [0.05, look.thick * 0.5, look.thick * 0.5]))
  return made
}

function beetle(): THREE.Group {
  const shell = 0x2f4a2c
  const made = group(
    part(ball(), shell, [-0.05, 0.16, 0], [0.75, 0.3, 0.55]),
    part(box(), 0x1a2618, [-0.05, 0.29, 0], [0.7, 0.03, 0.03]),
    part(ball(), 0x1c1a16, [0.38, 0.12, 0], [0.22, 0.16, 0.24]),
  )
  for (const side of [-1, 1]) {
    for (const along of [-0.25, 0, 0.25]) made.add(stick(0x1c1a16, [along, 0.1, side * 0.22], [along + 0.08, 0.01, side * 0.42], 0.035, 4))
    made.add(stick(0x1c1a16, [0.45, 0.16, side * 0.06], [0.6, 0.2, side * 0.14], 0.025, 4))
  }
  return made
}

// A worker bee: a striped body, black and gold, a small dark head, and two pale, see-through wings. It flies, and the
// view bobs it.
export function bee(): THREE.Group {
  return beeModel(0.32, 0xf2b61c)
}

// A queen bee: bigger, with a longer, richer gold body.
export function queenBee(): THREE.Group {
  const made = beeModel(0.5, 0xe0961a)
  made.add(part(box(), 0xf6d860, [0, 0.62, 0], [0.1, 0.03, 0.1]))
  return made
}

function beeModel(length: number, gold: number): THREE.Group {
  const made = group(
    part(ball(), gold, [-length * 0.15, 0.5, 0], [length * 0.7, length * 0.45, length * 0.45]),
    part(box(), 0x1e1a14, [-length * 0.12, 0.5, 0], [length * 0.12, length * 0.47, length * 0.47]),
    part(box(), 0x1e1a14, [-length * 0.32, 0.5, 0], [length * 0.1, length * 0.4, length * 0.4]),
    part(ball(), 0x2a2218, [length * 0.28, 0.52, 0], [length * 0.28, length * 0.28, length * 0.28]),
  )
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(blob(), BEE_WING)
    wing.position.set(0, 0.5 + length * 0.3, side * length * 0.22)
    wing.scale.set(length * 0.5, length * 0.06, length * 0.4)
    wing.rotation.x = side * 0.4
    wing.name = 'wing'
    made.add(wing)
  }
  return made
}

// Lit (not glowing): as dark as the bee at night.
const BEE_WING = new THREE.MeshStandardMaterial({ color: 0xf0f6ff, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.4, metalness: 0 })
