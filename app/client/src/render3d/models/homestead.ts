import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { liquidLook } from '../../ui/liquids.ts'
import { mottled, plank, RAMPS, rowOfStones, stoneBlock, tone, type Canvas, type Ramp } from '../brushes.ts'
import { POND_COLOR } from '../ground-colors.ts'
import { packed, PIXELS_PER_TILE_3D as TILE, rgb } from '../ground-textures.ts'
import { flameMesh, painting, PaintedModel, partOf, type BoxFaces, type Fill } from '../painted.ts'
import { FLAMES, flamePictures } from '../flame-pictures.ts'
import { hoop } from '../rounds.ts'
import { BARK, BRASS, CHAR, DARK, greys, IRON, IRON_BAND, LOG_END, OAK, OAK_PALE, RIVET, ROPE, STONE } from '../stuffs.ts'
import { ball, group, lump, PALETTE, part } from './parts.ts'
import type { PlotSoil } from '../frame.ts'
import { PLOT_RIDGES } from './crops.ts'
import { restingTool } from './stations.ts'

// What a player builds first: a chest, a campfire, a drying rack, an oak workbench, a garden plot, a well, a barrel, a
// straw mat and a bee box. Each is painted as the ground is, in its size of pixel (see painted.ts): simple shapes, and on them
// pictures drawn a pixel at a time. Sizes are given in those pixels where they matter (PX: one, in tiles).
const PX = 1 / TILE
const fitted = (width: number, height: number, draw: (on: Canvas) => void): Fill => ({ show: painting(width, height, draw), fit: true })

// ---- the chest

const STRAPS = [-4, 4]
const chestFront = fitted(14, 7, (on) => {
  const { oak } = RAMPS
  plank(on, 0, 0, 14, 4, oak, 1101, { base: 4 })
  plank(on, 0, 4, 14, 3, oak, 1102, { base: 3 })
  // (In the shade of its lid; and its foot, dark.)
  for (let x = 0; x < 14; x++) {
    on.set(x, 0, tone(oak, 1))
    on.set(x, 6, tone(oak, 1))
  }
})
const chestSide = fitted(9, 7, (on) => {
  plank(on, 0, 0, 9, 4, RAMPS.oak, 1103, { base: 3 })
  plank(on, 0, 4, 9, 3, RAMPS.oak, 1104, { base: 2 })
})
const chestLid = fitted(14, 10, (on) => {
  const { oak } = RAMPS
  for (const [k, y] of [0, 3, 7].entries()) plank(on, 0, y, 14, k === 1 ? 4 : 3, oak, 1105 + k, { base: 5 })
  for (const y of [2, 6]) for (let x = 0; x < 14; x++) on.set(x, y, tone(oak, 3))
})
const chestLock = fitted(2, 3, (on) => {
  const { brass, char } = RAMPS
  on.stamp(0, 0, ['lm', 'kk', 'md'], { l: tone(brass, 7), m: tone(brass, 5), d: tone(brass, 3), k: tone(char, 1) })
})
// A chest: oak planks, bound by two iron straps that stand out from it, over its lid and down its front and back; a small
// brass lock on its front, which faces south (+z), towards the camera.
export function chest(): THREE.Group {
  const [wide, low, deep] = [14 * PX, 7 * PX, 9 * PX]
  const [lid, top] = [3 * PX, 10 * PX]
  const made = new PaintedModel()
    .box([0, low / 2, 0], [wide, low, deep], { south: chestFront, north: chestFront, east: chestSide, west: chestSide }, { edges: false })
    .box([0, low + lid / 2, 0], [wide, lid, 10 * PX], { top: chestLid, south: OAK, north: OAK, east: OAK, west: OAK, bottom: DARK })
  for (const x of STRAPS) {
    made.box([x * PX, top + 0.25 * PX, 0], [2 * PX, 0.5 * PX, 11 * PX], IRON_BAND)
    for (const side of [-1, 1]) {
      made.box([x * PX, low + lid / 2, side * 5.25 * PX], [2 * PX, lid, 0.5 * PX], IRON_BAND)
      made.box([x * PX, low / 2, side * 4.75 * PX], [2 * PX, low, 0.5 * PX], { ...IRON_BAND, from: [3, 5] })
    }
  }
  made.box([0, low, 5.4 * PX], [2 * PX, 3 * PX, 0.8 * PX], { south: chestLock, top: BRASS, east: BRASS, west: BRASS }, { edges: false })
  return group(made.mesh())
}

// ---- the campfire

const EMBER = [0xffd35a, 0xff9a2e, 0xe8541e, 0xa02c18].map((hex) => packed(rgb(hex)))
// The bed of ash under it, its edge ragged; alight, embers glow in it.
const ashBed = (lit: boolean): Fill =>
  fitted(13, 13, (on) => {
    const { ash, char } = RAMPS
    for (let y = 0; y < 13; y++) {
      for (let x = 0; x < 13; x++) {
        const far = Math.hypot(x - 6, y - 6) + tiledChance(x, y, 1121) * 1.3
        if (far > 6.9) continue
        on.set(x, y, far > 4.4 ? tone(ash, 3 + mottled(x * 4, y * 4)) : tone(char, 3 + mottled(x * 5, y * 5)))
        const glow = tiledChance(x, y, 1122)
        if (lit && far < 4.6 && glow > 0.62) on.set(x, y, EMBER[far < 2.6 ? (glow > 0.8 ? 0 : 1) : glow > 0.8 ? 2 : 3])
      }
    }
  })
const [coldBed, hotBed] = [ashBed(false), ashBed(true)]
// Its flames: a tall tongue in the middle, a lower one either side.
const [FLAME_WIDE, FLAME_HIGH] = [11, 15]
const flames = flamePictures(FLAME_WIDE, FLAME_HIGH, 1125, (beat) => [
  { x: 5, wide: 3.7, high: 13 + Math.sin(beat) * 1.6, lean: Math.sin(beat + 0.6) * 1.5 },
  { x: 2.4, wide: 2.1, high: 7 + Math.sin(beat * 2 + 1) * 2.2, lean: Math.sin(beat + 2) * 1.2 },
  { x: 7.9, wide: 2.2, high: 8 + Math.sin(beat * 2 + 3.4) * 2.2, lean: Math.sin(beat + 4) * 1.2 },
])
// A campfire: a ring of rough stones round a bed of ash, logs leant together over it, and forked sticks either side
// holding a spit. Lit, embers glow under the logs and flames rise from them; out, the logs are charred.
export function campfire(lit: boolean): THREE.Group {
  const made = new PaintedModel()
  made.quad(
    [
      [-6.5 * PX, 0.02, -6.5 * PX],
      [6.5 * PX, 0.02, -6.5 * PX],
      [6.5 * PX, 0.02, 6.5 * PX],
      [-6.5 * PX, 0.02, 6.5 * PX],
    ],
    13,
    13,
    lit ? hotBed : coldBed,
  )
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2
    const big = 0.16 + ((i * 7) % 5) * 0.015
    const tint = [0xffffff, 0xd8dbe2, 0xb9bdc8][i % 3]
    made.shape(
      lump(),
      [Math.cos(angle) * 0.36, 0.06, Math.sin(angle) * 0.36],
      [big, big * 0.8, big],
      { ...STONE, from: [i * 5, i * 3], tint },
      { turn: [0, angle * 2, 0.2] },
    )
  }
  // The logs, leant together like a tent, their ends charred where they meet.
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.4
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    made.stick([cos * 0.27, 0.03, sin * 0.27], [cos * 0.075, 0.27, sin * 0.075], 0.095, { ...BARK, from: [i * 9, i * 4] }, LOG_END)
    made.stick([cos * 0.08, 0.26, sin * 0.08], [cos * 0.02, 0.35, sin * 0.02], 0.1, { ...CHAR, from: [i * 9, 0] })
  }
  // Forked sticks either side, and a spit between them.
  for (const side of [-1, 1]) {
    made.stick([side * 0.46, 0, 0], [side * 0.46, 0.55, 0], PX, BARK)
    for (const z of [-0.06, 0.06]) made.stick([side * 0.46, 0.49, 0], [side * 0.46, 0.63, z], 0.045, BARK)
  }
  made.stick([-0.55, 0.56, 0], [0.55, 0.56, 0], 0.045, OAK_PALE)
  const whole = group(made.mesh())
  if (lit) whole.add(flameMesh([0, 0.05, 0.1], [FLAME_WIDE * PX * 0.95, FLAME_HIGH * PX * 0.95], flames, FLAMES, 0))
  return whole
}

// ---- the drying rack

// A hide as it hangs: ragged down its sides and along its foot.
function hidePicture(on: Canvas, colors: Ramp, base: number, ragged: number): void {
  for (let y = 0; y < on.height; y++) {
    for (let x = 0; x < on.width; x++) {
      const side = Math.min(x, on.width - 1 - x)
      const foot = on.height - 1 - y
      if (side < tiledChance(y >> 1, x > on.width / 2 ? 1 : 0, 1131) * ragged - 0.2 || foot < tiledChance(x >> 1, 3, 1132) * ragged * 1.4 - 0.3) continue
      on.set(x, y, tone(colors, base + mottled(x * 3, y * 3) + (side === 1 ? 1 : 0) - (foot < 3 ? 1 : 0) - (Math.abs(x - on.width / 2) < 1 ? 1 : 0)))
    }
  }
}
const wetHide = fitted(11, 9, (on) => {
  hidePicture(on, RAMPS.hide, 4, 1.6)
  for (const x of [2, 8]) for (let y = 0; y < 3; y++) on.set(x, y, tone(RAMPS.rope, 5))
})
const wetHideBack = fitted(10, 7, (on) => hidePicture(on, RAMPS.hide, 2, 1.6))
const driedHide = fitted(10, 9, (on) => {
  hidePicture(on, RAMPS.dried, 5, 1)
  // The holes along its edges that the cords pull it tight by.
  for (let y = 1; y < 9; y += 2) for (const x of [1, 8]) on.set(x, y, tone(RAMPS.dried, 1))
})
// A drying rack: its frame alone; with a fresh hide hung over it, wet and dark red-brown; or with the dried hide, pale
// and flat, waiting to be taken.
export function rack(state: 'empty' | 'drying' | 'done' = 'empty'): THREE.Group {
  const made = new PaintedModel()
  // Each end: two poles splayed apart at the foot and lashed together at the top.
  for (const x of [-0.39, 0.39]) {
    for (const z of [-0.2, 0.2]) made.stick([x, 0, z], [x, 0.95, -z * 0.15], 0.085, { ...BARK, from: [x > 0 ? 20 : 0, z > 0 ? 4 : 0] }, LOG_END)
    made.stick([x, 0.8, 0], [x, 0.9, 0], 0.13, ROPE)
  }
  made.stick([-0.5, 0.87, 0], [0.5, 0.87, 0], 0.075, OAK, LOG_END)
  made.stick([-0.39, 0.28, -0.15], [0.39, 0.28, -0.15], 0.06, BARK)
  // A hide's two sides, from `top` to `foot` (height and z), `wide` pixels.
  const hang = (top: readonly [number, number], foot: readonly [number, number], wide: number, high: number, fill: Fill): void => {
    const half = (wide * PX) / 2
    const [a, b, c, d] = [
      [-half, ...top],
      [half, ...top],
      [half, ...foot],
      [-half, ...foot],
    ] as Array<[number, number, number]>
    made.quad([a, b, c, d], wide, high, fill)
    made.quad([b, a, d, c], wide, high, fill)
  }
  if (state === 'drying') {
    hang([0.91, -0.02], [0.44, -0.12], 10, 7, wetHideBack)
    hang([0.92, 0.03], [0.34, 0.15], 11, 9, wetHide)
  } else if (state === 'done') {
    hang([0.86, 0.045], [0.3, 0.045], 10, 9, driedHide)
    for (const side of [-1, 1]) for (const y of [0.36, 0.5, 0.64, 0.78]) made.stick([side * 0.28, y, 0.045], [side * 0.39, y + 0.03, 0.02], 0.025, ROPE)
  }
  return group(made.mesh())
}

// ---- the oak workbench

const benchTop = fitted(15, 11, (on) => {
  const { oak, pale } = RAMPS
  for (const [k, y] of [0, 4, 8].entries()) plank(on, 0, y, 15, k === 2 ? 3 : 4, oak, 1141 + k, { base: 5 + (k & 1) })
  for (const y of [3, 7]) for (let x = 0; x < 15; x++) on.set(x, y, tone(oak, 2))
  // Cuts and shavings.
  for (const [x, y] of [
    [9, 5],
    [10, 6],
    [11, 5],
  ] as const)
    on.set(x, y, tone(oak, 3))
  for (const [x, y] of [
    [5, 6],
    [6, 6],
    [12, 2],
    [8, 9],
    [2, 9],
    [3, 8],
  ] as const)
    on.set(x, y, tone(pale, 7))
})
const benchFront = fitted(15, 2, (on) => plank(on, 0, 0, 15, 2, RAMPS.oak, 1145, { base: 4 }))
// An oak workbench: a thick top of three planks on four legs, a rail under it, a shelf with logs on it, a vice at one
// end, and on top a stone hammer and a few planks; and the tool in its tool slot (`tool`, an item key), resting on its
// top in place of the hammer.
export function oakWorkbench(tool?: string): THREE.Group {
  const top = 9.5 * PX
  const made = new PaintedModel()
    .box(
      [0, top - PX, 0],
      [15 * PX, 2 * PX, 11 * PX],
      { top: benchTop, south: benchFront, north: benchFront, east: OAK, west: OAK, bottom: DARK },
      { edges: false },
    )
    .box([0, top - 3 * PX, 4 * PX], [11 * PX, 2 * PX, PX], BARK)
    .box([0, 2.5 * PX, 0], [12 * PX, PX, 8 * PX], OAK)
  for (const x of [-6, 6])
    for (const z of [-4, 4]) made.box([x * PX, (top - 2 * PX) / 2, z * PX], [2 * PX, top - 2 * PX, 2 * PX], { ...BARK, from: [x + 8, z + 4] }, { grain: 'y' })
  // Two logs on the shelf, and the vice at the right-hand end.
  made.stick([-0.3, 0.24, 0.13], [0.16, 0.24, 0.13], 0.13, BARK, LOG_END, 7)
  made.stick([-0.24, 0.24, -0.02], [0.24, 0.24, -0.02], 0.12, { ...BARK, from: [7, 5] }, LOG_END, 7)
  made.box([7 * PX, top - 0.3 * PX, 4 * PX], [2 * PX, 2 * PX, 2.5 * PX], IRON)
  made.stick([8 * PX, top - PX, 4 * PX], [9.5 * PX, top - PX, 4 * PX], 0.05, IRON)
  // A couple of planks at the back.
  made.box([-2.5 * PX, top + 0.5 * PX, -3 * PX], [8 * PX, PX, 2 * PX], OAK_PALE, { turn: [0, 0.07, 0] })
  made.box([-2 * PX, top + 1.4 * PX, -3 * PX], [7 * PX, 0.8 * PX, 2 * PX], { ...OAK_PALE, from: [9, 4] }, { turn: [0, -0.06, 0] })
  const resting = tool ? restingTool(tool) : undefined
  if (!resting) {
    made.stick([0.02, top + 0.03, 0.2], [0.17, top + 0.03, 0.0], 0.05, OAK_PALE)
    made.box([0.19, top + 1.1 * PX, -0.03], [3.4 * PX, 2 * PX, 2 * PX], STONE, { turn: [0, 0.92, 0] })
  }
  const whole = group(made.mesh())
  if (resting) {
    if (tool === 'mortar') resting.position.set(0.12, top, 0.08)
    else {
      resting.position.set(-0.05, top, 0.14)
      resting.rotation.y = 0.15
      resting.scale.setScalar(1.15)
    }
    whole.add(resting)
  }
  return whole
}

// ---- the garden plot

// How high its ridges are (where they are, what is planted on them needs too: see crops.ts), and the bed they are on.
const RIDGE_TOP = 0.095
const BED = 0.02
// Its pictures go on along x for this long. A ridge is 3 pixels of its top and 2 of its south side; where one ends it
// crumbles away over CRUMBLE pixels; and the bed's edge over the grass is a pixel ragged.
const FIELD = 64
const [RIDGE_FLAT, RIDGE_SIDE] = [3, 2]
const RIDGE = RIDGE_FLAT + RIDGE_SIDE
const CRUMBLE = 3
const SOILS: Readonly<Record<PlotSoil, Ramp>> = { plain: RAMPS.soil, watered: RAMPS.wet, composted: RAMPS.compost }
type SoilPictures = { bed: Fill; ridge: Fill; end: Fill; edge: Fill }
const soilPictures = (colors: Ramp, salt: number, crumbs: boolean): SoilPictures => {
  // A pixel of the bed: dark furrows, with a few clods in them.
  const furrow = (x: number, y: number): number => tone(colors, 1 + (tiledChance(x >> 1, y, salt + 3) > 0.7 ? 1 : 0))
  // A pixel of a ridge, by how far down it: crumbled soil, lit along its top and dark down its side.
  const heaped = (x: number, y: number, ridge: number): number => {
    const crumb = tiledChance(x, y + ridge * 9, salt + 1)
    if (crumbs && crumb > 0.94) return tone(RAMPS.char, 3)
    const lit = [5, 4, 4, 2.6, 1.6][y]
    return tone(colors, lit + 0.7 * mottled(x * 4, (y + ridge * 7) * 6 + salt) + (crumb > 0.84 ? 1 : crumb < 0.14 ? -1 : 0))
  }
  return {
    bed: {
      show: painting(FIELD, TILE, (on) => {
        for (let y = 0; y < TILE; y++) for (let x = 0; x < FIELD; x++) on.set(x, y, furrow(x, y))
      }),
    },
    // The three ridges, one under another.
    ridge: {
      show: painting(FIELD, RIDGE * 3, (on) => {
        for (let k = 0; k < 3; k++) {
          for (let x = 0; x < FIELD; x++) {
            // (Its foot is uneven: the furrow comes up into it here and there.)
            const short = tiledChance(x >> 1, k, salt + 4) > 0.62
            for (let y = 0; y < RIDGE; y++) on.set(x, k * RIDGE + y, short && y === RIDGE - 1 ? furrow(x, y) : heaped(x, y, k))
          }
          // Clods on it, each lit on top and dark under it.
          for (let c = 0; c < 9; c++) {
            const [x, y] = [Math.floor(c * 7 + tiledChance(c, k, salt) * 5), k * RIDGE + Math.floor(tiledChance(c, k + 3, salt) * 2)]
            on.set(x, y, tone(colors, 7))
            on.set(x + 1, y, tone(colors, 6))
            on.set(x + 1, y + 1, tone(colors, 2))
          }
        }
      }),
    },
    // A ridge's end (its right; the left is it turned about), three of them.
    end: {
      show: painting(CRUMBLE, RIDGE * 3, (on) => {
        for (let k = 0; k < 3; k++)
          for (let y = 0; y < RIDGE; y++) {
            const long = [1, 2, 3, 2, 1][y] - (tiledChance(k, y, salt + 5) > 0.6 ? 1 : 0)
            for (let x = 0; x < long; x++) on.set(x, k * RIDGE + y, heaped(x + k * 5, y, k))
          }
      }),
      fit: true,
    },
    edge: {
      show: painting(FIELD, 1, (on) => {
        for (let x = 0; x < FIELD; x++) if (tiledChance(x >> 1, 1, salt + 6) > 0.4) on.set(x, 0, tone(colors, 2))
      }),
      fit: 'down',
    },
  }
}
const soils: Readonly<Record<PlotSoil, SoilPictures>> = {
  plain: soilPictures(SOILS.plain, 1151, false),
  watered: soilPictures(SOILS.watered, 1161, false),
  composted: soilPictures(SOILS.composted, 1171, true),
}
// Farmland: a bed of tilled soil in three ridges with furrows between, coloured by how it was fertilised: plain, pale dry
// soil; watered, dark wet soil; composted, a rich reddish brown, with dark crumbs of compost through it. Plots side by
// side are one field (`mask`, which sides have another beside them: north 1, east 2, south 4, west 8): the ridges run on
// from one into the next, the soil of one crumbling over the next one's where they are not alike; on its other sides
// its edge is ragged over the grass.
export function plot(look: PlotSoil = 'plain', mask = 0, x = 0, y = 0): THREE.Group {
  const { bed, ridge, end, edge } = soils[look]
  const made = new PaintedModel()
  const joins = (side: number): boolean => (mask & side) !== 0
  const along = (px: number): number => (((x * TILE + px) % FIELD) + FIELD) % FIELD
  const down = (((y * TILE) % FIELD) + FIELD) % FIELD
  const at = (px: number): number => px * PX - 0.5
  // A flat piece of it, from `left`, `top` to `right`, `bottom` (pixels of its tile), and how high its top and foot are.
  const piece = ([left, top, right, foot]: readonly number[], [high, low]: readonly [number, number], fill: Fill, rows = foot - top, turned = false): void =>
    made.quad(
      [
        [at(left), high, at(top)],
        [at(right), high, at(top)],
        [at(right), low, at(foot)],
        [at(left), low, at(foot)],
      ],
      right - left,
      rows,
      fill,
      false,
      turned,
    )
  // The bed, a pixel short of each open side, and the ragged edge there.
  const [left, top] = [joins(8) ? 0 : 1, joins(1) ? 0 : 1]
  const [right, foot] = [joins(2) ? TILE : TILE - 1, joins(4) ? TILE : TILE - 1]
  piece([left, top, right, foot], [BED, BED], { ...bed, from: [along(left), top] })
  if (!joins(1)) piece([left, 0, right, 1], [BED, BED], { ...edge, from: [along(left), 0] })
  if (!joins(4)) piece([left, TILE - 1, right, TILE], [BED, BED], { ...edge, from: [along(left + 31), 0] })
  if (!joins(8)) piece([0, top, 1, foot], [BED, BED], { ...edge, from: [down + top, 0] }, undefined, true)
  if (!joins(2)) piece([TILE - 1, top, TILE, foot], [BED, BED], { ...edge, from: [down + top + 17, 0] }, undefined, true)
  PLOT_RIDGES.forEach((z, k) => {
    const north = (z + 0.5) * TILE - 2
    const [from, to] = [joins(8) ? 0 : CRUMBLE, joins(2) ? TILE : TILE - CRUMBLE]
    const [crest, side] = [north + RIDGE_FLAT, north + RIDGE]
    piece([from, north, to, crest], [RIDGE_TOP, RIDGE_TOP], { ...ridge, from: [along(from), k * RIDGE] })
    piece([from, crest, to, side], [RIDGE_TOP, BED], { ...ridge, from: [along(from), k * RIDGE + RIDGE_FLAT] })
    // Its ends: crumbling away, or a little way over the next plot's.
    const ends: Array<readonly [number, number]> = [[to, to + CRUMBLE]]
    if (!joins(8)) ends.push([from, from - CRUMBLE])
    for (const [a, b] of ends) {
      const over = joins(2) && a === to ? 0.003 : 0
      const flip = b < a
      const show = (row: number, rows: number): Fill => ({ show: partOf(end.show, 0, k * RIDGE + row, CRUMBLE, rows), fit: true })
      const [l, r] = flip ? [b, a] : [a, b]
      const lay = (n: number, s: number, high: number, low: number, fill: Fill): void => {
        const corners = [
          [at(l), high, at(n)],
          [at(r), high, at(n)],
          [at(r), low, at(s)],
          [at(l), low, at(s)],
        ] as const
        made.quad(corners, CRUMBLE, 1, flip ? { ...fill, mirror: true } : fill)
      }
      lay(north, crest, RIDGE_TOP + over, RIDGE_TOP + over, show(0, RIDGE_FLAT))
      lay(crest, side, RIDGE_TOP + over, BED + over, show(RIDGE_FLAT, RIDGE_SIDE))
    }
  })
  return group(made.mesh())
}

// ---- the well

const WELL_SIDES = 14
const WELL_ROUND = 56
const WELL_TALL = 8
// Its wall, all the way round: three courses of stones, the top one its rim. The stones stand a little out from the
// mortar between them, down its side and over its top alike.
const WELL_COURSES = [
  { row: 0, base: 5 },
  { row: 3, base: 4 },
  { row: 6, base: 3 },
].map(({ row, base }, k) => ({ row, base, stones: rowOfStones(WELL_ROUND, 1181 + k, 6, 9) }))
const COURSE_DEEP = 2
const RIM_WIDE = 3
const WELL_INSET = 0.4 * PX
const wellStones = painting(WELL_ROUND, WELL_TALL, (on) => {
  for (const [k, { row, base, stones }] of WELL_COURSES.entries())
    for (const { start, length } of stones) stoneBlock(on, start, row, length - 1, COURSE_DEEP, RAMPS.stone, start + k * 60, base)
})
const wellRim = painting(WELL_ROUND, RIM_WIDE, (on) => {
  for (const { start, length } of WELL_COURSES[0].stones) stoneBlock(on, start, 0, length - 1, RIM_WIDE, RAMPS.stone, start + 300, 5)
})
const wellMortar: Fill = { show: painting(4, 4, (on) => on.fill(0, 0, 4, 4, tone(RAMPS.stone, 1))), fit: true }
const wellInside: Fill = { show: painting(8, 4, (on) => on.fill(0, 0, 8, 4, tone(RAMPS.stone, 1))) }
// Water, ripples of light on it: in greys, to be tinted (a well's, or whatever is in a barrel).
const waterPicture = painting(12, 12, (on) => {
  for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) on.set(x, y, tone(greys, 4 + Math.min(0, mottled(x * 4, y * 6)) - (y < 3 ? 1 : 0)))
  for (const [x, y, long] of [
    [3, 4, 3],
    [7, 6, 2],
    [4, 8, 2],
    [8, 9, 2],
    [2, 6, 1],
  ] as const)
    on.fill(x, y, long, 1, tone(greys, 7))
})
const water = (color: THREE.ColorRepresentation): Fill => ({ show: waterPicture, fit: true, tint: new THREE.Color(color).multiplyScalar(1 / 0.62) })
// Its roof: old boards of one wood, all of a size, with moss on them.
const BOARD = { wide: 3, long: 7 }
const SLOPES = [0, 1].map((side) =>
  [0, 1, 2, 3, 4].map((k): Fill => {
    const show = painting(BOARD.wide, BOARD.long, (on) => {
      // (Its grain running down it, the seam to the next along one side.)
      for (let x = 0; x < BOARD.wide; x++)
        for (let y = 0; y < BOARD.long; y++) on.set(x, y, tone(RAMPS.oak, (x === BOARD.wide - 1 ? 3 : 4.4) + 0.5 * mottled(x * 9 + k * 13 + side * 31, y * 2)))
      // (Moss, thickest where the wet runs down to.)
      for (let y = 2; y < BOARD.long; y++)
        for (let x = 0; x < BOARD.wide; x++) if (tiledChance(x + k * 5, y + side * 11, 1193) > 1.2 - y * 0.05) on.set(x, y, tone(RAMPS.leaf, 4))
    })
    return { show, fit: true }
  }),
)

// The well's stones, round its wall (`out` from its middle) and over its rim, and the mortar behind them.
function layWellStones(made: PaintedModel, high: number, out: number): void {
  const at = (column: number, r: number, y: number): [number, number, number] => {
    const turn = (-column / WELL_ROUND) * Math.PI * 2
    return [Math.cos(turn) * r, y, Math.sin(turn) * r]
  }
  const within = out - RIM_WIDE * PX
  const face = (from: number, to: number, r: number, [top, foot]: readonly [number, number], fill: Fill): void =>
    void made.quad([at(from, r, top), at(to, r, top), at(to, r, foot), at(from, r, foot)], to - from, (top - foot) * TILE, fill)
  const rim = (from: number, to: number, y: number, fill: Fill): void =>
    void made.quad([at(from, within, y), at(to, within, y), at(to, out, y), at(from, out, y)], to - from, RIM_WIDE, fill)
  const side = WELL_ROUND / WELL_SIDES
  for (let from = 0; from < WELL_ROUND; from += side) {
    face(from, from + side, out - WELL_INSET, [high - WELL_INSET, 0], wellMortar)
    rim(from, from + side, high - WELL_INSET, wellMortar)
  }
  for (const [k, { row, stones }] of WELL_COURSES.entries()) {
    const top = high - row * PX
    for (const { start, length } of stones) {
      const [end, foot] = [start + length - 1, top - COURSE_DEEP * PX]
      // (Its ends, and what of its top stands out: only seen at the wall's sides, where its gaps are looked along.)
      const behind = out - WELL_INSET
      made.quad([at(start, behind, top), at(start, out, top), at(start, out, foot), at(start, behind, foot)], 1, 1, wellMortar)
      made.quad([at(end, out, top), at(end, behind, top), at(end, behind, foot), at(end, out, foot)], 1, 1, wellMortar)
      // (Bent where the wall is.)
      for (let from = start; from < end;) {
        const to = Math.min(end, (Math.floor(from / side) + 1) * side)
        face(from, to, out, [top, foot], { show: wellStones, from: [from, row] })
        if (k > 0) made.quad([at(from, behind, top), at(to, behind, top), at(to, out, top), at(from, out, top)], 1, 1, wellMortar)
        else rim(from, to, high, { show: wellRim, from: [from, 0] })
        from = to
      }
    }
  }
}

// A well, after its icon: a round wall of grey stones with water inside, two wooden posts holding a pitched roof of
// planks, and a crossbar between them with a rope wound on it, a bucket hanging from it over the water.
export function well(): THREE.Group {
  const made = new PaintedModel()
  const high = WELL_TALL * PX
  const outside = 0.86
  const inside = outside - 2 * RIM_WIDE * PX
  layWellStones(made, high, outside / 2)
  made.ring([0, 0, 0], [high, inside], [0.1, inside], WELL_ROUND, wellInside, { sides: WELL_SIDES, inside: true })
  made.disc([0, 0.2, 0], inside, water(POND_COLOR), WELL_SIDES)
  for (const side of [-1, 1]) made.box([side * 0.345, 0.47, 0], [1.5 * PX, 0.94, 1.5 * PX], BARK, { grain: 'y' })
  made.stick([-0.4, 0.7, 0], [0.4, 0.7, 0], 0.06, OAK, LOG_END)
  made.stick([-0.1, 0.7, 0], [0.1, 0.7, 0], 0.11, ROPE, undefined, 8)
  made.stick([0, 0.66, 0.03], [0, 0.55, 0.03], 0.025, ROPE)
  made.stick([0, 0.4, 0.03], [0, 0.55, 0.03], 0.17, OAK, { ...DARK }, 8)
  // The roof: two steep slopes meeting along a ridge over the crossbar, narrow enough that the water shows; its boards
  // side by side, nailed to a batten.
  const steep = 0.75
  for (const [n, boards] of SLOPES.entries()) {
    const side = n ? 1 : -1
    const down = (along: number, out: number): readonly [number, number] => [
      0.99 - along * PX * Math.sin(steep) + out * Math.cos(steep),
      side * (0.02 + along * PX * Math.cos(steep) + out * Math.sin(steep)),
    ]
    for (const [k, show] of boards.entries()) {
      const [y, z] = down(BOARD.long / 2, 0)
      const top = side > 0 ? show : { ...show, mirror: true }
      made.box(
        [(k - 2) * BOARD.wide * PX, y, z],
        [BOARD.wide * PX, 0.045, BOARD.long * PX],
        { top, south: OAK, north: OAK, east: BARK, west: BARK, bottom: DARK },
        { turn: [side * steep, 0, 0], edges: false },
      )
    }
    const [y, z] = down(5.2, 0.045)
    made.box([-0.3 * PX, y, z], [15.4 * PX, 0.03, 0.9 * PX], BARK, { turn: [side * steep, 0, side * 0.02] })
  }
  made.box([0, 1.0, 0], [16 * PX, PX, 1.2 * PX], BARK)
  return group(made.mesh())
}

// ---- the barrel

export const BARREL_TOP = 0.75
const BARREL_SIDES = 12
const BARREL_ROUND = 48
const BARREL_WALL = PX
// Its outline from its foot up: how high, and how far across, bellied out in the middle.
const BARREL_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [0, 0.54],
  [3 * PX, 0.63],
  [6 * PX, 0.67],
  [9 * PX, 0.63],
  [BARREL_TOP, 0.56],
]
const staves = painting(BARREL_ROUND, 12, (on) => {
  const { oak } = RAMPS
  for (let k = 0; k < BARREL_SIDES; k++) {
    plank(on, k * 4, 0, 12, 3, oak, 1201 + k, { upright: true, base: 4, lit: [true, true] })
    on.fill(k * 4 + 3, 0, 1, 12, tone(oak, 1))
  }
})
const barrelRim: Fill = {
  show: painting(BARREL_ROUND, 1, (on) => {
    for (let x = 0; x < BARREL_ROUND; x++) on.set(x, 0, tone(RAMPS.oak, x % 4 === 3 ? 3 : 7))
  }),
  fit: 'down',
}
const barrelInside: Fill = {
  show: painting(BARREL_ROUND, 6, (on) => {
    for (let x = 0; x < BARREL_ROUND; x++) for (let y = 0; y < 6; y++) on.set(x, y, tone(RAMPS.bark, x % 4 === 3 ? 0 : 3 - (y >> 1)))
  }),
  fit: 'down',
}
const barrelLid = fitted(10, 10, (on) => {
  const { oak, bark } = RAMPS
  for (const [k, y] of [0, 3, 7].entries()) plank(on, 0, y, 10, k === 1 ? 4 : 3, oak, 1221 + k, { base: 6, lit: [false, false] })
  for (const y of [2, 6]) on.fill(0, y, 10, 1, tone(oak, 3))
  on.fill(4, 0, 2, 10, tone(bark, 4))
  on.fill(4, 0, 1, 10, tone(bark, 5))
})
const compost = fitted(10, 10, (on) => {
  const { compost: soil } = RAMPS
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      const pick = tiledChance(x, y, 1231)
      on.set(
        x,
        y,
        pick > 0.93 ? packed(rgb(0x5a9a44)) : pick > 0.86 ? packed(rgb(0xc8a24a)) : pick < 0.06 ? packed(rgb(0x3f7a35)) : tone(soil, 3 + mottled(x * 5, y * 5)),
      )
    }
  }
})
// How far across it is at a height.
function barrelAt(y: number): number {
  for (let i = 1; i < BARREL_OUTLINE.length; i++) {
    const [y0, w0] = BARREL_OUTLINE[i - 1]
    const [y1, w1] = BARREL_OUTLINE[i]
    if (y <= y1) return w0 + ((w1 - w0) * (y - y0)) / (y1 - y0)
  }
  return BARREL_OUTLINE[BARREL_OUTLINE.length - 1][1]
}
const insideAt = (y: number): number => barrelAt(y) - 2 * BARREL_WALL
// Its hoops: how high each is, how deep, and how far each stands out from the staves.
const HOOPS = [0.14, 0.53]
const [HOOP_DEEP, HOOP_OUT] = [1.5 * PX, 0.032]
// A barrel, open at the top: a round-bellied cask of oak staves, bound by two iron hoops. What is in it shows, a liquid at
// its level in its colour, or a heap of rotting compost (with flies over it) while it is making compost; sealed, a lid
// covers it.
export function barrel(sealed = false, liquid = '', fill = 0, composting = false): THREE.Group {
  const made = new PaintedModel()
  for (let i = 1; i < BARREL_OUTLINE.length; i++) {
    made.ring(
      [0, 0, 0],
      BARREL_OUTLINE[i],
      BARREL_OUTLINE[i - 1],
      BARREL_ROUND,
      { show: staves, from: [0, 12 - Math.round(BARREL_OUTLINE[i][0] * TILE)] },
      { sides: BARREL_SIDES },
    )
  }
  for (const y of HOOPS) {
    hoop(made, [0, 0, 0], y, HOOP_DEEP, [barrelAt(y) + 2 * HOOP_OUT, barrelAt(y + HOOP_DEEP) + 2 * HOOP_OUT], HOOP_OUT + 0.01, IRON_BAND, BARREL_SIDES)
    // (A rivet in it here and there.)
    for (const turn of [0.8, 2.2, 3.7, 5.3]) {
      const out = barrelAt(y + HOOP_DEEP / 2) / 2 + HOOP_OUT - 0.008
      made.box([Math.cos(turn) * out, y + HOOP_DEEP / 2, Math.sin(turn) * out], [0.03, 0.045, 0.045], RIVET, { turn: [0, -turn, 0], edges: false })
    }
  }
  const top = BARREL_OUTLINE[BARREL_OUTLINE.length - 1][1]
  if (sealed) {
    made.disc([0, BARREL_TOP + 0.02, 0], top + 0.02, barrelLid, BARREL_SIDES)
    made.ring([0, BARREL_TOP, 0], [0.02, top + 0.02], [-0.02, top + 0.02], BARREL_ROUND, barrelRim, { sides: BARREL_SIDES })
    return group(made.box([0, BARREL_TOP + 0.045, 0], [6 * PX, PX, PX], BARK).mesh())
  }
  made.ring([0, BARREL_TOP, 0], [0, top - 2 * BARREL_WALL], [0, top], BARREL_ROUND, barrelRim, { sides: BARREL_SIDES })
  made.ring([0, 0, 0], [BARREL_TOP, top - 2 * BARREL_WALL], [0.3, insideAt(0.37)], BARREL_ROUND, barrelInside, { sides: BARREL_SIDES, inside: true })
  made.disc([0, 0.3, 0], insideAt(0.37), DARK, BARREL_SIDES)
  if (liquid && fill > 0) {
    const y = 0.31 + (BARREL_TOP - 0.38) * Math.min(1, fill)
    made.disc([0, y, 0], insideAt(y), water(liquidLook(liquid).color), BARREL_SIDES)
  }
  const whole = group(made.mesh())
  if (composting) {
    whole.add(new PaintedModel().disc([0, 0.68, 0], insideAt(0.68), compost, BARREL_SIDES).mesh())
    whole.add(part(lump(), PALETTE.leafDark, [0.1, 0.69, -0.05], [0.12, 0.08, 0.12]))
    for (const [fx, fy, fz] of [
      [0.12, 0.97, 0.05],
      [-0.1, 1.07, -0.08],
      [0.02, 1.17, 0.12],
    ])
      whole.add(part(ball(), 0x1c1a16, [fx, fy, fz], [0.035, 0.035, 0.035]))
  }
  return whole
}

// ---- the straw mat

const MAT_CORDS = [4, 11]
const matTop = fitted(12, 16, (on) => {
  const { straw, bark } = RAMPS
  for (let x = 0; x < 12; x++) {
    // (The straw's ends, ragged at its head and its foot.)
    const [head, foot] = [Math.floor(tiledChance(x, 1, 1241) * 2.6), Math.floor(tiledChance(x, 2, 1241) * 2.6)]
    let y = head
    while (y < 16 - foot) {
      const run = 2 + Math.floor(tiledChance(x, y, 1242) * 5)
      const pick = tiledChance(x, y, 1243)
      for (const end = Math.min(16 - foot, y + run); y < end; y++) {
        const side = x === 0 ? 1 : x === 11 ? -1 : 0
        on.set(x, y, tone(straw, 4 + (pick > 0.66 ? 1 : pick < 0.36 ? -1 : 0) + (x % 4 === 3 ? -1 : 0) + side))
      }
    }
  }
  // The cords that bind it, twisted, pinching it in.
  for (const y of MAT_CORDS) {
    for (let x = 0; x < 12; x++) {
      on.set(x, y - 1, tone(straw, 3))
      on.set(x, y, tone(bark, x % 3 === 0 ? 5 : 3))
      on.set(x, y + 1, tone(straw, 6))
    }
  }
})
const matEnds = fitted(12, 2, (on) => {
  for (let x = 0; x < 12; x++)
    for (let y = 0; y < 2; y++) if (y === 0 || tiledChance(x, 5, 1244) > 0.3) on.set(x, y, tone(RAMPS.straw, 3 - y + (tiledChance(x, y, 1245) > 0.6 ? 1 : 0)))
})
// A straw mat, after its icon (icons/buildings/furniture/straw-mat.png): a pad of golden straw lying along z, bound
// across with two twisted cords, its straws' ends ragged at the head and the foot.
export function strawMat(): THREE.Group {
  const top = 0.085
  const [half, long] = [6 * PX, 8 * PX]
  const made = new PaintedModel()
  made.quad(
    [
      [-half, top, -long],
      [half, top, -long],
      [half, top, long],
      [-half, top, long],
    ],
    12,
    16,
    matTop,
  )
  made.quad(
    [
      [-half, top, long - PX],
      [half, top, long - PX],
      [half, 0, long],
      [-half, 0, long],
    ],
    12,
    2,
    matEnds,
  )
  made.box([0, top / 2 - 0.005, 0], [12 * PX, top - 0.01, 13 * PX], { ...OAK, tint: 0xe0b050 }, { edges: false })
  for (const y of MAT_CORDS) made.box([0, top / 2, (y + 0.5 - 8) * PX], [12.6 * PX, top + 0.01, 0.9 * PX], { ...ROPE, tint: 0x9a7a5c }, { edges: false })
  return group(made.mesh())
}

// ---- the bee box

// (Golden, a dark brown between its boards, as its icon is: icons/buildings/beebox.png.)
const GOLDEN = RAMPS.golden
const BEE_BOX_WIDE = 13
const BEE_BOX_DEEP = 11
// The side of one of its boxes, a board golden and the next darker; and what is cut in its front: a hold for a hand, or
// along its foot the way in. (`shaded`: its top row, in the shade of the lid.)
const beeBoxSide = (wide: number, high: number, salt: number, shaded: boolean, cut?: readonly [x: number, y: number, wide: number, high: number]): Fill =>
  fitted(wide, high, (on) => {
    const board = high >> 1
    plank(on, 0, 0, wide, board, GOLDEN, salt, { base: 5 })
    plank(on, 0, board, wide, high - board, GOLDEN, salt + 1, { base: 3 })
    if (shaded) on.fill(0, 0, wide, 1, tone(GOLDEN, 1))
    if (cut) on.fill(...cut, tone(RAMPS.char, 1))
  })
const boxSides = (high: number, salt: number, shaded: boolean, cut: readonly [number, number, number, number]): BoxFaces => {
  const [front, side] = [beeBoxSide(BEE_BOX_WIDE, high, salt, shaded, cut), beeBoxSide(BEE_BOX_DEEP, high, salt + 2, shaded)]
  return { south: front, north: front, east: side, west: side }
}
const BROOD = boxSides(5, 1701, false, [3, 3, 7, 2])
const SUPER = boxSides(4, 1705, true, [5, 2, 3, 1])
const SEAM: Fill = { show: painting(4, 4, (on) => on.fill(0, 0, 4, 4, tone(GOLDEN, 1))) }
// Its lid: broad boards, brightest of all, a hole in the middle for the smoke.
const LID_WIDE = 15
const LID_DEEP = 13
const beeBoxLid = fitted(LID_WIDE - 2, LID_DEEP - 2, (on) => {
  for (const [k, y] of [0, 4, 7].entries()) plank(on, 0, y, LID_WIDE - 2, k === 1 ? 3 : 4, GOLDEN, 1711 + k, { base: 5 })
  for (const y of [3, 7]) on.fill(0, y, LID_WIDE - 2, 1, tone(GOLDEN, 2))
  on.fill(5, 4, 3, 2, tone(RAMPS.char, 1))
  on.fill(5, 6, 3, 1, tone(GOLDEN, 7))
})
const LID_EDGE: Fill = fitted(LID_WIDE, 3, (on) => plank(on, 0, 0, LID_WIDE, 3, GOLDEN, 1715, { base: 3 }))
const LID_RIM: Fill = { show: painting(16, 16, (on) => plank(on, 0, 0, 16, 16, GOLDEN, 1716, { base: 3, lit: [false, false] })) }
// A beekeeper's box: two golden wooden boxes, one on the other, under a thick wooden lid that overhangs them, a panel
// standing up on it; on a floor that sticks out in front for the bees to land on, below the way in, over two feet.
export function beeBox(): THREE.Group {
  const [wide, deep] = [BEE_BOX_WIDE * PX, BEE_BOX_DEEP * PX]
  const made = new PaintedModel()
  for (const x of [-4.5, 4.5]) made.box([x * PX, 0.5 * PX, 0], [2 * PX, PX, 10 * PX], BARK)
  made
    .box([0, 1.5 * PX, 0.5 * PX], [14 * PX, PX, 13 * PX], OAK)
    .box([0, 4.5 * PX, 0], [wide, 5 * PX, deep], BROOD, { edges: false })
    .box([0, 7.25 * PX, 0], [wide - PX, 0.5 * PX, deep - PX], SEAM, { edges: false })
    .box([0, 9.5 * PX, 0], [wide, 4 * PX, deep], SUPER, { edges: false })
    .box([0, 12.5 * PX, 0], [LID_WIDE * PX, 3 * PX, LID_DEEP * PX], { top: LID_RIM, south: LID_EDGE, north: LID_EDGE, east: LID_EDGE, west: LID_EDGE })
    .box([0, 14.4 * PX, 0], [(LID_WIDE - 2) * PX, 0.8 * PX, (LID_DEEP - 2) * PX], {
      top: beeBoxLid,
      south: LID_RIM,
      north: LID_RIM,
      east: LID_RIM,
      west: LID_RIM,
    })
  return group(made.mesh())
}
