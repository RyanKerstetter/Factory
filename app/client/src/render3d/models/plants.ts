import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PlotSoil } from '../frame.ts'
import { ball, blob, box, cone, cylinder, geometry, group, lump, merged, PALETTE, part, type Piece, shade, shiny, stick, vary } from './parts.ts'

// What grows (trees, bushes, grass, saplings, crops and the farmland they grow in, the desert's and the meadow's
// plants), and what lies about on the ground (rocks, clay, ore, sand, loose items, the wild beehive).

// A tree: a trunk, a little leaning, under three blobs of leaves, dark to light, each tree a little different. Drawn
// TREE_SIZE times as big as it was made (its canopy well over its tile's edges; only its trunk stands in the way).
const TREE_SIZE = 1.4
export function tree(x: number, y: number): THREE.Group {
  const lean = (vary(x, y, 1) - 0.5) * 0.15
  const tall = 0.9 + vary(x, y, 2) * 0.35
  const made = group(
    part(cylinder(6), PALETTE.bark, [0, 0.5 * tall, 0], [0.24, tall, 0.24], [lean, 0, lean / 2]),
    part(blob(), PALETTE.leafDark, [0, 1.15 * tall, 0], [1.35, 1, 1.35], [0, vary(x, y, 3) * 3, 0]),
    part(blob(), PALETTE.leaf, [0.12, 1.5 * tall, -0.08], [1.05, 0.85, 1.05], [0, vary(x, y, 4) * 3, 0]),
    part(blob(), PALETTE.leafLight, [-0.1, 1.8 * tall, 0.1], [0.65, 0.6, 0.65]),
  )
  // (Scaled inside, not the whole: the view sets a building's own scale as it is taken away.)
  made.scale.setScalar(TREE_SIZE)
  return group(made)
}

// ---- foliage cards
//
// A berry bush (and a sprout growing into one) is made of foliage cards: flat planes crossing through its middle, each
// painted with a picture of leaves with gaps between them where it is see-through, so the cards behind show through
// the gaps and the bush has texture and depth. The pictures are pixel art, painted once here (the same every time) and
// shared; anything see-through is cut away (alphaTest), so they sort and cast their leafy shadows like anything solid.

type FoliageLook = 'leaves' | 'berries' | 'unripe' | 'young'
type FoliageShape = 'dome' | 'round'
const FOLIAGE_W = 48
const FOLIAGE_H = 40

// A little random number maker, seeded, so the pictures come out the same every time.
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const foliageMaterials = new Map<string, THREE.MeshStandardMaterial>()
// A foliage card's material: its picture of leaves (and berries: red and ripe, or small and green), in the outline of a
// bush seen from the side (`dome`, flat along the bottom) or from above (`round`).
function foliageMaterial(look: FoliageLook, shape: FoliageShape): THREE.MeshStandardMaterial {
  const key = `${look}|${shape}`
  let made = foliageMaterials.get(key)
  if (made) return made
  const width = FOLIAGE_W
  const height = shape === 'round' ? FOLIAGE_W : FOLIAGE_H
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')!
  const random = seeded(look.length * 977 + (shape === 'round' ? 31 : 7))
  // Inside the outline: a half-ellipse standing on the bottom edge, or an ellipse filling the square, a little ragged.
  const inside = (x: number, y: number): number => {
    const dx = (x - width / 2) / (width / 2)
    const dy = shape === 'round' ? (y - height / 2) / (height / 2) : (height - y) / height
    return 1 - Math.hypot(dx, dy)
  }
  const shades = look === 'young' ? ['#4f8a34', '#6fbf4a', '#86cf5a', '#5aa23e', '#3f7a2c'] : ['#1f4220', '#2c5a2a', '#3f7a35', '#4b8a3a', '#5a9a44', '#6aac4c']
  // Leaves: small pointed ovals, many of them, darker deep in and at the bottom, lighter towards the top and the edge,
  // with gaps left between the clumps.
  const leaves = look === 'young' ? 150 : 260
  for (let n = 0; n < leaves; n++) {
    const x = random() * width
    const y = random() * height
    const depth = inside(x, y)
    if (depth < 0.04 + random() * 0.08) continue
    // Fewer leaves in some patches, so there are holes to see through.
    if (Math.sin(x * 0.45 + y * 0.2) * Math.cos(y * 0.5 - x * 0.15) > 0.55 && random() < 0.85) continue
    const light = Math.min(shades.length - 1, Math.max(0, Math.floor((1 - y / height) * 2.2 + (1 - depth) * 2 + random() * 2.2)))
    g.fillStyle = shades[light]
    const angle = random() * Math.PI
    const long = 2 + random() * 1.6
    g.beginPath()
    g.ellipse(Math.round(x), Math.round(y), long, long * 0.5, angle, 0, Math.PI * 2)
    g.fill()
    // A light vein on some.
    if (random() < 0.3) {
      g.fillStyle = 'rgba(160, 210, 120, 0.7)'
      g.fillRect(Math.round(x), Math.round(y), 1, 1)
    }
  }
  // Berries: clusters of round red ones with a glint, or a few small green ones not yet ripe.
  if (look === 'berries' || look === 'unripe') {
    const clusters = look === 'berries' ? 9 : 5
    for (let c = 0; c < clusters; c++) {
      let x = 0
      let y = 0
      for (let tries = 0; tries < 20; tries++) {
        x = 6 + random() * (width - 12)
        y = 6 + random() * (height - 10)
        if (inside(x, y) > 0.2) break
      }
      const count = look === 'berries' ? 2 + Math.floor(random() * 3) : 1 + Math.floor(random() * 2)
      for (let b = 0; b < count; b++) {
        const bx = Math.round(x + (random() - 0.5) * 5)
        const by = Math.round(y + (random() - 0.5) * 4)
        if (look === 'berries') {
          g.fillStyle = '#8a1a30'
          g.fillRect(bx - 1, by - 1, 3, 3)
          g.fillStyle = '#c8324f'
          g.fillRect(bx - 1, by - 1, 2, 2)
          g.fillStyle = '#ffd0d8'
          g.fillRect(bx - 1, by - 1, 1, 1)
        } else {
          g.fillStyle = '#9ac85a'
          g.fillRect(bx, by, 2, 2)
        }
      }
    }
  }
  // Hard edges only: each pixel is a leaf or a gap.
  const image = g.getImageData(0, 0, width, height)
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] >= 128 ? 255 : 0
  g.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  made = new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95, metalness: 0 })
  foliageMaterials.set(key, made)
  return made
}

// A foliage card standing on the ground through the middle (its foot at y = 0), turned `turn` round, `width` across
// and `height` high; or (`top`) lying over it at `height`, `width` across.
function foliageCard(look: FoliageLook, width: number, height: number, turn: number, top = false): THREE.Mesh {
  const plane = geometry('foliageCard', () => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0))
  const flat = geometry('foliageTop', () => new THREE.PlaneGeometry(1, 1))
  const mesh = new THREE.Mesh(top ? flat : plane, foliageMaterial(look, top ? 'round' : 'dome'))
  if (top) {
    mesh.position.y = height
    mesh.scale.set(width, width, 1)
    mesh.rotation.set(-Math.PI / 2, 0, turn)
  } else {
    mesh.scale.set(width, height, 1)
    mesh.rotation.y = turn
  }
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// A clump of foliage cards: `cards` standing through its middle, evenly turned, and a lid of leaves over the top, round a
// dark heart (so it never looks hollow), `width` across and `height` high. Every other card is `look`, the rest plain
// leaves (or young ones).
function foliageClump(look: FoliageLook, width: number, height: number, cards: number): THREE.Group {
  const plain: FoliageLook = look === 'young' ? 'young' : 'leaves'
  const made = group(part(lump(), look === 'young' ? PALETTE.leaf : PALETTE.leafDark, [0, height * 0.3, 0], [width * 0.32, height * 0.42, width * 0.32]))
  for (let i = 0; i < cards; i++) made.add(foliageCard(i % 2 === 0 ? look : plain, width, height, (i / cards) * Math.PI + 0.3))
  made.add(foliageCard(look, width * 0.8, height * 0.72, 0.5, true))
  return made
}

// A berry bush: a full clump of leafy cards, red berries among the leaves.
export function bush(): THREE.Group {
  return foliageClump('berries', 1.0, 0.72, 4)
}

export function rock(x: number, y: number): THREE.Group {
  const turn = vary(x, y, 5) * Math.PI * 2
  const made = group(part(lump(), PALETTE.stone, [0, 0.22, 0], [0.85, 0.55, 0.75], [0, turn, 0]))
  // Some are a pair: a big stone and a small one beside it.
  if (vary(x, y, 6) > 0.5) made.add(part(lump(), PALETTE.stoneDark, [0.3, 0.12, 0.22], [0.35, 0.28, 0.35], [0, turn * 2, 0]))
  return made
}

export function grass(x: number, y: number): THREE.Group {
  const made = new THREE.Group()
  for (let i = 0; i < 11; i++) {
    const angle = vary(x, y, 10 + i) * Math.PI * 2
    const out = 0.04 + vary(x, y, 20 + i) * 0.26
    const tall = 0.28 + vary(x, y, 30 + i) * 0.3
    const lean = 0.2 + out
    made.add(
      part(
        cone(3),
        i % 3 === 0 ? PALETTE.leafLight : i % 3 === 1 ? PALETTE.grass : PALETTE.leaf,
        [Math.cos(angle) * out, tall / 2, Math.sin(angle) * out],
        [0.11, tall, 0.11],
        [Math.sin(angle) * lean, 0, -Math.cos(angle) * lean],
      ),
    )
  }
  return made
}

// Something stuck in the ground, to be knocked loose: a piece of flint (a broken nodule, turned by its tile), a
// thrown spear standing where it came down (leaning, its point buried), or anything else (a small lump).
export function loose(item: string, x: number, y: number): THREE.Group {
  if (item.endsWith('spear')) {
    const turn = vary(x, y, 43) * Math.PI * 2
    const spear = group(
      part(cylinder(5), PALETTE.wood, [0, 0.55, 0], [0.045, 1.1, 0.045]),
      part(box(), PALETTE.rope, [0, 0.12, 0], [0.06, 0.06, 0.06]),
      part(cylinder(8), PALETTE.soil, [0, 0.01, 0], [0.16, 0.02, 0.16]),
    )
    spear.rotation.set(0.35, turn, 0.2)
    return group(spear)
  }
  if (item === 'flint') {
    // A few pieces of flint on the ground: thin, sharp-edged flakes of dark grey flint (flattened diamonds, like
    // knapped blades) lying on their sides, scattered a little apart, all one flint colour, a little glossy.
    const turn = vary(x, y, 40) * Math.PI * 2
    const facets = geometry('flintFacets', () => new THREE.OctahedronGeometry(0.5, 0))
    const flake = (color: number, at: [number, number, number], scale: [number, number, number], tilt: [number, number, number]): THREE.Mesh => {
      const mesh = part(facets, color, at, scale, tilt)
      mesh.material = shiny(color)
      return mesh
    }
    const made = group(
      flake(0x3a3d46, [0, 0.022, 0], [0.32, 0.045, 0.14], [0.05, 0.3, 0.04]),
      flake(0x31343c, [0.13, 0.028, 0.11], [0.24, 0.04, 0.11], [0.22, 1.5, -0.12]),
      flake(0x444853, [-0.15, 0.018, -0.09], [0.2, 0.035, 0.1], [-0.08, -0.9, 0.1]),
    )
    made.rotation.y = turn
    made.position.set((vary(x, y, 41) - 0.5) * 0.4, 0, (vary(x, y, 42) - 0.5) * 0.4)
    return group(made)
  }
  return group(part(lump(), PALETTE.stoneDark, [0, 0.06, 0], [0.2, 0.12, 0.2]))
}

// How many looks a sapling and a berry sprout go through before they are a tree and a bush (see `growthLook`).
export const GROWTH_LOOKS = 3

// Which of its GROWTH_LOOKS a sapling or sprout shows, from how far it has grown (`grown`, 0 to 1).
export function growthLook(grown: number): number {
  return Math.max(0, Math.min(GROWTH_LOOKS - 1, Math.floor(grown * GROWTH_LOOKS)))
}

// A sapling, at each of its looks on the way to a tree: just planted, a twig with a few leaves; then a thin young trunk
// with a tuft of leaves; then a small tree, two clumps of leaves on a slimmer trunk.
export function sapling(look: number): THREE.Group {
  if (look <= 0) {
    return group(
      part(cylinder(5), PALETTE.bark, [0, 0.09, 0], [0.035, 0.18, 0.035]),
      part(blob(), PALETTE.sprout, [0.03, 0.19, 0], [0.12, 0.08, 0.1], [0, 0.4, 0]),
      part(blob(), PALETTE.leafLight, [-0.03, 0.16, 0.02], [0.1, 0.07, 0.09], [0, 1.4, 0]),
    )
  }
  if (look === 1) {
    return group(
      part(cylinder(5), PALETTE.bark, [0, 0.22, 0], [0.06, 0.44, 0.06]),
      part(blob(), PALETTE.leaf, [0, 0.46, 0], [0.36, 0.3, 0.36]),
      part(blob(), PALETTE.leafLight, [0.04, 0.58, -0.02], [0.24, 0.2, 0.24], [0, 1, 0]),
    )
  }
  return group(
    part(cylinder(6), PALETTE.bark, [0, 0.36, 0], [0.13, 0.72, 0.13]),
    part(blob(), PALETTE.leafDark, [0, 0.78, 0], [0.78, 0.6, 0.78]),
    part(blob(), PALETTE.leaf, [0.06, 1.0, -0.04], [0.6, 0.48, 0.6], [0, 1.3, 0]),
    part(blob(), PALETTE.leafLight, [-0.05, 1.18, 0.05], [0.36, 0.32, 0.36]),
  )
}

// A berry sprout, at each of its looks on the way to a bush: just planted, a tiny seedling of a few young leaves; then a
// small leafy clump; then nearly a bush, with small green berries not yet ripe.
export function sprout(look: number): THREE.Group {
  if (look <= 0) {
    const made = group(part(cylinder(5), PALETTE.leafDark, [0, 0.05, 0], [0.025, 0.1, 0.025]))
    for (const [turn, tilt] of [
      [0, 0.9],
      [2.1, 1.0],
      [4.2, 0.8],
    ] as const) {
      made.add(
        part(
          blob(),
          turn === 0 ? PALETTE.sprout : PALETTE.leafLight,
          [Math.cos(turn) * 0.05, 0.1, Math.sin(turn) * 0.05],
          [0.11, 0.025, 0.06],
          [0, -turn, tilt * 0.4],
        ),
      )
    }
    return made
  }
  if (look === 1) return foliageClump('young', 0.45, 0.32, 3)
  return foliageClump('unripe', 0.72, 0.52, 4)
}

// A crop in farmland, by how far it has grown: green shoots, taller, and golden ears once it is ready.
// Wheat, at one of its CROP_GROWTH_STAGES (see cropStage in art-catalog.ts): a few thin green shoots; then more and
// taller, with leaves; then a thick green stand; then heads forming; and last, ripe, a dense golden stand of heavy heads
// that fills the whole plot like a patch of a wheat field. Each stage is one mesh (its stalks, leaves and heads joined),
// made once and shared, turned a different way on each plot so a field does not repeat.
export const CROP_GROWTH_STAGES = 6
// A crop in its plot at a growth stage, standing in tidy rows along the plot's three furrows.
export function crop(stage: number, kind = 'wheat'): THREE.Group {
  const at = Math.max(0, Math.min(CROP_GROWTH_STAGES - 1, stage))
  if (kind === 'sunflower') return sunflowerCrop(at)
  if (kind === 'frostgrass') return group(...frostgrassCrop(at))
  if (kind === 'flax') return group(...flaxCrop(at))
  const mesh = new THREE.Mesh(cropGeometry(at), cropMaterial)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return group(mesh)
}

// A sunflower sown in farmland, at one of the CROP_GROWTH_STAGES: one plant in the middle of the plot, a seedling of two
// leaves, then a short stem with a few leaves, then a tall stem with a green bud, and grown, a sunflower in full flower.
function sunflowerCrop(stage: number): THREE.Group {
  const made = stage >= CROP_GROWTH_STAGES - 1 ? sunflower(0, 0) : seedling(Math.min(2, Math.floor(stage / 2)))
  if (stage < CROP_GROWTH_STAGES - 1) made.scale.setScalar(0.8 + 0.1 * (stage % 2))
  made.position.y = 0.08
  return group(made)
}

// Frostgrass sown in farmland, at one of the CROP_GROWTH_STAGES, after its icon (icons/food/crops/frostgrass.png): three
// plants along each of the plot's furrows, tidy and all bowing the same way. Each is a few short blue leaves fanning out
// at its foot and a pale stalk rising from them; as it grows the stalk gets taller and curls over at the top, and grown
// it ends in a big, frosty white head drooping from the curl, as in the icon. (Sprouting, just the leaves; then the
// stalk, straight; then curling, with a bud of frost; then the head swelling.)
function frostgrassCrop(stage: number): THREE.Mesh[] {
  return merged(`frostgrass-crop${stage}`, () => {
    const pieces: Piece[] = []
    const up = new THREE.Vector3(0, 1, 0)
    const turn = new THREE.Euler()
    const spin = new THREE.Quaternion()
    // A piece of a stalk from one point to another (a thin cylinder between them).
    const segment = (from: THREE.Vector3, to: THREE.Vector3, thick: number, color: number): void => {
      const along = to.clone().sub(from)
      spin.setFromUnitVectors(up, along.clone().normalize())
      turn.setFromQuaternion(spin)
      const middle = from.clone().add(to).multiplyScalar(0.5)
      pieces.push({ shape: cylinder(5), color, at: [middle.x, middle.y, middle.z], scale: [thick, along.length(), thick], turn: [turn.x, turn.y, turn.z] })
    }
    // How many leaves at its foot and how long; how tall its stalk; how far over it curls (radians); how big its head.
    const leaves = [3, 4, 5, 5, 5, 5][stage]
    const leaf = [0.07, 0.1, 0.12, 0.13, 0.14, 0.14][stage]
    const stalk = [0, 0.1, 0.17, 0.22, 0.26, 0.28][stage]
    const curl = [0, 0, 0.3, 1.3, 2.0, 2.4][stage]
    const head = [0, 0, 0, 0.5, 0.8, 1][stage]
    const foot = 0.1
    PLOT_RIDGES.forEach((z, row) => {
      for (let i = 0; i < 3; i++) {
        const seed = row * 3 + i
        const x = -0.24 + i * 0.24 + (shade(seed, 61) - 0.5) * 0.04
        const pz = z + (shade(seed, 62) - 0.5) * 0.03
        // Which way it bows: all towards -x, a little this way or that.
        const facing = Math.PI + (shade(seed, 63) - 0.5) * 0.6
        const fx = Math.cos(facing)
        const fz = Math.sin(facing)
        const size = 0.9 + 0.2 * shade(seed, 64)
        // The leaves: short, fanning out round its foot, leaning out.
        for (let l = 0; l < leaves; l++) {
          const around = facing + Math.PI / leaves + (l / leaves) * Math.PI * 2
          const lean = 0.75
          const long = leaf * size * (0.8 + (0.3 * ((l * 3) % 4)) / 3)
          const tip = new THREE.Vector3(
            x + Math.cos(around) * Math.sin(lean) * long,
            foot + Math.cos(lean) * long,
            pz + Math.sin(around) * Math.sin(lean) * long,
          )
          spin.setFromUnitVectors(
            up,
            tip
              .clone()
              .sub(new THREE.Vector3(x, foot, pz))
              .normalize(),
          )
          turn.setFromQuaternion(spin)
          const middle = new THREE.Vector3(x, foot, pz).add(tip).multiplyScalar(0.5)
          pieces.push({
            shape: cone(4),
            color: l % 2 ? FROSTGRASS.leafDark : FROSTGRASS.leaf,
            at: [middle.x, middle.y, middle.z],
            scale: [0.04, long, 0.018],
            turn: [turn.x, turn.y, turn.z],
          })
        }
        if (stalk === 0) continue
        // The stalk: straight up, then bending over along an arc the way it bows, in short pieces.
        const rise = stalk * size
        const bend = 0.07 * size
        const points: THREE.Vector3[] = []
        const steps = 6
        for (let k = 0; k <= steps; k++) {
          const t = k / steps
          // Up the first half straight; the rest round the curl.
          if (t <= 0.5 || curl === 0) points.push(new THREE.Vector3(x, foot + rise * Math.min(1, t * (curl === 0 ? 1 : 2)), pz))
          else {
            const a = ((t - 0.5) / 0.5) * curl
            points.push(new THREE.Vector3(x + fx * bend * (1 - Math.cos(a)), foot + rise + bend * Math.sin(a), pz + fz * bend * (1 - Math.cos(a))))
          }
        }
        for (let k = 0; k < steps; k++) segment(points[k], points[k + 1], 0.019 - k * 0.0012, k < 3 ? FROSTGRASS.stem : FROSTGRASS.stemPale)
        if (head === 0) continue
        // The head: frost hanging from the end of the curl, round blobs, biggest nearest it and drooping away, white
        // over pale ice.
        const a = curl
        const tipAt = points[steps]
        // On past the tip, the way the curl goes (down and on round).
        const dx = fx * Math.sin(a)
        const dy = Math.cos(a)
        const dz = fz * Math.sin(a)
        for (let k = 0; k < 4; k++) {
          const r = (0.062 - k * 0.009) * head * size
          const on = k * 0.024 * head * size
          const at = tipAt.clone().add(new THREE.Vector3(dx * on, dy * on - k * 0.026 * head * size, dz * on))
          pieces.push({
            shape: ball(),
            color: k === 0 ? FROSTGRASS.frost : k % 2 ? FROSTGRASS.ice : FROSTGRASS.snow,
            at: [at.x, at.y, at.z],
            scale: [r * 1.6, r * 1.3, r * 1.6],
          })
        }
        // A glint of ice under it, grown.
        if (head >= 1)
          pieces.push({ shape: ball(), color: FROSTGRASS.ice, at: [tipAt.x + dx * 0.03, tipAt.y - 0.035, tipAt.z + dz * 0.03], scale: [0.07, 0.05, 0.07] })
      }
    })
    return pieces
  })
}
// Flax sown in farmland, at one of the CROP_GROWTH_STAGES, after its icon (icons/food/crops/flax.png): seven slender
// stems along each of the plot's furrows, each leaning a little its own way, with a few narrow leaves up it, taller at
// each stage; the stage before it is grown a green bud tops each, and grown (ready to harvest) each has opened into a
// small sky-blue flower of five petals, with a second on a branch out of its side below it.
function flaxCrop(stage: number): THREE.Mesh[] {
  return merged(`flax-crop${stage}`, () => {
    const pieces: Piece[] = []
    const up = new THREE.Vector3(0, 1, 0)
    const turn = new THREE.Euler()
    const spin = new THREE.Quaternion()
    // A piece from one point to another (a thin cylinder, or a cone tapering to the second point).
    const between = (from: THREE.Vector3, to: THREE.Vector3, thick: number, color: number, shape: THREE.BufferGeometry, flat = thick): void => {
      const along = to.clone().sub(from)
      spin.setFromUnitVectors(up, along.clone().normalize())
      turn.setFromQuaternion(spin)
      const middle = from.clone().add(to).multiplyScalar(0.5)
      pieces.push({ shape, color, at: [middle.x, middle.y, middle.z], scale: [thick, along.length(), flat], turn: [turn.x, turn.y, turn.z] })
    }
    const height = [0.05, 0.1, 0.16, 0.22, 0.3, 0.37][stage]
    const leaves = [2, 2, 3, 4, 4, 4][stage]
    const grown = stage === CROP_GROWTH_STAGES - 1
    const budding = stage === CROP_GROWTH_STAGES - 2
    const foot = 0.1
    PLOT_RIDGES.forEach((z, row) => {
      for (let i = 0; i < 7; i++) {
        const seed = row * 7 + i
        const x = -0.33 + i * 0.11 + (shade(seed, 71) - 0.5) * 0.04
        const pz = z + (shade(seed, 72) - 0.5) * 0.04
        const size = 0.85 + 0.3 * shade(seed, 73)
        // How far it leans, and which way.
        const lean = (shade(seed, 74) - 0.5) * 0.3
        const way = shade(seed, 75) * Math.PI * 2
        const tall = height * size
        const base = new THREE.Vector3(x, foot, pz)
        const top = new THREE.Vector3(x + Math.sin(lean) * Math.cos(way) * tall, foot + Math.cos(lean) * tall, pz + Math.sin(lean) * Math.sin(way) * tall)
        between(base, top, 0.012, grown ? FLAX.stemPale : FLAX.stem, cylinder(5))
        // The leaves: narrow, up the stem, pointing up and out, each round from the last.
        for (let l = 0; l < leaves; l++) {
          const at = base.clone().lerp(top, (l + 1) / (leaves + 1))
          const around = way + l * 2.4
          const long = 0.055 * size
          const tip = at.clone().add(new THREE.Vector3(Math.cos(around) * long * 0.6, long * 0.8, Math.sin(around) * long * 0.6))
          between(at, tip, 0.02, l % 2 ? FLAX.leafDark : FLAX.leaf, cone(4), 0.008)
        }
        if (budding) pieces.push({ shape: ball(), color: FLAX.bud, at: [top.x, top.y + 0.01, top.z], scale: [0.026, 0.034, 0.026] })
        if (!grown) continue
        // A flower: five petals round a dark eye, facing up.
        const flower = (at: THREE.Vector3, twist: number): void => {
          for (let p = 0; p < 5; p++) {
            const angle = twist + (p / 5) * Math.PI * 2
            pieces.push({
              shape: ball(),
              color: p % 2 ? FLAX.petalLight : FLAX.petal,
              at: [at.x + Math.cos(angle) * 0.03, at.y + 0.008, at.z + Math.sin(angle) * 0.03],
              scale: [0.04, 0.01, 0.028],
              turn: [0, -angle, 0],
            })
          }
          pieces.push({ shape: ball(), color: FLAX.eye, at: [at.x, at.y + 0.012, at.z], scale: [0.018, 0.012, 0.018] })
        }
        flower(top, shade(seed, 76) * Math.PI)
        // The branch, out of its side two thirds of the way up, the other way from its lean, and its flower.
        const fork = base.clone().lerp(top, 0.65)
        const side = way + Math.PI + (shade(seed, 77) - 0.5)
        const end = fork.clone().add(new THREE.Vector3(Math.cos(side) * 0.06, tall * 0.2, Math.sin(side) * 0.06))
        between(fork, end, 0.009, FLAX.stemPale, cylinder(5))
        flower(end, shade(seed, 78) * Math.PI)
      }
    })
    return pieces
  })
}
const FLAX = {
  stem: 0x5f7a3c,
  stemPale: 0x7d9450,
  leaf: 0x6b8a3e,
  leafDark: 0x4f6a2e,
  bud: 0x6f8f45,
  petal: 0x76b7f5,
  petalLight: 0x94c9f9,
  eye: 0x3e6a9a,
}
const FROSTGRASS = {
  blades: [0xc9e4f0, 0xa9d0e4, 0xe2f2f8, 0x8fbcd4],
  frost: 0xffffff,
  snow: 0xeef4f8,
  stem: 0x6f9db2,
  stemPale: 0xa9d0e4,
  leaf: 0x8fbcd4,
  leafDark: 0x5d8aa2,
  ice: 0xc6e6f2,
}

const cropMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 })
const cropGeometries = new Map<number, THREE.BufferGeometry>()

// Wheat, as it grows: three rows of plants along the plot's furrows (see `plot`), evenly spaced, each plant a tidy
// tuft of stalks fanning a little out from its foot, all of a height. It thickens and rises stage by stage: shoots, then
// leafy green tufts, then green heads standing up, and at last a golden stand, every head nodding the same way.
function cropGeometry(stage: number): THREE.BufferGeometry {
  let made = cropGeometries.get(stage)
  if (made) return made
  // At each stage: plants in a row, stalks to a plant, how tall, and the colours of stalk, head and leaf.
  const perRow = [4, 5, 5, 6, 6, 7][stage]
  const stalks = [2, 3, 4, 5, 5, 6][stage]
  const tall = [0.08, 0.17, 0.28, 0.4, 0.5, 0.58][stage]
  const stalk = new THREE.Color([0x7ac64e, 0x6fbf4a, 0x5fae3e, 0x5ea23a, 0x86a83c, 0xcfa94a][stage])
  const head = new THREE.Color(stage >= 5 ? 0xe6c35a : 0x93b44c)
  const awn = new THREE.Color(0xf0d988)
  const leaf = new THREE.Color(stage >= 5 ? 0xb89a3e : 0x4f9a36)
  const pieces: THREE.BufferGeometry[] = []
  const add = (shape: THREE.BufferGeometry, color: THREE.Color, at: THREE.Vector3, scale: THREE.Vector3, turn: THREE.Quaternion): void => {
    const piece = shape.clone()
    piece.applyMatrix4(new THREE.Matrix4().compose(at, turn, scale))
    const count = piece.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colors.set([color.r, color.g, color.b], i * 3)
    piece.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    pieces.push(piece.index ? piece.toNonIndexed() : piece)
  }
  const stem = new THREE.CylinderGeometry(0.5, 0.5, 1, 4)
  const blade = new THREE.BoxGeometry(1, 1, 1)
  const ear = new THREE.CylinderGeometry(0.32, 0.5, 1, 6)
  const up = new THREE.Vector3(0, 1, 0)
  const ground = 0.1
  const thick = 0.011 + (0.007 * Math.min(stage, 4)) / 4
  // The same small wave in height along each row, so the stand is even but not ruled flat.
  const wave = [1, 0.96, 1.02, 0.98, 1.01, 0.97, 1.03]
  for (const rowZ of [-0.25, 0, 0.25]) {
    for (let p = 0; p < perRow; p++) {
      const px = -0.36 + (0.72 * (p + 0.5)) / perRow
      const height = tall * wave[(p + Math.round(rowZ * 4) + 7) % wave.length]
      for (let s = 0; s < stalks; s++) {
        // The first stalk upright in the middle; the rest round it, leaning a little out.
        const around = s === 0 ? 0 : ((s - 1) / (stalks - 1)) * Math.PI * 2 + p * 0.5
        const spread = s === 0 ? 0 : 0.022
        const lean = s === 0 ? 0 : 0.12
        const foot = new THREE.Vector3(px + Math.cos(around) * spread, ground, rowZ + Math.sin(around) * spread)
        const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(around) * lean, 0, -Math.cos(around) * lean))
        const along = up.clone().applyQuaternion(tilt)
        const h = height * (s === 0 ? 1 : 0.92)
        add(stem, stalk, foot.clone().addScaledVector(along, h / 2), new THREE.Vector3(thick, h, thick), tilt)
        const top = foot.clone().addScaledVector(along, h)
        if (stage >= 4) {
          // A head on each stalk: upright and green, then golden, heavy and nodding east, with its whiskers.
          const nod = stage >= 5 ? new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.55)).multiply(tilt) : tilt
          const headUp = up.clone().applyQuaternion(nod)
          add(ear, head, top.clone().addScaledVector(headUp, 0.06), new THREE.Vector3(0.045, 0.12, 0.045), nod)
          if (stage >= 5) add(blade, awn, top.clone().addScaledVector(headUp, 0.15), new THREE.Vector3(0.005, 0.08, 0.005), nod)
        }
      }
      // Two leaves to a plant while it is green, one each way along the row.
      if (stage >= 1 && stage <= 4) {
        for (const side of [-1, 1]) {
          const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, side * 0.55))
          add(blade, leaf, new THREE.Vector3(px + side * 0.035, ground + height * 0.35, rowZ), new THREE.Vector3(0.09, 0.008, 0.024), turn)
        }
      }
    }
  }
  made = mergeGeometries(pieces) ?? new THREE.BufferGeometry()
  made.computeVertexNormals()
  cropGeometries.set(stage, made)
  return made
}

// Farmland: a low bed of tilled soil with soft edges, three rounded ridges along it with furrows between, and a few
// clods, coloured by how it was fertilised (PLOT_SOILS): plain, pale dry soil; watered, dark wet soil; composted, a
// warm, rich reddish brown, with dark crumbs of compost scattered over it.
const PLOT_RIDGES = [-0.28, 0, 0.28]
const PLOT_SOILS: Readonly<Record<PlotSoil, { soil: number; furrow: number }>> = {
  plain: { soil: 0x9a7a52, furrow: 0x7a5e3c },
  watered: { soil: 0x523b25, furrow: 0x3a2918 },
  composted: { soil: 0x7a4a2a, furrow: 0x55321a },
}
const COMPOST_CRUMB = 0x2a1c10
export function plot(look: PlotSoil = 'plain'): THREE.Group {
  const { soil, furrow } = PLOT_SOILS[look]
  const bed = geometry('plotBed', () => new RoundedBoxGeometry(0.94, 0.08, 0.94, 2, 0.035))
  const ridge = geometry('plotRidge', () => new RoundedBoxGeometry(0.86, 0.07, 0.18, 2, 0.034))
  const made = group(part(bed, furrow, [0, 0.03, 0]))
  PLOT_RIDGES.forEach((z, i) => made.add(part(ridge, soil, [0.01 * (i - 1), 0.075, z], [1, 0.9 + 0.2 * shade(i, 41), 1], [0, (shade(i, 42) - 0.5) * 0.05, 0])))
  // Clods: lumps of soil on the ridges and in the furrows.
  for (let i = 0; i < 7; i++) {
    const size = 0.035 + 0.03 * shade(i, 44)
    made.add(
      part(
        lump(),
        i % 3 === 0 ? furrow : soil,
        [(shade(i, 45) - 0.5) * 0.8, 0.085 + size * 0.2, (shade(i, 46) - 0.5) * 0.8],
        [size, size * 0.7, size],
        [0, shade(i, 47) * 3, 0],
      ),
    )
  }
  if (look === 'composted')
    for (let i = 0; i < 16; i++) {
      const size = 0.022 + 0.018 * shade(i, 50)
      made.add(
        part(
          lump(),
          COMPOST_CRUMB,
          [(shade(i, 51) - 0.5) * 0.84, 0.1 + size * 0.2, PLOT_RIDGES[i % 3] + (shade(i, 52) - 0.5) * 0.12],
          [size, size * 0.6, size],
          [0, shade(i, 53) * 3, 0],
        ),
      )
    }
  return made
}

// ---- the desert's and the meadow's

// A sunflower, as tall as a player: a ribbed green stem leaning a little (each its own way), thickening to a bend under
// the head; broad, pointed, veined leaves on short stalks all the way up, the lowest drooping; and a big head tipped to
// face the camera: a green cup of sepals behind, two rings of yellow petals (the back ring darker, between the front
// ones), and a domed disc of seeds, dark at the rim and in rings of lighter seeds towards a pale middle.
export function sunflower(x: number, y: number): THREE.Group {
  const lean = (vary(x, y, 70) - 0.5) * 0.2
  const tall = 1.0 + vary(x, y, 71) * 0.25
  const turn = vary(x, y, 72) * Math.PI * 2
  const made = group(
    part(cylinder(6), SUNFLOWER.stem, [0, tall * 0.45, 0], [0.055, tall * 0.9, 0.055]),
    part(cylinder(6), SUNFLOWER.stemDark, [0, tall * 0.92, -0.005], [0.06, tall * 0.12, 0.06], [0.25, 0, 0]),
    // Fine hairs of the stem: a few slim ribs up it.
    ...[0, 2.1, 4.2].map((a) => part(box(), SUNFLOWER.stemDark, [Math.cos(a) * 0.026, tall * 0.45, Math.sin(a) * 0.026], [0.008, tall * 0.85, 0.008])),
  )
  // Leaves: a stalk out from the stem and a broad pointed blade, with a pale vein down it, each a little higher and
  // turned on round the stem; smaller further up.
  const leaves = 5
  for (let i = 0; i < leaves; i++) {
    const up = 0.18 + (i / leaves) * (tall * 0.7)
    const around = turn + i * 2.4
    const size = 1.15 - i * 0.12
    const droop = i === 0 ? -0.55 : -0.25 + i * 0.06
    const leaf = group(
      part(cylinder(4), SUNFLOWER.stem, [0.05, 0, 0], [0.014, 0.1, 0.014], [0, 0, Math.PI / 2 - 0.4]),
      part(blob(), i % 2 ? SUNFLOWER.leaf : SUNFLOWER.leafLight, [0.17 * size, 0.02, 0], [0.24 * size, 0.025, 0.16 * size]),
      part(cone(4), i % 2 ? SUNFLOWER.leaf : SUNFLOWER.leafLight, [0.33 * size, 0.02, 0], [0.07 * size, 0.1 * size, 0.022], [0, 0, -Math.PI / 2]),
      part(box(), SUNFLOWER.vein, [0.18 * size, 0.035, 0], [0.28 * size, 0.006, 0.01]),
    )
    leaf.position.set(0, up, 0)
    leaf.rotation.set(0, around, droop)
    made.add(leaf)
  }
  const head = group(
    // The green cup behind the face, and its pointed sepals.
    part(cylinder(12), SUNFLOWER.cup, [0, -0.045, 0], [0.24, 0.05, 0.24]),
    // The disc of seeds: dark at the rim, rings lighter in towards the middle, domed a little.
    part(cylinder(14), SUNFLOWER.seeds, [0, 0, 0], [0.27, 0.05, 0.27]),
    part(cylinder(12), SUNFLOWER.seedsMid, [0, 0.012, 0], [0.19, 0.05, 0.19]),
    part(cylinder(10), SUNFLOWER.seedsLight, [0, 0.022, 0], [0.1, 0.05, 0.1]),
    part(cylinder(8), SUNFLOWER.middle, [0, 0.03, 0], [0.04, 0.05, 0.04]),
  )
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + 0.3
    head.add(part(cone(3), SUNFLOWER.cup, [Math.cos(angle) * 0.13, -0.055, Math.sin(angle) * 0.13], [0.05, 0.07, 0.02], [Math.PI / 2, 0, -angle + Math.PI / 2]))
  }
  // Two rings of petals: the back ring darker, set between the front ones.
  for (const [ring, count, out, color, tilt] of [
    [0, 16, 0.205, SUNFLOWER.petalDark, -0.02],
    [1, 16, 0.2, SUNFLOWER.petal, 0.006],
  ] as const) {
    for (let i = 0; i < count; i++) {
      const angle = ((i + ring * 0.5) / count) * Math.PI * 2
      head.add(part(blob(), color, [Math.cos(angle) * out, tilt, Math.sin(angle) * out], [0.14, 0.02, 0.055], [0, -angle, 0]))
    }
  }
  head.position.set(0, tall + 0.04, 0.06)
  // Its face towards the camera (south), and up a little.
  head.rotation.x = Math.PI / 2 - 0.45
  made.add(head)
  made.rotation.z = lean
  made.rotation.x = lean / 2
  return made
}
const SUNFLOWER = {
  petal: 0xf5c518,
  petalDark: 0xdc9e10,
  seeds: 0x3a2410,
  seedsMid: 0x553418,
  seedsLight: 0x6e4a1e,
  middle: 0x7a8a2a,
  cup: 0x3f7a35,
  stem: 0x4f8a3a,
  stemDark: 0x3d6e2e,
  leaf: 0x3f7a35,
  leafLight: 0x5a9a44,
  vein: 0x8cc06a,
}

// A clump of mushrooms (1 to 3 of them: `bulbs`), as in their icon: round red caps spotted white on pale stems, the first
// the biggest, the others smaller round it, each leaning a little its own way.
export function mushrooms(bulbs: number, x: number, y: number): THREE.Group {
  const made = group()
  const spots: ReadonlyArray<readonly [number, number, number]> = [
    [0, 0, 1],
    [0.17, 0.1, 0.72],
    [-0.15, 0.12, 0.6],
  ]
  for (let i = 0; i < Math.max(1, Math.min(spots.length, bulbs)); i++) {
    const [dx, dz, size] = spots[i]
    const stem = 0.16 * size
    const cap = 0.22 * size
    const one = group(
      part(cylinder(7), MUSHROOM.stem, [0, stem / 2, 0], [0.07 * size, stem, 0.07 * size]),
      part(cylinder(8), MUSHROOM.gills, [0, stem + 0.005, 0], [cap * 0.92, 0.02, cap * 0.92]),
      part(ball(), MUSHROOM.cap, [0, stem + 0.02, 0], [cap, cap * 0.62, cap]),
    )
    // White spots on the cap.
    for (let s = 0; s < 5; s++) {
      const a = s * 1.3 + i
      const r = s === 0 ? 0 : cap * 0.32
      const up = s === 0 ? cap * 0.31 : cap * 0.24
      one.add(
        part(
          ball(),
          MUSHROOM.spot,
          [Math.cos(a) * r, stem + 0.02 + up, Math.sin(a) * r],
          [0.035 * size, 0.018 * size, 0.035 * size],
          [Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5],
        ),
      )
    }
    one.position.set(dx, 0, dz)
    one.rotation.set((vary(x, y, 90 + i) - 0.5) * 0.3, vary(x, y, 93 + i) * 3, (vary(x, y, 96 + i) - 0.5) * 0.3)
    made.add(one)
  }
  return made
}
const MUSHROOM = { cap: 0xd23a2a, spot: 0xf4efe6, stem: 0xeee6d2, gills: 0xd8c8aa }

// Frostgrass growing wild at a skeletons' camp: a tuft of pale blue-white blades, their tips frost white, fanning out of
// a little drift of snow, as in its icon.
export function frostgrass(x: number, y: number): THREE.Group {
  const made = group(part(lump(), FROSTGRASS.snow, [0, 0.02, 0], [0.42, 0.07, 0.36], [0, vary(x, y, 101) * 3, 0]))
  const blades = 11
  for (let b = 0; b < blades; b++) {
    const turn = (b / blades) * Math.PI * 2 + vary(x, y, 102)
    const lean = 0.25 + (0.35 * ((b * 7) % 5)) / 5
    const high = 0.34 + 0.2 * (((b * 3) % 7) / 7)
    const blade = group(
      part(cone(3), FROSTGRASS.blades[b % FROSTGRASS.blades.length], [0, high / 2, 0], [0.045, high, 0.03]),
      part(cone(3), FROSTGRASS.frost, [0, high * 0.92, 0], [0.026, high * 0.2, 0.018]),
    )
    blade.position.set(Math.cos(turn) * 0.05, 0.02, Math.sin(turn) * 0.05)
    blade.rotation.set(Math.sin(turn) * lean, 0, -Math.cos(turn) * lean)
    made.add(blade)
  }
  return made
}

// A sandstone wall across the way between two of the pyramid's rooms, which a bronze pickaxe breaks: a block filling its
// tile, as tall as the pyramid's walls, of rough reddish sandstone blocks laid in courses, set back in dark mortar, with
// cracks across them (so it reads as something to break, not the pyramid's own pale walls).
export function sandstoneWall(x: number, y: number): THREE.Group {
  return group(
    ...merged(`sandstone-wall${(x * 3 + y * 5) & 3}`, () => {
      const pieces: Piece[] = [{ shape: box(), color: SANDSTONE_WALL.mortar, at: [0, 0.55, 0], scale: [0.98, 1.1, 0.98] }]
      const courses = 4
      const high = 1.1 / courses
      for (let c = 0; c < courses; c++) {
        const across = c % 2 === 0 ? [-0.25, 0.25] : [-0.375, 0, 0.375]
        const wide = c % 2 === 0 ? 0.48 : [0.23, 0.48, 0.23]
        across.forEach((at, i) => {
          const width = typeof wide === 'number' ? wide : wide[i]
          const tone = SANDSTONE_WALL.blocks[(c * 3 + i + ((x + y) & 3)) % SANDSTONE_WALL.blocks.length]
          // Each face's blocks, a little proud of the mortar: south and north, then east and west.
          for (const side of [-1, 1]) {
            pieces.push({ shape: box(), color: tone, at: [at, c * high + high / 2, side * 0.495], scale: [width - 0.025, high - 0.03, 0.03] })
            pieces.push({ shape: box(), color: tone, at: [side * 0.495, c * high + high / 2, at], scale: [0.03, high - 0.03, width - 0.025] })
          }
        })
      }
      // The top, and cracks across the south face (towards the camera).
      pieces.push({ shape: box(), color: SANDSTONE_WALL.top, at: [0, 1.105, 0], scale: [1, 0.03, 1] })
      for (const [cx, cy, angle, length] of [
        [-0.12, 0.7, 0.9, 0.34],
        [0.05, 0.55, -0.5, 0.26],
        [0.22, 0.3, 1.2, 0.22],
        [-0.28, 0.25, -0.3, 0.18],
      ] as const) {
        pieces.push({ shape: box(), color: SANDSTONE_WALL.crack, at: [cx, cy, 0.515], scale: [length, 0.018, 0.01], turn: [0, 0, angle] })
      }
      return pieces
    }),
  )
}
const SANDSTONE_WALL = { blocks: [0xc8784a, 0xb86a40, 0xd08a58, 0xa85e38], mortar: 0x4a2a18, top: 0xd89a68, crack: 0x2a160c }

// A sunflower seedling in farmland, at each of its looks on the way to a sunflower (see `sunflowerCrop`): two seed
// leaves; then a short stem with a few leaves; then a tall stem with a green bud not yet open.
function seedling(look: number): THREE.Group {
  if (look <= 0) {
    return group(
      part(cylinder(5), PALETTE.leafDark, [0, 0.05, 0], [0.025, 0.1, 0.025]),
      part(blob(), PALETTE.sprout, [0.05, 0.1, 0], [0.1, 0.02, 0.05], [0, 0, 0.3]),
      part(blob(), PALETTE.sprout, [-0.05, 0.1, 0], [0.1, 0.02, 0.05], [0, 0, -0.3]),
    )
  }
  if (look === 1) {
    return group(
      part(cylinder(5), PALETTE.leafDark, [0, 0.18, 0], [0.035, 0.36, 0.035]),
      part(blob(), PALETTE.leaf, [0.08, 0.16, 0], [0.16, 0.03, 0.09], [0, 0.3, -0.4]),
      part(blob(), PALETTE.leafLight, [-0.08, 0.26, 0], [0.15, 0.03, 0.08], [0, -0.4, 0.4]),
      part(blob(), PALETTE.sprout, [0, 0.38, 0], [0.08, 0.05, 0.08]),
    )
  }
  return group(
    part(cylinder(5), PALETTE.leafDark, [0, 0.33, 0], [0.045, 0.66, 0.045]),
    part(blob(), PALETTE.leaf, [0.1, 0.24, 0], [0.22, 0.035, 0.12], [0, 0.3, -0.5]),
    part(blob(), PALETTE.leafLight, [-0.1, 0.42, 0.02], [0.2, 0.035, 0.11], [0, -0.4, 0.5]),
    part(blob(), PALETTE.leafDark, [0, 0.7, 0], [0.16, 0.14, 0.16]),
  )
}

// Clay on a river's bank: a few smooth, wet, grey lumps heaped together (the grey of the clay's icon).
export function clay(x: number, y: number): THREE.Group {
  const turn = vary(x, y, 72) * Math.PI * 2
  const lumps = group(
    part(lump(), 0xa49a9a, [0, 0.16, 0], [0.7, 0.34, 0.6]),
    part(lump(), 0x847d7d, [0.24, 0.1, 0.14], [0.36, 0.22, 0.34], [0, 1.1, 0]),
    part(lump(), 0xb2a9a9, [-0.2, 0.12, -0.12], [0.32, 0.2, 0.3], [0, 2.3, 0]),
  )
  for (const mesh of lumps.children as THREE.Mesh[]) mesh.material = shiny((mesh.material as THREE.MeshStandardMaterial).color.getHex())
  lumps.rotation.y = turn
  return group(lumps)
}

// A rock with ore in it (copper, tin): a rock, with chunks of the metal showing in it, catching the light.
export function oreRock(x: number, y: number, metal: 'copper' | 'tin'): THREE.Group {
  const made = rock(x, y)
  const color = metal === 'copper' ? 0xd27a3c : 0xdcdfd4
  const turn = vary(x, y, 5) * Math.PI * 2
  const chunks = group()
  // On the rock's face, poking out of it, all the way round.
  for (const [nx, ny, nz, size] of [
    [0, 0.47, 0.08, 0.16],
    [0.25, 0.36, 0.2, 0.15],
    [-0.22, 0.33, 0.25, 0.14],
    [0.08, 0.2, 0.36, 0.13],
    [-0.1, 0.42, -0.18, 0.14],
    [0.3, 0.26, -0.2, 0.12],
  ] as const) {
    const chunk = part(lump(), color, [nx, ny, nz], [size, size * 0.8, size], [nx * 3, nz * 5, 0])
    chunk.material = shiny(color)
    chunks.add(chunk)
  }
  chunks.rotation.y = turn
  made.add(chunks)
  return made
}

// A cactus: a tall, ribbed green column with an arm or two turned up, dotted with pale spines, and a flower on top of
// some.
export function cactus(x: number, y: number): THREE.Group {
  const tall = 0.95 + vary(x, y, 73) * 0.35
  const green = 0x4f8a4a
  const dark = 0x3a6e3a
  const made = group(part(cylinder(8), green, [0, tall / 2, 0], [0.32, tall, 0.32]), part(ball(), green, [0, tall, 0], [0.32, 0.2, 0.32]))
  // Its ribs.
  for (let i = 0; i < 8; i += 2) {
    const angle = (i / 8) * Math.PI * 2
    made.add(part(box(), dark, [Math.cos(angle) * 0.155, tall / 2, Math.sin(angle) * 0.155], [0.03, tall * 0.96, 0.03], [0, -angle, 0]))
  }
  // An arm or two, out and then up.
  const arms = vary(x, y, 74) > 0.4 ? [1, -1] : [1]
  for (const side of arms) {
    const height = tall * (0.38 + vary(x, y, 75 + side) * 0.2)
    const up = 0.28 + vary(x, y, 77 + side) * 0.18
    made.add(part(cylinder(6), green, [side * 0.24, height, 0], [0.2, 0.16, 0.2], [0, 0, Math.PI / 2]))
    made.add(part(cylinder(6), green, [side * 0.33, height + up / 2, 0], [0.18, up, 0.18]))
    made.add(part(ball(), green, [side * 0.33, height + up, 0], [0.18, 0.12, 0.18]))
  }
  // Spines.
  for (let i = 0; i < 10; i++) {
    const angle = vary(x, y, 80 + i) * Math.PI * 2
    const at = 0.15 + vary(x, y, 90 + i) * (tall - 0.2)
    made.add(part(box(), 0xf0ead0, [Math.cos(angle) * 0.17, at, Math.sin(angle) * 0.17], [0.05, 0.012, 0.012], [0, -angle, 0]))
  }
  if (vary(x, y, 79) > 0.6) made.add(part(blob(), 0xe85a8a, [0, tall + 0.1, 0], [0.12, 0.08, 0.12]))
  made.rotation.y = vary(x, y, 78) * Math.PI * 2
  return made
}

// A young cactus, at each of its looks on the way to a cactus (see `growthLook`): a little round green nub just out of
// the sand, a few spines on it; then a short, fat column; then a column nearly as tall as a grown one, an arm budding.
export function youngCactus(look: number): THREE.Group {
  const green = 0x4f8a4a
  const dark = 0x3a6e3a
  const spine = 0xf0ead0
  const tall = [0.16, 0.42, 0.78][Math.max(0, Math.min(2, look))]
  const wide = [0.2, 0.26, 0.3][Math.max(0, Math.min(2, look))]
  const made = group(part(cylinder(8), green, [0, tall / 2, 0], [wide, tall, wide]), part(ball(), green, [0, tall, 0], [wide, wide * 0.65, wide]))
  for (let i = 0; i < 8; i += 2) {
    const angle = (i / 8) * Math.PI * 2
    made.add(part(box(), dark, [Math.cos(angle) * wide * 0.48, tall / 2, Math.sin(angle) * wide * 0.48], [0.025, tall * 0.94, 0.025], [0, -angle, 0]))
  }
  const spines = 3 + look * 3
  for (let i = 0; i < spines; i++) {
    const angle = (i / spines) * Math.PI * 2 + i
    const at = tall * (0.3 + 0.6 * ((i * 0.37) % 1))
    made.add(part(box(), spine, [Math.cos(angle) * wide * 0.53, at, Math.sin(angle) * wide * 0.53], [0.04, 0.01, 0.01], [0, -angle, 0]))
  }
  if (look >= 2) {
    made.add(part(cylinder(6), green, [0.19, tall * 0.5, 0], [0.13, 0.12, 0.13], [0, 0, Math.PI / 2]))
    made.add(part(ball(), green, [0.25, tall * 0.5 + 0.04, 0], [0.13, 0.14, 0.13]))
  }
  return made
}

// A palm's colours: its ringed bark, its fronds (two greens, a frond's blades alternating), and its coconuts.
const PALM = { bark: 0xa47d55, barkDark: 0x7d5c3c, frond: 0x58993f, frondDark: 0x3f7a33, nut: 0x6b4424 }

// A flat blade of a palm frond from one point to another, `width` across, lying flat (its width level, across the way
// it runs).
function frondBlade(color: number, from: [number, number, number], to: [number, number, number], width: number): THREE.Mesh {
  const start = new THREE.Vector3(...from)
  const end = new THREE.Vector3(...to)
  const along = end.clone().sub(start)
  const length = along.length()
  along.normalize()
  const side = new THREE.Vector3(-along.z, 0, along.x)
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
  side.normalize()
  const normal = side.clone().cross(along).normalize()
  const mesh = part(box(), color, [0, 0, 0], [width, length, 0.025])
  mesh.position.copy(start.add(end).multiplyScalar(0.5))
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, along, normal))
  return mesh
}

// A palm's crown at `top`: `count` fronds, each `length` long and `width` wide at its root, rising a little out of the
// crown and arching over to droop at their tips, every other one a darker green (the way each points varies with
// `salt`).
function palmFronds(made: THREE.Group, top: [number, number, number], count: number, length: number, width: number, salt: number): void {
  const pieces = 4
  for (let f = 0; f < count; f++) {
    const angle = (f / count) * Math.PI * 2 + salt * 6.28 + (f % 2) * 0.2
    const long = length * (0.85 + 0.3 * (((f * 37 + Math.round(salt * 100)) % 7) / 7))
    let [x, y, z] = top
    for (let p = 0; p < pieces; p++) {
      const slope = 0.4 - p * 0.42
      const step = long / pieces
      const next: [number, number, number] = [
        x + Math.cos(angle) * Math.cos(slope) * step,
        y + Math.sin(slope) * step,
        z + Math.sin(angle) * Math.cos(slope) * step,
      ]
      made.add(frondBlade((f + p) % 2 ? PALM.frondDark : PALM.frond, [x, y, z], next, width * (1 - p * 0.22)))
      ;[x, y, z] = next
    }
  }
}

// A palm tree, by the desert's shore: a tall trunk, ringed, curving up and leaning a little, under a crown of long
// fronds arching out and drooping, with coconuts clustered under them; each palm a little different (how tall, how it
// leans, which way).
export function palmTree(x: number, y: number): THREE.Group {
  const tall = 2 + vary(x, y, 91) * 0.5
  const lean = 0.18 + vary(x, y, 92) * 0.22
  const made = group()
  const segments = 7
  const at = (t: number): [number, number, number] => [Math.sin(lean) * tall * t * t, tall * t, 0]
  for (let i = 0; i < segments; i++) {
    const from = at(i / segments)
    const to = at((i + 1) / segments)
    const thick = 0.22 - 0.08 * (i / segments)
    made.add(stick(i % 2 ? PALM.bark : PALM.barkDark, from, to, thick, 7))
    // A ring of rougher bark where each piece of the trunk meets the next.
    made.add(part(cylinder(7), PALM.barkDark, [to[0], to[1] - 0.01, 0], [thick * 1.15, 0.035, thick * 1.15]))
  }
  const top = at(1)
  palmFronds(made, [top[0], top[1] + 0.02, top[2]], 8, 1.05, 0.26, vary(x, y, 94))
  // The coconuts, in a cluster under the crown.
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.7 + vary(x, y, 95) * 6
    made.add(part(ball(), PALM.nut, [top[0] + Math.cos(angle) * 0.13, top[1] - 0.14 - (i % 2) * 0.06, Math.sin(angle) * 0.13], [0.19, 0.21, 0.19]))
  }
  made.rotation.y = vary(x, y, 93) * Math.PI * 2
  return made
}

// A young palm, planted from a coconut on sand, as it grows (`look` 0 to GROWTH_LOOKS - 1): first the coconut half in
// the sand with a shoot of two leaves out of it; then a short trunk with a few small fronds; then nearly a palm.
export function youngPalm(look: number): THREE.Group {
  const stage = Math.max(0, Math.min(2, look))
  const made = group()
  if (stage === 0) {
    made.add(part(ball(), PALM.nut, [0.04, 0.05, 0], [0.24, 0.2, 0.22]))
    palmFronds(made, [0.02, 0.12, 0], 2, 0.28, 0.1, 0.3)
    return made
  }
  const tall = stage === 1 ? 0.3 : 0.65
  made.add(stick(PALM.bark, [0, 0, 0], [0.03, tall, 0], 0.12 + stage * 0.03, 7))
  palmFronds(made, [0.03, tall + 0.02, 0], stage === 1 ? 4 : 6, stage === 1 ? 0.4 : 0.65, stage === 1 ? 0.13 : 0.19, 0.6)
  return made
}

// A pocket of loose sand: a low drift heaped a little higher than the desert round it, rippled by the wind.
export function sandPile(x: number, y: number): THREE.Group {
  const turn = vary(x, y, 81) * Math.PI * 2
  const made = group(
    part(lump(), 0xe3cd94, [0, 0.07, 0], [0.86, 0.18, 0.72]),
    part(lump(), 0xd2b87c, [0.18, 0.05, 0.12], [0.44, 0.12, 0.38], [0, 1.3, 0]),
    part(box(), 0xc9ad70, [0, 0.135, -0.05], [0.4, 0.012, 0.04], [0, 0.2, 0]),
    part(box(), 0xc9ad70, [0.05, 0.12, 0.12], [0.36, 0.012, 0.04], [0, 0.25, 0]),
  )
  made.rotation.y = turn
  return group(made)
}

// A wild beehive: a rounded heap of papery comb in tiers, banded darker between them, with a dark hole to fly in by at
// its foot, facing the camera.
export function beehive(): THREE.Group {
  const comb = 0xd9a441
  const band = 0xa8742a
  const made = group()
  const tiers = [
    [0.3, 0.18],
    [0.36, 0.2],
    [0.33, 0.2],
    [0.26, 0.17],
    [0.16, 0.13],
  ] as const
  let height = 0
  tiers.forEach(([radius, tall], i) => {
    made.add(part(ball(), i % 2 ? band : comb, [0, height + tall / 2, 0], [radius * 2, tall * 1.3, radius * 2]))
    height += tall
  })
  made.add(part(box(), 0x2a1c0e, [0, 0.2, 0.33], [0.14, 0.1, 0.04]))
  // A drip of honey down its side.
  made.add(part(blob(), 0xe8a020, [0.2, 0.42, 0.27], [0.06, 0.12, 0.05]))
  return made
}
