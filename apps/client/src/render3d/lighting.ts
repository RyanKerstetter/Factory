import * as THREE from 'three'
import { isNight, lightFromAt, SUNRISE_LIGHT, type LightMap } from '../../../../packages/shared/src/index.ts'
import { setFogLight } from './fog.ts'
import type { WorldFrame } from './frame.ts'
import { setSurfLight } from './ground.ts'
import { setSnowLight } from './snowfall.ts'
import { setPictureLight } from './item-pictures.ts'
import { TILE_LIGHT, uploadLightMap } from './tile-light.ts'

// The light of day and night (see daylight.ts: the frame's `daylight`, rising from sunrise to 1 at noon, falling to
// sunset and on to 0 in the depth of the night; and its `time` of day). By day the sun and the sky light the world, the
// sun going round the sky (from the east in the morning, through the south at noon, to the west at sunset: `lightFromAt`)
// and the shadows going round with it, warm when it is low. Over dusk they fade away to nothing: the night is pitch
// black but for the light of fires and torches (those put down, and those players carry), which is the light map's
// (see light.ts and tile-light.ts: every one lights its tiles, none of it through a wall), drawn in the shaders. What
// the lights do not light (the pictures of items, the surf's foam, the falling snow, the fog over the far islands) is given just the
// light the ground has where it is (`lightAt`): the sky's and the sun's, and the fires'. The shadows are drawn afresh
// every frame anyway, so the sun moving costs nothing more.
//
// ---- tuning: change these to taste
// The sky's light (the hemisphere: from above, and from the ground) and the sun's, by day and in the depth of the night
// (none: pitch black, but for fires and torches).
const DAY = { sky: 0xfff1d6, ground: 0x4a3a28, sky_: 1.6, sun: 0xfff0d0, sun_: 2.4 }
const NIGHT = { sky: 0x3a4670, ground: 0x0e0c14, sky_: 0, sun: 0x8296c8, sun_: 0 }
// The warm light of a low sun (morning and evening), mixed into the sun's: most of it on the horizon.
const DUSK = 0xff9a5a
const DUSK_MIX = 0.55
// Where the light comes from with day and night off: the afternoon sun, as it always was.
const STILL_SUN = new THREE.Vector3(-0.6, 1.6, 0.9).normalize()
// How strongly the fires' light (the light map: 1 on a fire's own tile) is drawn at night.
const FIRE_STRENGTH = 1.3

// The light on open ground from the sky and the sun as last worked out (0 in the depth of the night to 1 by day), for
// what the page draws over the view (the snow's haze).
let skyLevel = 1
export function skyLightLevel(): number {
  return skyLevel
}

export class Lighting {
  // Where the sun is, from what it lights: the view puts the sun out this way from the middle of it.
  readonly from = STILL_SUN.clone()
  private readonly color = new THREE.Color()
  private readonly dusk = new THREE.Color(DUSK)
  // The light map drawn (see light.ts), and which of its versions.
  private map: LightMap | undefined
  private version = -1
  // The light of the sky and the sun on the ground (as the shaders work it out on what faces up), and how strongly the
  // fires' light is drawn now.
  private readonly open = new THREE.Color()
  private fire = 0
  private readonly mixed: [number, number, number] = [0, 0, 0]
  private readonly found = new THREE.Color()
  private readonly held = new THREE.Color(-1, -1, -1)

  constructor(
    private readonly sky: THREE.HemisphereLight,
    private readonly sun: THREE.DirectionalLight,
  ) {}

  update(frame: WorldFrame): void {
    const day = Math.min(1, Math.max(0, frame.daylight))
    // The sky and the sun, from the night's to the day's.
    this.sky.intensity = NIGHT.sky_ + (DAY.sky_ - NIGHT.sky_) * day
    this.sky.color.set(NIGHT.sky).lerp(this.color.set(DAY.sky), day)
    this.sky.groundColor.set(NIGHT.ground).lerp(this.color.set(DAY.ground), day)
    this.sun.intensity = NIGHT.sun_ + (DAY.sun_ - NIGHT.sun_) * day
    this.sun.color.set(NIGHT.sun).lerp(this.color.set(DAY.sun), day)
    // Where it is, and warm when it is low (by day; fading with the light over dusk and dawn).
    if (frame.time === undefined) this.from.copy(STILL_SUN)
    else {
      const from = lightFromAt(frame.time)
      this.from.set(from.x, from.y, from.z)
      const warm = isNight(frame.time) ? day / SUNRISE_LIGHT : from.low * from.low
      if (warm > 0) this.sun.color.lerp(this.dusk, Math.min(1, warm) * DUSK_MIX)
    }
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.from, 60)
    // The fires' light: the map (sent to the shaders when it has changed), drawn as strong as it is dark.
    if (frame.light && (frame.light.map !== this.map || frame.light.version !== this.version)) {
      this.map = frame.light.map
      this.version = frame.light.version
      uploadLightMap(frame.light.map)
    }
    this.fire = this.map ? FIRE_STRENGTH * (1 - day) : 0
    TILE_LIGHT.tileLightStrength.value = this.fire
    TILE_LIGHT.tileLightTime.value = (frame.now / 1000) % 1000
    // The light on open ground from the sky and the sun, as a lit surface facing up has it (the sky's whole colour, the
    // sun's as high as it is; the light falling on a surface is π times what it gives back).
    this.open.copy(this.sky.color).multiplyScalar(this.sky.intensity / Math.PI)
    this.open.add(this.color.copy(this.sun.color).multiplyScalar((this.sun.intensity * Math.max(0, this.from.y)) / Math.PI))
    // The unlit: the surf, the snow and the fog by the light of the sky, and what the players hold by the light where
    // this one is.
    const level = Math.min(1, Math.max(this.open.r, this.open.g, this.open.b))
    skyLevel = level
    setSurfLight(level)
    setSnowLight(level)
    setFogLight(level)
    const you = frame.players.find((player) => player.local)
    const held = you ? this.lightAt(you.x, you.y) : this.open
    if (Math.abs(held.r - this.held.r) + Math.abs(held.g - this.held.g) + Math.abs(held.b - this.held.b) > 0.004) {
      this.held.copy(held)
      setPictureLight(held.r, held.g, held.b)
    }
  }

  // The light at a point on the ground (tiles), for something the lights do not light (an item's picture): just what a
  // lit surface facing up has there, the sky's and the sun's, and the fires' (the light map, as the shaders read it),
  // each colour to full at most. (The same object every time: copy it.)
  lightAt(x: number, z: number): THREE.Color {
    const found = this.found.copy(this.open)
    if (this.fire > 0 && this.map) {
      const [r, g, b] = this.map.at(x, z, this.mixed)
      found.r += r * this.fire
      found.g += g * this.fire
      found.b += b * this.fire
    }
    found.r = Math.min(1, found.r)
    found.g = Math.min(1, found.g)
    found.b = Math.min(1, found.b)
    return found
  }
}
