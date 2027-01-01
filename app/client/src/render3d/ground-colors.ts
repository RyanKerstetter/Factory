import {
  biomeSiteAt,
  campRockAt,
  tileKey,
  CHUNK_SIZE,
  DRY_FROM,
  DRY_WANDER,
  dungeonKindAt,
  dungeonMarkAt,
  dungeonPartAt,
  dungeonTrapAt,
  DUNGEON_TRAPS,
  hashInts,
  inDungeonDark,
  isBeachAt,
  isDeepSeaAt,
  organicNoise,
  smooth,
  snowOnTile,
  tileShares,
  waterAt,
  type DungeonKind,
  type DungeonPart,
  type Terrain,
} from '@factory/shared'
import {
  CLEAR,
  edgeNoise,
  flagstones,
  LINE,
  mixed,
  packed,
  PIXELS_PER_TILE_3D,
  RAMP,
  rgb,
  SHADE,
  SWATCH,
  TEXTURES,
  TONES,
  waterLight,
  type Rgb,
  type Stamp,
  type TextureKey,
} from './ground-textures.ts'
import { heapAt, liesColors, paintWallTop } from './dungeon-walls.ts'

// What the ground looks like: a picture of each chunk, painted as pixel art from the textures in ground-textures.ts.
//
// Every tile is one kind of ground (a layer: see LAYERS), but no kind stops at its tiles' edges. Where two meet, the
// one that lies higher (grass over sand, snow over rock) laps over the other with a ragged, wandering edge, and a thin
// shadow under it. How much of each kind is round a pixel is worked out from the nine tiles round it, smoothly, so
// corners come out round; a wander is added, and the most of any wins. In the middle of a stretch of one kind there is
// nothing to work out, and its texture is simply laid down.
//
// Water is painted over its bed: the sand (or rock, or a river's gravel) shows through it where it is shallow, wet at
// its edge, and is lost in the blue as it gets deeper, out over the shelf and down into the deep ocean. Its edge is
// where everything stops at it (see the shared shore.ts), but for how its pixels are broken up.
//
// For a player without truesight, the far islands (`fogged`) are painted as fog, all one level, rivers and all (the fog
// itself stands over them: see fog.ts; the sea under it is changed as it is drawn: see ground.ts).

// The sea is shallow on the shelf and deep beyond: which is which comes from the shared coast.ts (`isDeepSeaAt`), which
// the map and the boats use too, so they all agree.

// (The shelf's colour, for the sea under the fog too: see ground.ts.)
export const SEA_SHELF_COLOR = 0x4a93c0
// (And a pond's, for the water in a barrel.)
export const POND_COLOR = 0x3a74b0

// The dungeons' floors, in tones as a texture's (the first the grout); and the line across the mouth of the boss's
// hall. (Their walls are in dungeon-walls.ts.)
const FLOORS: Readonly<Record<DungeonKind, { tones: readonly Rgb[]; line: Rgb; lineGlow: Rgb }>> = {
  crypt: {
    tones: [0x4d5e70, 0x62768a, 0x7b91a5, 0x8a9fb2, 0x99aec1, 0xaabfd0, 0xc2d6e6, 0xdbe8f4].map(rgb),
    line: rgb(0x5aa8e8),
    lineGlow: rgb(0xc8ecff),
  },
  pyramid: {
    tones: [0x80633c, 0x9a7b4c, 0xb3945f, 0xbfa26c, 0xccb07b, 0xd8bf8b, 0xe5cfa2, 0xf0dfba].map(rgb),
    line: rgb(0xe0a030),
    lineGlow: rgb(0xffe6a0),
  },
}

// What a tile of the ground is, for the 3D view's heights and walls.
export type GroundKind = Readonly<{ kind: 'sea' } | { kind: 'pond' } | { kind: 'land' } | { kind: 'dungeon'; part: DungeonPart; look: DungeonKind }>
// One of each, shared by every tile (a chunk has a thousand tiles, and is painted as the player walks).
const SEA_TILE: GroundKind = { kind: 'sea' }
const POND_TILE: GroundKind = { kind: 'pond' }
const LAND_TILE: GroundKind = { kind: 'land' }
const DUNGEON_TILES = new Map<string, GroundKind>()
const dungeonTile = (part: DungeonPart, look: DungeonKind): GroundKind => {
  const key = `${look}|${part}`
  let tile = DUNGEON_TILES.get(key)
  if (!tile) {
    tile = { kind: 'dungeon', part, look }
    DUNGEON_TILES.set(key, tile)
  }
  return tile
}

// The facts of a chunk's tiles and a margin round them, and its picture.
export type GroundChunk = {
  // What each tile is (for tiles in the chunk and MARGIN round it).
  tileAt(x: number, y: number): GroundKind
  // The picture: `size` by `size` pixels of RGBA, the chunk's top left tile first.
  pixels: Uint8ClampedArray
  size: number
}

// ---- the layers, from the lowest to the highest: each laps over those before it

const SEA = 0
const POND = 1
const LAYERS: ReadonlyArray<TextureKey | 'water'> = ['water', 'water', 'beach', 'sandstone', 'desert', 'rock', 'forest', 'meadow', 'snow', 'fog']
const layerOf = (key: TextureKey): number => LAYERS.indexOf(key)
const [BEACH, SANDSTONE, DESERT, ROCK, FOREST, MEADOW, SNOW, FOG] = (['beach', 'sandstone', 'desert', 'rock', 'forest', 'meadow', 'snow', 'fog'] as const).map(
  layerOf,
)
const DUNGEON = LAYERS.length
// Whether two grounds meet round a patch of stone under ore (see `stonyAt`), and how soon the bits of it past its edge
// give out.
const isPatch = (a: number, b: number): boolean => (a === ROCK && b === MEADOW) || (a === MEADOW && b === ROCK) || a === SANDSTONE || b === SANDSTONE
const PATCH_FADES = 0.45
const isGrass = (layer: number): boolean => layer === FOREST || layer === MEADOW

const TILE = PIXELS_PER_TILE_3D
const SIZE = CHUNK_SIZE * TILE
const MASK = SWATCH - 1
// How far round a chunk what each tile is gets worked out (tiles): as far as water looks for its bank.
const MARGIN = 4

// How much of a pixel's ground is from the tile before its own, its own and the one after, by where in its tile it is.
const SHARES = Array.from({ length: TILE }, (_, i) => tileShares((i + 0.5) / TILE))

// How far the edges between grounds wander, in bends and in their pixels.
const LAP_BENDS = 0.56
const LAP_BLADES = 0.12
const LAP_TEETH = 0.42
// How far in from its edge a ground is in the shadow of the one lapping over it, or wet by the water.
const SHADOW = 0.1
const WET = 0.17
const BANK = 0.11

// How a ground is painted: as it is, in the shadow of the one over it, or wet.
const PLAIN = 0
const SHADED = 1
const DAMP = 2
const SHADES: ReadonlyArray<(color: Rgb) => Rgb> = [
  (color) => color,
  (color) => [color[0] * 0.74, color[1] * 0.69, color[2] * 0.68],
  (color) => [color[0] * 0.84, color[1] * 0.83, color[2] * 0.82],
]

// ---- water

// How deep water is, in steps from the waterline to the deep ocean, and what is seen through it at each: its colour,
// and how much of the bed it hides. The shelf comes to SHELF_DEPTH, and the rest of the way is down off its edge.
const DEPTHS = 40
const SHELF_DEPTH = 0.46
type Water = ReadonlyArray<readonly [depth: number, color: number, hides: number]>
const SEA_WATER: Water = [
  [0, 0x70cbd0, 0.36],
  [0.1, 0x55b7cd, 0.55],
  [0.24, 0x479dcb, 0.72],
  [SHELF_DEPTH, SEA_SHELF_COLOR, 0.86],
  [0.7, 0x2f689c, 0.97],
  [1, 0x1a4274, 1],
]
const FRESH_WATER: Water = [
  [0, 0x6fb6bf, 0.5],
  [0.12, 0x559fc0, 0.64],
  [0.3, 0x458abd, 0.76],
  [SHELF_DEPTH, POND_COLOR, 0.84],
  [1, POND_COLOR, 0.9],
]
const GLINT = rgb(0xe2f6ee)
const WATERLINE = packed(rgb(0xcfe8dc))
// How far from its bank (tiles) the sea is as deep as its shelf, and a pond as deep as it gets.
const SHELVES_OVER = 4.5
const POND_OVER = 1.25

// Every colour a texture is painted in: for a ground, its tones in each of SHADES; for a bed, its tones under each
// depth of water, in each light (see waterLight).
const LIGHTS = 3
type Painted = { swatches: readonly [Uint8Array, Uint8Array]; colors: Uint32Array }
const once = <Value>(make: () => Value): (() => Value) => {
  let made: Value | undefined
  return () => (made ??= make())
}
const tonesOf = (key: TextureKey): Rgb[] => {
  const { tones } = TEXTURES[key]()
  return Array.from({ length: TONES }, (_, tone) => tones[Math.min(tone, tones.length - 1)])
}
const groundOf = (key: TextureKey): (() => Painted) =>
  once(() => {
    const tones = tonesOf(key)
    return { swatches: TEXTURES[key]().swatches, colors: Uint32Array.from(SHADES.flatMap((shade) => tones.map((tone) => packed(shade(tone))))) }
  })
// Each layer's (the water's own is the bare bank of a pond: BARE_POND).
const GROUNDS = LAYERS.map((key) => groundOf(key === 'water' ? 'silt' : key))
const BARE_POND = POND
const bed = (key: TextureKey, water: Water): Painted => {
  const colors = new Uint32Array(DEPTHS * LIGHTS * TONES)
  for (let step = 0; step < DEPTHS; step++) {
    const depth = step / (DEPTHS - 1)
    const next = Math.max(
      1,
      water.findIndex(([at]) => at >= depth),
    )
    const [from, to] = [water[next - 1], water[next]]
    const t = (depth - from[0]) / (to[0] - from[0])
    const color = mixed(rgb(from[1]), rgb(to[1]), t)
    const hides = from[2] + (to[2] - from[2]) * t
    for (let light = 0; light < LIGHTS; light++) {
      for (const [tone, under] of tonesOf(key).entries()) {
        let seen = mixed(mixed(under, [under[0] * 0.8, under[1] * 0.86, under[2] * 0.9], 0.7), color, hides)
        if (light === LINE) seen = mixed(seen, GLINT, water === FRESH_WATER ? 0.09 : 0.02 + 0.24 * (1 - depth) ** 3)
        else if (light === SHADE) seen = mixed(seen, [0, 20, 50], 0.07)
        colors[(step * LIGHTS + light) * TONES + tone] = packed(seen)
      }
    }
  }
  return { swatches: TEXTURES[key]().swatches, colors }
}
const BEDS = [
  once(() => bed('seabed', SEA_WATER)),
  once(() => bed('rock', SEA_WATER)),
  once(() => bed('silt', FRESH_WATER)),
  once(() => bed('seabed', FRESH_WATER)),
]
const [SAND_BED, ROCK_BED, SILT_BED, RIVER_SAND_BED] = [0, 1, 2, 3]

// What is strewn on a tile of a texture, if anything, and where on it.
type Lying = { stamp: Stamp; x: number; y: number }
function strewnOn(key: TextureKey, seed: number, x: number, y: number): Lying | undefined {
  const { strewn } = TEXTURES[key]()
  let roll = (hashInts(seed, x, y, 81) % 1000) / 1000
  for (const { chance, stamps } of strewn) {
    if (roll < chance) {
      const pick = hashInts(seed, x, y, 82)
      const stamp = stamps[pick % stamps.length]
      return { stamp, x: (pick >>> 8) % (TILE - stamp.width + 1), y: (pick >>> 16) % (TILE - stamp.height + 1) }
    }
    roll -= chance
  }
  return undefined
}
const toneOn = (lying: Lying, px: number, py: number): number => {
  const x = px - lying.x
  const y = py - lying.y
  return x < 0 || y < 0 || x >= lying.stamp.width || y >= lying.stamp.height ? CLEAR : lying.stamp.tones[y * lying.stamp.width + x]
}

// Lays what of it is on a row of its tile's pixels.
function strew(lying: Lying, py: number, put: (px: number, tone: number) => void): void {
  for (let px = lying.x; px < lying.x + lying.stamp.width; px++) {
    const tone = toneOn(lying, px, py)
    if (tone !== CLEAR) put(px, tone)
  }
}

// Whether a tile off the mountains is bare stone: where a camp's rocks lie (or other ore: `ores`), and on some of the tiles round each of them
// (most of those beside it, few of those at its corners), so they lie on ragged patches of it.
function stonyAt(terrain: Terrain, ores: ReadonlySet<number>, x: number, y: number): boolean {
  const oreAt = (tx: number, ty: number): boolean => campRockAt(terrain, tx, ty) || ores.has(tileKey(tx, ty))
  if (oreAt(x, y)) return true
  const roll = hashInts(terrain.seed, x, y, 83) % 100
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (roll < (dx !== 0 && dy !== 0 ? 25 : 75) && oreAt(x + dx, y + dy)) return true
  return false
}

// No ore but the camps' own.
const NO_ORES: ReadonlySet<number> = new Set()
// How far from ore the ground of a chunk may be painted by it (tiles).
export const ORE_REACH = MARGIN + 1

// Works out a chunk's ground; `fogged`: the far islands under their fog; `ores`: the tiles with ore on them besides those
// the camps grew (by `tileKey`).
export function groundChunk(terrain: Terrain, cx: number, cy: number, fogged = false, ores = NO_ORES): GroundChunk {
  const seed = terrain.seed
  const left = cx * CHUNK_SIZE
  const top = cy * CHUNK_SIZE
  // ---- what each tile is, over the chunk and MARGIN tiles round it
  const m = MARGIN
  const n = CHUNK_SIZE + 2 * m
  const near = (x: number, y: number): number => (y - top + m) * n + (x - left + m)
  const layers = new Uint8Array(n * n)
  const kinds = new Array<GroundKind>(n * n)
  // (1 in the deep ocean.)
  const deep = new Uint8Array(n * n)
  const layerAt = (x: number, y: number): [number, GroundKind] => {
    if (inDungeonDark(x, y)) return [DUNGEON, dungeonTile(dungeonPartAt(x, y) ?? 'void', dungeonKindAt(x, y) ?? 'crypt')]
    const site = biomeSiteAt(terrain, x, y)
    if (!site) return [SEA, SEA_TILE]
    if (fogged && site.biome.fogged) return [FOG, LAND_TILE]
    if (waterAt(terrain, x, y)) return [POND, POND_TILE]
    if (site.biome.ground === 'rock') return [snowOnTile(terrain, x, y) ? SNOW : ROCK, LAND_TILE]
    if (site.biome.ground === 'sand') return [stonyAt(terrain, ores, x, y) ? SANDSTONE : DESERT, LAND_TILE]
    if (isBeachAt(terrain, x, y)) return [BEACH, LAND_TILE]
    if (site.biome.key === 'meadow') return [stonyAt(terrain, ores, x, y) ? ROCK : MEADOW, LAND_TILE]
    return [FOREST, LAND_TILE]
  }
  const dungeonPart = (x: number, y: number): DungeonPart => {
    const kind = kinds[near(x, y)]
    return kind.kind === 'dungeon' ? kind.part : 'void'
  }
  for (let y = top - m; y < top + CHUNK_SIZE + m; y++) {
    for (let x = left - m; x < left + CHUNK_SIZE + m; x++) {
      const i = near(x, y)
      ;[layers[i], kinds[i]] = layerAt(x, y)
      if (layers[i] === SEA && isDeepSeaAt(terrain, x, y)) deep[i] = 1
    }
  }
  // ---- what changes slowly, on the corners of tiles (the pixels blend between them): how light the ground is, which
  // of its two textures it has, how deep the water, how much of it is fresh, and how much
  // rock there is round it
  const c = CHUNK_SIZE + 1
  const lightness = new Float32Array(c * c)
  const depth = new Float32Array(c * c)
  const fresh = new Float32Array(c * c)
  const rocky = new Float32Array(c * c)
  const variety = new Float32Array(c * c)
  const bank = bankDistance(layers, n)
  for (let y = 0; y < c; y++) {
    for (let x = 0; x < c; x++) {
      const i = y * c + x
      lightness[i] = organicNoise(seed, left + x, top + y, 6)
      variety[i] = organicNoise(seed + 23, left + x, top + y, 5)
      let deeps = 0
      let ponds = 0
      let water = 0
      for (let dy = -2; dy < 2; dy++) {
        for (let dx = -2; dx < 2; dx++) {
          const j = (y + m + dy) * n + (x + m + dx)
          deeps += deep[j]
          if (layers[j] <= POND) water++
          if (layers[j] === POND) ponds++
        }
      }
      fresh[i] = water > 0 ? ponds / water : 0
      if (water > 0) {
        let rocks = 0
        for (let dy = -3; dy < 3; dy++) {
          for (let dx = -3; dx < 3; dx++) {
            const near = layers[(y + m + dy) * n + (x + m + dx)]
            if (near === ROCK || near === SNOW) rocks++
          }
        }
        rocky[i] = rocks / 36
      }
      const j = (y + m) * n + (x + m)
      const from = Math.max(0, (bank[j] + bank[j - 1] + bank[j - n] + bank[j - n - 1]) / 4 - 0.5)
      const shallow = SHELF_DEPTH * smooth(Math.min(1, from / (SHELVES_OVER + (POND_OVER - SHELVES_OVER) * fresh[i])))
      depth[i] = shallow + (1 - shallow) * (deeps / 16)
    }
  }

  // ---- the picture
  const { bends, blades, teeth } = edgeNoise()
  const lights = waterLight()
  const colors = new Uint32Array(SIZE * SIZE)
  // Which layers are round a tile, and how much of each is round a pixel of it.
  const round: number[] = []
  const share = new Float32Array(LAYERS.length + 1)
  // Each field along the row of pixels being painted: where it starts, and how much it changes from one to the next.
  // (This is done for a quarter of a million pixels a chunk, as the player walks: so nothing is looked up or made for
  // each that can be for its row or its tile.)
  const light = new Slope(lightness)
  const kind = new Slope(variety)
  const deepness = new Slope(depth)
  const freshness = new Slope(fresh)
  const rockiness = new Slope(rocky)
  for (let ty = 0; ty < CHUNK_SIZE; ty++) {
    for (let tx = 0; tx < CHUNK_SIZE; tx++) {
      const x = left + tx
      const y = top + ty
      const i = near(x, y)
      const layer = layers[i]
      if (layer === DUNGEON) {
        paintDungeon(colors, tx * TILE, ty * TILE, seed, x, y, kinds[i], dungeonPart)
        continue
      }
      round.length = 0
      let foggy = false
      for (let dy = -n; dy <= n; dy += n) {
        for (let dx = -1; dx <= 1; dx++) {
          const other = layers[i + dy + dx]
          if (other === FOG) foggy = true
          if (!round.includes(other)) round.push(other)
        }
      }
      // (A far island's coast is not to be seen through its fog: nothing laps over it.)
      if (foggy) round.splice(0, round.length, layer)
      const watery = round.some((other) => other <= POND)
      const dry = round.some((other) => other > POND)
      const corner = ty * c + tx
      const isWater = layer <= POND
      const alone = round.length === 1
      const own = LAYERS[layer]
      const lying = isWater ? strewnOn(layer === POND ? 'silt' : 'seabed', seed, x, y) : alone && own !== 'water' ? strewnOn(own, seed, x, y) : undefined
      const plain = isWater ? undefined : GROUNDS[layer]()
      const bare = GROUNDS[round.includes(POND) ? BARE_POND : BEACH]()
      const abyss = !dry && Math.min(depth[corner], depth[corner + 1], depth[corner + c], depth[corner + c + 1]) >= 1
      // (Where its swatches are taken from: they go on by the world's own pixels, whatever the chunk.)
      const column = (x * TILE) & MASK
      for (let py = 0; py < TILE; py++) {
        const fy = (py + 0.5) / TILE
        const start = (((y * TILE + py) & MASK) * SWATCH) | column
        const out = (ty * TILE + py) * SIZE + tx * TILE
        light.along(corner, c, fy)
        kind.along(corner, c, fy)
        // A stretch of one kind of ground: its texture, lighter here and darker there.
        if (plain && alone) {
          const { colors: painted, swatches } = plain
          for (let px = 0; px < TILE; px++) {
            const at = start + px
            const bend = bends[at] - 0.5
            const tone = swatches[kind.from + kind.step * px + bend * 0.5 > 0.5 ? 1 : 0][at]
            colors[out + px] = painted[lighter(tone, light.from + light.step * px + bend * 0.3 + (blades[at] - 0.5) * 0.05)]
          }
          if (lying) strew(lying, py, (px, tone) => (colors[out + px] = painted[tone]))
          continue
        }
        // Out on the deep ocean, with no bed to be seen.
        if (abyss) {
          const { colors: painted } = BEDS[SAND_BED]()
          for (let px = 0; px < TILE; px++) {
            const at = start + px
            const step = Math.min(DEPTHS - 1, (DEPTHS - 0.5 + (bends[at] - 0.5) * 3.4 + (blades[at] - 0.5) * 0.9) | 0)
            colors[out + px] = painted[(step * LIGHTS + lights[at]) * TONES]
          }
          continue
        }
        if (watery) {
          deepness.along(corner, c, fy)
          freshness.along(corner, c, fy)
          rockiness.along(corner, c, fy)
        }
        const down = SHARES[py]
        for (let px = 0; px < TILE; px++) {
          const at = start + px
          const bend = bends[at] - 0.5
          const blade = blades[at] - 0.5
          const which = kind.from + kind.step * px + bend * 0.5 > 0.5 ? 1 : 0
          let wetness = 1
          let best = layer
          let second = -1
          let lead = 1
          if (dry) {
            const over = SHARES[px]
            for (let k = 0; k < round.length; k++) share[round[k]] = 0
            for (let r = 0; r < 3; r++) {
              const j = i + (r - 1) * n
              share[layers[j - 1]] += over[0] * down[r]
              share[layers[j]] += over[1] * down[r]
              share[layers[j + 1]] += over[2] * down[r]
            }
            // The land that there is the most of here, each kind's edge wandering its own way.
            let most = -1
            let next = -1
            let land = 0
            best = -1
            for (let k = 0; k < round.length; k++) {
              const other = round[k]
              if (other <= POND || share[other] === 0) continue
              land += share[other]
              const wander =
                (bends[(at + other * 7919) & (SWATCH * SWATCH - 1)] - 0.5) * LAP_BENDS +
                blade * LAP_BLADES +
                (isGrass(other) ? (teeth[at] - 0.5) * LAP_TEETH : 0)
              const much = share[other] * (1 + wander * 2) + (other > ROCK ? 0.05 : 0)
              if (much > most) {
                next = most
                second = best
                most = much
                best = other
              } else if (much > next) {
                next = much
                second = other
              }
            }
            if (second >= 0) lead = most - next
            // (Stone under ore breaks up into the ground round it: bits of each lie out in the other, fewer further on.)
            if (second >= 0 && isPatch(best, second)) {
              const stray = teeth[(at + 4099) & (SWATCH * SWATCH - 1)] * 0.6 + blades[(at + 9001) & (SWATCH * SWATCH - 1)] * 0.4
              if (stray > 0.52 + lead * PATCH_FADES) [best, second] = [second, best]
              lead = Math.max(lead, best === ROCK || second === ROCK ? SHADOW * 0.6 : SHADOW)
            }
            wetness = watery ? DRY_FROM + bend * DRY_WANDER + blade * 0.05 - land : -1
          }
          if (wetness > 0) {
            // Water, over its bed.
            const salt = freshness.from + freshness.step * px + bend * 0.7 < 0.5
            if (dry && salt && wetness < 0.035 && blade > -0.06) {
              colors[out + px] = WATERLINE
              continue
            }
            const stony = rockiness.from + rockiness.step * px + bend * 0.2 + blade * 0.1 > 0.12
            const under = BEDS[stony ? ROCK_BED : salt ? SAND_BED : best === BEACH || best === DESERT ? RIVER_SAND_BED : SILT_BED]()
            const deep = deepness.from + deepness.step * px
            const step = Math.round(deep * (DEPTHS - 1) + bend * 3.4 * Math.min(1, deep * 6) + blade * 0.9)
            const shown = step < 0 ? 0 : step >= DEPTHS ? DEPTHS - 1 : step
            const mark = lying && isWater ? toneOn(lying, px, py) : CLEAR
            colors[out + px] = under.colors[(shown * LIGHTS + lights[at]) * TONES + (mark !== CLEAR ? mark : under.swatches[which][at])]
            continue
          }
          // Dry land: a strip of bare bank between grass and water; and shaded where a higher ground laps over it.
          const grassy = isGrass(best)
          const isBare = grassy && wetness > -BANK
          const { swatches, colors: painted } = isBare ? bare : GROUNDS[best]()
          const under = second > best && lead < SHADOW
          const over = second >= 0 && second < best && lead < SHADOW * 0.6
          const shade = under || (grassy && !isBare && wetness > -BANK - 0.05) ? SHADED : isBare || (wetness > -WET && !grassy && best !== SNOW) ? DAMP : PLAIN
          const tone = lighter(swatches[which][at], light.from + light.step * px + bend * 0.3 + blade * 0.05)
          colors[out + px] = painted[shade * TONES + (over && !isBare && tone < RAMP - 1 ? tone + 1 : tone)]
        }
      }
    }
  }
  return { tileAt: (x, y) => kinds[near(x, y)] ?? SEA_TILE, pixels: new Uint8ClampedArray(colors.buffer), size: SIZE }
}

// A field kept on the corners of a chunk's tiles, along a row of a tile's pixels: its value at the first of them, and
// how much it changes from each to the next.
class Slope {
  from = 0
  step = 0
  constructor(private readonly field: Float32Array) {}

  // The row `fy` down the tile whose top left corner is `corner` (with `across` corners to a row of them).
  along(corner: number, across: number, fy: number): void {
    const { field } = this
    const left = field[corner] + (field[corner + across] - field[corner]) * fy
    const right = field[corner + 1] + (field[corner + across + 1] - field[corner + 1]) * fy
    this.step = (right - left) / TILE
    this.from = left + this.step / 2
  }
}

// A tone of the ground in the lighter and the darker stretches of it (`light` 0 to 1).
function lighter(tone: number, light: number): number {
  return tone >= RAMP ? tone : light > 0.62 ? Math.min(RAMP - 1, tone + 1) : light < 0.36 && tone > 0 ? tone - 1 : tone
}

// How far each tile of water is from its bank (0 on land; a step across counts 1, and one from corner to corner 1.4),
// as far as MARGIN is known.
function bankDistance(layers: Uint8Array, n: number): Float32Array {
  const far = SHELVES_OVER + 1
  const distance = Float32Array.from(layers, (layer) => (layer <= POND ? far : 0))
  const relax = (i: number, x: number, y: number, dx: number, dy: number): void => {
    if (x + dx < 0 || y + dy < 0 || x + dx >= n || y + dy >= n) return
    distance[i] = Math.min(distance[i], distance[i + dy * n + dx] + (dx !== 0 && dy !== 0 ? 1.4 : 1))
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [dx, dy] of BEFORE) relax(y * n + x, x, y, dx, dy)
  for (let y = n - 1; y >= 0; y--) for (let x = n - 1; x >= 0; x--) for (const [dx, dy] of BEFORE) relax(y * n + x, x, y, -dx, -dy)
  return distance
}
const BEFORE = [
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const

// ---- the dungeons

// A tile of a dungeon: its floor, a flagstone in the dungeon's stone; or the top of its wall (see dungeon-walls.ts).
// What is marked on it: the holes of the spikes hidden under it (three rows of them, small and dark, easy to miss
// unless you know to look), the glowing line across the mouth of the boss's hall, or the waiting room's smoother stone.
function paintDungeon(
  colors: Uint32Array,
  left: number,
  top: number,
  seed: number,
  x: number,
  y: number,
  kind: GroundKind,
  partAt: (x: number, y: number) => DungeonPart,
): void {
  if (kind.kind !== 'dungeon') return
  if (kind.part !== 'floor') {
    paintWallTop(colors, SIZE, left, top, x, y, kind.look, kind.part, partAt)
    return
  }
  const { tones, line, lineGlow } = FLOORS[kind.look]
  const known = tones.map(packed)
  const flags = flagstones()
  const pick = hashInts(seed, x, y, 41)
  const mark = dungeonMarkAt(x, y)
  const trap = dungeonTrapAt(x, y)
  const spikes = trap !== undefined && !DUNGEON_TRAPS[trap].wall
  const flag = flags[mark === 'waiting' ? WHOLE_FLAGS[pick % WHOLE_FLAGS.length] : pick % flags.length]
  const shift = mark === 'waiting' ? 0 : ((pick >>> 8) % 3) - 1
  const { bends } = edgeNoise()
  const isWall = (dx: number, dy: number): boolean => partAt(x + dx, y + dy) !== 'floor'
  const [north, west, east] = [isWall(0, -1), isWall(-1, 0), isWall(1, 0)]
  const lies = liesColors(kind.look)
  for (let py = 0; py < TILE; py++) {
    for (let px = 0; px < TILE; px++) {
      const out = (top + py) * SIZE + left + px
      let tone = flag[py * TILE + px]
      if (tone > 0) {
        // Frost lying on the crypt's stones in patches, and sand on the pyramid's.
        const lying = bends[((y * TILE + py) & MASK) * SWATCH + ((x * TILE + px) & MASK)] > 0.66 ? 1 : 0
        // Dark along the foot of a wall.
        const foot = north && py < 3 ? (py === 0 ? -2 : -1) : (west && px === 0) || (east && px === TILE - 1) ? -1 : 0
        tone = Math.max(1, Math.min(7, tone + shift + lying + foot))
      }
      colors[out] = known[tone]
      // What has gathered at the foot of the wall behind it, out over the floor.
      const heap = north ? heapAt(x * TILE + px) : 0
      if (py < heap) colors[out] = lies[py === heap - 1 ? 0 : 1]
      if (mark === 'line' && py >= 5 && py < 11) {
        const notch = py >= 7 && py < 9 && (px >> 1) % 3 === 1
        colors[out] = packed(notch ? line : mixed(line, lineGlow, py === 5 || py === 10 ? 0.35 : 0.8))
      } else if (spikes && SPIKE_AT.has(px) && SPIKE_AT.has(py)) colors[out] = packed(mixed(tones[tone], tones[0], 0.75))
    }
  }
}
// The flagstones laid whole, with no crack in them (see `flagstones`).
const WHOLE_FLAGS = [0, 4, 6, 10]
const SPIKE_AT = new Set([2, 3, 7, 8, 12, 13])
