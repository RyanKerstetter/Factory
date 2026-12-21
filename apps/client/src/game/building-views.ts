import {
  ALTAR_GLOW_TICKS,
  BARREL_CAPACITY,
  barrelPlan,
  BRICKS_SLOT,
  bricksFired,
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
  itemByKey,
  LIQUIDS,
  isStation,
  tankAmount,
  tankLiquid,
  tanksOf,
  loomState,
  mineTicksOf,
  offeringsOf,
  RACK_INPUT,
  RACK_OUTPUT,
  ritualFraction,
  roomFor,
  stackLimit,
  STATION_LAYOUT,
  SUB,
  TPS,
  type Entity,
} from '../../../../packages/shared/src/index.ts'
import { machineProgress } from '../machine-views.ts'
import type { BuildingView, DropView, RitualView } from '../render3d/frame.ts'
import { CROP_GROWTH_STAGES } from '../render3d/models.ts'
import { drawnAt, offeringWindows } from '../ritual-timeline.ts'
import type { Game } from './context.ts'
import type { Effects } from './effects.ts'
import { tiedFences } from './ropes.ts'

// How far a crop that has grown `growth` of what it needs has got, as one of the 3D models' CROP_GROWTH_STAGES (the
// last only once it is fully grown), or undefined for no crop.
function cropStage(cropId: number, growth: number): number | undefined {
  const crop = getCrop(cropId)
  if (!crop) return undefined
  const needed = growthNeeded(crop.growTicks)
  const last = CROP_GROWTH_STAGES - 1
  return growth >= needed ? last : Math.min(last - 1, Math.floor((growth / needed) * last))
}

// What stands in view (buildings, plants, rocks: see BuildingView) and what lies on the ground (items), as drawn, with
// what each shows of what it is doing: a gate or door open, a barrel's fill, a mold's metal, a crop's growth, an altar's
// ritual.
export class BuildingViews {
  // Whether each wooden door in view was open when last drawn, by ID, to sound it swinging open or shut.
  private readonly doorsOpen = new Map<number, boolean>()
  // How far each mold in view was when it was last drawn, by ID, to see the moment its ingot has hardened.
  private readonly moldStages = new Map<number, string>()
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
    const viewOf = (entity: Entity): BuildingView => {
      if (entity.kind === 'fence' || entity.kind === 'gate' || entity.kind === 'wood-wall' || entity.kind === 'stone-wall' || entity.kind === 'brick-wall' || entity.kind === 'wood-door') {
        const kindAt = (x: number, y: number) => mirror.world.entityAt(x, y)?.kind
        const connect = fenceMask(kindAt, entity.x, entity.y)
        const open = (entity.kind === 'gate' || entity.kind === 'wood-door') && gateIsOpen(entity, walkers)
        // A door that has just swung open or shut is heard (not one first seen, open or shut as it already was).
        if (entity.kind === 'wood-door') {
          const was = this.doorsOpen.get(entity.id)
          if (was !== undefined && was !== open) sounds.play(open ? 'door/open' : 'door/close', { x: entity.x + 0.5, y: entity.y + 0.5 })
          this.doorsOpen.set(entity.id, open)
          // Its frame: of the wall on each side of it along its run (stone, brick or wood).
          const { x, y } = entity
          const sides = gateRunsAcross(connect) ? [kindAt(x - 1, y), kindAt(x + 1, y)] : [kindAt(x, y - 1), kindAt(x, y + 1)]
          return { ...entity, connect, open, frame: sides.map((kind) => (isWallKind(kind) ? kind : '')) }
        }
        return { ...entity, connect, open, ...(tied.has(entity.id) ? { tied: true } : {}) }
      }
      // (Put out, a fire still burns what it caught: see isBurning.)
      if ('lit' in entity) return { ...entity, lit: isBurning(entity), ...(isSmoking(entity) ? { smoking: true } : {}) }
      // A torch is always alight.
      if (entity.kind === 'torch') return { ...entity, lit: true }
      if (entity.kind === 'barrel') {
        const plan = barrelPlan(entity)
        const composting = plan.ready && plan.recipe?.output === itemByKey('compost')?.id
        const drawing = undrawn.get(`${entity.x},${entity.y}`)
        const liquid = entity.amount > 0 ? entity.liquid : (drawing?.liquid ?? 0)
        const amount = Math.min(BARREL_CAPACITY, entity.amount + (drawing?.buckets ?? 0))
        return { ...entity, barrel: { sealed: entity.sealed === 1, liquid: LIQUIDS[liquid] ?? '', fill: amount / BARREL_CAPACITY, composting } }
      }
      if (entity.kind === 'pedestal' || entity.kind === 'altar') {
        const on = entity.inv.slots[0]
        return isFilled(on) ? { ...entity, shown: on.item } : entity
      }
      // An armour stand: what it wears.
      if (entity.kind === 'armor-stand') return { ...entity, armor: entity.inv.slots.map((slot) => (isFilled(slot) ? slot.item : 0)) }
      if (entity.kind === 'rack') {
        const rack = entity.inv.slots[RACK_OUTPUT].count > 0 ? 'done' : entity.inv.slots[RACK_INPUT].count > 0 ? 'drying' : 'empty'
        return { ...entity, rack }
      }
      if (entity.kind === 'bricks') return { ...entity, bricks: { count: entity.inv.slots[BRICKS_SLOT].count, fired: bricksFired(entity) } }
      if (entity.kind === 'mold') {
        const cast = castingStage(entity)
        // Its ingot has just hardened: a wisp of steam and a glint of the metal.
        if (this.moldStages.get(entity.id) === 'hardening' && cast.stage === 'done') {
          const now = performance.now()
          this.effects.burst({ kind: 'steam', x: entity.x + 0.5, y: entity.y + 0.5, at: now, reach: 0, seed: entity.id })
          this.effects.spark(entity.x + 0.5, entity.y + 0.5, getItem(cast.ingot).color, now)
        }
        if (cast.stage === 'empty') this.moldStages.delete(entity.id)
        else this.moldStages.set(entity.id, cast.stage)
        return { ...entity, casting: { ingot: cast.ingot, fill: cast.fill, harden: cast.harden } }
      }
      // A station: the tool in its tool slot (some show it: see building-looks.ts), and what is in its tank, if it has one
      // (the alchemy table).
      if (isStation(entity)) {
        const tool = entity.inv.slots[STATION_LAYOUT[entity.kind].tool]
        const tank = tanksOf(entity.kind)[0]
        return {
          ...entity,
          ...(isFilled(tool) ? { tool: tool.item } : {}),
          ...(tank ? { tank: { liquid: LIQUIDS[tankLiquid(entity, tank)] ?? '', fill: tankAmount(entity, tank) / tank.holds } } : {}),
        }
      }
      // A floor: which sides have a floor beside them (it reaches out a little on the others: see `woodFloor`).
      if (entity.kind === 'wood-floor' || entity.kind === 'stone-floor') {
        const floored = (x: number, y: number): boolean => mirror.world.floorAt(x, y) !== undefined
        const { x, y } = entity
        return { ...entity, connect: (floored(x, y - 1) ? FENCE_N : 0) | (floored(x + 1, y) ? FENCE_E : 0) | (floored(x, y + 1) ? FENCE_S : 0) | (floored(x - 1, y) ? FENCE_W : 0) }
      }
      if (entity.kind === 'feeder') {
        // How full it is: each slot's share of a full stack of what is in it, taken together.
        const slots = entity.inv.slots
        const filled = slots.reduce((sum, slot) => sum + (isFilled(slot) ? Math.min(1, slot.count / stackLimit(slot.item, entity.inv.stack)) : 0), 0)
        return { ...entity, feed: slots.length > 0 ? filled / slots.length : 0 }
      }
      if (entity.kind === 'plot') {
        const stage = entity.crop !== 0 ? cropStage(entity.crop, entity.growth) : undefined
        return stage !== undefined ? { ...entity, cropStage: stage, cropKind: getCrop(entity.crop)?.key, water: entity.water } : { ...entity, water: entity.water }
      }
      // A loom weaving on its steam: it moves.
      if (entity.kind === 'loom') return loomState(entity) === 'weaving' ? { ...entity, weaving: true } : entity
      // A pipe: what each of its inputs and exports takes from or gives to, which its end reaches over to.
      if (entity.kind === 'pipe') {
        const pipeTo = ([0, 1, 2, 3] as const).map((dir) => {
          const mode = endOf(entity.ends, dir)
          return mode === END_INPUT || mode === END_EXPORT ? (mirror.world.entityAt(entity.x + DIR_X[dir], entity.y + DIR_Y[dir])?.kind ?? '') : ''
        })
        return { ...entity, pipeTo }
      }
      return entity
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
    return found
  }

  // The altars in view in the middle of a ritual, or glowing after one (see ritual-timeline.ts for how it is shown),
  // `alpha` of the way from the factory's last tick to its next.
  rituals(alpha: number): RitualView[] {
    const bounds = this.game.view.visible()
    // Far enough out that the beams from pedestals and barrels in view are drawn.
    const margin = 3
    const found: RitualView[] = []
    for (const entity of this.game.mirror.world.ofKind('altar')) {
      if (entity.recipe === 0 && entity.glow === 0) continue
      if (entity.x < bounds.left - margin || entity.x > bounds.right + margin || entity.y < bounds.top - margin || entity.y > bounds.bottom + margin) continue
      const busy = entity.recipe !== 0
      found.push({
        id: entity.id,
        x: entity.x,
        y: entity.y,
        t: busy ? ritualFraction(entity, alpha) : 1,
        offerings: offeringsOf(entity.offerings),
        glow: busy ? 0 : Math.max(0, (entity.glow - alpha) / ALTAR_GLOW_TICKS),
      })
    }
    return found
  }

  // The items on the ground in view, with how long each has lain there (in ticks, between the last tick and the next).
  drops(alpha: number, now: number): DropView[] {
    const { animalTracks, mirror, monsterTracks, view } = this.game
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
          if (animalTracks.fellNear(drop.x / SUB, drop.y / SUB, now) || monsterTracks.fellNear(drop.x / SUB, drop.y / SUB, now)) continue
          this.freshShown.set(drop.id, drop.born)
        }
        found.push({ id: drop.id, item: drop.item, x: drop.x / SUB, y: drop.y / SUB, age: mirror.simTick + alpha - drop.born })
      }
    }
    for (const [id, born] of this.freshShown) if (mirror.simTick - born >= 2 * TPS) this.freshShown.delete(id)
    return found
  }

  // How far the open building is through making its next item (a machine: see machineProgress; a miner digging), drawn
  // between the factory's last tick and the next (the way items glide on belts), so the bar fills smoothly whenever and
  // however often the factory steps. A miner with a full store is not digging, so its bar holds still.
  workProgress(alpha: number): number {
    const id = this.game.open.building
    const opened = id !== undefined ? this.game.mirror.world.entity(id) : undefined
    const machine = opened ? machineProgress(opened, alpha) : undefined
    if (machine !== undefined) return machine
    if (!opened || opened.kind !== 'miner') return 0
    const digging = roomFor(opened.inv, opened.ore, 1) > 0
    return (opened.progress + (digging ? alpha : 0)) / mineTicksOf(opened.ore)
  }
}
