import * as THREE from 'three'
import { CHUNK_SIZE } from '@factory/shared'
import { PIXELS_PER_TILE_3D } from './ground-textures.ts'
import { FOAM, FROTH, NOISE_GLSL, SEA } from './sea.ts'
import { WAVES_REACH, type LandDistance } from './shoreline.ts'
import { TILE_LIGHT, TILE_LIGHT_GLSL } from './tile-light.ts'

// The waves rolling in to the land. Each is one line of foam all round an island, coming in from out on the deep sea to
// break on the shore, along the very edge of the water as it is painted (see shoreline.ts), one every SURF_PERIOD
// seconds (a little sooner or later along the shore). Out on the deep only pieces of it break, here and there, more of
// them the harder the wind blows; over the shallows the pieces join up; and within SURF_REACH tiles of the land the
// whole line is white: the surf. Further than WAVES_REACH from any land there are none, and the sea's crests run before
// the wind instead (see sea.ts), the one giving way to the other in between.
//
// Drawn in pixels of the ground's size, on the water.

const SURF_REACH = 2.6
const SURF_PERIOD = 3.4
// The share of its time a wave of the surf spends rolling in; the rest it washes over the shore.
const ROLLING = 0.72
// How far up over the sand it washes (tiles).
const RUNS_UP = 0.16
// How near the land the crests out at sea all roll in to it (tiles), and how far past the surf the line stays joined up.
export const WAVES_FULL = 18
const JOINED = 7

export const waveMaterial = new THREE.ShaderMaterial({
  uniforms: { ...SEA, ...TILE_LIGHT, foam: { value: new THREE.Color(FOAM) }, froth: { value: new THREE.Color(FROTH) } },
  vertexShader: `
    attribute vec4 corners;
    attribute vec3 local;
    varying vec4 vCorners;
    varying vec3 vLocal;
    varying vec2 vWorld;
    varying vec3 vTileWorld;
    void main() {
      vCorners = corners;
      vLocal = local;
      vWorld = position.xz;
      vTileWorld = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float time;
    uniform vec3 foam;
    uniform vec3 froth;
    uniform float light;
    uniform float strength;
    varying vec4 vCorners;
    varying vec3 vLocal;
    varying vec2 vWorld;
    ${TILE_LIGHT_GLSL}
    ${NOISE_GLSL}
    void main() {
      // One pixel of the ground's picture: its middle, and how far that is from the land (tiles).
      vec2 cell = min(floor(vLocal.xy * ${PIXELS_PER_TILE_3D}.0), vLocal.z * ${PIXELS_PER_TILE_3D}.0 - 1.0);
      vec2 f = (cell + 0.5) / (${PIXELS_PER_TILE_3D}.0 * vLocal.z);
      float d = mix(mix(vCorners.x, vCorners.y, f.x), mix(vCorners.z, vCorners.w, f.x), f.y);
      vec2 p = floor(vWorld * ${PIXELS_PER_TILE_3D}.0);
      float grain = hash(vec3(p, 3.0));
      vec2 q = p / ${PIXELS_PER_TILE_3D}.0;
      const float reach = ${SURF_REACH.toFixed(2)};
      // Each stretch of shore has its waves a little sooner or later than the next, and out at sea their line bends.
      float along = sin(q.x * 0.41 + q.y * 0.27) * 0.5 + sin(q.x * 0.11 - q.y * 0.47 + 1.7) * 0.5;
      float beat = time / ${SURF_PERIOD.toFixed(2)} + along * 0.22;
      float open = smoothstep(reach, reach + ${JOINED.toFixed(1)}, d);
      if (open > 0.0) beat += open * ((noise(vec3(q * 0.16, 5.0)) - 0.5) * 1.1 + (noise(vec3(q * 0.55, 9.0)) - 0.5) * 0.45);
      // The wave whose front last came by here: which one, and how far on past here it is (tiles).
      float since = beat - ${ROLLING.toFixed(2)} * (1.0 - d / reach);
      float wave = floor(since);
      float behind = (since - wave) * reach / ${ROLLING.toFixed(2)};
      float front = d - behind;
      bool white = false;
      bool dense = false;
      if (front > 0.0) {
        // Rolling in: a band of foam, thin and broken out at sea, thicker and whiter as it nears the land.
        float near = max(0.0, 1.0 - front / reach);
        float band = 0.24 + 0.34 * near;
        float most = 0.55 + 0.4 * near;
        if (open > 0.0) {
          // Which pieces of it break, no two waves' alike: the more it has to spare, the thicker the foam.
          float breaks = mix(0.0, mix(0.66, 0.56, strength), open) + smoothstep(${WAVES_FULL.toFixed(1)}, ${WAVES_REACH.toFixed(1)}, d) * 0.45;
          float spare = noise(vec3(q * 0.3, mod(wave, 997.0) * 7.31)) * 0.7 + noise(vec3(q * 0.9 + 20.0, mod(wave, 997.0) * 3.17)) * 0.3 - breaks;
          if (spare < 0.0) discard;
          band = mix(band, 0.2 + min(0.6, spare * 3.0), open);
          most = mix(most, 0.95, open);
        }
        if (behind <= band) {
          float inBand = behind / band;
          white = grain < most - mix(0.45, 0.75, open) * inBand;
          dense = inBand < 0.4 && grain < mix(0.5 + 0.4 * near, 0.8, open);
        }
      }
      if (!white && d < reach) {
        // Broken on the shore: a wash of froth over the shallows, thinning away.
        float phase = fract(beat);
        float left = 1.0 - (phase - ${ROLLING.toFixed(2)}) / ${(1 - ROLLING).toFixed(2)};
        if (left <= 1.0) {
          float wash = 0.35 + 0.5 * left;
          // (Up over the wet sand a little way too, and back.)
          white = d <= wash && d > -${RUNS_UP.toFixed(2)} * left && grain < left * 0.9 - abs(d) * 0.3;
          dense = white && d < wash * 0.5;
        }
      }
      if (!white) discard;
      // Lit as the water under it is: by the sky and the sun, and by fires and torches (so at night it is not black
      // on water a torch lights).
      vec3 lit = min(vec3(1.0), vec3(light) + tileFireOnGround(vWorld));
      gl_FragColor = vec4((dense ? foam : froth) * lit, 1.0);
      #include <colorspace_fragment>
    }
  `,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
})

// How many tiles a side the squares are that the open water is drawn in (nearer the land, one each tile).
const BLOCK = 4

// The waves over a chunk: squares over its sea (`seaAt`: and the land at its edge, which it runs in over) near the
// land, at the ground's height at each corner (`heightAt`), each with how far from the land its corners are
// (`distance`), for the waves to roll in by; by the shore, four to a tile, to follow its bends. None where `hidden`
// says.
export function wavesOf(
  left: number,
  top: number,
  heightAt: (x: number, y: number) => number,
  distance: LandDistance,
  seaAt: (x: number, y: number) => boolean,
  hidden: (x: number, y: number) => boolean,
): THREE.Mesh | undefined {
  const positions: number[] = []
  const corners: number[] = []
  const local: number[] = []
  const corner = (x: number, y: number): number => distance.corners[y * (CHUNK_SIZE + 1) + x]
  // (Each point is asked about by the four squares round it.)
  const known = new Map<number, number>()
  const at = (x: number, y: number): number => {
    if (Number.isInteger(x) && Number.isInteger(y)) return corner(x, y)
    const key = y * 2 * (CHUNK_SIZE * 2 + 1) + x * 2
    let far = known.get(key)
    if (far === undefined) known.set(key, (far = distance.at(x, y)))
    return far
  }
  // The ground halfway along a tile's side, or in its middle, on the line it is folded along.
  const ground = (x: number, y: number): number => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)]
    if (x === x0 && y === y0) return heightAt(left + x, top + y)
    if (x === x0) return (heightAt(left + x, top + y0) + heightAt(left + x, top + y0 + 1)) / 2
    if (y === y0) return (heightAt(left + x0, top + y) + heightAt(left + x0 + 1, top + y)) / 2
    return (heightAt(left + x0 + 1, top + y0) + heightAt(left + x0, top + y0 + 1)) / 2
  }
  const square = (x: number, y: number, size: number): void => {
    const c = [at(x, y), at(x + size, y), at(x, y + size), at(x + size, y + size)]
    if (Math.min(...c) >= WAVES_REACH) return
    for (const [cx, cy] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      positions.push(left + x + cx * size, ground(x + cx * size, y + cy * size), top + y + cy * size)
      corners.push(...c)
      local.push(cx * size, cy * size, size)
    }
  }
  for (let by = 0; by < CHUNK_SIZE; by += BLOCK) {
    for (let bx = 0; bx < CHUNK_SIZE; bx += BLOCK) {
      const tiles: Array<{ x: number; y: number }> = []
      for (let y = by; y < by + BLOCK; y++)
        for (let x = bx; x < bx + BLOCK; x++) if (seaAt(left + x, top + y) && !hidden(left + x, top + y)) tiles.push({ x, y })
      const open = tiles.length === BLOCK * BLOCK && tiles.every(({ x, y }) => corner(x, y) > SURF_REACH + 2)
      if (open) square(bx, by, BLOCK)
      else
        for (const { x, y } of tiles) {
          if (Math.min(corner(x, y), corner(x + 1, y), corner(x, y + 1), corner(x + 1, y + 1)) > SURF_REACH) square(x, y, 1)
          else for (const dy of [0, 0.5]) for (const dx of [0, 0.5]) square(x + dx, y + dy, 0.5)
        }
    }
  }
  if (positions.length === 0) return undefined
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('corners', new THREE.Float32BufferAttribute(corners, 4))
  geometry.setAttribute('local', new THREE.Float32BufferAttribute(local, 3))
  const mesh = new THREE.Mesh(geometry, waveMaterial)
  mesh.renderOrder = 1
  return mesh
}
