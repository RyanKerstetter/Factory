import {
  ALTAR_GLOW_TICKS,
  BARREL_CAPACITY,
  barrelPlan,
  BRICKS_SLOT,
  bricksFired,
  biomeSiteAt,
  castingStage,
  CHUNK_SIZE,
  chunkCoords,
  DIR_X,
  DIR_Y,
  END_EXPORT,
  END_INPUT,
  endOf,
  FENCE_E,
  FENCE_N,
  FENCE_S,
  FENCE_W,
  pierLand,
  pierMask,
  fenceMask,
  gateIsOpen,
  gateRunsAcross,
  getCrop,
  getItem,
  growthNeeded,
  isFilled,
  isBurning,
  isSmoking,
  isWallKind,
  itemId,
  LIQUIDS,
  tankAmount,
  tankLiquid,
  tanksOf,
  loomState,
  offeringsOf,
  RACK_INPUT,
  RACK_OUTPUT,
  ritualFraction,
  snowReaches,
  type Terrain,
  stackLimit,
  STATION_LAYOUT,
  SUB,
  TPS,
  type BuildingKind,
  type Direction,
  type Entity,
} from '@factory/shared'
import { machineProgress } from './machine-views.ts'
import type { BuildingDetails, BuildingView, BuildingViewOf, DropView, RitualView, RockGround } from '../../render3d/frame.ts'
import { CROP_GROWTH_STAGES, PIER_LAND } from '../../render3d/models.ts'
import { drawnAt, offeringWindows } from '../../render3d/ritual-timeline.ts'
import type { Game } from '../context.ts'
import type { Effects } from '../combat/effects.ts'
import { tiedFences } from '../creatures/ropes.ts'

// How far a crop that has grown `growth` of what it needs has got, as one of the 3D models' CROP_GROWTH_STAGES (the
// last only once it is fully grown), or undefined for no crop.
function cropStage(cropId: number, growth: number): number | undefined {
  const crop = getCrop(cropId)
  if (!crop) return undefined
  const needed = growthNeeded(crop.growTicks)
  const last = CROP_GROWTH_STAGES - 1
  return growth >= needed ? last : Math.min(last - 1, Math.floor((growth / needed) * last))
}

// A building as it is drawn: where it is, and what its kind is drawn from besides (see BuildingDetails).
function drawn<K extends BuildingKind>(entity: { id: number; kind: K; x: number; y: number; dir: Direction }, details: BuildingDetails<K>): BuildingViewOf<K> {
  return { id: entity.id, kind: entity.kind, x: entity.x, y: entity.y, dir: entity.dir, ...(details as object) } as BuildingViewOf<K>
}

// The sides of a tile (as FENCE_N and the rest) with something that `joins` beside them.
function sidesOf({ x, y }: { x: number; y: number }, joins: (x: number, y: number) => boolean): number {
  return (joins(x, y - 1) ? FENCE_N : 0) | (joins(x + 1, y) ? FENCE_E : 0) | (joins(x, y + 1) ? FENCE_S : 0) | (joins(x - 1, y) ? FENCE_W : 0)
}

// What a rock lies on: rock, with snow in reach of it or not, or the desert's sandstone (see ground-colors.ts).
function rockGround(terrain: Terrain | undefined, x: number, y: number): RockGround {
  if (!terrain) return 'bare'
  if (snowReaches(terrain, x, y)) return 'snowy'
  return biomeSiteAt(terrain, x, y)?.biome.ground === 'sand' ? 'sandy' : 'bare'
}

// What stands in view (buildings, plants, rocks: see BuildingView) and what lies on the ground (items), as drawn, with
// what each shows of what it is doing: a gate or door open, a barrel's fill, a mold's metal, a crop's growth, an altar's
// ritual.
export class BuildingViews {
  // Whether each wooden door in view was open on the last frame, by ID, to sound it swinging open or shut.
  private doorsOpen = new Map<number, boolean>()
  // How far each mold in view was on the last frame, by ID, to see the moment its ingot has hardened.
  private moldStages = new Map<number, string>()
  // The drops still new enough to be held back while a creature falls (see `drops`) that have been shown already: by
  // ID, when each was made (sim tick). Once shown, one is not hidden again by another creature falling near it.
  private readonly freshShown = new Map<number, number>()

  constructor(
    private readonly game: Game,
    private readonly effects: Effects,
  ) {}

  // The buildings in view, the other players as drawn at `remoteTick` (they open the gates they come to), and the
  // rituals in view (an offering of liquid still shows in its barrel until its beam has drawn it off).
  buildings(remoteTick: number, rituals: readonly RitualView[]): BuildingView[] {
    const { local, mirror, remotes, sounds, view } = this.game
    const bounds = view.visible()
    // The liquid a ritual has taken from a barrel but not yet drawn off on its beam: the barrel still shows it, draining
    // as it goes (by tile, "x,y").
    const undrawn = new Map<string, { liquid: number; buckets: number }>()
    for (const ritual of rituals) {
      const windows = offeringWindows(ritual.offerings)
      ritual.offerings.forEach((offering, i) => {
        if (!offering.liquid) return
        const spot = `${ritual.x + offering.dx},${ritual.y + offering.dy}`
        const left = offering.count * (1 - drawnAt(windows[i], ritual.t))
        const there = undrawn.get(spot)
        undrawn.set(spot, { liquid: offering.liquid, buckets: (there?.buckets ?? 0) + left })
      })
    }
    // Where the players are, in units, for opening gates.
    const walkers = [local.position, ...remotes.positionsAt(remoteTick)]
    const tied = tiedFences(this.game)
    // The doors and the molds on this frame, in place of the last one's (so one out of view is forgotten: what it did
    // meanwhile is neither heard nor seen as it comes back).
    const doorsOpen = new Map<number, boolean>()
    const moldStages = new Map<number, string>()
    const viewOf = (entity: Entity): BuildingView => {
      switch (entity.kind) {
        case 'fence':
        case 'gate':
        case 'wood-door':
        case 'wood-wall':
        case 'stone-wall':
        case 'brick-wall': {
          const kindAt = (x: number, y: number) => mirror.world.entityAt(x, y)?.kind
          const connect = fenceMask(kindAt, entity.x, entity.y)
          if (entity.kind === 'fence') return drawn(entity, { connect, ...(tied.has(entity.id) ? { tied: true } : {}) })
          if (entity.kind !== 'gate' && entity.kind !== 'wood-door') return drawn(entity, { connect })
          const open = gateIsOpen(entity, walkers)
          if (entity.kind === 'gate') return drawn(entity, { connect, open })
          // A door that has just swung open or shut is heard (not one first seen, open or shut as it already was).
          const was = this.doorsOpen.get(entity.id)
          if (was !== undefined && was !== open) sounds.play(open ? 'door/open' : 'door/close', { x: entity.x + 0.5, y: entity.y + 0.5 })
          doorsOpen.set(entity.id, open)
          // Its frame: of the wall on each side of it along its run (stone, brick or wood).
          const { x, y } = entity
          const sides = gateRunsAcross(connect) ? [kindAt(x - 1, y), kindAt(x + 1, y)] : [kindAt(x, y - 1), kindAt(x, y + 1)]
          return drawn(entity, { connect, open, frame: sides.map((kind) => (isWallKind(kind) ? kind : '')) })
        }
        // (Put out, a fire still burns what it caught: see isBurning.)
        case 'campfire':
        case 'oven':
        case 'kiln':
        case 'heater':
          return drawn(entity, { lit: isBurning(entity), ...(isSmoking(entity) ? { smoking: true } : {}) })
        case 'rock':
        case 'copper-rock':
        case 'tin-rock':
          return drawn(entity, { ground: rockGround(mirror.terrain, entity.x, entity.y) })
        // A torch is always alight.
        case 'torch':
          return drawn(entity, { lit: true })
        case 'barrel': {
          const plan = barrelPlan(entity)
          const composting = plan.ready && plan.recipe?.output === itemId('compost')
          const drawing = undrawn.get(`${entity.x},${entity.y}`)
          const liquid = entity.amount > 0 ? entity.liquid : (drawing?.liquid ?? 0)
          const amount = Math.min(BARREL_CAPACITY, entity.amount + (drawing?.buckets ?? 0))
          return drawn(entity, { barrel: { sealed: entity.sealed === 1, liquid: LIQUIDS[liquid] ?? '', fill: amount / BARREL_CAPACITY, composting } })
        }
        case 'pedestal':
        case 'altar': {
          const on = entity.inv.slots[0]
          return drawn(entity, isFilled(on) ? { shown: on.item } : {})
        }
        // An armour stand: what it wears.
        case 'armor-stand':
          return drawn(entity, { armor: entity.inv.slots.map((slot) => (isFilled(slot) ? slot.item : 0)) })
        case 'rack': {
          const rack = entity.inv.slots[RACK_OUTPUT].count > 0 ? 'done' : entity.inv.slots[RACK_INPUT].count > 0 ? 'drying' : 'empty'
          return drawn(entity, { rack })
        }
        case 'bricks':
          return drawn(entity, { bricks: { count: entity.inv.slots[BRICKS_SLOT].count, fired: bricksFired(entity) } })
        case 'mold': {
          const cast = castingStage(entity)
          // Its ingot has just hardened: a wisp of steam and a glint of the metal.
          if (this.moldStages.get(entity.id) === 'hardening' && cast.stage === 'done') {
            const now = performance.now()
            this.effects.burst({ kind: 'steam', x: entity.x + 0.5, y: entity.y + 0.5, at: now, reach: 0, seed: entity.id })
            this.effects.spark(entity.x + 0.5, entity.y + 0.5, getItem(cast.ingot).color, now)
          }
          moldStages.set(entity.id, cast.stage)
          return drawn(entity, { casting: { ingot: cast.ingot, fill: cast.fill, harden: cast.harden } })
        }
        // A station: the tool in its tool slot (some show it: see building-looks.ts), and what is in its tank, if it has
        // one (the alchemy table).
        case 'stump':
        case 'oak-workbench':
        case 'anvil':
        case 'carpenter':
        case 'pottery':
        case 'alchemy-table': {
          const toolSlot = STATION_LAYOUT[entity.kind].tool
          const tool = toolSlot === undefined ? undefined : entity.inv.slots[toolSlot]
          const shown = tool && isFilled(tool) ? { tool: tool.item } : {}
          if (entity.kind !== 'alchemy-table') return drawn(entity, shown)
          const tank = tanksOf(entity.kind)[0]
          return drawn(entity, {
            ...shown,
            ...(tank ? { tank: { liquid: LIQUIDS[tankLiquid(entity, tank)] ?? '', fill: tankAmount(entity, tank) / tank.holds } } : {}),
          })
        }
        // A floor: which sides have a floor (or a path) beside them (laid as a floor it reaches out a little on the
        // others; as a path it joins those: see `woodFloor`), and whether it is a path.
        case 'wood-floor':
        case 'stone-floor': {
          return drawn(entity, { connect: sidesOf(entity, (x, y) => mirror.world.floorAt(x, y) !== undefined), path: entity.path !== 0 })
        }
        // A pier: which sides have a pier or land beside them, and which corners between two of those; and which are land
        // (see `pier`).
        case 'pier': {
          const { terrain, world } = mirror
          return drawn(entity, { connect: terrain ? pierMask(world, terrain, entity.x, entity.y) | (pierLand(terrain, entity.x, entity.y) << PIER_LAND) : 0 })
        }
        case 'feeder': {
          // How full it is: each slot's share of a full stack of what is in it, taken together.
          const slots = entity.inv.slots
          const filled = slots.reduce((sum, slot) => sum + (isFilled(slot) ? Math.min(1, slot.count / stackLimit(slot.item, entity.inv.stack)) : 0), 0)
          return drawn(entity, { feed: slots.length > 0 ? filled / slots.length : 0 })
        }
        case 'plot': {
          const stage = entity.crop !== 0 ? cropStage(entity.crop, entity.growth) : undefined
          const soil = entity.fertility > 0 ? 'composted' : entity.water > 0 ? 'watered' : 'plain'
          const connect = sidesOf(entity, (x, y) => mirror.world.entityAt(x, y)?.kind === 'plot')
          return drawn(entity, { connect, soil, ...(stage !== undefined && { cropStage: stage, cropKind: getCrop(entity.crop)?.key }) })
        }
        // A loom weaving on its steam: it moves.
        case 'loom':
          return drawn(entity, { weaving: loomState(entity) === 'weaving' })
        // A pipe: what each of its inputs and exports takes from or gives to, which its end reaches over to.
        case 'pipe': {
          const pipeTo = ([0, 1, 2, 3] as const).map((dir) => {
            const mode = endOf(entity.ends, dir)
            return mode === END_INPUT || mode === END_EXPORT ? (mirror.world.entityAt(entity.x + DIR_X[dir], entity.y + DIR_Y[dir])?.kind ?? '') : ''
          })
          return drawn(entity, { ends: entity.ends, pipeTo })
        }
        case 'sapling':
        case 'sprout':
        case 'young-cactus':
        case 'young-palm':
          return drawn(entity, { stage: entity.stage })
        case 'mushroom':
          return drawn(entity, { bulbs: entity.bulbs })
        case 'loose':
          return drawn(entity, { item: entity.item })
      }
      return drawn(entity, {} as BuildingDetails<typeof entity.kind>)
    }
    // Wide enough that a tree whose canopy reaches into view is drawn.
    const margin = 1
    const found: BuildingView[] = []
    for (const chunkId of mirror.world.chunkIds) {
      const { cx, cy } = chunkCoords(chunkId)
      if ((cx + 1) * CHUNK_SIZE <= bounds.left - margin || cx * CHUNK_SIZE > bounds.right + margin) continue
      if ((cy + 1) * CHUNK_SIZE <= bounds.top - margin || cy * CHUNK_SIZE > bounds.bottom + margin) continue
      for (const entity of mirror.world.chunk(chunkId)!.entities) {
        if (entity.x < bounds.left - margin || entity.x > bounds.right + margin) continue
        if (entity.y < bounds.top - margin || entity.y > bounds.bottom + margin) continue
        if (this.game.inFog(entity.x, entity.y)) continue
        found.push(viewOf(entity))
      }
    }
    this.doorsOpen = doorsOpen
    this.moldStages = moldStages
    return found
  }

  // The altars in view in the middle of a ritual, or glowing after one (see ritual-timeline.ts for how it is shown),
  // `alpha` of the way from the factory's last tick to its next (the server runs an altar: see FactoryMirror.drawn).
  rituals(alpha: number): RitualView[] {
    const { mirror, view } = this.game
    const bounds = view.visible()
    // Far enough out that the beams from pedestals and barrels in view are drawn.
    const margin = 3
    const found: RitualView[] = []
    for (const altar of mirror.world.ofKind('altar')) {
      if (altar.x < bounds.left - margin || altar.x > bounds.right + margin || altar.y < bounds.top - margin || altar.y > bounds.bottom + margin) continue
      const entity = mirror.drawn(altar, alpha)
      if (entity.recipe === 0 && entity.glow === 0) continue
      const busy = entity.recipe !== 0
      found.push({
        id: entity.id,
        x: entity.x,
        y: entity.y,
        t: busy ? ritualFraction(entity) : 1,
        offerings: offeringsOf(entity.offerings),
        glow: busy ? 0 : entity.glow / ALTAR_GLOW_TICKS,
      })
    }
    return found
  }

  // The items on the ground in view, with how long each has lain there (in ticks, between the last tick and the next).
  drops(alpha: number, now: number): DropView[] {
    const { mirror, mobTracks, view } = this.game
    const bounds = view.visible()
    const found: DropView[] = []
    for (const chunkId of mirror.world.chunkIds) {
      const { cx, cy } = chunkCoords(chunkId)
      if ((cx + 1) * CHUNK_SIZE <= bounds.left || cx * CHUNK_SIZE > bounds.right + 1) continue
      if ((cy + 1) * CHUNK_SIZE <= bounds.top || cy * CHUNK_SIZE > bounds.bottom + 1) continue
      for (const drop of mirror.world.dropsInChunk(chunkId)) {
        if (this.game.inFog(drop.x / SUB, drop.y / SUB)) continue
        // What a creature just killed drops shows once it has fallen (but what already shows, say what one killed a
        // moment before dropped, stays: it does not blink out as the next falls by it).
        const fresh = mirror.simTick - drop.born < 2 * TPS
        if (fresh && !this.freshShown.has(drop.id)) {
          if (mobTracks.fellNear(drop.x / SUB, drop.y / SUB, now)) continue
          this.freshShown.set(drop.id, drop.born)
        }
        found.push({ id: drop.id, item: drop.item, x: drop.x / SUB, y: drop.y / SUB, age: mirror.simTick + alpha - drop.born })
      }
    }
    for (const [id, born] of this.freshShown) if (mirror.simTick - born >= 2 * TPS) this.freshShown.delete(id)
    return found
  }

  // How far the open building is through making its next item (a machine: see machineProgress), drawn between the
  // factory's last tick and the next (the way items glide on belts), so the bar fills smoothly whenever and however
  // often the factory steps.
  workProgress(alpha: number): number {
    const { mirror, open } = this.game
    const opened = open.building !== undefined ? mirror.world.entity(open.building) : undefined
    return (opened ? machineProgress(mirror.drawn(opened, alpha), alpha) : undefined) ?? 0
  }
}
