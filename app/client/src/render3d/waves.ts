import * as THREE from 'three'
import { biomeSiteAt, CHUNK_SIZE, inDungeonDark, type Terrain } from '@factory/shared'
import { PIXELS_PER_TILE_3D } from './ground-colors.ts'
import { FOAM, FROTH, NOISE_GLSL, SEA } from './sea.ts'
import { TILE_LIGHT, TILE_LIGHT_GLSL } from './tile-light.ts'

// The waves rolling in to the land. Each is one line of foam all round an island, coming in from out on the deep sea to
// break on the shore, one every SURF_PERIOD seconds (a little sooner or later along the shore). Out on the deep only
// pieces of it break, here and there, more of them the harder the wind blows; over the shallows the pieces join up; and
// within SURF_REACH tiles of the land the whole line is white: the surf. Further than WAVES_REACH from any land there are
// none, and the sea's crests run before the wind instead (see sea.ts), the one giving way to the other in between.
//
// Drawn in pixels of the ground's size, on the water.

export const SURF_REACH = 2.6
const SURF_PERIOD = 3.4
// The share of its time a wave of the surf spends rolling in; the rest it washes over the shore.
const ROLLING = 0.72
export const WAVES_REACH = 36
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
          white = d <= wash && grain < left * 0.9 - d * 0.3;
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

// How far from the land each corner of a chunk's tiles is, in tiles (0 where it touches land, WAVES_REACH or more where
// none is near), rows from the north, CHUNK_SIZE + 1 a row; or undefined if none of the chunk is near any. As the crow
// flies, so the lines of the waves are smooth round a coast however ragged it is.
export function landDistance(terrain: Terrain, left: number, top: number): Float32Array | undefined {
  const { reach } = terrain
  const m = WAVES_REACH
  if (left > reach.right + m || left + CHUNK_SIZE < reach.left - m || top > reach.bottom + m || top + CHUNK_SIZE < reach.top - m) return undefined
  // The square of the distance, over the chunk's corners and those WAVES_REACH round it: along each row first, then
  // from those down each of the chunk's columns.
  const side = CHUNK_SIZE + 1
  const span = side + 2 * m
  const far = m * m
  const touches = new Uint8Array(span * span)
  let any = false
  for (let y = 0; y <= span; y++) {
    for (let x = 0; x <= span; x++) {
      const tx = left - m - 1 + x
      const ty = top - m - 1 + y
      if (!biomeSiteAt(terrain, tx, ty) && !inDungeonDark(tx, ty)) continue
      any = true
      // (The corners round this tile.)
      for (const cy of [y - 1, y]) for (const cx of [x - 1, x]) if (cx >= 0 && cy >= 0 && cx < span && cy < span) touches[cy * span + cx] = 1
    }
  }
  if (!any) return undefined
  const across = new Float32Array(span * side)
  for (let y = 0; y < span; y++) {
    let last = Number.NEGATIVE_INFINITY
    for (let x = 0; x < m + side; x++) {
      if (touches[y * span + x]) last = x
      if (x >= m) across[y * side + x - m] = Math.min(far, (x - last) ** 2)
    }
    last = Number.POSITIVE_INFINITY
    for (let x = span - 1; x >= m; x--) {
      if (touches[y * span + x]) last = x
      if (x < m + side) across[y * side + x - m] = Math.min(across[y * side + x - m], (last - x) ** 2)
    }
  }
  const distance = new Float32Array(side * side)
  let near = false
  for (let x = 0; x < side; x++) {
    for (let y = 0; y < side; y++) {
      let least = across[(y + m) * side + x]
      for (let step = 1; step * step < least; step++)
        least = Math.min(least, step * step + Math.min(across[(y + m - step) * side + x], across[(y + m + step) * side + x]))
      distance[y * side + x] = Math.sqrt(least)
      near ||= least < far
    }
  }
  return near ? distance : undefined
}

// How many tiles a side the squares are that the open water is drawn in (nearer the land, one each tile).
const BLOCK = 4

// The waves over a chunk: squares over its sea (`seaAt`) near the land, `height` up, each with how far from the land its
// corners are (`distance`: see `landDistance`), for the waves to roll in by. None where `hidden` says.
export function wavesOf(
  left: number,
  top: number,
  height: number,
  distance: Float32Array,
  seaAt: (x: number, y: number) => boolean,
  hidden: (x: number, y: number) => boolean,
): THREE.Mesh | undefined {
  const positions: number[] = []
  const corners: number[] = []
  const local: number[] = []
  const at = (x: number, y: number): number => distance[y * (CHUNK_SIZE + 1) + x]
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
      positions.push(left + x + cx * size, height, top + y + cy * size)
      corners.push(...c)
      local.push(cx * size, cy * size, size)
    }
  }
  for (let by = 0; by < CHUNK_SIZE; by += BLOCK) {
    for (let bx = 0; bx < CHUNK_SIZE; bx += BLOCK) {
      const tiles: Array<{ x: number; y: number }> = []
      for (let y = by; y < by + BLOCK; y++)
        for (let x = bx; x < bx + BLOCK; x++) if (seaAt(left + x, top + y) && !hidden(left + x, top + y)) tiles.push({ x, y })
      const open = tiles.length === BLOCK * BLOCK && tiles.every(({ x, y }) => at(x, y) > SURF_REACH + 2)
      if (open) square(bx, by, BLOCK)
      else for (const { x, y } of tiles) square(x, y, 1)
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
