import { tiledChance } from '@factory/shared'
import { packed, rgb } from './ground-textures.ts'
import { painting, type Painting } from './painted.ts'

// Pictures of a fire's flames (a campfire's, a torch's), shown one after another (see `flameMesh` in painted.ts).

export const FLAMES = 5
// A tongue of flame: where it stands across the picture, how wide and how high it is, and how far its tip leans (pixels).
export type Tongue = { x: number; wide: number; high: number; lean: number }

// FLAMES pictures side by side, each `wide` by `high` pixels: tongues licking up (`tongues`: how they are at a beat,
// radians), red at their edges, yellow at the heart, with a spark flying off the top.
export function flamePictures(wide: number, high: number, salt: number, tongues: (beat: number) => readonly Tongue[]): Painting {
  const [core, yellow, orange, red] = [0xfff2b8, 0xffd04e, 0xfb8c24, 0xd8401c].map((hex) => packed(rgb(hex)))
  return painting(wide * FLAMES, high, (on) => {
    for (let frame = 0; frame < FLAMES; frame++) {
      const now = tongues((frame / FLAMES) * Math.PI * 2)
      for (let y = 0; y < high; y++) {
        const up = high - 1 - y
        for (let x = 0; x < wide; x++) {
          let heat = -1
          for (const tongue of now) {
            const t = up / tongue.high
            if (t >= 1) continue
            const half = tongue.wide * Math.pow(1 - t, 0.75) * (0.8 + 0.5 * Math.sin(t * Math.PI))
            heat = Math.max(heat, (1 - Math.abs(x - tongue.x - tongue.lean * t * t) / Math.max(0.4, half)) * (1.15 - t * 0.75))
          }
          if (heat < 0.02) continue
          on.set(frame * wide + x, y, heat > 0.72 ? core : heat > 0.5 ? yellow : heat > 0.24 ? orange : red)
        }
      }
      const [sx, sy] = [3 + Math.floor(tiledChance(frame, 1, salt) * (wide - 5)), Math.floor(tiledChance(frame, 2, salt) * 4)]
      on.set(frame * wide + sx, sy, frame % 2 ? orange : yellow)
    }
  })
}
