import * as THREE from 'three'
import { ball, blob, bothSides, box, BRONZE, cone, cylinder, geometry, glowing, group, lump, metalPart, PALETTE, part, stick } from './parts.ts'

// The player (a caveman), what they wear (armour), and what they hold.

// The player: a caveman in a fur tunic, with shaggy hair and a beard, facing +x. Its arms and legs are named, to swing
// as it walks and fights; its body (`body`, everything above the hips) to lean and sway.
export function caveman(): THREE.Group {
  const made = group()
  // Each leg: a hip that swings it to and fro (`leg-left`, `leg-right`: 0 hangs straight down, more swings it forward),
  // and a knee in it that bends the shin back (`knee-left`, `knee-right`), with the foot at its end, where a boot goes
  // (`armor-foot-left`, `armor-foot-right`, see `wear`).
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'left' : 'right'
    const hip = new THREE.Group()
    hip.position.set(0, 0.42, side * 0.058)
    hip.name = `leg-${name}`
    hip.add(part(box(), PALETTE.skin, [0, -0.105, 0], [0.08, 0.22, 0.08]))
    const knee = new THREE.Group()
    knee.position.set(0, -0.21, 0)
    knee.name = `knee-${name}`
    knee.add(part(box(), PALETTE.skin, [0, -0.1, 0], [0.075, 0.21, 0.075]))
    const foot = new THREE.Group()
    foot.position.set(0, -0.21, 0)
    foot.name = `armor-foot-${name}`
    knee.add(foot)
    hip.add(knee)
    made.add(hip)
  }
  const body = group(
    // Lean and in proportion, so armour on top of it does not make it bulky: long legs, hips, a flat torso wider at the
    // shoulders than the waist (a fitted fur tunic), a neck, and a head no bigger than it should be, with its hair.
    part(box(), PALETTE.fur, [0, 0.45, 0], [0.15, 0.1, 0.24]),
    part(box(), PALETTE.fur, [0, 0.6, 0], [0.14, 0.22, 0.25]),
    part(box(), PALETTE.fur, [0, 0.72, 0], [0.15, 0.08, 0.32]),
    part(box(), PALETTE.furLight, [0.072, 0.63, 0.02], [0.01, 0.1, 0.09]),
    part(box(), PALETTE.skin, [0, 0.8, 0], [0.07, 0.06, 0.07]),
    part(ball(), PALETTE.skin, [0, 0.9, 0], [0.18, 0.2, 0.17]),
    part(blob(), PALETTE.hair, [-0.03, 0.96, 0], [0.21, 0.14, 0.21]),
    part(blob(), PALETTE.hair, [0.07, 0.84, 0], [0.07, 0.09, 0.11]),
    part(ball(), 0x1c1a16, [0.087, 0.915, -0.042], [0.03, 0.03, 0.03]),
    part(ball(), 0x1c1a16, [0.087, 0.915, 0.042], [0.03, 0.03, 0.03]),
  )
  // Each arm: a shoulder that turns about the upright (`arm-left`, `arm-right`), and in it a joint that swings the arm
  // up and down (`...-pitch`: 0 hangs down, π/2 points straight ahead, π straight up), with the fist at its end
  // (`hand-left`, `hand-right`), where what is held goes. The right arm is on the +z side (the model faces +x).
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'left' : 'right'
    const shoulder = new THREE.Group()
    shoulder.position.set(0, 0.74, side * 0.19)
    shoulder.name = `arm-${name}`
    const pitch = new THREE.Group()
    pitch.name = `arm-${name}-pitch`
    pitch.add(part(box(), PALETTE.skin, [0, -0.15, 0], [0.065, 0.3, 0.065]))
    pitch.add(part(box(), PALETTE.skin, [0.005, -0.325, 0], [0.075, 0.07, 0.075]))
    // Where body armour's sleeve goes (see `wear`), so it swings with the arm.
    const sleeve = new THREE.Group()
    sleeve.name = `armor-sleeve-${name}`
    pitch.add(sleeve)
    const hand = new THREE.Group()
    hand.position.set(0.005, -0.325, 0)
    hand.name = `hand-${name}`
    pitch.add(hand)
    shoulder.add(pitch)
    body.add(shoulder)
  }
  // Where armour goes, filled in by `wear` (boots go on the feet).
  for (const slot of ['head', 'body']) {
    const worn = new THREE.Group()
    worn.name = `armor-${slot}`
    body.add(worn)
  }
  // Everything above the hips turns about them (to lean into a stride), so it is held up there.
  body.position.y = -HIP_HEIGHT
  const torso = group(body)
  torso.position.y = HIP_HEIGHT
  torso.name = 'body'
  made.add(torso)
  return made
}

// How high a caveman's hips are, where its legs swing from and its body leans (tiles).
export const HIP_HEIGHT = 0.42

// The bone armour's leather (dark, nearly grey: it only holds the bones), and its horns (see `wear`); and the brown
// leather the bone weapons' grips are bound in.
const LEATHER = 0x48423c
const LEATHER_DARK = 0x2c2926
const HORN = 0x6e5a44
const HORN_TIP = 0x34281c
const GRIP = 0x6e4426

// Dresses a caveman (see `caveman`) in a piece of armour, by its item key and colour, in its slot; or takes off what
// is there (no key). Pieces without a model of their own are drawn in their item's colour.
export function wear(person: THREE.Object3D, slot: 'head' | 'body' | 'feet', key: string | undefined, color = 0x8a5a3a): void {
  if (slot === 'feet') {
    // A boot on each foot, so it steps with it: up over the ankle, the toe out in front.
    for (const side of ['left', 'right']) {
      const foot = person.getObjectByName(`armor-foot-${side}`)
      if (!foot) continue
      foot.clear()
      if (!key) continue
      if (key === 'bone-greaves') {
        boneGreave(foot)
        continue
      }
      if (key === 'bronze-boots') {
        bronzeBoot(foot)
        continue
      }
      const dark = new THREE.Color(color).multiplyScalar(0.7).getHex()
      foot.add(part(box(), color, [0.01, 0.07, 0], [0.105, 0.14, 0.095]))
      foot.add(part(box(), color, [0.04, 0.03, 0], [0.15, 0.06, 0.095]))
      foot.add(part(box(), dark, [0.01, 0.145, 0], [0.11, 0.02, 0.1]))
    }
    return
  }
  const worn = person.getObjectByName(`armor-${slot}`)
  if (!worn) return
  worn.clear()
  const sleeves = slot === 'body' ? ['left', 'right'].map((side) => person.getObjectByName(`armor-sleeve-${side}`)) : []
  for (const sleeve of sleeves) sleeve?.clear()
  if (!key) return
  if (slot === 'head') {
    if (key === 'wolf-helmet') {
      // A wolf's head worn as a hood: grey fur over the scalp, pricked ears, the muzzle over the brow.
      worn.add(part(blob(), PALETTE.wolf, [-0.02, 0.97, 0], [0.24, 0.17, 0.24]))
      worn.add(part(box(), PALETTE.wolfPale, [0.1, 0.99, 0], [0.1, 0.06, 0.11]))
      worn.add(part(box(), PALETTE.nose, [0.155, 0.99, 0], [0.025, 0.03, 0.04]))
      worn.add(part(cone(4), PALETTE.wolfBlack, [-0.02, 1.09, -0.07], [0.05, 0.09, 0.035]))
      worn.add(part(cone(4), PALETTE.wolfBlack, [-0.02, 1.09, 0.07], [0.05, 0.09, 0.035]))
      worn.add(part(box(), PALETTE.wolf, [-0.11, 0.84, 0], [0.05, 0.18, 0.2]))
    } else if (key === 'bone-helmet') boneHelmet(worn)
    else if (key === 'bronze-helmet') bronzeHelmet(worn)
    else worn.add(part(blob(), color, [-0.02, 0.98, 0], [0.23, 0.14, 0.23]))
    return
  }
  if (slot === 'body' && key === 'bone-chestplate') {
    boneChestplate(worn, sleeves)
    return
  }
  if (slot === 'body' && key === 'bronze-plate-armor') {
    bronzePlateArmor(worn, sleeves)
    return
  }
  if (slot === 'body') {
    // A leather tunic, fitted close over the body from the shoulders to the hips (barely bigger than the fur under it),
    // its front a lighter panel, with low shoulder pads, sleeves down the upper arms, a belt, and a short skirt of flaps.
    const dark = new THREE.Color(color).multiplyScalar(0.62).getHex()
    const light = new THREE.Color(color).lerp(new THREE.Color(0xd9a070), 0.25).getHex()
    worn.add(part(box(), color, [0, 0.61, 0], [0.16, 0.25, 0.27]))
    worn.add(part(box(), color, [0, 0.725, 0], [0.165, 0.075, 0.335]))
    worn.add(part(box(), light, [0.081, 0.62, 0], [0.01, 0.18, 0.12]))
    // The collar, round the neck.
    worn.add(part(box(), dark, [0, 0.77, 0], [0.12, 0.025, 0.14]))
    // Shoulder pads, low over the tops of the arms.
    for (const z of [-0.18, 0.18]) worn.add(part(box(), dark, [0, 0.765, z], [0.11, 0.035, 0.08]))
    // The belt, with its buckle.
    worn.add(part(box(), PALETTE.barkDark, [0, 0.49, 0], [0.165, 0.04, 0.27]))
    worn.add(part(box(), PALETTE.brass, [0.084, 0.49, 0], [0.01, 0.035, 0.04]))
    // The skirt: flaps hanging close from the belt all round, over the tops of the legs.
    for (let i = 0; i < 8; i++) {
      const turn = (i / 8) * Math.PI * 2
      const flap = part(box(), i % 2 === 0 ? color : dark, [Math.cos(turn) * 0.08, 0.42, Math.sin(turn) * 0.125], [0.02, 0.11, 0.08])
      flap.rotation.set(0, -turn, -0.06)
      worn.add(flap)
    }
    // A sleeve on each upper arm, with a dark cuff.
    for (const sleeve of sleeves) {
      sleeve?.add(part(box(), color, [0, -0.08, 0], [0.08, 0.16, 0.08]))
      sleeve?.add(part(box(), dark, [0, -0.165, 0], [0.084, 0.02, 0.084]))
    }
    return
  }
}

// The bone helmet, after its icon (icons/armor/bone-helmet.png): a horned beast's skull worn over the head on a dark
// leather cap, its face over the brow with dark eye sockets and its snout, and two horns sweeping out and up, dark at
// their tips; thin straps down the cheeks.
function boneHelmet(worn: THREE.Object3D): void {
  worn.add(part(blob(), LEATHER, [-0.025, 0.955, 0], [0.23, 0.14, 0.23]))
  worn.add(part(blob(), PALETTE.bone, [-0.02, 0.995, 0], [0.235, 0.13, 0.225]))
  // The face: a broad plate of bone over the brow, its eye sockets, and the snout coming down over the nose.
  worn.add(part(box(), PALETTE.bone, [0.075, 0.995, 0], [0.06, 0.11, 0.17]))
  worn.add(part(box(), PALETTE.boneDark, [0.108, 1.04, 0], [0.012, 0.02, 0.14]))
  for (const z of [-0.045, 0.045]) worn.add(part(box(), 0x1e1a14, [0.106, 1.0, z], [0.012, 0.035, 0.04]))
  worn.add(part(box(), PALETTE.bone, [0.115, 0.955, 0], [0.05, 0.055, 0.085]))
  worn.add(part(box(), PALETTE.boneDark, [0.13, 0.93, 0], [0.04, 0.02, 0.07]))
  for (const z of [-0.018, 0.018]) worn.add(part(box(), 0x1e1a14, [0.141, 0.955, z], [0.006, 0.016, 0.012]))
  // The horns: from the sides of the skull out, then sweeping up and forward, darker towards their points.
  for (const side of [-1, 1]) {
    const points: Array<[number, number, number]> = [
      [-0.01, 1.03, side * 0.095],
      [0.0, 1.06, side * 0.18],
      [0.035, 1.12, side * 0.235],
      [0.075, 1.19, side * 0.235],
    ]
    worn.add(stick(PALETTE.boneDark, points[0], points[1], 0.05, 6))
    worn.add(stick(HORN, points[1], points[2], 0.042, 6))
    worn.add(stick(HORN_TIP, points[2], points[3], 0.032, 6))
    worn.add(part(cone(5), HORN_TIP, [0.09, 1.225, side * 0.228], [0.026, 0.06, 0.026], [0, 0, -0.45]))
    worn.add(part(box(), LEATHER_DARK, [0.025, 0.885, side * 0.087], [0.025, 0.1, 0.01]))
  }
}

// The bone chestplate, after its icon (icons/armor/bone-chesplate.png): a ribcage of bone, square and right round the
// body, its ribs running across the front, down the sides and round the back to the spine, its breastbone down the
// middle; collarbones, a shoulder blade over each shoulder with a row of bones along its top; a bone down the front of
// each arm; and a skirt of bone plates hanging from the belt. The leather under it (a dark jerkin, the belt) only holds
// the bones on.
function boneChestplate(worn: THREE.Object3D, sleeves: Array<THREE.Object3D | undefined>): void {
  worn.add(part(box(), LEATHER, [0, 0.61, 0], [0.162, 0.25, 0.272]))
  worn.add(part(box(), LEATHER, [0, 0.725, 0], [0.166, 0.075, 0.336]))
  worn.add(part(box(), LEATHER_DARK, [0, 0.77, 0], [0.12, 0.024, 0.14]))
  // The ribs, square round the body: across the front from the breastbone, down each side (a little thinner, so their
  // faces never lie in the front's), and round the back to the spine.
  for (const y of [0.702, 0.654, 0.606, 0.558]) {
    for (const side of [-1, 1]) {
      worn.add(part(box(), PALETTE.bone, [0.089, y, side * 0.077], [0.016, 0.026, 0.11]))
      worn.add(part(box(), PALETTE.boneDark, [0, y, side * 0.142], [0.17, 0.022, 0.014]))
      worn.add(part(box(), PALETTE.bone, [-0.089, y, side * 0.077], [0.016, 0.026, 0.11]))
    }
  }
  // The breastbone, and the spine with its knobs.
  worn.add(part(box(), PALETTE.bone, [0.094, 0.62, 0], [0.014, 0.23, 0.04]))
  worn.add(part(box(), PALETTE.bone, [-0.094, 0.615, 0], [0.014, 0.24, 0.032]))
  for (let i = 0; i < 5; i++) worn.add(part(box(), PALETTE.boneDark, [-0.104, 0.52 + i * 0.046, 0], [0.008, 0.018, 0.044]))
  // The collarbones, and over each shoulder its blade of bone with a row of bones along its top.
  for (const side of [-1, 1]) {
    worn.add(part(box(), PALETTE.bone, [0.074, 0.758, side * 0.085], [0.03, 0.024, 0.13]))
    worn.add(part(blob(), PALETTE.bone, [0, 0.785, side * 0.19], [0.15, 0.048, 0.115]))
    for (const x of [-0.045, 0, 0.045]) worn.add(part(box(), PALETTE.boneDark, [x, 0.812, side * 0.19], [0.024, 0.03, 0.085]))
    worn.add(part(cone(4), PALETTE.bone, [0, 0.835, side * 0.23], [0.035, 0.07, 0.035], [side * -0.5, 0, 0]))
  }
  // The belt, a buckle of bone, and the skirt of bone plates hanging from it all round.
  worn.add(part(box(), LEATHER_DARK, [0, 0.49, 0], [0.168, 0.032, 0.278]))
  worn.add(part(box(), PALETTE.bone, [0.087, 0.49, 0], [0.012, 0.04, 0.05]))
  for (let i = 0; i < 8; i++) {
    const turn = (i / 8) * Math.PI * 2
    const plate = part(box(), i % 2 === 0 ? PALETTE.bone : PALETTE.boneDark, [Math.cos(turn) * 0.085, 0.425, Math.sin(turn) * 0.13], [0.016, 0.1, 0.07])
    plate.rotation.set(0, -turn, -0.08)
    worn.add(plate)
  }
  // The sleeves: thin dark leather, a bone down the front of the upper arm and another down the forearm.
  sleeves.forEach((sleeve) => {
    sleeve?.add(part(box(), LEATHER, [0, -0.08, 0], [0.077, 0.16, 0.077]))
    sleeve?.add(part(box(), PALETTE.bone, [0.043, -0.1, 0], [0.014, 0.15, 0.038]))
    sleeve?.add(part(box(), PALETTE.bone, [0.044, -0.26, 0], [0.014, 0.1, 0.032]))
    sleeve?.add(part(box(), LEATHER_DARK, [0, -0.205, 0], [0.081, 0.018, 0.081]))
  })
}

// A bone greave, after its icon (icons/armor/bone-greaves.png), on one foot (see `wear`): a shaped boot of dark
// leather (a round toe), its leather going on up round the whole shin to the knee, solid all round (wider than the
// shin, square as it is, so none of it shows through), with bone along it: a toe cap, plates down the top of the foot,
// strips along its sides; up the shin, a plate of bone with splints down its sides and a kneecap, strapped on. (Nothing
// lies in the same plane as anything it touches, so nothing flickers.)
function boneGreave(foot: THREE.Object3D): void {
  foot.add(part(box(), LEATHER_DARK, [0.035, 0.008, 0], [0.16, 0.016, 0.094]))
  foot.add(part(blob(), LEATHER, [0.045, 0.045, 0], [0.17, 0.075, 0.093]))
  // The leather round the shin (0.075 across), from the sole to the knee (0.21 up), with a darker rolled top.
  foot.add(part(box(), LEATHER, [0.002, 0.1165, 0], [0.096, 0.197, 0.097]))
  foot.add(part(box(), LEATHER_DARK, [0.002, 0.209, 0], [0.104, 0.016, 0.105]))
  // Bone along the boot: its toe cap, plates down the top of the foot, and a strip along each side.
  foot.add(part(blob(), PALETTE.bone, [0.108, 0.045, 0], [0.066, 0.058, 0.084]))
  for (const [x, y, tilt] of [
    [0.072, 0.077, 0.5],
    [0.042, 0.1, 0.35],
  ] as const) {
    foot.add(part(box(), PALETTE.bone, [x, y, 0], [0.03, 0.014, 0.062], [0, 0, tilt]))
  }
  for (const z of [-1, 1]) foot.add(part(box(), PALETTE.boneDark, [0.045, 0.05, z * 0.054], [0.11, 0.022, 0.006]))
  // Up the shin, over the leather: the plate, its splints, the kneecap, and two thin straps round them all.
  foot.add(part(box(), PALETTE.bone, [0.06, 0.15, 0], [0.018, 0.13, 0.066]))
  for (const z of [-1, 1]) foot.add(part(box(), PALETTE.boneDark, [0.004, 0.14, z * 0.055], [0.06, 0.12, 0.01]))
  foot.add(part(blob(), PALETTE.bone, [0.062, 0.222, 0], [0.05, 0.05, 0.066]))
  for (const y of [0.1, 0.18]) foot.add(part(box(), LEATHER_DARK, [0.008, y, 0], [0.124, 0.014, 0.124]))
}

// The bronze helmet, after its icon (icons/armor/bronze-helmet.png): a bronze bowl over the head, a darker band at the
// brow, cheek guards down either side of the face and a guard over the back of the neck; over the top, front to back,
// a crest of blue horsehair on a bronze holder.
const CREST = { main: 0x2a5fb4, light: 0x3879cd, dark: 0x204a8d }
function bronzeHelmet(worn: THREE.Object3D): void {
  worn.add(metalPart(blob(), BRONZE.main, [-0.02, 0.975, 0], [0.235, 0.15, 0.232]))
  worn.add(metalPart(box(), BRONZE.dark, [0.075, 0.955, 0], [0.04, 0.03, 0.19]))
  for (const side of [-1, 1]) worn.add(metalPart(box(), BRONZE.main, [0.035, 0.885, side * 0.093], [0.1, 0.11, 0.028]))
  worn.add(metalPart(box(), BRONZE.main, [-0.098, 0.89, 0], [0.04, 0.1, 0.17]))
  worn.add(metalPart(box(), BRONZE.dark, [-0.02, 1.05, 0], [0.17, 0.025, 0.03]))
  // The crest: in a curve over the top, from the brow to the back of the neck.
  for (let i = 0; i < 7; i++) {
    const turn = Math.PI * (0.12 + (0.76 * i) / 6)
    const x = Math.cos(turn) * 0.13 - 0.02
    const y = 0.98 + Math.sin(turn) * 0.13
    worn.add(part(box(), i % 2 === 0 ? CREST.main : CREST.light, [x, y, 0], [0.065, 0.06, 0.045], [0, 0, turn - Math.PI / 2]))
  }
  worn.add(part(box(), CREST.dark, [-0.02, 1.1, 0], [0.04, 0.03, 0.05]))
}

// The bronze plate armour, after its icon (icons/armor/bronze-plate-armor.png): a bronze cuirass right round the body,
// its chest paler, a darker collar, a great round pauldron over each shoulder; a leather belt with a bronze buckle and a
// skirt of bronze plates hung from it all round; and a bronze band round each upper arm.
function bronzePlateArmor(worn: THREE.Object3D, sleeves: Array<THREE.Object3D | undefined>): void {
  worn.add(metalPart(box(), BRONZE.main, [0, 0.61, 0], [0.166, 0.26, 0.276]))
  worn.add(metalPart(box(), BRONZE.main, [0, 0.725, 0], [0.17, 0.075, 0.338]))
  worn.add(metalPart(box(), BRONZE.bright, [0.084, 0.66, 0], [0.006, 0.1, 0.12]))
  worn.add(metalPart(box(), BRONZE.dark, [0.085, 0.6, 0], [0.006, 0.012, 0.15]))
  worn.add(metalPart(box(), BRONZE.dark, [0, 0.77, 0], [0.12, 0.026, 0.14]))
  for (const side of [-1, 1]) {
    worn.add(metalPart(ball(), BRONZE.main, [0, 0.77, side * 0.2], [0.14, 0.1, 0.13]))
    worn.add(metalPart(ball(), BRONZE.bright, [0.01, 0.79, side * 0.2], [0.07, 0.05, 0.07]))
  }
  worn.add(part(box(), LEATHER_DARK, [0, 0.49, 0], [0.168, 0.034, 0.278]))
  worn.add(metalPart(box(), BRONZE.light, [0.087, 0.49, 0], [0.012, 0.038, 0.05]))
  for (let i = 0; i < 8; i++) {
    const turn = (i / 8) * Math.PI * 2
    const plate = metalPart(box(), i % 2 === 0 ? BRONZE.main : BRONZE.dark, [Math.cos(turn) * 0.085, 0.425, Math.sin(turn) * 0.13], [0.016, 0.1, 0.07])
    plate.rotation.set(0, -turn, -0.08)
    worn.add(plate)
  }
  sleeves.forEach((sleeve) => {
    sleeve?.add(metalPart(box(), BRONZE.main, [0, -0.09, 0], [0.08, 0.13, 0.08]))
    sleeve?.add(metalPart(box(), BRONZE.dark, [0, -0.16, 0], [0.084, 0.018, 0.084]))
  })
}

// A bronze boot, after its icon (icons/armor/bronze-boots.png), on one foot (see `wear`): a bronze boot with a darker
// rim, and a greave of bronze up the front of the shin, paler down its middle.
function bronzeBoot(foot: THREE.Object3D): void {
  foot.add(metalPart(box(), BRONZE.main, [0.01, 0.07, 0], [0.105, 0.14, 0.095]))
  foot.add(metalPart(box(), BRONZE.main, [0.04, 0.03, 0], [0.15, 0.06, 0.095]))
  foot.add(metalPart(box(), BRONZE.dark, [0.01, 0.145, 0], [0.11, 0.02, 0.1]))
  foot.add(metalPart(box(), BRONZE.main, [0.003, 0.18, 0], [0.09, 0.06, 0.09]))
  foot.add(metalPart(box(), BRONZE.light, [0.05, 0.16, 0], [0.012, 0.1, 0.05]))
  foot.add(metalPart(box(), BRONZE.dark, [0.004, 0.212, 0], [0.094, 0.012, 0.094]))
}

// What a player holds in a hand (see `caveman`): a model of the weapon or tool, by its item key, pointing on from the
// arm (along the hand's -y) with its working end out there; undefined for anything else (see `holdItem` in
// player-pose.ts, which holds an item's picture instead). A bow is held in the left hand, its string (named
// `bow-string`) pulled back along +y.
export function heldModel(key: string): THREE.Group | undefined {
  switch (key) {
    case 'axe':
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.2, 0], [0.05, 0.5, 0.05]),
        part(box(), PALETTE.stoneDark, [0, -0.42, -0.08], [0.06, 0.16, 0.16]),
        part(box(), PALETTE.rope, [0, -0.38, 0], [0.07, 0.06, 0.07]),
      )
    case 'pickaxe':
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.2, 0], [0.05, 0.5, 0.05]),
        part(cone(4), PALETTE.stoneDark, [0.12, -0.44, 0], [0.06, 0.22, 0.06], [0, 0, -Math.PI / 2]),
        part(cone(4), PALETTE.stoneDark, [-0.12, -0.44, 0], [0.06, 0.22, 0.06], [0, 0, Math.PI / 2]),
        part(box(), PALETTE.rope, [0, -0.43, 0], [0.07, 0.07, 0.07]),
      )
    // The bronze axe and pickaxe: the same shapes, their heads of bright bronze, bound on with string.
    case 'bronze-axe':
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.2, 0], [0.05, 0.5, 0.05]),
        metalPart(box(), BRONZE.main, [0, -0.42, -0.08], [0.05, 0.16, 0.16]),
        metalPart(box(), BRONZE.light, [0, -0.42, -0.165], [0.054, 0.18, 0.02]),
        part(box(), PALETTE.straw, [0, -0.38, 0], [0.065, 0.05, 0.065]),
      )
    case 'bronze-pickaxe':
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.2, 0], [0.05, 0.5, 0.05]),
        metalPart(cone(4), BRONZE.main, [0.13, -0.44, 0], [0.055, 0.24, 0.055], [0, 0, -Math.PI / 2]),
        metalPart(cone(4), BRONZE.main, [-0.13, -0.44, 0], [0.055, 0.24, 0.055], [0, 0, Math.PI / 2]),
        metalPart(box(), BRONZE.dark, [0, -0.44, 0], [0.08, 0.07, 0.07]),
        part(box(), PALETTE.straw, [0, -0.4, 0], [0.065, 0.03, 0.065]),
      )
    case 'knife':
      return group(
        part(box(), PALETTE.wood, [0, -0.05, 0], [0.05, 0.1, 0.05]),
        part(cone(4), PALETTE.stoneDark, [0, -0.2, 0], [0.06, 0.22, 0.03], [Math.PI, 0, 0]),
      )
    case 'club':
      return group(
        part(cylinder(6), PALETTE.bark, [0, -0.12, 0], [0.06, 0.26, 0.06]),
        part(cylinder(7), PALETTE.bark, [0, -0.36, 0], [0.13, 0.26, 0.13]),
        part(lump(), PALETTE.barkDark, [0.04, -0.44, 0.03], [0.07, 0.07, 0.07]),
      )
    case 'wood-spear':
    case 'flint-spear':
      return group(
        part(cylinder(5), PALETTE.wood, [0, -0.3, 0], [0.04, 1.3, 0.04]),
        part(cone(4), key === 'flint-spear' ? PALETTE.stoneDark : PALETTE.woodLight, [0, -1.02, 0], [0.07, 0.16, 0.07], [Math.PI, 0, 0]),
      )
    case 'oar':
      // A long shaft with a knob at the top, and a broad flat blade at its foot.
      return group(
        part(cylinder(6), PALETTE.woodLight, [0, -0.45, 0], [0.045, 1.2, 0.045]),
        part(box(), PALETTE.wood, [0, 0.16, 0], [0.07, 0.04, 0.07]),
        part(box(), PALETTE.woodLight, [0, -1.2, 0], [0.18, 0.36, 0.03]),
        part(box(), PALETTE.wood, [0, -1.02, 0], [0.1, 0.08, 0.04]),
      )
    case 'bow': {
      // Two limbs bent forward from the grip, and the string straight between their tips (`rest`: where its middle is
      // when it is not drawn; see `poseArms` in player-pose.ts).
      const made = group(
        part(box(), PALETTE.wood, [0, -0.04, 0], [0.05, 0.08, 0.05]),
        part(box(), PALETTE.wood, [0.17, -0.07, 0], [0.32, 0.04, 0.04], [0, 0, 0.25]),
        part(box(), PALETTE.wood, [-0.17, -0.07, 0], [0.32, 0.04, 0.04], [0, 0, -0.25]),
      )
      made.add(bowString(0.32, -0.03))
      return made
    }
    case 'bone-longbow':
      return boneLongbow()
    case 'skewer':
      return skewer()
    case 'permafrost':
      return permafrost()
    case 'sling': {
      // Two thin cords from the fist (a loop round a finger) down to a leather pouch cupping a stone. The cords and
      // pouch hang from a pivot (`sling-cords`) along the hand's -y, so they hang down from the fist; turned a quarter
      // round (see `poseArms` in player-pose.ts), they stand straight out to the side, to be whirled round. The stone
      // (`sling-stone`) is gone once it has been let fly.
      const cords = new THREE.Group()
      cords.name = 'sling-cords'
      const length = 0.24
      for (const z of [-1, 1]) cords.add(stick(PALETTE.rope, [0, 0, z * 0.006], [0, -length, z * 0.034], 0.012, 4))
      const pouch = part(
        geometry('slingPouch', () => new THREE.SphereGeometry(0.5, 7, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
        PALETTE.hide,
        [0, -length - 0.004, 0],
        [0.075, 0.07, 0.09],
      )
      pouch.material = bothSides(PALETTE.hide)
      cords.add(pouch)
      cords.add(part(box(), PALETTE.barkDark, [0, -length + 0.002, 0], [0.072, 0.012, 0.086]))
      const stone = part(lump(), PALETTE.stoneDark, [0, -length - 0.006, 0], [0.06, 0.055, 0.06])
      stone.name = 'sling-stone'
      cords.add(stone)
      return group(
        part(
          geometry('slingLoop', () => new THREE.TorusGeometry(0.5, 0.18, 4, 8)),
          PALETTE.rope,
          [0, 0, 0],
          [0.06, 0.06, 0.06],
          [0, Math.PI / 2, 0],
        ),
        cords,
      )
    }
    case 'bronze-sword':
      return bronzeSword()
    case 'bronze-hammer':
      return bronzeHammer()
    case 'bronze-crossbow':
      return bronzeCrossbow()
    case 'hammer':
      // A smith's hammer: a short wooden handle, a bronze head across its end, one face broad and one narrower.
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.2, 0], [0.045, 0.5, 0.045]),
        metalPart(box(), BRONZE.main, [0.02, -0.44, 0], [0.19, 0.08, 0.08]),
        metalPart(box(), BRONZE.light, [0.12, -0.44, 0], [0.012, 0.07, 0.07]),
        metalPart(box(), BRONZE.dark, [-0.08, -0.44, 0], [0.012, 0.05, 0.08]),
      )
    case 'fishing-rod': {
      // A thin rod of pale wood tapering to its tip, the cork grip darker and a bronze reel by the hand: jointed in
      // ROD_SECTIONS sections after the grip (`rod-bend-1` on, each in the one before, which the `fish` pose bends
      // toward the line), and where the line leaves its tip (`rod-tip`, in the last, which the line is drawn from).
      const rod = group(
        part(cylinder(6), PALETTE.wood, [0, -0.12, 0], [0.055, 0.34, 0.055]),
        metalPart(cylinder(10), BRONZE.main, [0.07, -0.06, 0], [0.1, 0.045, 0.1], [0, 0, Math.PI / 2]),
      )
      let joint: THREE.Object3D = rod
      for (let i = 0; i < ROD_SECTIONS; i++) {
        const next = new THREE.Group()
        next.name = `rod-bend-${i + 1}`
        next.position.set(0, i === 0 ? -ROD_GRIP : -ROD_SECTION, 0)
        const thick = 0.034 - (0.016 * i) / (ROD_SECTIONS - 1)
        next.add(part(cylinder(6), PALETTE.woodLight, [0, -ROD_SECTION / 2, 0], [thick, ROD_SECTION, thick]))
        joint.add(next)
        joint = next
      }
      const tip = new THREE.Object3D()
      tip.name = 'rod-tip'
      tip.position.set(0, -ROD_SECTION, 0)
      joint.add(metalPart(cylinder(6), BRONZE.dark, [0, -ROD_SECTION, 0], [0.03, 0.03, 0.03]), tip)
      return rod
    }
    case 'bug-net':
      // A wooden handle running into the rim of a bronze hoop at its end, and a pale, see-through net hanging from the
      // hoop's rim to a point, on the side away from where the hoop opens (-x: held out at rest the hoop opens upwards,
      // and the net hangs under it).
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.22, 0], [0.035, 0.55, 0.035]),
        metalPart(
          geometry('netHoop', () => new THREE.TorusGeometry(0.12, 0.012, 4, 14)),
          BRONZE.main,
          [0, -0.615, 0],
          [1, 1, 1],
          [0, Math.PI / 2, 0],
        ),
        withMaterial(part(cone(10), 0xf0ede4, [-0.11, -0.615, 0], [0.24, 0.22, 0.24], [0, 0, Math.PI / 2]), NET),
      )
    case 'fist-wraps':
      // A thin layer of pale linen wound over the whole fist, knuckles too (just over it: the fist is 0.075 across and
      // 0.07 long), a darker strip across it, and a narrow band round the wrist. One for each hand (see
      // `holdItem` in player-pose.ts).
      return group(
        part(box(), 0xd8cba8, [0, -0.002, 0], [0.081, 0.078, 0.081]),
        part(box(), 0xc4b38b, [0, 0.008, 0], [0.0815, 0.01, 0.0815]),
        part(box(), 0xd8cba8, [0, 0.043, 0], [0.071, 0.026, 0.071]),
      )
    case 'building-hammer':
      // A wooden handle, and a block of stone across its end bound on with rope.
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.22, 0], [0.05, 0.55, 0.05]),
        part(box(), PALETTE.stoneDark, [0, -0.5, 0], [0.24, 0.13, 0.13]),
        part(box(), PALETTE.rope, [0, -0.5, 0], [0.07, 0.15, 0.15]),
      )
    case 'bronze-spade':
      // A wooden shaft with a crosspiece at the top, and a flat bronze blade at its foot.
      return group(
        part(cylinder(6), PALETTE.wood, [0, -0.3, 0], [0.045, 0.75, 0.045]),
        part(box(), PALETTE.wood, [0, 0.08, 0], [0.14, 0.035, 0.035]),
        metalPart(box(), BRONZE.main, [0, -0.78, 0], [0.18, 0.24, 0.02]),
        metalPart(box(), BRONZE.dark, [0, -0.66, 0], [0.08, 0.05, 0.03]),
      )
    case 'wrench':
      // A bronze wrench: a flat shaft with a ring at its end, and the open jaw at its working end.
      return group(
        metalPart(box(), BRONZE.main, [0, -0.2, 0], [0.05, 0.42, 0.022]),
        metalPart(
          geometry('wrenchRing', () => new THREE.TorusGeometry(0.035, 0.012, 4, 10)),
          BRONZE.dark,
          [0, 0.03, 0],
        ),
        metalPart(box(), BRONZE.dark, [0, -0.42, 0], [0.13, 0.05, 0.028]),
        metalPart(box(), BRONZE.main, [-0.045, -0.475, 0], [0.035, 0.09, 0.028]),
        metalPart(box(), BRONZE.main, [0.045, -0.475, 0], [0.035, 0.09, 0.028]),
      )
    default:
      return undefined
  }
}

// A string from tip to tip through a middle point: two thin strands, lit as everything else is (so it is as dark as
// what is round it at night, rather than glowing as a line would).
const STRING = 0xf2efe6
const STRING_THICK = 0.016
export function bowStrands(a: [number, number, number], middle: [number, number, number], b: [number, number, number]): THREE.Group {
  return group(stick(STRING, a, middle, STRING_THICK, 4), stick(STRING, middle, b, STRING_THICK, 4))
}

// A held bow's string: straight from tip to tip (at `x` each side, `y` along the hand), its middle the point drawn back
// (see `pullString`).
function bowString(x: number, y: number): THREE.Group {
  const string = bowStrands([x, y, 0], [0, y, 0], [-x, y, 0])
  string.name = 'bow-string'
  string.userData.rest = y
  string.userData.tips = [
    [x, y, 0],
    [-x, y, 0],
  ]
  return string
}

// A held bow's string (see `bowString`) with its middle pulled to a point (in the bow's own terms).
export function pullString(string: THREE.Object3D, middle: [number, number, number]): void {
  const tips = string.userData.tips as Array<[number, number, number]> | undefined
  if (!tips || string.children.length < 2) return
  tips.forEach((tip, i) => {
    const strand = string.children[i]
    const start = new THREE.Vector3(...tip)
    const end = new THREE.Vector3(...middle)
    const along = end.clone().sub(start)
    strand.position.copy(start.add(end).multiplyScalar(0.5))
    strand.scale.set(STRING_THICK, Math.max(1e-4, along.length()), STRING_THICK)
    strand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())
  })
}

// The bronze sword, after its icon (icons/tools/weapons/bronze-sword.png): a straight bronze blade, paler down its
// middle, coming to a point, a bronze crossguard and pommel, and a grip bound in leather.
function bronzeSword(): THREE.Group {
  return group(
    metalPart(ball(), BRONZE.dark, [0, 0.075, 0], [0.05, 0.05, 0.05]),
    part(cylinder(6), GRIP, [0, 0, 0], [0.042, 0.13, 0.042]),
    metalPart(box(), BRONZE.dark, [0, -0.075, 0], [0.19, 0.03, 0.05]),
    metalPart(box(), BRONZE.main, [0, -0.39, 0], [0.065, 0.6, 0.016]),
    metalPart(box(), BRONZE.light, [0, -0.38, 0], [0.018, 0.56, 0.02]),
    metalPart(cone(4), BRONZE.main, [0, -0.74, 0], [0.092, 0.11, 0.022], [Math.PI, Math.PI / 4, 0]),
  )
}

// The bronze hammer, after its icon (icons/tools/weapons/bronze-hammer.png): a war hammer, a long haft bound at the grip
// and capped, and a great bronze head across its end, its two faces pale, a darker collar where it meets the haft.
function bronzeHammer(): THREE.Group {
  return group(
    part(cylinder(6), PALETTE.wood, [0, -0.3, 0], [0.05, 0.82, 0.05]),
    part(cylinder(6), GRIP, [0, 0.02, 0], [0.058, 0.16, 0.058]),
    metalPart(ball(), BRONZE.dark, [0, 0.12, 0], [0.06, 0.06, 0.06]),
    metalPart(box(), BRONZE.main, [0, -0.74, 0], [0.36, 0.17, 0.17]),
    metalPart(box(), BRONZE.light, [0.183, -0.74, 0], [0.012, 0.15, 0.15]),
    metalPart(box(), BRONZE.light, [-0.183, -0.74, 0], [0.012, 0.15, 0.15]),
    metalPart(box(), BRONZE.dark, [0, -0.74, 0], [0.1, 0.19, 0.19]),
  )
}

// The bronze crossbow, after its icon (icons/tools/weapons/bronze-crossbow.png): a wooden stock along the hand's -y (so
// it points the way the arm does, held up to aim), a bronze bow across its far end, its limbs swept back, the string
// drawn back to the catch, and a bolt laid in it; a bronze trigger under the stock.
function bronzeCrossbow(): THREE.Group {
  const made = group(
    part(box(), PALETTE.wood, [0, -0.2, 0], [0.065, 0.62, 0.06]),
    part(box(), PALETTE.bark, [-0.015, 0.07, 0], [0.1, 0.14, 0.07]),
    metalPart(box(), BRONZE.dark, [0, -0.5, 0], [0.085, 0.06, 0.085]),
    metalPart(box(), BRONZE.dark, [-0.05, -0.08, 0], [0.05, 0.025, 0.02]),
    // The bolt: its shaft along the top of the stock (the hand's +x is up, held level), its point at the front.
    part(cylinder(5), PALETTE.woodLight, [0.045, -0.3, 0], [0.018, 0.42, 0.018]),
    metalPart(cone(4), BRONZE.light, [0.045, -0.53, 0], [0.03, 0.06, 0.03], [Math.PI, 0, 0]),
  )
  // The limbs, out to each side and swept back a little, and the string from tip to tip, drawn back to the catch.
  for (const side of [-1, 1]) {
    made.add(metalPart(box(), BRONZE.main, [0, -0.47, side * 0.16], [0.035, 0.035, 0.3], [-side * 0.25, 0, 0]))
    made.add(metalPart(box(), BRONZE.light, [0.016, -0.47, side * 0.16], [0.006, 0.02, 0.28], [-side * 0.25, 0, 0]))
  }
  made.add(bowStrands([0, -0.43, 0.3], [0.02, -0.22, 0], [0, -0.43, -0.3]))
  return made
}

// The bone longbow, after its icon (icons/tools/weapons/bone-longbow.png): a long bow of bone in one smooth curve, thick
// at the grip and tapering to the tips, its grip bound in leather; its tips capped darker and bent back a little, nocked
// for the string, which runs straight between them.
function boneLongbow(): THREE.Group {
  const half = 0.46
  const depth = 0.11
  const at = (t: number): [number, number, number] => [t * half, depth * t * t, 0]
  const made = group()
  const steps = 12
  for (let i = 0; i < steps; i++) {
    const from = -1 + (2 * i) / steps
    const to = -1 + (2 * (i + 1)) / steps
    made.add(stick(PALETTE.bone, at(from), at(to), 0.052 - 0.024 * Math.abs((from + to) / 2), 6))
  }
  made.add(stick(GRIP, at(-0.15), at(0.15), 0.066, 6))
  for (const side of [-1, 1]) {
    const tip = at(side)
    made.add(stick(PALETTE.boneDark, tip, [tip[0] + side * 0.045, tip[1] - 0.045, 0], 0.03, 5))
    made.add(part(ball(), PALETTE.boneDark, tip, [0.036, 0.036, 0.036]))
  }
  made.add(bowString(half, depth))
  return made
}

// The skewer, after its icon (icons/tools/weapons/skewer.png): a long spear of bone, capped at its butt, its lower half
// bound in a leather grip; at its head, bound on with leather, a long point of bone barbed back along both edges.
function skewer(): THREE.Group {
  const made = group(
    part(cylinder(6), PALETTE.bone, [0, -0.3, 0], [0.045, 1.3, 0.045]),
    part(ball(), PALETTE.bone, [0, 0.36, 0], [0.066, 0.066, 0.066]),
    part(cylinder(6), GRIP, [0, 0.05, 0], [0.058, 0.52, 0.058]),
    part(cylinder(6), GRIP, [0, -0.93, 0], [0.06, 0.08, 0.06]),
    part(cone(4), PALETTE.bone, [0, -1.12, 0], [0.09, 0.3, 0.035], [Math.PI, 0, 0]),
  )
  // The barbs, along both edges of the point, hooked back towards the grip.
  for (const [y, size] of [
    [-1.02, 0.1],
    [-1.1, 0.075],
  ] as const) {
    for (const side of [-1, 1]) made.add(part(cone(3), PALETTE.boneDark, [side * 0.05, y, 0], [0.03, size, 0.022], [0, 0, -side * 0.55]))
  }
  return made
}

// Permafrost, after its icon (icons/tools/weapons/permafrost.png): a short staff of bone, capped at its foot, bound in
// leather at the grip and under its head, where three claws of bone hold a great crystal of ice, glowing.
function permafrost(): THREE.Group {
  const made = group(
    part(cylinder(6), PALETTE.bone, [0, -0.22, 0], [0.042, 0.98, 0.042]),
    part(ball(), PALETTE.boneDark, [0, 0.27, 0], [0.06, 0.06, 0.06]),
    part(cylinder(6), GRIP, [0, 0, 0], [0.056, 0.3, 0.056]),
    part(cylinder(6), GRIP, [0, -0.64, 0], [0.056, 0.09, 0.056]),
  )
  // Three claws, curling up round the crystal.
  for (let i = 0; i < 3; i++) {
    const turn = (i / 3) * Math.PI * 2
    const out = (r: number): [number, number] => [Math.cos(turn) * r, Math.sin(turn) * r]
    const [ax, az] = out(0.025)
    const [bx, bz] = out(0.085)
    const [cx, cz] = out(0.055)
    made.add(stick(PALETTE.bone, [ax, -0.68, az], [bx, -0.78, bz], 0.024, 5))
    made.add(stick(PALETTE.boneDark, [bx, -0.78, bz], [cx, -0.91, cz], 0.018, 5))
  }
  // The crystal: a long point of bright ice, a short one over it, and a glint.
  const crystal = group()
  crystal.position.set(0, -0.85, 0)
  const ice = (
    geometry: THREE.BufferGeometry,
    color: number,
    at: [number, number, number],
    scale: [number, number, number],
    turn: [number, number, number] = [0, 0, 0],
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, glowing(color))
    mesh.position.set(...at)
    mesh.scale.set(...scale)
    mesh.rotation.set(...turn)
    return mesh
  }
  crystal.add(ice(cone(5), 0x6fd8ff, [0, -0.1, 0], [0.15, 0.24, 0.15], [Math.PI, 0, 0]))
  crystal.add(ice(cone(5), 0xbff0ff, [0, 0.045, 0], [0.15, 0.09, 0.15]))
  crystal.add(ice(box(), 0xffffff, [0.035, -0.02, 0.03], [0.012, 0.09, 0.012], [0, 0.6, 0.15]))
  made.add(crystal)
  return made
}
// A fishing rod (see `heldModel`): its grip (tiles from the fist), and its sections after it, each this long: 1.25 tiles
// in all from the fist to the tip.
const ROD_GRIP = 0.29
const ROD_SECTION = 0.24
const ROD_SECTIONS = 4

// A bug net's net: pale and see-through, seen from both sides.
const NET = new THREE.MeshStandardMaterial({
  color: 0xf0ede4,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
  roughness: 1,
  metalness: 0,
  side: THREE.DoubleSide,
})
function withMaterial(mesh: THREE.Mesh, material: THREE.Material): THREE.Mesh {
  mesh.material = material
  return mesh
}
