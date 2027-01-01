import * as THREE from 'three'
import { isPainted, paintedSurface } from './painted.ts'

// Models drawn in another colour without changing their own materials: lit up red while hurt, or seen through as a
// ghost of what is about to be put down (red where it cannot go). Each tinted material is made once and shared.

// The red of a tile, or a ghost, where what is being put down cannot go.
export const INVALID = 0xd9483b

// ---- materials made from others

// Remembers a model's own materials, to put back once it is no longer lit up as hurt (see tint): when it is made, and
// when parts are put on it.
export function rememberMaterials(object: THREE.Object3D): void {
  object.traverse((part) => {
    if (part instanceof THREE.Mesh) part.userData.material = part.material
  })
}

// How a model is lit up: red while it has just been hurt, green while it is poisoned, or in its own colours ('').
export type Tint = '' | 'hurt' | 'poison'
const TINTS: Readonly<Record<Exclude<Tint, ''>, { color: THREE.Color; emissive: number; mix: number }>> = {
  hurt: { color: new THREE.Color(0xff2020), emissive: 0x801010, mix: 0.6 },
  poison: { color: new THREE.Color(0x58d040), emissive: 0x123a0c, mix: 0.45 },
}

// Lights a model up red while it has just been hurt (`true`, or 'hurt'), green while it is poisoned, or puts its own
// materials back. What glows rather than being lit by the sun (a lich's crystal, a wisp's light) stays as it is.
export function tint(object: THREE.Object3D, how: boolean | Tint): void {
  const as: Tint = how === true ? 'hurt' : how === false ? '' : how
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const base = (part.userData.material as THREE.Material | undefined) ?? (part.material as THREE.Material)
    if (base instanceof THREE.MeshStandardMaterial) part.material = as ? tintMaterial(base, as) : base
  })
}

const tintMaterials = new Map<string, Map<THREE.Material, THREE.Material>>()
// A material lit up (see TINTS: its colour, and how far its own colours are taken towards it). A baked part (see
// bake.ts), its colours on its corners, has each corner's colour taken towards it, as a part of one colour has its
// colour.
function tintMaterial(base: THREE.Material, how: Exclude<Tint, ''>): THREE.Material {
  if (isPainted(base)) return paintedSurface({ into: TINTS[how].color, mix: TINTS[how].mix, emissive: TINTS[how].emissive })
  let made = tintMaterials.get(how)?.get(base)
  if (!made) {
    const { color: into, emissive, mix } = TINTS[how]
    const standard = base as THREE.MeshStandardMaterial
    if (standard.vertexColors) {
      const corners = new THREE.MeshStandardMaterial({ vertexColors: true, emissive, flatShading: true, roughness: 0.9 })
      corners.onBeforeCompile = (shader) => {
        shader.uniforms.tintInto = { value: into }
        shader.fragmentShader = shader.fragmentShader
          .replace('void main() {', 'uniform vec3 tintInto;\nvoid main() {')
          .replace('#include <color_fragment>', `diffuseColor.rgb = mix(vColor, tintInto, ${mix.toFixed(2)});`)
      }
      corners.customProgramCacheKey = () => `${how}-corners`
      made = corners
    } else {
      const color = standard.color?.clone() ?? new THREE.Color(0xffffff)
      made = new THREE.MeshStandardMaterial({ color: color.lerp(into, mix), emissive, flatShading: true, roughness: 0.9 })
    }
    if (!tintMaterials.has(how)) tintMaterials.set(how, new Map())
    tintMaterials.get(how)!.set(base, made)
  }
  return made
}

// A model of what is about to be placed, see-through (see ghostMaterial) and casting no shadow. Gives the same model.
export function ghostOf(object: THREE.Object3D, valid: boolean, opacity: number): THREE.Object3D {
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    part.material = ghostMaterial(part.material as THREE.MeshStandardMaterial, valid, opacity)
    part.castShadow = false
  })
  return object
}

const ghostMaterials = new Map<string, THREE.Material>()
// A see-through material for what is about to be placed: in its own colours where it can go, red where it cannot.
const INVALID_COLOR = new THREE.Color(INVALID)
function ghostMaterial(base: THREE.Material, valid: boolean, opacity: number): THREE.Material {
  if (isPainted(base)) return paintedSurface(valid ? { opacity } : { opacity, into: INVALID_COLOR, mix: 0.7 })
  const color = (base as THREE.MeshStandardMaterial).color?.getHex() ?? 0xffffff
  // Two-sided where the model is (an open barrel's walls), so none of it goes missing.
  const side = base.side
  // A picture with see-through parts (a bush's leafy cards) keeps its picture and its gaps.
  const map = (base as THREE.MeshStandardMaterial).map ?? null
  const alphaTest = base.alphaTest
  const key = `${color}|${valid}|${opacity}|${side}|${map?.uuid ?? ''}`
  let made = ghostMaterials.get(key)
  if (!made) {
    const tint = new THREE.Color(color)
    if (!valid) tint.lerp(new THREE.Color(INVALID), 0.7)
    made = new THREE.MeshStandardMaterial({ color: tint, transparent: true, opacity, depthWrite: false, flatShading: true, side, map, alphaTest })
    ghostMaterials.set(key, made)
  }
  return made
}
