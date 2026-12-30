import * as THREE from 'three'
import { liquidLook } from '../../ui/liquids.ts'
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
  outward,
  PALETTE,
  PALM_WOOD,
  part,
  type Piece,
  profileAt,
  roundBall,
  shade,
  soft,
  stick,
  turned,
} from './parts.ts'
import { heldModel } from './people.ts'

// The work stations (the stump, the oak workbench, the carpenter's bench, the pottery station, the anvil, the alchemy
// table, the disassembly table), and the tools that rest on them.

// A stump, with `tool` (an item key) in it: an axe is sunk blade first into its top, its handle up at a slant; a knife
// stuck point first into it, its handle up; any other tool lies on its top (see `restingTool`).
export function stump(tool?: string): THREE.Group {
  const made = group(
    part(cylinder(12), PALETTE.bark, [0, 0.18, 0], [0.74, 0.36, 0.74]),
    // The cut top: pale wood, with its rings.
    part(cylinder(12), PALETTE.woodLight, [0, 0.365, 0], [0.66, 0.02, 0.66]),
    part(cylinder(12), PALETTE.wood, [0, 0.368, 0], [0.46, 0.02, 0.46]),
    part(cylinder(12), PALETTE.woodLight, [0, 0.371, 0], [0.32, 0.02, 0.32]),
    part(cylinder(10), PALETTE.wood, [0, 0.374, 0], [0.12, 0.02, 0.12]),
  )
  // Ridges of bark up its sides, and roots spreading out into the ground.
  for (let i = 0; i < 7; i++) {
    const turn = (i / 7) * Math.PI * 2 + 0.3
    made.add(part(box(), PALETTE.barkDark, [Math.cos(turn) * 0.37, 0.18, Math.sin(turn) * 0.37], [0.05, 0.34, 0.07], [0, -turn, 0]))
  }
  for (const turn of [0.4, 1.9, 3.3, 4.8]) {
    made.add(stick(PALETTE.bark, [Math.cos(turn) * 0.3, 0.14, Math.sin(turn) * 0.3], [Math.cos(turn) * 0.52, 0, Math.sin(turn) * 0.52], 0.1))
  }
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
  return made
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

// An oak workbench: a thick top of three planks on four legs, braced by rails under the top and stretchers low down, a
// shelf with logs on it, a block for a vice at one end, and on top a stone hammer, a flint knife, a few planks and
// curls of shavings; and the tool in its tool slot (`tool`, an item key), resting on its top at the back.
export function oakWorkbench(tool?: string): THREE.Group {
  const made = group()
  // The top: three planks, seams between them.
  for (const z of [-0.23, 0, 0.23]) made.add(part(box(), z === 0 ? PALETTE.woodLight : PALETTE.wood, [0, 0.54, z], [0.96, 0.08, 0.225]))
  for (const z of [-0.115, 0.115]) made.add(part(box(), PALETTE.barkDark, [0, 0.582, z], [0.96, 0.004, 0.012]))
  // Rails under the top, all round.
  made.add(part(box(), PALETTE.bark, [0, 0.46, 0.27], [0.78, 0.08, 0.04]))
  made.add(part(box(), PALETTE.bark, [0, 0.46, -0.27], [0.78, 0.08, 0.04]))
  made.add(part(box(), PALETTE.bark, [-0.38, 0.46, 0], [0.04, 0.08, 0.5]))
  made.add(part(box(), PALETTE.bark, [0.38, 0.46, 0], [0.04, 0.08, 0.5]))
  // The legs, with stretchers between them near the ground and a shelf on those, two logs on it.
  for (const [lx, lz] of [
    [-0.38, -0.27],
    [0.38, -0.27],
    [-0.38, 0.27],
    [0.38, 0.27],
  ]) {
    made.add(part(box(), PALETTE.bark, [lx, 0.25, lz], [0.09, 0.5, 0.09]))
  }
  for (const lx of [-0.38, 0.38]) made.add(part(box(), PALETTE.barkDark, [lx, 0.12, 0], [0.05, 0.05, 0.56]))
  made.add(part(box(), PALETTE.wood, [0, 0.15, 0], [0.74, 0.03, 0.44]))
  made.add(part(cylinder(7), PALETTE.bark, [-0.12, 0.215, -0.07], [0.1, 0.5, 0.1], [0, 0, Math.PI / 2]))
  made.add(part(cylinder(7), PALETTE.bark, [-0.1, 0.215, 0.06], [0.1, 0.46, 0.1], [0, 0.1, Math.PI / 2]))
  made.add(part(cylinder(7), PALETTE.woodLight, [-0.371, 0.215, -0.07], [0.09, 0.012, 0.09], [0, 0, Math.PI / 2]))
  // A block for a vice at the right-hand end, with its peg.
  made.add(part(box(), PALETTE.bark, [0.44, 0.52, 0.2], [0.1, 0.14, 0.16]))
  made.add(part(cylinder(5), PALETTE.woodLight, [0.5, 0.52, 0.2], [0.025, 0.12, 0.025], [0, 0, Math.PI / 2]))
  const resting = tool ? restingTool(tool) : undefined
  if (!resting) {
    // With no tool in it: a stone hammer (its handle, and its head lashed on), and a flint knife.
    made.add(stick(PALETTE.woodLight, [0.06, 0.6, 0.2], [0.2, 0.6, -0.02], 0.035))
    made.add(part(lump(), PALETTE.stone, [0.21, 0.62, -0.035], [0.14, 0.09, 0.09], [0, 1, 0]))
    made.add(part(box(), PALETTE.rope, [0.205, 0.62, -0.027], [0.05, 0.1, 0.1], [0, 1, 0]))
    made.add(part(box(), PALETTE.wood, [-0.12, 0.595, 0.18], [0.1, 0.025, 0.035], [0, -0.3, 0]))
    made.add(part(cone(4), PALETTE.stoneDark, [-0.22, 0.595, 0.21], [0.04, 0.14, 0.015], [0, -0.3, Math.PI / 2]))
  }
  // A couple of planks, and shavings.
  made.add(part(box(), PALETTE.woodLight, [-0.22, 0.6, -0.14], [0.42, 0.03, 0.11], [0, 0.08, 0]))
  made.add(part(box(), PALETTE.wood, [-0.2, 0.63, -0.13], [0.4, 0.03, 0.1], [0, -0.05, 0]))
  for (const [sx, sz] of [
    [0.02, 0.02],
    [0.08, -0.08],
    [-0.02, 0.12],
    [0.3, 0.14],
  ]) {
    made.add(part(cylinder(5), 0xe6c690, [sx, 0.592, sz], [0.04, 0.01, 0.04]))
  }
  // The tool in its slot, resting at the front of the top, where it is seen (in place of the hammer and knife).
  if (resting) {
    if (tool === 'mortar') resting.position.set(0.12, 0.58, 0.08)
    else {
      resting.position.set(-0.05, 0.58, 0.16)
      resting.rotation.y = 0.15
      resting.scale.setScalar(1.15)
    }
    made.add(resting)
  }
  return made
}

// A palm workbench, after its icon (icons/buildings/station/palm-workbench.png): a thick top of three pale palm planks,
// each end of it capped with a plate of bronze, on four pale legs shod in bronze, braced low down, with a shelf of palm
// planks; a bronze vice stands at the back on the left, its upright through the top; and the tool in its tool slot
// (`tool`, an item key), resting on its top at the front.
export function palmWorkbench(tool?: string): THREE.Group {
  const made = group()
  const top = 0.6
  // The top: three planks, seams between them, a rail under it at the front and the back.
  for (const z of [-0.23, 0, 0.23]) made.add(part(box(), z === 0 ? PALM_WOOD.plankLight : PALM_WOOD.plank, [0, 0.55, z], [0.94, 0.1, 0.225]))
  for (const z of [-0.115, 0.115]) made.add(part(box(), PALM_WOOD.seam, [0, 0.602, z], [0.6, 0.004, 0.012]))
  for (const z of [-0.27, 0.27]) made.add(part(box(), PALM_WOOD.rail, [0, 0.465, z], [0.76, 0.07, 0.04]))
  // The bronze over each end of it, with two rivets.
  for (const side of [-1, 1]) {
    made.add(metalPart(box(), BRONZE.main, [side * 0.385, 0.551, 0], [0.2, 0.116, 0.72]))
    made.add(metalPart(box(), BRONZE.dark, [side * 0.483, 0.545, 0], [0.012, 0.09, 0.66]))
    for (const z of [-0.26, 0.26]) made.add(metalPart(ball(), BRONZE.bright, [side * 0.385, 0.61, z], [0.04, 0.02, 0.04]))
  }
  // The legs in bronze shoes, stretchers low down between them, and a shelf on those with two planks on it.
  for (const lx of [-0.37, 0.37]) {
    for (const lz of [-0.26, 0.26]) {
      made.add(part(box(), PALM_WOOD.plankLight, [lx, 0.25, lz], [0.1, 0.5, 0.1]))
      made.add(metalPart(box(), BRONZE.dark, [lx, 0.03, lz], [0.115, 0.06, 0.115]))
    }
    made.add(part(box(), PALM_WOOD.legDark, [lx, 0.15, 0], [0.05, 0.05, 0.52]))
  }
  made.add(part(box(), PALM_WOOD.rail, [0, 0.18, 0], [0.74, 0.03, 0.42]))
  made.add(part(box(), PALM_WOOD.plankLight, [-0.04, 0.21, -0.05], [0.6, 0.03, 0.13], [0, 0.07, 0]))
  made.add(part(box(), PALM_WOOD.plank, [0, 0.24, -0.02], [0.56, 0.03, 0.12], [0, -0.06, 0]))
  // The vice: its upright, its jaws, and the bar through its head.
  made.add(metalPart(box(), BRONZE.main, [-0.26, top + 0.13, -0.2], [0.09, 0.28, 0.09]))
  made.add(metalPart(box(), BRONZE.dark, [-0.15, top + 0.07, -0.2], [0.07, 0.14, 0.09]))
  made.add(metalPart(cylinder(6), BRONZE.deep, [-0.2, top + 0.07, -0.2], [0.035, 0.12, 0.035], [0, 0, Math.PI / 2]))
  made.add(metalPart(cylinder(6), BRONZE.bright, [-0.26, top + 0.24, -0.2], [0.03, 0.24, 0.03], [Math.PI / 2, 0, 0]))
  // A plank being worked on, at the back.
  made.add(part(box(), PALM_WOOD.plankLight, [0.12, top + 0.02, -0.14], [0.44, 0.035, 0.12], [0, 0.1, 0]))
  const resting = tool ? restingTool(tool) : undefined
  if (resting) {
    if (tool === 'mortar') resting.position.set(0.12, top, 0.1)
    else {
      resting.position.set(-0.08, top, 0.16)
      resting.rotation.y = 0.12
      resting.scale.setScalar(1.15)
    }
    made.add(resting)
  }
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
  return made
}

// A pottery station, after its icon (icons/buildings/station/pottery-station.png): a shallow, straight-sided wooden tub
// of staves bound by two dark hoops, on three splayed legs braced by rails, with a spindle down its middle to a foot. On
// top, inside a thick wooden rim, the wheel: a bevelled grey stone disc, paler at its edge, with throwing rings worn
// into it and a dark hub. Its wood in the same oak browns as the stump's, the oak workbench's and the other stations'
// (PALETTE.wood, woodLight, bark and barkDark), the staves a shade apart.
const POTTERY = {
  staves: [PALETTE.wood, 0xa47b4d, 0x936d43, 0xab8455],
  core: 0x2e1f14,
  hoop: 0x2e2117,
  rim: PALETTE.bark,
  rimTop: PALETTE.wood,
  leg: PALETTE.bark,
  legDark: PALETTE.barkDark,
  spindle: 0x2e2117,
  wheel: 0xabb3d2,
  wheelEdge: 0xb6c7e9,
  wheelSide: 0x8088a7,
  groove: 0x8a93b0,
  hub: 0x171b34,
}
// The tub's outside (radius and height, bottom to top): straight up and down.
const POTTERY_TUB: ReadonlyArray<readonly [number, number]> = [
  [0.35, 0.38],
  [0.35, 0.55],
]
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
      // The tub: a dark core, closed under, with staves round it, each lying along its slope.
      pieces.push({
        shape: turned('potteryCore', [[0, 0.37], ...POTTERY_TUB.map(([r, y]) => [r - 0.012, y] as const), [0, 0.55]]),
        color: POTTERY.core,
        at: [0, 0, 0],
      })
      const staves = 16
      for (let i = 0; i < staves; i++) {
        const angle = (i / staves) * Math.PI * 2
        const low = POTTERY_TUB[0]
        const high = POTTERY_TUB[POTTERY_TUB.length - 1]
        const y = (low[1] + high[1]) / 2
        const { r, slope } = profileAt(POTTERY_TUB, y)
        const width = ((Math.PI * 2 * r) / staves) * 0.94
        pieces.push({
          shape: box(),
          color: POTTERY.staves[Math.floor(shade(i, 1) * POTTERY.staves.length)],
          at: [Math.cos(angle) * r, y, Math.sin(angle) * r],
          scale: [width, (high[1] - low[1]) * Math.hypot(1, slope) * 1.02, 0.03],
          facing: outward(angle, (high[0] - low[0]) / (high[1] - low[1])),
        })
      }
      // Two hoops round it, standing just proud of the staves.
      for (const y of [0.41, 0.51]) {
        const { r } = profileAt(POTTERY_TUB, y)
        pieces.push({
          shape: geometry(`hoop${r.toFixed(3)}`, () => new THREE.TorusGeometry(r + 0.02, 0.014, 4, 28)),
          color: POTTERY.hoop,
          at: [0, y, 0],
          turn: [Math.PI / 2, 0, 0],
        })
      }
      // The rim: a ring round the top, its top paler.
      pieces.push({
        shape: turned('potteryRim', [
          [0.33, 0.53],
          [0.385, 0.53],
          [0.39, 0.58],
          [0.375, 0.6],
          [0.33, 0.6],
          [0.325, 0.565],
          [0.33, 0.53],
        ]),
        color: POTTERY.rim,
        at: [0, 0, 0],
      })
      pieces.push({
        shape: turned('potteryRimTop', [
          [0.335, 0.601],
          [0.37, 0.601],
          [0.37, 0.603],
          [0.335, 0.603],
          [0.335, 0.601],
        ]),
        color: POTTERY.rimTop,
        at: [0, 0, 0],
      })
      // The wheel: a bevelled stone disc, its pale edge, rings worn into its face, and the hub.
      pieces.push({
        shape: turned('potteryWheel', [
          [0, 0.55],
          [0.29, 0.55],
          [0.31, 0.575],
          [0.3, 0.59],
          [0, 0.59],
        ]),
        color: POTTERY.wheelSide,
        at: [0, 0, 0],
      })
      pieces.push({
        shape: turned('potteryWheelEdge', [
          [0.26, 0.59],
          [0.3, 0.59],
          [0.29, 0.596],
          [0.26, 0.596],
          [0.26, 0.59],
        ]),
        color: POTTERY.wheelEdge,
        at: [0, 0, 0],
      })
      pieces.push({
        shape: turned('potteryWheelFace', [
          [0, 0.591],
          [0.26, 0.591],
          [0.26, 0.594],
          [0, 0.594],
        ]),
        color: POTTERY.wheel,
        at: [0, 0, 0],
      })
      for (const r of [0.1, 0.15, 0.2]) {
        pieces.push({
          shape: turned(`potteryGroove${r}`, [
            [r, 0.594],
            [r + 0.012, 0.594],
            [r + 0.012, 0.5955],
            [r, 0.5955],
            [r, 0.594],
          ]),
          color: POTTERY.groove,
          at: [0, 0, 0],
        })
      }
      pieces.push({ shape: cylinder(10), color: POTTERY.hub, at: [0, 0.598, 0], scale: [0.09, 0.012, 0.09] })
      pieces.push({ shape: cylinder(8), color: POTTERY.spindle, at: [0, 0.607, 0], scale: [0.035, 0.01, 0.035] })
      return pieces
    }),
  )
  return made
}

// An anvil, after its icon (icons/buildings/station/bronze-anvil.png): a bronze anvil, its broad flat face (polished
// pale) over a narrow waist on a spreading foot, a horn tapering out to the left and a square heel at the right with
// its hardy hole, set on a squat dark block of wood; and the tool in its tool slot (`tool`, an item key: the hammer)
// lying on its face.
const ANVIL_TOP = 0.33
export function anvil(tool?: string): THREE.Group {
  const made = group()
  // The block it stands on: a squat dark log, its top cut flat, ridged with bark.
  made.add(part(cylinder(10), PALETTE.barkDark, [0, ANVIL_TOP / 2, 0], [0.52, ANVIL_TOP, 0.52]))
  made.add(part(cylinder(10), 0x5a3a26, [0, ANVIL_TOP + 0.003, 0], [0.48, 0.01, 0.48]))
  for (let i = 0; i < 6; i++) {
    const turn = (i / 6) * Math.PI * 2 + 0.25
    made.add(part(box(), 0x2e1f16, [Math.cos(turn) * 0.255, ANVIL_TOP / 2, Math.sin(turn) * 0.255], [0.04, ANVIL_TOP - 0.02, 0.06], [0, -turn, 0]))
  }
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
  return made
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
  return made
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
  return made
}
