import assert from 'node:assert/strict'
import test from 'node:test'

// The page keeps its settings in localStorage, which node has not: a stand-in, emptied before each test.
const stored = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  },
})
const STORAGE_KEY = 'factory-game.settings'

const { Settings, DEFAULT_GRAPHICS, DEFAULT_BINDINGS } = await import('../app/client/src/settings.ts')

test('the graphics settings are the defaults when nothing is kept', () => {
  stored.clear()
  assert.deepEqual(new Settings().graphics, DEFAULT_GRAPHICS)
})

test('a setting no longer in the game, kept from before (smoothing the edges), is left out', () => {
  stored.clear()
  stored.set(STORAGE_KEY, JSON.stringify({ graphics: { antialias: false, shadows: 'low' } }))
  const graphics = new Settings().graphics as unknown as Record<string, unknown>
  assert.equal('antialias' in graphics, false)
  assert.equal(graphics.shadows, 'low')
})

test('settings kept from before the graphics settings load with the graphics defaults, and the keys as kept', () => {
  stored.clear()
  stored.set(STORAGE_KEY, JSON.stringify({ bindings: { ...DEFAULT_BINDINGS, map: ['KeyN', null] }, volumes: { master: 0.2 } }))
  const settings = new Settings()
  assert.deepEqual(settings.graphics, DEFAULT_GRAPHICS)
  assert.deepEqual(settings.binding('map'), ['KeyN', null])
  assert.equal(settings.volumes.master, 0.2)
})

test('kept graphics settings load as kept', () => {
  stored.clear()
  const kept = {
    icons: 'high',
    shadows: 'low',
    resolution: 0.75,
    frameLimit: 30,
    interfaceScale: 1.25,
    weather: 'reduced',
    fpsCounter: true,
    uiPack: 'material',
  }
  stored.set(STORAGE_KEY, JSON.stringify({ graphics: kept }))
  assert.deepEqual(new Settings().graphics, kept)
})

test('a kept graphics setting that cannot be is its default, each on its own (the interface size held to its range, 50% to 200%)', () => {
  stored.clear()
  stored.set(STORAGE_KEY, JSON.stringify({ graphics: { shadows: 'ultra', resolution: 0.3, interfaceScale: 9, frameLimit: 144, icons: 'high' } }))
  const graphics = new Settings().graphics
  assert.equal(graphics.shadows, DEFAULT_GRAPHICS.shadows)
  assert.equal(graphics.resolution, DEFAULT_GRAPHICS.resolution)
  assert.equal(graphics.frameLimit, DEFAULT_GRAPHICS.frameLimit)
  assert.equal(graphics.interfaceScale, 2)
  assert.equal(graphics.icons, 'high')
})

test('a graphics setting changed is kept, and whoever listens is told', () => {
  stored.clear()
  const settings = new Settings()
  let told = 0
  settings.subscribe(() => told++)
  settings.setGraphics({ shadows: 'off', fpsCounter: true })
  assert.equal(told, 1)
  assert.equal(settings.graphics.shadows, 'off')
  assert.equal(new Settings().graphics.shadows, 'off', 'kept for the next visit')
  assert.equal(new Settings().graphics.fpsCounter, true)
})

test('a graphics setting changed to one that cannot be is not taken', () => {
  stored.clear()
  const settings = new Settings()
  settings.setGraphics({ weather: 'stormy' as never, interfaceScale: 0.1 })
  assert.equal(settings.graphics.weather, DEFAULT_GRAPHICS.weather)
  assert.equal(settings.graphics.interfaceScale, 0.5)
})

test('the interface sizes a screen offers each draw a pixel of the icons as a whole number of its pixels', async () => {
  const { interfaceSteps } = await import('../app/client/src/settings.ts')
  // A screen's own scaling (Windows' display scaling, or a sharp laptop's): the icons are shown at least twice their
  // size, so the interface's size times it, times 2, is whole.
  assert.deepEqual(interfaceSteps(1), [0.5, 1, 1.5, 2])
  assert.deepEqual(interfaceSteps(1.25), [0.8, 1.2, 1.6, 2])
  assert.deepEqual(interfaceSteps(1.5), [0.6667, 1, 1.3333, 1.6667, 2])
  assert.deepEqual(interfaceSteps(2), [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2])
  assert.deepEqual(interfaceSteps(0), [0.5, 1, 1.5, 2], 'a screen that says nothing is taken as 1')
})

test('the interface is drawn at the size the screen offers nearest the one chosen', async () => {
  const { interfaceScaleOn } = await import('../app/client/src/settings.ts')
  assert.equal(interfaceScaleOn(1, 1.25), 0.8, '100% on a screen scaled 125%')
  assert.equal(interfaceScaleOn(1.6, 1.25), 1.6)
  assert.equal(interfaceScaleOn(1.4, 1), 1.5)
  assert.equal(interfaceScaleOn(1.8, 1), 2)
  assert.equal(interfaceScaleOn(1, 2), 1)
  assert.equal(interfaceScaleOn(1.25, 1), 1, 'halfway between two: the smaller')
})

test('the UI pack is Gray unless set; a kept value that cannot be a pack is Gray; Reset puts Gray back', () => {
  stored.clear()
  const settings = new Settings()
  assert.equal(settings.graphics.uiPack, 'gray')
  settings.setGraphics({ uiPack: 'material' })
  assert.equal(new Settings().graphics.uiPack, 'material', 'kept for the next visit')
  // (A pack is a folder's name: what cannot be one is Gray. One with no such folder the page draws as Gray.)
  for (const kept of [42, '', '../material', 'Not a folder']) {
    stored.set(STORAGE_KEY, JSON.stringify({ graphics: { uiPack: kept } }))
    assert.equal(new Settings().graphics.uiPack, 'gray', JSON.stringify(kept))
  }
  settings.resetGraphics()
  assert.equal(settings.graphics.uiPack, 'gray')
})

test('the graphics settings put back to their defaults', () => {
  stored.clear()
  const settings = new Settings()
  settings.setGraphics({ icons: 'high', shadows: 'off', interfaceScale: 1.5 })
  settings.resetGraphics()
  assert.deepEqual(settings.graphics, DEFAULT_GRAPHICS)
  assert.deepEqual(new Settings().graphics, DEFAULT_GRAPHICS)
})

test('a high resolution icon is taken from res/high-res-icons/ at the same path, and the pixel one where it has none', async () => {
  const { iconPath } = await import('../app/client/src/ui/icon-files.ts')
  const has = (path: string): boolean => path === 'high-res-icons/materials/rope.png'
  assert.equal(iconPath('icons/materials/rope.png', 'high', has), 'high-res-icons/materials/rope.png')
  assert.equal(iconPath('icons/materials/maple-log.png', 'high', has), 'icons/materials/maple-log.png')
  assert.equal(iconPath('icons/materials/rope.png', 'pixel', has), 'icons/materials/rope.png')
  assert.equal(
    iconPath('pictures/rope.png', 'high', () => true),
    'pictures/rope.png',
    'only what is under icons/ has a high resolution one',
  )
})

test('a picture wider than pixel art is drawn smooth, pixel art with hard edges', async () => {
  const { isSmoothPicture } = await import('../app/client/src/ui/icon-files.ts')
  assert.equal(isSmoothPicture(16), false)
  assert.equal(isSmoothPicture(32), false)
  assert.equal(isSmoothPicture(256), true)
  assert.equal(isSmoothPicture(1024), true)
})

test('the render resolution is a share of the screen pixels the 3D view draws, at most 2 to a CSS pixel', async () => {
  const { pixelRatioFor } = await import('../app/client/src/render3d/view-quality.ts')
  assert.equal(pixelRatioFor(1, 1), 1)
  assert.equal(pixelRatioFor(1, 3), 2)
  assert.equal(pixelRatioFor(0.5, 2), 1)
  assert.equal(pixelRatioFor(0.75, 0), 0.75, 'a screen that says nothing is taken as 1')
})

test('with a frame rate limit, a frame is drawn only when its time has come', async () => {
  const { frameDue } = await import('../app/client/src/render3d/view-quality.ts')
  // A 60 Hz screen: a frame every 16.7 ms, give or take.
  assert.equal(frameDue(1000, 1000, 0), true, 'no limit: every frame')
  assert.equal(frameDue(1016, 1000, 60), true)
  assert.equal(frameDue(1016, 1000, 30), false)
  assert.equal(frameDue(1033, 1000, 30), true)
})

test('low shadows keep half as many of their pixels to a tile as high ones, and none are kept when off', async () => {
  const { shadowTexels } = await import('../app/client/src/render3d/view-quality.ts')
  assert.ok(shadowTexels('high', 56) >= 56, 'no fewer than the screen draws')
  assert.equal(shadowTexels('low', 56), shadowTexels('high', 56) / 2)
  assert.equal(shadowTexels('off', 56), 0)
})

test("the shadow map's pixels stay where they are over the ground as the view moves, so no edge of a shadow crawls", async () => {
  const THREE = await import('three')
  const { sunShadows } = await import('../app/client/src/render3d/sun-shadows.ts')
  const sun = new THREE.DirectionalLight()
  const camera = new THREE.OrthographicCamera(-20, 20, 12, -12, 0.1, 240)
  const shadows = sunShadows({ shadowMap: {} } as unknown as InstanceType<typeof THREE.WebGLRenderer>, sun, 'high')
  // Where a point of the ground falls on the map, in its pixels, with the view over `x`, `z`.
  const pixelOf = (x: number, z: number): { x: number; y: number } => {
    camera.position.set(x, 60, z + 50)
    camera.lookAt(x, 0, z)
    camera.updateMatrixWorld()
    sun.target.position.set(x, 0, z)
    sun.position.set(x - 25, 45, z + 30)
    shadows.fit(camera, 48)
    const on = new THREE.Vector3(103.3, 0, -47.7).project(sun.shadow.camera)
    return { x: ((on.x + 1) / 2) * sun.shadow.mapSize.x, y: ((on.y + 1) / 2) * sun.shadow.mapSize.y }
  }
  const from = pixelOf(100, -50)
  for (let step = 1; step < 20; step++) {
    const now = pixelOf(100 + step * 0.171, -50 + step * 0.093)
    for (const off of [now.x - from.x, now.y - from.y]) assert.ok(Math.abs(off - Math.round(off)) < 0.01, `moved by ${off} pixels`)
  }
})
