import movementData from '../../../../data/player/movement.json' with { type: 'json' }
import { failIn, fieldsOf, numberField, onlyFields, speedField, ticksField } from './data-check.ts'
import { TPS } from './constants.ts'

// How fast a player goes, from data/player/movement.json (where to tweak it):
// - `walk`: how fast they walk, in tiles a second.
// - `momentum`: how they get going and come to a stop. `start`: how long it takes from standing to a walk (or to turn);
//   `stop`: from a walk to standing, once the keys are let go; `glide`: how long until a glide through a weapon's attack,
//   which they stand still for but for that, has all but faded (all seconds; 0 is at once); `carry`: how fast (tiles a second)
//   an attack made on the move sends them on the way they were going, to glide to a stop from.
// - `attacking`: for `seconds` after an attack's hit they go at `pace` percent of a walk; `charging`: while the attack
//   button is held down for a charged attack, at that `pace` percent of a walk.
//
// A speed here is units a tick, along the way the keys point: going diagonally, it is shared between the two axes (each
// gets it over the square root of two, rounded to whole units, as everything in the simulation moves by: see
// `walkSpeed` in movement.ts).

const fail = failIn('data/player/movement.json')
const raw = fieldsOf(movementData, 'it', fail)
onlyFields(raw, ['walk', 'momentum', 'attacking', 'charging'], fail)
const momentum = fieldsOf(raw.momentum, '"momentum"', fail)
onlyFields(momentum, ['start', 'stop', 'glide', 'carry'], fail, '"momentum": ')
const attacking = fieldsOf(raw.attacking, '"attacking"', fail)
onlyFields(attacking, ['pace', 'seconds'], fail, '"attacking": ')
const charging = fieldsOf(raw.charging, '"charging"', fail)
onlyFields(charging, ['pace'], fail, '"charging": ')

export const WALK_SPEED = speedField(raw, 'walk', fail)

// How a player's speed changes (see `momentum` in movement.ts), which is kept finer than whole units: in this many
// parts of a unit a tick. How much it can change by in a tick, getting going (or turning) and stopping; and how much of
// it a tick of gliding through an attack leaves (down to a tenth in `glide`).
export const SPEED_PARTS = 16
const changeIn = (field: string): number => {
  const seconds = numberField(momentum, field, fail)
  return seconds > 0 ? Math.max(1, Math.round((WALK_SPEED * SPEED_PARTS) / (seconds * TPS))) : Number.POSITIVE_INFINITY
}
export const STARTING = changeIn('start')
export const STOPPING = changeIn('stop')
const glide = numberField(momentum, 'glide', fail)
export const GLIDE_KEEPS = glide > 0 ? Math.round(Math.pow(0.1, 1 / (glide * TPS)) * 256) / 256 : 0
export const CARRY_SPEED = speedField(momentum, 'carry', fail)

export const ATTACK_SPEED_PERCENT = numberField(attacking, 'pace', fail)
export const ATTACK_SLOW_TICKS = ticksField(attacking, 'seconds', fail)
export const CHARGE_SPEED_PERCENT = numberField(charging, 'pace', fail)
