import * as THREE from 'three'
import { ball, blob, box, cone, cylinder, glowing, group, lump, PALETTE, part, pivot, stick } from './parts.ts'
import { bowStrands } from './people.ts'

// Monsters: skeletons, the frost lich and its wisps, goblins, dust elementals, mummies and the golem (and the
// worker skeleton, a skeleton put to work).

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
    // The spine, ribs and hips.
    part(box(), PALETTE.bone, [0, 0.62, 0], [0.06, 0.42, 0.06]),
    part(box(), PALETTE.bone, [0, 0.72, 0], [0.12, 0.05, 0.3]),
    part(box(), PALETTE.bone, [0, 0.64, 0], [0.12, 0.05, 0.27]),
    part(box(), PALETTE.bone, [0, 0.56, 0], [0.1, 0.05, 0.22]),
    part(box(), PALETTE.boneDark, [0, 0.42, 0], [0.12, 0.08, 0.26]),
    // The heart of essence in its ribs.
    glow([0.03, 0.64, 0], [0.07, 0.07, 0.07]),
    // The skull, and its eyes glowing blue.
    part(box(), PALETTE.bone, [0.02, 0.96, 0], [0.22, 0.22, 0.22]),
    part(box(), PALETTE.boneDark, [0.06, 0.86, 0], [0.16, 0.06, 0.16]),
    glow([0.135, 0.98, -0.055], [0.02, 0.05, 0.05]),
    glow([0.135, 0.98, 0.055], [0.02, 0.05, 0.05]),
    // Both arms hanging.
    part(box(), PALETTE.bone, [0.02, 0.6, -0.19], [0.05, 0.3, 0.05], [0.12, 0, 0]),
    part(box(), PALETTE.bone, [0.02, 0.6, 0.19], [0.05, 0.3, 0.05], [-0.12, 0, 0]),
    // The leather apron on a belt, over its hips.
    part(box(), PALETTE.rust, [0.07, 0.44, 0], [0.02, 0.06, 0.3]),
    part(box(), 0x8a5a3a, [0.08, 0.33, 0], [0.02, 0.22, 0.2]),
    // The legs.
    part(box(), PALETTE.bone, [0, 0.19, -0.07], [0.06, 0.4, 0.06]),
    part(box(), PALETTE.bone, [0, 0.19, 0.07], [0.06, 0.4, 0.06]),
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
  return group(body)
}

// A skeleton: bones, a skull with dark eyes, and a rusty sword held out in front. All of it is in a group (`body`) so it
// can crouch and lean into a charge; the sword arm in its own (`weapon-arm`, from the shoulder) so it can be raised to
// swing or held out to charge; and its eyes (`fury`) blaze red while it charges and dashes.
export function skeleton(): THREE.Group {
  const body = group(
    // The spine and ribs.
    part(box(), PALETTE.bone, [0, 0.62, 0], [0.06, 0.42, 0.06]),
    part(box(), PALETTE.bone, [0, 0.72, 0], [0.12, 0.05, 0.3]),
    part(box(), PALETTE.bone, [0, 0.64, 0], [0.12, 0.05, 0.27]),
    part(box(), PALETTE.bone, [0, 0.56, 0], [0.1, 0.05, 0.22]),
    part(box(), PALETTE.boneDark, [0, 0.42, 0], [0.12, 0.08, 0.26]),
    // The skull.
    part(box(), PALETTE.bone, [0.02, 0.96, 0], [0.22, 0.22, 0.22]),
    part(box(), PALETTE.boneDark, [0.06, 0.86, 0], [0.16, 0.06, 0.16]),
    part(box(), PALETTE.eye, [0.13, 0.98, -0.055], [0.02, 0.06, 0.05]),
    part(box(), PALETTE.eye, [0.13, 0.98, 0.055], [0.02, 0.06, 0.05]),
    // The left arm hanging.
    part(box(), PALETTE.bone, [0.02, 0.6, -0.19], [0.05, 0.3, 0.05], [0.15, 0, 0]),
  )
  // The right arm, a rusty sword in its fist: a wrapped grip, a crossguard, and a broad, notched blade.
  const arm = group(
    part(box(), PALETTE.bone, [0.14, 0, 0], [0.28, 0.05, 0.05]),
    part(box(), PALETTE.rope, [0.3, 0.02, 0], [0.12, 0.045, 0.045]),
    part(box(), PALETTE.rust, [0.37, 0.02, 0], [0.03, 0.05, 0.2]),
    part(box(), 0x9a8c7a, [0.66, 0.02, 0], [0.56, 0.025, 0.09]),
    part(box(), PALETTE.rust, [0.6, 0.02, 0.03], [0.14, 0.03, 0.035]),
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
  for (const lz of [-0.07, 0.07]) body.add(part(box(), PALETTE.bone, [0, 0.19, lz], [0.06, 0.4, 0.06]))
  body.name = 'body'
  return group(body)
}

// A skeleton archer: a skeleton with a bow held out in its left hand, a quiver of arrows on its back, and its right
// hand back at the string. While it aims, an arrow (named `nocked`) lies on the bow and the string is drawn back.
export function skeletonArcher(): THREE.Group {
  const made = group(
    part(box(), PALETTE.bone, [0, 0.62, 0], [0.06, 0.42, 0.06]),
    part(box(), PALETTE.bone, [0, 0.72, 0], [0.12, 0.05, 0.3]),
    part(box(), PALETTE.bone, [0, 0.64, 0], [0.12, 0.05, 0.27]),
    part(box(), PALETTE.bone, [0, 0.56, 0], [0.1, 0.05, 0.22]),
    part(box(), PALETTE.boneDark, [0, 0.42, 0], [0.12, 0.08, 0.26]),
    // The skull, under a ragged hood.
    part(box(), PALETTE.bone, [0.02, 0.96, 0], [0.22, 0.22, 0.22]),
    part(box(), PALETTE.boneDark, [0.06, 0.86, 0], [0.16, 0.06, 0.16]),
    part(box(), PALETTE.eye, [0.13, 0.98, -0.055], [0.02, 0.06, 0.05]),
    part(box(), PALETTE.eye, [0.13, 0.98, 0.055], [0.02, 0.06, 0.05]),
    part(blob(), 0x4a3f36, [-0.04, 1.03, 0], [0.28, 0.2, 0.28]),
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
  for (const lz of [-0.07, 0.07]) made.add(part(box(), PALETTE.bone, [0, 0.19, lz], [0.06, 0.4, 0.06]))
  return made
}

// The frost lich: a tall skeleton in a dark, frayed robe and hood, a crown of ice on its skull, and a staff topped with a
// glowing crystal of ice in its right hand.
export function frostLich(): THREE.Group {
  const made = group(
    // The robe, wide at the hem, and its hood.
    part(cone(7), PALETTE.robe, [0, 0.5, 0], [0.62, 1.0, 0.62]),
    part(cylinder(7), PALETTE.robeDark, [0, 0.04, 0], [0.64, 0.08, 0.64]),
    part(box(), PALETTE.robeDark, [0.2, 0.55, 0], [0.04, 0.7, 0.08]),
    part(blob(), PALETTE.robe, [-0.04, 1.08, 0], [0.34, 0.32, 0.34]),
    // The skull in the hood, eyes burning blue, and the crown of ice.
    part(box(), PALETTE.bone, [0.06, 1.04, 0], [0.2, 0.2, 0.2]),
    part(box(), PALETTE.ice, [0.17, 1.07, -0.05], [0.02, 0.05, 0.05]),
    part(box(), PALETTE.ice, [0.17, 1.07, 0.05], [0.02, 0.05, 0.05]),
    part(cone(4), PALETTE.ice, [0, 1.3, -0.08], [0.06, 0.18, 0.06]),
    part(cone(4), PALETTE.ice, [0.04, 1.33, 0], [0.07, 0.24, 0.07]),
    part(cone(4), PALETTE.ice, [0, 1.3, 0.08], [0.06, 0.18, 0.06]),
    // A bony hand.
    part(box(), PALETTE.bone, [0.24, 0.72, -0.26], [0.06, 0.24, 0.06], [0.4, 0, 0.3]),
  )
  // The staff in the other hand, in its own group (`staff`), turning about the hand that holds it (the group's middle,
  // at the hand: `baseY` up), to be raised or levelled as it casts, its crystal glowing then (`glow`). Forward is +x.
  const hand = { x: 0.3, y: 0.8, z: 0.3 }
  const staff = group(
    part(cylinder(6), PALETTE.barkDark, [0, 0.72 - hand.y, 0], [0.05, 1.5, 0.05]),
    part(box(), PALETTE.bone, [0, 0, 0], [0.08, 0.08, 0.08]),
    part(blob(), PALETTE.iceDeep, [0, 1.52 - hand.y, 0], [0.2, 0.26, 0.2]),
    part(blob(), PALETTE.ice, [0, 1.55 - hand.y, 0], [0.12, 0.16, 0.12]),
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
  return made
}

// A frozen wisp, called up by the frost lich: a glowing knot of ice, a bright core in it, trailing shards. It floats,
// and the view bobs it.
export function frostWisp(): THREE.Group {
  const glow = new THREE.Mesh(ball(), new THREE.MeshBasicMaterial({ color: 0xd8f2ff, transparent: true, opacity: 0.35, depthWrite: false }))
  glow.position.set(0, 0.55, 0)
  glow.scale.setScalar(0.55)
  return group(
    glow,
    part(blob(), PALETTE.iceDeep, [0, 0.55, 0], [0.32, 0.36, 0.32], [0.3, 0.5, 0.2]),
    part(blob(), PALETTE.ice, [0.02, 0.57, 0], [0.2, 0.22, 0.2]),
    part(cone(4), PALETTE.ice, [-0.2, 0.5, 0.06], [0.06, 0.22, 0.06], [0, 0, Math.PI / 2 + 0.3]),
    part(cone(4), PALETTE.iceDeep, [-0.22, 0.6, -0.06], [0.05, 0.18, 0.05], [0, 0, Math.PI / 2 - 0.2]),
  )
}

const GOBLIN_SKIN = 0x6a9a3a
const GOBLIN_SKIN_DARK = 0x4e7a2a

// A goblin's body: small and green, a big head with long pointed ears and red eyes, a ragged hide tunic (`rag`), and
// legs; its arms are each kind's own.
function goblinBody(rag: number): THREE.Group {
  return group(
    part(box(), rag, [0, 0.42, 0], [0.24, 0.3, 0.3]),
    part(box(), 0x4a3418, [0, 0.29, 0], [0.26, 0.06, 0.32]),
    part(box(), GOBLIN_SKIN, [0.02, 0.72, 0], [0.26, 0.24, 0.26]),
    part(box(), GOBLIN_SKIN_DARK, [0.15, 0.66, 0], [0.06, 0.08, 0.1]),
    part(cone(4), GOBLIN_SKIN, [0.0, 0.76, -0.2], [0.06, 0.24, 0.06], [-Math.PI / 2 + 0.4, 0, 0]),
    part(cone(4), GOBLIN_SKIN, [0.0, 0.76, 0.2], [0.06, 0.24, 0.06], [Math.PI / 2 - 0.4, 0, 0]),
    part(box(), 0xff3a1a, [0.15, 0.75, -0.06], [0.02, 0.04, 0.05]),
    part(box(), 0xff3a1a, [0.15, 0.75, 0.06], [0.02, 0.04, 0.05]),
    part(box(), GOBLIN_SKIN_DARK, [0, 0.13, -0.08], [0.08, 0.26, 0.08]),
    part(box(), GOBLIN_SKIN_DARK, [0, 0.13, 0.08], [0.08, 0.26, 0.08]),
  )
}

// A goblin, with a crude spear: a wooden shaft and a point of knapped stone, bound on. Its spear arm is a group of its
// own from the shoulder (`spear-arm`), held low with the spear levelled forward, so it can be drawn back and jab, or be
// raised back and throw (see `poseSpearArm` in creature-poses.ts).
export function goblin(): THREE.Group {
  const made = goblinBody(0x6a4a2a)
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
  return made
}

// A goblin archer: a goblin in a darker tunic with a short bow held out in its left hand and its right hand back at the
// string, a quiver on its back. While it aims, an arrow (named `nocked`) lies on the bow.
export function goblinArcher(): THREE.Group {
  const made = goblinBody(0x4a5a2a)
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
  return made
}

// A goblin shaman: a goblin in a ragged hood with a bone mask, a crooked staff topped with a green stone in its right
// hand. While it aims a hex the stone blazes (named `nocked`).
export function goblinShaman(): THREE.Group {
  const made = goblinBody(0x5a3a5a)
  made.add(
    part(blob(), 0x4a2a4a, [-0.03, 0.82, 0], [0.32, 0.22, 0.32]),
    part(box(), PALETTE.bone, [0.15, 0.73, 0], [0.03, 0.14, 0.16]),
    part(box(), 0x1e1a14, [0.165, 0.75, -0.04], [0.01, 0.03, 0.04]),
    part(box(), 0x1e1a14, [0.165, 0.75, 0.04], [0.01, 0.03, 0.04]),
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
  return made
}

// A dust elemental: a whirling column of sand and grit, narrow at its foot and wide at its top, with two amber eyes
// burning in the dust, and grit going round it. The column and the grit are named (`swirl`) to be turned round and
// round (see `poseMonster` in creature-poses.ts).
export function dustElemental(): THREE.Group {
  const swirl = group()
  swirl.name = 'swirl'
  const rings: Array<[number, number, number]> = [
    [0.15, 0.1, 0.12],
    [0.3, 0.17, 0.16],
    [0.47, 0.25, 0.18],
    [0.66, 0.33, 0.2],
    [0.85, 0.4, 0.2],
  ]
  rings.forEach(([y, radius, height], i) => {
    const ring = new THREE.Mesh(cylinder(7), dustMaterial(i % 2 === 0 ? 0xcdb07a : 0xb8975e, 0.82))
    ring.position.set(0, y, 0)
    ring.scale.set(radius * 2, height, radius * 2)
    ring.rotation.y = i * 0.5
    swirl.add(ring)
  })
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2
    swirl.add(part(lump(), 0x8f7448, [Math.cos(turn) * 0.42, 0.25 + (i % 3) * 0.25, Math.sin(turn) * 0.42], [0.06, 0.05, 0.06]))
  }
  const made = group(swirl)
  for (const z of [-0.07, 0.07]) {
    const eye = new THREE.Mesh(box(), glowing(0xffc860))
    eye.position.set(0.3, 0.72, z)
    eye.scale.set(0.02, 0.05, 0.05)
    made.add(eye)
  }
  return made
}

// See-through dust (a dust elemental, a twister): it does not hide what is behind it. One of each, shared.
const dustMaterials = new Map<string, THREE.MeshStandardMaterial>()
export function dustMaterial(color: number, opacity: number): THREE.MeshStandardMaterial {
  const key = `${color}|${opacity}`
  let made = dustMaterials.get(key)
  if (!made) dustMaterials.set(key, (made = new THREE.MeshStandardMaterial({ color, transparent: true, opacity, depthWrite: false, flatShading: true })))
  return made
}

// A mummy: tall, wrapped head to foot in old linen gone yellow, the wrappings in bands and stained here and there, two
// dim eyes glowing out of a dark gap in its head's wrappings, its arms held stiffly out in front, and a loose end of
// wrapping hanging from one.
export function mummy(): THREE.Group {
  const linen = 0xd8c9a2
  const band = 0xb3a074
  const stain = 0x8f7c56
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
  return made
}

// The golem: a hulking giant of sandstone blocks, hunched under a hump of rubble, its small head sunk between boulder
// shoulders capped with slabs, two amber eyes glowing under a heavy brow; in its chest, set in a dark socket, the glowing
// amber core it drops, cracks of its light running out from it; carved bands across its hips and wrists; its long arms
// (thick at the elbow, thicker at the forearm, cracked with light) hanging to great knuckled fists near the ground; and
// short thick legs on broad feet. Forward is +x.
// What moves is named, for its poses (see `poseGolem` in creature-poses.ts): all of it but its legs (`body`, to lean, crouch
// and jolt); each arm from its shoulder (`arm-l`, `arm-r`: turned about z, swung forward and up overhead); its right
// fist (`fist`, gone while it flies); and its right leg from the hip (`leg-r`, raised to stomp). Made GOLEM_SIZE
// tiles tall, as the view takes it.
export const GOLEM_SIZE = 1
const GOLEM = { stone: 0xb39668, stoneDark: 0x8a7149, stoneDeep: 0x5e4b30, glow: 0xffb040 }
// A boulder, a tile across (scaled to what it is): rough lumps of the golem's stone.
export const BOULDER_SIZE = 0.9
export function boulder(): THREE.Group {
  return group(
    part(lump(), GOLEM.stone, [0, 0, 0], [1, 0.86, 0.92], [0.3, 0.5, 0.2]),
    part(lump(), GOLEM.stoneDark, [0.14, -0.1, 0.12], [0.62, 0.5, 0.58], [0.9, 1.4, 0.4]),
    part(lump(), GOLEM.stoneDeep, [-0.16, 0.12, -0.1], [0.5, 0.42, 0.5], [0.2, 2.2, 0.7]),
  )
}

// A fist: a great lump of stone, four knuckles across its front, a thumb on its inner side (`side`: which hand, +z
// the right), and a carved band round the wrist.
function golemFist(side: number): THREE.Group {
  const made = group(
    part(lump(), GOLEM.stone, [0, 0, 0], [0.25, 0.22, 0.24], [0.2, 0.4, 0.1]),
    part(box(), GOLEM.stoneDark, [0.07, 0.02, 0], [0.1, 0.13, 0.21]),
    part(box(), GOLEM.stoneDeep, [-0.01, 0.1, 0], [0.2, 0.04, 0.2]),
    part(box(), GOLEM.stone, [0.03, -0.01, -side * 0.11], [0.08, 0.08, 0.06], [0, 0.3 * side, -0.4]),
  )
  for (const dz of [-0.075, -0.025, 0.025, 0.075])
    made.add(part(box(), dz === -0.025 || dz === 0.025 ? GOLEM.stone : GOLEM.stoneDark, [0.12, 0.03, dz], [0.05, 0.06, 0.045]))
  return made
}
export function golem(): THREE.Group {
  const body = group(
    // The hips, a carved band across them, and the belly over them.
    part(box(), GOLEM.stoneDark, [0, 0.38, 0], [0.34, 0.13, 0.5]),
    part(box(), GOLEM.stoneDeep, [0.172, 0.38, 0], [0.01, 0.03, 0.4]),
    part(box(), GOLEM.stoneDeep, [0.172, 0.4, -0.12], [0.01, 0.06, 0.02]),
    part(box(), GOLEM.stoneDeep, [0.172, 0.4, 0.12], [0.01, 0.06, 0.02]),
    part(box(), GOLEM.stone, [0.03, 0.49, 0], [0.32, 0.14, 0.46], [0, 0.04, -0.06]),
    // A hump of rubble on its back, so it stoops.
    part(lump(), GOLEM.stoneDark, [-0.16, 0.76, -0.09], [0.2, 0.18, 0.22], [0.4, 0.2, 0.3]),
    part(lump(), GOLEM.stone, [-0.17, 0.79, 0.1], [0.18, 0.16, 0.2], [1.1, 0.6, 0.2]),
    part(lump(), GOLEM.stoneDeep, [-0.2, 0.66, 0], [0.16, 0.14, 0.18], [0.7, 1.3, 0.5]),
    // Boulder shoulders, each capped with a slab, and the small head sunk low between them.
    part(lump(), GOLEM.stone, [0, 0.8, -0.33], [0.27, 0.24, 0.26], [0.3, 0.2, 0]),
    part(lump(), GOLEM.stone, [0, 0.8, 0.33], [0.27, 0.24, 0.26], [-0.3, 0.9, 0]),
    part(lump(), GOLEM.stoneDark, [-0.01, 0.89, -0.35], [0.22, 0.09, 0.2], [0.25, 0.4, 0]),
    part(lump(), GOLEM.stoneDark, [-0.01, 0.89, 0.35], [0.22, 0.09, 0.2], [-0.25, 1.1, 0]),
    part(box(), GOLEM.stone, [0.13, 0.86, 0], [0.18, 0.16, 0.19]),
    // A heavy brow, the eyes glowing in its shadow, and a jaw jutting under them.
    part(box(), GOLEM.stoneDark, [0.215, 0.915, 0], [0.05, 0.04, 0.21], [0, 0, -0.2]),
    part(box(), GOLEM.stoneDark, [0.2, 0.805, 0], [0.07, 0.05, 0.15]),
    part(box(), GOLEM.stoneDeep, [0.236, 0.82, 0], [0.01, 0.012, 0.1]),
  )
  for (const z of [-0.05, 0.05]) {
    const eye = new THREE.Mesh(box(), glowing(GOLEM.glow))
    eye.position.set(0.223, 0.875, z)
    eye.scale.set(0.01, 0.03, 0.05)
    body.add(eye)
  }
  // The great block of its chest leaning forward (all of it about its middle, so what is on its front stays on it): a
  // weathered slab on each side, and on its front the core in a dark socket, shining, cracks of its light running out
  // from it.
  const core = new THREE.Mesh(blob(), glowing(GOLEM.glow))
  core.position.set(0.225, -0.02, 0)
  core.scale.set(0.05, 0.08, 0.08)
  const chest = group(
    part(box(), GOLEM.stone, [0, 0, 0], [0.42, 0.32, 0.62]),
    part(box(), GOLEM.stoneDark, [-0.03, 0.01, -0.3], [0.3, 0.2, 0.04]),
    part(box(), GOLEM.stoneDark, [-0.03, 0.01, 0.3], [0.3, 0.2, 0.04]),
    part(box(), GOLEM.stoneDark, [0.205, 0.13, 0], [0.02, 0.04, 0.5]),
    part(cylinder(8), GOLEM.stoneDeep, [0.212, -0.02, 0], [0.14, 0.02, 0.14], [0, 0, Math.PI / 2]),
    part(box(), GOLEM.glow, [0.212, 0.06, 0.06], [0.006, 0.11, 0.018], [0.55, 0, 0]),
    part(box(), GOLEM.glow, [0.212, -0.1, -0.07], [0.006, 0.1, 0.018], [0.6, 0, 0]),
    part(box(), GOLEM.glow, [0.212, -0.05, 0.12], [0.006, 0.08, 0.016], [-0.9, 0, 0]),
    part(box(), GOLEM.glow, [0.212, 0.05, -0.11], [0.006, 0.07, 0.016], [-1.1, 0, 0]),
    core,
  )
  chest.position.set(0.03, 0.65, 0)
  chest.rotation.z = -0.14
  body.add(chest)
  // The arms, hanging from the shoulders, each a thick upper arm, a knob of an elbow, a thicker forearm cracked with
  // light, and a fist near the ground.
  const arm = (side: number, name: string): THREE.Group => {
    const z = side * 0.37
    const made = pivot(
      [0, 0.8, z],
      part(box(), GOLEM.stone, [0.02, 0.65, z], [0.15, 0.24, 0.15], [0, 0, 0.1]),
      part(lump(), GOLEM.stoneDark, [0.04, 0.52, z], [0.16, 0.12, 0.16], [0.5, 0.3, 0]),
      part(box(), GOLEM.stone, [0.06, 0.4, z], [0.19, 0.2, 0.19], [0, 0.15 * side, 0.15]),
      part(box(), GOLEM.stoneDark, [0.07, 0.43, z + side * 0.07], [0.15, 0.06, 0.06], [0, 0, 0.15]),
      part(box(), GOLEM.glow, [0.06, 0.38, z + side * 0.097], [0.03, 0.1, 0.006], [0, 0, 0.7]),
    )
    const fist = golemFist(side)
    fist.position.set(0.08, 0.24 - 0.8, 0)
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
  // The legs: a thick thigh, a knee jutting forward, a shin, and a broad foot with two blunt toes; the right one from
  // its hip, to be raised.
  const leg = (z: number): THREE.Object3D[] => [
    part(box(), GOLEM.stoneDark, [0, 0.26, z], [0.21, 0.16, 0.2]),
    part(lump(), GOLEM.stone, [0.07, 0.18, z], [0.12, 0.1, 0.13], [0.3, 0.5, 0]),
    part(box(), GOLEM.stoneDark, [0, 0.11, z], [0.18, 0.14, 0.18]),
    part(box(), GOLEM.stone, [0.04, 0.03, z], [0.28, 0.06, 0.25]),
    part(box(), GOLEM.stoneDark, [0.19, 0.025, z - 0.06], [0.06, 0.05, 0.09]),
    part(box(), GOLEM.stoneDark, [0.19, 0.025, z + 0.06], [0.06, 0.05, 0.09]),
  ]
  const right = pivot([0, 0.34, 0.14], ...leg(0.14))
  right.name = 'leg-r'
  return group(body, ...leg(-0.14), right)
}
