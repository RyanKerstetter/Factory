import { LEAD_LENGTH, ROPE_FRICTION, ROPE_MAX_SPEED, ROPE_MIN_MASS, ROPE_PULL, SUB } from '../core/constants.ts'
import type { AnimalAct, MobInfo } from './mobs.ts'

// What the animals are (see mobs.ts for how each is read from its file in data/mobs, and what is in it): their hunting,
// what the pages are told of each, and the ropes they are led on. Animals are not part of the factory's simulation:
// they wander across chunk edges, so the server runs them (app/room/src/creatures/animals/animals.ts) and sends where they are with
// the players, and what they are (kind, sex, stats, hunger) on the log whenever it changes.

export type Sex = 'm' | 'f'
export type StatDef = { key: string; label: string; base: number; spread: number; min: number; max: number }
// An animal's hunger points (HUNGER_MAX is starving).
export const HUNGER_MAX = 1000
export type Temper = 'calm' | 'skittish' | 'hostile'
// A hostile animal's hunting, in units and ticks.
export type Hunt = {
  aggroRadius: number
  packRadius: number
  pace: number
  // Ticks: how long it draws back before each bite (0: none). A hit while it does stops the bite (see the server's
  // animals.ts).
  windup: number
  damage: number
  reach: number
  cooldown: number
  flank: boolean
  territory: number
  // Ticks: hit, it backs off (out to the flanking ring round its prey) and does not bite again for this long.
  recoil: number
  roll?: Roll
}
// A herd's bulls standing up for it (see `guard` in mobs.ts): units and ticks.
export type Guard = {
  radius: number
  pace: number
  fast: number
  slowPace: number
  leash: number
  damage: number
  reach: number
  windup: number
  cooldown: number
}
// A roller's roll, now and then in place of a bite (see `roll` in mobs.ts): units, ticks, and units a tick.
export type Roll = { chaseMin: number; chaseMax: number; windup: number; past: number; distance: number; speed: number; width: number; damage: number }

// What a page is told about an animal (see MobInfo): all of an animal's own.
export type AnimalInfo = MobInfo & Required<Pick<MobInfo, 'sex' | 'stats' | 'growth' | 'hunger' | 'fed' | 'leader' | 'milk' | 'doing'>> & { act?: AnimalAct }

// Tying to a fence (an animal or a raft, on a rope: see the room's commands.ts): the rope goes from the fence's post
// (`fencePost`, units: the middle of its tile), and can only be tied to something within TIE_REACH of it. Tied, it is
// pulled in to the post as if led there (see `ropeForce`), and the fence does not give.
export const TIE_REACH = 5 * SUB
export function fencePost(fence: { x: number; y: number }): { x: number; y: number } {
  return { x: fence.x * SUB + SUB / 2, y: fence.y * SUB + SUB / 2 }
}

// How hard a rope from `from` to `to` pulls `from` towards `to` (what pulls `to` back is the same the other way):
// ROPE_PULL for each unit it is stretched past LEAD_LENGTH, nothing while it is slack (see LEAD_LENGTH in constants.ts).
export function ropeForce(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number } {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  if (distance <= LEAD_LENGTH) return { x: 0, y: 0 }
  const pull = ((distance - LEAD_LENGTH) * ROPE_PULL) / distance
  return { x: dx * pull, y: dy * pull }
}

// How fast something on a rope goes on it a tick later (units a tick, besides its own walking): its rope speed
// (`velocity`), sped up by the rope's pull (`force`) over its weight (`mass`, at least ROPE_MIN_MASS), less
// ROPE_FRICTION of it, and at most ROPE_MAX_SPEED.
export function ropeStep(velocity: { x: number; y: number }, force: { x: number; y: number }, mass: number): { x: number; y: number } {
  const weight = Math.max(mass, ROPE_MIN_MASS)
  let x = (velocity.x + force.x / weight) * (1 - ROPE_FRICTION)
  let y = (velocity.y + force.y / weight) * (1 - ROPE_FRICTION)
  const speed = Math.hypot(x, y)
  if (speed < 0.05) return { x: 0, y: 0 }
  if (speed > ROPE_MAX_SPEED) {
    x *= ROPE_MAX_SPEED / speed
    y *= ROPE_MAX_SPEED / speed
  }
  return { x, y }
}

// Moves something at `at` on by its rope speed (`move`: how it moves, stopping against what is in its way). Gives
// where it got to, and its rope speed after: none along a way it was stopped (so it does not shoot off once free).
export function ropeMove(
  at: { x: number; y: number },
  speed: { x: number; y: number },
  move: (dx: number, dy: number) => { x: number; y: number },
): { position: { x: number; y: number }; speed: { x: number; y: number } } {
  const dx = Math.round(speed.x)
  const dy = Math.round(speed.y)
  if (dx === 0 && dy === 0) return { position: { x: at.x, y: at.y }, speed }
  const moved = move(dx, dy)
  return { position: moved, speed: { x: moved.x - at.x === dx ? speed.x : 0, y: moved.y - at.y === dy ? speed.y : 0 } }
}
