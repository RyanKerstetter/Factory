import { TPS } from '../core/constants.ts'

// Day and night. A full day is DAY_SECONDS (24 minutes), the last NIGHT_SECONDS of it (8 minutes) night. The day starts
// at sunrise (a time of 0, the morning) with the light at SUNRISE_LIGHT, which rises slowly to its fullest at noon
// (halfway through the day) and falls again as slowly to sunset; the light then fades on into the night over the first
// DUSK_SECONDS of it, and comes back over its last, to the sunrise. The server keeps the clock and tells every page
// (see the `room` message); a page works out the time from the server's tick. The host can turn day and night off (all
// day, then), and, for testing, set the time of day and make the clock run up to MAX_CLOCK_SPEED times as fast.
// Sleeping in a bed at night (any player, any bed) brings the morning.
export const DAY_SECONDS = 24 * 60
export const NIGHT_SECONDS = 8 * 60
export const DUSK_SECONDS = 60
export const MAX_CLOCK_SPEED = 100
// How much daylight there is at sunrise and at sunset (1 at noon).
export const SUNRISE_LIGHT = 0.35
export const DAY_TICKS = DAY_SECONDS * TPS
// When the night starts, in ticks into the day.
export const NIGHT_START = (DAY_SECONDS - NIGHT_SECONDS) * TPS
const DUSK_TICKS = DUSK_SECONDS * TPS

// The clock as the server sends it: `time` ticks into the day at the server's tick `at`, going on `speed` a tick.
export type Clock = { time: number; at: number; speed: number }

// The time of day at a tick (fractional ticks are fine), 0 (the morning) to DAY_TICKS.
export function timeOfDay(clock: Clock, tick: number): number {
  const time = (clock.time + (tick - clock.at) * clock.speed) % DAY_TICKS
  return time < 0 ? time + DAY_TICKS : time
}

// The clock from a tick on, with the time and speed it has then (or another time, or speed).
export function clockFrom(clock: Clock, tick: number, change: { time?: number; speed?: number } = {}): Clock {
  return { time: change.time ?? timeOfDay(clock, tick), at: tick, speed: change.speed ?? clock.speed }
}

export function isNight(time: number): boolean {
  return time >= NIGHT_START
}

// How much daylight there is at a time of day: SUNRISE_LIGHT at sunrise, rising to 1 at noon and falling back to
// SUNRISE_LIGHT at sunset (along a sine); then easing to 0 over dusk (the first DUSK_SECONDS of the night), 0 in the
// depth of the night, and back up over dawn (its last).
export function daylightAt(time: number): number {
  if (time < NIGHT_START) return SUNRISE_LIGHT + (1 - SUNRISE_LIGHT) * Math.sin((Math.PI * time) / NIGHT_START)
  const intoNight = time - NIGHT_START
  const left = DAY_TICKS - time
  const edge = Math.min(intoNight, left)
  if (edge >= DUSK_TICKS) return 0
  const t = 1 - edge / DUSK_TICKS
  return SUNRISE_LIGHT * t * t * (3 - 2 * t)
}

// Where the light comes from at a time of day, as a direction (x east, y up, z south), and how low it is (1 on the
// horizon's edge of its path, 0 at its highest): by day the sun, rising in the east, round through the south (behind
// the camera, so what faces it is lit) at noon, highest then, to the west at sunset; over dusk it stays where it set.
// By night the moon, from the west back round through the south to the east, lower, where the sun will rise (over
// dawn it is there), so the shadows never jump. Never right down on the horizon: the shadows would be too long.
export const SUN_HIGHEST = 62
export const SUN_LOWEST = 18
export const MOON_HIGHEST = 45
export function lightFromAt(time: number): { x: number; y: number; z: number; low: number } {
  const night = DAY_TICKS - NIGHT_START
  let along: number
  let highest: number
  if (time < NIGHT_START) {
    along = time / NIGHT_START
    highest = SUN_HIGHEST
  } else {
    // The moon, the other way: from the west (along 1) back to the east (along 0).
    const into = Math.min(Math.max(time - NIGHT_START - DUSK_TICKS, 0), night - 2 * DUSK_TICKS)
    along = 1 - into / (night - 2 * DUSK_TICKS)
    highest = MOON_HIGHEST
  }
  const up = Math.sin(Math.PI * along)
  const elevation = ((SUN_LOWEST + (highest - SUN_LOWEST) * up) * Math.PI) / 180
  const round = Math.PI * along
  return { x: Math.cos(elevation) * Math.cos(round), y: Math.sin(elevation), z: Math.cos(elevation) * Math.sin(round), low: 1 - up }
}
