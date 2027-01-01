import * as THREE from 'three'
import type { ShadowQuality } from '../settings.ts'
import { shadowMost, shadowTexels } from './view-quality.ts'

// The sun's shadows: a map of how far the sun sees over what is in view, drawn afresh each frame, that every surface
// looks itself up in.
//
// Their edges are clean lines, crisp however far the view is zoomed in. The map has more pixels to a tile than the
// screen draws (see view-quality.ts), and always the same ones over the same ground, so an edge does not crawl as the
// view moves. And an edge is not drawn as the map's pixels have it, in steps: how much of the shadow is within EDGE of
// the map's pixels round a point is worked out, which runs smoothly from none to all across the edge, and the shadow
// ends where it is half, over the width of a pixel of the screen.

// The shadows reach over the ground in view and what stands on it, up to TOP tiles high (nothing is taller), and MARGIN
// tiles past that. The map is a whole number of STEP pixels each way, made afresh only when it must grow or could
// shrink by more than a step (so not every frame as the view moves).
const TOP = 5
const MARGIN = 1
const STEP = 128
// How far round a point its shadow is looked at, in the map's pixels.
const EDGE = 3

// How three.js looks a point up in the map (its soft shadows, which are ours in place of its own).
const OURS = `
			vec2 at = shadowCoord.xy * shadowMapSize - 0.5;
			// How many of the map's pixels a pixel of the screen is across here.
			float across = max( 0.0001, length( vec4( dFdx( at ), dFdy( at ) ) ) * 0.7071 );
			vec2 base = floor( at );
			vec2 part = at - base;
			// The sixteen round it first: nearly everywhere they are all lit, or all in shadow, and that is that.
			float lit[ 36 ];
			float inner = 0.0;
			for ( int y = 1; y < 5; y ++ ) {
				for ( int x = 1; x < 5; x ++ ) {
					float one = texture2DCompare( shadowMap, ( base + vec2( float( x ) - 1.5, float( y ) - 1.5 ) ) / shadowMapSize, shadowCoord.z );
					lit[ y * 6 + x ] = one;
					inner += one;
				}
			}
			if ( inner < 0.5 || inner > 15.5 ) {
				shadow = inner / 16.0;
			} else {
				float sum = 0.0;
				for ( int y = 0; y < 6; y ++ ) {
					float down = ${EDGE.toFixed(1)} - abs( float( y ) - 2.0 - part.y );
					for ( int x = 0; x < 6; x ++ ) {
						float one = x > 0 && x < 5 && y > 0 && y < 5
							? lit[ y * 6 + x ]
							: texture2DCompare( shadowMap, ( base + vec2( float( x ) - 1.5, float( y ) - 1.5 ) ) / shadowMapSize, shadowCoord.z );
						sum += one * max( 0.0, down ) * max( 0.0, ${EDGE.toFixed(1)} - abs( float( x ) - 2.0 - part.x ) );
					}
				}
				float share = sum / ${(EDGE ** 4).toFixed(1)};
				shadow = clamp( ( share - 0.5 ) * max( 1.0, ${EDGE.toFixed(1)} / across ) + 0.5, 0.0, 1.0 );
			}
`
const chunks = THREE.ShaderChunk as Record<string, string>
const [START, END] = ['#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', '#elif defined( SHADOWMAP_TYPE_VSM )']
const whole = chunks.shadowmap_pars_fragment
const [from, to] = [whole.indexOf(START), whole.indexOf(END)]
if (from < 0 || to < from) throw new Error('three.js no longer looks shadows up as it did: see sun-shadows.ts')
chunks.shadowmap_pars_fragment = `${whole.slice(0, from + START.length)}\n${OURS}\n\t\t${whole.slice(to)}`

// The corners of the screen (as the camera has them: -1 to 1 each way).
const SCREEN_CORNERS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
]

export type SunShadows = {
  // Sets how good they are (or none).
  setQuality(quality: ShadowQuality): void
  // Lays the map over what `camera` has in view, before a frame is drawn; `pixels`, how many a tile is drawn across.
  fit(camera: THREE.Camera, pixels: number): void
}

export function sunShadows(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight, quality: ShadowQuality): SunShadows {
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const { shadow } = sun
  shadow.camera.near = 1
  shadow.camera.far = 120
  shadow.bias = -0.0008
  shadow.normalBias = 0.02
  let now: ShadowQuality = quality
  // (three.js makes the map afresh, its new size, when it has none.)
  const resize = (width: number, height: number): void => {
    if (width === shadow.mapSize.x && height === shadow.mapSize.y) return
    shadow.mapSize.set(width, height)
    shadow.map?.dispose()
    shadow.map = null
  }
  const setQuality = (to: ShadowQuality): void => {
    now = to
    sun.castShadow = to !== 'off'
    resize(STEP, STEP)
  }
  setQuality(quality)

  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const point = new THREE.Vector3()
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  // Each corner of the view, on the ground and TOP tiles over it, as the sun sees it (from the shadows' camera, at the
  // sun and looking at what the camera looks at, as three.js puts it each frame: see LightShadow.updateMatrices).
  // Whatever casts a shadow onto anything in view lies between it and the sun, so the sun sees that there too. Drawing
  // the shadows costs as much as drawing what casts them, so the less they cover the better.
  const fit = (camera: THREE.Camera, pixels: number): void => {
    const eye = shadow.camera
    eye.position.copy(sun.position)
    eye.lookAt(sun.target.position)
    eye.updateMatrixWorld()
    let left = Infinity
    let right = -Infinity
    let bottom = Infinity
    let top = -Infinity
    for (const [x, y] of SCREEN_CORNERS) {
      raycaster.setFromCamera(ndc.set(x, y), camera)
      for (const height of [0, TOP]) {
        plane.constant = -height
        const at = raycaster.ray.intersectPlane(plane, point)
        if (!at) continue
        at.applyMatrix4(eye.matrixWorldInverse)
        left = Math.min(left, at.x)
        right = Math.max(right, at.x)
        bottom = Math.min(bottom, at.y)
        top = Math.max(top, at.y)
      }
    }
    if (!Number.isFinite(left) || !Number.isFinite(bottom)) return
    const most = shadowMost(now)
    const wide = Math.max(right - left, top - bottom) + 2 * MARGIN
    const texels = Math.min(shadowTexels(now, pixels), most / wide)
    // The pixels it takes each way, in steps: grown at once, shrunk only by more than a step.
    const size = (tiles: number, was: number): number => {
      const needed = Math.min(most, Math.ceil(((tiles + 2 * MARGIN) * texels) / STEP) * STEP)
      return needed > was || needed < was - STEP ? needed : was
    }
    const width = size(right - left, shadow.mapSize.x)
    const height = size(top - bottom, shadow.mapSize.y)
    resize(width, height)
    // Its pixels lie where they would counted from the middle of the world, however the view has moved.
    const origin = point.set(0, 0, 0).applyMatrix4(eye.matrixWorldInverse)
    const onPixel = (at: number, zero: number): number => zero + Math.round((at - zero) * texels) / texels
    eye.left = onPixel((left + right - width / texels) / 2, origin.x)
    eye.right = eye.left + width / texels
    eye.bottom = onPixel((bottom + top - height / texels) / 2, origin.y)
    eye.top = eye.bottom + height / texels
    eye.updateProjectionMatrix()
  }
  return { setQuality, fit }
}
