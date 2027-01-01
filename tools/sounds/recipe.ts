import { finish, looped, Rand, type Wave } from './dsp.ts'

// How one sound is made: how many files there are of it (one is picked at random each time it is played, so what is heard
// often has more), and the making of one of them (`take`, from 0), ready to be a file.
//
// What makes a sound sit well under everything else a player hears: one thing, or two, not a scene; short; and the more
// often it is heard, the quieter.
export type Recipe = { takes: number; loop?: true; make: (id: string, take: number) => Wave }

// `level`: how loud it comes out (dB: see `loudness` in dsp.ts).
export const sound = (level: number, takes: number, make: (r: Rand) => Wave): Recipe => ({
  takes,
  make: (id, take) => finish(make(new Rand(`${id} ${take}`)), level),
})

// A sound that goes on and on: `make` is asked for a little more than `seconds`, to fade its end into its start.
export const loop = (level: number, seconds: number, make: (r: Rand, seconds: number) => Wave): Recipe => ({
  takes: 1,
  loop: true,
  make: (id) => looped(make(new Rand(id), seconds + 0.8), seconds, level),
})
