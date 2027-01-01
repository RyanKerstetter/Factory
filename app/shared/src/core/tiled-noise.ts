import { smooth } from './noise.ts'
import { hashInts } from './rng.ts'

// Noise over a square of TILED pixels a side that meets itself at its edges, so it can be laid down side by side over
// the whole world: what the ground's textures and their ragged edges are drawn from, and what the shore wanders by (see
// shore.ts).
export const TILED = 256
const AREA = TILED * TILED

export const tiledChance = (x: number, y: number, salt: number): number => (hashInts(x, y, salt, 57) % 1009) / 1009

// Smooth noise, 0 to 1: `across` bumps along the square's width and `down` along its height.
export function tiledNoise(across: number, down: number, salt: number): Float32Array {
  const bumps = Float32Array.from({ length: across * down }, (_, i) => tiledChance(i % across, Math.floor(i / across), salt))
  const out = new Float32Array(AREA)
  // (Which bumps each column of pixels is between, and how far from the one to the other.)
  const from = Uint16Array.from({ length: TILED }, (_, x) => Math.floor((x * across) / TILED))
  const share = Float32Array.from({ length: TILED }, (_, x) => smooth((x * across) / TILED - from[x]))
  for (let y = 0; y < TILED; y++) {
    const y0 = Math.floor((y * down) / TILED)
    const sy = smooth((y * down) / TILED - y0)
    const upper = y0 * across
    const lower = ((y0 + 1) % down) * across
    for (let x = 0; x < TILED; x++) {
      const [a, b] = [from[x], (from[x] + 1) % across]
      const top = bumps[upper + a] + (bumps[upper + b] - bumps[upper + a]) * share[x]
      const bottom = bumps[lower + a] + (bumps[lower + b] - bumps[lower + a]) * share[x]
      out[y * TILED + x] = top + (bottom - top) * sy
    }
  }
  return out
}

// Layers of it added up, each by its share.
export function blendNoise(...layers: ReadonlyArray<readonly [share: number, layer: Float32Array]>): Float32Array {
  const out = new Float32Array(AREA)
  for (const [share, layer] of layers) for (let i = 0; i < AREA; i++) out[i] += share * layer[i]
  return out
}
