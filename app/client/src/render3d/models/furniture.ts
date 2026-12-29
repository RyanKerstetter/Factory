import * as THREE from 'three'
import {
  ball,
  blob,
  box,
  cone,
  cylinder,
  FURNITURE,
  geometry,
  glowing,
  group,
  lump,
  merged,
  PALETTE,
  part,
  type Piece,
  roundedSlab,
  soft,
  stick,
  turned,
  wood,
} from './parts.ts'
import { wear } from './people.ts'

// Furniture and what else is put down to use: tables, chairs, beds, the straw mat, the sleeping bag, the torch,
// the chest, the target dummy and the armour stand.

// A turned leg `height` tall (scaled from one a unit tall): a foot, a bulb low down, a ring, a slim shaft, a ring and a
// collar at the top, where it meets the apron.
const LEG_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.034, 0],
  [0.04, 0.03],
  [0.03, 0.07],
  [0.026, 0.14],
  [0.042, 0.24],
  [0.046, 0.3],
  [0.03, 0.37],
  [0.024, 0.46],
  [0.022, 0.62],
  [0.03, 0.7],
  [0.034, 0.74],
  [0.026, 0.78],
  [0.032, 0.82],
  [0.032, 1],
  [0, 1],
]
function leg(at: [number, number], height: number): THREE.Mesh {
  return wood(turned('leg', LEG_PROFILE), FURNITURE.leg, [at[0], 0, at[1]], [1, height, 1])
}
// A table top: one smooth slab, its rounded edge a little darker, and a moulding under it.
function tableTop(y: number, width: number, depth: number, thick: number): THREE.Object3D[] {
  return [
    wood(roundedSlab(width, thick, depth, 0.02), FURNITURE.top, [0, y, 0]),
    wood(roundedSlab(width - 0.05, 0.02, depth - 0.05, 0.008), FURNITURE.edge, [0, y - thick / 2 - 0.008, 0]),
  ]
}
// An apron round under a top, with a carved drop hanging from the middle of its long sides.
function apron(y: number, width: number, depth: number, tall: number): THREE.Object3D[] {
  const made: THREE.Object3D[] = []
  for (const z of [-depth / 2, depth / 2]) made.push(wood(roundedSlab(width, tall, 0.035, 0.008), FURNITURE.edge, [0, y, z]))
  for (const x of [-width / 2, width / 2]) made.push(wood(roundedSlab(0.035, tall, depth, 0.008), FURNITURE.edge, [x, y, 0]))
  for (const z of [-depth / 2, depth / 2]) {
    // The drop: a half disc under the apron, and a bead below it.
    made.push(
      wood(
        geometry('drop', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 1, false, -Math.PI / 2, Math.PI)),
        FURNITURE.edge,
        [0, y - tall / 2, z],
        [0.14, 0.035, 0.14],
        [Math.PI / 2, 0, 0],
      ),
    )
    made.push(
      wood(
        geometry('bead', () => new THREE.SphereGeometry(0.5, 10, 8)),
        FURNITURE.ring,
        [0, y - tall / 2 - 0.075, z],
        [0.04, 0.04, 0.04],
      ),
    )
  }
  return made
}

// A table, after its icon (icons/buildings/furniture/table.png): a smooth top nearly as big as its tile on four turned
// legs, an apron under it with a carved drop in the middle of each long side.
export function table(): THREE.Group {
  const made = group(...tableTop(0.565, 0.94, 0.86, 0.06), ...apron(0.49, 0.8, 0.72, 0.08))
  for (const [x, z] of [
    [-0.4, -0.36],
    [0.4, -0.36],
    [-0.4, 0.36],
    [0.4, 0.36],
  ] as const)
    made.add(leg([x, z], 0.535))
  return made
}

// A low table, after its icon (icons/buildings/furniture/low-table.png): the same, long and low, on short turned legs.
export function lowTable(): THREE.Group {
  const made = group(...tableTop(0.33, 0.96, 0.78, 0.055), ...apron(0.265, 0.82, 0.64, 0.065))
  for (const [x, z] of [
    [-0.41, -0.32],
    [0.41, -0.32],
    [-0.41, 0.32],
    [0.41, 0.32],
  ] as const)
    made.add(leg([x, z], 0.3))
  return made
}

// A round table, after its icon (icons/buildings/furniture/round-table.png): a round top nearly as wide as its tile on
// one turned post, bulbs and rings up it, standing on four feet curving out to the ground.
const PEDESTAL_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.09, 0],
  [0.09, 0.04],
  [0.06, 0.07],
  [0.05, 0.1],
  [0.075, 0.16],
  [0.08, 0.2],
  [0.05, 0.25],
  [0.04, 0.3],
  [0.055, 0.34],
  [0.06, 0.37],
  [0.04, 0.4],
  [0.035, 0.46],
  [0.06, 0.5],
  [0.07, 0.53],
  [0, 0.53],
]
export function roundTable(): THREE.Group {
  const made = group(
    wood(
      geometry('roundTop', () => new THREE.CylinderGeometry(0.47, 0.47, 0.06, 40)),
      FURNITURE.top,
      [0, 0.565, 0],
    ),
    // The rounded edge round the top, a little darker.
    wood(
      geometry('roundEdge', () => new THREE.TorusGeometry(0.47, 0.03, 8, 48).rotateX(Math.PI / 2)),
      FURNITURE.edge,
      [0, 0.565, 0],
    ),
    wood(
      geometry('roundMoulding', () => new THREE.CylinderGeometry(0.36, 0.36, 0.03, 32)),
      FURNITURE.edge,
      [0, 0.52, 0],
    ),
    wood(turned('pedestal', PEDESTAL_PROFILE), FURNITURE.leg, [0, 0, 0]),
  )
  // The feet: each a curve out from the foot of the post down to the ground, ending in a small pad.
  for (let i = 0; i < 4; i++) {
    const turn = (i / 4) * Math.PI * 2 + Math.PI / 4
    const foot = new THREE.Group()
    foot.add(wood(roundedSlab(0.3, 0.06, 0.07, 0.025), FURNITURE.leg, [0.17, 0.06, 0], [1, 1, 1], [0, 0, -0.28]))
    foot.add(wood(roundedSlab(0.08, 0.035, 0.08, 0.015), FURNITURE.ring, [0.32, 0.018, 0]))
    foot.rotation.y = -turn
    made.add(foot)
  }
  return made
}

// A chair, after its icon (icons/buildings/furniture/chair.png), facing south (towards the camera): a smooth seat on
// turned legs, stretchers between them, and a tall back of turned spindles between two posts under a curved crest rail
// pierced with a row of holes.
const POST_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.03, 0],
  [0.034, 0.03],
  [0.024, 0.08],
  [0.022, 0.3],
  [0.032, 0.36],
  [0.024, 0.4],
  [0.021, 0.62],
  [0.028, 0.66],
  [0.021, 0.7],
  [0.021, 0.9],
  [0.032, 0.94],
  [0.028, 0.98],
  [0, 1],
]
export function chair(): THREE.Group {
  const back = -0.19
  const rail = (): THREE.BufferGeometry => geometry('rail', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10))
  const made = group(
    wood(roundedSlab(0.48, 0.05, 0.46, 0.02), FURNITURE.top, [0, 0.36, 0.02]),
    wood(roundedSlab(0.44, 0.02, 0.42, 0.008), FURNITURE.edge, [0, 0.327, 0.02]),
  )
  // Front legs, and the back posts running on up into the back.
  for (const x of [-0.2, 0.2]) {
    made.add(leg([x, 0.21], 0.33))
    made.add(wood(turned('post', POST_PROFILE), FURNITURE.leg, [x, 0, back], [1, 0.98, 1]))
  }
  // Stretchers between the legs, low down.
  for (const x of [-0.2, 0.2]) made.add(wood(rail(), FURNITURE.leg, [x, 0.1, 0.01], [0.022, 0.4, 0.022], [Math.PI / 2, 0, 0]))
  made.add(wood(rail(), FURNITURE.leg, [0, 0.1, 0.21], [0.022, 0.4, 0.022], [0, 0, Math.PI / 2]))
  // The back: three turned spindles from a lower rail up to the crest.
  made.add(wood(roundedSlab(0.4, 0.04, 0.035, 0.012), FURNITURE.edge, [0, 0.44, back]))
  for (const x of [-0.1, 0, 0.1]) made.add(wood(turned('post', POST_PROFILE), FURNITURE.ring, [x, 0.44, back], [0.7, 0.4, 0.7]))
  // The crest rail: a slab with a curved top, pierced with a row of holes.
  made.add(wood(roundedSlab(0.44, 0.1, 0.045, 0.015), FURNITURE.top, [0, 0.89, back]))
  made.add(
    wood(
      geometry('crest', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, false, Math.PI / 2, Math.PI)),
      FURNITURE.top,
      [0, 0.94, back],
      [0.36, 0.045, 0.06],
      [Math.PI / 2, 0, 0],
    ),
  )
  for (const x of [-0.12, -0.04, 0.04, 0.12]) made.add(part(box(), FURNITURE.dark, [x, 0.89, back + 0.024], [0.035, 0.035, 0.006]))
  return made
}

// A target dummy: a post driven into the ground, a sack stuffed with straw for a body tied round with rope, a crossbar
// for arms with straw sticking out of the ends, a sack for a head, and a red target painted on its chest (facing the
// camera). It sways when hit, like a plant (see `shakes`).
export function targetDummy(): THREE.Group {
  const sack = 0xc9b07a
  const sackDark = 0xa88f5c
  const rope = 0x8a6a3e
  const red = 0xb8322c
  return group(
    // The post, and a stake either side at its foot.
    part(box(), PALETTE.wood, [0, 0.4, 0], [0.08, 0.8, 0.08]),
    part(box(), PALETTE.woodLight, [0, 0.03, 0], [0.26, 0.06, 0.1]),
    // The crossbar for arms, the straw poking out of each end.
    part(box(), PALETTE.wood, [0, 0.78, 0], [0.62, 0.06, 0.06]),
    part(box(), PALETTE.straw, [-0.34, 0.78, 0], [0.08, 0.1, 0.1]),
    part(box(), PALETTE.straw, [0.34, 0.78, 0], [0.08, 0.1, 0.1]),
    // The body, a stuffed sack, tied round at the waist and the neck.
    part(box(), sack, [0, 0.62, 0], [0.34, 0.42, 0.26]),
    part(box(), rope, [0, 0.45, 0], [0.36, 0.035, 0.28]),
    part(box(), rope, [0, 0.83, 0], [0.2, 0.035, 0.18]),
    // Straw sticking out under the body.
    part(box(), PALETTE.straw, [0, 0.38, 0], [0.24, 0.08, 0.18]),
    // The head, a smaller sack, with stitched eyes.
    part(box(), sack, [0, 0.98, 0], [0.24, 0.24, 0.22]),
    part(box(), sackDark, [-0.05, 1.0, 0.112], [0.04, 0.04, 0.01]),
    part(box(), sackDark, [0.05, 1.0, 0.112], [0.04, 0.04, 0.01]),
    // The target on its chest: rings of red and straw.
    part(box(), red, [0, 0.64, 0.131], [0.22, 0.22, 0.01]),
    part(box(), sack, [0, 0.64, 0.136], [0.14, 0.14, 0.01]),
    part(box(), red, [0, 0.64, 0.141], [0.06, 0.06, 0.01]),
  )
}

// An armour stand, after its icon (icons/buildings/furniture/armor-stand.png): a wooden post on three splayed feet, a
// crossbar at the shoulders with its ends turned up, and a round knob for a head; dressed in what is on it (`worn`:
// head, body and feet, each an item's key and colour, or nothing) as a player is (see `wear`): a helmet on the knob,
// body armour on the post and crossbar, boots standing at its foot. Made facing +x, as a player is, and turned to face
// the camera.
export function armorStand(worn: ReadonlyArray<{ key: string; color: number } | undefined> = []): THREE.Group {
  const stand = group(
    // The post, from its feet up to the knob, with a collar where the feet meet it.
    part(cylinder(8), PALETTE.wood, [0, 0.46, 0], [0.055, 0.84, 0.055]),
    part(cylinder(8), PALETTE.barkDark, [0, 0.15, 0], [0.085, 0.05, 0.085]),
    // The crossbar at the shoulders, its ends turned up.
    part(box(), PALETTE.wood, [0, 0.735, 0], [0.055, 0.05, 0.34]),
    part(box(), PALETTE.woodLight, [0, 0.765, -0.16], [0.045, 0.06, 0.035]),
    part(box(), PALETTE.woodLight, [0, 0.765, 0.16], [0.045, 0.06, 0.035]),
    // The head: a round knob of paler wood.
    part(ball(), PALETTE.woodLight, [0, 0.91, 0], [0.15, 0.17, 0.15]),
  )
  // The feet: back, left and right, splayed out from the collar to the ground (not far: well inside its tile), each on
  // a little pad.
  for (const [dx, dz] of [
    [-1, 0],
    [0, -1],
    [0, 1],
  ] as const) {
    stand.add(stick(PALETTE.wood, [dx * 0.03, 0.15, dz * 0.03], [dx * 0.2, 0.02, dz * 0.2], 0.045, 6))
    stand.add(part(box(), PALETTE.barkDark, [dx * 0.205, 0.012, dz * 0.205], [0.07, 0.024, 0.07]))
  }
  // Where armour goes (see `wear`): the head and the body, and a boot each side standing in front of its foot.
  for (const slot of ['head', 'body']) {
    const at = group()
    at.name = `armor-${slot}`
    stand.add(at)
  }
  for (const side of [-1, 1]) {
    const foot = group()
    foot.name = `armor-foot-${side < 0 ? 'left' : 'right'}`
    foot.position.set(0.13, 0, side * 0.07)
    stand.add(foot)
  }
  ;(['head', 'body', 'feet'] as const).forEach((slot, i) => {
    const piece = worn[i]
    if (piece) wear(stand, slot, piece.key, piece.color)
  })
  // Dressed, nothing of it moves, so its parts lose their names (and it is baked whole: see bake.ts).
  stand.traverse((object) => {
    if (object.name.startsWith('armor-')) object.name = ''
  })
  stand.rotation.y = -Math.PI / 2
  return group(stand)
}

// A sleeping bag: a long, soft roll of green-dyed hide on the ground, its top folded back, and a pale pillow.
export function sleepingBag(): THREE.Group {
  return group(
    part(box(), PALETTE.bagDark, [0, 0.05, 0.04], [0.5, 0.1, 0.86]),
    part(box(), PALETTE.bag, [0, 0.11, 0.1], [0.46, 0.06, 0.66]),
    // The folded-back top: a little higher and wider than the bag, so no face of it lies in the bag's (no flicker).
    part(box(), PALETTE.bagLight, [0, 0.135, -0.2], [0.48, 0.03, 0.1]),
    part(box(), PALETTE.pillow, [0, 0.1, -0.32], [0.34, 0.08, 0.16]),
  )
}

// A straw mat, after its icon (icons/buildings/furniture/straw-mat.png): a thick pad of golden straw lying on the
// ground along z (as a sleeping bag does), bound across with two twisted cords that pinch it in, so it bulges into three
// soft bundles between them (the middle one the longest). Loose strands of straw lie along each bundle's top in
// lighter and darker shades, a few stray ones across them, and the straw's ends stick out ragged at the head and the
// foot. (Its many strands are merged: see `merged`.)
const MAT = { straw: 0xc4903f, light: 0xd4a352, pale: 0xe0b866, dark: 0xb3803a, cord: 0x6e4818, cordDark: 0x4e3010 }
// The bundles, from the head to the foot (z from, z to), and the cords between them (z).
const MAT_BUNDLES: ReadonlyArray<readonly [number, number]> = [
  [-0.44, -0.235],
  [-0.205, 0.205],
  [0.235, 0.44],
]
const MAT_CORDS = [-0.22, 0.22]
const MAT_TOP = 0.1
export function strawMat(): THREE.Group {
  const made = group()
  // The bundles: soft, round-edged pads, all the straw under the strands.
  for (const [from, to] of MAT_BUNDLES) made.add(soft(roundedSlab(0.6, MAT_TOP, to - from, 0.045), MAT.straw, [0, MAT_TOP / 2, (from + to) / 2]))
  // The cords: lower than the bundles' tops and a little wider, so the straw bulges up either side of them.
  for (const z of MAT_CORDS) made.add(soft(roundedSlab(0.63, 0.078, 0.042, 0.018), MAT.cord, [0, 0.039, z]))
  made.add(
    ...merged('strawMat', () => {
      const pieces: Piece[] = []
      // The same mat every time: its straws from a fixed sequence.
      let seed = 7
      const random = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
      const shades = [MAT.light, MAT.pale, MAT.dark, MAT.light, MAT.straw]
      const shade = (): number => shades[Math.floor(random() * shades.length)]
      // Along each bundle's top: strands side by side, each a little askew, shorter towards the bundle's round edges.
      for (const [from, to] of MAT_BUNDLES) {
        const middle = (from + to) / 2
        const length = to - from
        for (let i = 0; i < 22; i++) {
          const x = -0.26 + (i / 21) * 0.52 + (random() - 0.5) * 0.02
          const long = length * (0.55 + random() * 0.3)
          pieces.push({
            shape: box(),
            color: shade(),
            at: [x, MAT_TOP + 0.003, middle + (random() - 0.5) * 0.05],
            scale: [0.012, 0.007, long],
            turn: [0, (random() - 0.5) * 0.1, 0],
          })
        }
      }
      // A few stray straws lying across the strands, at odd angles.
      for (const [x, z, angle] of [
        [-0.08, -0.06, 0.9],
        [0.12, 0.1, -0.7],
        [-0.13, 0.33, 1.2],
        [0.1, -0.33, -1.1],
      ]) {
        pieces.push({ shape: box(), color: MAT.pale, at: [x, MAT_TOP + 0.012, z], scale: [0.01, 0.006, 0.16], turn: [0, angle, 0] })
      }
      // The ragged ends at the head and the foot: straws sticking out of the bundle, splayed, drooping to the ground.
      for (const end of [-1, 1]) {
        for (let i = 0; i < 22; i++) {
          const x = -0.26 + (i / 21) * 0.52 + (random() - 0.5) * 0.03
          const long = 0.05 + random() * 0.06
          const y = 0.02 + random() * 0.06
          const splay = (x / 0.26) * 0.35 + (random() - 0.5) * 0.3
          pieces.push({
            shape: box(),
            color: shade(),
            at: [x + Math.sin(splay) * long * 0.5 * end, y, end * (0.44 + long * 0.4)],
            scale: [0.011, 0.008, long],
            turn: [end * (0.15 + random() * 0.2), splay * end, 0],
          })
        }
      }
      // The cords' twist: short dark slants across each, over its top and down its sides.
      for (const z of MAT_CORDS) {
        for (let i = 0; i < 9; i++) {
          const x = -0.28 + (i / 8) * 0.56
          pieces.push({ shape: box(), color: MAT.cordDark, at: [x, 0.079, z], scale: [0.01, 0.006, 0.05], turn: [0, 0.6, 0] })
        }
        for (const side of [-1, 1])
          pieces.push({ shape: box(), color: MAT.cordDark, at: [side * 0.316, 0.04, z], scale: [0.006, 0.07, 0.01], turn: [0.6, 0, 0] })
      }
      // A knot on the side of each cord, its ends hanging down.
      for (const z of MAT_CORDS) {
        pieces.push({ shape: lump(), color: MAT.cord, at: [0.32, 0.055, z], scale: [0.045, 0.04, 0.05] })
        pieces.push({ shape: box(), color: MAT.cord, at: [0.335, 0.025, z - 0.018], scale: [0.014, 0.05, 0.014], turn: [0.3, 0, -0.2] })
        pieces.push({ shape: box(), color: MAT.cord, at: [0.338, 0.022, z + 0.016], scale: [0.014, 0.045, 0.014], turn: [-0.35, 0, -0.25] })
      }
      return pieces
    }),
  )
  return made
}

// A bed, after its icon (icons/buildings/furniture/bed.png): a frame of dark wood along z, a tall headboard at its head
// (north, -z, as a sleeping bag's pillow is) and a low footboard at its foot, a post at each corner (the head's with a
// knob), and rails along its sides; on them a mattress in a pale sheet, a white blanket over its foot hanging down its
// sides, the top of it turned back, and a white pillow at its head.
const BED = { sheet: 0xdcd8ce, blanket: 0xf2efe6, fold: 0xe2e6ee, pillow: 0xf7f5ef }
export function bed(): THREE.Group {
  const made = group()
  for (const [sx, sz, tall] of [
    [-1, -1, 0.64],
    [1, -1, 0.64],
    [-1, 1, 0.38],
    [1, 1, 0.38],
  ] as const) {
    made.add(wood(box(), FURNITURE.leg, [sx * 0.315, tall / 2, sz * 0.44], [0.05, tall, 0.05]))
    if (sz < 0) made.add(wood(ball(), FURNITURE.ring, [sx * 0.315, 0.665, -0.44], [0.065, 0.06, 0.065]))
  }
  for (const sx of [-1, 1]) made.add(wood(box(), FURNITURE.top, [sx * 0.315, 0.2, 0], [0.04, 0.09, 0.83]))
  // The headboard and the footboard: a panel between the posts, under a rail.
  made.add(wood(roundedSlab(0.58, 0.32, 0.04, 0.012), FURNITURE.top, [0, 0.4, -0.44]))
  made.add(wood(box(), FURNITURE.edge, [0, 0.585, -0.44], [0.64, 0.05, 0.06]))
  made.add(wood(roundedSlab(0.58, 0.14, 0.04, 0.012), FURNITURE.top, [0, 0.27, 0.44]))
  made.add(wood(box(), FURNITURE.edge, [0, 0.355, 0.44], [0.64, 0.04, 0.06]))
  // The mattress, on the rails between the boards; the blanket over its foot, a little wider, down its sides; its top
  // turned back; the pillow.
  made.add(soft(roundedSlab(0.58, 0.1, 0.82, 0.03), BED.sheet, [0, 0.29, 0]))
  made.add(soft(roundedSlab(0.6, 0.03, 0.56, 0.012), BED.blanket, [0, 0.35, 0.12]))
  for (const sx of [-1, 1]) made.add(soft(box(), BED.blanket, [sx * 0.3, 0.3, 0.12], [0.012, 0.1, 0.56]))
  made.add(soft(roundedSlab(0.61, 0.03, 0.09, 0.012), BED.fold, [0, 0.37, -0.15]))
  made.add(soft(roundedSlab(0.4, 0.09, 0.18, 0.04), BED.pillow, [0, 0.375, -0.32]))
  return made
}

// A torch, after its icon (icons/buildings/torch.png): a stick stuck upright in the ground, darker where it was charred
// at its foot, a lump of charcoal bound on top, and a flame over it, yellow at its heart, orange and red out to its tip
// (named, so it flickers as a campfire's does). It always burns, and lights the night round it (see lighting.ts).
export function torch(): THREE.Group {
  const made = group(
    part(cylinder(6), PALETTE.wood, [0, 0.33, 0], [0.05, 0.46, 0.05]),
    part(cylinder(6), PALETTE.barkDark, [0, 0.05, 0], [0.056, 0.1, 0.056]),
    part(cylinder(6), PALETTE.rope, [0, 0.55, 0], [0.065, 0.04, 0.065]),
    part(lump(), 0x2b2b2e, [0, 0.61, 0], [0.11, 0.1, 0.11]),
  )
  const flame = (color: number, at: [number, number, number], scale: [number, number, number]): void => {
    const mesh = new THREE.Mesh(cone(6), glowing(color))
    mesh.position.set(...at)
    mesh.scale.set(...scale)
    mesh.name = 'flame'
    made.add(mesh)
  }
  // A broad orange flame, a narrower red tongue rising out of its top, and a yellow heart bulging out of its sides.
  flame(PALETTE.flame, [0, 0.74, 0], [0.16, 0.22, 0.16])
  flame(0xe8402a, [0, 0.8, 0], [0.09, 0.3, 0.09])
  const heart = new THREE.Mesh(blob(), glowing(PALETTE.flameCore))
  heart.position.set(0, 0.7, 0)
  heart.scale.set(0.11, 0.1, 0.11)
  heart.name = 'flame'
  made.add(heart)
  // A little smaller than it was made (scaled inside, not the whole: the view sets a building's own scale).
  made.scale.setScalar(TORCH_SIZE)
  return group(made)
}
const TORCH_SIZE = 0.8

// A chest: a wide box of dark planks with a lid of lighter ones (its planks running its length), two iron straps over
// it, iron caps on its corners, and a brass lock on its front, which faces south (+z), towards the camera.
export function chest(): THREE.Group {
  const made = group(
    part(box(), PALETTE.bark, [0, 0.2, 0], [0.84, 0.4, 0.56]),
    // Seams between the planks of the front.
    part(box(), PALETTE.barkDark, [0, 0.13, 0.282], [0.82, 0.02, 0.01]),
    part(box(), PALETTE.barkDark, [0, 0.26, 0.282], [0.82, 0.02, 0.01]),
    // The lid: a little wider, its planks lengthways, and higher along its middle.
    part(box(), PALETTE.wood, [0, 0.46, 0], [0.88, 0.12, 0.6]),
    part(box(), PALETTE.woodLight, [0, 0.535, 0], [0.88, 0.04, 0.36]),
    part(box(), PALETTE.barkDark, [0, 0.522, -0.1], [0.88, 0.01, 0.015]),
    part(box(), PALETTE.barkDark, [0, 0.522, 0.1], [0.88, 0.01, 0.015]),
    // The lid's iron rim along the front.
    part(box(), PALETTE.iron, [0, 0.4, 0.302], [0.9, 0.035, 0.02]),
    // The lock: a brass plate hanging down from the lid, with its keyhole.
    part(box(), PALETTE.brass, [0, 0.36, 0.31], [0.13, 0.15, 0.03]),
    part(box(), PALETTE.nose, [0, 0.34, 0.327], [0.025, 0.05, 0.01]),
  )
  // Two iron straps over the lid and down front and back, and iron on each top corner.
  for (const x of [-0.25, 0.25]) made.add(part(box(), PALETTE.iron, [x, 0.3, 0], [0.06, 0.58, 0.62]))
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.29, 0.29]) {
      made.add(part(box(), PALETTE.iron, [x, 0.47, z], [0.07, 0.15, 0.07]))
      made.add(part(box(), PALETTE.barkDark, [x * 0.92, 0.02, z * 0.9], [0.08, 0.04, 0.08]))
    }
  }
  return made
}
