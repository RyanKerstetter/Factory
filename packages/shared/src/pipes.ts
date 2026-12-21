import stationsData from '../../../data/stations.json' with { type: 'json' }
import type { BuildingKind } from './buildings.ts'
import { failIn, fieldsOf, onlyFields, secondsField } from './data-check.ts'
import type { Direction } from './geometry.ts'
import { tanksOf } from './tanks.ts'

// Pipes (the copper pipe: see buildings.ts) carry water and steam between what their ends join. A pipe has four ends
// (one each way, by Direction: east, south, west, north), and each end is one of:
//   - not there (END_NONE): it joins nothing;
//   - joined (END_JOINED) to the pipe beside it, whose end facing it is joined too: together they are one network;
//   - an input (END_INPUT): into the network, from the building beside it (water from a well, steam from a boiler,
//     whatever an open barrel holds);
//   - an export (END_EXPORT): out of the network, into the building beside it (water into a boiler, steam into a loom,
//     a liquid into an open barrel).
// What a building's end can be is its tanks' say (see tanks.ts): an input only from a tank pipes drain, an
// export only into one they fill. The ends are part of the pipe, in the simulation (sent, saved and hashed), so every
// page draws them; a wrench changes one (see `nextEnd`, and the `wrench` command), and the server sets them as what is
// beside a pipe comes and goes (a pipe put down joins the pipes beside it; see the server's pipes.ts).
//
// A network (every pipe joined together, over chunk edges too) holds one liquid, at most a bucket in each of its pipes.
// Networks are the server's alone (virtual objects no page simulates: see "Networking" in INFO.md): it moves the
// liquids in phase B, and each bucket that goes into or out of a building a page simulates reaches the page as a result
// for that phase (see `pipeFlow` in tanks.ts); what a network holds is only shown, sent to whoever has one of its pipes
// open (see PipeNetInfo).
export const END_NONE = 0
export const END_JOINED = 1
export const END_INPUT = 2
export const END_EXPORT = 3
export type EndMode = 0 | 1 | 2 | 3

// How much a pipe holds, in buckets: a network holds this many for every pipe in it.
export const PIPE_HOLDS = 1

// A pipe's four ends are kept as one number, two bits an end (its Direction's).
export function endOf(ends: number, dir: Direction): EndMode {
  return ((ends >> (dir * 2)) & 3) as EndMode
}
export function withEnd(ends: number, dir: Direction, mode: EndMode): number {
  return (ends & ~(3 << (dir * 2))) | (mode << (dir * 2))
}

// What a pipe's end can be against a building of a kind (besides not there), what it is first set to first: joined to a
// pipe; an export into a building with a tank pipes fill; an input from one with a tank they drain. So against a well,
// an input; a loom, an export; a boiler, an export (water into it) or else an input (its steam out). Nothing else is
// piped.
const endModes = new Map<BuildingKind, readonly EndMode[]>()
export function endModesFor(kind: BuildingKind | undefined): readonly EndMode[] {
  if (kind === undefined) return []
  const known = endModes.get(kind)
  if (known) return known
  const tanks = tanksOf(kind)
  const modes: EndMode[] = []
  if (kind === 'pipe') modes.push(END_JOINED)
  if (tanks.some((tank) => tank.pipeIn)) modes.push(END_EXPORT)
  if (tanks.some((tank) => tank.pipeOut)) modes.push(END_INPUT)
  endModes.set(kind, modes)
  return modes
}

// Whether pipes join up with a building of a kind.
export function isPiped(kind: BuildingKind | undefined): boolean {
  return endModesFor(kind).length > 0
}

// The wrench on a pipe's end: what the end goes to next, round and round what it can be against what is beside it, and
// not there (against a boiler: an export, an input, not there, an export...). With nothing pipes join beside it, it
// stays not there.
export function nextEnd(mode: EndMode, kind: BuildingKind | undefined): EndMode {
  const cycle: EndMode[] = [...endModesFor(kind), END_NONE]
  return cycle[(cycle.indexOf(mode) + 1) % cycle.length]
}

// How often a well gives a bucket of water to the pipes taking it out ("well" in data/stations.json: a bucket every
// `seconds`), in ticks: it gives as fast as that, and no faster, however many pipes draw on it.
export const WELL_PIPE_TICKS: number = (() => {
  const fail = failIn('data/stations.json, well')
  const raw = fieldsOf((stationsData as Record<string, unknown>).well, 'it', fail)
  onlyFields(raw, ['seconds'], fail)
  return secondsField(raw, 'seconds', fail)
})()

// A network as its pipe's panel shows it: the liquid in it (its number in LIQUIDS; 0 for none), how many buckets, how
// many it can hold (PIPE_HOLDS a pipe), how many pipes are in it, and how many of their ends take in and give out.
export type PipeNetInfo = { fluid: number; amount: number; capacity: number; pipes: number; inputs: number; exports: number }
