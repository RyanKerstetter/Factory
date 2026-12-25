import * as THREE from 'three'
import { petDef } from '@factory/shared'
import * as models from './models.ts'
import { pictureLightNow, setPictureLight } from './item-pictures.ts'
import { holdItem, poseArms, wearArmor } from './player-pose.ts'
import { TILE_LIGHT } from './tile-light.ts'

// The Gear panel's picture (see inventory-view.ts): the player's character, in what they wear and holding what they
// hold, standing still, and their pet slightly in front of them and to the side, both facing the viewer at first. A
// click and drag sideways on either turns that one round; each stays as it was left for as long as the game runs.
// Drawn by a small renderer of its own, only when what it shows changes or while one is being turned, in a light of
// its own (midday's, with none of the world's firelight or night on it).

// What it shows: what the player wears (head, body and feet: an item each, 0 for none), the item they hold (0 for
// none), and their pet's kind (its item's key), if they have one in the pet slot.
export type GearLook = { armor: readonly number[]; held: number; pet?: string }

export type GearPreview = {
  // Puts the picture in `holder` (taken out of wherever it was), at the holder's size, and draws it.
  attach(holder: HTMLElement): void
  show(look: GearLook): void
  dispose(): void
}

// How far a drag turns a model (radians a pixel).
const TURN_PER_PIXEL = 0.012
// Where the pet stands from the character (tiles): to the character's left as the viewer sees it (+x), and a little
// nearer the viewer (+z).
const PET_AT = new THREE.Vector3(0.55, 0, 0.15)
// The models face +x (see `caveman`): turned a quarter round, they face the camera (+z).
const FACING_VIEWER = -Math.PI / 2
const FOV = 30
// How far round the camera looks down on them (radians).
const LOOK_DOWN = 0.22

export function createGearPreview(): GearPreview {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.setClearColor(0x000000, 0)
  const canvas = renderer.domElement
  canvas.classList.add('gear-canvas')

  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xfff1d6, 0x4a3a28, 1.6))
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.4)
  sun.position.set(-2, 4, 3)
  scene.add(sun)

  // Each on a stand of its own, which a drag turns.
  const character = new THREE.Group()
  const person = models.caveman()
  character.add(person)
  const pet = new THREE.Group()
  pet.position.copy(PET_AT)
  scene.add(character, pet)
  const turns = { character: 0, pet: 0 }
  const placeTurns = (): void => {
    character.rotation.y = FACING_VIEWER + turns.character
    pet.rotation.y = FACING_VIEWER + turns.pet
  }
  placeTurns()

  // Framed on the character (as tall as it is, a little more), with room at the side and front for the pet.
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50)
  const tall = new THREE.Box3().setFromObject(person).getSize(new THREE.Vector3()).y
  const middle = new THREE.Vector3(PET_AT.x * 0.45, tall * 0.48, PET_AT.z * 0.5)
  const distance = (tall * 0.68) / Math.tan(THREE.MathUtils.degToRad(FOV / 2))
  camera.position.set(middle.x, middle.y + Math.sin(LOOK_DOWN) * distance, middle.z + Math.cos(LOOK_DOWN) * distance)
  camera.lookAt(middle)

  const draw = (): void => {
    // (The materials are the world's, which light themselves by the fires round them and tint pictures by the time
    // of day: neither for this.)
    const fires = TILE_LIGHT.tileLightStrength.value
    const light = pictureLightNow()
    TILE_LIGHT.tileLightStrength.value = 0
    setPictureLight(1, 1, 1)
    renderer.render(scene, camera)
    TILE_LIGHT.tileLightStrength.value = fires
    setPictureLight(light.r, light.g, light.b)
  }

  // ---- turning by dragging

  const raycaster = new THREE.Raycaster()
  let turning: { which: 'character' | 'pet'; x: number; pointer: number } | undefined
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    const box = canvas.getBoundingClientRect()
    raycaster.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1), camera)
    const onPet = pet.children.length > 0 && raycaster.intersectObject(pet, true).length > 0
    turning = { which: onPet ? 'pet' : 'character', x: event.clientX, pointer: event.pointerId }
    canvas.setPointerCapture(event.pointerId)
    event.preventDefault()
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!turning || event.pointerId !== turning.pointer) return
    turns[turning.which] += (event.clientX - turning.x) * TURN_PER_PIXEL
    turning.x = event.clientX
    placeTurns()
    draw()
  })
  const stop = (event: PointerEvent): void => {
    if (turning?.pointer === event.pointerId) turning = undefined
  }
  canvas.addEventListener('pointerup', stop)
  canvas.addEventListener('pointercancel', stop)

  // ---- what it shows

  let shown = ''
  let petKind: string | undefined
  return {
    attach(holder) {
      holder.append(canvas)
      renderer.setSize(Math.max(1, holder.clientWidth), Math.max(1, holder.clientHeight))
      camera.aspect = Math.max(1, holder.clientWidth) / Math.max(1, holder.clientHeight)
      camera.updateProjectionMatrix()
      draw()
    },
    show(look) {
      const key = `${look.armor.join(',')}|${look.held}|${look.pet ?? ''}`
      if (key === shown) return
      shown = key
      wearArmor(person, look.armor)
      holdItem(person, look.held)
      poseArms(person, { id: 0, name: '', x: 0, y: 0, facing: 0, local: true, held: look.held, armor: look.armor }, 0)
      if (look.pet !== petKind) {
        petKind = look.pet
        pet.clear()
        if (look.pet) {
          const model = models.pet(look.pet)
          model.scale.setScalar(petDef(look.pet).size)
          pet.add(model)
        }
      }
      draw()
    },
    dispose() {
      canvas.remove()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
