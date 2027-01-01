import * as THREE from 'three'
import { PIXELS_PER_TILE_3D as TILE } from '../ground-textures.ts'
import { PaintedModel, type Fill } from '../painted.ts'
import { IRON_BAND, LOG_END, OAK, BARK, ROPE } from '../stuffs.ts'
import { group } from './parts.ts'

// Fences and gates: rough posts and rails, painted as what else is built is, in the ground's size of pixel.
const PX = 1 / TILE
type Vector = [number, number, number]

// A post: bark all round, its top cut to a pale end.
function post(made: PaintedModel, [x, , z]: Vector, high: number, thick: number): void {
  made.box([x, high / 2, z], [thick * PX, high, thick * PX], BARK, { grain: 'y', ends: { ...LOG_END, tint: 0xd0b898 } })
}

// A fence: a post, with two rails to each side it joins (`mask`: north 1, east 2, south 4, west 8), each let into it;
// with something tied to it (`tied`), a rope wound round the post near its top, its end hanging down.
const RAILS = [0.28, 0.56] as const
export function fence(mask: number, tied = false): THREE.Group {
  const made = new PaintedModel()
  post(made, [0, 0, 0], 0.76, 3.2)
  for (const [side, dx, dz] of [
    [1, 0, -1],
    [2, 1, 0],
    [4, 0, 1],
    [8, -1, 0],
  ] as const) {
    if (!(mask & side)) continue
    // (Out to the tile's edge, where the next one's meet them.)
    for (const [k, y] of RAILS.entries()) {
      const rail: Fill = { ...OAK, from: [side * 5 + k * 13, k * 4], tint: k ? 0xffffff : 0xe2d8ce }
      made.box([dx * 0.25, y, dz * 0.25], [dx ? 0.5 : 1.5 * PX, 0.1, dz ? 0.5 : 1.5 * PX], rail, {
        grain: dx ? 'x' : 'z',
        edges: dx ? [false, true, false, true] : [true, false, true, false],
      })
    }
  }
  if (tied) {
    made.box([0, 0.66, 0], [3.9 * PX, 0.12, 3.9 * PX], ROPE)
    made.box([1.2 * PX, 0.52, 2.1 * PX], [0.9 * PX, 0.2, 0.7 * PX], ROPE, { turn: [0, 0, 0.15] })
  }
  return group(made.mesh())
}

// A gate: a post at each end of its tile, and a leaf of three rails and a brace across them, hung from one on iron
// hinges, across x (`across`) or z, shut or swung open.
export function gate(across: boolean, open: boolean): THREE.Group {
  const posts = new PaintedModel()
  const along = (d: number): Vector => (across ? [d, 0, 0] : [0, 0, d])
  for (const end of [-0.44, 0.44]) post(posts, along(end), 0.8, 2.4)
  const leaf = new PaintedModel()
  const long = 0.78
  for (const [k, y] of [0.22, 0.42, 0.62].entries()) leaf.box([long / 2 + 0.03, y, 0], [long, 0.09, PX], { ...OAK, from: [k * 9, k * 4] }, { ends: LOG_END })
  leaf.box([long / 2 + 0.03, 0.42, 0], [0.09, 0.62, 1.5 * PX], { ...BARK, from: [3, 7] }, { grain: 'y', turn: [0, 0, 0.95] })
  leaf.box([long - 0.01, 0.42, 0], [0.09, 0.54, 1.5 * PX], BARK, { grain: 'y' })
  for (const y of [0.22, 0.62]) leaf.box([0.09, y, 0], [0.18, 0.06, 1.7 * PX], IRON_BAND)
  const hung = leaf.mesh()
  hung.position.set(...along(-0.42))
  hung.rotation.y = (across ? 0 : -Math.PI / 2) + (open ? -Math.PI / 2 : 0)
  return group(posts.mesh(), hung)
}
