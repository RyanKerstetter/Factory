import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { rounded, type Facing } from '../rounds.ts'
import { mottled, tone } from '../brushes.ts'
import { BONE, CARVED, COAT, covered, drawn, DUST, ICE, LAPIS, LINEN, RAGS, SKIN } from '../hides.ts'
import { headed, paintCreature, paintOver, pictured, TO_GREY } from '../paint-over.ts'
import { PaintedModel, paintedSurface } from '../painted.ts'
import { shades } from '../stuffs.ts'
import { ball, box, cone, cylinder, glowing, group, material, PALETTE, part, pivot, stick, roundBall } from './parts.ts'
import { bowStrands } from './people.ts'

// Monsters: skeletons, the frost lich and its wisps, goblins, dust elementals, mummies and the golem (and the
// worker skeleton, a skeleton put to work): built of plain parts and painted over, as the animals are (see animals.ts).

// How light a face of something round is: its top the most, and lighter the higher up it (-1 to 1).
const lit = (face: Facing, up: number): number => (face === 'top' ? 4.9 : 3.3) + up * 0.8

const SOCKET = 0x1a1512
const HOOD = 0x5a4c40
// A hood of cloth round a head (its middle and how far across it is), open at the front (+x): over the top, down the back
// and down both sides.
const hood = ([x, y, z]: readonly [number, number, number], across: number, color: number): THREE.Object3D[] => [
  part(box(), color, [x - 0.03, y + across / 2 + 0.02, z], [across + 0.05, 0.07, across + 0.07]),
  part(box(), color, [x - across / 2 - 0.02, y - 0.01, z], [0.07, across + 0.05, across + 0.07]),
  ...[-1, 1].map((side) => part(box(), color, [x - 0.05, y + 0.02, z + side * (across / 2 + 0.015)], [across - 0.04, across - 0.03, 0.04])),
]
const BONES = covered([BONE, PALETTE.bone, PALETTE.boneDark], [COAT, PALETTE.hide], [RAGS, HOOD, 0x8a5a3a])
// A skull: deep sockets, the hole of its nose, its teeth, a crack over its crown.
const SKULL = {
  front: drawn(7, 7, PALETTE.bone, [
    [1, 2, SOCKET, 2, 2],
    [4, 2, SOCKET, 2, 2],
    [3, 4, SOCKET],
    [0, 6, PALETTE.boneDark, 7, 1],
  ]),
  side: drawn(7, 7, PALETTE.bone, [
    [5, 2, SOCKET, 2, 2],
    [2, 3, PALETTE.boneDark, 2, 2],
    [0, 6, PALETTE.boneDark, 7, 1],
  ]),
  top: drawn(7, 7, PALETTE.bone, [
    [1, 2, PALETTE.boneDark, 2, 1],
    [3, 3, PALETTE.boneDark, 2, 1],
    [4, 4, PALETTE.boneDark],
  ]),
}
const JAW = {
  front: drawn(5, 2, PALETTE.bone, [
    [1, 0, SOCKET],
    [3, 0, SOCKET],
  ]),
  side: drawn(5, 2, PALETTE.boneDark, [
    [2, 0, SOCKET],
    [4, 0, SOCKET],
  ]),
}
const skull = (): THREE.Object3D[] => [
  headed(part(box(), PALETTE.bone, [0.02, 0.96, 0], [0.22, 0.22, 0.22]), SKULL),
  headed(part(box(), PALETTE.boneDark, [0.06, 0.83, 0], [0.16, 0.06, 0.16]), JAW),
]
// The bones under it: a spine, ribs with the dark between them, hips, and legs on bony feet.
const bones = (): THREE.Object3D[] => [
  part(box(), PALETTE.boneDark, [0, 0.62, 0], [0.07, 0.42, 0.07]),
  part(box(), SOCKET, [0, 0.64, 0], [0.08, 0.2, 0.18]),
  part(box(), PALETTE.bone, [0, 0.74, 0], [0.13, 0.05, 0.32]),
  part(box(), PALETTE.bone, [0, 0.65, 0], [0.13, 0.05, 0.28]),
  part(box(), PALETTE.bone, [0, 0.56, 0], [0.11, 0.05, 0.23]),
  part(box(), PALETTE.boneDark, [0, 0.42, 0], [0.13, 0.08, 0.26]),
  ...[-0.07, 0.07].flatMap((z) => [
    part(box(), PALETTE.bone, [0, 0.21, z], [0.065, 0.36, 0.065]),
    part(box(), PALETTE.boneDark, [0.01, 0.22, z], [0.08, 0.06, 0.08]),
    part(box(), PALETTE.bone, [0.03, 0.02, z], [0.14, 0.04, 0.08]),
  ]),
]

// A worker skeleton (waiting for orders: it does nothing yet), facing out of its tile towards the camera: a skeleton
// standing easy, a heart of essence glowing blue in its ribs and in its eyes, a leather apron, and a pickaxe slung on
// its back.
export function workerSkeleton(): THREE.Group {
  const essence = glowing(0x8fd6ff)
  const glow = (at: [number, number, number], scale: [number, number, number]): THREE.Mesh => {
    const mesh = new THREE.Mesh(box(), essence)
    mesh.position.set(...at)
    mesh.scale.set(...scale)
    return mesh
  }
  const body = group(
    ...bones(),
    // The heart of essence in its ribs.
    glow([0.03, 0.64, 0], [0.07, 0.07, 0.07]),
    // The skull, and its eyes glowing blue.
    ...skull(),
    glow([0.135, 0.98, -0.055], [0.02, 0.05, 0.05]),
    glow([0.135, 0.98, 0.055], [0.02, 0.05, 0.05]),
    // Both arms hanging.
    part(box(), PALETTE.bone, [0.02, 0.6, -0.19], [0.05, 0.3, 0.05], [0.12, 0, 0]),
    part(box(), PALETTE.bone, [0.02, 0.6, 0.19], [0.05, 0.3, 0.05], [-0.12, 0, 0]),
    // The leather apron on a belt, over its hips.
    part(box(), PALETTE.rust, [0.07, 0.44, 0], [0.02, 0.06, 0.3]),
    part(box(), 0x8a5a3a, [0.08, 0.33, 0], [0.02, 0.22, 0.2]),
  )
  // The pickaxe slung across its back, handle up to the right.
  const pick = group(
    stick(PALETTE.wood, [0, -0.25, 0], [0, 0.25, 0], 0.025),
    part(box(), 0x6c7280, [0, 0.25, 0], [0.04, 0.05, 0.3]),
    part(cone(4), 0x6c7280, [0, 0.25, 0.18], [0.04, 0.08, 0.04], [Math.PI / 2, 0, 0]),
    part(cone(4), 0x6c7280, [0, 0.25, -0.18], [0.04, 0.08, 0.04], [-Math.PI / 2, 0, 0]),
  )
  pick.position.set(-0.08, 0.66, 0)
  pick.rotation.x = 0.6
  body.add(pick)
  // Facing out of its tile, towards the camera.
  body.rotation.y = -Math.PI / 2
  return paintCreature(group(body), 2, BONES)
}

// A skeleton: bones, a skull with dark eyes, and a rusty sword held out in front. All of it is in a group (`body`) so it
// can crouch and lean into a charge; the sword arm in its own (`weapon-arm`, from the shoulder) so it can be raised to
// swing or held out to charge; and its eyes (`fury`) blaze red while it charges and dashes.
export function skeleton(): THREE.Group {
  const body = group(
    ...bones(),
    ...skull(),
    // The left arm hanging.
    part(box(), PALETTE.bone, [0.02, 0.6, -0.19], [0.05, 0.3, 0.05], [0.15, 0, 0]),
  )
  // The right arm, a rusty sword in its fist: a wrapped grip, a crossguard, and a broad, notched blade.
  const arm = group(
    part(box(), PALETTE.bone, [0.14, 0, 0], [0.28, 0.05, 0.05]),
    part(box(), PALETTE.rope, [0.3, 0.02, 0], [0.12, 0.045, 0.045]),
    part(box(), PALETTE.rust, [0.37, 0.02, 0], [0.03, 0.05, 0.2]),
    part(box(), 0x9a8c7a, [0.66, 0.02, 0], [0.56, 0.035, 0.1]),
    part(box(), PALETTE.rust, [0.6, 0.02, 0.03], [0.14, 0.045, 0.045]),
    part(cone(4), 0x9a8c7a, [0.98, 0.02, 0], [0.09, 0.12, 0.025], [0, 0, -Math.PI / 2]),
  )
  arm.position.set(0.02, 0.7, 0.18)
  arm.name = 'weapon-arm'
  body.add(arm)
  // The eyes ablaze, over the dark ones, shown only while it charges.
  const fury = group(
    ...[-0.055, 0.055].map((z) => {
      const eye = new THREE.Mesh(box(), glowing(0xff2a3a))
      eye.position.set(0.135, 0.98, z)
      eye.scale.set(0.03, 0.08, 0.07)
      return eye
    }),
  )
  fury.name = 'fury'
  fury.visible = false
  body.add(fury)
  body.name = 'body'
  return paintCreature(group(body), 2, BONES)
}

// A skeleton archer: a skeleton with a bow held out in its left hand, a quiver of arrows on its back, and its right
// hand back at the string. While it aims, an arrow (named `nocked`) lies on the bow and the string is drawn back.
export function skeletonArcher(): THREE.Group {
  const made = group(
    ...bones(),
    // The skull, under a ragged hood, a corner of it hanging behind.
    ...skull(),
    ...hood([0.02, 0.97, 0], 0.22, HOOD),
    part(box(), HOOD, [-0.15, 0.85, 0], [0.05, 0.12, 0.16]),
    // The quiver on its back, with fletchings showing.
    part(cylinder(6), PALETTE.hide, [-0.16, 0.72, 0.06], [0.1, 0.36, 0.1], [0, 0, -0.35]),
    part(box(), 0xe8e2d4, [-0.24, 0.92, 0.04], [0.04, 0.08, 0.03], [0, 0, -0.35]),
    part(box(), 0xd9483b, [-0.22, 0.93, 0.09], [0.04, 0.08, 0.03], [0, 0, -0.35]),
    // The left arm held out to the front with the bow upright in its hand; the right arm bent back to the string.
    stick(PALETTE.bone, [0, 0.74, -0.15], [0.34, 0.74, -0.06], 0.05, 4),
    stick(PALETTE.bone, [0, 0.74, 0.15], [0.14, 0.74, 0.08], 0.05, 4),
    stick(PALETTE.wood, [0.36, 0.74, -0.05], [0.31, 1.02, -0.05], 0.035, 4),
    stick(PALETTE.wood, [0.36, 0.74, -0.05], [0.31, 0.46, -0.05], 0.035, 4),
  )
  made.add(bowStrands([0.31, 1.02, -0.05], [0.24, 0.74, -0.05], [0.31, 0.46, -0.05]))
  const nocked = group(
    stick(PALETTE.woodLight, [0.14, 0.74, -0.05], [0.5, 0.74, -0.05], 0.018, 4),
    part(cone(4), PALETTE.stoneDark, [0.53, 0.74, -0.05], [0.035, 0.07, 0.035], [0, 0, -Math.PI / 2]),
  )
  nocked.name = 'nocked'
  nocked.visible = false
  made.add(nocked)
  return paintCreature(made, 2, BONES)
}

// A knot of ice: two blocks of it, set across each other.
const crystal = (at: [number, number, number], [wide, high]: readonly [number, number]): THREE.Object3D[] => [
  part(box(), PALETTE.iceDeep, at, [wide, high, wide], [0.35, 0.6, 0.25]),
  part(box(), PALETTE.ice, at, [wide * 0.8, high * 0.9, wide * 0.8], [-0.3, 0.2, -0.35]),
]

// The frost lich: a tall skeleton in a dark, frayed robe and hood, a crown of ice on its skull, and a staff topped with a
// glowing crystal of ice in its right hand.
const LICH_FINE = 3
const LICH = covered([BONE, PALETTE.bone, PALETTE.boneDark], [ICE, PALETTE.ice, PALETTE.iceDeep], [RAGS, PALETTE.robe, PALETTE.robeDark])
const RIME = 0xbfe0ee
const LICH_SKULL = {
  front: drawn(10, 10, PALETTE.bone, [
    [1, 3, SOCKET, 3, 3],
    [6, 3, SOCKET, 3, 3],
    [4, 6, SOCKET, 2, 1],
    [1, 8, SOCKET, 1, 2],
    [3, 8, SOCKET, 1, 2],
    [6, 8, SOCKET, 1, 2],
    [8, 8, SOCKET, 1, 2],
  ]),
  side: drawn(10, 10, PALETTE.bone, [
    [7, 3, SOCKET, 3, 3],
    [6, 8, SOCKET, 1, 2],
    [8, 8, SOCKET, 1, 2],
  ]),
}
export function frostLich(): THREE.Group {
  const made = group(
    // The robe, wider the lower it hangs, open down its front, its hem torn and rimed with frost; and its hood.
    part(box(), PALETTE.robe, [0, 0.25, 0], [0.42, 0.42, 0.48]),
    part(box(), PALETTE.robe, [0, 0.63, 0], [0.33, 0.36, 0.4]),
    part(box(), PALETTE.robe, [0, 0.86, 0], [0.32, 0.12, 0.52]),
    part(box(), PALETTE.robeDark, [0.205, 0.25, 0], [0.03, 0.42, 0.11]),
    part(box(), PALETTE.robeDark, [0.16, 0.63, 0], [0.03, 0.36, 0.08]),
    ...[-0.18, -0.06, 0.06, 0.18].flatMap((along, k) => [
      part(box(), k % 2 ? RIME : PALETTE.robe, [0.16, 0.03, along], [0.14, 0.06 + (k % 2) * 0.02, 0.09]),
      part(box(), k % 2 ? PALETTE.robe : RIME, [-0.16, 0.03, along], [0.14, 0.06, 0.09]),
      part(box(), k % 2 ? RIME : PALETTE.robe, [along * 0.85, 0.03, 0.19], [0.09, 0.07, 0.14]),
      part(box(), k % 2 ? PALETTE.robe : RIME, [along * 0.85, 0.03, -0.19], [0.09, 0.06, 0.14]),
    ]),
    ...hood([0.04, 1.04, 0], 0.24, PALETTE.robe),
    // The skull in the hood, eyes burning blue, and the crown of ice.
    headed(part(box(), PALETTE.bone, [0.06, 1.04, 0], [0.2, 0.2, 0.2]), LICH_SKULL),
    ...[-0.05, 0.05].map((z) => {
      const eye = new THREE.Mesh(box(), glowing(0x8fdcff))
      eye.position.set(0.16, 1.05, z)
      eye.scale.set(0.012, 0.04, 0.04)
      return eye
    }),
    part(cone(4), PALETTE.ice, [0, 1.3, -0.1], [0.08, 0.2, 0.08], [-0.2, 0, 0]),
    part(cone(4), PALETTE.ice, [0.05, 1.34, 0], [0.09, 0.28, 0.09]),
    part(cone(4), PALETTE.ice, [0, 1.3, 0.1], [0.08, 0.2, 0.08], [0.2, 0, 0]),
    part(cone(4), PALETTE.iceDeep, [-0.1, 1.28, -0.06], [0.07, 0.16, 0.07], [-0.1, 0, 0.2]),
    part(cone(4), PALETTE.iceDeep, [-0.1, 1.28, 0.06], [0.07, 0.16, 0.07], [0.1, 0, 0.2]),
    // A bony hand, out of its sleeve.
    part(box(), PALETTE.robe, [0.13, 0.78, -0.25], [0.2, 0.13, 0.13], [0.4, 0, -0.3]),
    part(box(), PALETTE.bone, [0.24, 0.72, -0.26], [0.06, 0.24, 0.06], [0.4, 0, 0.3]),
  )
  // The staff in the other hand, in its own group (`staff`), turning about the hand that holds it (the group's middle,
  // at the hand: `baseY` up), to be raised or levelled as it casts, its crystal glowing then (`glow`). Forward is +x.
  const hand = { x: 0.3, y: 0.8, z: 0.3 }
  const staff = group(
    part(cylinder(6), PALETTE.barkDark, [0, 0.72 - hand.y, 0], [0.05, 1.5, 0.05]),
    part(box(), PALETTE.bone, [0, 0, 0], [0.08, 0.08, 0.08]),
    ...crystal([0, 1.53 - hand.y, 0], [0.14, 0.24]),
    ...[0, 1, 2].map((k) => part(box(), PALETTE.barkDark, [Math.cos(k * 2.1) * 0.08, 1.43 - hand.y, Math.sin(k * 2.1) * 0.08], [0.035, 0.12, 0.035])),
  )
  staff.position.set(hand.x, hand.y, hand.z)
  staff.userData.baseY = hand.y
  staff.name = 'staff'
  const glow = new THREE.Mesh(ball(), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.55, depthWrite: false }))
  glow.position.set(0, 1.54 - hand.y, 0)
  glow.scale.setScalar(0.4)
  glow.name = 'glow'
  glow.visible = false
  staff.add(glow)
  made.add(staff)
  return paintCreature(made, LICH_FINE, LICH)
}

// A frozen wisp, called up by the frost lich: a glowing knot of ice, a bright core in it, trailing shards. It floats,
// and the view bobs it.
export function frostWisp(): THREE.Group {
  return paintCreature(wispOfIce(), 2, LICH)
}
function wispOfIce(): THREE.Group {
  const glow = new THREE.Mesh(ball(), new THREE.MeshBasicMaterial({ color: 0xd8f2ff, transparent: true, opacity: 0.35, depthWrite: false }))
  glow.position.set(0, 0.55, 0)
  glow.scale.setScalar(0.55)
  return group(
    glow,
    ...crystal([0, 0.55, 0], [0.24, 0.28]),
    ...[-0.07, 0.07].map((z) => {
      const eye = new THREE.Mesh(box(), glowing(0xffffff))
      eye.position.set(0.16, 0.58, z)
      eye.scale.set(0.03, 0.06, 0.045)
      return eye
    }),
    part(cone(4), PALETTE.ice, [-0.2, 0.5, 0.06], [0.06, 0.22, 0.06], [0, 0, Math.PI / 2 + 0.3]),
    part(cone(4), PALETTE.iceDeep, [-0.22, 0.6, -0.06], [0.05, 0.18, 0.05], [0, 0, Math.PI / 2 - 0.2]),
  )
}

const GOBLIN_SKIN = 0x6a9a3a
const GOBLIN_SKIN_DARK = 0x4e7a2a
const RAG = { spear: 0x6a4a2a, archer: 0x4a5a2a, shaman: 0x5a3a5a }
const SHAMAN_HOOD = 0x5c355c
const GOBLIN = covered(
  [SKIN, GOBLIN_SKIN, GOBLIN_SKIN_DARK],
  [RAGS, RAG.spear, RAG.archer, RAG.shaman, SHAMAN_HOOD],
  [COAT, PALETTE.hide],
  [BONE, PALETTE.bone],
)
const [RED_EYE, FANG] = [0xff4a20, 0xf2ead0]
// Red eyes under a dark brow, and a wide mouth with a fang at each side.
const GOBLIN_HEAD = {
  front: drawn(8, 8, GOBLIN_SKIN, [
    [0, 1, GOBLIN_SKIN_DARK, 8, 1],
    [1, 2, RED_EYE, 2, 2],
    [5, 2, RED_EYE, 2, 2],
    [2, 3, SOCKET],
    [5, 3, SOCKET],
    [1, 6, SOCKET, 6, 1],
    [1, 5, FANG],
    [6, 5, FANG],
  ]),
  side: drawn(8, 8, GOBLIN_SKIN, [
    [4, 1, GOBLIN_SKIN_DARK, 4, 1],
    [6, 2, RED_EYE],
    [7, 2, SOCKET],
    [5, 6, SOCKET, 3, 1],
    [6, 5, FANG],
  ]),
  top: drawn(8, 8, GOBLIN_SKIN, [
    [1, 3, GOBLIN_SKIN_DARK, 2, 2],
    [4, 1, GOBLIN_SKIN_DARK],
    [5, 5, GOBLIN_SKIN_DARK],
    [2, 6, GOBLIN_SKIN_DARK],
  ]),
}

// A goblin's body: small and green, a big head with long pointed ears and red eyes, a ragged hide tunic (`rag`), and
// legs; its arms are each kind's own.
function goblinBody(rag: number): THREE.Group {
  return group(
    part(box(), rag, [0, 0.42, 0], [0.24, 0.3, 0.3]),
    part(box(), 0x4a3418, [0, 0.29, 0], [0.26, 0.06, 0.32]),
    // (Torn along its hem.)
    ...[-0.11, -0.03, 0.06, 0.12].map((z, k) => part(box(), rag, [0, 0.24 - (k % 2) * 0.02, z], [0.24, 0.08, 0.06])),
    headed(part(box(), GOBLIN_SKIN, [0.02, 0.72, 0], [0.26, 0.24, 0.26]), GOBLIN_HEAD),
    part(box(), GOBLIN_SKIN_DARK, [0.15, 0.66, 0], [0.06, 0.08, 0.1]),
    part(cone(4), GOBLIN_SKIN, [0.0, 0.76, -0.2], [0.09, 0.26, 0.06], [-Math.PI / 2 + 0.4, 0, 0]),
    part(cone(4), GOBLIN_SKIN, [0.0, 0.76, 0.2], [0.09, 0.26, 0.06], [Math.PI / 2 - 0.4, 0, 0]),
    part(box(), GOBLIN_SKIN_DARK, [0, 0.13, -0.08], [0.08, 0.26, 0.08]),
    part(box(), GOBLIN_SKIN_DARK, [0, 0.13, 0.08], [0.08, 0.26, 0.08]),
    part(box(), GOBLIN_SKIN, [0.04, 0.025, -0.08], [0.16, 0.05, 0.1]),
    part(box(), GOBLIN_SKIN, [0.04, 0.025, 0.08], [0.16, 0.05, 0.1]),
  )
}

// A goblin, with a crude spear: a wooden shaft and a point of knapped stone, bound on. Its spear arm is a group of its
// own from the shoulder (`spear-arm`), held low with the spear levelled forward, so it can be drawn back and jab, or be
// raised back and throw (see `poseSpearArm` in creature-poses.ts).
export function goblin(): THREE.Group {
  const made = goblinBody(RAG.spear)
  made.add(part(box(), GOBLIN_SKIN, [0.02, 0.42, -0.2], [0.07, 0.26, 0.07], [0.2, 0, 0]))
  const arm = group(
    part(box(), GOBLIN_SKIN, [0.04, -0.09, 0], [0.07, 0.22, 0.07], [0, 0, 0.55]),
    stick(PALETTE.wood, [-0.32, -0.17, 0.03], [0.6, -0.14, 0.03], 0.034, 5),
    part(box(), PALETTE.rope, [0.58, -0.14, 0.03], [0.05, 0.045, 0.045]),
    part(cone(4), PALETTE.stoneDark, [0.66, -0.138, 0.03], [0.055, 0.15, 0.03], [0, 0, -Math.PI / 2]),
  )
  arm.position.set(0.05, 0.52, 0.2)
  arm.name = 'spear-arm'
  made.add(arm)
  return paintCreature(made, 2, GOBLIN)
}

// A goblin archer: a goblin in a darker tunic with a short bow held out in its left hand and its right hand back at the
// string, a quiver on its back. While it aims, an arrow (named `nocked`) lies on the bow.
export function goblinArcher(): THREE.Group {
  const made = goblinBody(RAG.archer)
  made.add(
    part(cylinder(6), PALETTE.hide, [-0.15, 0.52, 0.05], [0.08, 0.3, 0.08], [0, 0, -0.35]),
    part(box(), 0xe8e2d4, [-0.21, 0.68, 0.04], [0.03, 0.07, 0.03], [0, 0, -0.35]),
    stick(GOBLIN_SKIN, [0, 0.5, -0.15], [0.26, 0.52, -0.06], 0.045, 4),
    stick(GOBLIN_SKIN, [0, 0.5, 0.15], [0.1, 0.52, 0.07], 0.045, 4),
    stick(PALETTE.wood, [0.28, 0.52, -0.05], [0.24, 0.74, -0.05], 0.03, 4),
    stick(PALETTE.wood, [0.28, 0.52, -0.05], [0.24, 0.3, -0.05], 0.03, 4),
  )
  made.add(bowStrands([0.24, 0.74, -0.05], [0.18, 0.52, -0.05], [0.24, 0.3, -0.05]))
  const nocked = group(
    stick(PALETTE.woodLight, [0.1, 0.52, -0.05], [0.4, 0.52, -0.05], 0.015, 4),
    part(cone(4), PALETTE.stoneDark, [0.42, 0.52, -0.05], [0.03, 0.06, 0.03], [0, 0, -Math.PI / 2]),
  )
  nocked.name = 'nocked'
  nocked.visible = false
  made.add(nocked)
  return paintCreature(made, 2, GOBLIN)
}

// A goblin shaman: a goblin in a ragged hood with a bone mask, a crooked staff topped with a green stone in its right
// hand. While it aims a hex the stone blazes (named `nocked`).
const MASK = drawn(6, 6, PALETTE.bone, [
  [1, 2, SOCKET],
  [4, 2, SOCKET],
  [2, 0, 0xa3263c, 2, 1],
  [0, 4, 0xa3263c],
  [5, 4, 0xa3263c],
  [2, 5, SOCKET, 2, 1],
])
export function goblinShaman(): THREE.Group {
  const made = goblinBody(RAG.shaman)
  made.add(
    ...hood([0.02, 0.73, 0], 0.26, SHAMAN_HOOD),
    part(box(), SHAMAN_HOOD, [-0.05, 0.92, 0], [0.17, 0.05, 0.17]),
    headed(part(box(), PALETTE.bone, [0.16, 0.72, 0], [0.04, 0.2, 0.2]), { front: MASK }),
    part(box(), GOBLIN_SKIN, [0.02, 0.42, -0.2], [0.07, 0.26, 0.07], [0.2, 0, 0]),
    part(box(), GOBLIN_SKIN, [0.1, 0.48, 0.2], [0.07, 0.22, 0.07], [-0.2, 0, -0.6]),
    stick(PALETTE.barkDark, [0.2, 0.08, 0.24], [0.2, 1.0, 0.24], 0.035, 5),
    stick(PALETTE.barkDark, [0.2, 1.0, 0.24], [0.27, 1.08, 0.24], 0.03, 5),
    part(ball(), 0x3f8f2a, [0.27, 1.13, 0.24], [0.1, 0.1, 0.1]),
  )
  const blaze = new THREE.Mesh(ball(), glowing(0x8dff5a))
  blaze.position.set(0.27, 1.13, 0.24)
  blaze.scale.setScalar(0.16)
  blaze.name = 'nocked'
  blaze.visible = false
  made.add(blaze)
  return paintCreature(made, 2, GOBLIN)
}

// A dust elemental: a whirling column of sand and grit, narrow at its foot and wide at its top, with two amber eyes
// burning in the dust, and grit going round it. The column and the grit are named (`swirl`) to be turned round and
// round (see `poseMonster` in creature-poses.ts).
export function dustElemental(): THREE.Group {
  const swirl = group(
    whirl(
      [
        [0.15, 0.1, 0.12],
        [0.3, 0.17, 0.16],
        [0.47, 0.25, 0.18],
        [0.66, 0.33, 0.2],
        [0.85, 0.4, 0.2],
      ],
      [0xcdb07a, 0xb8975e],
    ),
  )
  swirl.name = 'swirl'
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2
    swirl.add(part(box(), 0x8f7448, [Math.cos(turn) * 0.42, 0.25 + (i % 3) * 0.25, Math.sin(turn) * 0.42], [0.06, 0.05, 0.06]))
  }
  const made = group(swirl)
  for (const z of [-0.09, 0.09]) {
    const eye = new THREE.Mesh(box(), glowing(0xffc860))
    eye.position.set(0.385, 0.85, z)
    eye.scale.set(0.05, 0.07, 0.07)
    made.add(eye)
  }
  return paintCreature(made)
}

// Whirling dust (a dust elemental, a twister): rings of it one on another, each by how high its middle is, how far out it
// goes and how deep it is, in two colours in turn, a little see-through.
export function whirl(rings: ReadonlyArray<readonly [y: number, radius: number, deep: number]>, colors: readonly [number, number]): THREE.Mesh {
  const made = new PaintedModel()
  rings.forEach(([y, radius, deep], i) => {
    const tint = new THREE.Color(colors[i % 2]).multiplyScalar(TO_GREY)
    made.shape(
      cylinder(7),
      [0, y, 0],
      [radius * 2, deep, radius * 2],
      { ...DUST, tint, fine: 2, from: [i * 11, i * 7] },
      { turn: [0, i * 0.5, 0], round: true },
    )
  })
  return new THREE.Mesh(made.geometry(), paintedSurface({ opacity: 0.88 }))
}

// A mummy: tall, wrapped head to foot in old linen gone yellow, the wrappings in bands and stained here and there, two
// dim eyes glowing out of a dark gap in its head's wrappings, its arms held stiffly out in front, and a loose end of
// wrapping hanging from one.
const WRAPPED = { linen: 0xd8c9a2, band: 0xb3a074, stain: 0x8f7c56 }
const LINENS = covered([LINEN, WRAPPED.linen, WRAPPED.band, WRAPPED.stain])
export function mummy(): THREE.Group {
  const { linen, band, stain } = WRAPPED
  const made = group(
    // Legs.
    part(box(), linen, [0, 0.2, -0.08], [0.11, 0.4, 0.11]),
    part(box(), linen, [0, 0.2, 0.08], [0.11, 0.4, 0.11]),
    part(box(), band, [0, 0.12, -0.08], [0.12, 0.04, 0.12]),
    part(box(), band, [0, 0.28, 0.08], [0.12, 0.04, 0.12]),
    // The body, wrapped in slanting bands.
    part(box(), linen, [0, 0.6, 0], [0.24, 0.42, 0.34]),
    part(box(), band, [0, 0.5, 0], [0.25, 0.05, 0.35], [0.15, 0, 0]),
    part(box(), band, [0, 0.68, 0], [0.25, 0.05, 0.35], [-0.2, 0, 0]),
    part(box(), stain, [0.125, 0.57, 0.08], [0.01, 0.1, 0.08]),
    // The head, and the dark gap its eyes look out of.
    part(box(), linen, [0.02, 0.95, 0], [0.24, 0.26, 0.24]),
    part(box(), band, [0.02, 1.03, 0], [0.25, 0.04, 0.25]),
    part(box(), 0x1e1a14, [0.14, 0.93, 0], [0.01, 0.05, 0.16]),
  )
  // Arms straight out in front (each from its shoulder, `arm-l` and `arm-r`, so they can be raised to slam and
  // brought down: see `poseMummyArms` in creature-poses.ts), and a loose end hanging off the right.
  const left = pivot([0.01, 0.74, -0.2], part(box(), linen, [0.2, 0.74, -0.2], [0.38, 0.09, 0.09]), part(box(), band, [0.24, 0.74, -0.2], [0.04, 0.1, 0.1]))
  const right = pivot(
    [0.01, 0.74, 0.2],
    part(box(), linen, [0.2, 0.74, 0.2], [0.38, 0.09, 0.09]),
    part(box(), band, [0.3, 0.74, 0.2], [0.04, 0.1, 0.1]),
    part(box(), linen, [0.16, 0.62, 0.25], [0.04, 0.2, 0.03], [0.3, 0, 0]),
  )
  left.name = 'arm-l'
  right.name = 'arm-r'
  made.add(left, right)
  for (const z of [-0.05, 0.05]) {
    const eye = new THREE.Mesh(box(), glowing(0xe8d060))
    eye.position.set(0.146, 0.935, z)
    eye.scale.set(0.015, 0.035, 0.035)
    made.add(eye)
  }
  return paintCreature(made, 2, LINENS)
}

// The golem: the pyramid's guardian (see `golem` below), upright, of carved sandstone blocks banded in lapis, the core
// it drops set in its chest. Forward is +x. What moves is named, for its poses (see `poseGolem` in creature-poses.ts):
// all of it but its legs (`body`, to lean, crouch and jolt); each arm from its shoulder (`arm-l`, `arm-r`: turned about
// z to swing forward and up overhead, about x to spread out to its side); its right fist (`fist`, holding a boulder to
// throw: `held-boulder`); its core (`core`, glowing bigger as its laser winds up and fires); and its right leg from the
// hip (`leg-r`). Made GOLEM_SIZE tiles tall, as the view takes it.
export const GOLEM_SIZE = 1
// The golem's sandstone, its carved bands (lapis dark), the glow of its eyes and the cracks of light from its core, and
// its core (as the golem-core icon: an orange orb with a dark band and three lit windows).
const GOLEM = {
  stone: 0xc9a96e,
  stoneDark: 0xa1834f,
  stoneDeep: 0x6b5332,
  band: 0x2a3550,
  glow: 0xffb040,
  core: 0xf1782a,
  coreBand: 0x1a1424,
  coreLight: 0xffc070,
}
// A boulder, a tile across (scaled to what it is): rough lumps of the golem's stone.
export const BOULDER_SIZE = 0.9
export function boulder(): THREE.Group {
  const [stone, deep] = [shades(GOLEM.stone), shades(GOLEM.stoneDark)]
  const lumps = [
    [
      [-0.14, 0.12, -0.12],
      [0.62, 0.56, 0.6],
    ],
    [
      [0.18, -0.12, 0.16],
      [0.66, 0.56, 0.6],
    ],
    [
      [0, 0, 0],
      [0.92, 0.84, 0.86],
    ],
  ] as const
  // (Cracked across, blotched, dark in its cracks.)
  const made = rounded(
    lumps,
    (k, face, on, { x, y, z }) =>
      tone(k === 2 ? stone : deep, lit(face, on.y) + 0.9 * mottled(x * 4 + z * 2 + 60, y * 4 + z * 3) - ((x + y * 2 + z + 60) % 13 === 0 ? 1.5 : 0)),
    { fine: 1 },
  )
  return paintOver(group(made), 1)
}

// What the golem is of; and its face: a carved nose and mouth. (Its pixels finer, since it is drawn much bigger.)
const GOLEM_FINE = 4
const STONES = covered([CARVED, GOLEM.stone, GOLEM.stoneDark, GOLEM.stoneDeep], [LAPIS, GOLEM.band])
// Signs carved in rows, as on the pyramid's walls.
const signs = (width: number, height: number): ReturnType<typeof drawn> => {
  const marks: Array<[number, number, number, number, number]> = []
  for (let y = 2; y + 3 < height; y += 5) {
    for (let x = 2; x + 2 < width; x += 4) {
      const kind = Math.floor(tiledChance(x, y, 1641) * 4)
      if (kind === 0) marks.push([x, y, GOLEM.stoneDeep, 1, 3], [x + 1, y, GOLEM.stoneDeep, 1, 1])
      else if (kind === 1) marks.push([x, y, GOLEM.stoneDeep, 2, 1], [x, y + 2, GOLEM.stoneDeep, 2, 1])
      else if (kind === 2) marks.push([x, y + 1, GOLEM.stoneDeep, 2, 2])
    }
  }
  return drawn(width, height, GOLEM.stone, marks)
}
const [KILT, BACK] = [signs(19, 10), signs(38, 13)]

// A fist: a block of carved sandstone, four knuckles across its front, a thumb on its inner side (`side`: which hand,
// +z the right), and a band round the wrist.
function golemFist(side: number): THREE.Group {
  const made = group(
    part(box(), GOLEM.stone, [0, 0, 0], [0.22, 0.2, 0.2]),
    part(box(), GOLEM.band, [-0.01, 0.105, 0], [0.19, 0.03, 0.19]),
    part(box(), GOLEM.stoneDark, [0.04, -0.01, -side * 0.115], [0.09, 0.08, 0.05]),
  )
  for (const dz of [-0.07, -0.023, 0.023, 0.07]) made.add(part(box(), GOLEM.stoneDark, [0.115, 0.02, dz], [0.04, 0.06, 0.04]))
  return made
}

// The golem's core, set in the hollow of its chest (named `core`, to blaze while it fires its laser: see poseGolem): an orange orb, a
// dark band round its middle (a ring, open top and bottom, so the orb shows above and below it) with three windows of
// light in its front.
const CORE_BAND = new THREE.CylinderGeometry(0.09, 0.09, 0.026, 14, 1, true)
function golemCore(): THREE.Group {
  // (As wide as its band, near enough, so the band lies on it. A ball is a tile across.)
  const orb = new THREE.Mesh(roundBall(), glowing(GOLEM.core))
  orb.scale.setScalar(0.176)
  const made = group(orb, new THREE.Mesh(CORE_BAND, material(GOLEM.coreBand)))
  for (const turn of [-0.55, 0, 0.55]) {
    const window = new THREE.Mesh(box(), glowing(GOLEM.coreLight))
    window.position.set(Math.cos(turn) * 0.09, 0, Math.sin(turn) * 0.09)
    window.rotation.y = -turn
    window.scale.set(0.006, 0.014, 0.022)
    made.add(window)
  }
  made.name = 'core'
  return made
}

// The pyramid's guardian: upright, built of carved sandstone blocks banded in lapis, its core set in its chest; a
// headdress falling either side of its face, a carved beard; long arms whose fists hang near the ground, and pillar
// legs. (It faces +x; the right side is +z.)
export function golem(): THREE.Group {
  const body = group(
    // The hips, and a kilt of carved slab hanging in front of them, banded along its top.
    part(box(), GOLEM.stoneDark, [0, 0.41, 0], [0.3, 0.11, 0.44]),
    headed(part(box(), GOLEM.stone, [0.14, 0.36, 0], [0.04, 0.16, 0.3], [0, 0, -0.08]), { front: KILT }),
    part(box(), GOLEM.band, [0.162, 0.435, 0], [0.012, 0.03, 0.31]),
    // The torso: a great block, broader at the top, carved bands across it, slabs on its sides.
    part(box(), GOLEM.stone, [0, 0.56, 0], [0.32, 0.18, 0.5]),
    // (Its upper half is built round a hollow in the chest, open to the front, where the core sits.)
    pictured(part(box(), GOLEM.stone, [-0.065, 0.74, 0], [0.23, 0.2, 0.6]), { west: BACK }),
    part(box(), GOLEM.stone, [0.115, 0.74, -0.1925], [0.13, 0.2, 0.215]),
    part(box(), GOLEM.stone, [0.115, 0.74, 0.1925], [0.13, 0.2, 0.215]),
    part(box(), GOLEM.stone, [0.115, 0.8125, 0], [0.13, 0.055, 0.17]),
    part(box(), GOLEM.stone, [0.115, 0.655, 0], [0.13, 0.03, 0.17]),
    part(box(), GOLEM.band, [0, 0.655, 0], [0.33, 0.025, 0.52]),
    part(box(), GOLEM.band, [0, 0.8, 0], [0.37, 0.028, 0.61]),
    part(box(), GOLEM.stoneDark, [-0.05, 0.74, -0.31], [0.24, 0.16, 0.03]),
    part(box(), GOLEM.stoneDark, [-0.05, 0.74, 0.31], [0.24, 0.16, 0.03]),
    // The hollow's dark lining (its back, floor and sides), and cracks of the core's light running out from it across
    // the chest.
    part(box(), GOLEM.stoneDeep, [0.052, 0.7275, 0], [0.006, 0.115, 0.17]),
    part(box(), GOLEM.stoneDeep, [0.113, 0.671, 0], [0.125, 0.006, 0.17]),
    part(box(), GOLEM.stoneDeep, [0.113, 0.7275, -0.084], [0.125, 0.115, 0.006]),
    part(box(), GOLEM.stoneDeep, [0.113, 0.7275, 0.084], [0.125, 0.115, 0.006]),
    part(box(), GOLEM.glow, [0.182, 0.8, 0.1], [0.006, 0.08, 0.016], [0.6, 0, 0]),
    part(box(), GOLEM.glow, [0.182, 0.66, -0.11], [0.006, 0.08, 0.016], [0.7, 0, 0]),
    part(box(), GOLEM.glow, [0.162, 0.6, 0.12], [0.006, 0.07, 0.016], [-0.9, 0, 0]),
    // Shoulders: blocks capped with slabs.
    part(box(), GOLEM.stone, [0, 0.84, -0.37], [0.22, 0.18, 0.2]),
    part(box(), GOLEM.stone, [0, 0.84, 0.37], [0.22, 0.18, 0.2]),
    part(box(), GOLEM.stoneDark, [0, 0.94, -0.38], [0.24, 0.04, 0.22]),
    part(box(), GOLEM.stoneDark, [0, 0.94, 0.38], [0.24, 0.04, 0.22]),
    // The neck and the head: a block, the headdress falling either side of the face and over the top of it, banded
    // across the brow, and a carved beard under the chin.
    part(box(), GOLEM.stoneDark, [0, 0.89, 0], [0.12, 0.06, 0.14]),
    part(box(), GOLEM.stone, [0.02, 1.0, 0], [0.18, 0.18, 0.17]),
    part(box(), GOLEM.stoneDark, [-0.01, 1.105, 0], [0.2, 0.035, 0.22]),
    part(box(), GOLEM.stoneDark, [-0.01, 0.97, -0.115], [0.17, 0.22, 0.035], [0.22, 0, 0]),
    part(box(), GOLEM.stoneDark, [-0.01, 0.97, 0.115], [0.17, 0.22, 0.035], [-0.22, 0, 0]),
    part(box(), GOLEM.band, [0.112, 1.065, 0], [0.012, 0.03, 0.18]),
    part(box(), GOLEM.stoneDeep, [0.112, 0.985, 0], [0.008, 0.01, 0.12]),
    part(box(), GOLEM.stoneDark, [0.09, 0.88, 0], [0.05, 0.09, 0.05]),
  )
  for (const z of [-0.042, 0.042]) {
    const eye = new THREE.Mesh(box(), glowing(GOLEM.glow))
    eye.position.set(0.114, 1.015, z)
    eye.scale.set(0.008, 0.022, 0.035)
    body.add(eye)
  }
  const core = golemCore()
  // (Inside the hollow: its front no further out than the chest's.)
  const socket = pivot([0.118, 0.7275, 0])
  socket.scale.setScalar(0.66)
  socket.add(core)
  body.add(socket)
  // The arms, from the shoulders: a long upper arm, a band at the elbow, a forearm, a band at the wrist, and a fist
  // near the ground.
  const arm = (side: number, name: string): THREE.Group => {
    const z = side * 0.4
    const made = pivot(
      [0, 0.84, z],
      part(box(), GOLEM.stone, [0, 0.68, z], [0.14, 0.26, 0.14]),
      part(box(), GOLEM.band, [0, 0.555, z], [0.15, 0.03, 0.15]),
      part(box(), GOLEM.stoneDark, [0.01, 0.42, z], [0.16, 0.24, 0.16]),
      part(box(), GOLEM.band, [0.01, 0.3, z], [0.17, 0.025, 0.17]),
    )
    const fist = golemFist(side)
    fist.position.set(0.02, 0.18 - 0.84, 0)
    if (side > 0) {
      fist.name = 'fist'
      // A boulder held in the right fist, to throw (shown only while it throws: see poseGolem in creature-poses.ts).
      const held = boulder()
      held.scale.setScalar(0.34)
      held.position.set(0.05, -0.12, 0)
      held.name = 'held-boulder'
      held.visible = false
      fist.add(held)
    }
    made.add(fist)
    made.name = name
    return made
  }
  body.add(arm(-1, 'arm-l'), arm(1, 'arm-r'))
  body.name = 'body'
  // The legs: pillars, a thigh block, a band at the knee, a shin block and a broad foot; the right one from its hip.
  const leg = (z: number): THREE.Object3D[] => [
    part(box(), GOLEM.stoneDark, [0, 0.3, z], [0.17, 0.12, 0.17]),
    part(box(), GOLEM.band, [0, 0.235, z], [0.18, 0.025, 0.18]),
    part(box(), GOLEM.stone, [0, 0.15, z], [0.16, 0.16, 0.16]),
    part(box(), GOLEM.stoneDark, [0.03, 0.035, z], [0.26, 0.07, 0.2]),
  ]
  const right = pivot([0, 0.36, 0.14], ...leg(0.14))
  right.name = 'leg-r'
  return paintCreature(group(body, ...leg(-0.14), right), GOLEM_FINE, STONES)
}
