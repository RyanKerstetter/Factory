import * as THREE from 'three'
import { liquidLook } from '../../ui/liquids.ts'
import { tiledChance } from '@factory/shared'
import { mottled, plank, RAMPS, rowOfStones, tone } from '../brushes.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { paintOver } from '../paint-over.ts'
import { painting, PaintedModel } from '../painted.ts'
import { hoop, lathed } from '../rounds.ts'
import { BARK, IRON_BAND, OAK_PALE } from '../stuffs.ts'
import {
  ball,
  bothSides,
  box,
  BRONZE,
  cone,
  COPPER,
  cylinder,
  geometry,
  group,
  lump,
  material,
  merged,
  metalPart,
  PALETTE,
  PALM_WOOD,
  part,
  type Piece,
  roundBall,
  soft,
  stick,
  turned,
} from './parts.ts'
import { heldModel } from './people.ts'

// The work stations (the stump, the carpenter's bench, the pottery station, the anvil, the alchemy table, the disassembly
// table), built of plain parts and painted over (see paint-over.ts), and the tools that rest on them.

// The cut top of a stump: rings of pale wood round a dark heart, a split running out from it, inside the bark.
const STUMP_WIDE = 13
const stumpTop = painting(STUMP_WIDE, STUMP_WIDE, (on) => {
  const { pale, bark } = RAMPS
  const middle = (STUMP_WIDE - 1) / 2
  for (let y = 0; y < STUMP_WIDE; y++) {
    for (let x = 0; x < STUMP_WIDE; x++) {
      const far = Math.hypot(x - middle + 0.4, y - middle) + 0.35 * mottled(x * 5, y * 5)
      const ring = [2, 4, 5, 3, 5, 6, 4][Math.min(6, Math.round(far))]
      on.set(x, y, far > 5.9 ? tone(bark, y < middle ? 5 : 3) : tone(pale, ring + (y < 4 ? 1 : 0)))
    }
  }
  for (const [x, y] of [
    [7, 6],
    [8, 7],
    [9, 7],
    [10, 8],
  ] as const)
    on.set(x, y, tone(pale, 1))
})
// Its bark, all the way round: ridges running up it, dark between, moss-dark at the foot.
const STUMP_ROUND = 40
const stumpBark = painting(STUMP_ROUND, 6, (on) => {
  for (const [k, { start, length }] of rowOfStones(STUMP_ROUND, 1451, 2, 4).entries()) {
    plank(on, start, 0, 6, length, RAMPS.bark, 1452 + k, { upright: true, base: 3 + (k % 3 === 0 ? 1 : 0), lit: [false, true] })
    on.fill(start + length - 1, 0, 1, 6, tone(RAMPS.bark, 0))
  }
})
// A stump, after its icon (icons/buildings/station/stump.png), with `tool` (an item key) in it: an axe is sunk blade
// first into its top, its handle up at a slant; a knife stuck point first into it, its handle up; any other tool lies on
// its top (see `restingTool`).
export function stump(tool?: string): THREE.Group {
  const wood = new PaintedModel()
  const [high, wide] = [0.36, STUMP_WIDE / TILE]
  wood.ring([0, 0, 0], [high, wide - 0.03], [0, wide + 0.12], STUMP_ROUND, { show: stumpBark, fit: 'down' })
  wood.disc([0, high, 0], wide - 0.03, { show: stumpTop, fit: true })
  // Its roots, thick where they leave it and thin out in the ground.
  for (const [k, turn] of [0.5, 1.75, 2.75, 4.1, 5.4].entries()) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const long = 0.5 + 0.06 * (k % 3)
    wood.stick([cos * 0.3, 0.12, sin * 0.3], [cos * 0.45, 0.04, sin * 0.45], 0.17, { ...BARK, from: [k * 9, k * 4] })
    wood.stick([cos * 0.43, 0.045, sin * 0.43], [cos * (long + 0.08), -0.02, sin * (long + 0.08)], 0.1, { ...BARK, from: [k * 11, k * 4] })
  }
  const made = group(wood.mesh())
  if (tool === 'axe') made.add(axe())
  else if (tool === 'knife') {
    // Point first into the wood, half the blade sunk in, leaning a little.
    const knife = heldModel('knife')!
    knife.scale.setScalar(1.5)
    knife.position.set(0.1, 0.7, 0.02)
    knife.rotation.set(0.2, 0.6, 0.25)
    made.add(knife)
  } else if (tool) {
    const resting = restingTool(tool)
    if (resting) {
      resting.position.set(-0.08, 0.38, 0.04)
      made.add(resting)
    }
  }
  return paintOver(made)
}

// A tool lying on a flat top (its foot at y = 0): an axe, a pickaxe, a knife, a hammer or a wrench on its side, its
// handle along x from about x = 0 to x = 0.45; a mortar and pestle standing, the pestle leaning in the bowl. Undefined
// for anything else.
export function restingTool(key: string): THREE.Group | undefined {
  if (key === 'mortar') return mortar()
  const held = heldModel(key)
  if (!held || !['axe', 'pickaxe', 'knife', 'hammer', 'wrench', 'bronze-axe', 'bronze-pickaxe'].includes(key)) return undefined
  // Turned about its handle so its head lies flat (an axe's blade already does), then laid down along x.
  if (key !== 'axe' && key !== 'bronze-axe') held.rotation.y = Math.PI / 2
  const laid = group(held)
  laid.rotation.z = Math.PI / 2
  // Up off the top by half its thickness (the head is the thickest part).
  laid.position.y = key === 'knife' ? 0.02 : 0.035
  return group(laid)
}

// A mortar and pestle: a squat bowl of stone, dark inside, the pestle leaning in it.
function mortar(): THREE.Group {
  return group(
    part(
      geometry('mortarBowl', () => new THREE.CylinderGeometry(0.5, 0.38, 1, 9)),
      PALETTE.stone,
      [0, 0.055, 0],
      [0.2, 0.11, 0.2],
    ),
    part(cylinder(9), PALETTE.stoneDark, [0, 0.106, 0], [0.15, 0.012, 0.15]),
    stick(PALETTE.stoneDark, [-0.02, 0.07, 0.01], [0.08, 0.24, -0.03], 0.04, 6),
    part(ball(), PALETTE.stoneDark, [0.085, 0.245, -0.032], [0.055, 0.055, 0.055]),
  )
}

// An axe chopped into the top of a stump (y 0.37): its flint blade sunk into the wood, lashed to a handle that sticks
// out, tilted up a little. Built along the handle (y), then laid over.
function axe(): THREE.Group {
  const made = group(
    part(cylinder(6), PALETTE.wood, [0, 0.3, 0], [0.075, 0.62, 0.075]),
    part(lump(), PALETTE.stoneDark, [0.12, 0.05, 0], [0.3, 0.2, 0.08]),
    part(cylinder(6), PALETTE.rope, [0, 0.06, 0], [0.11, 0.12, 0.11]),
  )
  made.position.set(-0.12, 0.4, 0.05)
  made.rotation.set(0, 0.5, -0.85)
  return made
}

// A carpenter's bench, after its icon (icons/buildings/station/carpenters-bench.png): a long top of planks on four legs,
// a shelf under it with planks on it, and behind, a pegboard of dark holes with a saw, a hammer and a square hung on it;
// a saw and a plank lie on the top, and a vice is clamped to its right-hand end.
export function carpentersBench(): THREE.Group {
  const made = group()
  const back = -0.26
  // The top: planks along it, seams between them, its front edge pale.
  for (const [i, z] of [-0.18, 0, 0.18].entries()) made.add(part(box(), i === 1 ? PALETTE.woodLight : PALETTE.wood, [0, 0.5, z + 0.06], [0.96, 0.07, 0.175]))
  for (const z of [-0.03, 0.15]) made.add(part(box(), PALETTE.barkDark, [0, 0.537, z], [0.96, 0.004, 0.01]))
  made.add(part(box(), PALETTE.troughRim, [0, 0.5, 0.33], [0.97, 0.072, 0.02]))
  // The legs, a rail under the front of the top, and the shelf low down, two planks on it.
  for (const [lx, lz] of [
    [-0.42, -0.2],
    [0.42, -0.2],
    [-0.42, 0.3],
    [0.42, 0.3],
  ])
    made.add(part(box(), PALETTE.bark, [lx, 0.23, lz], [0.08, 0.46, 0.08]))
  made.add(part(box(), PALETTE.barkDark, [0, 0.43, 0.3], [0.78, 0.06, 0.04]))
  made.add(part(box(), PALETTE.wood, [0, 0.12, 0.05], [0.8, 0.03, 0.46]))
  made.add(part(box(), PALETTE.woodLight, [-0.1, 0.15, 0.08], [0.6, 0.03, 0.12], [0, 0.06, 0]))
  made.add(part(box(), PALETTE.wood, [-0.08, 0.18, 0.06], [0.56, 0.03, 0.11], [0, -0.04, 0]))
  // The pegboard behind, on two posts, its holes in two rows.
  for (const lx of [-0.44, 0.44]) made.add(part(box(), PALETTE.bark, [lx, 0.76, back], [0.07, 0.52, 0.06]))
  made.add(part(box(), PALETTE.wood, [0, 0.8, back], [0.86, 0.4, 0.04]))
  made.add(part(box(), PALETTE.troughRim, [0, 1.01, back], [0.92, 0.04, 0.06]))
  for (const y of [0.9, 0.72]) for (let i = 0; i < 6; i++) made.add(part(box(), PALETTE.barkDark, [-0.3 + i * 0.12, y, back + 0.022], [0.04, 0.04, 0.004]))
  // Hung on it: a saw (its handle and blade), a hammer, a square.
  made.add(part(box(), PALETTE.wood, [-0.28, 0.82, back + 0.04], [0.08, 0.1, 0.025]))
  made.add(part(box(), PALETTE.iron, [-0.28, 0.67, back + 0.04], [0.07, 0.22, 0.008]))
  made.add(part(box(), PALETTE.woodLight, [0.02, 0.78, back + 0.04], [0.025, 0.2, 0.025]))
  made.add(part(box(), PALETTE.iron, [0.02, 0.88, back + 0.045], [0.1, 0.04, 0.04]))
  made.add(part(box(), PALETTE.iron, [0.26, 0.86, back + 0.04], [0.14, 0.025, 0.008]))
  made.add(part(box(), PALETTE.iron, [0.32, 0.79, back + 0.04], [0.025, 0.14, 0.008]))
  // On the top: a saw lying across it, and a plank.
  made.add(part(box(), PALETTE.iron, [0.12, 0.54, 0.16], [0.3, 0.008, 0.08], [0, 0.3, 0]))
  made.add(part(box(), PALETTE.wood, [-0.06, 0.55, 0.2], [0.1, 0.03, 0.06], [0, 0.3, 0]))
  made.add(part(box(), PALETTE.woodLight, [-0.22, 0.55, 0.02], [0.4, 0.03, 0.1], [0, -0.08, 0]))
  // The vice at the right-hand end, with its screw.
  made.add(part(box(), PALETTE.bark, [0.47, 0.46, 0.22], [0.08, 0.16, 0.14]))
  made.add(part(cylinder(6), PALETTE.iron, [0.53, 0.46, 0.22], [0.025, 0.12, 0.025], [0, 0, Math.PI / 2]))
  return paintOver(made)
}

// A pottery station, after its icon (icons/buildings/station/pottery-station.png): a shallow, straight-sided wooden tub
// of staves bound by two dark hoops, on three splayed legs braced by rails, with a spindle down its middle to a foot. On
// top, inside a thick wooden rim, the wheel: a bevelled grey stone disc, paler at its edge, with throwing rings worn
// into it and a dark hub. Its wood in the same oak browns as the stump's, the oak workbench's and the other stations'
// (PALETTE.wood, woodLight, bark and barkDark).
const POTTERY = { leg: PALETTE.bark, legDark: PALETTE.barkDark, spindle: 0x2e2117 }
// The tub and the wheel in it: how high the tub's foot is and how high it stands, how far out it goes and its rim does,
// and how far across the wheel is, its throwing rings worn into it.
const TUB = { foot: 0.36, high: 0.22, out: 0.34, rim: 0.4, wheel: 0.6 }
const STAVES = 14
const wheelTop = painting(10, 10, (on) => {
  const { sky, char } = RAMPS
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      const [dx, dz] = [x - 4.5, y - 4.5]
      const far = Math.hypot(dx, dz)
      on.set(
        x,
        y,
        far < 1
          ? tone(char, 2)
          : tone(sky, far > 3.9 ? (dx + dz < 0 ? 6 : 4) : (far > 2 && far < 3 ? 3.6 : 4.8) - (dx + dz) * 0.08 + 0.5 * mottled(x * 6, y * 6)),
      )
    }
  }
})
function potteryTub(): PaintedModel {
  const { oak } = RAMPS
  const made = lathed(
    new PaintedModel(),
    [0, TUB.foot, 0],
    TUB.high,
    (up) => TUB.out + 0.02 * up,
    (_, up, round) => {
      const along = round * STAVES
      return tone(
        oak,
        along % 1 < 0.3
          ? 1.6
          : 4 + (tiledChance(Math.floor(along), 1, 1471) - 0.5) * 2 + (tiledChance(Math.floor(along), Math.floor(up * 3), 1472) > 0.7 ? 0.8 : 0),
      )
    },
  )
  const top = TUB.foot + TUB.high
  hoop(made, [0, 0, 0], TUB.foot + 0.05, 0.075, [TUB.out * 2 + 0.07, TUB.out * 2 + 0.075], 0.06, IRON_BAND)
  hoop(made, [0, 0, 0], top - 0.04, 0.08, [TUB.rim * 2, TUB.rim * 2 - 0.02], TUB.rim - TUB.wheel / 2, OAK_PALE)
  return made.disc([0, top + 0.03, 0], TUB.wheel + 0.02, { show: wheelTop })
}
export function potteryStation(): THREE.Group {
  const made = group(
    ...merged('pottery', () => {
      const pieces: Piece[] = []
      // The legs: square posts splayed out from under the tub, each on a foot, and rails between them low down.
      const legFoot = (angle: number): [number, number, number] => [Math.cos(angle) * 0.4, 0.02, Math.sin(angle) * 0.4]
      // Turned so one leg stands at the back and two at the front corners (none straight at the camera).
      const turn = Math.PI / 2 + Math.PI / 3
      for (let i = 0; i < 3; i++) {
        const angle = (i / 3) * Math.PI * 2 + turn
        const foot = legFoot(angle)
        const top = new THREE.Vector3(Math.cos(angle) * 0.26, 0.4, Math.sin(angle) * 0.26)
        const along = top.clone().sub(new THREE.Vector3(...foot))
        const middle = top
          .clone()
          .add(new THREE.Vector3(...foot))
          .multiplyScalar(0.5)
        const leg = new THREE.Object3D()
        leg.position.copy(middle)
        leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize())
        pieces.push({
          shape: box(),
          color: POTTERY.leg,
          at: [middle.x, middle.y, middle.z],
          scale: [0.06, along.length(), 0.06],
          turn: [leg.rotation.x, leg.rotation.y, leg.rotation.z],
        })
        pieces.push({ shape: box(), color: POTTERY.legDark, at: [foot[0], 0.015, foot[2]], scale: [0.09, 0.03, 0.09], turn: [0, -angle, 0] })
        // A rail from this leg to the next, a little way up.
        const next = ((i + 1) / 3) * Math.PI * 2 + turn
        const a = new THREE.Vector3(Math.cos(angle) * 0.36, 0.12, Math.sin(angle) * 0.36)
        const b = new THREE.Vector3(Math.cos(next) * 0.36, 0.12, Math.sin(next) * 0.36)
        const rail = a.clone().add(b).multiplyScalar(0.5)
        pieces.push({
          shape: box(),
          color: POTTERY.legDark,
          at: [rail.x, rail.y, rail.z],
          scale: [a.distanceTo(b), 0.035, 0.035],
          turn: [0, -Math.atan2(b.z - a.z, b.x - a.x), 0],
        })
      }
      // The spindle down the middle, on a round foot.
      pieces.push({ shape: cylinder(8), color: POTTERY.spindle, at: [0, 0.2, 0], scale: [0.08, 0.38, 0.08] })
      pieces.push({ shape: cylinder(10), color: POTTERY.legDark, at: [0, 0.02, 0], scale: [0.2, 0.04, 0.2] })
      return pieces
    }),
  )
  made.add(potteryTub().mesh())
  return paintOver(made)
}

// An anvil, after its icon (icons/buildings/station/bronze-anvil.png): a bronze anvil, its broad flat face (polished
// pale) over a narrow waist on a spreading foot, a horn tapering out to the left and a square heel at the right with
// its hardy hole, set on a squat dark block of wood; and the tool in its tool slot (`tool`, an item key: the hammer)
// lying on its face.
const ANVIL_TOP = 0.33
// The block it stands on: a squat log, ridged with bark, its top cut flat, an iron hoop round it.
function anvilLog(): PaintedModel {
  const { bark, oak } = RAMPS
  const wide = 0.6
  const made = lathed(
    new PaintedModel(),
    [0, 0, 0],
    ANVIL_TOP,
    (up) => wide / 2 + 0.03 * (1 - up),
    (face, _, round, { x, y, z }) => {
      if (face === 'top') return tone(oak, Math.hypot(x, z) > 3.8 ? 1.6 : 2.6 + (Math.round(Math.hypot(x, z)) % 2) + 0.5 * mottled(x * 5, z * 5))
      const ridge = Math.floor(round * 26)
      return tone(bark, (tiledChance(ridge, 2, 1481) > 0.62 ? 1 : 3) + (tiledChance(ridge, y >> 1, 1482) > 0.7 ? 1 : 0))
    },
  )
  hoop(made, [0, 0, 0], ANVIL_TOP * 0.55, 0.08, [wide + 0.075, wide + 0.065], 0.05, IRON_BAND)
  return made
}
export function anvil(tool?: string): THREE.Group {
  const made = group()
  made.add(anvilLog().mesh())
  const y = ANVIL_TOP + 0.005
  // The anvil: its foot, its waist, its body and the polished face on it.
  made.add(metalPart(box(), BRONZE.dark, [0, y + 0.03, 0], [0.42, 0.06, 0.3]))
  made.add(metalPart(box(), BRONZE.main, [0, y + 0.075, 0], [0.32, 0.03, 0.22]))
  made.add(metalPart(box(), BRONZE.main, [0, y + 0.13, 0], [0.22, 0.09, 0.15]))
  made.add(metalPart(box(), BRONZE.main, [0.02, y + 0.21, 0], [0.5, 0.08, 0.21]))
  made.add(metalPart(box(), BRONZE.light, [0.02, y + 0.252, 0], [0.48, 0.006, 0.19]))
  // The horn: tapering out from the left end of the face to a point.
  made.add(metalPart(cone(8), BRONZE.main, [-0.33, y + 0.215, 0], [0.15, 0.2, 0.13], [0, 0, Math.PI / 2]))
  made.add(metalPart(cone(8), BRONZE.bright, [-0.33, y + 0.235, 0], [0.08, 0.19, 0.08], [0, 0, Math.PI / 2]))
  // The heel at the right, square, and the hardy hole and the pritchel hole in the face.
  made.add(metalPart(box(), BRONZE.dark, [0.3, y + 0.21, 0], [0.1, 0.07, 0.17]))
  made.add(part(box(), BRONZE.shadow, [0.19, y + 0.256, 0.03], [0.035, 0.004, 0.035]))
  made.add(part(box(), BRONZE.shadow, [0.12, y + 0.256, -0.04], [0.018, 0.004, 0.018]))
  const resting = tool ? restingTool(tool) : undefined
  if (resting) {
    resting.position.set(-0.08, y + 0.255, 0.035)
    resting.rotation.y = 0.35
    made.add(resting)
  }
  return paintOver(made)
}

// The disassembly table, after its icon (icons/buildings/disassembly-table.png): a low, flat table, four square legs of
// oak under a thick slab of hard blue-grey stone; and lying on it a small saw, its toothed grey blade, and its wooden
// handle.
const DISASSEMBLY = {
  woodDark: 0x753d20,
  leg: 0x542d19,
  stone: 0x4f607e,
  blade: 0x9aa3b8,
  teeth: 0x646882,
  handle: 0xc17638,
}
export function disassemblyTable(): THREE.Group {
  const made = group()
  const top = 0.5
  // The top: a thick slab of stone, the whole of it, on the legs.
  made.add(part(box(), DISASSEMBLY.stone, [0, top - 0.025, 0], [0.98, 0.11, 0.66]))
  // The legs, square, and stretchers low down between them.
  for (const [lx, lz] of [
    [-0.42, -0.26],
    [0.42, -0.26],
    [-0.42, 0.26],
    [0.42, 0.26],
  ])
    made.add(part(box(), DISASSEMBLY.leg, [lx, (top - 0.08) / 2, lz], [0.1, top - 0.08, 0.1]))
  for (const lz of [-0.26, 0.26]) made.add(part(box(), DISASSEMBLY.woodDark, [0, 0.12, lz], [0.78, 0.05, 0.05]))
  // The saw: its blade lying on the stone with its toothed edge towards the front, its handle at the back; small, three
  // fifths of a long one.
  const saw = group()
  saw.add(part(box(), DISASSEMBLY.blade, [0, 0, 0], [0.5, 0.012, 0.14]))
  for (let i = 0; i < 9; i++) saw.add(part(cone(3), DISASSEMBLY.teeth, [-0.22 + i * 0.055, 0, 0.08], [0.03, 0.012, 0.03], [Math.PI / 2, 0, 0]))
  saw.add(part(box(), DISASSEMBLY.handle, [-0.31, 0.02, -0.01], [0.13, 0.05, 0.15]))
  saw.add(part(box(), DISASSEMBLY.leg, [-0.31, 0.046, -0.01], [0.07, 0.008, 0.07]))
  saw.scale.setScalar(0.6)
  saw.position.set(0.06, top + 0.035, 0.08)
  saw.rotation.set(0, -0.35, 0)
  made.add(saw)
  return paintOver(made)
}

// An alchemy table, after its icon (icons/buildings/station/alchemy-table.png), built as the other stations are (the
// oak workbench's way): a top of three palm planks (a lighter wood than oak) with seams between, rails under it all
// round, four square legs braced by stretchers low down and a shelf on them with a jar and a stoppered bottle; and on
// top, a small round bottle of green potion, a tall flask of purple with a glass neck and a cork, a rack of three
// vials, a mortar and pestle, and at the back its tank: a copper basin on three stubby feet that holds a bucket of
// liquid (`liquid`, by name; `fill` 0 to 1), its surface showing in the liquid's colour.
const ALCHEMY = {
  green: 0x5bbe50,
  purple: 0x764c99,
  glass: 0xd3e9e9,
  cork: 0xad8e61,
  rack: 0x7a5230,
  stone: 0x8c8a86,
  stoneDark: 0x6a6864,
}
export function alchemyTable(liquid = '', fill = 0): THREE.Group {
  const made = group()
  const top = 0.585
  // The top: three planks, seams between them, the middle one a shade lighter.
  for (const z of [-0.23, 0, 0.23]) made.add(part(box(), z === 0 ? PALM_WOOD.plankLight : PALM_WOOD.plank, [0, 0.545, z], [0.96, 0.08, 0.225]))
  for (const z of [-0.115, 0.115]) made.add(part(box(), PALM_WOOD.seam, [0, 0.587, z], [0.96, 0.004, 0.012]))
  // Rails under the top, all round.
  made.add(part(box(), PALM_WOOD.rail, [0, 0.465, 0.27], [0.78, 0.08, 0.04]))
  made.add(part(box(), PALM_WOOD.rail, [0, 0.465, -0.27], [0.78, 0.08, 0.04]))
  made.add(part(box(), PALM_WOOD.rail, [-0.38, 0.465, 0], [0.04, 0.08, 0.5]))
  made.add(part(box(), PALM_WOOD.rail, [0.38, 0.465, 0], [0.04, 0.08, 0.5]))
  // The legs, stretchers low down between them, and a shelf on those.
  for (const [lx, lz] of [
    [-0.38, -0.27],
    [0.38, -0.27],
    [-0.38, 0.27],
    [0.38, 0.27],
  ])
    made.add(part(box(), PALM_WOOD.leg, [lx, 0.25, lz], [0.09, 0.5, 0.09]))
  for (const lx of [-0.38, 0.38]) made.add(part(box(), PALM_WOOD.legDark, [lx, 0.12, 0], [0.05, 0.05, 0.56]))
  made.add(part(box(), PALM_WOOD.plank, [0, 0.15, 0], [0.74, 0.03, 0.44]))
  // On the shelf: a squat jar of something green, and a stoppered bottle.
  made.add(soft(cylinder(10), ALCHEMY.glass, [-0.18, 0.225, -0.05], [0.13, 0.12, 0.13]))
  made.add(soft(cylinder(10), ALCHEMY.green, [-0.18, 0.205, -0.05], [0.11, 0.07, 0.11]))
  made.add(soft(cylinder(10), ALCHEMY.cork, [-0.18, 0.29, -0.05], [0.11, 0.02, 0.11]))
  made.add(soft(roundBall(), ALCHEMY.purple, [0.14, 0.215, 0.06], [0.12, 0.12, 0.12]))
  made.add(soft(cylinder(8), ALCHEMY.glass, [0.14, 0.29, 0.06], [0.04, 0.06, 0.04]))
  made.add(soft(cylinder(8), ALCHEMY.cork, [0.14, 0.325, 0.06], [0.045, 0.02, 0.045]))
  // The small green bottle, at the front.
  made.add(soft(roundBall(), ALCHEMY.green, [-0.28, top + 0.07, 0.16], [0.15, 0.14, 0.15]))
  made.add(soft(cylinder(10), ALCHEMY.glass, [-0.28, top + 0.16, 0.16], [0.05, 0.06, 0.05]))
  made.add(soft(cylinder(10), ALCHEMY.cork, [-0.28, top + 0.205, 0.16], [0.055, 0.03, 0.055]))
  // The tall flask: a round belly of purple, a long glass neck, a cork.
  made.add(soft(roundBall(), ALCHEMY.purple, [0.02, top + 0.12, 0.02], [0.24, 0.22, 0.24]))
  made.add(soft(cylinder(12), ALCHEMY.glass, [0.02, top + 0.29, 0.02], [0.07, 0.16, 0.07]))
  made.add(soft(cylinder(12), ALCHEMY.glass, [0.02, top + 0.375, 0.02], [0.09, 0.02, 0.09]))
  made.add(soft(cylinder(10), ALCHEMY.cork, [0.02, top + 0.405, 0.02], [0.065, 0.05, 0.065]))
  // A rack of three vials, at the front on the right.
  made.add(part(box(), ALCHEMY.rack, [0.27, top + 0.015, 0.19], [0.28, 0.03, 0.09]))
  made.add(part(box(), ALCHEMY.rack, [0.27, top + 0.09, 0.19], [0.28, 0.02, 0.09]))
  for (const sx of [-0.13, 0.13]) made.add(part(box(), ALCHEMY.rack, [0.27 + sx, top + 0.05, 0.19], [0.02, 0.1, 0.09]))
  for (const [i, color] of [ALCHEMY.green, ALCHEMY.purple, 0xd8a03c].entries()) {
    const vx = 0.27 + (i - 1) * 0.08
    made.add(soft(cylinder(8), ALCHEMY.glass, [vx, top + 0.1, 0.19], [0.04, 0.16, 0.04]))
    made.add(soft(cylinder(8), color, [vx, top + 0.06, 0.19], [0.042, 0.08, 0.042]))
  }
  // A mortar and pestle, at the back on the left.
  made.add(
    part(
      turned('alchemyMortar', [
        [0, 0],
        [0.07, 0],
        [0.085, 0.04],
        [0.08, 0.08],
        [0.06, 0.08],
        [0.05, 0.035],
        [0, 0.03],
      ]),
      ALCHEMY.stone,
      [-0.3, top, -0.15],
    ),
  )
  made.add(part(cylinder(7), ALCHEMY.stoneDark, [-0.27, top + 0.1, -0.15], [0.025, 0.16, 0.025], [0, 0, -0.5]))
  // The tank: a copper basin on three feet, at the back on the right, and what is in it.
  const basin: [number, number, number] = [0.24, top, -0.12]
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.4
    made.add(metalPart(cylinder(6), COPPER.dark, [basin[0] + Math.cos(angle) * 0.1, top + 0.02, basin[2] + Math.sin(angle) * 0.1], [0.03, 0.04, 0.03]))
  }
  const bowl = (r: number, inset: number): THREE.BufferGeometry =>
    turned(`alchemyBasin${inset}`, [
      [0, 0.04],
      [r * 0.55 - inset, 0.04],
      [r * 0.85 - inset, 0.08],
      [r - inset, 0.15],
      [r - inset, 0.17],
    ])
  const outside = metalPart(bowl(0.17, 0), COPPER.main, basin)
  const inside = new THREE.Mesh(bowl(0.17, 0.012), bothSides(COPPER.deep))
  inside.position.set(basin[0], basin[1] + 0.004, basin[2])
  made.add(outside, inside)
  made.add(
    metalPart(
      geometry('alchemyBasinRim', () => new THREE.TorusGeometry(0.168, 0.01, 6, 20)),
      COPPER.light,
      [basin[0], top + 0.17, basin[2]],
      [1, 1, 1],
      [Math.PI / 2, 0, 0],
    ),
  )
  if (liquid && fill > 0) {
    const y = 0.05 + 0.1 * Math.min(1, fill)
    const surface = new THREE.Mesh(cylinder(16), material(liquidLook(liquid).color))
    surface.position.set(basin[0], top + y, basin[2])
    const r = 0.17 * (y < 0.08 ? 0.55 + ((0.85 - 0.55) * (y - 0.04)) / 0.04 : 0.85 + (0.15 * (y - 0.08)) / 0.07) - 0.014
    surface.scale.set(r * 2, 0.012, r * 2)
    made.add(surface)
  }
  return paintOver(made)
}
