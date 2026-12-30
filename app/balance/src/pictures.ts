import * as THREE from 'three'
import { ANIMAL_MODELS, MONSTER_MODELS } from '../../client/src/render3d/creature-looks.ts'

// Each creature's picture, drawn from its own model in the game (see the client's render3d/creature-looks.ts) once,
// the first time it is asked for, and kept: from a little above and to the side, facing the viewer's left, lit from the
// front. Animals are drawn as their males (the bull, the stag), which carry the attacks. A creature with no model gets
// a plain shape in its place.

const SIZE = 160
const pictures = new Map<string, string>()
let renderer: THREE.WebGLRenderer | undefined

// A plain shape, for a creature with no model.
const PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="26" r="12" fill="#585764"/><rect x="16" y="40" width="32" height="16" rx="8" fill="#585764"/></svg>`,
)}`

// The picture of a creature (by its file in data/creatures/mobs), as an image's URL.
export function picture(key: string): string {
  const kept = pictures.get(key)
  if (kept) return kept
  const model = MONSTER_MODELS[key]?.() ?? ANIMAL_MODELS[key]?.(true)
  const made = model ? draw(model) : PLACEHOLDER
  pictures.set(key, made)
  return made
}

function draw(model: THREE.Group): string {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(2)
    renderer.setSize(SIZE, SIZE, false)
    renderer.setClearColor(0x000000, 0)
  }
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4856, 1.6))
  const sun = new THREE.DirectionalLight(0xffffff, 2.4)
  sun.position.set(3, 5, 4)
  scene.add(sun)
  scene.add(model)
  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model)
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 1000)
  // It faces +x: seen from the front and a little to its side, from a little above.
  const from = new THREE.Vector3(1, 0.55, 0.75).normalize()
  const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(15))) * 1.05
  camera.position.copy(sphere.center).addScaledVector(from, distance)
  camera.lookAt(sphere.center)
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL('image/png')
}
