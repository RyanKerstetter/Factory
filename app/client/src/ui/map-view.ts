import {
  biomeAt,
  CHUNK_SIZE,
  chunkCoords,
  chunkId,
  dungeonEntrance,
  pyramidSite,
  floorDiv,
  isFloorKind,
  grownCamps,
  isCampKind,
  chunkOfTile,
  isFoggedAt,
  isSandAt,
  isSeaAt,
  coastAround,
  isShelf,
  plantsInChunk,
  snowOnTile,
  itemId,
  waterAt,
  type BoatKind,
  type BuildingKind,
  type Terrain,
} from '@factory/shared'
import { ABOARD_ZOOM, groundSpan, ZOOM_MIN as ZOOM_OUT_MOST } from '../camera.ts'
import { mapGlyph } from '../render3d/building-looks.ts'
import { WheelNotches } from '../input.ts'
import { element, interfaceScale } from './dom.ts'
import { dragToPan } from './drag-pan.ts'
import { isSmoothPicture } from './icon-files.ts'
import { ICON_PIXELS, showIcon } from './icons.ts'
import { CELL, changedCells, CHUNK_CELLS } from './map-cells.ts'

// The map (M): the world as far as this player has explored it, PX pixels to a tile, with everyone playing on it. The
// world goes on every way, so the map does too: what is explored is kept a REGION-tile square at a time, made as the
// player first comes near it, and kept in this browser for each world and player name (localStorage), so it is still
// there next time. Ground is explored in cells of CELL tiles: every cell any of which is on the screen round the player
// (REVEAL: as much as a 16:9 screen shows, zoomed all the way out, and more aboard a sailboat); it is painted as it is
// explored (sea, shelf, beach, forest, ponds, rock and snow), with what stands on it (trees, bushes, rocks, and what
// players have built, each a little picture PX pixels a side), and the camps and the way into the dungeon show once
// found. What stands on ground the page has loaded is drawn as it is now (`things`); elsewhere, as the seed grew it.
// The far islands (the meadow, the desert) show only as fog, with nothing on them, until the player has truesight.
// It shows round the player, and dragging it with the left button looks around, as far as you like (a double click, or
// opening it again, brings it back to the player). The mouse wheel zooms it in and out, a step a notch (see ZOOMS), about
// the mouse; the zoom is kept while the page is open.

// Pixels a side per tile in the map's picture.
const PX = 4
// The zooms: how many of the screen's pixels each pixel of that picture is across. Only a whole number of them (or, zoomed
// out, a whole number of the picture's to each of the screen's), so every one is as wide as the next and no edge is
// blended with what is beside it. The map starts at the zoom nearest the interface's own size, and goes from ZOOM_MIN to
// ZOOM_MAX times that size.
const ZOOMS = [1 / 4, 1 / 2, 1, 2, 3, 4, 6, 8, 12, 16]
const ZOOM_MIN = 0.25
const ZOOM_MAX = 4
// How often what stands on the ground the page has loaded is looked at again, so a felled tree or a new fence shows.
const REFRESH_MS = 2_000
// The longest painting ground explored on an earlier visit holds up a drawing of the map (ms): what is left is painted at
// the next one.
const PAINT_MS = 12
const REVEAL = groundSpan(16 / 9, ZOOM_OUT_MOST)
const REVEAL_SAILING = groundSpan(16 / 9, ZOOM_OUT_MOST * ABOARD_ZOOM)
// How big a square of the explored ground is kept as one (tiles; a whole number of cells), and the bytes of its
// explored cells, a bit each.
const REGION = 64
const REGION_CELLS = REGION / CELL
const REGION_BYTES = (REGION_CELLS * REGION_CELLS) / 8
const SAVE_EVERY_MS = 4_000
const STORAGE_PREFIX = 'factory-game.map:'

// How big a boat's picture is drawn, as a share of its own size.
const BOAT_SCALE = 2

const MARK_COLORS = { camp: '#d9483b', goblins: '#7fae3a', tomb: '#d9b56a', pyramid: '#e8c050', dungeon: '#9fd6ff' } as const

type Rgb = readonly [number, number, number]
const SEA_DEEP: Rgb = [0x17, 0x3d, 0x6e]
const SEA_SHELF: Rgb = [0x4a, 0x93, 0xc0]
const SAND: Rgb = [0xd8, 0xc6, 0x90]
const GRASS: Rgb = [0x6a, 0x8f, 0x3e]
const POND: Rgb = [0x3a, 0x74, 0xb0]
const ROCK: Rgb = [0x8b, 0x8f, 0x96]
const SNOW: Rgb = [0xe8, 0xef, 0xf8]
const MEADOW: Rgb = [0x7f, 0xa8, 0x48]
// The fog over the far islands, for a player without truesight.
const FOG: Rgb = [0xc4, 0xc8, 0xcc]

// A square of explored ground: which of its cells are explored, and its picture, once it has been painted (one explored
// on an earlier visit is only painted when it is first wanted: when the map is drawn there, or the player is near it).
type Region = {
  rx: number
  ry: number
  explored: Uint8Array
  picture?: { canvas: HTMLCanvasElement; paint: CanvasRenderingContext2D }
}

// Everyone on the map: where they are (tiles) and which way they face (radians), and who they are.
export type MapFrame = {
  terrain: Terrain
  // What the explored ground is kept under (the world, and the player).
  key: string
  me: { x: number; y: number; facing: number }
  others: ReadonlyArray<{ x: number; y: number; name: string }>
  // Every raft and sailboat, wherever it was left (tiles).
  boats: ReadonlyArray<{ x: number; y: number; kind: BoatKind }>
  // In the dungeon (which is not on the map).
  away: boolean
  // Whether the player is aboard a sailboat, seeing further (see ABOARD_ZOOM).
  sailing: boolean
  // What stands in each chunk the page has loaded (by chunk ID), as it is now; the rest is drawn as the seed grew it.
  loadedChunks: readonly number[]
  things: (chunk: number) => ReadonlyArray<{ x: number; y: number; kind: BuildingKind }>
  // Whether the player has truesight: the far islands show as they are, not as fog.
  fogLifted: boolean
}

export type MapView = {
  // Shows it or puts it away (nothing, if it already is).
  show(shown: boolean): void
  update(frame: MapFrame): void
  dispose(): void
}

export function createMapView(container: HTMLElement): MapView {
  const canvas = element('canvas', 'map-canvas')
  const card = element('div', 'map-card', canvas)
  const root = element('div', 'map-overlay', card)
  root.hidden = true
  container.append(root)
  const context = canvas.getContext('2d')!

  const boatImages: Record<BoatKind, HTMLImageElement> = { raft: new Image(), sailboat: new Image() }

  // The explored ground, a REGION-tile square at a time, made as the player first comes near one (by "rx,ry").
  const regions = new Map<string, Region>()
  // What the seed grew in each chunk, and what stands in the loaded ones now: by tile, x + y * CHUNK_SIZE.
  const grown = new Map<number, Map<number, BuildingKind>>()
  const live = new Map<number, Map<number, BuildingKind>>()
  // Which tiles of each chunk are on the shelf (1) rather than deep sea or land: worked out by the same coast.ts the
  // ground's picture uses, so the map shows the shallows exactly where the world does.
  const shelves = new Map<number, Uint8Array>()
  const shelfAt = (x: number, y: number): boolean => {
    const cx = floorDiv(x, CHUNK_SIZE)
    const cy = floorDiv(y, CHUNK_SIZE)
    const id = chunkId(cx, cy)
    let tiles = shelves.get(id)
    if (!tiles) {
      tiles = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE)
      const coast = coastAround(terrain!, cx * CHUNK_SIZE, cy * CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE)
      for (let ty = 0; ty < CHUNK_SIZE; ty++) {
        for (let tx = 0; tx < CHUNK_SIZE; tx++) tiles[ty * CHUNK_SIZE + tx] = isShelf(terrain!, coast, cx * CHUNK_SIZE + tx, cy * CHUNK_SIZE + ty) ? 1 : 0
      }
      shelves.set(id, tiles)
    }
    return tiles[(y - cy * CHUNK_SIZE) * CHUNK_SIZE + (x - cx * CHUNK_SIZE)] === 1
  }
  let refreshedAt = 0
  let terrain: Terrain | undefined
  let key = ''
  let dirty = false
  let savedAt = 0
  // The way into the dungeon, and the camps as the seed grew them (each camp's mark is where what keeps it stands: as it
  // is now on ground the page has loaded, see `marks`).
  let landmarks: Array<{ x: number; y: number; kind: 'camp' | 'goblins' | 'tomb' | 'dungeon' | 'pyramid' }> = []
  let seedCamps: ReadonlyArray<{ x: number; y: number; kind: BuildingKind }> = []
  let fogLifted = false
  // How far the view has been dragged from round the player (tiles), its zoom (one of ZOOMS), and how many of the screen's
  // pixels one of the interface's was when that was chosen.
  let pan = { x: 0, y: 0 }
  let zoom = 1
  let density = 0

  const regionAt = (rx: number, ry: number, make: boolean): Region | undefined => {
    const name = `${rx},${ry}`
    let region = regions.get(name)
    if (!region && make) {
      region = { rx, ry, explored: new Uint8Array(REGION_BYTES) }
      regions.set(name, region)
    }
    return region
  }
  // Whether a cell (by its place in its region, 0 to REGION_CELLS - 1 each way) is explored.
  const isCellExplored = (region: Region, cx: number, cy: number): boolean => {
    const index = cy * REGION_CELLS + cx
    return (region.explored[index >> 3] & (1 << (index & 7))) !== 0
  }

  const save = (): void => {
    if (!key || !dirty) return
    dirty = false
    try {
      const kept: Record<string, string> = {}
      for (const [name, region] of regions) {
        let text = ''
        for (let i = 0; i < region.explored.length; i++) text += String.fromCharCode(region.explored[i])
        kept[name] = btoa(text)
      }
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(kept))
    } catch {
      // Storage off or full: the map is kept for this visit only.
    }
  }

  // What stands on a tile: as it is now in a loaded chunk, else as the seed grew it.
  const thingAt = (x: number, y: number): BuildingKind | undefined => {
    const cx = floorDiv(x, CHUNK_SIZE)
    const cy = floorDiv(y, CHUNK_SIZE)
    const id = chunkId(cx, cy)
    const tile = x - cx * CHUNK_SIZE + (y - cy * CHUNK_SIZE) * CHUNK_SIZE
    const now = live.get(id)
    if (now) return now.get(tile)
    let seeded = grown.get(id)
    if (!seeded) {
      seeded = new Map()
      for (const plant of plantsInChunk(terrain!, cx, cy)) seeded.set(plant.x - cx * CHUNK_SIZE + (plant.y - cy * CHUNK_SIZE) * CHUNK_SIZE, plant.kind)
      grown.set(id, seeded)
    }
    return seeded.get(tile)
  }

  // Paints a cell's tiles onto its region's picture: the ground, and what stands on it.
  const cellImage = new ImageData(CELL * PX, CELL * PX)
  const paintCellOn = (paint: CanvasRenderingContext2D, region: Region, cx: number, cy: number): void => {
    if (!terrain) return
    const { data, width: stride } = cellImage
    for (let ty = 0; ty < CELL; ty++) {
      for (let tx = 0; tx < CELL; tx++) {
        const lx = cx * CELL + tx
        const ly = cy * CELL + ty
        const x = region.rx * REGION + lx
        const y = region.ry * REGION + ly
        const fogged = !fogLifted && isFoggedAt(terrain, x, y)
        const ground = fogged ? FOG : tileColor(terrain, x, y, shelfAt)
        const kind = fogged ? undefined : thingAt(x, y)
        const glyph = kind === undefined ? undefined : mapGlyph(kind)
        for (let py = 0; py < PX; py++) {
          for (let px = 0; px < PX; px++) {
            const letter = glyph?.rows[py][px]
            const color = glyph && letter && letter !== '.' ? glyph.colors[letter] : ground
            const at = ((ty * PX + py) * stride + tx * PX + px) * 4
            data[at] = color[0]
            data[at + 1] = color[1]
            data[at + 2] = color[2]
            data[at + 3] = 255
          }
        }
      }
    }
    paint.putImageData(cellImage, cx * CELL * PX, cy * CELL * PX)
  }
  // A region's picture, all of its explored cells painted if it has none yet.
  const pictureOf = (region: Region): NonNullable<Region['picture']> => {
    if (region.picture) return region.picture
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = REGION * PX
    // (Painted a little at a time by hand, so kept where the page can write to it quickly.)
    const paint = canvas.getContext('2d', { willReadFrequently: true })!
    for (let cy = 0; cy < REGION_CELLS; cy++) for (let cx = 0; cx < REGION_CELLS; cx++) if (isCellExplored(region, cx, cy)) paintCellOn(paint, region, cx, cy)
    return (region.picture = { canvas, paint })
  }
  // Paints an explored cell again (with the rest of its region, if that has not been painted yet).
  const paintCell = (region: Region, cx: number, cy: number): void => {
    if (region.picture) paintCellOn(region.picture.paint, region, cx, cy)
    else pictureOf(region)
  }

  // What stands in the loaded chunks now, and the explored cells of theirs where that has changed painted again: all of a
  // chunk's, when it has just been loaded.
  const refresh = (frame: MapFrame): void => {
    const before = new Map(live)
    live.clear()
    for (const id of frame.loadedChunks) {
      const tiles = new Map<number, BuildingKind>()
      const { cx, cy } = chunkCoords(id)
      for (const thing of frame.things(id)) {
        const tile = thing.x - cx * CHUNK_SIZE + (thing.y - cy * CHUNK_SIZE) * CHUNK_SIZE
        // A floor shows only where nothing stands on it.
        if (isFloorKind(thing.kind) && tiles.has(tile)) continue
        tiles.set(tile, thing.kind)
      }
      live.set(id, tiles)
    }
    for (const [id, tiles] of live) {
      const { cx, cy } = chunkCoords(id)
      const changed = changedCells(before.get(id), tiles)
      for (let cell = 0; cell < CHUNK_CELLS * CHUNK_CELLS; cell++) {
        if (changed !== 'all' && !changed.has(cell)) continue
        const x = cx * CHUNK_SIZE + (cell % CHUNK_CELLS) * CELL
        const y = cy * CHUNK_SIZE + Math.floor(cell / CHUNK_CELLS) * CELL
        const region = regionAt(floorDiv(x, REGION), floorDiv(y, REGION), false)
        if (!region) continue
        const lx = (x - region.rx * REGION) / CELL
        const ly = (y - region.ry * REGION) / CELL
        if (isCellExplored(region, lx, ly)) paintCell(region, lx, ly)
      }
    }
  }

  const start = (next: Terrain, nextKey: string, lifted: boolean): void => {
    terrain = next
    key = nextKey
    fogLifted = lifted
    regions.clear()
    shelves.clear()
    grown.clear()
    live.clear()
    try {
      const text = localStorage.getItem(STORAGE_PREFIX + key)
      // Kept by region.
      const kept = text ? (JSON.parse(text) as Record<string, string>) : {}
      for (const [name, bits] of Object.entries(kept)) {
        const [rx, ry] = name.split(',').map(Number)
        const bytes = atob(bits)
        if (!Number.isInteger(rx) || !Number.isInteger(ry) || bytes.length !== REGION_BYTES) continue
        const region = regionAt(rx, ry, true)!
        for (let i = 0; i < bytes.length; i++) region.explored[i] = bytes.charCodeAt(i)
      }
    } catch {
      // Nothing kept: it starts unexplored.
    }
    const entrance = dungeonEntrance(next)
    const pyramid = pyramidSite(next)
    landmarks = [...(entrance ? [{ ...entrance, kind: 'dungeon' as const }] : []), ...(pyramid ? [{ ...pyramid, kind: 'pyramid' as const }] : [])]
    seedCamps = grownCamps(next)
  }

  // Every mark on the map: the way into the dungeon, the pyramid, and each camp (its statue, lean-to or tomb) as the seed
  // grew it, or, on ground the page has loaded, as it stands now (one broken is gone; one put down is there). The
  // goblins' camps, the mummies' tombs and the pyramid are under the fog until the player has truesight.
  const CAMP_MARK = { 'skeleton-camp': 'camp', 'goblin-camp': 'goblins', tomb: 'tomb' } as const
  const marks = (): Array<{ x: number; y: number; kind: 'camp' | 'goblins' | 'tomb' | 'dungeon' | 'pyramid' }> => {
    const found = landmarks.filter((mark) => mark.kind !== 'pyramid' || fogLifted)
    const camp = (x: number, y: number, kind: BuildingKind): void => {
      if (!isCampKind(kind) || (kind !== 'skeleton-camp' && !fogLifted)) return
      found.push({ x, y, kind: CAMP_MARK[kind] })
    }
    for (const grown of seedCamps) if (!live.has(chunkOfTile(grown.x, grown.y))) camp(grown.x, grown.y, grown.kind)
    for (const [id, tiles] of live) {
      const { cx, cy } = chunkCoords(id)
      for (const [tile, kind] of tiles) camp(cx * CHUNK_SIZE + (tile % CHUNK_SIZE), cy * CHUNK_SIZE + Math.floor(tile / CHUNK_SIZE), kind)
    }
    return found
  }

  // Explores the cells round a point (tiles): every one any of which a screen centred there shows (see REVEAL).
  const reveal = (x: number, y: number, span: { x: number; y: number }): void => {
    for (let cy = Math.floor((y - span.y) / CELL); cy <= Math.floor((y + span.y) / CELL); cy++) {
      for (let cx = Math.floor((x - span.x) / CELL); cx <= Math.floor((x + span.x) / CELL); cx++) {
        const region = regionAt(floorDiv(cx, REGION_CELLS), floorDiv(cy, REGION_CELLS), true)!
        const lx = cx - region.rx * REGION_CELLS
        const ly = cy - region.ry * REGION_CELLS
        if (isCellExplored(region, lx, ly)) continue
        const index = ly * REGION_CELLS + lx
        region.explored[index >> 3] |= 1 << (index & 7)
        paintCell(region, lx, ly)
        dirty = true
      }
    }
  }

  const isExplored = (x: number, y: number): boolean => {
    const region = regionAt(floorDiv(x, REGION), floorDiv(y, REGION), false)
    return region !== undefined && isCellExplored(region, Math.floor((x - region.rx * REGION) / CELL), Math.floor((y - region.ry * REGION) / CELL))
  }

  const draw = (frame: MapFrame): void => {
    const nowDensity = interfaceScale() * window.devicePixelRatio
    if (nowDensity !== density) {
      density = nowDensity
      zoom = Math.max(1, Math.round(density))
    }
    // Drawn in the screen's own pixels, and as big as the card (a pixel over, which the card cuts off, as its size may not
    // be whole). (This empties it too: what is unexplored is left so, and the card shows.)
    canvas.width = Math.ceil((card.clientWidth + 1) * density)
    canvas.height = Math.ceil((card.clientHeight + 1) * density)
    canvas.style.width = `${canvas.width / density}px`
    canvas.style.height = `${canvas.height / density}px`
    // Round the player, or wherever it is dragged to (the world goes on every way, so there are no edges to stop at), from
    // a whole pixel.
    const scale = PX * zoom
    const ox = Math.round((frame.me.x + pan.x) * scale - canvas.width / 2)
    const oy = Math.round((frame.me.y + pan.y) * scale - canvas.height / 2)
    // Zoomed out, each pixel is all of the picture's that go into it, evened out, rather than one of them.
    context.imageSmoothingEnabled = zoom < 1
    context.imageSmoothingQuality = 'medium'
    const span = REGION * scale
    const paintUntil = performance.now() + PAINT_MS
    for (let ry = Math.floor(oy / span); ry <= Math.floor((oy + canvas.height) / span); ry++) {
      for (let rx = Math.floor(ox / span); rx <= Math.floor((ox + canvas.width) / span); rx++) {
        const region = regionAt(rx, ry, false)
        if (!region || (!region.picture && performance.now() > paintUntil)) continue
        context.drawImage(pictureOf(region).canvas, rx * span - ox, ry * span - oy, span, span)
      }
    }
    // What is marked on it is drawn about its place, at the interface's size.
    const at = (x: number, y: number, mark: () => void): void => {
      context.save()
      context.translate(x * scale - ox, y * scale - oy)
      context.scale(density, density)
      mark()
      context.restore()
    }
    for (const mark of marks()) {
      if (!isExplored(mark.x, mark.y)) continue
      at(mark.x + 0.5, mark.y + 0.5, () => {
        context.fillStyle = MARK_COLORS[mark.kind]
        context.strokeStyle = '#0d1218'
        context.lineWidth = 2
        context.beginPath()
        // The way into the dungeon a square, the pyramid a triangle, the camps round.
        if (mark.kind === 'dungeon') context.rect(-5, -5, 10, 10)
        else if (mark.kind === 'pyramid') {
          context.moveTo(0, -7)
          context.lineTo(7, 5)
          context.lineTo(-7, 5)
          context.closePath()
        } else context.arc(0, 0, 5, 0, Math.PI * 2)
        context.fill()
        context.stroke()
      })
    }
    // The boats, each its item's picture, every pixel of it a whole number of the screen's.
    const size = ICON_PIXELS * Math.max(1, Math.round(density * BOAT_SCALE))
    for (const boat of frame.boats) {
      const image = boatImages[boat.kind]
      showIcon(image, itemId(boat.kind))
      if (!image.complete || image.naturalWidth === 0) continue
      context.imageSmoothingEnabled = isSmoothPicture(image.naturalWidth)
      context.drawImage(image, Math.round(boat.x * scale - ox - size / 2), Math.round(boat.y * scale - oy - size / 2), size, size)
    }
    context.font = '12px sans-serif'
    context.textAlign = 'center'
    for (const other of frame.others) {
      at(other.x, other.y, () => {
        context.fillStyle = '#ffd25a'
        context.strokeStyle = '#0d1218'
        context.lineWidth = 2
        context.beginPath()
        context.arc(0, 0, 5, 0, Math.PI * 2)
        context.fill()
        context.stroke()
        context.fillStyle = '#ffffff'
        context.fillText(other.name, 0, -9)
      })
    }
    if (!frame.away) {
      // You: an arrow the way you face.
      at(frame.me.x, frame.me.y, () => {
        context.rotate(frame.me.facing)
        context.fillStyle = '#ffffff'
        context.strokeStyle = '#0d1218'
        context.lineWidth = 2
        context.beginPath()
        context.moveTo(9, 0)
        context.lineTo(-6, 6)
        context.lineTo(-3, 0)
        context.lineTo(-6, -6)
        context.closePath()
        context.fill()
        context.stroke()
      })
    }
  }

  // Dragging the map with the left button looks around it.
  dragToPan(canvas, (dx, dy) => {
    const scale = (PX * zoom) / density
    pan = { x: pan.x - dx / scale, y: pan.y - dy / scale }
    if (last) draw(last)
  })
  // The wheel zooms, a step of ZOOMS a notch, keeping the spot under the mouse where it is.
  const wheel = new WheelNotches()
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      event.stopPropagation()
      const steps = ZOOMS.filter((step) => step === zoom || (step >= ZOOM_MIN * density && step <= ZOOM_MAX * density))
      const next = steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(zoom) - wheel.turn(event)))]
      if (next === zoom) return
      const rect = canvas.getBoundingClientRect()
      const px = (event.clientX - rect.left) * (canvas.width / rect.width) - canvas.width / 2
      const py = (event.clientY - rect.top) * (canvas.height / rect.height) - canvas.height / 2
      // The tile under the mouse stays under it: pan + p / (PX * zoom) is the same before and after.
      pan = { x: pan.x + px / (PX * zoom) - px / (PX * next), y: pan.y + py / (PX * zoom) - py / (PX * next) }
      zoom = next
      if (last) draw(last)
    },
    { passive: false },
  )
  canvas.addEventListener('dblclick', () => {
    pan = { x: 0, y: 0 }
    if (last) draw(last)
  })

  let open = false
  let last: MapFrame | undefined
  return {
    show(shown) {
      if (shown === open) return
      open = shown
      root.hidden = !open
      pan = { x: 0, y: 0 }
      if (open && last) {
        refresh(last)
        draw(last)
      }
    },
    update(frame) {
      last = frame
      if (frame.terrain !== terrain || frame.key !== key || frame.fogLifted !== fogLifted) {
        save()
        start(frame.terrain, frame.key, frame.fogLifted)
      }
      const now = performance.now()
      if (now - refreshedAt > REFRESH_MS) {
        refreshedAt = now
        refresh(frame)
      }
      if (!frame.away) reveal(frame.me.x, frame.me.y, frame.sailing ? REVEAL_SAILING : REVEAL)
      if (dirty && now - savedAt > SAVE_EVERY_MS) {
        savedAt = now
        save()
      }
      if (open) draw(frame)
    },
    dispose() {
      save()
      root.remove()
    },
  }
}

// The colour of a tile on the map (`shelfAt`: whether a sea tile is on the shelf, as the ground is drawn).
function tileColor(terrain: Terrain, x: number, y: number, shelfAt: (x: number, y: number) => boolean): Rgb {
  if (isSeaAt(terrain, x, y)) return shelfAt(x, y) ? SEA_SHELF : SEA_DEEP
  if (waterAt(terrain, x, y)) return POND
  const biome = biomeAt(terrain, x, y)
  // Snow where the ground's picture has it (see ground-colors.ts), its line as bumpy.
  if (biome?.key === 'mountain') return snowOnTile(terrain, x, y) ? SNOW : ROCK
  if (isSandAt(terrain, x, y)) return SAND
  return biome?.key === 'meadow' ? MEADOW : GRASS
}
