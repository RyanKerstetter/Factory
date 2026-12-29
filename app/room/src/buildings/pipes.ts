import {
  DIR_X,
  DIR_Y,
  END_EXPORT,
  END_INPUT,
  END_JOINED,
  END_NONE,
  endModesFor,
  endOf,
  entityToState,
  isPiped,
  LIQUID_NONE,
  LIQUID_WATER,
  LIQUIDS,
  nextEnd,
  opposite,
  PIPE_HOLDS,
  pipeGives,
  pipeTakes,
  WELL_PIPE_TICKS,
  withEnd,
  type Direction,
  type EndMode,
  type Entity,
  type FactoryWorld,
  type PipeNetInfo,
  type Refusal,
  type WorldEvent,
} from '@factory/shared'
import type { z } from 'zod'
import type { PipeSaveSchema } from '../save/save-schema.ts'

// The pipes' networks (see the shared pipes.ts): every pipe joined to the next, end to end, over chunk edges too, is
// one network, holding one liquid, at most PIPE_HOLDS buckets for each of its pipes. They are virtual objects the
// server alone keeps and runs (no page simulates them, nor could: a network can reach into chunks a page does not
// have). Each tick, in phase B (after the links), each network takes in a bucket at each of its inputs that has one to
// give and gives out a bucket at each of its exports that has room for what it holds, only ever out of a building's
// tank that pipes drain and into one they fill (see the tanks in each record, `tanksOf` in sim/entity.ts: a boiler's
// steam out and water in, a loom's steam in); what that does to a building reaches the pages that simulate it as a
// result in that phase (`flow`, the `pipe` event), and they do the same to their copy. What a network holds is only
// shown (`info`, sent to whoever has one of its pipes open). A well keeps no water: it gives a bucket every
// WELL_PIPE_TICKS to the pipes drawing on it.
//
// Which buckets are in which pipes is kept by pipe (`held`), so when pipes are joined or parted (put down, broken, or a
// joint undone with a wrench), each network holds what its pipes held. Pipes holding different liquids joined together
// keep the liquid most of their buckets are; the rest is spilt. A pipe broken spills what was in it. It is saved
// (`toSave`).

type Connection = { pipe: number; mode: EndMode; x: number; y: number }
type Network = {
  // Its pipes, in ID order (the first is its name, for the pages), and the ends of them that take in or give out (to
  // the building at x, y), in order of pipe and way.
  pipes: number[]
  connections: Connection[]
  // What it holds: which liquid (0 for none) and how many buckets.
  fluid: number
  amount: number
}

// What the networks need from the room on a tick: the world, and the result of a bucket piped into (1) or out of (-1)
// a building, which the room applies and sends to the pages simulating it (see `pipe` in protocol.ts).
export type PipeContext = {
  world: FactoryWorld
  tick: number
  flow: (id: number, liquid: number, delta: number) => void
}

// What the pipes hold, saved: [pipe ID, the liquid in it by name, how many buckets] for each that holds any.
export type PipeSave = z.infer<typeof PipeSaveSchema>

export class Pipes {
  private networks: Network[] = []
  private readonly byPipe = new Map<number, Network>()
  // `world.changesOf('pipe')` when the networks were last worked out: any pipe that comes, goes or has its ends set
  // changes it.
  private builtFor = -1
  // What each pipe that holds anything holds (a liquid, and how many buckets of it, up to PIPE_HOLDS), by pipe ID.
  private readonly held = new Map<number, { liquid: number; amount: number }>()
  // The tick each well can next give a bucket to the pipes.
  private readonly wellReady = new Map<number, number>()

  // ---- each tick

  // Phase B: each network takes in, then gives out.
  step(context: PipeContext): void {
    this.build(context.world)
    for (const network of this.networks) {
      for (const end of network.connections) {
        if (end.mode !== END_INPUT) continue
        if (network.amount >= network.pipes.length * PIPE_HOLDS) break
        const building = context.world.entityAt(end.x, end.y)
        if (!building) continue
        const liquid = building.kind === 'well' ? this.wellGives(building.id, context.tick) : pipeGives(building)
        if (liquid === LIQUID_NONE || (network.fluid !== LIQUID_NONE && network.fluid !== liquid)) continue
        if (building.kind === 'well') this.wellReady.set(building.id, context.tick + WELL_PIPE_TICKS)
        else context.flow(building.id, liquid, -1)
        this.fill(network, liquid)
      }
      for (const end of network.connections) {
        if (end.mode !== END_EXPORT) continue
        if (network.amount === 0) break
        const building = context.world.entityAt(end.x, end.y)
        if (!building || !pipeTakes(building, network.fluid)) continue
        context.flow(building.id, network.fluid, 1)
        this.drain(network)
      }
    }
  }

  // A well gives water once its last bucket is WELL_PIPE_TICKS old.
  private wellGives(id: number, tick: number): number {
    return tick >= (this.wellReady.get(id) ?? 0) ? LIQUID_WATER : LIQUID_NONE
  }

  // A bucket into a network: into the first of its pipes with room.
  private fill(network: Network, liquid: number): void {
    const room = network.pipes.find((id) => (this.held.get(id)?.amount ?? 0) < PIPE_HOLDS)
    if (room === undefined) return
    this.held.set(room, { liquid, amount: (this.held.get(room)?.amount ?? 0) + 1 })
    network.fluid = liquid
    network.amount++
  }

  // A bucket out of a network: out of the last of its pipes that holds any.
  private drain(network: Network): void {
    for (let i = network.pipes.length - 1; i >= 0; i--) {
      const pipe = network.pipes[i]
      const held = this.held.get(pipe)
      if (!held) continue
      if (held.amount > 1) this.held.set(pipe, { ...held, amount: held.amount - 1 })
      else this.held.delete(pipe)
      network.amount--
      if (network.amount === 0) network.fluid = LIQUID_NONE
      return
    }
  }

  // ---- the networks

  // Works the networks out again, if any pipe has changed since they were.
  private build(world: FactoryWorld): void {
    const changes = world.changesOf('pipe')
    if (changes === this.builtFor) return
    this.builtFor = changes
    this.networks = []
    this.byPipe.clear()
    for (const start of world.ofKind('pipe')) {
      if (this.byPipe.has(start.id)) continue
      const network: Network = { pipes: [], connections: [], fluid: LIQUID_NONE, amount: 0 }
      const queue = [start]
      this.byPipe.set(start.id, network)
      while (queue.length > 0) {
        const pipe = queue.pop()!
        network.pipes.push(pipe.id)
        for (let dir = 0 as Direction; dir < 4; dir++) {
          if (endOf(pipe.ends, dir) !== END_JOINED) continue
          const next = world.entityAt(pipe.x + DIR_X[dir], pipe.y + DIR_Y[dir])
          if (next?.kind !== 'pipe' || endOf(next.ends, opposite(dir)) !== END_JOINED || this.byPipe.has(next.id)) continue
          this.byPipe.set(next.id, network)
          queue.push(next)
        }
      }
      network.pipes.sort((a, b) => a - b)
      for (const id of network.pipes) {
        const pipe = world.entity(id)
        if (pipe?.kind !== 'pipe') continue
        for (let dir = 0 as Direction; dir < 4; dir++) {
          const mode = endOf(pipe.ends, dir)
          if (mode === END_INPUT || mode === END_EXPORT) network.connections.push({ pipe: id, mode, x: pipe.x + DIR_X[dir], y: pipe.y + DIR_Y[dir] })
        }
      }
      this.networks.push(network)
    }
    // What is held: only in pipes still there, and one liquid to a network (the one most of its buckets are).
    for (const id of [...this.held.keys()]) if (!this.byPipe.has(id)) this.held.delete(id)
    for (const network of this.networks) {
      const buckets = new Map<number, number>()
      for (const id of network.pipes) {
        const held = this.held.get(id)
        if (held) buckets.set(held.liquid, (buckets.get(held.liquid) ?? 0) + held.amount)
      }
      const [kept] = [...buckets].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [LIQUID_NONE]
      for (const id of network.pipes) if (this.held.has(id) && this.held.get(id)!.liquid !== kept) this.held.delete(id)
      network.fluid = kept
      network.amount = buckets.get(kept) ?? 0
    }
  }

  // A pipe's network as its panel shows it (undefined for something that is not a pipe).
  info(world: FactoryWorld, pipe: number): PipeNetInfo | undefined {
    this.build(world)
    const network = this.byPipe.get(pipe)
    if (!network) return undefined
    return {
      fluid: network.fluid,
      amount: network.amount,
      capacity: network.pipes.length * PIPE_HOLDS,
      pipes: network.pipes.length,
      inputs: network.connections.filter((end) => end.mode === END_INPUT).length,
      exports: network.connections.filter((end) => end.mode === END_EXPORT).length,
    }
  }

  // ---- ends joining what is beside them

  // Something has been put down (see GameRoom.logWorldEvent): a pipe joins the pipes beside it (and they it), and its
  // ends against what else pipes join are set as they first are (see `firstEnd`); a well, a boiler or a loom is joined by
  // the pipes beside it whose ends there are not there yet. Ends already set are left alone.
  arrived(world: FactoryWorld, entity: Entity, emit: (event: WorldEvent) => void): void {
    if (!isPiped(entity.kind)) return
    if (entity.kind === 'pipe') {
      let ends = entity.ends
      for (let dir = 0 as Direction; dir < 4; dir++) {
        const beside = world.entityAt(entity.x + DIR_X[dir], entity.y + DIR_Y[dir])
        if (!beside || !isPiped(beside.kind) || endOf(ends, dir) !== END_NONE) continue
        ends = withEnd(ends, dir, this.firstEnd(beside.kind))
        // A joint is joined at both ends.
        if (beside.kind === 'pipe' && endOf(beside.ends, opposite(dir)) === END_NONE)
          emit({ t: 'set', entity: entityToState({ ...beside, ends: withEnd(beside.ends, opposite(dir), END_JOINED) }) })
      }
      if (ends !== entity.ends) emit({ t: 'set', entity: entityToState({ ...entity, ends }) })
      return
    }
    for (let dir = 0 as Direction; dir < 4; dir++) {
      const pipe = world.entityAt(entity.x + DIR_X[dir], entity.y + DIR_Y[dir])
      const facing = opposite(dir)
      if (pipe?.kind !== 'pipe' || endOf(pipe.ends, facing) !== END_NONE) continue
      emit({ t: 'set', entity: entityToState({ ...pipe, ends: withEnd(pipe.ends, facing, this.firstEnd(entity.kind)) }) })
    }
  }

  // Something has been taken away (see GameRoom.logWorldEvent): the pipes beside it let go of it (their ends there are
  // not there any more).
  left(world: FactoryWorld, entity: Entity, emit: (event: WorldEvent) => void): void {
    if (!isPiped(entity.kind)) return
    for (let dir = 0 as Direction; dir < 4; dir++) {
      const pipe = world.entityAt(entity.x + DIR_X[dir], entity.y + DIR_Y[dir])
      const facing = opposite(dir)
      if (pipe?.kind !== 'pipe' || endOf(pipe.ends, facing) === END_NONE) continue
      emit({ t: 'set', entity: entityToState({ ...pipe, ends: withEnd(pipe.ends, facing, END_NONE) }) })
    }
  }

  // What a pipe's end against a building of a kind is to start with: the first it can be (see `endModesFor`): an input
  // from a well, an export into a loom, and an export into a boiler (water into it; the wrench makes it an input, for its
  // steam).
  private firstEnd(kind: Entity['kind']): EndMode {
    return endModesFor(kind)[0] ?? END_NONE
  }

  // ---- saving

  toSave(): PipeSave {
    return [...this.held].sort((a, b) => a[0] - b[0]).map(([id, held]) => [id, LIQUIDS[held.liquid], held.amount])
  }

  loadSave(saved: PipeSave): void {
    for (const [id, name, amount] of saved) {
      const liquid = LIQUIDS.indexOf(name)
      if (liquid > 0 && amount > 0) this.held.set(id, { liquid, amount: Math.min(PIPE_HOLDS, amount) })
    }
    this.builtFor = -1
  }
}

// The wrench on a pipe's end (the `wrench` command): it goes on to the next it can be against what is beside it (see
// `nextEnd`); a joint with the pipe beside it is undone, or made again, at both ends. Gives why not, if it cannot be
// changed (nothing pipes join is there).
export function useWrench(world: FactoryWorld, pipe: Entity & { kind: 'pipe' }, dir: Direction, emit: (event: WorldEvent) => void): Refusal | undefined {
  const beside = world.entityAt(pipe.x + DIR_X[dir], pipe.y + DIR_Y[dir])
  if (!isPiped(beside?.kind)) return 'nothingToJoin'
  const mode = nextEnd(endOf(pipe.ends, dir), beside?.kind)
  emit({ t: 'set', entity: entityToState({ ...pipe, ends: withEnd(pipe.ends, dir, mode) }) })
  if (beside?.kind === 'pipe') emit({ t: 'set', entity: entityToState({ ...beside, ends: withEnd(beside.ends, opposite(dir), mode) }) })
  return undefined
}
