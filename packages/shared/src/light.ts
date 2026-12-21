import type { BuildingKind } from './buildings.ts'
import { gateIsOpen, isWallKind } from './fences.ts'
import type { Entity } from './sim/entity.ts'
import type { FactoryWorld } from './sim/factory-world.ts'

// The light of fires and torches, tile by tile. Each light spreads from its tile out to its reach, the way round
// whatever stops light (walls, the dungeon's ice door, a wooden door while it is shut), falling off with the distance it
// has come (a diagonal step counting as about 1.4, so it spreads round, not in a diamond, and never slipping between two
// blockers that meet at a corner); where lights overlap they add up, to full. Light does not pass through a wall's tile,
// but falls on it: it has the light of its brightest side, which lights its top
// (see LightMap.at, for how the light between tiles is smoothed without leaking through one).
//
// It is worked out again only when something changes: a light put down or taken away, a fire lit or gone out, a wall
// or a door put up or taken down, a door opening or shutting. The page draws the night by it (see the client's
// lighting.ts); being shared, the server can work out the same, for anything in the game that comes to depend on it.

export type Rgb = readonly [number, number, number]
// A light: its tile, how far it reaches and its colour; and, for one that moves (a torch carried), just where it is
// (`at`, in tiles: its distance to each tile is from there, so it moves smoothly, not a tile at a time).
export type LightSource = { x: number; y: number; reach: number; color: Rgb; at?: { x: number; y: number } }

// What gives light: how far it reaches (in tiles, the way round), and its colour at full strength, on its own tile.
export const LIGHTS = {
  torch: { reach: 6, color: [1, 0.62, 0.32] },
  campfire: { reach: 7.5, color: [1, 0.58, 0.28] },
  oven: { reach: 6, color: [1, 0.55, 0.26] },
  kiln: { reach: 6.5, color: [1, 0.55, 0.26] },
} as const satisfies Partial<Record<BuildingKind, { reach: number; color: Rgb }>>
export type LightKind = keyof typeof LIGHTS
export const LIGHT_KINDS = Object.keys(LIGHTS) as LightKind[]
// The furthest any light reaches.
export const MOST_REACH = Math.ceil(Math.max(...LIGHT_KINDS.map((kind) => LIGHTS[kind].reach)))
// The kinds that can stop light (walls of every kind, wooden doors, the ice door).
export const LIGHT_STOPPERS: readonly BuildingKind[] = ['wood-wall', 'stone-wall', 'brick-wall', 'wood-door', 'door']

// What gives light held in a player's hand (by its item's key): a torch, as one put down.
export const HELD_LIGHTS: Readonly<Record<string, { reach: number; color: Rgb }>> = { torch: LIGHTS.torch }

// The light of what a player holds (its item's key), at where they are (tiles), if it gives any.
export function heldLightOf(key: string, x: number, y: number): LightSource | undefined {
  const light = HELD_LIGHTS[key]
  return light ? { x: Math.floor(x), y: Math.floor(y), ...light, at: { x, y } } : undefined
}

// The light a building gives, if any: a torch always; a campfire, an oven or a kiln while it burns (lit, or put out but
// still burning what it caught).
export function lightSourceOf(entity: Entity): LightSource | undefined {
  if (entity.kind === 'torch') return { x: entity.x, y: entity.y, ...LIGHTS.torch }
  if ((entity.kind === 'campfire' || entity.kind === 'oven' || entity.kind === 'kiln') && (entity.lit !== 0 || entity.burn > 0)) return { x: entity.x, y: entity.y, ...LIGHTS[entity.kind] }
  return undefined
}

// Whether what stands on a tile stops light: a wall, the ice door, or a wooden door while it is shut (as it is with
// the players where they are: see gateIsOpen).
export function stopsLight(entity: Entity | undefined, players: ReadonlyArray<{ x: number; y: number }>): boolean {
  if (!entity) return false
  if (isWallKind(entity.kind) || entity.kind === 'door') return true
  return entity.kind === 'wood-door' && !gateIsOpen(entity, players)
}

// How strong a light is (0 to 1 of its colour) at a distance (tiles, the way round) from it.
export function lightFalloff(distance: number, reach: number): number {
  const left = 1 - distance / reach
  return left <= 0 ? 0 : left * left
}

// Spreads a light out from its tile, the shortest way round what stops it (`stops(x, y)`), calling `lit(x, y,
// strength)` for each tile it reaches (strength 0 to 1, by lightFalloff). Diagonal steps are √2, and never between two
// tiles that stop light. A light that is just somewhere in its tile (`at`) is as far from each tile as its way round
// is, less how far it is from its own tile's middle to that tile, and more how far it is from just where it is: so in
// the open, just how far it is.
export function spreadLight(source: LightSource, stops: (x: number, y: number) => boolean, lit: (x: number, y: number, strength: number) => void): void {
  if (stops(source.x, source.y)) return
  const at = source.at
  // (A light off its tile's middle reaches up to a tile further one way.)
  const reach = at ? source.reach + 1 : source.reach
  const radius = Math.ceil(reach)
  const side = radius * 2 + 1
  const distance = new Float64Array(side * side).fill(Number.POSITIVE_INFINITY)
  const blocked = new Int8Array(side * side).fill(-1)
  const index = (dx: number, dy: number): number => (dy + radius) * side + (dx + radius)
  const isBlocked = (dx: number, dy: number): boolean => {
    const i = index(dx, dy)
    if (blocked[i] < 0) blocked[i] = stops(source.x + dx, source.y + dy) ? 1 : 0
    return blocked[i] === 1
  }
  // A binary heap of [distance, dx, dy].
  const heap: Array<[number, number, number]> = []
  const push = (entry: [number, number, number]): void => {
    heap.push(entry)
    let i = heap.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heap[parent][0] <= heap[i][0]) break
      ;[heap[parent], heap[i]] = [heap[i], heap[parent]]
      i = parent
    }
  }
  const pop = (): [number, number, number] => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length > 0) {
      heap[0] = last
      let i = 0
      for (;;) {
        const left = i * 2 + 1
        const right = left + 1
        let least = i
        if (left < heap.length && heap[left][0] < heap[least][0]) least = left
        if (right < heap.length && heap[right][0] < heap[least][0]) least = right
        if (least === i) break
        ;[heap[least], heap[i]] = [heap[i], heap[least]]
        i = least
      }
    }
    return top
  }
  distance[index(0, 0)] = 0
  push([0, 0, 0])
  while (heap.length > 0) {
    const [d, dx, dy] = pop()
    if (d > distance[index(dx, dy)]) continue
    const from = at ? Math.max(0, d - Math.hypot(dx, dy) + Math.hypot(source.x + dx + 0.5 - at.x, source.y + dy + 0.5 - at.y)) : d
    const strength = lightFalloff(from, source.reach)
    if (strength > 0) lit(source.x + dx, source.y + dy, strength)
    for (let ny = -1; ny <= 1; ny++) {
      for (let nx = -1; nx <= 1; nx++) {
        if (nx === 0 && ny === 0) continue
        const tx = dx + nx
        const ty = dy + ny
        if (Math.abs(tx) > radius || Math.abs(ty) > radius || isBlocked(tx, ty)) continue
        const diagonal = nx !== 0 && ny !== 0
        if (diagonal && (isBlocked(dx + nx, dy) || isBlocked(dx, dy + ny))) continue
        const next = d + (diagonal ? Math.SQRT2 : 1)
        if (next < distance[index(tx, ty)] && next < reach) {
          distance[index(tx, ty)] = next
          push([next, tx, ty])
        }
      }
    }
  }
}

// The lights that reach into a stretch of tiles (from `left`, `top` to `right`, `bottom`, inclusive), from what the world
// holds.
export function lightSourcesNear(world: FactoryWorld, left: number, top: number, right: number, bottom: number): LightSource[] {
  const found: LightSource[] = []
  for (const kind of LIGHT_KINDS) {
    for (const entity of world.ofKind(kind)) {
      const source = lightSourceOf(entity)
      if (!source) continue
      const reach = Math.ceil(source.reach)
      if (source.x + reach < left || source.x - reach > right || source.y + reach < top || source.y - reach > bottom) continue
      found.push(source)
    }
  }
  return found
}

// The light over a square of tiles, `size` across from the tile `left`, `top`: each tile's colour of light (red, green
// and blue, 0 to 1), and whether light passes through it (a wall's tile does not, and has the light that falls on it:
// that of the brightest tile beside it, which light does pass through).
export class LightMap {
  left = 0
  top = 0
  readonly rgb: Float32Array
  readonly open: Uint8Array

  constructor(readonly size: number) {
    this.rgb = new Float32Array(size * size * 3)
    this.open = new Uint8Array(size * size).fill(1)
  }

  // Works it all out afresh, for the square from `left`, `top`, from these lights (any that reach into it), and what
  // stops light; or, over `base` (a map of the same square, size and blockers: the lights that do not move), these
  // lights added to it (those that do).
  fill(left: number, top: number, sources: readonly LightSource[], stops: (x: number, y: number) => boolean, base?: LightMap): void {
    this.left = left
    this.top = top
    const { size, rgb, open } = this
    if (base && base.size === size && base.left === left && base.top === top) {
      rgb.set(base.rgb)
      open.set(base.open)
    } else {
      rgb.fill(0)
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) open[y * size + x] = stops(left + x, top + y) ? 0 : 1
    }
    for (const source of sources) {
      const [r, g, b] = source.color
      spreadLight(source, stops, (x, y, strength) => {
        const i = this.indexOf(x, y)
        if (i < 0) return
        rgb[i * 3] = Math.min(1, rgb[i * 3] + r * strength)
        rgb[i * 3 + 1] = Math.min(1, rgb[i * 3 + 1] + g * strength)
        rgb[i * 3 + 2] = Math.min(1, rgb[i * 3 + 2] + b * strength)
      })
    }
    // The light falling on each tile that stops it: its brightest side's.
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        if (open[i]) continue
        let best = -1
        let level = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
            const n = ny * size + nx
            if (!open[n]) continue
            const here = Math.max(rgb[n * 3], rgb[n * 3 + 1], rgb[n * 3 + 2])
            if (here > level) {
              level = here
              best = n
            }
          }
        }
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = best < 0 ? 0 : rgb[best * 3 + c]
      }
    }
  }

  // A tile's place in the square, or -1 outside it.
  indexOf(x: number, y: number): number {
    const i = x - this.left
    const j = y - this.top
    return i < 0 || j < 0 || i >= this.size || j >= this.size ? -1 : j * this.size + i
  }

  // How much light there is on a tile (its brightest colour, 0 to 1): 0 outside the square, and on a tile that stops
  // light.
  levelOf(x: number, y: number): number {
    const i = this.indexOf(x, y)
    return i < 0 ? 0 : Math.max(this.rgb[i * 3], this.rgb[i * 3 + 1], this.rgb[i * 3 + 2])
  }

  // The light at a point (in tiles, anywhere: not only a tile's middle), smoothed between the middles of the four tiles
  // round it, leaving out any that stops light (so none leaks through a wall, and a wall's top takes the light of the
  // side it is on). The page draws the light just so (see the client's tile-light.ts). Into `out`, red, green, blue.
  at(x: number, y: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
    const px = x - 0.5
    const py = y - 0.5
    const bx = Math.floor(px)
    const by = Math.floor(py)
    const fx = px - bx
    const fy = py - by
    let total = 0
    out[0] = out[1] = out[2] = 0
    for (const [ox, oy, weight] of [
      [0, 0, (1 - fx) * (1 - fy)],
      [1, 0, fx * (1 - fy)],
      [0, 1, (1 - fx) * fy],
      [1, 1, fx * fy],
    ] as const) {
      const i = this.indexOf(bx + ox, by + oy)
      // Outside the square: dark, but letting light by.
      if (i >= 0 && this.open[i] === 0) continue
      total += weight
      if (i < 0) continue
      out[0] += this.rgb[i * 3] * weight
      out[1] += this.rgb[i * 3 + 1] * weight
      out[2] += this.rgb[i * 3 + 2] * weight
    }
    if (total > 1e-6) for (let c = 0; c < 3; c++) out[c] /= total
    return out
  }
}
