import { smooth } from '../core/noise.ts'
import { hashInts } from '../core/rng.ts'
import { SAILING } from './sailing-data.ts'

// The wind over the sea: the same everywhere at once, worked out from the world's seed and the tick, so the server and
// every page have it without a word sent. It keeps turning and rising and falling (see `wind` in
// data/world/sailing.json), slowly enough to sail by. What feels it is a sailboat's sail (see sailing.ts), and what
// shows it is the sea.

// Which way it blows (towards, in radians, as a player's facing), and how hard (tiles a second).
export type Wind = { angle: number; speed: number }

export function windAt(seed: number, tick: number): Wind {
  const { least, most, turnTicks, changeTicks } = SAILING.wind
  return {
    angle: drift(seed, 1, tick / turnTicks) * Math.PI * 2,
    speed: least + (most - least) * drift(seed, 2, tick / changeTicks),
  }
}

// How strong a wind is among those that blow: 0 the lightest, 1 the hardest.
export function windStrength(speed: number): number {
  const { least, most } = SAILING.wind
  return most > least ? Math.max(0, Math.min(1, (speed - least) / (most - least))) : 1
}

// From one value to the next, 0 to 1, a value each whole step.
function drift(seed: number, salt: number, at: number): number {
  const step = Math.floor(at)
  const value = (n: number): number => hashInts(seed, 0x317d, salt, n) / 0x1_0000_0000
  return value(step) + (value(step + 1) - value(step)) * smooth(at - step)
}
