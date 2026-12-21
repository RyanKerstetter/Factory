import {
  gateIsOpen,
  getItem,
  hashInts,
  heldLightOf,
  LIGHT_STOPPERS,
  LightMap,
  lightSourcesNear,
  MOST_REACH,
  stopsLight,
  SUB,
  type FactoryWorld,
  type ItemId,
  type LightSource,
} from '../../../packages/shared/src/index.ts'

// The square of tiles round the player the light of fires and torches is worked out over (see light.ts), and how far
// they go before it moves with them.
const LIGHT_WINDOW = 128
const LIGHT_STEP = 8

// The light of fires and torches round the player (see light.ts), for the night to be drawn by: a square of LIGHT_WINDOW
// tiles, moved in steps of LIGHT_STEP as they go. The lights that stay put (put down) are worked out again only when
// something they depend on has changed (a light, a fire lit or out, a wall or a door, a door opening or shutting, the
// square moving); the torches players carry, over those, whenever they have moved (by a sixteenth of a tile). Each time
// it is worked out again is a new `version`, for the view to know when to draw it afresh.
export class LightTracker {
  private readonly fixed = new LightMap(LIGHT_WINDOW)
  private readonly carried = new LightMap(LIGHT_WINDOW)
  private fixedKey = Number.NaN
  private fixedVersion = 0
  private carriedKey = Number.NaN
  private carriedVersion = 0

  // The light round the player, at `playerX`, `playerY` (units), with the players where they are (units: `walkers`, who
  // open the doors they come to) and what each holds, where it is drawn (`carriers`: tiles); and lights that come and
  // go (`passing`: a ritual's pedestals glowing), over the rest as the torches carried are.
  update(
    world: FactoryWorld,
    playerX: number,
    playerY: number,
    walkers: ReadonlyArray<{ x: number; y: number }>,
    carriers: ReadonlyArray<{ held?: number; x: number; y: number }>,
    passing: readonly LightSource[] = [],
  ): { map: LightMap; version: number } {
    const left = Math.round((playerX / SUB - LIGHT_WINDOW / 2) / LIGHT_STEP) * LIGHT_STEP
    const top = Math.round((playerY / SUB - LIGHT_WINDOW / 2) / LIGHT_STEP) * LIGHT_STEP
    const right = left + LIGHT_WINDOW - 1
    const bottom = top + LIGHT_WINDOW - 1
    const sources = lightSourcesNear(world, left, top, right, bottom)
    let key = hashInts(left, top, sources.length)
    for (const source of sources) key = hashInts(key, source.x, source.y, Math.round(source.reach * 10))
    for (const kind of LIGHT_STOPPERS) key = hashInts(key, world.changesOf(kind))
    for (const door of world.ofKind('wood-door')) {
      if (door.x < left - MOST_REACH || door.x > right + MOST_REACH || door.y < top - MOST_REACH || door.y > bottom + MOST_REACH) continue
      key = hashInts(key, door.id, gateIsOpen(door, walkers) ? 1 : 0)
    }
    const stops = (x: number, y: number): boolean => stopsLight(world.entityAt(x, y), walkers)
    if (key !== this.fixedKey) {
      this.fixedKey = key
      this.fixed.fill(left, top, sources, stops)
      this.fixedVersion++
    }
    // The torches players carry, and the lights that come and go.
    const carried: LightSource[] = [...passing]
    for (const carrier of carriers) {
      const light = carrier.held ? heldLightOf(getItem(carrier.held as ItemId).key, carrier.x, carrier.y) : undefined
      if (light) carried.push(light)
    }
    if (carried.length === 0) return { map: this.fixed, version: this.fixedVersion }
    let moved = hashInts(this.fixedVersion, carried.length)
    for (const light of carried) {
      const at = light.at ?? light
      moved = hashInts(moved, Math.round(at.x * 16), Math.round(at.y * 16), Math.round(light.color[0] * 64), Math.round(light.color[1] * 64))
    }
    if (moved !== this.carriedKey) {
      this.carriedKey = moved
      this.carried.fill(left, top, carried, stops, this.fixed)
      this.carriedVersion++
    }
    return { map: this.carried, version: this.carriedVersion }
  }
}
