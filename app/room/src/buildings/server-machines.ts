import {
  ALTAR_RECIPES,
  altarRoomFor,
  BUILDINGS,
  cloneInventory,
  entityToState,
  finishRitual,
  isWithinReach,
  runningOn,
  runsOnServer,
  STATION_KINDS,
  STATION_RECIPES,
  stationCan,
  stationMake,
  stationTankOf,
  withNumbers,
  type AltarEntity,
  type BuildingKind,
  type Entity,
  type EntityOf,
  type FactoryWorld,
  type StationEntity,
  type WorldEvent,
} from '@factory/shared'
import { drawRitual } from './rituals.ts'
import type { ServerPlayer } from '../players/server-player.ts'

// The buildings the server alone runs: those whose record says `server` (see sim/entity.ts), the work stations and the
// altar. No page simulates them: each tick the server moves their running numbers on (a station's progress), as every
// page draws them on by itself from what it was last told (see `runningOn`), and does what each does, which can hang on
// anything in the game (whether a player is at a station; what is round an altar). Whatever else that changes is
// logged as a `set`, as a command's changes are, so every page has each of them as the server has it, but for those
// numbers.
//
// A new kind the server runs is its record's `server` and its step here (`steps`): what it does each tick.

// What the steps need from the room on a tick.
export type MachineContext = {
  tick: number
  world: FactoryWorld
  players: readonly ServerPlayer[]
  emit(event: WorldEvent): void
}

type Steps = { readonly [K in Entity['kind']]?: (entity: EntityOf<K>, context: MachineContext) => void }

export class ServerMachines {
  // The ritual each altar has just finished, by altar, to start again once the burst after it is over.
  private readonly again = new Map<number, number>()

  private readonly steps: Steps = {
    ...(Object.fromEntries(STATION_KINDS.map((kind) => [kind, stepStation])) as Steps),
    altar: (altar, context) => this.stepAltar(altar, context),
  }

  constructor() {
    for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
      if (runsOnServer(kind) !== (this.steps[kind] !== undefined))
        throw new Error(`"${kind}": a kind the server runs (see \`server\` in its record) needs a step in server-machines.ts, and only one`)
    }
  }

  // A tick of every building the server runs, kind by kind, each in ID order.
  step(context: MachineContext): void {
    const { world } = context
    for (const [kind, step] of Object.entries(this.steps) as Array<[Entity['kind'], (entity: Entity, context: MachineContext) => void]>) {
      // (By ID: what is done to one puts a new state in its place.)
      for (const { id } of world.ofKind(kind)) {
        const entity = world.entity(id)
        if (entity?.kind === kind) step(entity, context)
      }
    }
    for (const id of [...this.again.keys()]) if (world.entity(id)?.kind !== 'altar') this.again.delete(id)
  }

  // An altar works through its ritual (see `drawRitual` for how one starts), and at its end puts what it makes in its
  // slot and glows for the burst (see `finishRitual`). Once that is over, it starts the same ritual again, for as long as
  // the pedestals and barrels round it hold what it takes and there is room on it for what it makes (the same item,
  // stacking up); lacking either, it stops, until a player starts one. (One stopped before its end is not started
  // again: see `stopRitual`.)
  private stepAltar(altar: AltarEntity, context: MachineContext): void {
    moveOn(altar)
    if (altar.recipe !== 0) {
      this.again.delete(altar.id)
      const recipe = ALTAR_RECIPES[altar.recipe - 1]
      if (recipe && altar.progress < recipe.ticks) return
      const done = { ...altar, inv: cloneInventory(altar.inv) }
      finishRitual(done)
      context.emit({ t: 'set', entity: entityToState(done) })
      if (recipe) this.again.set(altar.id, recipe.number)
      return
    }
    const number = this.again.get(altar.id)
    if (number === undefined || altar.glow > 0) return
    this.again.delete(altar.id)
    const recipe = ALTAR_RECIPES[number - 1]
    if (recipe && altarRoomFor(altar, recipe)) drawRitual(context, altar, recipe)
  }
}

// A building's running numbers a tick on (see `runningOn`), on the server's copy, as every page draws them.
function moveOn(entity: Entity): void {
  Object.assign(entity, runningOn(entity, 1))
}

// A work station makes the recipe picked again and again while what is in it is enough and a player who has it open is
// in reach of it (pressing Craft is being at it). Nobody at it, it stops, keeping how far it had got (for the same
// recipe picked again); out of what it takes, or of room for what it makes, or its tool taken out, it stops and starts
// over.
function stepStation(station: StationEntity, { players, emit }: MachineContext): void {
  if (station.active === 0) return
  if (!players.some((player) => player.using === station.id && isWithinReach(player.position, station.x, station.y))) {
    emit({ t: 'set', entity: withNumbers(station, { active: 0 }) })
    return
  }
  const recipe = STATION_RECIPES[station.kind][station.recipe - 1]
  if (!recipe || !stationCan(station.kind, station.inv, recipe, stationTankOf(station))) {
    emit({ t: 'set', entity: withNumbers(station, { active: 0, progress: 0 }) })
    return
  }
  moveOn(station)
  if (station.progress < recipe.ticks) return
  const made = { ...station, inv: cloneInventory(station.inv), progress: 0 }
  stationMake(made.kind, made.inv, recipe, stationTankOf(made))
  emit({ t: 'set', entity: entityToState(made) })
}
