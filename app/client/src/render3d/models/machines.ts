import * as THREE from 'three'
import { smooth } from '@factory/shared'
import { liquidLook } from '../../ui/liquids.ts'
import { POND_COLOR } from '../ground-colors.ts'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  ball,
  blob,
  bothSides,
  box,
  BRONZE,
  cone,
  COPPER,
  cylinder,
  geometry,
  glowing,
  group,
  lump,
  material,
  merged,
  metalPart,
  PALETTE,
  part,
  type Piece,
  pointing,
  roundedSlab,
  shade,
  stick,
} from './parts.ts'

// The buildings that work: fires (the campfire, the oven, the kiln), stacks of bricks, the ingot mold and the metal
// cast in it, the bronze heater, boiler and loom, pipes, the barrel, the well, the altar and its pedestal, the drying
// rack, the feeder, the bee box, and a machine with no model of its own.

// A bronze heater, after its icon (icons/buildings/station/bronze-heater.png): a squat stove of bronze, near enough a
// cube, its edges and corners rounded, on a dark foot and under a dark lid; in its front (+z) a dark firebox behind a
// grille of three bars, which glow hot (and the firebox behind them) while it burns.
export function bronzeHeater(lit: boolean): THREE.Group {
  const made = group()
  const width = 0.5
  const depth = 0.44
  const high = 0.4
  const foot = 0.05
  const top = foot + high
  made.add(metalPart(roundedSlab(width + 0.04, foot, depth + 0.04, 0.02), BRONZE.deep, [0, foot / 2, 0]))
  made.add(metalPart(roundedSlab(width, high, depth, 0.06), BRONZE.main, [0, foot + high / 2, 0]))
  made.add(metalPart(roundedSlab(width + 0.03, 0.045, depth + 0.03, 0.02), BRONZE.dark, [0, top, 0]))
  made.add(metalPart(roundedSlab(width - 0.1, 0.02, depth - 0.1, 0.008), BRONZE.main, [0, top + 0.025, 0]))
  // The firebox in its front: dark (glowing, lit), framed, behind its three bars.
  const front = depth / 2
  const middle = foot + high * 0.46
  const opening = 0.24
  if (lit) {
    const glow = new THREE.Mesh(box(), glowing(0xff5a1a))
    glow.position.set(0, middle, front + 0.003)
    glow.scale.set(opening, opening, 0.006)
    made.add(glow)
    const core = new THREE.Mesh(box(), glowing(0xffb04a))
    core.position.set(0, middle - opening * 0.25, front + 0.005)
    core.scale.set(opening * 0.9, opening * 0.4, 0.004)
    made.add(core)
  } else made.add(part(box(), 0x1c0d0c, [0, middle, front + 0.003], [opening, opening, 0.006]))
  const rim = 0.035
  for (const y of [middle + opening / 2 + rim / 2, middle - opening / 2 - rim / 2])
    made.add(metalPart(box(), BRONZE.dark, [0, y, front + 0.01], [opening + rim * 2, rim, 0.02]))
  for (const x of [-(opening + rim) / 2, (opening + rim) / 2]) made.add(metalPart(box(), BRONZE.dark, [x, middle, front + 0.01], [rim, opening, 0.02]))
  for (const x of [-0.075, 0, 0.075]) {
    if (lit) {
      const bar = new THREE.Mesh(box(), glowing(0xff8a2a))
      bar.position.set(x, middle, front + 0.014)
      bar.scale.set(0.035, opening - 0.02, 0.016)
      made.add(bar)
      const hot = new THREE.Mesh(box(), glowing(0xffd080))
      hot.position.set(x, middle - 0.03, front + 0.023)
      hot.scale.set(0.016, opening * 0.55, 0.004)
      made.add(hot)
    } else made.add(metalPart(box(), BRONZE.deep, [x, middle, front + 0.014], [0.035, opening - 0.02, 0.016]))
  }
  return made
}

// A bronze boiler, after its icon (icons/buildings/station/bronze-boiler.png): a tall round bronze tank on a dark foot,
// banded low and high, its top domed, and out of the top of the dome a copper pipe rising and bending over to the side,
// flanged at its end; on its front (+z) two gauge glasses side by side at the same height, the water blue in them.
const BOILER_RADIUS = 0.3
export function bronzeBoiler(): THREE.Group {
  const made = group()
  const r = BOILER_RADIUS
  const foot = 0.07
  const tall = 0.7
  const shoulder = foot + tall
  const domed = 0.15
  made.add(metalPart(cylinder(16), BRONZE.deep, [0, foot / 2, 0], [r * 2 + 0.05, foot, r * 2 + 0.05]))
  made.add(metalPart(cylinder(16), BRONZE.main, [0, foot + tall / 2, 0], [r * 2, tall, r * 2]))
  made.add(
    metalPart(
      geometry('boilerDome', () => new THREE.SphereGeometry(0.5, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2)),
      BRONZE.main,
      [0, shoulder, 0],
      [r * 2, domed * 2, r * 2],
    ),
  )
  for (const y of [foot + 0.07, shoulder - 0.05])
    made.add(
      metalPart(
        geometry(`boilerBand${r}`, () => new THREE.TorusGeometry(r + 0.008, 0.018, 4, 24)),
        BRONZE.dark,
        [0, y, 0],
        [1, 1, 1],
        [Math.PI / 2, 0, 0],
      ),
    )
  // The gauge glasses, either side of the front: each in a dark frame, a valve at its top and its foot, the water low
  // in it and the light over it.
  const gauge = foot + tall * 0.48
  for (const side of [-1, 1]) {
    const turn = side * 0.42
    const on = (out: number, y: number): [number, number, number] => [Math.sin(turn) * (r + out), y, Math.cos(turn) * (r + out)]
    made.add(part(box(), BRONZE.shadow, on(0.004, gauge), [0.075, 0.27, 0.012], [0, turn, 0]))
    made.add(part(box(), 0x8fd6ff, on(0.011, gauge + 0.05), [0.04, 0.1, 0.006], [0, turn, 0]))
    made.add(part(box(), 0x3a7ccc, on(0.011, gauge - 0.05), [0.04, 0.1, 0.006], [0, turn, 0]))
    for (const y of [gauge - 0.13, gauge + 0.13]) made.add(metalPart(box(), BRONZE.dark, on(0.018, y), [0.065, 0.03, 0.035], [0, turn, 0]))
  }
  // The pipe out of the dome: a collar on top of it, the pipe up from it, round a bend and out to the right, flanged.
  const crown = shoulder + domed - 0.01
  const rise = crown + 0.1
  const bend = 0.07
  made.add(metalPart(cylinder(12), COPPER.dark, [0, crown, 0], [0.15, 0.04, 0.15]))
  made.add(metalPart(cylinder(12), COPPER.main, [0, (crown + rise) / 2, 0], [0.09, rise - crown, 0.09]))
  made.add(
    metalPart(
      geometry('boilerBend', () => new THREE.TorusGeometry(bend, 0.045, 8, 6, Math.PI / 2)),
      COPPER.main,
      [bend, rise, 0],
      [1, 1, 1],
      [0, 0, Math.PI / 2],
    ),
  )
  made.add(pointing(cylinder(12), COPPER.main, [bend + 0.03, rise + bend, 0], [1, 0, 0], [0.09, 0.06, 0.09]))
  made.add(pointing(cylinder(12), COPPER.dark, [bend + 0.065, rise + bend, 0], [1, 0, 0], [0.13, 0.02, 0.13]))
  return made
}

// A mechanical loom, after its icon (icons/buildings/station/mechanical-loom.png): a wooden frame, tall at the back,
// with the warp threads (pale) running from a beam low at the back up through two heddles hanging from the top beam,
// and the reed, woven into blue cloth that winds onto a roller at the front; a bronze gear wheel on its right side drives
// it, and a copper pipe stub at the back takes the steam in. What moves as it weaves (see `weave`) is named: the
// heddles (`heddle-a`, `heddle-b`), the beater (`beater`: the reed, and the race in front of it with the shuttle on it,
// `shuttle`) and the wheel (`drive`).
const LOOM_LOOK = { cloth: 0x3f5aa6, clothLight: 0x5b78c4, warp: 0xf1e4c4, warpDark: 0xd8c8a2, shuttle: 0xb98a56 }
// How far the shuttle runs each way from the middle, the heddles rise and fall, and the beater swings forward.
const LOOM_SHUTTLE_RUN = 0.22
const LOOM_LIFT = 0.03
const LOOM_BEAT = 0.045
// A pass of the shuttle, with the beat after it and the heddles changing over, in ms; and how fast the wheel turns
// (radians a second).
const LOOM_PICK_MS = 900
const LOOM_TURN = 2.5
export function mechanicalLoom(): THREE.Group {
  const made = group()
  const back = -0.3
  const front = 0.3
  // The frame: tall posts at the back, short ones at the front, rails between them, and the top beam.
  for (const side of [-1, 1]) {
    made.add(part(box(), PALETTE.bark, [side * 0.38, 0.45, back], [0.07, 0.9, 0.07]))
    made.add(part(box(), PALETTE.bark, [side * 0.38, 0.27, front], [0.07, 0.54, 0.07]))
    made.add(part(box(), PALETTE.wood, [side * 0.38, 0.12, 0], [0.055, 0.055, 0.66]))
    made.add(part(box(), PALETTE.wood, [side * 0.38, 0.5, 0], [0.055, 0.055, 0.66]))
  }
  made.add(part(box(), PALETTE.bark, [0, 0.88, back], [0.84, 0.07, 0.07]))
  made.add(part(box(), PALETTE.barkDark, [0, 0.12, back], [0.7, 0.05, 0.05]))
  // The warp beam at the back, the pale threads wound on it; the cloth roller at the front, blue cloth wound on it.
  made.add(part(cylinder(10), LOOM_LOOK.warp, [0, 0.3, back + 0.04], [0.13, 0.62, 0.13], [0, 0, Math.PI / 2]))
  made.add(part(cylinder(10), PALETTE.wood, [0, 0.3, back + 0.04], [0.06, 0.74, 0.06], [0, 0, Math.PI / 2]))
  made.add(part(cylinder(10), LOOM_LOOK.cloth, [0, 0.5, front], [0.15, 0.62, 0.15], [0, 0, Math.PI / 2]))
  made.add(part(cylinder(10), PALETTE.wood, [0, 0.5, front], [0.07, 0.76, 0.07], [0, 0, Math.PI / 2]))
  // The cloth woven so far, from the roller back to the reed, and the warp from there down to its beam.
  made.add(part(box(), LOOM_LOOK.clothLight, [0, 0.575, 0.13], [0.6, 0.012, 0.3], [-0.12, 0, 0]))
  for (let i = 0; i < 9; i++) {
    const x = -0.26 + i * 0.065
    made.add(stick(i % 2 === 0 ? LOOM_LOOK.warp : LOOM_LOOK.warpDark, [x, 0.6, -0.02], [x, 0.36, back + 0.06], 0.012, 4))
  }
  // The heddles: two frames, one behind the other, hanging from the top beam on cords, each with every other heddle
  // of the warp in it.
  for (const [i, name] of (['heddle-a', 'heddle-b'] as const).entries()) {
    const z = -0.085 + i * 0.035
    const heddle = group(
      part(box(), PALETTE.wood, [0, 0.76, z], [0.64, 0.025, 0.02]),
      part(box(), PALETTE.wood, [0, 0.62, z], [0.64, 0.025, 0.02]),
      ...[-0.3, 0.3].map((x) => stick(PALETTE.rope, [x, 0.86, back], [x, 0.77, z], 0.01, 4)),
      ...[0, 1, 2, 3].map((k) => part(box(), LOOM_LOOK.warpDark, [-0.24 + (k * 2 + i) * 0.068, 0.69, z], [0.006, 0.13, 0.006])),
    )
    heddle.name = name
    made.add(heddle)
  }
  // The beater: the reed (a slatted bar the weft is beaten up with) and the race in front of it, the shuttle on that (a
  // pointed block of wood, the weft wound in it), at the left end of its run.
  const shuttle = group(
    part(box(), LOOM_LOOK.shuttle, [0, 0, 0], [0.13, 0.036, 0.045]),
    part(cone(6), LOOM_LOOK.shuttle, [0.09, 0, 0], [0.045, 0.05, 0.04], [0, 0, -Math.PI / 2]),
    part(cone(6), LOOM_LOOK.shuttle, [-0.09, 0, 0], [0.045, 0.05, 0.04], [0, 0, Math.PI / 2]),
    part(cylinder(6), LOOM_LOOK.warp, [0, 0.016, 0], [0.024, 0.08, 0.024], [0, 0, Math.PI / 2]),
  )
  shuttle.name = 'shuttle'
  shuttle.position.set(-LOOM_SHUTTLE_RUN, 0.618, 0.07)
  const beater = group(
    part(box(), PALETTE.barkDark, [0, 0.64, 0.03], [0.66, 0.1, 0.025]),
    part(box(), PALETTE.wood, [0, 0.592, 0.07], [0.66, 0.015, 0.06]),
    shuttle,
  )
  beater.name = 'beater'
  made.add(beater)
  // The gear wheel on its right side, on an axle through the frame, and the steam pipe at the back.
  const gear = group()
  gear.add(metalPart(cylinder(12), BRONZE.main, [0, 0, 0], [0.24, 0.035, 0.24], [Math.PI / 2, 0, 0]))
  gear.add(metalPart(cylinder(8), BRONZE.dark, [0, 0, 0.01], [0.07, 0.04, 0.07], [Math.PI / 2, 0, 0]))
  for (let i = 0; i < 10; i++) {
    const turn = (i / 10) * Math.PI * 2
    gear.add(metalPart(box(), BRONZE.dark, [Math.cos(turn) * 0.13, Math.sin(turn) * 0.13, 0], [0.04, 0.035, 0.035], [0, 0, turn]))
  }
  gear.name = 'drive'
  gear.rotation.y = Math.PI / 2
  gear.position.set(0.42, 0.5, -0.06)
  made.add(gear)
  made.add(metalPart(cylinder(10), COPPER.main, [0.22, 0.2, back - 0.06], [0.08, 0.16, 0.08], [Math.PI / 2, 0, 0]))
  made.add(metalPart(cylinder(10), COPPER.dark, [0.22, 0.2, back - 0.135], [0.12, 0.025, 0.12], [Math.PI / 2, 0, 0]))
  return made
}

// A mechanical loom (as `mechanicalLoom` made it) at work, at a time (ms): pass after pass, the shuttle flies across
// the warp (from the left, then back from the right), the beater swings forward to beat the weft up and back, and the
// heddles change over, the one up going down and the other up; and the wheel on its side turns all the while. With no
// time it stops: the heddles even, the beater back and the shuttle at the left.
export function weave(loom: THREE.Object3D, now?: number): void {
  type Parts = { heddles: THREE.Object3D[]; beater?: THREE.Object3D; shuttle?: THREE.Object3D; drive?: THREE.Object3D }
  const parts = (loom.userData.loomParts ??= {
    heddles: ['heddle-a', 'heddle-b'].flatMap((name) => loom.getObjectByName(name) ?? []),
    beater: loom.getObjectByName('beater'),
    shuttle: loom.getObjectByName('shuttle'),
    drive: loom.getObjectByName('drive'),
  }) as Parts
  const { heddles, beater, shuttle, drive } = parts
  if (!beater || !shuttle || !drive || heddles.length !== 2) return
  if (now === undefined) {
    for (const heddle of heddles) heddle.position.y = 0
    beater.position.z = 0
    shuttle.position.x = -LOOM_SHUTTLE_RUN
    return
  }
  const picks = now / LOOM_PICK_MS
  const pick = Math.floor(picks)
  const into = picks - pick
  // The first half of a pass the shuttle crosses; then the beat; then the heddles change over for the next.
  const from = pick % 2 === 0 ? -1 : 1
  shuttle.position.x = from * LOOM_SHUTTLE_RUN * (1 - 2 * smooth(Math.min(1, into / 0.5)))
  beater.position.z = into > 0.5 && into < 0.75 ? Math.sin(((into - 0.5) / 0.25) * Math.PI) * LOOM_BEAT : 0
  const lift = (pick % 2 === 0 ? 1 : -1) * (1 - 2 * (into > 0.75 ? smooth((into - 0.75) / 0.25) : 0)) * LOOM_LIFT
  heddles[0].position.y = lift
  heddles[1].position.y = -lift
  drive.rotation.z = -((now / 1000) * LOOM_TURN) % (Math.PI * 2)
}

// A copper pipe, after its icon (icons/buildings/automation/copper-pipe.png), lying on the ground: from the middle of
// its tile out to each end that joins something (see pipes.ts: `ends`, two bits each by Direction), rounded where they
// meet unless it runs straight through. Where an end meets a building, it reaches over to it (`reach`: how far past the
// edge of its tile, by Direction: see `pipedReach` in building-looks.ts) and flares out wide if it is an input (into
// the network, from what is there), or narrows if it is an export (out of the network, into what is there), a lip round
// its mouth. With no end joined at all, a straight length across the tile, flanged at both ends, as in its icon.
const PIPE = { radius: 0.1, y: 0.11, input: 0.16, export: 0.055 }
export function pipe(ends: number, reach: readonly number[] = []): THREE.Group {
  const made = group()
  const modes = [0, 1, 2, 3].map((dir) => (ends >> (dir * 2)) & 3)
  // The ways out of the middle, by Direction (east, south, west, north), in three's x and z.
  const ways: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ]
  const thick = PIPE.radius * 2
  // A length of pipe along a way, from `from` to `to` out from the middle.
  const length = (dx: number, dz: number, from: number, to: number): void => {
    made.add(pointing(cylinder(12), COPPER.main, [(dx * (from + to)) / 2, PIPE.y, (dz * (from + to)) / 2], [dx, 0, dz], [thick, to - from, thick]))
  }
  if (modes.every((mode) => mode === 0)) {
    length(1, 0, -0.42, 0.42)
    for (const side of [-1, 1]) made.add(pointing(cylinder(12), COPPER.dark, [side * 0.42, PIPE.y, 0], [1, 0, 0], [thick + 0.06, 0.04, thick + 0.06]))
    return made
  }
  for (const [dir, mode] of modes.entries()) {
    if (mode === 0) continue
    const [dx, dz] = ways[dir]
    if (mode === 1) {
      length(dx, dz, 0, 0.5)
      continue
    }
    // Against a building: the pipe, and its end over to the building, widening (an input) or narrowing (an export) to
    // its mouth, with the lip round that and the dark of the opening in it.
    const mouth = mode === 2 ? PIPE.input : PIPE.export
    const out = 0.5 + (reach[dir] ?? 0)
    length(dx, dz, 0, out - 0.18)
    made.add(
      pointing(
        geometry(`pipeEnd${mouth}`, () => new THREE.CylinderGeometry(mouth, PIPE.radius, 0.18, 12)),
        COPPER.main,
        [dx * (out - 0.09), PIPE.y, dz * (out - 0.09)],
        [dx, 0, dz],
        [1, 1, 1],
      ),
    )
    made.add(pointing(cylinder(12), COPPER.dark, [dx * (out - 0.015), PIPE.y, dz * (out - 0.015)], [dx, 0, dz], [mouth * 2 + 0.03, 0.03, mouth * 2 + 0.03]))
    made.add(pointing(cylinder(12), COPPER.deep, [dx * (out + 0.002), PIPE.y, dz * (out + 0.002)], [dx, 0, dz], [mouth * 2 - 0.02, 0.006, mouth * 2 - 0.02]))
  }
  const straight =
    (modes[0] !== 0 && modes[2] !== 0 && modes[1] === 0 && modes[3] === 0) || (modes[1] !== 0 && modes[3] !== 0 && modes[0] === 0 && modes[2] === 0)
  if (!straight)
    made.add(
      metalPart(
        geometry('pipeJoint', () => new THREE.SphereGeometry(0.5, 12, 8)),
        COPPER.main,
        [0, PIPE.y, 0],
        [thick, thick, thick],
      ),
    )
  return made
}

// A campfire: a ring of rough stones round a bed of ash, logs leant together over it, and forked sticks either side
// holding a spit. Lit, embers glow among the logs and flames (named, so they can flicker) rise from them; out, the
// logs are charred.
export function campfire(lit: boolean): THREE.Group {
  const made = new THREE.Group()
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2
    const big = 0.15 + ((i * 7) % 5) * 0.015
    const shade = i % 3 === 0 ? PALETTE.stoneDark : i % 3 === 1 ? PALETTE.stone : 0x7d8086
    made.add(part(lump(), shade, [Math.cos(angle) * 0.36, 0.06, Math.sin(angle) * 0.36], [big, big * 0.75, big], [0, angle * 2, 0.2]))
  }
  made.add(part(cylinder(10), PALETTE.ash, [0, 0.012, 0], [0.56, 0.02, 0.56]))
  made.add(part(cylinder(10), PALETTE.char, [0, 0.02, 0], [0.34, 0.02, 0.34]))
  // The logs, leant together like a tent, their ends charred where they meet.
  const logs = 5
  for (let i = 0; i < logs; i++) {
    const angle = (i / logs) * Math.PI * 2 + 0.4
    const foot: [number, number, number] = [Math.cos(angle) * 0.24, 0.03, Math.sin(angle) * 0.24]
    const top: [number, number, number] = [Math.cos(angle) * 0.03, 0.36, Math.sin(angle) * 0.03]
    const charFrom: [number, number, number] = [Math.cos(angle) * 0.075, 0.29, Math.sin(angle) * 0.075]
    made.add(stick(i % 2 ? PALETTE.bark : PALETTE.barkDark, foot, top, 0.075, 6))
    made.add(stick(PALETTE.char, charFrom, top, 0.08, 6))
  }
  // Forked sticks either side, and a spit between them.
  for (const side of [-1, 1]) {
    made.add(stick(PALETTE.bark, [side * 0.46, 0, 0], [side * 0.46, 0.56, 0], 0.035))
    made.add(stick(PALETTE.bark, [side * 0.46, 0.5, 0], [side * 0.46, 0.62, 0.05], 0.025))
    made.add(stick(PALETTE.bark, [side * 0.46, 0.5, 0], [side * 0.46, 0.62, -0.05], 0.025))
  }
  made.add(stick(PALETTE.woodLight, [-0.54, 0.555, 0], [0.54, 0.555, 0], 0.025))
  if (lit) {
    // Embers glowing among the logs.
    for (const [ex, ez] of [
      [0.08, 0.02],
      [-0.07, 0.06],
      [0.02, -0.09],
      [-0.1, -0.05],
      [0.12, -0.04],
    ]) {
      const ember = new THREE.Mesh(lump(), glowing(ex > 0 ? 0xff5a1a : 0xff8a2a))
      ember.position.set(ex, 0.05, ez)
      ember.scale.set(0.08, 0.05, 0.08)
      made.add(ember)
    }
    // Flames: a tall one in the middle and lower tongues round it, each with a bright core.
    const flame = (color: number, at: [number, number, number], scale: [number, number, number]): void => {
      const mesh = new THREE.Mesh(cone(6), glowing(color))
      mesh.position.set(...at)
      mesh.scale.set(...scale)
      mesh.name = 'flame'
      made.add(mesh)
    }
    flame(PALETTE.flame, [0, 0.3, 0], [0.3, 0.52, 0.3])
    flame(PALETTE.flameCore, [0, 0.24, 0], [0.16, 0.34, 0.16])
    for (const angle of [0.6, 2.7, 4.6]) {
      flame(0xff6a1a, [Math.cos(angle) * 0.1, 0.18, Math.sin(angle) * 0.1], [0.14, 0.3, 0.14])
      flame(PALETTE.flameCore, [Math.cos(angle) * 0.1, 0.14, Math.sin(angle) * 0.1], [0.07, 0.16, 0.07])
    }
  }
  return made
}

// A makeshift oven, after its icon: a beehive dome of rough stones laid in courses that touch and cover it all over
// (the dome itself is solid underneath, so no gap shows through), an arched dark mouth at the front (+z) framed by
// stones, and a short stone chimney on top. It stands straight on the ground. Lit, the mouth glows and flames (named, so
// they flicker) lick out of it.
const OVEN_RADIUS = 0.42
const OVEN_HEIGHT = 0.5
const OVEN_SHADES = [PALETTE.stone, PALETTE.stoneDark, 0x7d8086, 0x9a9ca0]
export function oven(lit: boolean): THREE.Group {
  const made = group()
  // The dome under the stones: the top half of a squashed sphere, in the stones' darkest colour, so the gaps between
  // them read as mortar.
  const dome = new THREE.Mesh(
    geometry('ovenDome', () => new THREE.SphereGeometry(0.5, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2)),
    material(0x5a5c60),
  )
  dome.scale.set(OVEN_RADIUS * 2, OVEN_HEIGHT * 2, OVEN_RADIUS * 2)
  dome.castShadow = true
  dome.receiveShadow = true
  made.add(dome)
  // Where the mouth is: an arch at the front, `MOUTH_HALF` across either side of the middle and up to `MOUTH_TOP`.
  const MOUTH_HALF = 0.13
  const MOUTH_TOP = 0.27
  const inMouth = (x: number, y: number, z: number): boolean => z > 0 && Math.abs(x) < MOUTH_HALF + 0.03 && y < MOUTH_TOP + 0.03
  // The courses of stones, bottom to top: each a ring round the dome at an angle up from the ground, its stones as wide
  // as fits the ring with a little overlap, sunk half into the dome and turned to lie along it.
  const courses = 6
  for (let c = 0; c < courses; c++) {
    const up = ((c + 0.35) / courses) * (Math.PI / 2) * 0.92
    const ring = OVEN_RADIUS * Math.cos(up)
    const y = OVEN_HEIGHT * Math.sin(up)
    const count = Math.max(5, Math.round((Math.PI * 2 * ring) / 0.15))
    const wide = ((Math.PI * 2 * ring) / count) * 1.25
    const tall = (OVEN_HEIGHT / courses) * 1.7
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (c % 2) * (Math.PI / count)
      const x = Math.cos(angle) * ring
      const z = Math.sin(angle) * ring
      if (inMouth(x, y, z)) continue
      const normal = new THREE.Vector3(x / (OVEN_RADIUS * OVEN_RADIUS), y / (OVEN_HEIGHT * OVEN_HEIGHT), z / (OVEN_RADIUS * OVEN_RADIUS)).normalize()
      const shade = OVEN_SHADES[(i * 3 + c * 5) % OVEN_SHADES.length]
      const jitter = 0.9 + ((i * 7 + c * 3) % 5) * 0.05
      const stone = part(lump(), shade, [x, y, z], [wide * jitter, tall * jitter, 0.1])
      stone.lookAt(new THREE.Vector3(x, y, z).add(normal))
      made.add(stone)
    }
  }
  // A cap stone over the top, under the chimney.
  made.add(part(lump(), PALETTE.stone, [0, OVEN_HEIGHT - 0.03, 0], [0.26, 0.1, 0.26]))
  // The mouth: dark inside, an arch (a box with a half-disc on top) set back into the front of the dome, a little
  // narrower than the stones framing it, so its edges are tucked in behind them. The box stops where the half-disc
  // starts, so no two faces of it lie on one another.
  const mouthZ = OVEN_RADIUS * 0.9
  const inside = lit ? 0x2a1208 : 0x1a1816
  const mouthBack = mouthZ - 0.05
  const arch = MOUTH_HALF * 0.92
  made.add(part(box(), inside, [0, (MOUTH_TOP - MOUTH_HALF) / 2, mouthBack], [arch * 2, MOUTH_TOP - MOUTH_HALF, 0.12]))
  made.add(
    part(
      geometry('ovenArch', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, Math.PI / 2, Math.PI)),
      inside,
      [0, MOUTH_TOP - MOUTH_HALF, mouthBack],
      [arch * 2, 0.12, arch * 2],
      [Math.PI / 2, 0, 0],
    ),
  )
  const frame = 9
  for (let i = 0; i < frame; i++) {
    // Up one side, over the arch, and down the other.
    const t = i / (frame - 1)
    const angle = Math.PI * (1 - t)
    const fx = Math.cos(angle) * (MOUTH_HALF + 0.05)
    const fy = MOUTH_TOP - MOUTH_HALF + Math.max(0, Math.sin(angle)) * (MOUTH_HALF + 0.05) - (i === 0 || i === frame - 1 ? 0.1 : 0)
    made.add(part(lump(), OVEN_SHADES[i % OVEN_SHADES.length], [fx, fy, mouthZ + 0.03], [0.11, 0.1, 0.18], [0, 0, angle]))
  }
  for (const side of [-1, 1]) made.add(part(lump(), PALETTE.stoneDark, [side * (MOUTH_HALF + 0.05), 0.05, mouthZ + 0.04], [0.12, 0.11, 0.1]))
  // The chimney: a short stack of stones, dark at its mouth.
  for (let i = 0; i < 2; i++) {
    made.add(
      part(
        cylinder(7),
        i === 0 ? PALETTE.stoneDark : PALETTE.stone,
        [0, OVEN_HEIGHT + 0.03 + i * 0.07, -0.02],
        [0.17 - i * 0.015, 0.08, 0.17 - i * 0.015],
        [0, i * 0.4, 0],
      ),
    )
  }
  made.add(part(cylinder(7), 0x141312, [0, OVEN_HEIGHT + 0.145, -0.02], [0.1, 0.01, 0.1]))
  if (lit) {
    const glow = new THREE.Mesh(box(), glowing(0xff6a1a))
    // Just in front of the dark inside (never on it), behind the frame stones.
    glow.position.set(0, 0.07, mouthZ + 0.03)
    glow.scale.set(MOUTH_HALF * 1.6, 0.08, 0.02)
    made.add(glow)
    for (const [fx, height] of [
      [-0.05, 0.13],
      [0.05, 0.1],
      [0, 0.17],
    ] as const) {
      const flame = new THREE.Mesh(cone(6), glowing(fx === 0 ? PALETTE.flameCore : PALETTE.flame))
      flame.position.set(fx, 0.06 + height / 2, mouthZ + 0.05)
      flame.scale.set(0.07, height, 0.07)
      flame.name = 'flame'
      made.add(flame)
    }
  }
  return made
}

// A kiln, after its icon (icons/buildings/station/kiln.png): a square brick kiln of plain flat faces (no brick by brick
// seams), stepping in at the shoulder under a dark band and a pale cap, with a square chimney; its corners set with
// proud quoin blocks, long and short in turn. It stands on a plinth of blue-grey stone with a stoke hole at the front
// (+z), and its firing door at the front is a dark arch in a frame of darker brick. Lit, the door and the stoke hole
// glow, and fire burns in the chimney with flames (named, so they flicker) licking up out of it.
const KILN = {
  body: 0x9a4a38,
  quoin: [0xa65644, 0x8c4232],
  shoulder: 0x8a4030,
  band: 0x4a1e18,
  cap: 0xa0624c,
  capTop: 0xb8836c,
  chimney: 0x84402f,
  arch: 0x5a241a,
  stone: 0x353950,
  stoneDark: 0x222031,
  inside: 0x0c0707,
}
// The plinth's top, the body's half-width and height, and the door.
const KILN_FLOOR = 0.16
const KILN_HALF = 0.33
const KILN_TOP = 0.6
const KILN_DOOR = { half: 0.1, spring: 0.33 }
const KILN_DOOR_Z = KILN_HALF
export function kiln(lit: boolean): THREE.Group {
  const made = group(
    ...merged('kiln', () => {
      const pieces: Piece[] = []
      const block = (color: number, at: [number, number, number], scale: [number, number, number]): void => void pieces.push({ shape: box(), color, at, scale })
      // The plinth: a slab of stone on a darker footing.
      block(KILN.stoneDark, [0, 0.03, 0], [0.76, 0.06, 0.76])
      block(KILN.stone, [0, 0.11, 0], [0.8, 0.1, 0.8])
      // The body, and its quoins: at each corner, blocks long one way then the other, course by course.
      block(KILN.body, [0, (KILN_FLOOR + KILN_TOP) / 2, 0], [KILN_HALF * 2, KILN_TOP - KILN_FLOOR, KILN_HALF * 2])
      const quoins = 5
      const course = (KILN_TOP - KILN_FLOOR) / quoins
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        for (let c = 0; c < quoins; c++) {
          const alongX = c % 2 === 0
          const y = KILN_FLOOR + (c + 0.5) * course
          const [w, d] = alongX ? [0.16, 0.09] : [0.09, 0.16]
          block(KILN.quoin[c % 2], [sx * (KILN_HALF - w / 2 + 0.008), y, sz * (KILN_HALF - d / 2 + 0.008)], [w, course * 0.92, d])
        }
      }
      // The shoulder, the band and the cap.
      block(KILN.shoulder, [0, KILN_TOP + 0.04, 0], [0.56, 0.08, 0.56])
      block(KILN.band, [0, KILN_TOP + 0.095, 0], [0.5, 0.03, 0.5])
      block(KILN.cap, [0, KILN_TOP + 0.125, 0], [0.58, 0.03, 0.58])
      block(KILN.capTop, [0, KILN_TOP + 0.141, 0], [0.54, 0.004, 0.54])
      // The chimney, and the lip round its mouth.
      block(KILN.chimney, [0, KILN_TOP + 0.21, 0], [0.22, 0.14, 0.22])
      block(KILN.cap, [0, KILN_TOP + 0.29, 0], [0.27, 0.025, 0.27])
      // The door's frame: two jambs and a lintel of darker brick, a little proud of the face.
      for (const side of [-1, 1])
        block(
          KILN.arch,
          [side * (KILN_DOOR.half + 0.025), (KILN_FLOOR + KILN_DOOR.spring) / 2, KILN_DOOR_Z + 0.01],
          [0.05, KILN_DOOR.spring - KILN_FLOOR, 0.03],
        )
      block(KILN.arch, [0, KILN_DOOR.spring + KILN_DOOR.half + 0.025, KILN_DOOR_Z + 0.01], [KILN_DOOR.half * 2 + 0.1, 0.05, 0.03])
      // The sill.
      block(KILN.stone, [0, KILN_FLOOR + 0.01, KILN_DOOR_Z + 0.03], [0.3, 0.02, 0.08])
      return pieces
    }),
  )
  // The door's dark inside: a box with a half-disc on top, set into the face.
  const inside = lit ? 0x2a1208 : KILN.inside
  const back = KILN_DOOR_Z - 0.045
  made.add(part(box(), inside, [0, (KILN_FLOOR + KILN_DOOR.spring) / 2, back], [KILN_DOOR.half * 2, KILN_DOOR.spring - KILN_FLOOR, 0.1]))
  made.add(
    part(
      geometry('kilnArch', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false, Math.PI / 2, Math.PI)),
      inside,
      [0, KILN_DOOR.spring, back],
      [KILN_DOOR.half * 2, 0.1, KILN_DOOR.half * 2],
      [Math.PI / 2, 0, 0],
    ),
  )
  // The stoke hole's dark inside, and the chimney's.
  made.add(part(box(), KILN.inside, [0, 0.11, 0.37], [0.3, 0.06, 0.08]))
  const throat = new THREE.Mesh(box(), lit ? glowing(0xffc070) : material(KILN.inside))
  throat.position.set(0, KILN_TOP + 0.303, 0)
  throat.scale.set(0.16, 0.004, 0.16)
  made.add(throat)
  if (lit) {
    // The door and the stoke hole glow, embers in them; flames in the chimney.
    const glow = (color: number, at: [number, number, number], scale: [number, number, number]): void => {
      const mesh = new THREE.Mesh(box(), glowing(color))
      mesh.position.set(...at)
      mesh.scale.set(...scale)
      made.add(mesh)
    }
    glow(0xff6a1a, [0, KILN_FLOOR + 0.05, back + 0.052], [KILN_DOOR.half * 1.7, 0.1, 0.004])
    glow(0xffb04a, [0, KILN_FLOOR + 0.03, back + 0.054], [KILN_DOOR.half * 1.1, 0.045, 0.004])
    glow(0xff5a1a, [0, 0.11, 0.411], [0.26, 0.04, 0.004])
    for (const [fx, fz, height] of [
      [0, 0, 0.26],
      [-0.04, 0.03, 0.17],
      [0.04, -0.03, 0.19],
      [0.02, 0.05, 0.12],
    ] as const) {
      const flame = new THREE.Mesh(cone(6), glowing(fx === 0 ? PALETTE.flameCore : PALETTE.flame))
      flame.position.set(fx, KILN_TOP + 0.3 + height / 2, fz)
      flame.scale.set(0.09, height, 0.09)
      flame.name = 'flame'
      made.add(flame)
    }
  }
  return made
}

// A stack of bricks, `count` of them, cribbed as bricks are for firing: three to a course with gaps between them for
// the heat, each course across the one under it, the outer two of a course laid before its middle one. Each brick has
// softly bevelled edges and is a shade of its own, sitting a little askew; those on top show the frog pressed into
// them. Grey while unfired, brick red once fired, a few scorched darker.
const BRICK_SHADES = { unfired: [0xbdb5b5, 0xc5bfbf, 0xb3aeae, 0xaaa4a4], fired: [0xc14e2f, 0xc6592d, 0xb5462a, 0xac4020, 0x9a3a22] }
const BRICK_FROG = { unfired: 0x9c9696, fired: 0x8a3220 }
const BRICK = { long: 0.32, wide: 0.1, high: 0.075 }
const BRICK_SPOTS = [-0.11, 0.11, 0]
export function brickStack(count: number, fired: boolean): THREE.Group {
  return group(
    ...merged(`bricks${count}${fired}`, () => {
      const pieces: Piece[] = []
      const shades = fired ? BRICK_SHADES.fired : BRICK_SHADES.unfired
      const shape = geometry('brick', () => new RoundedBoxGeometry(BRICK.long, BRICK.high, BRICK.wide, 2, 0.012))
      const courses = Math.ceil(count / BRICK_SPOTS.length)
      for (let i = 0; i < count; i++) {
        const course = Math.floor(i / BRICK_SPOTS.length)
        const spot = BRICK_SPOTS[i % BRICK_SPOTS.length]
        const across = course % 2 === 1
        const y = BRICK.high / 2 + course * (BRICK.high + 0.002)
        const skew = (shade(i, 21) - 0.5) * 0.06
        const slide = (shade(i, 22) - 0.5) * 0.02
        const at: [number, number, number] = across ? [spot, y, slide] : [slide, y, spot]
        const turn = (across ? Math.PI / 2 : 0) + skew
        pieces.push({ shape, color: shades[Math.floor(shade(i, 23) * shades.length)], at, turn: [0, turn, 0] })
        // The frog: a shallow hollow pressed into the top of each brick on top.
        if (course === courses - 1) {
          pieces.push({
            shape: box(),
            color: fired ? BRICK_FROG.fired : BRICK_FROG.unfired,
            at: [at[0], y + BRICK.high / 2 + 0.0025, at[2]],
            scale: [BRICK.long * 0.55, 0.003, BRICK.wide * 0.5],
            turn: [0, turn, 0],
          })
        }
      }
      return pieces
    }),
  )
}

// An ingot mold put down, after its icon (icons/materials/fired-ingot-mold.png): a block of fired clay on the ground,
// with an ingot-shaped hollow in its top, darker inside.
const MOLD_LOOK = { top: 0x9c6250, side: 0x82503f, inside: 0x5e3d31 }
const MOLD = { long: 0.44, wide: 0.26, base: 0.03, wall: 0.05, high: 0.13 }
// The hollow: how long, wide and deep it is, and how high its floor is.
const MOLD_HOLLOW = { long: MOLD.long - 2 * MOLD.wall, wide: MOLD.wide - 2 * MOLD.wall, deep: MOLD.high - MOLD.base, floor: MOLD.base }
export function ingotMold(): THREE.Group {
  return group(
    ...merged('ingotMold', () => {
      const pieces: Piece[] = [
        { shape: box(), color: MOLD_LOOK.side, at: [0, MOLD.base / 2, 0], scale: [MOLD.long, MOLD.base, MOLD.wide] },
        { shape: box(), color: MOLD_LOOK.inside, at: [0, MOLD.base + 0.002, 0], scale: [MOLD_HOLLOW.long, 0.004, MOLD_HOLLOW.wide] },
      ]
      const wallY = MOLD.base + MOLD_HOLLOW.deep / 2
      for (const side of [-1, 1]) {
        pieces.push({
          shape: box(),
          color: MOLD_LOOK.side,
          at: [0, wallY, (side * (MOLD.wide - MOLD.wall)) / 2],
          scale: [MOLD.long, MOLD_HOLLOW.deep, MOLD.wall],
        })
        pieces.push({
          shape: box(),
          color: MOLD_LOOK.side,
          at: [(side * (MOLD.long - MOLD.wall)) / 2, wallY, 0],
          scale: [MOLD.wall, MOLD_HOLLOW.deep, MOLD_HOLLOW.wide],
        })
        // The rim's top, lighter, as the icon's is.
        pieces.push({
          shape: box(),
          color: MOLD_LOOK.top,
          at: [0, MOLD.high + 0.002, (side * (MOLD.wide - MOLD.wall)) / 2],
          scale: [MOLD.long, 0.004, MOLD.wall],
        })
        pieces.push({
          shape: box(),
          color: MOLD_LOOK.top,
          at: [(side * (MOLD.long - MOLD.wall)) / 2, MOLD.high + 0.002, 0],
          scale: [MOLD.wall, 0.004, MOLD_HOLLOW.wide],
        })
      }
      return pieces
    }),
  )
}

// The metal poured into a mold: as high in its hollow as it has filled (`fill`, 0 to 1, up to just under the rim). As it
// hardens (`harden`, 0 to 1) its colour goes in a straight line from MOLTEN_HOT to the metal's own (`color`), and it
// glows in that colour, the glow fading evenly to nothing as it goes.
export const CAST_STEPS = 60
const MOLTEN_HOT = 0xffc864
// How strongly it glows when just poured (more washes the first steps out to the same white).
const MOLTEN_GLOW = 0.45
const lerpColor = (a: number, b: number, t: number): number => {
  const mix = (shift: number): number => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t)
  return (mix(16) << 16) | (mix(8) << 8) | mix(0)
}
// One material for each step of each metal's cooling.
const castMaterials = new Map<string, THREE.MeshStandardMaterial>()
export function castMetal(color: number, fill: number, harden: number): THREE.Mesh {
  const step = Math.round(Math.max(0, Math.min(1, harden)) * CAST_STEPS)
  const key = `${color}|${step}`
  let look = castMaterials.get(key)
  if (!look) {
    const cooled = step / CAST_STEPS
    const tone = lerpColor(MOLTEN_HOT, color, cooled)
    look = new THREE.MeshStandardMaterial({
      color: tone,
      emissive: tone,
      emissiveIntensity: MOLTEN_GLOW * (1 - cooled),
      flatShading: true,
      roughness: 0.3,
      metalness: 0.15,
    })
    castMaterials.set(key, look)
  }
  const high = Math.max(0.004, fill * (MOLD_HOLLOW.deep - 0.02))
  const metal = new THREE.Mesh(box(), look)
  metal.position.set(0, MOLD_HOLLOW.floor + high / 2 + 0.003, 0)
  metal.scale.set(MOLD_HOLLOW.long - 0.004, high, MOLD_HOLLOW.wide - 0.004)
  metal.receiveShadow = true
  return metal
}

// A barrel, open at the top: a round-bellied cask of thick staves (its wall has an inside and an outside, and a rim
// across the top between them), bound by two dark hoops. What is in it shows, a liquid at its level in its colour, or a
// heap of rotting compost (with flies over it) while it is making compost; sealed, a lid with a handle covers it.
export const BARREL_TOP = 0.74
const BARREL_WALL = 0.05
// Its outline from the bottom up: [radius, height], bellied out in the middle.
const BARREL_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.27, 0],
  [0.305, 0.12],
  [0.325, 0.26],
  [0.33, 0.37],
  [0.325, 0.48],
  [0.305, 0.62],
  [0.28, BARREL_TOP],
]
// How wide it is at a height (between the points of its outline).
function barrelRadius(y: number): number {
  for (let i = 1; i < BARREL_PROFILE.length; i++) {
    const [r0, y0] = BARREL_PROFILE[i - 1]
    const [r1, y1] = BARREL_PROFILE[i]
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0)
  }
  return BARREL_PROFILE[BARREL_PROFILE.length - 1][0]
}
export function barrel(sealed = false, liquid = '', fill = 0, composting = false): THREE.Group {
  const lathe = (key: string, inset: number): THREE.BufferGeometry =>
    geometry(
      key,
      () =>
        new THREE.LatheGeometry(
          BARREL_PROFILE.map(([r, y]) => new THREE.Vector2(r - inset, y)),
          14,
        ),
    )
  const outside = new THREE.Mesh(lathe('barrelOut', 0), material(PALETTE.wood))
  const inside = new THREE.Mesh(lathe('barrelIn', BARREL_WALL), bothSides(PALETTE.bark))
  const topRadius = BARREL_PROFILE[BARREL_PROFILE.length - 1][0]
  const rim = new THREE.Mesh(
    geometry('barrelRim', () => new THREE.RingGeometry(topRadius - BARREL_WALL, topRadius, 14, 1)),
    bothSides(PALETTE.woodLight),
  )
  rim.rotation.x = -Math.PI / 2
  rim.position.y = BARREL_TOP
  for (const mesh of [outside, inside]) {
    mesh.castShadow = true
    mesh.receiveShadow = true
  }
  const bottom = (0.27 - BARREL_WALL) * 2
  const made = group(outside, inside, rim, part(cylinder(14), PALETTE.barkDark, [0, 0.04, 0], [bottom, 0.08, bottom]))
  // Dark grooves between the staves, up the outside: thin strips that follow its bellied outline all the way up, lying
  // on the staves (a narrow slice of the same outline, a hair further out).
  const groove = geometry(
    'barrelGroove',
    () =>
      new THREE.LatheGeometry(
        BARREL_PROFILE.slice(0).map(([r, y]) => new THREE.Vector2(r + 0.003, Math.min(BARREL_TOP - 0.01, Math.max(0.01, y)))),
        1,
        0,
        0.035,
      ),
  )
  for (let i = 0; i < 10; i++) {
    const strip = new THREE.Mesh(groove, bothSides(PALETTE.bark))
    strip.rotation.y = (i / 10) * Math.PI * 2
    strip.receiveShadow = true
    made.add(strip)
  }
  // The hoops: open bands lying on the staves, each sloping with the outline where it sits (open, so they never cover
  // what is inside).
  for (const y of [0.13, 0.61]) {
    const half = 0.035
    const bottomR = barrelRadius(y - half) + 0.006
    const topR = barrelRadius(y + half) + 0.006
    const hoop = new THREE.Mesh(
      geometry(`barrelHoop${y}`, () => new THREE.CylinderGeometry(topR, bottomR, half * 2, 14, 1, true)),
      bothSides(PALETTE.barkDark),
    )
    hoop.position.set(0, y, 0)
    hoop.castShadow = true
    made.add(hoop)
  }
  if (sealed) {
    const lid = (topRadius + 0.01) * 2
    made.add(part(cylinder(14), PALETTE.woodLight, [0, BARREL_TOP + 0.015, 0], [lid, 0.04, lid]))
    made.add(part(box(), PALETTE.bark, [0, BARREL_TOP + 0.055, 0], [0.3, 0.05, 0.07]))
    return made
  }
  if (liquid && fill > 0) {
    const y = 0.08 + (BARREL_TOP - 0.14) * Math.min(1, fill)
    const r = barrelRadius(y) - BARREL_WALL - 0.004
    const surface = new THREE.Mesh(cylinder(14), material(liquidLook(liquid).color))
    surface.position.set(0, y, 0)
    surface.scale.set(r * 2, 0.02, r * 2)
    made.add(surface)
  }
  if (composting) {
    made.add(part(lump(), PALETTE.soil, [0, 0.64, 0], [0.46, 0.18, 0.46]))
    made.add(part(lump(), PALETTE.leafDark, [0.1, 0.7, -0.05], [0.12, 0.08, 0.12]))
    for (const [fx, fy, fz] of [
      [0.12, 0.97, 0.05],
      [-0.1, 1.07, -0.08],
      [0.02, 1.17, 0.12],
    ])
      made.add(part(ball(), 0x1c1a16, [fx, fy, fz], [0.035, 0.035, 0.035]))
  }
  return made
}

// A well, after its icon: a round wall of grey stones with water deep inside (the colour of a pond), two wooden posts
// holding a pitched roof of planks, and a crossbar between them with a rope wound on it, a bucket hanging from it over
// the water.
const WELL_WATER = new THREE.MeshStandardMaterial({ color: POND_COLOR, roughness: 1, metalness: 0 })
export function well(): THREE.Group {
  const made = group()
  const shades = [PALETTE.stone, PALETTE.stoneDark, 0x7b7f81, 0x9a9ca0]
  // The wall: a solid ring under courses of stones laid round it.
  const wall = new THREE.Mesh(
    geometry('wellWall', () => new THREE.CylinderGeometry(0.36, 0.38, 0.42, 14, 1, true)),
    bothSides(0x55595b),
  )
  wall.position.y = 0.21
  wall.castShadow = true
  wall.receiveShadow = true
  made.add(wall)
  for (let course = 0; course < 3; course++) {
    const count = 12
    for (let i = 0; i < count; i++) {
      const turn = ((i + (course % 2) * 0.5) / count) * Math.PI * 2
      const stone = part(
        lump(),
        shades[(i + course * 2) % shades.length],
        [Math.cos(turn) * 0.37, 0.07 + course * 0.14, Math.sin(turn) * 0.37],
        [0.22, 0.15, 0.12],
      )
      stone.rotation.y = -turn + Math.PI / 2
      made.add(stone)
    }
  }
  // The coping round the top, and the water down inside.
  made.add(
    part(
      geometry('wellCoping', () => new THREE.TorusGeometry(0.36, 0.05, 5, 14)),
      0x9a9ca0,
      [0, 0.43, 0],
      [1, 1, 1],
      [Math.PI / 2, 0, 0],
    ),
  )
  // Lit like the ponds' water on the ground (not darkened by the wall's shadow), so it is the same blue.
  const water = new THREE.Mesh(cylinder(14), WELL_WATER)
  water.position.set(0, 0.16, 0)
  water.scale.set(0.66, 0.02, 0.66)
  made.add(water)
  // The posts, the crossbar with its rope, and the bucket.
  for (const side of [-1, 1]) made.add(part(box(), PALETTE.bark, [side * 0.33, 0.46, 0], [0.07, 0.92, 0.07]))
  made.add(stick(PALETTE.wood, [-0.38, 0.7, 0], [0.38, 0.7, 0], 0.05, 6))
  made.add(part(cylinder(8), PALETTE.rope, [0, 0.7, 0], [0.08, 0.2, 0.08], [0, 0, Math.PI / 2]))
  made.add(stick(PALETTE.rope, [0, 0.68, 0], [0, 0.56, 0], 0.012, 4))
  made.add(part(cylinder(8), PALETTE.wood, [0, 0.5, 0], [0.12, 0.12, 0.12]))
  made.add(part(cylinder(8), PALETTE.barkDark, [0, 0.53, 0], [0.13, 0.02, 0.13]))
  // The roof: two steep slopes meeting along a ridge over the crossbar, narrow enough that the water shows. Each slope
  // is a row of planks running down it, side by side with thin gaps between, each a little different in shade, length
  // and lie, held together by two battens across them, pegged at each plank; a ridge beam caps the top.
  const planks = 6
  const span = 0.86
  const shadesOf = [PALETTE.wood, PALETTE.woodLight, 0x8a6640, PALETTE.wood, 0xa87c4e, 0x94693f]
  for (const side of [-1, 1]) {
    const slope = group()
    slope.position.set(0, 0.86, side * 0.14)
    slope.rotation.x = side * 0.75
    for (let i = 0; i < planks; i++) {
      const x = -span / 2 + (i + 0.5) * (span / planks)
      const long = 0.36 + ((i * 7 + (side > 0 ? 3 : 0)) % 5) * 0.012
      const plank = part(
        box(),
        shadesOf[(i + (side > 0 ? 2 : 0)) % shadesOf.length],
        [x, ((i * 5) % 3) * 0.003, side * (long - 0.36) * 0.4],
        [span / planks - 0.012, 0.03, long],
      )
      plank.rotation.set(0, (((i * 3) % 5) - 2) * 0.012, ((i % 3) - 1) * 0.03)
      slope.add(plank)
    }
    // The battens across the planks, near the top and the foot of the slope, and a peg through each into each plank.
    for (const z of [-0.11, 0.11]) {
      slope.add(part(box(), PALETTE.bark, [0, 0.026, z], [span + 0.04, 0.024, 0.045]))
      for (let i = 0; i < planks; i++) {
        slope.add(part(box(), PALETTE.barkDark, [-span / 2 + (i + 0.5) * (span / planks), 0.04, z], [0.014, 0.008, 0.014]))
      }
    }
    made.add(slope)
  }
  made.add(part(box(), PALETTE.barkDark, [0, 0.985, 0], [0.92, 0.055, 0.06]))
  return made
}

// An altar, after its icon: a low slab of dark stone set with knuckles of bone, a deep basin of dark stone on it, empty
// (a ritual fills it with blood: see ritual-effects.ts), and either side of it a great curved bone horn rising and
// hooking in over the basin, streaked with blood from the tip down.
const ALTAR = { stone: 0x2c2830, stoneLight: 0x433d48, stoneDark: 0x1b181e, blood: 0x7a0f1a, bloodDark: 0x5a0a14 }
// The basin: open at the top, from its floor up to just under its rim, wider at the top (tiles, on the altar's middle).
const BASIN = { bottom: 0.15, height: 0.22, top: 0.25, foot: 0.19, wall: 0.025 }
export const ALTAR_BOWL = {
  floor: 0.2,
  brim: BASIN.bottom + BASIN.height - 0.025,
  // How far across the inside of the basin is at a height.
  radius: (y: number): number => BASIN.foot + ((y - BASIN.bottom) / BASIN.height) * (BASIN.top - BASIN.foot) - BASIN.wall,
  color: ALTAR.blood,
}
// Where what is on an altar or a pedestal floats, over the middle of its tile (tiles up).
export const ALTAR_HOLD_Y = 1.04
export const PEDESTAL_HOLD_Y = 0.98
export function altar(): THREE.Group {
  const made = group()
  // The slab, a lip of lighter stone round its top, and bone set into its front and back like the icon's pale knuckles.
  made.add(part(box(), ALTAR.stone, [0, 0.07, 0], [0.78, 0.14, 0.62]))
  made.add(part(box(), ALTAR.stoneLight, [0, 0.145, 0], [0.72, 0.03, 0.56]))
  for (const z of [-0.31, 0.31]) {
    for (const [x, s] of [
      [-0.26, 0.11],
      [-0.08, 0.08],
      [0.1, 0.1],
      [0.27, 0.09],
    ] as const) {
      made.add(part(lump(), x < 0 ? PALETTE.bone : PALETTE.boneDark, [x, 0.07, z], [s, s * 0.8, s * 0.55]))
    }
  }
  // The basin: a squat bowl of dark stone, open at the top (its inside seen from above), a floor down in it, and its rim.
  const basin = new THREE.Mesh(
    geometry('altarBasin', () => new THREE.CylinderGeometry(BASIN.top, BASIN.foot, BASIN.height, 10, 1, true)),
    bothSides(ALTAR.stoneDark),
  )
  basin.position.y = BASIN.bottom + BASIN.height / 2
  basin.castShadow = true
  basin.receiveShadow = true
  made.add(basin)
  const floorAcross = ALTAR_BOWL.radius(ALTAR_BOWL.floor) * 2 + 0.02
  made.add(part(cylinder(10), 0x120f14, [0, ALTAR_BOWL.floor - 0.01, 0], [floorAcross, 0.02, floorAcross]))
  made.add(
    part(
      geometry('altarRim', () => new THREE.TorusGeometry(0.24, 0.035, 5, 10)),
      ALTAR.stoneLight,
      [0, 0.37, 0],
      [1, 1, 1],
      [Math.PI / 2, 0, 0],
    ),
  )
  // A spill down the front of the basin and pooled on the slab.
  made.add(part(box(), ALTAR.blood, [0.06, 0.27, 0.215], [0.07, 0.18, 0.02], [0.12, 0, 0]))
  made.add(part(ball(), ALTAR.bloodDark, [0.07, 0.165, 0.25], [0.16, 0.02, 0.1]))
  // The horns: each a run of bone segments, thick at the foot and tapering, rising outward from the slab's ends, then
  // curling in over the basin, with a socket of dark stone at the foot and blood running down from the tip.
  const curve: Array<[number, number]> = [
    [0.3, 0.14],
    [0.34, 0.34],
    [0.35, 0.52],
    [0.32, 0.68],
    [0.25, 0.8],
    [0.17, 0.86],
  ]
  for (const side of [-1, 1]) {
    made.add(part(cylinder(8), ALTAR.stoneDark, [side * 0.3, 0.17, 0], [0.16, 0.08, 0.16]))
    for (let i = 0; i + 1 < curve.length; i++) {
      const [x0, y0] = curve[i]
      const [x1, y1] = curve[i + 1]
      const thick = 0.11 - i * 0.017
      made.add(stick(i % 2 === 0 ? PALETTE.bone : PALETTE.horn, [side * x0, y0, 0], [side * x1, y1, 0], thick, 7))
      // Blood on the upper part of the horn's inner side, running down from the tip.
      if (i >= 2) made.add(stick(i === 4 ? ALTAR.blood : ALTAR.bloodDark, [side * (x0 - 0.035), y0, 0.02], [side * (x1 - 0.03), y1, 0.02], thick * 0.55, 5))
    }
    // A ring of darker bone where it narrows, and a drop hanging from the tip.
    made.add(
      part(
        geometry('altarHornRing', () => new THREE.TorusGeometry(0.05, 0.016, 4, 8)),
        PALETTE.boneDark,
        [side * 0.345, 0.43, 0],
        [1, 1, 1],
        [Math.PI / 2, 0, 0],
      ),
    )
    made.add(part(ball(), ALTAR.blood, [side * 0.16, 0.83, 0], [0.04, 0.06, 0.04]))
  }
  return made
}

// A pedestal, after its icon: dark slate-grey stone, a broad flared foot on a step, a slim waisted column, and a wide
// square top slab over a collar, its top face catching the light.
const PEDESTAL = { stone: 0x4a4a5e, light: 0x7c7e98, dark: 0x2e2e3e }
export function pedestal(): THREE.Group {
  const made = group()
  made.add(part(box(), PEDESTAL.dark, [0, 0.04, 0], [0.56, 0.08, 0.56]))
  made.add(
    part(
      geometry('pedestalFoot', () => new THREE.CylinderGeometry(0.17, 0.25, 1, 4)),
      PEDESTAL.stone,
      [0, 0.13, 0],
      [1, 0.1, 1],
      [0, Math.PI / 4, 0],
    ),
  )
  made.add(
    part(
      geometry('pedestalColumn', () => new THREE.CylinderGeometry(0.1, 0.12, 1, 8)),
      PEDESTAL.stone,
      [0, 0.36, 0],
      [1, 0.36, 1],
    ),
  )
  // A lighter edge down the column's front, as the icon's highlight.
  made.add(part(box(), PEDESTAL.light, [-0.05, 0.36, 0.095], [0.03, 0.34, 0.02]))
  made.add(
    part(
      geometry('pedestalCollar', () => new THREE.CylinderGeometry(0.25, 0.14, 1, 4)),
      PEDESTAL.stone,
      [0, 0.58, 0],
      [1, 0.08, 1],
      [0, Math.PI / 4, 0],
    ),
  )
  made.add(part(box(), PEDESTAL.stone, [0, 0.67, 0], [0.6, 0.1, 0.6]))
  made.add(part(box(), PEDESTAL.light, [0, 0.722, 0], [0.54, 0.006, 0.54]))
  made.add(part(box(), PEDESTAL.dark, [0, 0.617, 0], [0.62, 0.012, 0.62]))
  return made
}

// A drying rack: its frame alone; with a fresh hide hung over it, wet and dark red-brown, sagging; or with the dried
// hide, pale, flat and stiff, waiting to be taken.
export function rack(state: 'empty' | 'drying' | 'done' = 'empty'): THREE.Group {
  const made = group()
  // Each end: two poles splayed apart at the foot and lashed together at the top.
  for (const x of [-0.38, 0.38]) {
    for (const z of [-0.2, 0.2]) made.add(stick(PALETTE.bark, [x, 0, z], [x, 0.94, -z * 0.15], 0.06))
    made.add(part(cylinder(6), PALETTE.rope, [x, 0.86, 0], [0.09, 0.07, 0.09]))
  }
  // The pole across the top, and a lower one across the back to brace it.
  made.add(stick(PALETTE.bark, [-0.48, 0.87, 0], [0.48, 0.87, 0], 0.055))
  made.add(stick(PALETTE.barkDark, [-0.38, 0.28, -0.15], [0.38, 0.28, -0.15], 0.04))
  if (state === 'drying') {
    // A fresh hide over the pole: hanging down both sides from it, spreading apart as they go down, wet and dark, its
    // edges ragged, tied down at the corners.
    made.add(part(box(), 0x8a4a35, [0, 0.62, 0.06], [0.66, 0.5, 0.03], [-0.22, 0, 0]))
    made.add(part(box(), 0x7a4030, [0, 0.66, -0.06], [0.62, 0.42, 0.03], [0.22, 0, 0]))
    for (const [rx, ry] of [
      [-0.24, 0.36],
      [0, 0.34],
      [0.22, 0.37],
    ])
      made.add(part(box(), 0x6e3a2a, [rx, ry, 0.12], [0.16, 0.08, 0.025], [-0.3, 0, 0]))
    for (const x of [-0.3, 0.3]) made.add(stick(PALETTE.rope, [x, 0.86, 0.02], [x, 0.42, 0.11], 0.012, 4))
  } else if (state === 'done') {
    // The dried hide, stretched flat and stiff in the frame by cords to the poles.
    made.add(part(box(), 0xd9b98a, [0, 0.56, 0], [0.6, 0.5, 0.025]))
    made.add(part(box(), 0xc9a676, [0, 0.56, 0.014], [0.44, 0.34, 0.004]))
    for (const side of [-1, 1]) {
      for (const y of [0.36, 0.5, 0.64, 0.78]) made.add(stick(PALETTE.rope, [side * 0.3, y, 0], [side * 0.37, y + 0.02, 0], 0.012, 4))
    }
  }
  return made
}

// A feed trough, after its icon (icons/buildings/feed-trough.png): a long wooden trough on four short legs, its sides
// flaring out to a pale rim, dark inside. The food in it shows how full it is (`feed`, 0 empty to 1 full): a bed of it
// rising from the trough's floor to heaped just under the rim; empty, only the bare boards.
const TROUGH_FLOOR = 0.24
const TROUGH_DEPTH = 0.24
const TROUGH_FLARE = 0.28
export function feeder(feed = 0): THREE.Group {
  const made = group(
    // The legs, splayed a little, and a rail between each pair.
    ...[-1, 1].flatMap((x) =>
      [-1, 1].map((z) => part(box(), PALETTE.troughDark, [x * 0.36, TROUGH_FLOOR / 2, z * 0.17], [0.06, TROUGH_FLOOR + 0.02, 0.06], [z * 0.12, 0, 0])),
    ),
    ...[-1, 1].map((x) => part(box(), PALETTE.troughDark, [x * 0.36, 0.08, 0], [0.04, 0.04, 0.36])),
    // The floor and the dark inside.
    part(box(), PALETTE.trough, [0, TROUGH_FLOOR, 0], [0.84, 0.04, 0.4]),
    part(box(), PALETTE.troughInside, [0, TROUGH_FLOOR + 0.025, 0], [0.76, 0.01, 0.34]),
  )
  // The long sides, flaring out, each with its pale rim along the top.
  for (const side of [-1, 1]) {
    const lean = side * TROUGH_FLARE
    const wall = group(
      part(box(), PALETTE.trough, [0, 0, 0], [0.84, TROUGH_DEPTH + 0.04, 0.04]),
      part(box(), PALETTE.troughInside, [0, 0.01, -side * 0.021], [0.78, TROUGH_DEPTH, 0.004]),
      part(box(), PALETTE.troughRim, [0, (TROUGH_DEPTH + 0.04) / 2 + 0.015, 0], [0.9, 0.03, 0.07]),
    )
    wall.position.set(0, TROUGH_FLOOR + TROUGH_DEPTH / 2, side * (0.19 + Math.sin(TROUGH_FLARE) * TROUGH_DEPTH * 0.5))
    wall.rotation.x = lean
    made.add(wall)
  }
  // The ends: boards wide enough to close the flared sides, a pale rim on each.
  const top = TROUGH_FLOOR + TROUGH_DEPTH + 0.02
  for (const x of [-1, 1]) {
    made.add(
      part(box(), PALETTE.trough, [x * 0.42, TROUGH_FLOOR + TROUGH_DEPTH / 2, 0], [0.05, TROUGH_DEPTH + 0.04, 0.4 + 2 * Math.sin(TROUGH_FLARE) * TROUGH_DEPTH]),
    )
    made.add(part(box(), PALETTE.troughRim, [x * 0.42, top + 0.015, 0], [0.08, 0.03, 0.44 + 2 * Math.sin(TROUGH_FLARE) * TROUGH_DEPTH]))
  }
  // The food: as deep as it is full, its top as wide as the flared sides are at that height (its body as narrow as the
  // floor, so it never pokes through them), with a few heaps on top.
  const fill = Math.max(0, Math.min(1, feed))
  if (fill > 0) {
    const depth = 0.03 + (TROUGH_DEPTH - 0.06) * fill
    const width = 0.32 + 2 * Math.tan(TROUGH_FLARE) * depth
    made.add(part(box(), PALETTE.feed, [0, TROUGH_FLOOR + 0.02 + depth / 2, 0], [0.76, depth, 0.32]))
    made.add(part(box(), PALETTE.feed, [0, TROUGH_FLOOR + 0.02 + depth - 0.012, 0], [0.76, 0.024, width]))
    for (const [x, z, size] of [
      [-0.22, -0.04, 0.16],
      [0.05, 0.05, 0.2],
      [0.25, -0.03, 0.14],
    ] as const) {
      made.add(part(blob(), PALETTE.feedLight, [x, TROUGH_FLOOR + 0.02 + depth, z], [size, 0.06 + 0.04 * fill, size * 0.8]))
    }
  }
  return made
}

// The factory's machines (put away for now): plain blocks.
export function machine(color: number): THREE.Group {
  return group(part(box(), color, [0, 0.3, 0], [0.9, 0.6, 0.9]))
}

// A beekeeper's box: two painted wooden boxes, one on the other, with a hand hold cut in each side, under a flat metal
// lid that overhangs them, on a floor that sticks out in front as a board for the bees to land on, below the slot they
// go in by; it stands on two rails, off the ground.
const BEE_BOX_LOOK = { paint: 0xeadfc2, paintDark: 0xd6c8a4, lid: 0x8e979c, lidDark: 0x6d757a, slot: 0x1f150d }
export function beeBox(): THREE.Group {
  const { paint, paintDark, lid, lidDark, slot } = BEE_BOX_LOOK
  const made = group()
  for (const x of [-0.21, 0.21]) made.add(part(box(), PALETTE.bark, [x, 0.05, 0], [0.08, 0.1, 0.56]))
  made.add(part(box(), PALETTE.wood, [0, 0.12, 0.05], [0.58, 0.04, 0.66]))
  // The boxes, the lower one deeper, each with its battens down the corners and its hand holds.
  for (const [bottom, tall] of [
    [0.14, 0.27],
    [0.42, 0.19],
  ] as const) {
    const middle = bottom + tall / 2
    made.add(part(box(), paint, [0, middle, 0], [0.54, tall, 0.54]))
    made.add(part(box(), paintDark, [0, bottom + 0.008, 0], [0.555, 0.016, 0.555]))
    for (const x of [-0.26, 0.26]) for (const z of [-0.26, 0.26]) made.add(part(box(), paintDark, [x, middle, z], [0.04, tall, 0.04]))
    const grip = middle + tall * 0.18
    for (const side of [-1, 1]) {
      made.add(part(box(), slot, [side * 0.271, grip, 0], [0.004, 0.035, 0.16]))
      made.add(part(box(), slot, [0, grip, side * 0.271], [0.16, 0.035, 0.004]))
    }
  }
  // The way in, along the foot of the front.
  made.add(part(box(), slot, [0, 0.165, 0.272], [0.34, 0.03, 0.006]))
  // The lid, its edge turned down over the top box.
  made.add(part(box(), lidDark, [0, 0.62, 0], [0.62, 0.05, 0.62]))
  made.add(part(box(), lid, [0, 0.65, 0], [0.62, 0.02, 0.62]))
  return made
}
