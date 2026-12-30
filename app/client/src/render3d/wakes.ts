import * as THREE from 'three'
import { HULLS, SUB, windStrength, type Wind } from '@factory/shared'
import type { TileBounds } from '../camera.ts'
import type { BoatView } from './frame.ts'
import { FOAM, SEA } from './sea.ts'
import { TILE_LIGHT, TILE_LIGHT_GLSL } from './tile-light.ts'

// What shows a boat moving: the foam it leaves on the water, churned up behind its stern and thrown out to each side of
// its bow, spreading and thinning away where it was left; spray off the bow once it goes fast; and, for whoever is aboard
// a sailboat out on the deep sea, the wind itself, in gusts of thin pale streaks blowing by. All of them flecks lying flat, drawn as one
// mesh of many.

const MOST = 1600
// How far a boat goes (tiles) between one lot of foam and the next; how slow (tiles a second) it leaves none; and how
// fast before its bow throws up spray.
const EVERY = 0.24
const STILL = 0.35
const SPRAY_FROM = 4.5
// How high the foam lies (just over the water: see WATER_DEPTH in ground.ts), and how high the wind blows by.
const ON_WATER = -0.125
const WIND_HEIGHT = 0.7
const GRAVITY = 5

type Fleck = {
  look: 'foam' | 'drop' | 'wind'
  x: number
  y: number
  height: number
  // How fast it moves (tiles a second), and rises.
  vx: number
  vy: number
  rise: number
  // Seconds.
  age: number
  life: number
  // How big it starts and ends (tiles), and how much of it there is at its thickest.
  from: number
  to: number
  thick: number
}
const LOOKS = { foam: 0, drop: 1, wind: 2 }

type Seen = { x: number; y: number; at: number; gone: number }

export class Wakes {
  readonly mesh: THREE.InstancedMesh
  private readonly look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage)
  private flecks: Fleck[] = []
  // The gusts blowing by: each round where it is now, how often it shows a streak (a second), and the seconds left of it.
  private gusts: Array<{ x: number; y: number; wide: number; often: number; left: number }> = []
  // Where each boat was last, when (seconds), and how far it has gone since it last left any foam.
  private readonly seen = new Map<number, Seen>()
  private last = 0

  constructor() {
    const square = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    square.setAttribute('look', this.look)
    const material = new THREE.ShaderMaterial({
      uniforms: { light: SEA.light, ...TILE_LIGHT, foam: { value: new THREE.Color(FOAM) } },
      vertexShader: `
        attribute vec3 look;
        varying vec3 vLook;
        varying vec2 vAt;
        varying vec2 vWorld;
        varying vec3 vTileWorld;
        void main() {
          vLook = look;
          vAt = uv * 2.0 - 1.0;
          vec4 world = instanceMatrix * vec4(position, 1.0);
          vWorld = world.xz;
          vTileWorld = world.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform float light;
        uniform vec3 foam;
        varying vec3 vLook;
        varying vec2 vAt;
        varying vec2 vWorld;
        ${TILE_LIGHT_GLSL}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float thick = vLook.x;
          float alpha = 1.0;
          if (vLook.y < 0.5) {
            // Foam: broken into pixels of the ground's size, fewer to its edge and as it thins.
            float grain = hash(floor(vWorld * 16.0) + floor(vLook.z * 50.0));
            float r = dot(vAt, vAt);
            if (r > 1.0 || grain > thick * (1.0 - r * 0.8)) discard;
            alpha = 0.55 + 0.4 * thick;
          } else if (vLook.y < 1.5) {
            if (dot(vAt, vAt) > 1.0) discard;
            alpha = thick;
          } else {
            alpha = thick * (1.0 - vAt.x * vAt.x) * (1.0 - vAt.y * vAt.y);
          }
          vec3 lit = min(vec3(1.0), vec3(light) + tileFireOnGround(vWorld));
          gl_FragColor = vec4(foam * lit, alpha);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    })
    this.mesh = new THREE.InstancedMesh(square, material, MOST)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.count = 0
  }

  // A frame, at `now` (ms): `wind`, if the player is to see it blow by over what is in view (`bounds`), where it is over
  // the deep sea (`isDeep`, by tile).
  update(boats: readonly BoatView[], wind: Wind | undefined, bounds: TileBounds, now: number, isDeep: (x: number, y: number) => boolean): void {
    const at = now / 1000
    const seconds = Math.min(0.1, Math.max(0, at - this.last))
    this.last = at
    for (const boat of boats) this.trail(boat, at)
    for (const [id, seen] of this.seen) if (seen.at !== at) this.seen.delete(id)
    if (wind) this.blow(wind, bounds, seconds, isDeep)
    else this.gusts = []
    this.flecks = this.flecks.filter((fleck) => (fleck.age += seconds) < fleck.life)
    for (const fleck of this.flecks) {
      fleck.x += fleck.vx * seconds
      fleck.y += fleck.vy * seconds
      if (fleck.look === 'drop') {
        fleck.rise -= GRAVITY * seconds
        fleck.height = Math.max(ON_WATER, fleck.height + fleck.rise * seconds)
      } else if (fleck.look === 'foam') {
        // The water holds it back.
        fleck.vx *= 1 - Math.min(1, seconds * 1.2)
        fleck.vy *= 1 - Math.min(1, seconds * 1.2)
      }
    }
    this.draw()
  }

  // What a boat leaves as it goes from where it was last seen.
  private trail(boat: BoatView, at: number): void {
    const was = this.seen.get(boat.id)
    const over = was ? at - was.at : 0
    const dx = was ? boat.x - was.x : 0
    const dy = was ? boat.y - was.y : 0
    const moved = Math.hypot(dx, dy)
    const speed = over > 0 ? moved / over : 0
    const seen: Seen = { x: boat.x, y: boat.y, at, gone: (was?.gone ?? 0) + moved }
    this.seen.set(boat.id, seen)
    // (One put somewhere else at once has not sailed there.)
    if (!was || speed < STILL || moved > 3) return
    if (seen.gone < EVERY) return
    seen.gone = 0
    const { half } = HULLS[boat.kind]
    const long = half.x / SUB
    const wide = half.y / SUB
    const cos = Math.cos(boat.angle)
    const sin = Math.sin(boat.angle)
    // From a point on the boat (towards its bow, to its right), going out to its right at `aside`.
    const from = (x: number, z: number, aside: number): Pick<Fleck, 'x' | 'y' | 'vx' | 'vy'> => ({
      x: boat.x + x * cos - z * sin,
      y: boat.y + x * sin + z * cos,
      vx: -sin * aside,
      vy: cos * aside,
    })
    const fast = Math.min(1, speed / 8)
    const foam = { look: 'foam', height: ON_WATER, rise: 0, age: 0 } as const
    // Which end is leading (it can drift astern, or be pulled any way by a rope).
    const lead = dx * cos + dy * sin >= 0 ? 1 : -1
    this.add({
      ...foam,
      ...from(-lead * long, (Math.random() - 0.5) * wide, 0),
      life: 1.2 + fast * 2.2,
      from: wide * 1.1,
      to: wide * 1.7,
      thick: 0.35 + 0.5 * fast,
    })
    for (const side of [-1, 1]) {
      this.add({
        ...foam,
        ...from(-lead * long * 0.85, side * wide * 0.8, side * 0.35 * fast),
        life: 1.6 + fast * 2,
        from: 0.22,
        to: 0.6,
        thick: 0.4 + 0.5 * fast,
      })
      this.add({
        ...foam,
        ...from(lead * long * 0.62, side * wide * 0.85, side * (0.25 + 1.1 * fast)),
        life: 1.1 + fast * 1.3,
        from: 0.14,
        to: 0.5,
        thick: 0.3 + 0.65 * fast,
      })
      if (speed < SPRAY_FROM || Math.random() > (speed - SPRAY_FROM) / 4) continue
      const out = from(lead * long * 0.8, side * wide * 0.4, side * (0.8 + Math.random()))
      this.add({
        ...out,
        vx: out.vx + (dx / over) * 0.6,
        vy: out.vy + (dy / over) * 0.6,
        look: 'drop',
        height: 0.05,
        rise: 1 + Math.random() * 1.2,
        age: 0,
        life: 0.5 + Math.random() * 0.2,
        from: 0.09,
        to: 0.05,
        thick: 0.9,
      })
    }
  }

  // The wind comes in gusts, starting anywhere in view, each running on before it for a while and trailing streaks of all
  // sizes round it: the more gusts, and the longer the streaks, the harder it blows.
  private blow(wind: Wind, bounds: TileBounds, seconds: number, isDeep: (x: number, y: number) => boolean): void {
    const strength = windStrength(wind.speed)
    const width = bounds.right - bounds.left + 1
    const height = bounds.bottom - bounds.top + 1
    const between = (least: number, most: number): number => least + Math.random() * (most - least)
    if (Math.random() < width * height * (0.004 + 0.005 * strength) * seconds)
      this.gusts.push({
        x: bounds.left + Math.random() * width,
        y: bounds.top + Math.random() * height,
        wide: between(0.6, 3.5),
        often: between(2, 8),
        left: between(0.6, 2.4),
      })
    this.gusts = this.gusts.filter((gust) => (gust.left -= seconds) > 0)
    for (const gust of this.gusts) {
      gust.x += Math.cos(wind.angle) * wind.speed * 0.7 * seconds
      gust.y += Math.sin(wind.angle) * wind.speed * 0.7 * seconds
      if (Math.random() > gust.often * seconds) continue
      const angle = wind.angle + between(-0.07, 0.07)
      const speed = wind.speed * between(0.8, 1.35)
      const life = between(0.4, 1.3)
      const x = gust.x + between(-1, 1) * gust.wide
      const y = gust.y + between(-1, 1) * gust.wide
      const over = (after: number): boolean => isDeep(Math.floor(x + Math.cos(angle) * speed * after), Math.floor(y + Math.sin(angle) * speed * after))
      if (!over(0) || !over(life)) continue
      const long = between(0.5, 1.6) * (1 + strength)
      this.add({
        look: 'wind',
        x,
        y,
        height: WIND_HEIGHT * between(0.5, 1.6),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rise: 0,
        age: 0,
        life,
        from: long * 0.6,
        to: long * 1.3,
        thick: between(0.16, 0.42) + 0.12 * strength,
      })
    }
  }

  private add(fleck: Fleck): void {
    if (this.flecks.length < MOST) this.flecks.push(fleck)
  }

  private readonly place = new THREE.Matrix4()
  private readonly turned = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly where = new THREE.Vector3()
  private readonly size = new THREE.Vector3()

  private draw(): void {
    this.flecks.forEach((fleck, i) => {
      const done = fleck.age / fleck.life
      const across = fleck.from + (fleck.to - fleck.from) * done
      const blown = fleck.look === 'wind'
      this.turned.setFromAxisAngle(this.up, blown ? -Math.atan2(fleck.vy, fleck.vx) : 0)
      this.place.compose(this.where.set(fleck.x, fleck.height, fleck.y), this.turned, this.size.set(across, 1, blown ? 0.045 : across))
      this.mesh.setMatrixAt(i, this.place)
      // The wind fades in and out; the rest thins away.
      const thick = blown ? fleck.thick * Math.sin(done * Math.PI) : fleck.thick * (1 - done)
      this.look.setXYZ(i, thick, LOOKS[fleck.look], (fleck.life * 7) % 1)
    })
    this.mesh.count = this.flecks.length
    this.mesh.visible = this.flecks.length > 0
    this.mesh.instanceMatrix.needsUpdate = true
    this.look.needsUpdate = true
  }
}
