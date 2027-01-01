import * as THREE from 'three'
import { tiledChance } from '@factory/shared'
import { mottled, plank, tone, type Canvas } from './brushes.ts'
import { PIXELS_PER_TILE_3D as TILE } from './ground-textures.ts'
import { isPainted, painting, PaintedModel, type BoxFaces, type Fill } from './painted.ts'
import { greys } from './stuffs.ts'
import { box, type Piece } from './models/parts.ts'

// Painting over a model built of plain coloured parts (see parts.ts), so it looks as what is painted by hand does (see
// painted.ts): each part gets the grain of wood, the sheen of metal or the blotches of stone, by its colour and its
// surface, in the ground's size of pixel and in its own colour; and a box's edges are lit and shaded. Parts that are
// named (what the view moves) stay parts, each with its own painted over; what glows, is see-through or has a picture
// is left as it is.

const picture = (width: number, height: number, draw: (on: Canvas) => void): Fill => ({ show: painting(width, height, draw) })
// All in greys, to be tinted.
const GRAIN = picture(64, 16, (on) => {
  for (let row = 0; row < 4; row++) plank(on, 0, row * 4, 64, 4, greys, 1401 + row, { base: 4, lit: [false, false] })
})
const ROUGH = picture(32, 32, (on) => {
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) on.set(x, y, tone(greys, 4 + mottled(x * 2 + 61, y * 2) - (tiledChance(x >> 1, y, 1405) > 0.95 ? 1 : 0)))
})
// Beaten metal: streaks of light slanting across it.
const SHEEN = picture(32, 32, (on) => {
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const across = (x + y) % 16
      const glint = across < 2 ? 2 : across === 3 ? 1 : across > 10 && across < 13 ? -1 : 0
      on.set(x, y, tone(greys, 4 + (tiledChance(x >> 2, y, 1406) > 0.25 ? glint : 0) + Math.min(0, mottled(x * 2, y * 2 + 40))))
    }
  }
})
// What a middling grey of theirs is multiplied by to come out as itself (see `greys`).
export const TO_GREY = 1 / 0.62
const GOLDEN = new THREE.Color(0xc98a3c)

const hsl = { h: 0, s: 0, l: 0 }
function stuffOf(material: THREE.MeshStandardMaterial): Fill {
  if (material.metalness > 0) return SHEEN
  material.color.getHSL(hsl)
  // (Browns: wood.)
  return hsl.h > 0.03 && hsl.h < 0.12 && hsl.s > 0.18 ? GRAIN : ROUGH
}

const paintable = (mesh: THREE.Mesh): mesh is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> => {
  const { material } = mesh
  return (
    material instanceof THREE.MeshStandardMaterial &&
    !isPainted(material) &&
    !material.map &&
    !material.transparent &&
    !material.vertexColors &&
    material.emissive.getHex() === 0
  )
}

// What parts are made of, where their colour alone does not say it (see `stuffOf`): by a part's colour, a stuff in
// greys, to be tinted that colour (see `greys`).
export type Stuffs = ReadonlyMap<number, Fill>
const NO_STUFFS: Stuffs = new Map()

// (`fine`: how many of its pixels there are to one of the ground's: see Fill.)
// `edged`: whether the edges of its boxes are lit and shaded.
export function paintOver<T extends THREE.Object3D>(model: T, fine = 1, stuffs = NO_STUFFS, edged = true): T {
  model.updateMatrixWorld(true)
  paintUnder(model, fine, stuffs, edged)
  return model
}
// An animal or a monster: soft all over, with no lines round its parts.
export const paintCreature = <T extends THREE.Object3D>(model: T, fine = 2, stuffs = NO_STUFFS): T => paintOver(model, fine, stuffs, false)

// A box with pictures of its own on some of its faces (an animal's face), the rest of them painted over as any other's.
export function pictured(box: THREE.Mesh, faces: BoxFaces): THREE.Mesh {
  box.userData.faces = faces
  return box
}
// A head, facing +x: what is drawn on its front, on both of its sides (as its right one, towards +z, is seen) and on top.
export function headed(box: THREE.Mesh, { front, side, top }: { front?: Fill; side?: Fill; top?: Fill }): THREE.Mesh {
  return pictured(box, { ...(front && { east: front }), ...(side && { south: side, north: { ...side, mirror: true } }), ...(top && { top }) })
}

// Something painted already, as a part of a model that is painted over (see rounds.ts).
export function paintedPart(model: PaintedModel): THREE.Object3D {
  const made = new THREE.Object3D()
  made.userData.painted = model
  return made
}

const place = new THREE.Matrix4()
const own = new THREE.Matrix4()
const [at, size] = [new THREE.Vector3(), new THREE.Vector3()]
const facing = new THREE.Quaternion()
function paintUnder(root: THREE.Object3D, fine: number, stuffs: Stuffs, edged: boolean): void {
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const parts: Array<THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>> = []
  const painted: THREE.Object3D[] = []
  const visit = (object: THREE.Object3D): void => {
    for (const child of object.children) {
      if (child.name !== '') paintUnder(child, fine, stuffs, edged)
      else {
        if (child.userData.painted) painted.push(child)
        if (child instanceof THREE.Mesh && paintable(child)) parts.push(child)
        visit(child)
      }
    }
  }
  visit(root)
  if (parts.length + painted.length === 0) return
  const made = new PaintedModel()
  let count = 0
  for (const part of parts) {
    const { material, geometry } = part
    const tint = new THREE.Color().copy(material.color)
    // (Bronze, painted, no longer has the shine that made it golden.)
    if (material.metalness > 0 && tint.getHSL(hsl).s > 0.3) tint.lerp(GOLDEN, 0.35)
    const fill: Fill = { ...(stuffs.get(material.color.getHex()) ?? stuffOf(material)), fine, tint: tint.multiplyScalar(TO_GREY) }
    place.multiplyMatrices(toRoot, part.matrixWorld)
    // (A part of many pieces, merged, is painted piece by piece.)
    const pieces = geometry.userData.pieces as readonly Piece[] | undefined
    if (pieces) {
      const turning = new THREE.Object3D()
      for (const piece of pieces) {
        turning.position.set(...piece.at)
        turning.rotation.set(...(piece.turn ?? [0, 0, 0]))
        if (piece.facing) turning.lookAt(turning.position.clone().add(piece.facing))
        turning.scale.set(...(piece.scale ?? [1, 1, 1]))
        turning.updateMatrix()
        paintPart(made, piece.shape, own.multiplyMatrices(place, turning.matrix), fill, count++, false, edged)
      }
    } else paintPart(made, geometry, place, fill, count++, material.side === THREE.DoubleSide, edged, part.userData.faces as BoxFaces | undefined)
    part.removeFromParent()
  }
  for (const part of painted) {
    made.with(part.userData.painted as PaintedModel, place.multiplyMatrices(toRoot, part.matrixWorld))
    part.removeFromParent()
  }
  const { castShadow, receiveShadow } = parts[0] ?? { castShadow: true, receiveShadow: true }
  const mesh = made.mesh()
  Object.assign(mesh, { castShadow, receiveShadow })
  root.add(mesh)
}

function paintPart(
  made: PaintedModel,
  shape: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  fill: Fill,
  count: number,
  bothSides: boolean,
  edged: boolean,
  faces?: BoxFaces,
): void {
  matrix.decompose(at, facing, size)
  const [x, y, z] = [size.x * TILE, size.y * TILE, size.z * TILE]
  const from = [(count * 13) % 64, (count * 4) % 16] as const
  const middle = [at.x, at.y, at.z] as const
  if (shape === box()) {
    const each = { ...fill, from }
    if (faces) {
      const every = { top: each, south: each, north: each, east: each, west: each, ...faces }
      made.box(middle, [Math.abs(size.x), Math.abs(size.y), Math.abs(size.z)], every, { facing, edges: false })
      return
    }
    // (What hangs, as fur does, hangs down whichever way the box is long.)
    const grain = fill.hangs || (x >= y && x >= z) ? 'x' : y >= z ? 'y' : 'z'
    made.box(middle, [Math.abs(size.x), Math.abs(size.y), Math.abs(size.z)], each, { facing, grain, edges: edged && 'fitting' })
    return
  }
  const round = shape instanceof THREE.CylinderGeometry && shape.parameters.radiusTop === shape.parameters.radiusBottom
  made.shape(shape, middle, [size.x, size.y, size.z], { ...fill, from }, { facing, round, bothSides })
}
