import * as THREE from 'three'
import { lookAtThinWalls } from './dungeon-walls.ts'
import { cameraPitch, PX_PER_TILE, VIEW_HEIGHT, type TileBounds } from '../camera.ts'
import { DEFAULT_GRAPHICS, type Graphics } from '../settings.ts'
import type { GameView, ViewStats } from './game-view.ts'
import { Lighting } from './lighting.ts'
import { sunShadows } from './sun-shadows.ts'
import { frameDue, pixelRatioFor } from './view-quality.ts'
import { WorldScene } from './world-scene.ts'

// How many screen pixels a tile is across at a zoom of 1, on a view VIEW_HEIGHT pixels tall (2560 × 1440). Every view
// shows as much of the world from top to bottom as that one does, whatever its size (or the display's scaling), and
// as much more or less across as it is wider or narrower: a tile is PX_PER_TILE × (its height / VIEW_HEIGHT) across.
// The camera looks from straight south and above, so the world's grid runs square with the screen (north is up), at an
// angle that levels off as you zoom in (see cameraPitch in camera.ts).
const CAMERA_DISTANCE = 80
// The 3D view: the world in low-poly 3D (see models.ts), seen from above at an angle through an orthographic camera,
// lit by the sun with shadows. Things on the ground (indicators, tile frames) are painted onto it (see paint.ts);
// names and damage numbers are words that face the screen. It is drawn as the Graphics settings say (see
// `setGraphics`).
export async function createThreeView(stage: HTMLElement, graphics: Readonly<Graphics> = DEFAULT_GRAPHICS): Promise<GameView> {
  let settings: Graphics = { ...graphics }
  // (Its edges are not smoothed: hard edges suit the low-poly world and its pixel art.)
  const renderer = new THREE.WebGLRenderer({ antialias: false })
  renderer.setPixelRatio(pixelRatioFor(settings.resolution, window.devicePixelRatio))
  renderer.setClearColor(0x19140f)
  const canvas = renderer.domElement
  canvas.style.display = 'block'
  stage.replaceChildren(canvas)

  let width = Math.max(1, stage.clientWidth)
  let height = Math.max(1, stage.clientHeight)
  renderer.setSize(width, height)
  const resize = new ResizeObserver(() => {
    width = Math.max(1, stage.clientWidth)
    height = Math.max(1, stage.clientHeight)
    renderer.setSize(width, height)
    picked.clear()
    seen = undefined
  })
  resize.observe(stage)

  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, CAMERA_DISTANCE * 3)
  const sky = new THREE.HemisphereLight(0xfff1d6, 0x4a3a28, 1.6)
  scene.add(sky)
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.4)
  const shadows = sunShadows(renderer, sun, settings.shadows)
  scene.add(sun, sun.target)

  const world = new WorldScene(scene)
  // Day and night (see lighting.ts).
  const lighting = new Lighting(sky, sun)
  let focus = { x: 0, y: 0 }
  let zoom = 1
  let pxPerTile = PX_PER_TILE
  // What `pick` found for each point, and the tiles in view, until the camera moves or the page is resized.
  const picked = new Map<string, { x: number; y: number }>()
  let seen: TileBounds | undefined
  let stats: ViewStats = { renderMs: 0, calls: 0, triangles: 0, fps: 0 }
  const raycaster = new THREE.Raycaster()
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

  let frameCallback: (() => void) | undefined
  let raf = 0
  let destroyed = false
  // When the last frame was drawn (for the frame rate limit), and the frames drawn since `countSince` (counted each
  // second, for the frames a second).
  let drawnAt = Number.NEGATIVE_INFINITY
  let counted = 0
  let countSince = performance.now()
  let fps = 0
  const loop = (now: number): void => {
    if (destroyed) return
    if (frameDue(now, drawnAt, settings.frameLimit)) {
      drawnAt = now
      frameCallback?.()
      const before = performance.now()
      renderer.render(scene, camera)
      counted++
      if (now - countSince >= 1000) {
        fps = Math.round((counted * 1000) / (now - countSince))
        counted = 0
        countSince = now
      }
      stats = { renderMs: performance.now() - before, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fps }
    }
    raf = requestAnimationFrame(loop)
  }

  const view: GameView = {
    canvas,
    look(at, newZoom) {
      focus = at
      zoom = newZoom
      pxPerTile = PX_PER_TILE * zoom * (height / VIEW_HEIGHT)
      const halfWidth = width / 2 / pxPerTile
      const halfHeight = height / 2 / pxPerTile
      camera.left = -halfWidth
      camera.right = halfWidth
      camera.top = halfHeight
      camera.bottom = -halfHeight
      camera.updateProjectionMatrix()
      const target = new THREE.Vector3(at.x, 0, at.y)
      const pitch = cameraPitch(zoom)
      lookAtThinWalls(pitch)
      camera.position.copy(target).add(new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(CAMERA_DISTANCE))
      camera.lookAt(target)
      camera.updateMatrixWorld()
      sun.position.copy(target).addScaledVector(lighting.from, 60)
      sun.target.position.copy(target)
      sun.target.updateMatrixWorld()
      picked.clear()
      seen = undefined
    },
    // What is under the point: a thing standing there (a tree's canopy is the tree's tile, an animal is where it
    // stands), or else the ground.
    pick(point) {
      const key = `${point.x},${point.y}`
      const known = picked.get(key)
      if (known) return known
      const ndc = new THREE.Vector2((point.x / width) * 2 - 1, -(point.y / height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      let found: { x: number; y: number } | undefined
      const hit = raycaster.intersectObjects(world.pickable, true)[0]
      if (hit) {
        let object: THREE.Object3D | null = hit.object
        while (object && !object.userData.spot) object = object.parent
        const spot = object?.userData.spot as { x: number; y: number } | undefined
        if (spot) found = { ...spot }
      }
      if (!found) {
        const at = raycaster.ray.intersectPlane(ground, new THREE.Vector3())
        found = at ? { x: at.x, y: at.z } : { ...focus }
      }
      picked.set(key, found)
      return found
    },
    aim(point) {
      const ndc = new THREE.Vector2((point.x / width) * 2 - 1, -(point.y / height) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const at = raycaster.ray.intersectPlane(ground, new THREE.Vector3())
      return at ? { x: at.x, y: at.z } : { ...focus }
    },
    project(at, up) {
      const on = new THREE.Vector3(at.x, up, at.y).project(camera)
      return { x: ((on.x + 1) / 2) * width, y: ((1 - on.y) / 2) * height }
    },
    visible(): TileBounds {
      if (seen) return seen
      const corners = [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: 0, y: height },
        { x: width, y: height },
      ].map((corner) => {
        const ndc = new THREE.Vector2((corner.x / width) * 2 - 1, -(corner.y / height) * 2 + 1)
        raycaster.setFromCamera(ndc, camera)
        return raycaster.ray.intersectPlane(ground, new THREE.Vector3()) ?? new THREE.Vector3(focus.x, 0, focus.y)
      })
      // Tall things standing past the bottom of the screen reach up into it, so a few more tiles all round.
      const margin = 3
      seen = {
        left: Math.floor(Math.min(...corners.map((c) => c.x))) - margin,
        right: Math.ceil(Math.max(...corners.map((c) => c.x))) + margin,
        top: Math.floor(Math.min(...corners.map((c) => c.z))) - margin,
        bottom: Math.ceil(Math.max(...corners.map((c) => c.z))) + margin,
      }
      return seen
    },
    draw(frame) {
      // The light first: how bright the world is where each item lies is the lighting's.
      lighting.update(frame)
      // In the depth of the night the sun gives no light, so its shadows (drawn afresh every frame, and the dearest part
      // of a frame for the computer) would not show: they are not drawn until it does again.
      sun.shadow.autoUpdate = sun.intensity > 0
      if (sun.castShadow && sun.shadow.autoUpdate) shadows.fit(camera, pxPerTile * renderer.getPixelRatio())
      world.update(frame, view.visible(), camera, pxPerTile, (x, z) => lighting.lightAt(x, z))
    },
    start(frame) {
      frameCallback = frame
      raf = requestAnimationFrame(loop)
    },
    setGraphics(next) {
      const was = settings
      settings = { ...next }
      if (settings.resolution !== was.resolution) {
        renderer.setPixelRatio(pixelRatioFor(settings.resolution, window.devicePixelRatio))
        renderer.setSize(width, height)
      }
      if (settings.shadows !== was.shadows) shadows.setQuality(settings.shadows)
    },
    describe() {
      return `3D, ${Math.round(pxPerTile)} px a tile, ${width}×${height} at ${renderer.getPixelRatio()}×`
    },
    stats() {
      return stats
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(raf)
      resize.disconnect()
      world.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
  return view
}
