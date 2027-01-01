import * as THREE from 'three'
import { hashInts, tiledChance } from '@factory/shared'
import { mottled, RAMPS, tone, type Canvas } from '../brushes.ts'
import { painting, PaintedModel, type BoxFaces, type Fill } from '../painted.ts'
import { group } from './parts.ts'

// The player: a caveman in a fur tunic, with shaggy hair and a beard, facing +x, painted in pixels half the size of the
// ground's (FINE), being small and looked at the most. What they wear and hold is in people.ts. Its arms and legs are
// named, to swing as it walks and fights; its body (`body`, everything above the hips) to lean and sway.

const FINE = 2
const { skin, fur, hair, rope } = RAMPS

const picture = (width: number, height: number, draw: (on: Canvas) => void): Fill => ({ show: painting(width, height, draw), fit: true, fine: FINE })
const SKIN = { d: tone(skin, 2), s: tone(skin, 4), S: tone(skin, 5), L: tone(skin, 6) }
const drawn = (rows: readonly string[]): Fill => picture(rows[0].length, rows.length, (on) => on.stamp(0, 0, rows, SKIN))

// Shaggy fur (or hair): locks of it hanging down, each light at its top and dark at its tip.
function shaggy(on: Canvas, width: number, height: number, colors: typeof fur, salt: number, base = 4): void {
  for (let x = 0; x < width; x++) {
    const from = Math.floor(tiledChance(x, 1, salt) * 4)
    for (let y = 0; y < height; y++) {
      const down = (y + from) % 4
      on.set(x, y, tone(colors, base + (down === 0 ? 1 : down === 3 ? -1.5 : 0) + mottled(x * 5 + salt, y * 3)))
    }
  }
}

// ---- the head

// Right round it, its face in the middle: hair, brows, eyes, a nose, and a beard up to the ears.
const ROUND = 24
const FACE = ['..hhHhhhHh..', '..hSSSSSSh..', '..SHHSSHHS..', '..SweSSewS..', '..sSSLLSSs..', '.hbbbddbbbh.', '.hbbmmmmbbh.', '..hbbbbbbh..']
const HEAD: Fill = {
  ...picture(ROUND, FACE.length, (on) => {
    shaggy(on, ROUND, FACE.length, hair, 1801)
    on.stamp((ROUND - FACE[0].length) / 2, 0, FACE, {
      ...SKIN,
      h: tone(hair, 3),
      H: tone(hair, 5),
      b: tone(hair, 2),
      e: tone(hair, 0),
      w: tone(RAMPS.cloth, 6),
      m: tone(skin, 1),
    })
  }),
  fit: 'down',
  from: [ROUND / 2, 0],
}
// The mop of it over the top.
const CROWN = 10
const crown = picture(CROWN, CROWN, (on) => {
  for (let y = 0; y < CROWN; y++) {
    for (let x = 0; x < CROWN; x++) {
      // (Whorled round the middle of it.)
      const [dx, dy] = [x - 4.5, y - 4.5]
      const lock = Math.floor(((Math.atan2(dy, dx) + Math.PI) / Math.PI) * 6 + Math.hypot(dx, dy) * 0.4)
      on.set(x, y, tone(hair, 3.6 + (tiledChance(lock, 1, 1811) - 0.5) * 3 + (Math.hypot(dx, dy) < 2 ? 1 : 0)))
    }
  }
})
const locks: Fill = { ...picture(ROUND, 4, (on) => shaggy(on, ROUND, 4, hair, 1821, 5)), fit: 'down' }

// ---- the tunic

const TUNIC = { wide: 8, deep: 5, high: 8 } as const
const NECK = ['.dSSSSd.', '..dSSd..', '...dd...']
const tunic = (width: number, salt: number, front = false): Fill =>
  picture(width, TUNIC.high, (on) => {
    shaggy(on, width, TUNIC.high, fur, salt)
    if (front) on.stamp(0, 0, NECK, SKIN)
    // A cord round the waist.
    for (let x = 0; x < width; x++) on.set(x, TUNIC.high - 1, tone(rope, x % 2 ? 3 : 5))
  })
const TUNIC_FACES: BoxFaces = {
  east: tunic(TUNIC.wide, 1831, true),
  west: tunic(TUNIC.wide, 1832),
  north: tunic(TUNIC.deep, 1833),
  south: tunic(TUNIC.deep, 1834),
}
// Its skirt, hanging in ragged points.
const skirt = (width: number, salt: number): Fill =>
  picture(width, 5, (on) => {
    shaggy(on, width, 5, fur, salt, 3.6)
    for (let x = 0; x < width; x++) {
      const short = [1, 0, 2, 0, 1, 1, 0, 2][(x + salt) & 7]
      for (let y = 5 - short; y < 5; y++) on.set(x, y, 0)
      on.set(x, 4 - short, tone(fur, 1.5))
    }
  })
const SKIRT_FACES: BoxFaces = { east: skirt(8, 1841), west: skirt(8, 1842), north: skirt(5, 1843), south: skirt(5, 1844) }
// Paler fur over the shoulders.
const mantle = (width: number, high: number, salt: number): Fill => picture(width, high, (on) => shaggy(on, width, high, fur, salt, 5.4))
const MANTLE_FACES: BoxFaces = {
  top: mantle(5, 11, 1851),
  east: mantle(11, 3, 1852),
  west: mantle(11, 3, 1853),
  north: mantle(5, 3, 1854),
  south: mantle(5, 3, 1855),
}

// ---- arms and legs: rounded, their sides darker; a joint, knuckles and toes picked out

const ARM = drawn(['dSs', 'sSs', 'sLs', 'sSs', 'sSs', 'dsd', 'sSs', 'sLs', 'sSs', 'dsd'])
const FIST = drawn(['sSs', 'SLS', 'dsd'])
const THIGH = drawn(['dsd', 'dSs', 'sSs', 'sSs', 'sSs', 'sSs', 'dsd'])
const SHIN = drawn(['sLs', 'dSd', 'sSs', 'sSs', 'sSs', 'dSs', 'dsd'])
const FOOT = drawn(['ssS', 'sSs', 'ssS'])

// How high a caveman's hips are, where its legs swing from and its body leans (tiles).
export const HIP_HEIGHT = 0.42

const named = (name: string, at: readonly [number, number, number], ...children: THREE.Object3D[]): THREE.Group => {
  const made = group(...children)
  made.name = name
  made.position.set(...at)
  return made
}

export function caveman(): THREE.Group {
  const made = group()
  // Each leg: a hip that swings it to and fro (`leg-left`, `leg-right`: 0 hangs straight down, more swings it forward),
  // and a knee in it that bends the shin back (`knee-left`, `knee-right`), with the foot at its end, bare
  // (`bare-foot-left`) or where a boot goes (`armor-foot-left`, `armor-foot-right`, see `wear`).
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'left' : 'right'
    const thigh = new PaintedModel().box([0, -0.105, 0], [0.085, 0.22, 0.085], THIGH, { edges: false }).mesh()
    const shin = new PaintedModel().box([0, -0.1, 0], [0.075, 0.21, 0.075], SHIN, { edges: false }).mesh()
    const foot = new PaintedModel().box([0.022, -0.193, 0], [0.12, 0.034, 0.08], FOOT, { edges: false }).mesh()
    const knee = named(`knee-${name}`, [0, -0.21, 0], shin, named(`bare-foot-${name}`, [0, 0, 0], foot), named(`armor-foot-${name}`, [0, -0.21, 0]))
    made.add(named(`leg-${name}`, [0, HIP_HEIGHT, side * 0.058], thigh, knee))
  }
  // Lean and in proportion, so armour on top of it does not make it bulky: long legs, a torso wider at the shoulders
  // than the waist, a neck, and a head no bigger than it should be.
  const trunk = new PaintedModel()
    .box([0, 0.615, 0], [0.145, 0.25, 0.25], TUNIC_FACES, { edges: false })
    .box([0, 0.722, 0], [0.155, 0.074, 0.32], MANTLE_FACES, { edges: false })
    .box([0, 0.435, 0], [0.165, 0.16, 0.265], SKIRT_FACES, { edges: false })
    .box([0, 0.8, 0], [0.07, 0.08, 0.07], FIST, { edges: false })
    .ring([0.005, 0, 0], [1.0, 0.195], [0.86, 0.2], ROUND / FINE, { ...HEAD, show: { ...HEAD.show, height: 5 } })
    .ring([0.005, 0, 0], [0.86, 0.2], [0.795, 0.13], ROUND / FINE, { ...HEAD, show: { ...HEAD.show, y: HEAD.show.y + 5, height: 3 } })
    .disc([0.005, 1.0, 0], 0.195, crown)
    .mesh(true)
  // Its mop of hair, out of the way under a helmet (see `wear`): the crown, and locks sticking out round it.
  const mop = new PaintedModel().ring([-0.008, 0, 0], [1.045, 0.15], [0.985, 0.222], ROUND / FINE, locks).disc([-0.008, 1.045, 0], 0.15, crown)
  for (let k = 0; k < 7; k++) {
    // (Round the back and sides, none over the face.)
    const turn = Math.PI * (0.42 + (1.16 * k) / 6)
    const own = hashInts(k, 7, 1861) % 3
    mop.box([Math.cos(turn) * 0.1 - 0.008, 0.955 - own * 0.022, Math.sin(turn) * 0.1], [0.045, 0.09 + own * 0.02, 0.06], locks, {
      turn: [0, -turn, 0.22],
      edges: false,
    })
  }
  const body = group(trunk, named('hair', [0, 0, 0], mop.mesh()))
  // Each arm: a shoulder that turns about the upright (`arm-left`, `arm-right`), and in it a joint that swings the arm
  // up and down (`...-pitch`: 0 hangs down, π/2 points straight ahead, π straight up), with the fist at its end
  // (`hand-left`, `hand-right`), where what is held goes, and where body armour's sleeve goes (`armor-sleeve-left`,
  // `armor-sleeve-right`). The right arm is on the +z side (the model faces +x).
  for (const side of [-1, 1]) {
    const name = side < 0 ? 'left' : 'right'
    const arm = new PaintedModel()
      .box([0, -0.15, 0], [0.068, 0.3, 0.068], ARM, { edges: false })
      .box([0.005, -0.325, 0], [0.078, 0.074, 0.078], FIST, { edges: false })
      .mesh()
    const pitch = named(`arm-${name}-pitch`, [0, 0, 0], arm, named(`armor-sleeve-${name}`, [0, 0, 0]), named(`hand-${name}`, [0.005, -0.325, 0]))
    body.add(named(`arm-${name}`, [0, 0.74, side * 0.19], pitch))
  }
  // Where armour goes, filled in by `wear` (boots go on the feet).
  for (const slot of ['head', 'body']) body.add(named(`armor-${slot}`, [0, 0, 0]))
  // Everything above the hips turns about them (to lean into a stride), so it is held up there.
  body.position.y = -HIP_HEIGHT
  made.add(named('body', [0, HIP_HEIGHT, 0], body))
  return made
}
