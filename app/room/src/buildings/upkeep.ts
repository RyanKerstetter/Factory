import {
  addItems,
  BORDER_HEAT_EVERY,
  BORDER_HEAT_STEP,
  BUILDINGS,
  chunkOfTile,
  cloneInventory,
  entityToState,
  firingSpeed,
  GATE_AUTO,
  GATE_SHUT,
  HEATED_KINDS,
  heatFrom,
  HEAT_REACH,
  hpOf,
  isFireKind,
  isHammered,
  isStation,
  isWithinReach,
  NO_ITEM,
  playerOverlapsTile,
  roomFor,
  STATION_LAYOUT,
  tileOfUnits,
  TPS,
  type FactoryWorld,
  type ItemId,
  type WorldEvent,
} from '@factory/shared'
import type { ServerPlayer } from '../players/server-player.ts'

// What the server does to the buildings by itself every tick, besides running the ones it alone runs (see
// server-machines.ts): what was hit heals; a work station a player has left gives back the tool it was lent, once it
// has stopped; heat reaches over chunk edges; and a shut gate goes back to opening by itself.

// Anything that has been hit (a building, a tree, a bush, a rock) heals, once it has gone HEAL_DELAY_TICKS without being
// hit (what the building hammer is swung at, a structure: STRUCTURE_HEAL_DELAY_TICKS): a point of hp every
// HEAL_EVERY_TICKS, back to whole (when its health bar goes away). So does whatever a world is loaded with not whole.
const HEAL_DELAY_TICKS = 6 * TPS
const STRUCTURE_HEAL_DELAY_TICKS = 5 * TPS
const HEAL_EVERY_TICKS = 10

// What the upkeep needs from the room on a tick.
export type UpkeepContext = {
  tick: number
  world: FactoryWorld
  emit(event: WorldEvent): void
  // A player's things changed (their page is told).
  inventoryChanged(player: ServerPlayer): void
}

export class Upkeep {
  // The buildings that have been hit and not healed yet, and the tick each was last hit; and whether the hp being set
  // is healing (which is not a hit).
  private readonly hurt = new Map<number, number>()
  private healing = false
  // The tools pressing Craft put into a work station from a player's things, by station: whose, and what. Each goes back
  // to that player once they have left the station and it has stopped (see `returnLentTools`).
  private readonly lentTools = new Map<number, { player: number; item: ItemId }>()

  // A change about to be made to the world: one that takes hp off a building (not healing it) is a hit.
  noteEvent(world: FactoryWorld, event: WorldEvent, tick: number): void {
    if (event.t !== 'hp' || this.healing) return
    const entity = world.entity(event.id)
    if (entity && BUILDINGS[entity.kind].maxHp > 0 && event.hp < hpOf(entity)) this.hurt.set(event.id, tick)
  }

  // A world just loaded (see GameRoom.fromSave): everything in it with less than its whole hp heals, as if it had just
  // been hit (a save keeps its hp, not when it was hit). What has no hp of its own (something lying loose) is left be.
  noteDamaged(world: FactoryWorld, tick: number): void {
    for (const chunk of world.chunkIds) {
      for (const entity of world.chunk(chunk)?.entities ?? []) {
        if ('hp' in entity && entity.hp < BUILDINGS[entity.kind].maxHp) this.hurt.set(entity.id, tick)
      }
    }
  }

  // Craft put a tool from a player's things into a station (lent: see `returnLentTools`); or a player put one in or
  // took one out by hand (no longer lent).
  lent(station: number, player: number, item: ItemId): void {
    this.lentTools.set(station, { player, item })
  }
  handled(station: number): void {
    this.lentTools.delete(station)
  }

  // Buildings heal (see HEAL_DELAY_TICKS).
  heal({ tick, world, emit }: UpkeepContext): void {
    if (tick % HEAL_EVERY_TICKS !== 0) return
    this.healing = true
    for (const [id, lastHit] of [...this.hurt].sort((a, b) => a[0] - b[0])) {
      const entity = world.entity(id)
      const max = entity ? BUILDINGS[entity.kind].maxHp : 0
      if (!entity || hpOf(entity) >= max) {
        this.hurt.delete(id)
        continue
      }
      if (tick - lastHit < (isHammered(entity.kind) ? STRUCTURE_HEAL_DELAY_TICKS : HEAL_DELAY_TICKS)) continue
      emit({ t: 'hp', id, hp: hpOf(entity) + 1 })
    }
    this.healing = false
  }

  // A tool Craft put into a work station from a player's things goes back to them once they have left the station (have
  // something else open, or nothing, or are out of reach of it) and it has stopped (it goes on working without them,
  // with the tool), wherever they are by then, if it is still in its tool slot and there is room for it in their
  // things; if not, it stays where it is. One they put in by hand, or took out and put back, is not lent (see
  // `handled`), and stays. A player leaving the game (`leaving`) takes it with them, unless it is still working: then
  // it stays, for the station to go on.
  returnLentTools(players: readonly ServerPlayer[], { world, emit, inventoryChanged }: UpkeepContext, leaving?: ServerPlayer): void {
    for (const [id, lent] of [...this.lentTools].sort((a, b) => a[0] - b[0])) {
      const station = world.entity(id)
      const player = leaving ? (leaving.id === lent.player ? leaving : undefined) : players.find((one) => one.id === lent.player)
      if (leaving && !player) continue
      if (!station || !isStation(station) || !player) {
        this.lentTools.delete(id)
        continue
      }
      const left = player === leaving || player.using !== id || !isWithinReach(player.position, station.x, station.y)
      if (!left || (station.active !== 0 && player !== leaving)) continue
      this.lentTools.delete(id)
      if (station.active !== 0) continue
      const toolSlot = STATION_LAYOUT[station.kind].tool
      if (toolSlot === undefined) continue
      const slot = station.inv.slots[toolSlot]
      if (slot.count === 0 || slot.item !== lent.item) continue
      if (roomFor(player.inventory, lent.item, 1) < 1) continue
      addItems(player.inventory, lent.item, 1)
      const inv = cloneInventory(station.inv)
      inv.slots[toolSlot] = { item: NO_ITEM, count: 0 }
      emit({ t: 'set', entity: entityToState({ ...station, inv }) })
      inventoryChanged(player)
    }
  }
}

// The heat each barrel, drying rack and boiler gets from fires in other chunks (which a page simulating its chunk may
// not have), worked out every BORDER_HEAT_EVERY ticks and sent, rounded down to BORDER_HEAT_STEP, when it changes; and
// how fast each stack of bricks fires from them (as it is: see `firingSpeed`).
export function spreadBorderHeat({ tick, world, emit }: UpkeepContext): void {
  if (tick % BORDER_HEAT_EVERY !== 0) return
  for (const entity of HEATED_KINDS.flatMap((kind) => world.ofKind(kind))) {
    const chunk = chunkOfTile(entity.x, entity.y)
    let heat = 0
    for (let y = entity.y - HEAT_REACH; y <= entity.y + HEAT_REACH; y++) {
      for (let x = entity.x - HEAT_REACH; x <= entity.x + HEAT_REACH; x++) {
        if (chunkOfTile(x, y) === chunk) continue
        const fire = world.entityAt(x, y)
        if (!fire || !isFireKind(fire.kind) || !('heat' in fire)) continue
        const distance = Math.max(Math.abs(x - entity.x), Math.abs(y - entity.y))
        heat = Math.max(heat, entity.kind === 'bricks' ? firingSpeed(fire, distance) : heatFrom(fire.heat, distance))
      }
    }
    if (entity.kind !== 'bricks') heat -= heat % BORDER_HEAT_STEP
    if (heat !== entity.border) emit({ t: 'border', id: entity.id, heat })
  }
}

// A gate (or a wooden door) shut by hand goes back to opening by itself once a player walks over it.
export function resetGates(players: readonly ServerPlayer[], { world, emit }: UpkeepContext): void {
  for (const player of players) {
    const tileX = tileOfUnits(player.position.x)
    const tileY = tileOfUnits(player.position.y)
    for (let y = tileY - 1; y <= tileY + 1; y++) {
      for (let x = tileX - 1; x <= tileX + 1; x++) {
        const gate = world.entityAt(x, y)
        // A gate or a wooden door.
        if ((gate?.kind !== 'gate' && gate?.kind !== 'wood-door') || gate.mode !== GATE_SHUT || !playerOverlapsTile(player.position, x, y)) continue
        emit({ t: 'set', entity: { id: gate.id, kind: gate.kind, x, y, dir: gate.dir, hp: gate.hp, mode: GATE_AUTO } })
      }
    }
  }
}
