import * as THREE from 'three'
import type { ItemId } from '@factory/shared'
import { isSmoothPicture } from '../ui/icon-files.ts'
import { iconUrl, subscribeIcons } from '../ui/icons.ts'

// Items drawn in the world by their icons: lying on the ground and held (a sprite, always facing the camera), or
// floating over a pedestal or an altar and spinning (a flat picture, seen from both sides, that turns).

const loader = new THREE.TextureLoader()
const textures = new Map<number, THREE.Texture>()
function itemTexture(item: number): THREE.Texture {
  let made = textures.get(item)
  if (!made) {
    made = new THREE.Texture()
    made.colorSpace = THREE.SRGBColorSpace
    loadPicture(made, item)
    textures.set(item, made)
  }
  return made
}

// Puts an item's picture (in the icon style shown) into its texture, once it loads: pixel art made bigger with hard
// edges, a bigger picture smoothly. (Either is made smaller in steps, three.js's way, so it does not shimmer.)
function loadPicture(texture: THREE.Texture, item: number): void {
  const url = iconUrl(item as ItemId)
  loader.load(url, (loaded) => {
    if (iconUrl(item as ItemId) !== url) return
    const image = loaded.image as HTMLImageElement
    const smooth = isSmoothPicture(image.naturalWidth || image.width)
    texture.image = image
    texture.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter
    texture.needsUpdate = true
  })
}

// When the icon style changes, every picture made so far is loaded again in it (the same textures, so what shows them
// shows the new pictures).
subscribeIcons(() => {
  for (const [item, texture] of textures) loadPicture(texture, item)
})

// The light the pictures are in (red, green, blue: see lighting.ts), as they are not lit by the world's lights: what
// players hold, by the light where the player is. (What lies on the ground, or floats over a pedestal, has a picture of
// its own, in the light where it is.)
const pictureLight = new THREE.Color(1, 1, 1)
export function setPictureLight(r: number, g: number, b: number): void {
  pictureLight.setRGB(r, g, b)
  for (const made of spriteMaterials.values()) made.color.copy(pictureLight)
  for (const made of planeMaterials.values()) made.color.copy(pictureLight)
}

const spriteMaterials = new Map<number, THREE.SpriteMaterial>()
// An item's picture as a sprite's (its icon under res/, or its stand-in).
export function itemMaterial(item: number): THREE.SpriteMaterial {
  let made = spriteMaterials.get(item)
  if (!made) {
    made = new THREE.SpriteMaterial({ map: itemTexture(item), transparent: true, alphaTest: 0.1 })
    made.color.copy(pictureLight)
    spriteMaterials.set(item, made)
  }
  return made
}

const planeMaterials = new Map<number, THREE.MeshBasicMaterial>()
const plane = new THREE.PlaneGeometry(1, 1)
// How big an item floating over a pedestal or an altar is (tiles across).
export const FLOATING_SIZE = 0.38

// An item's picture as a flat square (seen from both sides), to spin.
export function itemPlane(item: number, size = FLOATING_SIZE): THREE.Mesh {
  const mesh = new THREE.Mesh(plane, itemPlaneMaterial(item))
  mesh.scale.set(size, size, 1)
  return mesh
}

export function itemPlaneMaterial(item: number): THREE.MeshBasicMaterial {
  let made = planeMaterials.get(item)
  if (!made) {
    made = new THREE.MeshBasicMaterial({ map: itemTexture(item), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide })
    made.color.copy(pictureLight)
    planeMaterials.set(item, made)
  }
  return made
}

// The bob and spin of something floating, `now` in milliseconds, `salt` to set each one going at its own time: how far
// up (tiles) and how far round (radians).
export function floatingAt(now: number, salt: number): { lift: number; turn: number } {
  return { lift: Math.sin(now * 0.0028 + salt) * 0.05, turn: now * 0.0022 + salt }
}
