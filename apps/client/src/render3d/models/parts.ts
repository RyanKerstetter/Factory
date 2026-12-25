import * as THREE from 'three'
import { hashInts } from '@factory/shared'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// What every model is built of: the palette, the shared materials and shapes (made once, shared by every copy), and
// the kits a few kinds of model share: models of many small parts merged into one mesh, metal (bronze and copper), and
// smooth polished wood (furniture). See models.ts.

export const PALETTE = {
  bark: 0x6b4a2c,
  barkDark: 0x4a3220,
  wood: 0x9c7448,
  woodLight: 0xc49562,
  leaf: 0x3f7a35,
  leafDark: 0x2c5a2a,
  leafLight: 0x5a9a44,
  grass: 0x6aa84f,
  berry: 0xc8324f,
  stone: 0x8d8f94,
  stoneDark: 0x6c6f75,
  soil: 0x4a3220,
  soilDark: 0x3a2616,
  straw: 0xd8c27a,
  // A feed trough's boards, its pale rim, its dark inside and legs, and the food in it.
  trough: 0xa7773f,
  troughRim: 0xe2b46e,
  // The trim along the top of a wooden wall.
  wallTrim: 0x7a5432,
  troughInside: 0x3a2414,
  troughDark: 0x5a3a20,
  feed: 0xc9a84e,
  feedLight: 0xe0c46a,
  wheat: 0xd9b94a,
  sprout: 0x6fbf4a,
  hide: 0xa87a4f,
  fur: 0x7a5233,
  furLight: 0x9a7048,
  skin: 0xd8a27a,
  hair: 0x3a2616,
  cowWhite: 0xece8df,
  cowPatch: 0x3a2e28,
  horn: 0xe8dcc0,
  pink: 0xe0a0a0,
  chicken: 0xf3efe6,
  deer: 0x9a6a40,
  deerBelly: 0xd9c4a0,
  antler: 0xd8c8a4,
  wolf: 0x7d828c,
  wolfLight: 0x9ea2aa,
  wolfBlack: 0x34373d,
  bull: 0x5a3a28,
  bullDark: 0x3a2418,
  ring: 0xd8c070,
  hen: 0xb07a48,
  rooster: 0xc0662a,
  roosterTail: 0x23262e,
  roosterTailGreen: 0x2f5a3a,
  deerDark: 0x6e4a2c,
  wolfDark: 0x4f535b,
  wolfPale: 0xc9ccd2,
  nose: 0x22201e,
  ice: 0xcfeaff,
  iceDeep: 0x8cc4ef,
  robe: 0x22314e,
  robeDark: 0x161f33,
  iron: 0x4a4c52,
  brass: 0xc9a24a,
  bag: 0x6a7a4a,
  bagDark: 0x4f5a35,
  bagLight: 0x8a9a62,
  pillow: 0xd8cfb4,
  bone: 0xe6dfc8,
  boneDark: 0xb8ae92,
  eye: 0xff4a2a,
  rust: 0x8a5a3a,
  ash: 0x3a3632,
  char: 0x1e1b18,
  void: 0x0b0a09,
  comb: 0xd9264a,
  beak: 0xe8a23a,
  flame: 0xff8a2a,
  flameCore: 0xffe08a,
  rope: 0xb9a26a,
  water: 0x3a78b8,
}

const doubleSided = new Map<number, THREE.MeshStandardMaterial>()
// The same, seen from both sides (the inside of an open barrel).
export function bothSides(color: number): THREE.MeshStandardMaterial {
  let made = doubleSided.get(color)
  if (!made) {
    made = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide })
    doubleSided.set(color, made)
  }
  return made
}

const materials = new Map<number, THREE.MeshStandardMaterial>()
export function material(color: number): THREE.MeshStandardMaterial {
  let made = materials.get(color)
  if (!made) {
    made = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95, metalness: 0 })
    materials.set(color, made)
  }
  return made
}

const glowingMaterials = new Map<number, THREE.MeshBasicMaterial>()
// A colour that is not lit, but glows as it is (embers, flames, eyes), shared by everything that colour. (One that
// changes as it is drawn, fading or flashing, has its own.)
export function glowing(color: number): THREE.MeshBasicMaterial {
  let made = glowingMaterials.get(color)
  if (!made) {
    made = new THREE.MeshBasicMaterial({ color })
    glowingMaterials.set(color, made)
  }
  return made
}

const shinyMaterials = new Map<number, THREE.MeshStandardMaterial>()
// The same, smooth and a little glossy (flint, catching the light).
export function shiny(color: number): THREE.MeshStandardMaterial {
  let made = shinyMaterials.get(color)
  if (!made) {
    made = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.3, metalness: 0.15 })
    shinyMaterials.set(color, made)
  }
  return made
}

const geometries = new Map<string, THREE.BufferGeometry>()
export function geometry(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let made = geometries.get(key)
  if (!made) {
    made = make()
    geometries.set(key, made)
  }
  return made
}

// A mesh of a shared shape and colour, placed (and scaled, and turned) in its model.
export function part(
  shape: THREE.BufferGeometry,
  color: number,
  at: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
  turn: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const mesh = new THREE.Mesh(shape, material(color))
  mesh.position.set(...at)
  mesh.scale.set(...scale)
  mesh.rotation.set(...turn)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export const box = (): THREE.BufferGeometry => geometry('box', () => new THREE.BoxGeometry(1, 1, 1))
export const cylinder = (sides = 7): THREE.BufferGeometry => geometry(`cyl${sides}`, () => new THREE.CylinderGeometry(0.5, 0.5, 1, sides))
export const cone = (sides = 5): THREE.BufferGeometry => geometry(`cone${sides}`, () => new THREE.ConeGeometry(0.5, 1, sides))
export const blob = (): THREE.BufferGeometry => geometry('blob', () => new THREE.IcosahedronGeometry(0.5, 0))
export const lump = (): THREE.BufferGeometry => geometry('lump', () => new THREE.DodecahedronGeometry(0.5, 0))
export const ball = (): THREE.BufferGeometry => geometry('ball', () => new THREE.SphereGeometry(0.5, 8, 6))
export const capsule = (): THREE.BufferGeometry => geometry('capsule', () => new THREE.CapsuleGeometry(0.5, 0.5, 4, 10).scale(1, 0.667, 1))
export const roundBall = (): THREE.BufferGeometry => geometry('roundBall', () => new THREE.SphereGeometry(0.5, 16, 12))

// A number from 0 to 1 for a tile and a salt, so each tree and rock is a little different, and the same every time.
export const vary = (x: number, y: number, salt: number): number => (hashInts(x, y, salt) % 1000) / 1000

export function group(...children: THREE.Object3D[]): THREE.Group {
  const made = new THREE.Group()
  if (children.length > 0) made.add(...children)
  return made
}

// A group to turn about `at`, holding `children` placed where they would be without it (in its parent's terms): they
// are moved to be relative to it.
export function pivot(at: [number, number, number], ...children: THREE.Object3D[]): THREE.Group {
  const made = group(...children)
  made.position.set(...at)
  for (const child of children) child.position.sub(made.position)
  return made
}

// A stick (a cylinder) from one point to another.
export function stick(color: number, from: [number, number, number], to: [number, number, number], thick: number, sides = 5): THREE.Mesh {
  const start = new THREE.Vector3(...from)
  const end = new THREE.Vector3(...to)
  const along = end.clone().sub(start)
  const mesh = part(cylinder(sides), color, [0, 0, 0], [thick, along.length(), thick])
  mesh.position.copy(start.clone().add(end).multiplyScalar(0.5))
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize())
  return mesh
}

// ---- models of many small parts, merged
// A model of many small parts (the bricks of a kiln, the staves of a tub) is built once and kept as one merged
// geometry for each colour, so it costs a few draw calls however many parts it has. `make` lists the parts: a shape, a
// colour, where it goes, and its size and turn (or, with `facing`, which way its +z looks, its +y kept up).
export type Piece = {
  shape: THREE.BufferGeometry
  color: number
  at: [number, number, number]
  scale?: [number, number, number]
  turn?: [number, number, number]
  facing?: THREE.Vector3
}
const mergedModels = new Map<string, ReadonlyArray<readonly [number, THREE.BufferGeometry]>>()
export function merged(key: string, make: () => Piece[]): THREE.Mesh[] {
  let made = mergedModels.get(key)
  if (!made) {
    const byColor = new Map<number, THREE.BufferGeometry[]>()
    const placer = new THREE.Object3D()
    for (const piece of make()) {
      placer.position.set(...piece.at)
      placer.rotation.set(...(piece.turn ?? [0, 0, 0]))
      if (piece.facing) placer.lookAt(placer.position.clone().add(piece.facing))
      placer.scale.set(...(piece.scale ?? [1, 1, 1]))
      placer.updateMatrix()
      const shape = piece.shape.index ? piece.shape.toNonIndexed() : piece.shape.clone()
      shape.applyMatrix4(placer.matrix)
      const list = byColor.get(piece.color) ?? []
      list.push(shape)
      byColor.set(piece.color, list)
    }
    made = [...byColor].map(([color, list]) => [color, mergeGeometries(list) ?? new THREE.BufferGeometry()] as const)
    mergedModels.set(key, made)
  }
  return made.map(([color, shape]) => {
    const mesh = new THREE.Mesh(shape, material(color))
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  })
}

// A radius along a profile (pairs of radius and height, bottom to top) at a height, and how fast it changes there.
export function profileAt(profile: ReadonlyArray<readonly [number, number]>, y: number): { r: number; slope: number } {
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i]
    const [r1, y1] = profile[i + 1]
    if (y >= y0 && y <= y1 && y1 > y0) return { r: r0 + ((r1 - r0) * (y - y0)) / (y1 - y0), slope: (r1 - r0) / (y1 - y0) }
  }
  const last = y < profile[0][1] ? profile[0] : profile[profile.length - 1]
  return { r: last[0], slope: 0 }
}
// Which way the surface of a turned shape faces at an angle round it, from its slope there.
export function outward(angle: number, slope: number): THREE.Vector3 {
  return new THREE.Vector3(Math.cos(angle), -slope, Math.sin(angle)).normalize()
}
// A number from 0 to 1 for a part of a model, the same every time.
export const shade = (i: number, salt: number): number => (hashInts(i, salt, 91) % 1000) / 1000

// ---- metal: bronze and copper, in their icons' palettes (res/icons/materials/metals/metals.json), smooth and catching
// the light a little.
export const BRONZE = { light: 0xf6c99e, bright: 0xf7b279, main: 0xc36648, dark: 0x9a402d, deep: 0x5d2422, shadow: 0x3c171b }
export const COPPER = { light: 0xf19f6d, main: 0xc96f3e, dark: 0x943a2a, deep: 0x6e2121 }

// A part in metal: as `part`, smooth and a little glossy.
export function metalPart(
  shape: THREE.BufferGeometry,
  color: number,
  at: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
  turn: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const mesh = part(shape, color, at, scale, turn)
  mesh.material = shiny(color)
  return mesh
}

// A shape (made pointing up, +y) turned to point along `along`, at a point.
export function pointing(
  shape: THREE.BufferGeometry,
  color: number,
  at: [number, number, number],
  along: [number, number, number],
  scale: [number, number, number],
  metal = true,
): THREE.Mesh {
  const mesh = metal ? metalPart(shape, color, at, scale) : part(shape, color, at, scale)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...along).normalize())
  return mesh
}

// ---- furniture: smooth, polished wood (not the flat facets of everything else), tops in one piece with softly rounded
// edges and a moulding under them, turned legs with bulbs and rings, and the ornament of their icons.
// The same browns as the walls' boards and the wooden floor (PALETTE.wood and its shades), not brighter or redder.
export const FURNITURE = {
  top: 0x8c6a45,
  edge: 0x563c22,
  leg: 0x5c4026,
  ring: 0x7a5a38,
  dark: 0x3a2818,
}
const smoothMaterials = new Map<number, THREE.MeshStandardMaterial>()
function smooth(color: number): THREE.MeshStandardMaterial {
  let made = smoothMaterials.get(color)
  if (!made) {
    made = new THREE.MeshStandardMaterial({ color, flatShading: false, roughness: 0.8, metalness: 0 })
    smoothMaterials.set(color, made)
  }
  return made
}
// A part of a piece of furniture, in its smooth wood.
export function wood(
  shape: THREE.BufferGeometry,
  color: number,
  at: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
  turn: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const mesh = part(shape, color, at, scale, turn)
  mesh.material = smooth(color)
  return mesh
}
// A slab with softly rounded edges, of a size (cached by it).
export function roundedSlab(width: number, height: number, depth: number, radius: number): THREE.BufferGeometry {
  return geometry(`slab${width}|${height}|${depth}|${radius}`, () => new RoundedBoxGeometry(width, height, depth, 3, radius))
}
// A turned shape, from its profile (pairs of radius and height, bottom to top), round its upright.
export function turned(key: string, profile: ReadonlyArray<readonly [number, number]>): THREE.BufferGeometry {
  return geometry(
    `turned${key}`,
    () =>
      new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)),
        14,
      ),
  )
}

// A part of something soft (a mattress, a pillow, a mat of straw): smooth, as the furniture's wood is.
export function soft(shape: THREE.BufferGeometry, color: number, at: [number, number, number], scale: [number, number, number] = [1, 1, 1]): THREE.Mesh {
  const mesh = part(shape, color, at, scale)
  mesh.material = smooth(color)
  return mesh
}

// The pyramid in the desert (see pyramidSite in terrain.ts), standing on the 3 by 3 tiles round its middle (the
// model's middle): courses of sandstone stepping in as they rise, PYRAMID_COURSES of them, each a little different in
// shade, up to a gilded capstone; and in the middle of its south side (towards the camera), its doorway: an opening a
// tile wide cut into the lowest courses, between two pillars under a lintel, its back dark, steps going down into it.
export const SANDSTONE = { main: 0xd2b47a, light: 0xdcc08a, dark: 0xa98a55, deep: 0x7a6038 }
