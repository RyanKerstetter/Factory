import type { ShadowQuality, WeatherEffects } from '../settings.ts'

// How the Graphics settings set the 3D view's quality (see three-view.ts): how many pixels it draws, how often, and how
// sharp the sun's shadows are.

// The most pixels the 3D view draws to a CSS pixel, however sharp the screen (more would cost much and show little).
const MOST_PIXEL_RATIO = 2

// How many pixels the 3D view draws to a CSS pixel: the screen's own (a screen that says nothing has 1), at most
// MOST_PIXEL_RATIO, times the render resolution (a share: 0.5 is half as many each way).
export function pixelRatioFor(resolution: number, devicePixelRatio: number): number {
  return Math.min(MOST_PIXEL_RATIO, devicePixelRatio || 1) * resolution
}

// Whether a frame is drawn now (ms), the last having been drawn at `last`, at most `limit` frames a second (0: no
// limit). A screen's frames come a little early or late, so one that comes within a millisecond of its time counts.
export function frameDue(now: number, last: number, limit: number): boolean {
  return limit <= 0 || now - last >= 1000 / limit - 1
}

// How many pixels the sun's shadow map has to a tile (see sun-shadows.ts), with a tile drawn `pixels` across: half as
// many again, with high shadows; half that with low ones (their corners a little rounder, for a quarter of the cost).
export function shadowTexels(quality: ShadowQuality, pixels: number): number {
  return quality === 'high' ? pixels * 1.5 : quality === 'low' ? pixels * 0.75 : 0
}

// How much of the snow is shown (its haze over the view, and the flakes falling), as a share of all of it.
export function weatherAmount(weather: WeatherEffects): number {
  return weather === 'full' ? 1 : weather === 'reduced' ? 0.4 : 0
}

// The most pixels each way the shadow map has, at a quality (none when off).
export function shadowMost(quality: ShadowQuality): number {
  return quality === 'high' ? 3072 : quality === 'low' ? 1536 : 0
}
