import * as THREE from 'three'
import { airTemperatureAt, BIOMES, BOSS_AIR, dungeonSlotAt, inBossRooms, SNOW_STARTS_AT, type Terrain } from '@factory/shared'
import type { TileBounds } from '../camera.ts'

// Snow falling in the world: flakes in the air over the ground in view, each falling to the ground and blown along by
// the wind as it goes (and on the ground, melting away over MELT seconds), so they stay where they are as the view moves, and what stands in front of one hides it. It
// snows as hard as the air is cold where each flake is (see `snowIntensity`): none in the warm, a few slow flakes
// drifting down where it first gets cold enough, thicker and faster and whipped about harder the colder it gets, and
// at the coldest a full snowstorm; so the snowline shows from outside it. None in the dungeons, but for the frost lich's
// rooms while it is fought, as their air grows colder and colder (`hallAir`: see the server's Dungeons.airAt). The flakes are as
// bright as the sky's light (dimmed at night: see lighting.ts). Each is a six-armed crystal, every one a little
// different (its arms' thickness, where its side branches are and how long, its middle) and turning slowly as it falls,
// each its own way; one too small to show that is a round dot.
// (The white haze at the edges of the view in the deep cold is the page's: see ui/snowstorm-view.ts.)

// How heavy the snow is (0 to 1) in air of a temperature: from none where it is just cold enough to snow
// (SNOW_STARTS_AT) to a full snowstorm in the coldest air anywhere (the coldest biome's far side), evenly between.
const COLDEST_AIR = Math.min(...BIOMES.map((biome) => biome.temperature.core))
export function snowIntensity(temperature: number): number {
  return Math.max(0, Math.min(1, (SNOW_STARTS_AT - temperature) / (SNOW_STARTS_AT - COLDEST_AIR)))
}
// And in the frost lich's rooms as it is fought, on a scale of their own: none as the fight starts (their air at
// BOSS_AIR), heavier as they grow colder, to a full snowstorm once they are as cold as the coldest air anywhere.
export function hallSnowIntensity(temperature: number): number {
  return Math.max(0, Math.min(1, (BOSS_AIR - temperature) / (BOSS_AIR - COLDEST_AIR)))
}

// The most flakes there are at once, and how many there are to a tile of ground in a full snowstorm; how thick it is
// at a lesser intensity is that to the power of DENSITY_CURVE, so it thins out fast towards the warm.
const MAX_FLAKES = 14000
const PER_TILE = 9
const DENSITY_CURVE = 1.6
// How many places across the view each way how thick it snows is looked at, for how many flakes there are.
const THICKNESS_SAMPLES = 9
// How high (tiles) they are in the air at most; and how much further south than the ground in view they fall, so the
// view is full of them even at its top edge (a flake high up shows further up the screen than the ground under it).
const TOP = 3.4
const SOUTH = 6
// How fast they fall (tiles a second), in the lightest snow and the heaviest; how hard the wind blows them along
// (tiles a second, to the east), the same; how much they sway.
const FALL = [0.45, 3.2] as const
const WIND = [0.15, 9] as const
const SWAY = 0.3
// In a storm the flakes are whipped about as well as blown along: how hard at the most (tiles a second, as a sway),
// growing with the square of the intensity, so only the heavy snow swirls.
const WHIP = 2.6
// How big a flake is (tiles across): from the smallest to the biggest.
const SIZE = [0.02, 0.1] as const
// How high a flake lying on the ground is drawn (tiles): half the biggest flake's size above it, so the ground does not
// cut its round picture in half.
const GROUND = SIZE[1] / 2
// How many flakes may try to start each frame (each tries where it would be, and starts as often as it snows there).
const STARTS_PER_FRAME = 2500
// How long (seconds) a new flake takes to fade in, and one on the ground to melt away.
const FADE_IN = 0.35
const MELT = 0.2
// How much brighter a flake is than a white surface in the same light (as it catches the light from every side), so it
// stands out against the snow on the ground as much at dusk as by day (full white at most).
const FLAKE_BRIGHTER = 1.6
// How bright the soft rim round each flake is, as a share of its white middle: darker than the snow on the ground, so a
// flake falling over snow still shows.
const RIM = 0.55
// How fast a flake turns as it falls, at most (radians a second, either way); how much its sway differs from the next
// one's (a share either way); and how much less bright it can be than the brightest.
const SPIN = 1.4
const SWAY_VARIES = 0.4
const SHADE_VARIES = 0.15

const VERTEX = `
attribute float size;
attribute float alpha;
attribute float turn;
attribute float kind;
uniform float scale;
varying float vAlpha;
varying float vTurn;
varying float vKind;
varying float vPixels;
void main() {
  vAlpha = alpha;
  vTurn = turn;
  vKind = kind;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vPixels = max(1.5, size * scale);
  gl_PointSize = vPixels;
}
`
const FRAGMENT = `
uniform vec3 light;
uniform float rim;
varying float vAlpha;
varying float vTurn;
varying float vKind;
varying float vPixels;
// How far a point is from a line from a to b.
float toLine(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r >= 1.0) discard;
  // A round dot, solid to most of the way out and soft only at its edge (a flake soft all over shows what is behind it
  // through it, and looks as blue as the snow it is over): what a flake too small to show its arms is.
  float disc = 1.0 - smoothstep(0.55, 1.0, r * r);
  // A six-armed crystal, turned its own way: folded into one half of one arm's sixth of the circle, so one arm and its
  // branches on one side draw all of them. Each flake its own (\`kind\`, 0 to 1): its arms' thickness, where its two
  // pairs of side branches are and how long, and its middle.
  float c = cos(vTurn);
  float s = sin(vTurn);
  vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  float sixth = 1.0471976;
  float a = mod(atan(q.y, q.x) + sixth * 0.5, sixth) - sixth * 0.5;
  q = vec2(cos(a), abs(sin(a))) * r;
  float pixel = 2.0 / vPixels;
  float thick = max(mix(0.035, 0.065, fract(vKind * 7.31)), pixel * 0.6);
  float first = mix(0.3, 0.45, fract(vKind * 3.17));
  float firstLong = mix(0.24, 0.4, fract(vKind * 5.71));
  float second = first + mix(0.2, 0.28, fract(vKind * 11.3));
  float secondLong = firstLong * mix(0.5, 0.8, fract(vKind * 2.53));
  vec2 out60 = vec2(0.5, 0.866);
  float d = toLine(q, vec2(0.0), vec2(0.9, 0.0));
  d = min(d, toLine(q, vec2(first, 0.0), vec2(first, 0.0) + out60 * firstLong));
  d = min(d, toLine(q, vec2(second, 0.0), vec2(second, 0.0) + out60 * secondLong));
  // Its middle: a little six-sided plate.
  d = min(d, max(0.0, q.x - mix(0.06, 0.13, fract(vKind * 13.7))));
  // Its edges smoothed over about a pixel.
  float crystal = 1.0 - smoothstep(thick, thick + pixel * 1.2, d);
  float shape = mix(disc, crystal, smoothstep(9.0, 14.0, vPixels));
  // A soft grey rim round it (about a pixel, more on a bigger flake), so it shows against white snow on the ground as
  // well as against rock: its white middle, inside the rim, and the rim round it a share (RIM) as bright.
  float rimWidth = max(pixel * 1.4, 0.16);
  float discMiddle = 1.0 - smoothstep(0.55 - rimWidth, 1.0 - rimWidth, r * r + rimWidth * 0.5);
  float crystalMiddle = 1.0 - smoothstep(max(0.0, thick - pixel * 0.9), thick, d);
  float middle = mix(discMiddle, crystalMiddle, smoothstep(9.0, 14.0, vPixels));
  float outline = 1.0 - smoothstep(thick + pixel * 0.6, thick + pixel * 2.0, d);
  float outer = max(shape, mix(disc, outline, smoothstep(9.0, 14.0, vPixels)));
  gl_FragColor = vec4(light * mix(rim, 1.0, middle), vAlpha * outer);
  // (Its light worked out as a lit surface's is, then made the screen's colour the same way: so at dusk a flake is as
  // much darker as the snow on the ground under it, not darker still.)
  #include <colorspace_fragment>
}
`

// How bright the flakes are: white in the sky's light where the player is (see lighting.ts; 0 to 1, a share of full
// daylight), FLAKE_BRIGHTER times as bright as a white surface in it.
const snowUniforms = { scale: { value: 1 }, light: { value: new THREE.Color(1, 1, 1) }, rim: { value: RIM } }
export function setSnowLight(level: number): void {
  const lit = Math.min(1, level * FLAKE_BRIGHTER)
  snowUniforms.light.value.setRGB(lit, lit, lit)
}

// How much of the snow falls, as a share of all of it (the Graphics settings's weather effects: see view-quality.ts).
let snowAmount = 1
export function setSnowAmount(amount: number): void {
  snowAmount = amount
}

export class Snowfall {
  readonly points: THREE.Points
  private readonly geometry = new THREE.BufferGeometry()
  private readonly position = new Float32Array(MAX_FLAKES * 3)
  private readonly size = new Float32Array(MAX_FLAKES)
  private readonly alpha = new Float32Array(MAX_FLAKES)
  // Each flake's crystal: which way it is turned (radians), and its own look (0 to 1: see the shader).
  private readonly turn = new Float32Array(MAX_FLAKES)
  private readonly kind = new Float32Array(MAX_FLAKES)
  // How fast it turns (radians a second), how bright it is (a share of the brightest), and how much it sways (a share of
  // SWAY).
  private readonly spin = new Float32Array(MAX_FLAKES)
  private readonly shade = new Float32Array(MAX_FLAKES)
  private readonly sway = new Float32Array(MAX_FLAKES)
  // Each flake: whether it is falling, how hard it snows where it started (0 to 1), how fast it falls, its sway's
  // phase, and how long it has been falling (seconds).
  private readonly live = new Uint8Array(MAX_FLAKES)
  private readonly strength = new Float32Array(MAX_FLAKES)
  private readonly speed = new Float32Array(MAX_FLAKES)
  private readonly phase = new Float32Array(MAX_FLAKES)
  private readonly age = new Float32Array(MAX_FLAKES)
  // How long each has lain on the ground (seconds), melting away; below 0 while it is still in the air.
  private readonly landed = new Float32Array(MAX_FLAKES)
  // How hard it snows on each tile, as worked out (it never changes for a world): by "x,y". (The frost lich's rooms are
  // not kept in it: their cold changes as it is fought.)
  private readonly snowOn = new Map<string, number>()
  private terrain: Terrain | undefined
  private thickness: { key: string; mean: number; most: number } | undefined
  private at: number | undefined
  private time = 0

  constructor() {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('turn', new THREE.BufferAttribute(this.turn, 1).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('kind', new THREE.BufferAttribute(this.kind, 1).setUsage(THREE.DynamicDrawUsage))
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: snowUniforms,
      transparent: true,
      depthWrite: false,
    })
    this.points = new THREE.Points(this.geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 15
    // A flake's size is in tiles: as many pixels across as a tile is on the screen, worked out as it is drawn.
    const drawing = new THREE.Vector2()
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      if (!(camera instanceof THREE.OrthographicCamera)) return
      renderer.getDrawingBufferSize(drawing)
      snowUniforms.scale.value = (drawing.y * camera.zoom) / (camera.top - camera.bottom)
    }
    this.points.visible = false
  }

  // The flakes for this frame, over the ground in view (`bounds`, tiles), at `now` (ms); `hallAir`, while the
  // frost lich is fought, how cold its rooms are (°C).
  update(terrain: Terrain | undefined, bounds: TileBounds, now: number, hallAir?: number): void {
    const seconds = this.at === undefined ? 0 : Math.min(0.1, Math.max(0, (now - this.at) / 1000))
    this.at = now
    this.time += seconds
    if (terrain !== this.terrain) {
      this.terrain = terrain
      this.snowOn.clear()
      this.live.fill(0)
    }
    if (!terrain) {
      this.points.visible = false
      return
    }
    const left = bounds.left
    const right = bounds.right + 1
    const top = bounds.top
    const bottom = bounds.bottom + 1 + SOUTH
    // How many flakes: as many as the ground in view holds, as thick as it snows over it (sampled across it); and where
    // each starts, as often as it snows there compared with the heaviest snow in view.
    const thickness = this.thicknessOver(terrain, left, right, top, bottom, hallAir)
    const wanted = Math.min(MAX_FLAKES, Math.round((right - left) * (bottom - top) * PER_TILE * thickness.mean * snowAmount))
    // The wind gusts, the same for every flake (each blown as hard as it snows where it is).
    const gust = 0.6 + 0.4 * Math.sin(this.time * 0.7) * Math.sin(this.time * 1.9 + 1)
    let starts = STARTS_PER_FRAME
    let shown = 0
    for (let i = 0; i < wanted; i++) {
      if (!this.live[i]) {
        if (starts-- <= 0) continue
        // A spot in view: it starts there as often as it snows there.
        const x = left + Math.random() * (right - left)
        const z = top + Math.random() * (bottom - top)
        const strength = this.snowAt(terrain, x, z, hallAir)
        if (strength <= 0 || Math.random() * thickness.most > Math.pow(strength, DENSITY_CURVE)) continue
        this.live[i] = 1
        this.strength[i] = strength
        this.speed[i] = (FALL[0] + (FALL[1] - FALL[0]) * strength) * (0.75 + Math.random() * 0.5)
        this.phase[i] = Math.random() * Math.PI * 2
        this.age[i] = 0
        this.landed[i] = -1
        this.position[i * 3] = x
        this.position[i * 3 + 1] = Math.random() * TOP
        this.position[i * 3 + 2] = z
        this.size[i] = SIZE[0] + (SIZE[1] - SIZE[0]) * Math.random() * Math.random()
        this.turn[i] = Math.random() * Math.PI * 2
        this.kind[i] = Math.random()
        this.spin[i] = (Math.random() * 2 - 1) * SPIN
        this.shade[i] = 1 - Math.random() * SHADE_VARIES
        this.sway[i] = 1 + (Math.random() * 2 - 1) * SWAY_VARIES
      }
      // Falling, blown along by the wind and swaying; on the ground, lying still and melting away; melted, or out of
      // view, gone (to start again elsewhere).
      const strength = this.strength[i]
      this.age[i] += seconds
      if (this.landed[i] < 0) {
        const wind = (WIND[0] + (WIND[1] - WIND[0]) * Math.pow(strength, 1.5)) * gust
        // Swaying as it drifts; in a storm whipped about too, faster and harder the heavier it is.
        const sway = (SWAY + WHIP * strength * strength) * this.sway[i]
        const whirl = 2 + 5 * strength * strength
        this.position[i * 3] += (wind + Math.sin(this.time * whirl + this.phase[i]) * sway) * seconds
        this.position[i * 3 + 1] -= this.speed[i] * (1 + 0.35 * strength * Math.sin(this.time * whirl * 0.7 + this.phase[i] * 1.3)) * seconds
        this.position[i * 3 + 2] += Math.cos(this.time * whirl * 0.8 + this.phase[i]) * sway * 0.6 * seconds
        this.turn[i] += this.spin[i] * seconds
        if (this.position[i * 3 + 1] <= GROUND) {
          this.position[i * 3 + 1] = GROUND
          this.landed[i] = 0
        }
      } else this.landed[i] += seconds
      const x = this.position[i * 3]
      const z = this.position[i * 3 + 2]
      if (this.landed[i] >= MELT || x < left - 1 || x > right + 1 || z < top - 1 || z > bottom + 1) {
        this.live[i] = 0
        this.alpha[i] = 0
        continue
      }
      const melting = this.landed[i] < 0 ? 1 : 1 - this.landed[i] / MELT
      this.alpha[i] = (0.6 + 0.4 * strength) * this.shade[i] * Math.min(1, this.age[i] / FADE_IN) * melting
      shown++
    }
    // The slots past how many are wanted now (the view got smaller): none of them shows.
    for (let i = wanted; i < MAX_FLAKES; i++) {
      if (!this.live[i]) continue
      this.live[i] = 0
      this.alpha[i] = 0
    }
    for (const name of ['position', 'size', 'alpha', 'turn', 'kind']) (this.geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true
    this.geometry.setDrawRange(0, wanted)
    this.points.visible = shown > 0
  }

  // How thick the snow is over the ground in view (0 to 1, a share of a full snowstorm's): on average, and at the
  // thickest, from THICKNESS_SAMPLES across it each way (worked out again only when the view has moved a tile, or the
  // frost lich's cold has changed).
  private thicknessOver(
    terrain: Terrain,
    left: number,
    right: number,
    top: number,
    bottom: number,
    hallAir: number | undefined,
  ): { mean: number; most: number } {
    const key = `${Math.floor(left)},${Math.floor(right)},${Math.floor(top)},${Math.floor(bottom)},${hallAir ?? ''}`
    if (this.thickness?.key === key) return this.thickness
    let total = 0
    let most = 0
    for (let j = 0; j < THICKNESS_SAMPLES; j++) {
      for (let i = 0; i < THICKNESS_SAMPLES; i++) {
        const x = left + ((i + 0.5) / THICKNESS_SAMPLES) * (right - left)
        const z = top + ((j + 0.5) / THICKNESS_SAMPLES) * (bottom - top)
        const thick = Math.pow(this.snowAt(terrain, x, z, hallAir), DENSITY_CURVE)
        total += thick
        most = Math.max(most, thick)
      }
    }
    this.thickness = { key, mean: total / (THICKNESS_SAMPLES * THICKNESS_SAMPLES), most }
    return this.thickness
  }

  // How hard it snows over a tile (0 to 1): as cold as the air is there; none in the dungeons, but in the frost lich's
  // rooms as cold as they are while it is fought.
  private snowAt(terrain: Terrain, x: number, z: number, hallAir: number | undefined): number {
    const tx = Math.floor(x)
    const tz = Math.floor(z)
    const slot = dungeonSlotAt(tx, tz)
    if (slot !== undefined) return hallAir !== undefined && inBossRooms(slot, tx, tz) ? hallSnowIntensity(hallAir) : 0
    const key = `${tx},${tz}`
    let found = this.snowOn.get(key)
    if (found === undefined) {
      found = snowIntensity(airTemperatureAt(terrain, tx + 0.5, tz + 0.5))
      if (this.snowOn.size > 200_000) this.snowOn.clear()
      this.snowOn.set(key, found)
    }
    return found
  }
}
