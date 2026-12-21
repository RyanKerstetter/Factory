import type { BuildingKind } from './buildings.ts'
import { BARREL_CAPACITY, LIQUID_NONE, LIQUID_STEAM, LIQUID_WATER } from './machines.ts'
import { STATION_TANKS } from './stations.ts'
import { BOILER, LOOM } from './steam.ts'

// Liquids in buildings. Every liquid a building keeps is in a tank (TANKS, by its kind), and everything that moves
// liquid in or out goes through these: the pipes (the server's pipes.ts, as `pipeTakes`, `pipeGives` and, on every page
// alike, `pipeFlow`), a bucket in the hand (poured in or drawn out with a right click: `pourInto`, `drawFrom`), and the
// panels and models that show what is in them. A tank says:
// - which liquid it keeps (its number in LIQUIDS): one of its own (a boiler's water), or ANY_LIQUID, whichever one a
//   bucket holds (not steam, which no bucket holds), kept as the building's `liquid` while there is any;
// - the field of the building its buckets are kept in (`field`); none for a well, which never runs dry (the server gives
//   the pipes drawing on it a bucket every WELL_PIPE_TICKS);
// - how many buckets it holds (`holds`);
// - which ways liquid goes in and out of it: piped in (`pipeIn`) or out (`pipeOut`), poured in from a bucket
//   (`pourIn`) or drawn out into an empty one (`drawOut`). Nothing touches a tank any other way: no pipe takes a
//   boiler's water back out, or a loom's steam.
// A building that is sealed (a barrel) has every tank shut to all of these.
export const ANY_LIQUID = -1

export type Tank = {
  liquid: number
  field?: 'water' | 'steam' | 'amount'
  holds: number
  pipeIn: boolean
  pipeOut: boolean
  pourIn: boolean
  drawOut: boolean
}

type Ways = Partial<Pick<Tank, 'pipeIn' | 'pipeOut' | 'pourIn' | 'drawOut'>>
const tank = (liquid: number, field: Tank['field'], holds: number, ways: Ways): Tank => ({
  liquid,
  ...(field ? { field } : {}),
  holds,
  pipeIn: ways.pipeIn === true,
  pipeOut: ways.pipeOut === true,
  pourIn: ways.pourIn === true,
  drawOut: ways.drawOut === true,
})

const TANKS: Partial<Record<BuildingKind, readonly Tank[]>> = {
  // A well: fresh water out, as much as is drawn, piped or by the bucket.
  well: [tank(LIQUID_WATER, undefined, 0, { pipeOut: true, drawOut: true })],
  // A boiler: fresh water in (piped, or poured in by the bucket), kept until it boils; its steam out.
  boiler: [tank(LIQUID_WATER, 'water', BOILER.water, { pipeIn: true, pourIn: true }), tank(LIQUID_STEAM, 'steam', BOILER.steam, { pipeOut: true })],
  // A loom: steam in, used up as it weaves.
  loom: [tank(LIQUID_STEAM, 'steam', LOOM.steam, { pipeIn: true })],
  // A barrel: any one liquid, in and out every way.
  barrel: [tank(ANY_LIQUID, 'amount', BARREL_CAPACITY, { pipeIn: true, pipeOut: true, pourIn: true, drawOut: true })],
  // A station with a tank (the alchemy table: `tank` in its data): any one liquid, by the bucket.
  ...Object.fromEntries(Object.entries(STATION_TANKS).map(([kind, holds]) => [kind, [tank(ANY_LIQUID, 'amount', holds ?? 0, { pourIn: true, drawOut: true })]])),
}

// A kind of building's tanks (none for most).
export function tanksOf(kind: BuildingKind | undefined): readonly Tank[] {
  return (kind && TANKS[kind]) || []
}

// Whether a bucket can be used on a kind of building at all (poured into it, or drawn from it).
export function takesBuckets(kind: BuildingKind | undefined): boolean {
  return tanksOf(kind).some((one) => one.pourIn || one.drawOut)
}

// A building as far as its tanks go.
export type Tanked = { kind: BuildingKind; water?: number; steam?: number; liquid?: number; amount?: number; sealed?: number }

// Whether a building is shut to everything that would move liquid in or out (a sealed barrel).
export function isShut(entity: Tanked): boolean {
  return (entity.sealed ?? 0) !== 0
}

// How many buckets are in a tank (a well's: as many as are wanted).
export function tankAmount(entity: Tanked, one: Tank): number {
  return one.field ? (entity[one.field] ?? 0) : Number.POSITIVE_INFINITY
}

// The liquid in a tank now (LIQUID_NONE for an empty one that keeps any).
export function tankLiquid(entity: Tanked, one: Tank): number {
  if (one.liquid !== ANY_LIQUID) return one.liquid
  return tankAmount(entity, one) > 0 ? (entity.liquid ?? LIQUID_NONE) : LIQUID_NONE
}

// Whether a tank has room for a bucket of a liquid: its own, or (one that keeps any) any a bucket holds, while it holds
// none or the same; and it is not shut.
export function tankTakes(entity: Tanked, one: Tank, liquid: number): boolean {
  if (isShut(entity) || !one.field || liquid === LIQUID_NONE) return false
  const amount = tankAmount(entity, one)
  if (amount >= one.holds) return false
  if (one.liquid !== ANY_LIQUID) return liquid === one.liquid
  return liquid !== LIQUID_STEAM && (amount === 0 || entity.liquid === liquid)
}

// `delta` buckets (1 in, -1 out) of a liquid into or out of a tank, kept within what it holds; one that keeps any
// liquid holds that one, or none once it is empty.
export function fillTank(entity: Tanked, one: Tank, liquid: number, delta: number): void {
  if (!one.field) return
  const amount = Math.max(0, Math.min(one.holds, tankAmount(entity, one) + delta))
  entity[one.field] = amount
  if (one.liquid === ANY_LIQUID) entity.liquid = amount === 0 ? LIQUID_NONE : liquid
}

// ---- pipes

// Whether a building has room for a bucket of a liquid piped into it.
export function pipeTakes(entity: Tanked, liquid: number): boolean {
  return tanksOf(entity.kind).some((one) => one.pipeIn && tankTakes(entity, one, liquid))
}

// The liquid a building has a bucket of to give a pipe (LIQUID_NONE for none). A well's water is the server's to give,
// at its own pace.
export function pipeGives(entity: Tanked): number {
  if (isShut(entity)) return LIQUID_NONE
  const from = tanksOf(entity.kind).find((one) => one.pipeOut && one.field && tankAmount(entity, one) > 0)
  return from ? tankLiquid(entity, from) : LIQUID_NONE
}

// A bucket (`delta` of them: 1 in, -1 out) of a liquid piped into or out of a building: what the server's network did in
// phase B, done the same on every page (see `pipe` in protocol.ts). Only ever into a tank pipes fill, or out of one they
// drain; anything else is left as it is.
export function pipeFlow(entity: Tanked, liquid: number, delta: number): void {
  const tanks = tanksOf(entity.kind)
  const one =
    delta > 0
      ? tanks.find((candidate) => candidate.pipeIn && (candidate.liquid === liquid || candidate.liquid === ANY_LIQUID))
      : tanks.find((candidate) => candidate.pipeOut && tankLiquid(entity, candidate) === liquid)
  if (one) fillTank(entity, one, liquid, delta)
}

// ---- buckets in the hand

// The tank a bucket of a liquid poured into a building goes into, or why it cannot: nothing is poured into it
// (`cannotApply`: a well); it is sealed; it takes no such liquid (`wrongLiquid`); it holds another (`otherLiquid`); or it
// has no room (`tankFull`).
export function pourInto(entity: Tanked, liquid: number): Tank | 'cannotApply' | 'sealed' | 'wrongLiquid' | 'otherLiquid' | 'tankFull' {
  const tanks = tanksOf(entity.kind).filter((one) => one.pourIn)
  if (tanks.length === 0) return 'cannotApply'
  if (isShut(entity)) return 'sealed'
  const into = tanks.find((one) => tankTakes(entity, one, liquid))
  if (into) return into
  const kept = tanks.filter((one) => one.liquid === liquid || (one.liquid === ANY_LIQUID && liquid !== LIQUID_STEAM))
  if (kept.length === 0) return 'wrongLiquid'
  return kept.some((one) => one.liquid === ANY_LIQUID && tankAmount(entity, one) > 0 && entity.liquid !== liquid) ? 'otherLiquid' : 'tankFull'
}

// The tank an empty bucket is filled from, or why there is none: nothing is drawn from it (`cannotApply`: a boiler), it
// is sealed, or there is nothing in it.
export function drawFrom(entity: Tanked): Tank | 'cannotApply' | 'sealed' | 'tankEmpty' {
  const tanks = tanksOf(entity.kind).filter((one) => one.drawOut)
  if (tanks.length === 0) return 'cannotApply'
  if (isShut(entity)) return 'sealed'
  return tanks.find((one) => tankAmount(entity, one) > 0) ?? 'tankEmpty'
}
