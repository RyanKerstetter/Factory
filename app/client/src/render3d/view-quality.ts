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

// The sun's shadow map is at most SHADOW_MOST pixels each way, with high shadows, and keeps shadowTexels of its pixels
// to a tile, so they are as sharp however much is in view (see fitShadows in three-view.ts). Low shadows keep half as
// many (softer, and a quarter of the cost), in a map half as big at most; off, none.
export const SHADOW_MOST = 2048
const HIGH_TEXELS = SHADOW_MOST / 56

export function shadowTexels(quality: ShadowQuality): number {
  return quality === 'high' ? HIGH_TEXELS : quality === 'low' ? HIGH_TEXELS / 2 : 0
}

// How much of the snow is shown (its haze over the view, and the flakes falling), as a share of all of it.
export function weatherAmount(weather: WeatherEffects): number {
  return weather === 'full' ? 1 : weather === 'reduced' ? 0.4 : 0
}

// The most pixels each way the shadow map has, at a quality (none when off).
export function shadowMost(quality: ShadowQuality): number {
  return quality === 'high' ? SHADOW_MOST : quality === 'low' ? SHADOW_MOST / 2 : 0
}
