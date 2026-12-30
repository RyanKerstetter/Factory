import * as THREE from 'three'
import { CHUNK_SIZE, windStrength, type Wind } from '@factory/shared'
import { TILE_LIGHT, TILE_LIGHT_GLSL } from './tile-light.ts'

// The open sea's own look: whitecaps, where the swell of it rises highest and breaks. They run before the wind, a crest
// of foam ahead and what is left of it behind, so they show which way it blows, and there are the more of them the harder
// it does. Nearer land they give way to the waves rolling in to it (see waves.ts). The swell is worked out as noise, so
// no two are alike and none come round again. (What the boats leave on the water is in wakes.ts.)

// What everything on the water is drawn by: the time (seconds); how bright it is by the light of the sky and the sun (see
// lighting.ts; the fires' and torches' light is added in the shaders); and the wind (which way, how strong, 0 to 1, and how
// far it has carried the waves: tiles).
export const SEA = {
  time: { value: 0 },
  light: { value: 1 },
  wind: { value: new THREE.Vector2(1, 0) },
  strength: { value: 0 },
  drift: { value: new THREE.Vector2(0, 0) },
}
let blownAt = 0
export function setSeaWind(wind: Wind | undefined): void {
  if (!wind) return
  SEA.wind.value.set(Math.cos(wind.angle), Math.sin(wind.angle))
  SEA.strength.value = windStrength(wind.speed)
  const now = performance.now() / 1000
  SEA.drift.value.addScaledVector(SEA.wind.value, wind.speed * RUNS * Math.min(0.1, now - blownAt))
  blownAt = now
}
// The colours of foam, where it is thick and where it is thin.
export const FOAM = 0xf4fbff
export const FROTH = 0xc4e2f2

// The size of the ground's pixels (see PIXELS_PER_TILE_3D), as everything on the water is drawn.
const PIXELS_PER_TILE = 8
// How fast they run before the wind, as a share of how fast it blows.
const RUNS = 0.08
// How far from land the first of them break, and how far there are as many as anywhere (tiles).
const WHITECAPS_FROM = 14
const WHITECAPS_FULL = 34

// Chance (0 to 1) for a point, and smooth noise (0 to 1) over the sea and in time.
export const NOISE_GLSL = `
  float hash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  // Smooth and never the same twice, over the sea and in time.
  float noise(vec3 p) {
    vec3 cell = floor(p);
    vec3 f = p - cell;
    f = f * f * (3.0 - 2.0 * f);
    vec4 low = vec4(hash(cell), hash(cell + vec3(1, 0, 0)), hash(cell + vec3(0, 1, 0)), hash(cell + vec3(1, 1, 0)));
    vec4 high = vec4(hash(cell + vec3(0, 0, 1)), hash(cell + vec3(1, 0, 1)), hash(cell + vec3(0, 1, 1)), hash(cell + vec3(1, 1, 1)));
    vec4 now = mix(low, high, f.z);
    vec2 row = mix(now.xz, now.yw, f.x);
    return mix(row.x, row.y, f.y);
  }
`

export function makeWhitecaps(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...SEA, ...TILE_LIGHT, foam: { value: new THREE.Color(FOAM) }, froth: { value: new THREE.Color(FROTH) } },
    vertexShader: `
      attribute float out_;
      varying float vOut;
      varying vec2 vWorld;
      varying vec3 vTileWorld;
      void main() {
        vOut = out_;
        vWorld = position.xz;
        vTileWorld = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform float light;
      uniform vec2 wind;
      uniform vec2 drift;
      uniform float strength;
      uniform vec3 foam;
      uniform vec3 froth;
      varying float vOut;
      varying vec2 vWorld;
      ${TILE_LIGHT_GLSL}
      ${NOISE_GLSL}
      float swell(vec2 q) {
        // (Bent, and each size of it turned its own way, so the squares the noise is made on do not show.)
        q += 0.45 * sin(q.yx * 1.3 + vec2(0.0, 2.0)) + 0.2 * sin(q.yx * 3.1 + vec2(4.0, 1.0));
        vec2 big = mat2(0.8, 0.6, -0.6, 0.8) * q;
        vec2 small = mat2(0.39, -0.92, 0.92, 0.39) * q;
        return 0.54 * noise(vec3(big * 0.55, time * 0.17)) + 0.46 * noise(vec3(small * 1.25 + 40.0, time * 0.31));
      }
      void main() {
        vec2 p = floor(vWorld * ${PIXELS_PER_TILE}.0);
        vec2 at = (p + 0.5) / ${PIXELS_PER_TILE}.0;
        // Some stretches of the sea are rougher than others, and which ones goes on changing.
        float rough = noise(vec3(at * 0.06, time * 0.02)) * 0.7 + noise(vec3(at * 0.17 + 9.0, time * 0.05)) * 0.3;
        float breaks = mix(0.75, 0.66, strength) - (rough - 0.5) * 0.45 + (1.0 - vOut) * 0.35;
        if (breaks > 0.95) discard;
        vec2 q = at - drift;
        float here = swell(q);
        if (here < breaks) discard;
        // The front of it, before the wind, is a crest; behind it the foam thins away.
        float grain = hash(vec3(p, 7.0));
        bool crest = swell(q + wind * 0.17) < breaks && grain < 0.9;
        bool tail = grain < 0.42 && swell(q + wind * (0.2 + 0.5 * grain)) < breaks;
        if (!crest && !tail) discard;
        vec3 lit = min(vec3(1.0), vec3(light) + tileFireOnGround(vWorld));
        gl_FragColor = vec4((crest ? foam : froth) * lit, 1.0);
        #include <colorspace_fragment>
      }
    `,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
}

// The whitecaps' part of a chunk of ground: a square over each tile of its deep sea (`deepAt`), `height` up, or one over
// all of it where no land is near; fewer of them break the nearer the land is (`distance`: see `landDistance`).
export function whitecapsOf(
  left: number,
  top: number,
  height: number,
  material: THREE.Material,
  distance: Float32Array | undefined,
  deepAt: (x: number, y: number) => boolean,
): THREE.Mesh | undefined {
  const positions: number[] = []
  const outs: number[] = []
  const outAt = (x: number, y: number): number => {
    if (!distance) return 1
    const share = (distance[(y - top) * (CHUNK_SIZE + 1) + x - left] - WHITECAPS_FROM) / (WHITECAPS_FULL - WHITECAPS_FROM)
    return Math.max(0, Math.min(1, share))
  }
  const square = (x: number, y: number, size: number): void => {
    for (const [cx, cy] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      positions.push(x + cx * size, height, y + cy * size)
      outs.push(outAt(x + cx * size, y + cy * size))
    }
  }
  const tiles: Array<{ x: number; y: number }> = []
  for (let y = top; y < top + CHUNK_SIZE; y++) for (let x = left; x < left + CHUNK_SIZE; x++) if (deepAt(x, y)) tiles.push({ x, y })
  if (!distance && tiles.length === CHUNK_SIZE * CHUNK_SIZE) square(left, top, CHUNK_SIZE)
  else for (const { x, y } of tiles) if (Math.max(outAt(x, y), outAt(x + 1, y), outAt(x, y + 1), outAt(x + 1, y + 1)) > 0) square(x, y, 1)
  if (positions.length === 0) return undefined
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('out_', new THREE.Float32BufferAttribute(outs, 1))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = 1
  return mesh
}
