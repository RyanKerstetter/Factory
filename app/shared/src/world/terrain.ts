import { hashInts, valueNoise } from '../core/rng.ts'
import { organicNoise } from '../core/noise.ts'
import { DUNGEON_AIR, dungeonKindAt, type DungeonKind } from './dungeon.ts'
import { WORLD_GEN } from './world-gen-data.ts'
import { CHUNK_SIZE, SUB } from '../core/constants.ts'
import { chunkId, type Box, tileMiddle } from '../core/geometry.ts'
import { TileFacts } from './tile-facts.ts'

// The land: a chain of biomes, one per step of progression, each an island of its own (a rough, bumpy disc) in a sea
// that goes on for ever. Each lies a short way over the sea from the one before it in the chain (`islands` in
// data/world-gen.json): their coasts wander in and out freely, but only a little on the sides that face each other, so
// the sea between can never close (see `wanderAt`); the only way over is by raft. The shallow sea (the shelf) reaches
// further out on the sides facing a neighbour and joins up across the gap (see `shelfWidthAt`), so it shows the way
// over. Islands not next to each other in the chain keep well clear of each other. The first two (the forest, the
// mountains) lie the way the seed picks; after them the chain curves round (the meadow, the desert: see `turn`).
// A biome that `joins` the one before it is not over the sea from it but one land with it: placed so the two overlap
// well (JOIN_OVERLAP_PERCENT), their coasts wandering freely there, so the noise shapes where they meet and where the
// one gives way to the other (each tile is the biome it is deeper inside). The desert joins the meadow so. The meadow
// and the desert are shrouded in fog (`fogged`): nobody sees them or sets foot on them
// until they have eaten a truesight flesh (see `isFoggedAt`).
//
// It is all worked out from the world's seed and its TerrainSettings, the same on the server and on every page: the
// sites are whole numbers, and each tile is tested with whole-number noise and Math.sqrt (which every JavaScript engine
// rounds the same), so a tile is land or sea, and in one biome or another, everywhere alike.

// ---- the biomes, in the order players move through them

export type BiomeKey = 'forest' | 'mountain' | 'meadow' | 'desert'

export type BiomeDef = {
  key: BiomeKey
  name: string
  // Its size against the world's biome radius (see WORLD_SIZES), in percent.
  radiusPercent: number
  // The air temperature, in °C: at the side it joins the biome before it (`edge`) and at its far side (`core`), and
  // smoothly between: `curve` above 1 keeps it near `edge` for longer and drops it faster towards the far side, so the
  // cold is deep in. The first biome is `edge` all over.
  temperature: { edge: number; core: number; curve: number }
  // What grows back by itself here (see WildGrowth.spread), and whether ponds form.
  regrows: ReadonlyArray<'grass' | 'bush'>
  ponds: boolean
  // Whether plants take root in its ground (grass, berries, saplings: planted or spreading); not in the mountains'
  // rock and snow. Its beaches never (see `canGrowAt`).
  soil: boolean
  // What its ground is: grass (with sand beaches along the sea, if it has soil), rock (and snow where it is cold), or
  // sand all over (see `isSandAt`).
  ground: 'grass' | 'rock' | 'sand'
  // Shrouded in fog until a player has eaten a truesight flesh: they cannot see it or set foot on it (see `isFoggedAt`).
  fogged: boolean
  // One land with the biome before it, overlapping it (JOIN_OVERLAP_PERCENT), not over the sea from it.
  joins: boolean
  // For a biome after the second: how far round, in degrees, it lies from the way the chain was going (see `layOut`).
  turn: number
}

export const BIOMES: readonly BiomeDef[] = [
  {
    key: 'forest',
    name: 'Forest',
    radiusPercent: 100,
    temperature: { edge: 16, core: 16, curve: 1 },
    regrows: ['grass', 'bush'],
    ponds: false,
    soil: true,
    ground: 'grass',
    fogged: false,
    joins: false,
    turn: 0,
  },
  {
    key: 'mountain',
    name: 'Mountains',
    radiusPercent: 95,
    temperature: { edge: 12, core: -58, curve: 2.2 },
    regrows: [],
    ponds: false,
    soil: false,
    ground: 'rock',
    fogged: false,
    joins: false,
    turn: 0,
  },
  // The same size as the mountains.
  {
    key: 'meadow',
    name: 'Meadow',
    radiusPercent: 95,
    temperature: { edge: 16, core: 16, curve: 1 },
    regrows: ['grass'],
    ponds: false,
    soil: true,
    ground: 'grass',
    fogged: true,
    joins: false,
    turn: 70,
  },
  {
    key: 'desert',
    name: 'Desert',
    radiusPercent: 95,
    temperature: { edge: 16, core: 16, curve: 1 },
    regrows: [],
    ponds: false,
    soil: false,
    ground: 'sand',
    fogged: true,
    joins: true,
    turn: 45,
  },
]

// The islands, from data/world-gen.json: how ragged every coast is (`bumpiness`, 0 near round to 100 deep bays and long
// points); the least sea between neighbours (`gap`, tiles) and how far their facing coasts wander (`facingBump`,
// tiles); and the shelf: how wide it is (`shelf`, tiles from land), how much wider on a side facing a neighbour
// (`shelfFacing`), and how wide (each side) the shallows joining two neighbours are at their narrowest (`shelfJoin`).
const ISLANDS = WORLD_GEN.islands
// The least sea, in tiles, between two biomes that are not next to each other in the chain.
const OCEAN_GAP = 24
// How far the bumpiest coast (bumpiness 100) reaches in and out of a biome's radius, in percent of the radius.
const MAX_BUMP_PERCENT = 45
// The coast facing a neighbour reaches out only `facingBump` within 30° of the line to the neighbour's middle, freely
// past 70°, and between the two in between (see `wanderAt`).
const COS_FACING = Math.cos((30 * Math.PI) / 180)
const COS_FREE = Math.cos((70 * Math.PI) / 180)
// How much two biomes that join (`joins`) overlap: their middles are this much (in percent) nearer than their two radii.
export const JOIN_OVERLAP_PERCENT = 25

// ---- what a game picks when it is made

// The size presets the menu offers, and the radius of a biome (one at 100 percent) in each, in tiles. A world keeps
// the radius itself (`TerrainSettings`), not the preset, so changing these never changes a world already made.
export type WorldSize = 'small' | 'medium' | 'large' | 'huge'
export const WORLD_SIZES: Readonly<Record<WorldSize, { label: string; radius: number }>> = {
  small: { label: 'Small', radius: 45 },
  medium: { label: 'Medium', radius: 70 },
  large: { label: 'Large', radius: 110 },
  huge: { label: 'Extra large', radius: 160 },
}
export const WORLD_SIZE_KEYS = Object.keys(WORLD_SIZES) as WorldSize[]
export const DEFAULT_WORLD_SIZE: WorldSize = 'medium'

// A world's land: the radius of a biome at 100 percent, in tiles (a whole number from MIN_RADIUS to MAX_RADIUS).
export type TerrainSettings = { radius: number }
export const DEFAULT_TERRAIN: Readonly<TerrainSettings> = { radius: WORLD_SIZES[DEFAULT_WORLD_SIZE].radius }
export const MIN_RADIUS = 20
export const MAX_RADIUS = 400

// Settings put right: a whole radius in range, or else the default.
export function cleanTerrain(settings: { radius?: unknown } | undefined): TerrainSettings {
  const radius = settings?.radius
  if (typeof radius === 'number' && Number.isInteger(radius) && radius >= MIN_RADIUS && radius <= MAX_RADIUS) return { radius }
  return { ...DEFAULT_TERRAIN }
}

// ---- the layout

// A biome's place in a world: its middle (tiles), radius and how far its coast wanders in and out (tiles).
export type BiomeSite = { biome: BiomeDef; index: number; x: number; y: number; radius: number; bump: number }

export type Terrain = {
  readonly seed: number
  readonly settings: TerrainSettings
  readonly sites: readonly BiomeSite[]
  // The tiles any island can reach (outside it is all sea), each way.
  readonly reach: { left: number; right: number; top: number; bottom: number }
}

// The directions a biome can lie in from the one before it: sixteen, as whole numbers out of 1024.
const DIRECTIONS: ReadonlyArray<readonly [number, number]> = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8
  return [Math.round(Math.cos(angle) * 1024), Math.round(Math.sin(angle) * 1024)] as const
})

// The islands after the second (the meadow, the desert) curve round: each lies its `turn` round from the way the chain
// was going (the line from the island two before it to the one before it), always turned to the same side (which side
// is the seed's: `curveSide`), with its middle as far from the one before's as the second island's is from the
// first's; or, one that `joins` the one before, as far as their two radii less JOIN_OVERLAP_PERCENT. The turn as whole
// numbers out of 4096 (`turnOf`), so every engine works out the same tiles.
function turnOf(degrees: number): { cos: number; sin: number } {
  return { cos: Math.round(Math.cos((degrees * Math.PI) / 180) * 4096), sin: Math.round(Math.sin((degrees * Math.PI) / 180) * 4096) }
}

// Which way the chain curves after the second island: 1 or -1 (clockwise or not, as the map shows it).
export function curveSide(seed: number): 1 | -1 {
  return hashInts(seed, 503) % 2 === 0 ? 1 : -1
}

const made = new Map<string, Terrain>()

// The terrain of a world (worked out once per seed and settings, then kept).
export function terrainOf(seed: number, settings?: Partial<TerrainSettings>): Terrain {
  const clean = cleanTerrain(settings)
  const key = `${seed}|${clean.radius}`
  let terrain = made.get(key)
  if (!terrain) {
    const sites = layOut(seed, clean)
    const edge = (site: BiomeSite): number => site.radius + site.bump + 1
    terrain = {
      seed,
      settings: clean,
      sites,
      reach: {
        left: Math.min(...sites.map((site) => site.x - edge(site))),
        right: Math.max(...sites.map((site) => site.x + edge(site))),
        top: Math.min(...sites.map((site) => site.y - edge(site))),
        bottom: Math.max(...sites.map((site) => site.y + edge(site))),
      },
    }
    made.set(key, terrain)
  }
  return terrain
}

function layOut(seed: number, settings: TerrainSettings): BiomeSite[] {
  const base = settings.radius
  const sites: BiomeSite[] = []
  let heading = hashInts(seed, 501) % DIRECTIONS.length
  for (let index = 0; index < BIOMES.length; index++) {
    const biome = BIOMES[index]
    const radius = Math.max(16, Math.round((base * biome.radiusPercent) / 100))
    const bump = Math.floor((radius * ISLANDS.bumpiness * MAX_BUMP_PERCENT) / 10_000)
    if (index === 0) {
      // The first biome is round the spawn.
      sites.push({ biome, index, x: 0, y: 0, radius, bump })
      continue
    }
    const before = sites[index - 1]
    if (index >= 2) {
      // Curving round (see `turn`): the way the chain was going, turned, as long a step as the first (or, joining
      // the one before, their two radii less JOIN_OVERLAP_PERCENT).
      const twoBack = sites[index - 2]
      const dx = before.x - twoBack.x
      const dy = before.y - twoBack.y
      const side = curveSide(seed)
      const { cos, sin } = turnOf(biome.turn)
      const rx = dx * cos - side * dy * sin
      const ry = side * dx * sin + dy * cos
      const step = biome.joins
        ? Math.round(((before.radius + radius) * (100 - JOIN_OVERLAP_PERCENT)) / 100)
        : Math.sqrt((sites[1].x - sites[0].x) ** 2 + (sites[1].y - sites[0].y) ** 2)
      const length = Math.sqrt(rx * rx + ry * ry)
      sites.push({ biome, index, x: before.x + Math.round((rx * step) / length), y: before.y + Math.round((ry * step) / length), radius, bump })
      continue
    }
    // Far enough apart that their facing coasts, wandering out as far as they can, still leave `gap` of sea between.
    const apart = before.radius + radius + ISLANDS.gap + facingBump(before.bump) + facingBump(bump)
    // Turn a little from the way the chain was going, trying the turns in an order of the seed's, and take the first
    // that keeps clear of every biome that is not next to this one.
    const turns = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]
    const start = hashInts(seed, index, 502) % 3
    let placed: BiomeSite | undefined
    for (let n = 0; n < turns.length && !placed; n++) {
      const turn = turns[(n + start) % turns.length]
      const direction = (((heading + turn) % DIRECTIONS.length) + DIRECTIONS.length) % DIRECTIONS.length
      const [dx, dy] = DIRECTIONS[direction]
      const x = before.x + Math.round((dx * apart) / 1024)
      const y = before.y + Math.round((dy * apart) / 1024)
      const clear = sites.slice(0, index - 1).every((other) => {
        const least = other.radius + other.bump + radius + bump + OCEAN_GAP
        return (other.x - x) ** 2 + (other.y - y) ** 2 >= least * least
      })
      if (clear || n === turns.length - 1) {
        placed = { biome, index, x, y, radius, bump }
        heading = direction
      }
    }
    sites.push(placed!)
  }
  return sites
}

// ---- tiles

// How far a coast facing a neighbour wanders, at most, for a site whose coast wanders `bump` elsewhere.
function facingBump(bump: number): number {
  return Math.min(bump, ISLANDS.facingBump)
}

// The sites next to a site in the chain (the islands it lies by).
function neighboursOf(terrain: Terrain, site: BiomeSite): BiomeSite[] {
  return [terrain.sites[site.index - 1], terrain.sites[site.index + 1]].filter((other) => other !== undefined)
}

// How far out past its radius a site's coast can reach at a point (tiles): its `bump`, but on a side facing a neighbour
// (within 30° of the line to its middle: COS_FACING) only `facingBump`, easing from one to the other out to 70°
// (COS_FREE). Its bays are not held in, only its points: so the coasts facing each other wiggle and bend like any
// other, but can never reach across the gap between them. Facing a neighbour it joins (see `joins`), it wanders freely.
export function wanderAt(terrain: Terrain, site: BiomeSite, x: number, y: number): number {
  const dx = x - site.x
  const dy = y - site.y
  const distance = Math.sqrt(dx * dx + dy * dy)
  let wander = site.bump
  if (distance === 0) return wander
  for (const other of neighboursOf(terrain, site)) {
    if (joined(site, other)) continue
    const ox = other.x - site.x
    const oy = other.y - site.y
    const cos = (dx * ox + dy * oy) / (distance * Math.sqrt(ox * ox + oy * oy))
    const facing = Math.max(0, Math.min(1, (cos - COS_FREE) / (COS_FACING - COS_FREE)))
    wander = Math.min(wander, site.bump + (facingBump(site.bump) - site.bump) * facing)
  }
  return wander
}

// Whether two sites are one land (the later `joins` the one before it).
function joined(a: BiomeSite, b: BiomeSite): boolean {
  return (b.index === a.index + 1 && b.biome.joins) || (a.index === b.index + 1 && a.biome.joins)
}

// How far inside a site's coast a tile is, in tiles (below 0 is outside it). The coast wanders in and out by up to
// `bump` (out no further than `wanderAt`): broad bays and points, with smaller wiggles on them.
function depthIn(terrain: Terrain, site: BiomeSite, x: number, y: number): number {
  const distance = Math.sqrt((x - site.x) ** 2 + (y - site.y) ** 2)
  if (site.bump === 0) return site.radius - distance
  const salt = 600 + site.index * 10
  const broad = valueNoise(terrain.seed, salt, x, y, Math.max(12, Math.floor(site.radius / 3)))
  const fine = valueNoise(terrain.seed, salt + 1, x, y, 7)
  // -1500 .. +1497, mostly near the middle.
  const wobble = (broad - 500) * 2 + (fine - 500)
  const out = Math.trunc((site.bump * wobble) / 1500)
  return site.radius + (out > 0 ? Math.min(out, wanderAt(terrain, site, x, y)) : out) - distance
}

// The biome a tile is in, or undefined for the sea. The islands never overlap (see `wanderAt`), but for two that join
// (see `joins`); where two do, the tile is the one it is deeper inside.
//
// Everything asks this (walking, water, sand, fog, what grows, the ground's picture), many times a tick, and working it
// out takes noise at every island near: so it is kept (see TileFacts: the site's index plus one, 0 for the sea). Only
// chunks within reach of an island are kept (anywhere else is sea at once), a few hundred kilobytes at most.
export function biomeSiteAt(terrain: Terrain, x: number, y: number): BiomeSite | undefined {
  const box = terrain.reach
  if (x < box.left || x > box.right || y < box.top || y > box.bottom) return undefined
  const index = SITES.at(terrain, x, y)
  return index === 0 ? undefined : terrain.sites[index - 1]
}
const SITES = new TileFacts<Terrain>((terrain, x, y) => (workOutSiteAt(terrain, x, y)?.index ?? -1) + 1)

// What `biomeSiteAt` keeps: worked out from the noise.
function workOutSiteAt(terrain: Terrain, x: number, y: number): BiomeSite | undefined {
  let best: BiomeSite | undefined
  let bestDepth = Number.NEGATIVE_INFINITY
  for (const site of terrain.sites) {
    // Far outside its widest coast: not this one.
    const reach = site.radius + site.bump + 1
    if (Math.abs(x - site.x) > reach || Math.abs(y - site.y) > reach) continue
    const depth = depthIn(terrain, site, x, y)
    if (depth > bestDepth) {
      best = site
      bestDepth = depth
    }
  }
  return best && bestDepth > 0 ? best : undefined
}

// ---- the shelf: the shallow sea by the land

// How far out from land the shelf reaches at a sea tile (tiles; Infinity where it is shallow however far the land is):
// `shelf`, more on a side facing a neighbouring island (by up to `shelfFacing`, the more the more squarely it faces it),
// and all the way across between neighbours: an ellipse round the two islands' middles, `shelfJoin` wide each side
// of the line between them at its narrowest (give or take a little, so its edges wander), so the shallows run from one
// island to the other and show the way over.
export function shelfWidthAt(terrain: Terrain, x: number, y: number): number {
  for (let i = 1; i < terrain.sites.length; i++) {
    const a = terrain.sites[i - 1]
    const b = terrain.sites[i]
    const apart = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2)
    const join = ISLANDS.shelfJoin * (0.75 + valueNoise(terrain.seed, 640, x, y, 9) / 2000)
    // The sum of the distances to the two middles that makes an ellipse `join` wide each side at its middle.
    const most = Math.sqrt(apart * apart + 4 * join * join)
    if (Math.sqrt((x - a.x) ** 2 + (y - a.y) ** 2) + Math.sqrt((x - b.x) ** 2 + (y - b.y) ** 2) <= most) return Infinity
  }
  // Off the coast of the island nearest (by how far out from its radius), wider the more squarely it faces a neighbour.
  let nearest: BiomeSite | undefined
  let nearestGap = Infinity
  for (const site of terrain.sites) {
    const gap = Math.sqrt((x - site.x) ** 2 + (y - site.y) ** 2) - site.radius
    if (gap < nearestGap) {
      nearest = site
      nearestGap = gap
    }
  }
  let width = ISLANDS.shelf
  if (!nearest) return width
  const dx = x - nearest.x
  const dy = y - nearest.y
  const distance = Math.sqrt(dx * dx + dy * dy)
  for (const other of neighboursOf(terrain, nearest)) {
    if (distance === 0) break
    const ox = other.x - nearest.x
    const oy = other.y - nearest.y
    const cos = (ox * dx + oy * dy) / (distance * Math.sqrt(ox * ox + oy * oy))
    if (cos > 0) width = Math.max(width, ISLANDS.shelf + ISLANDS.shelfFacing * cos * cos)
  }
  return width
}

// The widest the shelf is anywhere but between neighbours (see `shelfWidthAt`).
export const SHELF_MOST = ISLANDS.shelf + ISLANDS.shelfFacing

export function biomeAt(terrain: Terrain, x: number, y: number): BiomeDef | undefined {
  return biomeSiteAt(terrain, x, y)?.biome
}

export function isSeaAt(terrain: Terrain, x: number, y: number): boolean {
  return biomeSiteAt(terrain, x, y) === undefined
}

// Whether a tile is sand: all of a desert, or a beach, the land right along the sea (a tile beside it, not corner to
// corner) in a biome with soil (the mountains' shore is rock). As the ground is drawn (ground-colors.ts) and walked on
// (sounds.ts); a cactus only grows on it.
export function isSandAt(terrain: Terrain, x: number, y: number): boolean {
  const site = biomeSiteAt(terrain, x, y)
  if (!site) return false
  if (site.biome.ground === 'sand') return true
  if (!site.biome.soil) return false
  return isSeaAt(terrain, x + 1, y) || isSeaAt(terrain, x - 1, y) || isSeaAt(terrain, x, y + 1) || isSeaAt(terrain, x, y - 1)
}

// Whether a tile is the desert's sand (not a beach: only the desert's counts for what grows on sand, and for a
// spade); and whether it is a beach (sand along the sea, in a biome with soil), where nothing is grown or dug.
export function isDesertSandAt(terrain: Terrain, x: number, y: number): boolean {
  return biomeSiteAt(terrain, x, y)?.biome.ground === 'sand'
}
export function isBeachAt(terrain: Terrain, x: number, y: number): boolean {
  return isSandAt(terrain, x, y) && !isDesertSandAt(terrain, x, y)
}

// Whether a tile is under the fog that shrouds the far islands (a biome that is `fogged`): all of one, its rivers too.
// A player who has not eaten a truesight flesh cannot set foot there, and sees only fog.
export function isFoggedAt(terrain: Terrain, x: number, y: number): boolean {
  return biomeSiteAt(terrain, x, y)?.biome.fogged === true
}

// Whether plants can take root on a tile (grass, a berry bush, a sapling, planted or spreading there): land in a
// biome with soil, and not its sand.
export function canGrowAt(terrain: Terrain, x: number, y: number): boolean {
  const site = biomeSiteAt(terrain, x, y)
  return site !== undefined && site.biome.soil && !isSandAt(terrain, x, y)
}

// Every chunk with land in it, of any island (looked for every ISLAND_PROBE tiles), in order: what a world grows whole
// when it is made.
const ISLAND_PROBE = 2
export function islandChunks(terrain: Terrain): number[] {
  const chunks = new Set<number>()
  for (const site of terrain.sites) {
    const reach = site.radius + site.bump + CHUNK_SIZE
    for (let cy = Math.floor((site.y - reach) / CHUNK_SIZE); cy <= Math.floor((site.y + reach) / CHUNK_SIZE); cy++) {
      for (let cx = Math.floor((site.x - reach) / CHUNK_SIZE); cx <= Math.floor((site.x + reach) / CHUNK_SIZE); cx++) {
        let land = false
        for (let y = 0; y < CHUNK_SIZE && !land; y += ISLAND_PROBE) {
          for (let x = 0; x < CHUNK_SIZE && !land; x += ISLAND_PROBE) land = biomeSiteAt(terrain, cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y) !== undefined
        }
        if (land) chunks.add(chunkId(cx, cy))
      }
    }
  }
  return [...chunks].sort((a, b) => a - b)
}

// ---- temperature

// The air temperature at a point (in tiles; a fraction of a tile is fine), in °C, not rounded: what the ground's snow is
// drawn from, so it fades smoothly. In a biome after the first, it goes from its `edge` temperature where it meets the
// biome before it to its `core` temperature at its far side, along the line from the one to the other (bent by its
// `curve`); the sea takes the temperature of the biome nearest, the ice crypt is DUNGEON_AIR, and the pyramid is as warm
// as the desert outside it.
const PYRAMID_AIR = BIOMES.find((biome) => biome.key === 'desert')!.temperature.edge
export function airTemperatureAt(terrain: Terrain, x: number, y: number): number {
  const tileX = Math.floor(x)
  const tileY = Math.floor(y)
  const dungeon = dungeonKindAt(tileX, tileY)
  if (dungeon) return dungeon === 'crypt' ? DUNGEON_AIR : PYRAMID_AIR
  const site = biomeSiteAt(terrain, tileX, tileY) ?? nearestSite(terrain, x, y)
  const { edge, core, curve } = site.biome.temperature
  if (site.index === 0 || edge === core) return edge
  return edge + (core - edge) * Math.pow(depthShare(terrain, site, x, y), curve)
}

// How far into a biome after the first a point is, 0 (where it meets the biome before it) to 1 (its far side), along
// the line from the middle of the biome before it through its own.
function depthShare(terrain: Terrain, site: BiomeSite, x: number, y: number): number {
  const { meet, far, ux, uy, before } = axisOf(terrain, site)
  const along = (x - before.x) * ux + (y - before.y) * uy
  return Math.max(0, Math.min(1, (along - meet) / Math.max(1, far - meet)))
}

// The line a biome after the first is measured along: from the middle of the biome before it (`before`), one tile long
// each way (ux, uy); where the two meet on it, and its far side, in tiles along it.
function axisOf(terrain: Terrain, site: BiomeSite): { before: BiomeSite; ux: number; uy: number; meet: number; far: number } {
  const before = terrain.sites[site.index - 1]
  const length = Math.sqrt((site.x - before.x) ** 2 + (site.y - before.y) ** 2)
  return {
    before,
    ux: (site.x - before.x) / length,
    uy: (site.y - before.y) / length,
    meet: (length * length + before.radius * before.radius - site.radius * site.radius) / (2 * length),
    far: length + site.radius,
  }
}

// The tile `share` of the way into a biome after the first (see depthShare), on the line through the middles.
function pointAtShare(terrain: Terrain, site: BiomeSite, share: number): { x: number; y: number } {
  const { meet, far, ux, uy, before } = axisOf(terrain, site)
  const along = meet + (far - meet) * share
  return { x: Math.round(before.x + ux * along), y: Math.round(before.y + uy * along) }
}

function nearestSite(terrain: Terrain, x: number, y: number): BiomeSite {
  let best = terrain.sites[0]
  let bestGap = Number.POSITIVE_INFINITY
  for (const site of terrain.sites) {
    const gap = Math.sqrt((x - site.x) ** 2 + (y - site.y) ** 2) - site.radius
    if (gap < bestGap) {
      best = site
      bestGap = gap
    }
  }
  return best
}

// ---- landmarks: the skeletons' camps and the way into the dungeon, in the mountains, and the pyramid in the desert
// (the goblins' camps, on the meadow, and the mummies' tombs are world-gen.ts's, as they keep clear of its rivers)

// Whether there is sea within `distance` tiles of a tile (looked for on two rings round it, so a narrow inlet could slip
// between the points looked at; near enough for keeping things off the shore).
export function seaWithin(terrain: Terrain, x: number, y: number, distance: number): boolean {
  for (const ring of [distance, Math.ceil(distance / 2)]) {
    const points = Math.max(8, Math.ceil(ring * 4))
    for (let i = 0; i < points; i++) {
      const angle = (i * Math.PI * 2) / points
      if (!biomeSiteAt(terrain, x + Math.round(Math.cos(angle) * ring), y + Math.round(Math.sin(angle) * ring))) return true
    }
  }
  return false
}

// The way into the dungeon: deep in the mountains' snow, DUNGEON_SHARE of the way in, on the nearest tile to there that
// is well clear of the sea. The skeletons' camps: one in each CAMP_CELL square of the mountains, CAMP_CHANCE percent of
// the time, where the air is from CAMP_WARMEST down to CAMP_COLDEST °C, well clear of the sea and at least CAMP_APART
// tiles from the way into the dungeon. All from data/world-gen.json.
const DUNGEON_SHARE = WORLD_GEN.dungeon.share
const CAMP_CELL = WORLD_GEN.camps.cell
const CAMP_CHANCE = WORLD_GEN.camps.chance
const CAMP_WARMEST = WORLD_GEN.camps.warmest
const CAMP_COLDEST = WORLD_GEN.camps.coldest
const CAMP_APART = WORLD_GEN.camps.apartFromDungeon
// Nothing grows within these many tiles of a camp's middle, or of the way into the dungeon.
export const CAMP_CLEARING = WORLD_GEN.camps.clearing
export const ENTRANCE_CLEARING = WORLD_GEN.dungeon.clearing
// The pyramid: PYRAMID_SHARE of the way into the desert (from where it meets the meadow), on the nearest tile to there
// with desert all round it out past its clearing, well clear of the sea; nothing grows within PYRAMID_CLEARING tiles of
// its middle (each way). It stands on PYRAMID_HALF tiles each way round its middle tile (3 by 3), its doorway the middle
// tile of its south side (towards the camera).
const PYRAMID_SHARE = WORLD_GEN.pyramid.share
export const PYRAMID_CLEARING = WORLD_GEN.pyramid.clearing
export const PYRAMID_HALF = 1
export type Landmarks = {
  entrance: { x: number; y: number } | undefined
  camps: ReadonlyArray<{ x: number; y: number }>
  // The pyramid's middle tile; undefined in a world with no desert.
  pyramid: { x: number; y: number } | undefined
}
const landmarksMade = new WeakMap<Terrain, Landmarks>()
// The last world's, to hand (asked for again and again by whatever walks: see `pyramidBlocks`).
let lastLandmarks: { terrain: Terrain; landmarks: Landmarks } | undefined

// A world's landmarks (worked out once, from its terrain alone, so every page has them where the server does).
export function landmarksOf(terrain: Terrain): Landmarks {
  if (lastLandmarks?.terrain === terrain) return lastLandmarks.landmarks
  let found = landmarksMade.get(terrain)
  if (!found) {
    found = findLandmarks(terrain)
    landmarksMade.set(terrain, found)
  }
  lastLandmarks = { terrain, landmarks: found }
  return found
}

// The tile of the way into the dungeon; undefined in a world with no mountains.
export function dungeonEntrance(terrain: Terrain): { x: number; y: number } | undefined {
  return landmarksOf(terrain).entrance
}

// The middle tile of each skeletons' camp.
export function campSites(terrain: Terrain): ReadonlyArray<{ x: number; y: number }> {
  return landmarksOf(terrain).camps
}

// The pyramid's middle tile, and its doorway (the way in: the middle tile of its south side); undefined in a world with no
// desert.
export function pyramidSite(terrain: Terrain): { x: number; y: number } | undefined {
  return landmarksOf(terrain).pyramid
}
// The tile a player leaving a dungeon's copy comes back out on: two tiles in front of (south of) its way in, the ice
// crypt's mausoleum doorway or the pyramid's (in its clearing, kept clear: see CRYPT_GROUNDS), so they do not walk
// straight back in.
export function dungeonExit(terrain: Terrain, kind: DungeonKind = 'crypt'): { x: number; y: number } | undefined {
  const way = kind === 'pyramid' ? pyramidDoorway(terrain) : dungeonEntrance(terrain)
  return way ? tileMiddle(way.x, way.y + 2) : undefined
}

export function pyramidDoorway(terrain: Terrain): { x: number; y: number } | undefined {
  const pyramid = landmarksOf(terrain).pyramid
  return pyramid ? { x: pyramid.x, y: pyramid.y + PYRAMID_HALF } : undefined
}

// Round the pyramid in its clearing, as round the great pyramid in the old desert: two smaller pyramids in a line off
// behind it to the north-east (`size` tiles each way, one smaller than the other), and a sphinx lying before it to the
// south-west, facing south as its doorway does. Each from its top left tile, in tiles from the pyramid's middle tile,
// across (`w`) and down (`h`): nobody walks onto any of it, and nothing is built there.
export type PyramidPiece = { kind: 'pyramid' | 'sphinx'; dx: number; dy: number; w: number; h: number }
export const PYRAMID_GROUNDS: readonly PyramidPiece[] = [
  { kind: 'pyramid', dx: 2, dy: -4, w: 2, h: 2 },
  { kind: 'pyramid', dx: 5, dy: -4, w: 1, h: 1 },
  { kind: 'sphinx', dx: -3, dy: 2, w: 1, h: 2 },
]
function onPyramidGrounds(pyramid: { x: number; y: number }, x: number, y: number): boolean {
  const dx = x - pyramid.x
  const dy = y - pyramid.y
  return PYRAMID_GROUNDS.some((piece) => dx >= piece.dx && dx < piece.dx + piece.w && dy >= piece.dy && dy < piece.dy + piece.h)
}

// Whether a tile is under the pyramid (its 3 by 3, the doorway too) or the smaller pyramids and the sphinx round it
// (nothing is built there); and whether any of it stands on it (all of that but the doorway: nobody walks there).
export function onPyramid(terrain: Terrain, x: number, y: number): boolean {
  const pyramid = landmarksOf(terrain).pyramid
  if (!pyramid) return false
  return (Math.abs(x - pyramid.x) <= PYRAMID_HALF && Math.abs(y - pyramid.y) <= PYRAMID_HALF) || onPyramidGrounds(pyramid, x, y)
}
export function pyramidBlocks(terrain: Terrain, x: number, y: number): boolean {
  const pyramid = landmarksOf(terrain).pyramid
  if (!pyramid) return false
  if (onPyramidGrounds(pyramid, x, y)) return true
  if (Math.abs(x - pyramid.x) > PYRAMID_HALF || Math.abs(y - pyramid.y) > PYRAMID_HALF) return false
  return x !== pyramid.x || y !== pyramid.y + PYRAMID_HALF
}

// Whether a tile is in the clearing round the pyramid, where nothing grows (and no mummies' tomb stands).
export function inPyramidClearing(terrain: Terrain, x: number, y: number): boolean {
  const pyramid = landmarksOf(terrain).pyramid
  return pyramid !== undefined && Math.abs(x - pyramid.x) <= PYRAMID_CLEARING && Math.abs(y - pyramid.y) <= PYRAMID_CLEARING
}

// The way into the ice crypt is a mausoleum (MAUSOLEUM_HALF tiles each way across, MAUSOLEUM_DEEP tiles from its front
// to its back), its doorway the middle tile of its front (south) side, which is the entrance's own tile: so it is gone
// into from the front only, and nobody walks onto the rest of it. Round it in its clearing (within ENTRANCE_CLEARING),
// what is left of a graveyard: statues either side of the way up to it, coffins lying about, and broken iron railings:
// a length still standing (`look` 0), one fallen flat (1) or just a post (2). The statues, the coffins and the railings
// still standing are in the way, each by a box as tight as it is drawn (`graveyardBoxes`); the fallen railings and the
// posts are walked over. Each where it lies, from the doorway's tile (dx across, dy down: its middle there, in tiles,
// halfway into a tile being a tile's middle), turned (quarter turns), and its look (`open`: a coffin with its lid slid
// off; a railing's `look`, see the page's models). The skeletons' camps out in the snow have railings and coffins round
// them too (CAMP_GROUNDS, from each camp's middle tile), the same.
export const MAUSOLEUM_HALF = 1
export const MAUSOLEUM_DEEP = 3
export type CryptPiece =
  | { kind: 'statue'; dx: number; dy: number; turn: number; look: number }
  | { kind: 'coffin'; dx: number; dy: number; turn: number; open: boolean }
  | { kind: 'railing'; dx: number; dy: number; turn: number; look: number }
export const CRYPT_GROUNDS: readonly CryptPiece[] = [
  { kind: 'statue', dx: -2, dy: 1, turn: 0, look: 0 },
  { kind: 'statue', dx: 2, dy: 1, turn: 0, look: 1 },
  { kind: 'coffin', dx: -3, dy: 2, turn: 0, open: true },
  { kind: 'coffin', dx: 3, dy: 2, turn: 0, open: false },
  { kind: 'coffin', dx: 2, dy: -2, turn: 1, open: true },
  { kind: 'coffin', dx: -3, dy: -1, turn: 1, open: false },
  { kind: 'coffin', dx: -2, dy: 3, turn: 1, open: true },
  { kind: 'railing', dx: -1, dy: 3, turn: 0, look: 0 },
  { kind: 'railing', dx: 1, dy: 3, turn: 0, look: 1 },
  { kind: 'railing', dx: 2, dy: 3, turn: 0, look: 2 },
  { kind: 'railing', dx: 3, dy: 3, turn: 0, look: 0 },
  { kind: 'railing', dx: 3, dy: 0, turn: 1, look: 2 },
  { kind: 'railing', dx: 3, dy: -2, turn: 1, look: 1 },
  { kind: 'railing', dx: -3, dy: 1, turn: 1, look: 1 },
  { kind: 'railing', dx: -3, dy: -3, turn: 1, look: 0 },
]
// Within each skeletons' camp's clearing (CAMP_CLEARING round), clear of the rocks by it (see campRockSpots in
// world-gen.ts), its fire two tiles in front and the way in at the front: coffins round the fire, and railings round the
// edge.
export const CAMP_GROUNDS: readonly CryptPiece[] = [
  { kind: 'coffin', dx: -1.25, dy: 2.05, turn: 0, open: true },
  { kind: 'coffin', dx: 1.3, dy: 2, turn: 0, open: false },
  { kind: 'coffin', dx: 3, dy: 2, turn: 1, open: true },
  { kind: 'railing', dx: -3, dy: -1, turn: 1, look: 0 },
  { kind: 'railing', dx: -3, dy: 1, turn: 1, look: 1 },
  { kind: 'railing', dx: -3, dy: -2, turn: 1, look: 2 },
  { kind: 'railing', dx: -1, dy: -3, turn: 0, look: 0 },
  { kind: 'railing', dx: 1, dy: -3, turn: 0, look: 1 },
  { kind: 'railing', dx: 3, dy: -2, turn: 1, look: 2 },
  { kind: 'railing', dx: 3, dy: -1, turn: 1, look: 0 },
  { kind: 'railing', dx: -2, dy: 3, turn: 0, look: 1 },
  { kind: 'railing', dx: 2, dy: 3, turn: 0, look: 0 },
]
// How much of the ground each piece in the way covers, from its middle, before it is turned (tiles: half across, x;
// half along, z; the coffin's head reaching a little further than its foot): a statue's plinth, a coffin's box (an open
// one's lid lies low on the ground beside it, walked over), a standing railing's posts and rails along it.
function pieceBox(piece: CryptPiece): { left: number; right: number; back: number; front: number } | undefined {
  if (piece.kind === 'statue') return { left: -0.31, right: 0.31, back: -0.31, front: 0.31 }
  if (piece.kind === 'coffin') return { left: -0.21, right: 0.21, back: -0.44, front: 0.42 }
  return piece.look === 0 ? { left: -0.49, right: 0.49, back: -0.04, front: 0.04 } : undefined
}
// What of the graveyards stands in anyone's way, by tile (`graveKey`): the boxes of the pieces in the way over it (units
// from the tile's top left corner, as a Solid's are); and the tiles any piece lies on at all (nothing is built there).
// Worked out once for a world, and the last world's kept to hand (everything that walks asks about every tile it goes
// over: see `graveyardBoxes`).
type Graveyards = { boxes: Map<number, Box[]>; taken: Set<number> }
const graveyardsMade = new WeakMap<Terrain, Graveyards>()
let lastGraveyards: { terrain: Terrain; graveyards: Graveyards } | undefined
// A tile as one number (the world is well within 65,536 tiles each way).
const graveKey = (x: number, y: number): number => (x + 65_536) * 131_072 + (y + 65_536)
function graveyards(terrain: Terrain): Graveyards {
  if (lastGraveyards?.terrain === terrain) return lastGraveyards.graveyards
  let found = graveyardsMade.get(terrain)
  if (!found) {
    const made: Graveyards = { boxes: new Map(), taken: new Set() }
    const landmarks = landmarksOf(terrain)
    const lay = (at: { x: number; y: number }, pieces: readonly CryptPiece[]): void => {
      for (const piece of pieces) {
        const mx = at.x + 0.5 + piece.dx
        const my = at.y + 0.5 + piece.dy
        made.taken.add(graveKey(Math.floor(mx), Math.floor(my)))
        const box = pieceBox(piece)
        if (!box) continue
        // Turned a quarter (or three), its width runs along y and its length along x (as the page turns its model).
        const turned = piece.turn % 2 !== 0
        const left = mx + (turned ? -box.front : box.left)
        const right = mx + (turned ? -box.back : box.right)
        const top = my + (turned ? box.left : box.back)
        const bottom = my + (turned ? box.right : box.front)
        for (let ty = Math.floor(top); ty < bottom; ty++) {
          for (let tx = Math.floor(left); tx < right; tx++) {
            const key = graveKey(tx, ty)
            const list = made.boxes.get(key) ?? []
            list.push([
              Math.round(Math.max(0, left - tx) * SUB),
              Math.round(Math.max(0, top - ty) * SUB),
              Math.round(Math.min(1, right - tx) * SUB),
              Math.round(Math.min(1, bottom - ty) * SUB),
            ])
            made.boxes.set(key, list)
          }
        }
      }
    }
    if (landmarks.entrance) lay(landmarks.entrance, CRYPT_GROUNDS)
    for (const camp of landmarks.camps) lay(camp, CAMP_GROUNDS)
    found = made
    graveyardsMade.set(terrain, found)
  }
  lastGraveyards = { terrain, graveyards: found }
  return found
}
function onMausoleum(terrain: Terrain, x: number, y: number): { doorway: boolean } | undefined {
  const entrance = landmarksOf(terrain).entrance
  if (!entrance) return undefined
  const dx = x - entrance.x
  const dy = y - entrance.y
  return Math.abs(dx) <= MAUSOLEUM_HALF && dy <= 0 && dy > -MAUSOLEUM_DEEP ? { doorway: dx === 0 && dy === 0 } : undefined
}

// Whether a tile is under the mausoleum (its doorway too) or a piece of a graveyard (nothing is built there); whether
// the mausoleum stands on it (all of it but its doorway: nobody walks there); and the boxes of the graveyards' pieces in
// the way on it, if any (a statue, a coffin, a railing still standing: see `graveyards`).
export function onGraveyard(terrain: Terrain, x: number, y: number): boolean {
  return onMausoleum(terrain, x, y) !== undefined || graveyards(terrain).taken.has(graveKey(x, y)) || graveyards(terrain).boxes.has(graveKey(x, y))
}
export function graveyardBlocks(terrain: Terrain, x: number, y: number): boolean {
  const mausoleum = onMausoleum(terrain, x, y)
  return mausoleum !== undefined && !mausoleum.doorway
}
export function graveyardBoxes(terrain: Terrain, x: number, y: number): readonly Box[] | undefined {
  // (Within reach of the islands, where every graveyard is, whether a tile has any is kept: everything that walks asks
  // this of every tile it goes over.)
  const box = terrain.reach
  if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom && GRAVES.at(terrain, x, y) === 0) return undefined
  return graveyards(terrain).boxes.get(graveKey(x, y))
}
const GRAVES = new TileFacts<Terrain>((terrain, x, y) => (graveyards(terrain).boxes.has(graveKey(x, y)) ? 1 : 0))

// Whether a tile is in the clearing round a camp or the way into the dungeon, where nothing grows.
export function inLandmarkClearing(terrain: Terrain, x: number, y: number): boolean {
  const { entrance, camps } = landmarksOf(terrain)
  if (entrance && Math.abs(x - entrance.x) <= ENTRANCE_CLEARING && Math.abs(y - entrance.y) <= ENTRANCE_CLEARING) return true
  return camps.some((camp) => (x - camp.x) ** 2 + (y - camp.y) ** 2 <= CAMP_CLEARING * CAMP_CLEARING)
}

function findLandmarks(terrain: Terrain): Landmarks {
  const pyramid = findPyramid(terrain)
  const site = terrain.sites.find((candidate) => candidate.biome.key === 'mountain' && candidate.index > 0)
  if (!site) return { entrance: undefined, camps: [], pyramid }
  const goodSpot = (x: number, y: number, clear: number): boolean => biomeSiteAt(terrain, x, y) === site && !seaWithin(terrain, x, y, clear)
  // The way in: the nearest good tile to the point DUNGEON_SHARE of the way in, looking outwards a ring at a time.
  let entrance: { x: number; y: number } | undefined
  const aim = pointAtShare(terrain, site, DUNGEON_SHARE)
  for (let ring = 0; ring <= 40 && !entrance; ring++) {
    for (let dy = -ring; dy <= ring && !entrance; dy++) {
      for (let dx = -ring; dx <= ring && !entrance; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === ring && goodSpot(aim.x + dx, aim.y + dy, 7)) entrance = { x: aim.x + dx, y: aim.y + dy }
      }
    }
  }
  // Every cell's spots that would do for a camp (CAMP_TRIES of them, in a seeded order): the first of them, and the
  // first where snow lies; and whether the cell's chance came up with its first spot one that does (as many camps are
  // made as that, as before there were more spots to a cell).
  const cellSpots: CampCell[] = []
  const cells = Math.ceil((site.radius + site.bump) / CAMP_CELL)
  const middleX = Math.floor(site.x / CAMP_CELL)
  const middleY = Math.floor(site.y / CAMP_CELL)
  for (let gy = middleY - cells; gy <= middleY + cells; gy++) {
    for (let gx = middleX - cells; gx <= middleX + cells; gx++) {
      let first: { x: number; y: number } | undefined
      let snowy: { x: number; y: number } | undefined
      let counts = false
      for (let i = 0; i < CAMP_TRIES && !(first && snowy); i++) {
        const x = gx * CAMP_CELL + 6 + (hashInts(terrain.seed, gx, gy, i === 0 ? 712 : 720 + i * 2) % (CAMP_CELL - 12))
        const y = gy * CAMP_CELL + 6 + (hashInts(terrain.seed, gx, gy, i === 0 ? 713 : 721 + i * 2) % (CAMP_CELL - 12))
        if (biomeSiteAt(terrain, x, y) !== site) continue
        const air = airTemperatureAt(terrain, x, y)
        if (air > CAMP_WARMEST || air < CAMP_COLDEST) continue
        if (entrance && Math.hypot(x - entrance.x, y - entrance.y) < CAMP_APART) continue
        if (!goodSpot(x, y, 6)) continue
        if (i === 0) counts = true
        first ??= { x, y }
        if (!snowy && snowOnTile(terrain, x, y)) snowy = { x, y }
      }
      if (first)
        cellSpots.push({ first, snowy, picked: counts && hashInts(terrain.seed, gx, gy, 711) % 100 < CAMP_CHANCE, order: hashInts(terrain.seed, gx, gy, 714) })
    }
  }
  const campOk = (x: number, y: number): boolean => {
    if (biomeSiteAt(terrain, x, y) !== site) return false
    const air = airTemperatureAt(terrain, x, y)
    if (air > CAMP_WARMEST || air < CAMP_COLDEST) return false
    if (entrance && Math.hypot(x - entrance.x, y - entrance.y) < CAMP_APART) return false
    return goodSpot(x, y, 6)
  }
  // Half of any added in the snow too, where frostgrass grows by them (as `halfInSnow` keeps the cells' camps).
  const snowyHalf = (kept: ReadonlyArray<{ x: number; y: number }>, want: number) => {
    const snowy = kept.filter((camp) => snowOnTile(terrain, camp.x, camp.y)).length
    const wantSnow = snowy < Math.ceil(want / 2)
    return (x: number, y: number): boolean => snowOnTile(terrain, x, y) === wantSnow
  }
  const camps = spreadCamps(terrain, site, halfInSnow(terrain, cellSpots), WORLD_GEN.camps.least, campOk, 717, snowyHalf)
  return { entrance, camps, pyramid }
}

// ---- spreading camps out (the skeletons', the goblins' and the mummies' tombs)

// How far apart (as a share of the room each camp has on its island, were they spread out evenly) the camps the cells
// come up with have to be: one nearer an earlier one than that is left out (there are more elsewhere instead). Camps
// are never put closer than CAMPS_NEAREST tiles (their clearings would meet); spots for more are looked for every
// CAMP_SPOT_STEP tiles across the island (a tile more for every CAMP_STEP_PER tiles of its radius, on a big one).
const CAMP_SPREAD = 0.55
const CAMPS_NEAREST = 14
const CAMP_SPOT_STEP = 3
const CAMP_STEP_PER = 60

// How many camps an island has at least: `least` on one as big as it would be in a small world, more on a bigger one by
// its area (each island is the same share of its world's radius whatever the size: so 3 in a small world is about 7
// in a medium one, 18 in a large one, 38 in an extra large one).
export function leastCamps(terrain: Terrain, least: number): number {
  return Math.round(least * (terrain.settings.radius / WORLD_SIZES.small.radius) ** 2)
}

// The camps of a kind on an island: those its cells came up with (`found`, in order), less any that clump with one
// kept before them; then, while there are fewer than the island's least (see `leastCamps`) or than the cells came up
// with, one more at a time where a camp can go (`ok`), as far as can be from every camp there already (a camp needs
// a spot no nearer than CAMPS_NEAREST to another), the first of them by a seeded pick. `prefer`, given the camps so far
// and how many there are to be, says which spots to look at first (falling back to any). Worked out from the terrain
// alone, so every page has them where the server does.
export function spreadCamps(
  terrain: Terrain,
  site: BiomeSite,
  found: ReadonlyArray<{ x: number; y: number }>,
  least: number,
  ok: (x: number, y: number) => boolean,
  salt: number,
  prefer?: (kept: ReadonlyArray<{ x: number; y: number }>, want: number) => (x: number, y: number) => boolean,
): Array<{ x: number; y: number }> {
  const want = Math.max(found.length, leastCamps(terrain, least))
  if (want === 0) return []
  const spacing = Math.max(CAMPS_NEAREST, Math.sqrt((Math.PI * site.radius * site.radius) / want) * CAMP_SPREAD)
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y)
  const kept: Array<{ x: number; y: number }> = []
  for (const camp of found) if (kept.every((other) => apart(other, camp) >= spacing)) kept.push(camp)
  if (kept.length >= want) return kept
  const reach = site.radius + site.bump
  const step = CAMP_SPOT_STEP + Math.floor(site.radius / CAMP_STEP_PER)
  const spots: Array<{ x: number; y: number; far: number; pick: number }> = []
  for (let y = site.y - reach; y <= site.y + reach; y += step) {
    for (let x = site.x - reach; x <= site.x + reach; x += step) {
      if (!ok(x, y)) continue
      const far = kept.reduce((least, camp) => Math.min(least, apart(camp, { x, y })), Number.POSITIVE_INFINITY)
      spots.push({ x, y, far, pick: hashInts(terrain.seed, x, y, salt) })
    }
  }
  while (kept.length < want) {
    const first = prefer?.(kept, want)
    let best: (typeof spots)[number] | undefined
    for (const pass of first ? [first, undefined] : [undefined]) {
      for (const spot of spots) {
        if (spot.far < CAMPS_NEAREST || (pass && !pass(spot.x, spot.y))) continue
        if (!best || spot.far > best.far || (spot.far === best.far && spot.pick < best.pick)) best = spot
      }
      if (best) break
    }
    if (!best) break
    const added = { x: best.x, y: best.y }
    kept.push(added)
    for (const spot of spots) spot.far = Math.min(spot.far, apart(spot, added))
  }
  return kept
}

// How many spots in each cell are tried for a skeletons' camp (see findLandmarks).
const CAMP_TRIES = 12
type CampCell = { first: { x: number; y: number }; snowy: { x: number; y: number } | undefined; picked: boolean; order: number }

// The skeletons' camps out of the cells that have a spot for one: as many as came up, one to a cell, half of them (the
// odd one over too) where snow lies (on a cell's snowy spot) and the rest where it does not (on its first, if that is
// bare), those that came up first and then the others in a seeded order, as far as there are cells for each (short of
// one, more of the other). In the order of the cells.
function halfInSnow(terrain: Terrain, cells: readonly CampCell[]): Array<{ x: number; y: number }> {
  const total = cells.filter((cell) => cell.picked).length
  const inTurn = (list: CampCell[]): CampCell[] => list.sort((a, b) => Number(b.picked) - Number(a.picked) || a.order - b.order)
  const snowy = inTurn(cells.filter((cell) => cell.snowy))
  const bareOf = (cell: CampCell): boolean => !snowOnTile(terrain, cell.first.x, cell.first.y)
  const wantSnowy = Math.ceil(total / 2)
  const chosenSnowy = new Set(snowy.slice(0, wantSnowy))
  const bare = inTurn(cells.filter((cell) => !chosenSnowy.has(cell) && bareOf(cell)))
  const chosenBare = new Set(bare.slice(0, total - chosenSnowy.size))
  // Short of bare cells: more in the snow.
  for (const cell of snowy) if (chosenSnowy.size + chosenBare.size < total && !chosenSnowy.has(cell) && !chosenBare.has(cell)) chosenSnowy.add(cell)
  return cells.flatMap((cell) => (chosenSnowy.has(cell) ? [cell.snowy!] : chosenBare.has(cell) ? [cell.first] : []))
}

// Whether snow lies on a skeletons' camp: only then does frostgrass grow wild by it (see `frostgrass` in
// data/camps.json).
export function campInSnow(terrain: Terrain, camp: { x: number; y: number }): boolean {
  return snowOnTile(terrain, camp.x, camp.y)
}

// The pyramid's middle: the nearest tile to the point PYRAMID_SHARE of the way into the desert with desert all round it
// out past its clearing and no sea near, looking outwards a ring at a time.
function findPyramid(terrain: Terrain): { x: number; y: number } | undefined {
  const site = terrain.sites.find((candidate) => candidate.biome.key === 'desert' && candidate.index > 0)
  if (!site) return undefined
  const reach = Math.ceil(PYRAMID_CLEARING) + 1
  const good = (x: number, y: number): boolean => {
    for (let dy = -reach; dy <= reach; dy += reach)
      for (let dx = -reach; dx <= reach; dx += reach) if (biomeSiteAt(terrain, x + dx, y + dy) !== site) return false
    return !seaWithin(terrain, x, y, reach + 4)
  }
  const aim = pointAtShare(terrain, site, PYRAMID_SHARE)
  for (let ring = 0; ring <= 40; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === ring && good(aim.x + dx, aim.y + dy)) return { x: aim.x + dx, y: aim.y + dy }
      }
    }
  }
  return undefined
}

// ---- the snow

// The snow is heaviest at SNOW_FULL_AT and below, and starts at SNOW_STARTS_AT (the air's temperature, not the
// player's: a campfire warms you, but does not keep the snow out of your eyes). The ground is snowy from about there in.
export const SNOW_STARTS_AT = -4
export const SNOW_FULL_AT = -45

// How heavy the snow is at an air temperature, 0 (none) to 1 (a whiteout).
export function snowAt(temperature: number): number {
  return Math.max(0, Math.min(1, (SNOW_STARTS_AT - temperature) / (SNOW_STARTS_AT - SNOW_FULL_AT)))
}

// Where snow lies in the mountains, a whole tile at a time: the same for the ground's picture, the map, footsteps, and
// what grows only in the snow (frostgrass: see `snow` in data/crops.json), so what is seen is what counts.
//
// Snow lies where the air is SNOW_LIES_AT °C or colder, after the snow line's wander: it wanders SNOW_LINE_WANDER
// degrees either way of where the air alone would put it, in big tongues and bays, and SNOW_BUMPS more in bumps along
// its length, so it never runs straight across the mountains (the air's temperature changes in straight bands).
const SNOW_LIES_AT = -7
const SNOW_LINE_WANDER = 14
const SNOW_BUMPS = 7

// Whether snow lies at a point (tiles) where the air is `temperature`.
export function isSnowAt(seed: number, temperature: number, x: number, y: number): boolean {
  const drift = organicNoise(seed + 17, x, y, 11) * 0.65 + organicNoise(seed + 19, x, y, 4.5) * 0.35
  const wobble = organicNoise(seed + 5, x, y, 8)
  return temperature + (drift - 0.5) * SNOW_LINE_WANDER + (wobble - 0.5) * SNOW_BUMPS <= SNOW_LIES_AT
}

// Whether snow lies on a tile of the mountains (judged at its middle; nowhere off them).
export function snowOnTile(terrain: Terrain, x: number, y: number): boolean {
  if (biomeSiteAt(terrain, x, y)?.biome.ground !== 'rock') return false
  return isSnowAt(terrain.seed, airTemperatureAt(terrain, x + 0.5, y + 0.5), x + 0.5, y + 0.5)
}
