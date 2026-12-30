import { SUB, TPS } from '../core/constants.ts'
import { smooth } from '../core/noise.ts'
import { SAILING } from '../world/sailing-data.ts'
import type { Wind } from '../world/wind.ts'

// How a sailboat sails (see SAILING for the numbers, and wind.ts for the wind). The server moves it (see the room's
// boats.ts); the page works out how its sail fills and how far it leans from the same rules.
//
// Three things on it are set by hand, each staying as it was left (see SAIL_PARTS): the tiller, which turns the rudder;
// the halyard, which pulls the sail up the mast; and the boom, which is let out or hauled in. Nothing is set for the
// crew. The wind blows the boom out to its own side, as far as it has been let out, and the sail pulls by how it lies
// to the wind: let out too far it only flaps, hauled in too far it stalls, dragging the boat over sideways rather than
// ahead, and it pulls its best in between, just in from where it starts to flap. So every change of course, and every
// change of the wind, wants the boom set again.
//
// Everything goes by the wind the boat feels: the wind less its own speed through it, so the faster it goes the more
// that wind comes from ahead. The keel holds against most of the sideways press, which leans the boat over instead: the
// further it leans, the more wind spills out of its sail and the harder it pulls round into the wind, which the rudder
// has to hold against. In a hard wind, close to it, less sail goes faster than all of it. Nearer than `noGo` to straight into the wind no sail
// draws: to get anywhere up there, a boat goes back and forth across it, turned through the wind by the way it still has
// on. The rudder turns it as fast as the water goes by it, and not at all when it lies still, which is what an oar is for.

// What is set by hand on a sailboat: the tiller to where it turns the rudder (see `Sailing.rudder`), the boom to how far
// round from straight astern it may go (radians, out over the boat's right side when over 0), the halyard to how much of
// the sail it pulls up (0 to 1).
export const SAIL_PARTS = ['tiller', 'boom', 'halyard'] as const
export type SailPart = (typeof SAIL_PARTS)[number]

export type Sailing = {
  // How much sail the halyard is set to, and how much is up as it goes up and down (0 to 1).
  sail: number
  set: number
  // How far out the boom may go (radians), and where it is: how far round from straight astern, out over the boat's right
  // side when over 0.
  sheet: number
  boom: number
  // Where the tiller is set to turn the rudder to, and where the rudder is: from hard over one way (-1) to the other (1:
  // turning the boat to its right).
  tiller: number
  rudder: number
}

export const NEW_SAILING: Readonly<Sailing> = { sail: 0, set: 0, sheet: 0, boom: 0, tiller: 0, rudder: 0 }

// A boat on the move: which way it points (radians), how fast it goes (units a tick) and turns (radians a tick).
export type BoatMotion = { angle: number; vx: number; vy: number; spin: number }

// Units a tick to tiles a second.
export const TILES_A_SECOND = TPS / SUB

// The furthest out the boom goes (radians), and how far round behind the sail the wind can come before it swings over.
export const BOOM_MOST = (85 * Math.PI) / 180
const LEE = (12 * Math.PI) / 180
// How hard the wind presses on the sail (as a share of its power), by how far across the wind it lies (radians): from
// nothing, flapping, up to its best at BEST_AT; hauled in past that it stalls, worst at STALL_AT; and lying flat across
// the wind, blown along before it, it is pushed well again.
const BEST_AT = (20 * Math.PI) / 180
const STALL_AT = (42 * Math.PI) / 180
const PRESS_BEST = 1.4
const PRESS_STALLED = 0.8
const PRESS_FLAT = 1.15
// Clear of `noGo` by this much (radians), the sail draws in full.
const DRAWING = (14 * Math.PI) / 180
// How much of the sail's drive is spilled with the boat leaning right over.
const SPILLED = 0.75
// How steeply the water piles up as the boat nears its top speed: how hard (tiles a second, a second) at it, and the
// power of the speed it goes by.
const WAVE = 2.4
const WAVE_POWER = 5
// How much of its turning the water leaves it after a second is e to the minus this.
const TURN_DRAG = 1.9

const clamp = (value: number, most: number): number => Math.max(-most, Math.min(most, value))
const towards = (from: number, to: number, most: number): number => from + clamp(to - from, most)

// How far round from straight into the wind a boat points (radians, 0 to π; 0 straight into it).
export function offTheWind(angle: number, wind: Wind): number {
  return Math.abs(turnBetween(wind.angle + Math.PI, angle))
}

// The turn from one way to another, the short way round (radians, -π to π).
export function turnBetween(from: number, to: number): number {
  const turn = (to - from) % (Math.PI * 2)
  return turn > Math.PI ? turn - Math.PI * 2 : turn < -Math.PI ? turn + Math.PI * 2 : turn
}

function pressOn(across: number): number {
  if (across < BEST_AT) return PRESS_BEST * (across / BEST_AT)
  if (across < STALL_AT) return PRESS_BEST + (PRESS_STALLED - PRESS_BEST) * smooth((across - BEST_AT) / (STALL_AT - BEST_AT))
  return PRESS_STALLED + ((PRESS_FLAT - PRESS_STALLED) * (Math.min(across, Math.PI / 2) - STALL_AT)) / (Math.PI / 2 - STALL_AT)
}

// What the wind does to a boat's sail:
// - `ahead`, `aside`: how hard it drives the boat ahead and presses it over to its right (tiles a second, a second).
// - `heel`: how far over that leans it, to its right (-1 to 1: right over).
// - `full`: how full the sail is (0 hanging slack, 1 pulling its best), and `flapping`, how much it flaps (0 to 1).
// - `stream`: which way the wind the boat feels streams past the mast, as the boom's place is measured (a pennant flies
//   that way, and a boom let right out).
export type SailForces = { ahead: number; aside: number; heel: number; full: number; flapping: number; stream: number }
export function sailForces(boat: BoatMotion, sailing: Pick<Sailing, 'set' | 'boom'>, wind: Wind): SailForces {
  const cos = Math.cos(boat.angle)
  const sin = Math.sin(boat.angle)
  const wx = Math.cos(wind.angle) * wind.speed - boat.vx * TILES_A_SECOND
  const wy = Math.sin(wind.angle) * wind.speed - boat.vy * TILES_A_SECOND
  const stream = Math.atan2(-wx * sin + wy * cos, -(wx * cos + wy * sin))
  const lies = turnBetween(sailing.boom, stream)
  const across = Math.min(Math.PI / 2, Math.abs(lies))
  const drawing = smooth(Math.max(0, Math.min(1, (offTheWind(boat.angle, wind) - SAILING.sail.noGo) / DRAWING)))
  const press = pressOn(across) * drawing
  const force = SAILING.sail.power * sailing.set * (wx * wx + wy * wy) * press * Math.sign(lies)
  const aside = force * Math.cos(sailing.boom)
  const heel = clamp(aside / SAILING.hull.leansAt, 1)
  return {
    ahead: force * Math.sin(sailing.boom) * (1 - SPILLED * heel * heel),
    aside,
    heel,
    full: press / PRESS_BEST,
    flapping: 1 - drawing * Math.min(1, across / BEST_AT),
    stream,
  }
}

// Sets one of the parts set by hand (see SAIL_PARTS): it goes there as fast as a hand can work it (see `sailTick`). With
// no sail up, nothing but the hand on it says which side the boom goes to.
export function setSail(sailing: Sailing, part: SailPart, to: number): void {
  if (part === 'tiller') sailing.tiller = clamp(to, 1)
  else if (part === 'halyard') sailing.sail = Math.max(0, Math.min(1, to))
  else {
    sailing.sheet = Math.min(BOOM_MOST, Math.abs(to))
    if (sailing.set === 0) sailing.boom = Math.sign(to) * Math.abs(sailing.boom) || Math.sign(to) * 0.001
  }
}

// A tick of the boat under its sail and rudder (it is moved on by the room, which stops it against the shore).
export function sailTick(boat: BoatMotion, sailing: Sailing, wind: Wind): void {
  const { sail, hull, rudder } = SAILING
  const second = 1 / TPS
  sailing.set = towards(sailing.set, sailing.sail, 1 / sail.raiseTicks)
  sailing.rudder = towards(sailing.rudder, sailing.tiller, 1 / rudder.swingTicks)
  const forces = sailForces(boat, sailing, wind)
  // The boom: out to the side the wind blows to, to where the sail would only stream along it, or as far as it is let go.
  // (Straight before the wind it stays on the side it is on, until the wind is well round behind it.) Hauled in, it comes
  // as fast as the crew can haul; blown about, as fast as the wind throws it. With no sail up, it lies where it is let to.
  const { stream } = forces
  const stays = sailing.set === 0 || (Math.abs(stream) > Math.PI - LEE && sailing.boom !== 0)
  const side = Math.sign(stays ? sailing.boom : stream)
  const wanted = side * Math.min(sailing.sheet, sailing.set === 0 ? BOOM_MOST : Math.abs(stream))
  const hauled = sailing.set === 0 || (Math.sign(sailing.boom) === side && Math.abs(sailing.boom) > sailing.sheet)
  sailing.boom = towards(sailing.boom, wanted, (hauled ? sail.haul : sail.swing) * second)

  const cos = Math.cos(boat.angle)
  const sin = Math.sin(boat.angle)
  let ahead = (boat.vx * cos + boat.vy * sin) * TILES_A_SECOND
  let aside = (-boat.vx * sin + boat.vy * cos) * TILES_A_SECOND
  // The sail's drive, and the water against it: a little always, and more and more as it nears its top speed.
  const slowed = hull.drag * Math.abs(ahead) + WAVE * Math.pow(Math.abs(ahead) / hull.topSpeed, WAVE_POWER)
  ahead += forces.ahead * second
  ahead -= Math.sign(ahead) * Math.min(Math.abs(ahead), slowed * second)
  aside = (aside + forces.aside * second) * Math.exp(-hull.keel * second)
  boat.vx = (ahead * cos - aside * sin) / TILES_A_SECOND
  boat.vy = (ahead * sin + aside * cos) / TILES_A_SECOND
  // The rudder turns it as fast as the water goes by (the other way, going astern), only a little near its middle, so a
  // course can be held with it; and leaning over, the boat comes round into the wind, away from the side it leans to.
  const turn = sailing.rudder * Math.abs(sailing.rudder) * clamp(ahead / rudder.tightestTurn, rudder.fastestTurn) - forces.heel * hull.roundsUp
  boat.spin = (boat.spin + turn * TURN_DRAG * second * second) * Math.exp(-TURN_DRAG * second)
}
