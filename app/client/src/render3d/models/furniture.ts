import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { mottled, plank, RAMPS, tone, type Canvas } from '../brushes.ts'
import { FLAMES, flamePictures } from '../flame-pictures.ts'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { flameMesh, painting, PaintedModel, type Fill } from '../painted.ts'
import { hoop, lathed, lumped } from '../rounds.ts'
import { BARK, blotched, CHAR, LOG_END, OAK, ROPE, shades } from '../stuffs.ts'
import { cone, group, lump } from './parts.ts'
import { wear } from './people.ts'

// Furniture and what else is put down to use: tables, a chair, a bed, the sleeping bag, the torch, the target dummy and
// the armour stand (the chest and the straw mat are in homestead.ts). Painted as those are, in the ground's size of
// pixel: simple shapes, thick enough to read at that size, their boards and cloth drawn on them. Boards are of oak, what
// holds them up of darker wood, so a piece stands out from a wooden floor.
const PX = 1 / TILE
const fitted = (width: number, height: number, draw: (on: Canvas) => void): Fill => ({ show: painting(width, height, draw), fit: true })
const OAK_EDGE: Fill = { ...OAK, tint: 0xb9b0a8 }
type Vector = [number, number, number]

// Boards side by side, dark between them, as they are looked down on: `rows` of them, along x or (`upright`) y.
function boards(width: number, height: number, rows: readonly number[], salt: number, upright = false): Fill {
  return fitted(width, height, (on) => {
    const long = upright ? height : width
    let across = 0
    for (const [k, deep] of rows.entries()) {
      plank(on, upright ? across : 0, upright ? 0 : across, long, deep, RAMPS.oak, salt + k, { upright, base: 4, lit: [false, false] })
      across += deep
      if (k < rows.length - 1) for (let along = 0; along < long; along++) on.set(upright ? across - 1 : along, upright ? along : across - 1, tone(RAMPS.oak, 2))
    }
  })
}
// A square leg standing at (x, z): a thicker foot, and a collar round it high up.
function squareLeg(made: PaintedModel, x: number, z: number, high: number): void {
  const from: [number, number] = [x > 0 ? 9 : 0, z > 0 ? 5 : 0]
  made.box([x, high / 2, z], [2 * PX, high, 2 * PX], { ...BARK, from }, { grain: 'y' })
  made.box([x, 0.035, z], [2.8 * PX, 0.07, 2.8 * PX], { ...BARK, from }, { grain: 'y' })
  made.box([x, high * 0.68, z], [2.7 * PX, 0.055, 2.7 * PX], BARK)
}

// ---- tables

const tableBoards = boards(12, 14, [4, 3, 4, 3], 1701)
// A table, after its icon (icons/buildings/furniture/table.png): a top of four boards between two end boards that stand
// out from them, on four square legs, an apron under it with a drop in the middle of its front and back.
export function table(): THREE.Group {
  const made = new PaintedModel()
  const high = 0.52
  made.box([0, high + 0.04, 0], [12 * PX, 0.08, 14 * PX], { top: tableBoards, south: OAK_EDGE, north: OAK_EDGE })
  for (const side of [-1, 1]) {
    made.box([side * 6.9 * PX, high + 0.045, 0], [2 * PX, 0.11, 14.6 * PX], { ...OAK_EDGE, from: [side * 7, 3] }, { grain: 'z', ends: LOG_END })
    made.box([0, high - 0.05, side * 5.6 * PX], [11 * PX, 0.1, PX], { ...BARK, from: [4, side * 5] })
    made.box([0, high - 0.115, side * 5.6 * PX], [3 * PX, 0.06, PX], BARK)
    made.box([side * 6 * PX, high - 0.05, 0], [PX, 0.1, 11 * PX], BARK, { grain: 'z' })
    for (const z of [-1, 1]) squareLeg(made, side * 6 * PX, z * 5.6 * PX, high)
  }
  return group(made.mesh())
}

// A low table, after its icon (icons/buildings/furniture/low-table.png): three thick planks, none cut quite as long as
// the next, on two battens across under them, out of sight, and short legs splayed out.
export function lowTable(): THREE.Group {
  const made = new PaintedModel()
  const high = 0.25
  for (const [k, [z, long, off]] of (
    [
      [-4.2, 14.6, 0.2],
      [0, 15.4, -0.1],
      [4.2, 14.8, 0.1],
    ] as const
  ).entries())
    made.box(
      [off * PX, high + 0.05, z * PX],
      [long * PX, 0.1, 4 * PX],
      { ...OAK, from: [k * 11, k * 4], tint: [0xffffff, 0xe6ddd2, 0xf4ece2][k] },
      { ends: LOG_END },
    )
  for (const side of [-1, 1]) {
    made.box([side * 5 * PX, high - 0.03, 0], [2 * PX, 0.06, 11 * PX], BARK, { grain: 'z' })
    for (const z of [-1, 1])
      made.stick([side * 5 * PX, high + 0.01, z * 4.6 * PX], [side * 6.3 * PX, 0, z * 5.8 * PX], 0.12, { ...BARK, from: [side * 6, z * 5] })
  }
  return group(made.mesh())
}

// A round table, after its icon (icons/buildings/furniture/round-table.png): boards cut to a round, a rim bent round
// them that stands out, on one thick turned post with four feet splayed out from it.
const ROUND = 14
const roundBoards = boards(ROUND, ROUND, [4, 3, 4, 3], 1711)
export function roundTable(): THREE.Group {
  const made = new PaintedModel()
  const [high, wide] = [0.52, ROUND * PX]
  made.disc([0, high + 0.075, 0], wide, roundBoards, 16)
  hoop(made, [0, 0, 0], high - 0.01, 0.1, [wide + 0.05, wide + 0.06], 1.2 * PX, OAK_EDGE, 16)
  // The post: a foot, a bulb low down, slim over that, and wide again under the top.
  lathed(
    made,
    [0, 0.04, 0],
    high - 0.04,
    (up) => (up < 0.16 ? 0.12 : up < 0.48 ? 0.075 + 0.06 * Math.sin(((up - 0.16) / 0.32) * Math.PI) : up < 0.86 ? 0.07 : 0.15),
    (_, up, round) => tone(RAMPS.bark, 3.6 + (up > 0.48 && up < 0.54 ? 1.6 : 0) + mottled(Math.round(round * 14) * 7, Math.round(up * 9) * 2)),
  )
  for (let k = 0; k < 4; k++) {
    const turn = ((k + 0.5) / 4) * Math.PI * 2
    const [x, z] = [Math.cos(turn), Math.sin(turn)]
    made.stick([x * 0.06, 0.17, z * 0.06], [x * 0.33, 0.045, z * 0.33], 0.11, { ...BARK, from: [k * 9, k * 4] })
    made.box([x * 0.34, 0.03, z * 0.34], [0.12, 0.06, 0.12], BARK, { turn: [0, -turn, 0] })
  }
  return group(made.mesh())
}

// ---- the chair

const seatBoards = boards(8, 8, [3, 3, 2], 1721, true)
const crest = fitted(8, 2, (on) => {
  plank(on, 0, 0, 8, 2, RAMPS.oak, 1725, { base: 5, lit: [false, false] })
  for (const x of [1, 3, 5]) on.set(x, 1, tone(RAMPS.oak, 0))
})
// A chair, after its icon (icons/buildings/furniture/chair.png), facing south (towards the camera): a seat of three
// boards on square legs, its back posts running on up to a tall back of slats under a crest pierced with holes.
export function chair(): THREE.Group {
  const made = new PaintedModel()
  const [seat, back, half] = [0.385, -3.6 * PX, 3.5 * PX]
  made.box([0, seat - 0.04, 0.02], [8.4 * PX, 0.08, 8 * PX], { top: seatBoards, south: OAK_EDGE, east: OAK_EDGE, west: OAK_EDGE })
  for (const side of [-1, 1]) {
    made.box([side * half, seat / 2 - 0.03, 3.4 * PX], [1.6 * PX, seat - 0.06, 1.6 * PX], BARK, { grain: 'y' })
    made.box([side * half, 0.46, back], [1.6 * PX, 0.92, 1.6 * PX], { ...BARK, from: [side * 5, 2] }, { grain: 'y' })
    made.box([side * half, 0.94, back], [2.2 * PX, 0.07, 2.2 * PX], BARK)
    made.box([side * half, 0.13, 0], [0.9 * PX, 0.06, 6 * PX], BARK, { grain: 'z' })
  }
  made.box([0, 0.15, 3.4 * PX], [6 * PX, 0.06, 0.9 * PX], BARK)
  for (const x of [-2, 0, 2]) made.box([x * PX, 0.6, back], [1.1 * PX, 0.45, 0.7 * PX], { ...OAK_EDGE, from: [x * 3, 4] }, { grain: 'y' })
  made.box([0, 0.84, back + 0.01], [7.4 * PX, 0.15, 1.3 * PX], { south: crest, top: OAK, north: OAK })
  return group(made.mesh())
}

// ---- the target dummy

const SACKING = shades(0xc4a970)
const STITCH = shades(0x4a3520)
const STRAW = blotched(RAMPS.straw, 1731, 4.4, 1.4)
// Sacking stuffed full: blotched, its weave showing here and there, darker towards its foot.
const sacking = (x: number, y: number, up: number): number => tone(SACKING, 3.7 + up * 0.8 + mottled(x * 5 + 30, y * 5) * 0.9 - ((x + y) % 5 === 0 ? 0.6 : 0))
const target = fitted(9, 9, (on) => {
  const { berry, cloth } = RAMPS
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) {
      const far = Math.hypot(x - 4, y - 4)
      on.set(x, y, far < 1.3 || far > 3.1 ? tone(berry, 4) : tone(cloth, 5))
    }
  }
})
// A tuft of straw sticking out of something, from a point towards another.
function tuft(made: PaintedModel, at: Vector, size: Vector, turn: Vector): void {
  made.shape(cone(6), at, size, STRAW, { turn })
}
// A target dummy, after its icon (icons/buildings/furniture/target-dummy.png): a post driven into the ground, a sack
// stuffed with straw for a body and a smaller one for a head, tied with rope, a pole through it for arms with straw
// sticking out of its ends, and a round red target on its chest (facing the camera). It sways when hit, like a plant
// (see `shakes`).
export function targetDummy(): THREE.Group {
  const made = new PaintedModel()
  made.stick([0, 0, 0], [0, 0.5, 0], 0.12, BARK)
  for (const [x, z] of [
    [-0.16, 0.05],
    [0.16, 0.05],
    [0, -0.16],
  ] as const)
    made.stick([x, 0, z], [0, 0.2, 0], 0.07, BARK)
  // Its arms, a tuft of straw bound on each end.
  made.stick([-0.4, 0.75, 0], [0.4, 0.75, 0], 0.1, OAK, LOG_END)
  for (const side of [-1, 1]) {
    tuft(made, [side * 0.4, 0.75, 0], [0.17, 0.2, 0.17], [0, 0, side * (Math.PI / 2)])
    made.stick([side * 0.33, 0.75, 0], [side * 0.37, 0.75, 0], 0.14, ROPE)
  }
  // The straw coming out under it; its body, plump; the rope round its waist and its neck.
  tuft(made, [0, 0.36, 0], [0.32, 0.22, 0.3], [0, 0, 0])
  lathed(
    made,
    [0, 0.37, 0],
    0.48,
    (up) => 0.17 * Math.sqrt(1 - Math.max(0, up - 0.55) ** 2 * 3.6) - (up < 0.1 ? 0.02 : 0),
    (_, up, round, { y }) => sacking(Math.round(round * 20), y, up),
    { sides: 10 },
  )
  hoop(made, [0, 0, 0], 0.43, 0.05, [0.37, 0.38], 0.03, ROPE, 10)
  lumped(
    made,
    [
      [
        [0, 0.99, 0],
        [0.29, 0.31, 0.27],
      ],
    ],
    (_, face, on, { x, y }) => {
      // (Two stitches for eyes.)
      const [ex, ey] = [Math.round(Math.abs(on.x) * 5), Math.round(on.y * 5)]
      if (face === 'south' && ex === 2 && (ey === 1 || ey === 0)) return tone(STITCH, 1)
      return sacking(x, y, on.y)
    },
    { fine: 2 },
  )
  hoop(made, [0, 0, 0], 0.82, 0.05, [0.2, 0.2], 0.03, ROPE, 8)
  tuft(made, [0.02, 1.16, 0], [0.12, 0.1, 0.12], [0, 0, 0.2])
  // The target, a round of wood hung on its chest.
  const round = new PaintedModel().disc([0, 0.03, 0], 0.28, target, 12)
  round.ring([0, 0, 0], [0.03, 0.28], [-0.06, 0.28], 14, OAK_EDGE)
  made.with(round, new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.3).setPosition(0, 0.62, 0.19))
  return group(made.mesh())
}

// ---- the armour stand

// An armour stand, after its icon (icons/buildings/furniture/armor-stand.png): a wooden post on three splayed feet, a
// crossbar at the shoulders with its ends turned up, and a round knob for a head; dressed in what is on it (`worn`:
// head, body and feet, each an item's key and colour, or nothing) as a player is (see `wear`): a helmet on the knob,
// body armour on the post and crossbar, boots standing at its foot. Made facing +x, as a player is, and turned to face
// the camera.
export function armorStand(worn: ReadonlyArray<{ key: string; color: number } | undefined> = []): THREE.Group {
  const made = new PaintedModel()
  made.stick([0, 0.05, 0], [0, 0.88, 0], 0.085, OAK)
  made.stick([0, 0.13, 0], [0, 0.2, 0], 0.14, BARK, BARK)
  made.stick([0, 0.68, 0], [0, 0.72, 0], 0.12, ROPE)
  // The crossbar at the shoulders, its ends turned up.
  made.box([0, 0.735, 0], [1.1 * PX, 1.1 * PX, 6 * PX], OAK, { grain: 'z', ends: LOG_END })
  for (const side of [-1, 1]) made.box([0, 0.785, side * 2.7 * PX], [PX, 0.08, PX], OAK, { grain: 'y', ends: LOG_END })
  // The head: a round knob of paler wood.
  lumped(
    made,
    [
      [
        [0, 0.92, 0],
        [0.18, 0.2, 0.18],
      ],
    ],
    (_, _face, on, { x, y, z }) => tone(RAMPS.pale, 4 + on.y + mottled((x + z) * 6, y * 6)),
    { fine: 2 },
  )
  // The feet: back, left and right, splayed out from the collar to the ground (not far: well inside its tile), each on
  // a little pad.
  for (const [dx, dz] of [
    [-1, 0],
    [0, -1],
    [0, 1],
  ] as const) {
    made.stick([dx * 0.03, 0.17, dz * 0.03], [dx * 0.22, 0.03, dz * 0.22], 0.075, BARK)
    made.box([dx * 0.225, 0.02, dz * 0.225], [0.09, 0.04, 0.09], BARK)
  }
  const stand = group(made.mesh())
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

// ---- beds

// A sleeping bag, after its icon (icons/buildings/sleeping-bag.png): a plump roll of brown hide lying along z, tied
// round with two dark straps, open at its head (north, -z) on a fleece lining, a pillow in it.
const STRAP: Fill = blotched(RAMPS.char, 1741, 3)
const FLEECE: Fill = blotched(RAMPS.cloth, 1742, 3.6, 1.3)
const BAG = { foot: 0.45, long: 0.68, out: 0.25, flat: 0.27 }
export function sleepingBag(): THREE.Group {
  // Made standing on its foot, then laid down (its foot to the south) and pressed flat.
  const roll = new PaintedModel()
  const straps = [0.3, 0.68]
  lathed(
    roll,
    [0, 0, 0],
    BAG.long,
    (up) => {
      const pinched = Math.min(...straps.map((at) => Math.abs(up - at)))
      return BAG.out * Math.sqrt(1 - Math.max(0, 1 - up / 0.2) ** 2 * 0.99) * (pinched < 0.1 ? 0.92 + pinched * 0.8 : 1)
    },
    (_, up, round, { y }) => tone(RAMPS.hide, 4 + 0.9 * mottled(Math.round(round * 25) * 3, y * 4) - (up < 0.08 ? 1 : 0)),
    { inside: 0x5a4a44, sides: 14 },
  )
  for (const at of straps) hoop(roll, [0, 0, 0], at * BAG.long - 0.03, 0.06, [BAG.out * 1.94, BAG.out * 1.94], 0.03, STRAP, 14)
  // (Its lining, turned back over its edge.)
  hoop(roll, [0, 0, 0], BAG.long - 0.07, 0.09, [BAG.out * 2.12, BAG.out * 2.16], 0.05, FLEECE, 14)
  const laid = new THREE.Matrix4()
    .makeRotationX(-Math.PI / 2)
    .premultiply(new THREE.Matrix4().makeScale(1, BAG.flat, 1))
    .setPosition(0, BAG.out * BAG.flat, BAG.foot)
  const made = new PaintedModel().with(roll, laid)
  // What of it lies open at its head, and the pillow.
  made.box([0, 0.025, -0.31], [7.4 * PX, 0.05, 4.4 * PX], { ...BAG_HIDE, from: [3, 3] })
  made.box([0, 0.055, -0.3], [6.4 * PX, 0.02, 4 * PX], FLEECE)
  pillow(made, [0, 0.1, -0.32], [0.36, 0.11, 0.2])
  return group(made.mesh())
}
const BAG_HIDE: Fill = blotched(RAMPS.hide, 1743, 3.4)
function pillow(made: PaintedModel, at: Vector, size: Vector): void {
  lumped(made, [[at, size]], (_, _face, on, { x, y, z }) => tone(RAMPS.cloth, 5 + on.y * 0.8 - (on.x + on.z) * 0.6 + 0.6 * mottled(x * 6 + 50, (y + z) * 6)))
}

const headboard = boards(9, 5, [3, 3, 3], 1751, true)
const footboard = boards(9, 3, [3, 3, 3], 1755, true)
// The quilt: squares of cloth, a seam between them.
const quilt = fitted(10, 9, (on) => {
  for (let y = 0; y < 9; y++)
    for (let x = 0; x < 10; x++)
      on.set(
        x,
        y,
        tone(
          RAMPS.cloth,
          x === 3 || x === 6 || y === 2 || y === 5 ? 3.8 : 5.4 + (((x > 3 ? 1 : 0) + (x > 6 ? 1 : 0) + (y > 2 ? 1 : 0) + (y > 5 ? 1 : 0)) % 2) * 0.7,
        ),
      )
})
// (Where it hangs down the sides, its hem uneven.)
const quiltSide = fitted(9, 3, (on) => {
  for (let x = 0; x < 9; x++)
    for (let y = 0; y < (tiledChance(x, 1, 1757) > 0.4 ? 3 : 2); y++) on.set(x, y, tone(RAMPS.cloth, 3.4 - y * 0.6 + (x % 4 === 1 ? -0.8 : 0)))
})
const SHEET: Fill = blotched(RAMPS.cloth, 1758, 4, 0.8)
const FOLD: Fill = blotched(RAMPS.sky, 1759, 4.4)
// A bed, after its icon (icons/buildings/furniture/bed.png): a frame of dark wood along z, a tall headboard at its head
// (north, -z) and a low footboard at its foot, a post with a knob at each corner, and rails along its sides; on them a
// mattress in a pale sheet, a quilt over its foot hanging down its sides, its top turned back blue, and a pillow.
export function bed(): THREE.Group {
  const made = new PaintedModel()
  const [half, end] = [5 * PX, 7 * PX]
  for (const side of [-1, 1]) {
    for (const [z, tall] of [
      [-end, 0.62],
      [end, 0.36],
    ] as const) {
      made.box([side * half, tall / 2, z], [1.7 * PX, tall, 1.7 * PX], { ...BARK, from: [side * 7, 3] }, { grain: 'y' })
      made.shape(lump(), [side * half, tall + 0.03, z], [0.13, 0.11, 0.13], BARK)
    }
    made.box([side * half, 0.2, 0], [PX, 0.12, 13 * PX], OAK_EDGE, { grain: 'z' })
  }
  made.box([0, 0.38, -end], [9 * PX, 0.32, 0.8 * PX], { south: headboard, north: headboard, top: OAK })
  made.box([0, 0.56, -end], [9.4 * PX, 0.08, 1.4 * PX], OAK)
  made.box([0, 0.23, end], [9 * PX, 0.2, 0.8 * PX], { south: footboard, north: footboard, top: OAK })
  made.box([0, 0.34, end], [9.4 * PX, 0.07, 1.4 * PX], OAK)
  // The mattress, on the rails between the boards; the quilt over its foot, a little wider; its top turned back.
  made.box([0, 0.27, -0.01], [9.2 * PX, 0.12, 13 * PX], SHEET)
  made.box([0, 0.335, 1.8 * PX], [10 * PX, 0.05, 9 * PX], { top: quilt, north: SHEET })
  for (const side of [-1, 1]) {
    const [x, near, far, top] = [side * 5.65 * PX, 1.8 * PX + side * 4.5 * PX, 1.8 * PX - side * 4.5 * PX, 0.355]
    made.quad(
      [
        [side * half, top, near],
        [side * half, top, far],
        [x, top - 0.17, far],
        [x, top - 0.17, near],
      ],
      9,
      3,
      quiltSide,
    )
  }
  made.gappy = true
  made.box([0, 0.365, -3.2 * PX], [10.4 * PX, 0.05, 2 * PX], FOLD)
  pillow(made, [0, 0.385, -5.1 * PX], [0.46, 0.15, 0.22])
  return group(made.mesh())
}

// ---- the torch

const [TORCH_WIDE, TORCH_HIGH] = [8, 13]
const torchFlames = flamePictures(TORCH_WIDE, TORCH_HIGH, 1761, (beat) => [
  { x: 3.5, wide: 2.9, high: 11 + Math.sin(beat) * 1.6, lean: Math.sin(beat + 0.6) * 1.3 },
  { x: 2 + Math.sin(beat + 2) * 0.4, wide: 1.6, high: 6 + Math.sin(beat * 2 + 1) * 1.6, lean: Math.sin(beat + 2) },
  { x: 5.2, wide: 1.6, high: 6.5 + Math.sin(beat * 2 + 3.4) * 1.6, lean: Math.sin(beat + 4) },
])
const COAL: Fill = { ...CHAR, fine: 2 }
// A torch, after its icon (icons/buildings/torch.png): a stick stuck upright in the ground, charred at its top and bound
// with rope, and a flame over it, yellow at its heart, orange and red out to its tip. It always burns, and lights the
// night round it (see lighting.ts).
export function torch(): THREE.Group {
  const made = new PaintedModel()
  made.stick([0, 0, 0], [0, 0.42, 0], 0.075, { ...BARK, fine: 2 })
  made.stick([0, 0.36, 0], [0, 0.42, 0], 0.1, { ...ROPE, fine: 2 })
  made.shape(lump(), [0, 0.46, 0], [0.13, 0.12, 0.13], COAL)
  // (In finer pixels than a campfire's, being small.)
  return group(made.mesh(), flameMesh([0, 0.4, 0.1], [TORCH_WIDE * PX * 0.42, TORCH_HIGH * PX * 0.42], torchFlames, FLAMES, 1))
}
