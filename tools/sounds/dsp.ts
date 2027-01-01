// What the sounds are made of (see make.ts): waves worked out sample by sample, with nothing hurrying them, so a sound can
// be made the way the real one comes about. A knock is a push on a body that rings at its own notes (`ring`); a creak
// is one thin, unsteady note through a board (`creak`); water is a rush with small bubbles in it (`bubbles`); a crunch is a
// crowd of tiny snaps (`grains`); a cry is a throat shaped by a mouth (`voice`).
//
// Everything random comes from the Rand a recipe is handed, so a sound made again comes out the same.

export const RATE = 44_100

export type Wave = Float32Array<ArrayBuffer>
// Something that changes over a sound, by the time into it (seconds).
export type Curve = (t: number) => number
type Setting = number | Curve

const curve = (setting: Setting): Curve => (typeof setting === 'number' ? () => setting : setting)
const samples = (seconds: number): number => Math.max(1, Math.round(seconds * RATE))

// ---- chance

export class Rand {
  private state: number

  constructor(seed: string) {
    let hash = 2_166_136_261
    for (const letter of seed) hash = Math.imul(hash ^ letter.charCodeAt(0), 16_777_619)
    this.state = hash >>> 0
  }

  // 0 to 1.
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }

  range(from: number, to: number): number {
    return from + (to - from) * this.next()
  }

  // `value`, up to `amount` of it either way.
  vary(value: number, amount = 0.1): number {
    return value * (1 + (this.next() * 2 - 1) * amount)
  }

  count(from: number, to: number): number {
    return Math.floor(this.range(from, to + 1))
  }
}

// ---- how a sound changes over time

// Straight from one point to the next: [seconds, level] each, held before the first and after the last.
export function line(...points: Array<readonly [number, number]>): Curve {
  return (t) => {
    const next = points.findIndex(([at]) => at > t)
    if (next === 0) return points[0][1]
    if (next === -1) return points[points.length - 1][1]
    const [at0, from] = points[next - 1]
    const [at1, to] = points[next]
    return from + ((to - from) * (t - at0)) / (at1 - at0)
  }
}

// Up over `attack` seconds, then dying away: a thousandth left (60 dB down) `fall` seconds after.
export function strike(attack: number, fall: number): Curve {
  return (t) => (t < attack ? t / attack : 10 ** ((-3 * (t - attack)) / fall))
}

// A smooth hump over `length` seconds, highest at `peak` (0 to 1 of the way).
export function hump(length: number, peak = 0.5, sharpness = 2): Curve {
  return (t) => {
    const along = t / length
    if (along <= 0 || along >= 1) return 0
    const side = along < peak ? along / peak : (1 - along) / (1 - peak)
    return Math.sin((side * Math.PI) / 2) ** sharpness
  }
}

// ---- waves put together

export const silence = (seconds: number): Wave => new Float32Array(samples(seconds))

// Waves laid over each other, each from its own moment (seconds) and at its own level.
export function mix(...parts: Array<readonly [wave: Wave, at?: number, level?: number]>): Wave {
  const out = new Float32Array(Math.max(...parts.map(([wave, at = 0]) => Math.round(at * RATE) + wave.length)))
  for (const [wave, at = 0, level = 1] of parts) {
    const from = Math.round(at * RATE)
    for (let i = 0; i < wave.length; i++) out[from + i] += wave[i] * level
  }
  return out
}

export function shape(wave: Wave, level: Setting): Wave {
  const at = curve(level)
  return wave.map((value, i) => value * at(i / RATE))
}

// Every sample as loud as the loudest is `level` (so parts can be mixed by how loud each should be).
export function peak(wave: Wave, level = 1): Wave {
  let most = 1e-9
  for (const value of wave) most = Math.max(most, Math.abs(value))
  return wave.map((value) => (value * level) / most)
}

// Pushed into a soft ceiling: warmer and thicker the harder it is driven.
export const drive = (wave: Wave, amount: number): Wave => wave.map((value) => Math.tanh(value * amount) / Math.tanh(amount))

// ---- noise

export function hiss(r: Rand, seconds: number): Wave {
  return silence(seconds).map(() => r.next() * 2 - 1)
}

// Noise with as much low as high to the ear: air and water, where plain noise is all hiss.
export function rush(r: Rand, seconds: number): Wave {
  let [a, b, c] = [0, 0, 0]
  return silence(seconds).map(() => {
    const white = r.next() * 2 - 1
    a = 0.99765 * a + white * 0.099046
    b = 0.963 * b + white * 0.2965164
    c = 0.57 * c + white * 1.0526913
    return (a + b + c + white * 0.1848) * 0.22
  })
}

// ---- filters

export type Pass = 'low' | 'high' | 'band'

// A filter whose pitch can move as it goes (`q`: how narrow; a band is as loud at its middle whatever its `q`).
export function filter(wave: Wave, pass: Pass, pitch: Setting, q: number = Math.SQRT1_2): Wave {
  const at = curve(pitch)
  const out = new Float32Array(wave.length)
  let [s1, s2, g] = [0, 0, 0]
  for (let i = 0; i < wave.length; i++) {
    // (The pitch looked up every few samples: it never moves fast enough to hear the steps.)
    if (i % 16 === 0) g = Math.tan((Math.PI * Math.min(RATE * 0.45, Math.max(10, at(i / RATE)))) / RATE)
    const high = (wave[i] - (1 / q + g) * s1 - s2) / (1 + g / q + g * g)
    const band = g * high + s1
    const low = g * band + s2
    s1 = g * high + band
    s2 = g * band + low
    out[i] = pass === 'low' ? low : pass === 'high' ? high : band / q
  }
  return out
}

export const low = (wave: Wave, pitch: Setting, q?: number): Wave => filter(wave, 'low', pitch, q)
export const high = (wave: Wave, pitch: Setting, q?: number): Wave => filter(wave, 'high', pitch, q)
export const band = (wave: Wave, pitch: Setting, q = 1): Wave => filter(wave, 'band', pitch, q)

// ---- things that ring

// One of the notes a body rings at: its pitch (Hz), how loud, and how long it takes to die away (seconds, to 60 dB down).
export type Note = readonly [pitch: number, level: number, fall: number]

// A push on a body, `contact` seconds long: the softer what hits it, the longer the push, and the duller it rings.
export function push(contact: number, r?: Rand, grit = 0): Wave {
  const wave = silence(contact)
  let sum = 0
  for (let i = 0; i < wave.length; i++) {
    wave[i] = Math.sin((Math.PI * (i + 0.5)) / wave.length) * (1 + (r ? (r.next() * 2 - 1) * grit : 0))
    sum += wave[i]
  }
  return wave.map((value) => value / sum)
}

// A body ringing at its notes from what pushes it.
export function ring(pushed: Wave, notes: readonly Note[], seconds: number): Wave {
  const out = silence(seconds)
  for (const [pitch, level, fall] of notes) {
    if (pitch > RATE * 0.45) continue
    const turn = (2 * Math.PI * pitch) / RATE
    const keep = 10 ** (-3 / (fall * RATE))
    const [a1, a2, gain] = [2 * keep * Math.cos(turn), keep * keep, level * Math.sin(turn)]
    let [y1, y2] = [0, 0]
    for (let i = 0; i < out.length; i++) {
      const y = a1 * y1 - a2 * y2 + (i < pushed.length ? pushed[i] * gain : 0)
      y2 = y1
      y1 = y
      out[i] += y
    }
  }
  return out
}

// How things of each stuff ring: their notes over the lowest, how loud each is, how much sooner the high ones die away,
// and how long the lowest lasts (seconds). Wood is dull and short, metal bright and long, stone hard and very short,
// bone and clay between, glass high and clear.
const STUFFS = {
  wood: { over: [1, 1.58, 2.24, 2.92, 3.76, 4.9, 6.6], levels: [1, 0.7, 0.55, 0.36, 0.28, 0.16, 0.1], damp: 0.55, fall: 0.14 },
  metal: { over: [1, 1.51, 2.36, 2.76, 3.51, 4.4, 5.43, 6.72, 8.1], levels: [0.7, 0.9, 1, 0.6, 0.7, 0.5, 0.4, 0.3, 0.2], damp: 0.16, fall: 0.5 },
  stone: { over: [1, 1.34, 1.9, 2.55, 3.3, 4.2, 5.7], levels: [1, 0.9, 0.8, 0.7, 0.6, 0.4, 0.3], damp: 0.4, fall: 0.07 },
  bone: { over: [1, 2.1, 2.76, 4.3, 5.4], levels: [1, 0.6, 0.45, 0.3, 0.2], damp: 0.4, fall: 0.09 },
  clay: { over: [1, 1.44, 2.05, 2.9, 3.7, 5.1], levels: [1, 0.7, 0.8, 0.5, 0.35, 0.2], damp: 0.3, fall: 0.16 },
  glass: { over: [1, 2.32, 4.25, 6.63], levels: [1, 0.55, 0.3, 0.15], damp: 0.22, fall: 0.5 },
} as const
export type Stuff = keyof typeof STUFFS

// The notes of a thing of some stuff, its lowest at `pitch`, no two alike; `long` times as long as that stuff usually
// rings.
export function body(r: Rand, stuff: Stuff, pitch: number, long = 1): Note[] {
  const { over, levels, damp, fall } = STUFFS[stuff]
  return over.map((ratio, i) => [pitch * r.vary(ratio, i === 0 ? 0 : 0.05), r.vary(levels[i], 0.25), (fall * long) / (1 + damp * (ratio - 1))])
}

// A knock on such a thing: hit with something `hard` (0 a palm, 1 a hammer).
export function knock(r: Rand, stuff: Stuff, pitch: number, hard: number, long = 1): Wave {
  const notes = body(r, stuff, pitch, long)
  const seconds = Math.max(...notes.map(([, , fall]) => fall)) * 1.1 + 0.02
  const contact = 0.0035 * (1 - hard) ** 2 + 0.00012
  return peak(ring(push(contact, r, 0.3), notes, seconds))
}

// A dull, heavy thump: a low note sagging as it goes, with no ring to it.
export function thump(from: number, to: number, fall: number): Wave {
  let phase = 0
  const seconds = fall * 1.05
  return silence(seconds).map((_, i) => {
    const t = i / RATE
    phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / (fall * 0.12)))) / RATE
    return Math.sin(phase) * strike(0.003, fall)(t)
  })
}

// Wood or a dry hinge squeaking as it gives: one thin note and what is over it, never quite steady, through a board's own
// pitches. `pitch` stays above 200 or so: slower than that the ear takes it for a croak.
export function creak(r: Rand, seconds: number, pitch: Curve, level: Curve): Wave {
  const board = [560, 1150, 1900, 2900].map((hz) => r.vary(hz, 0.08))
  let [phase, drift] = [0, 0]
  return peak(
    silence(seconds).map((_, i) => {
      const t = i / RATE
      drift = drift * 0.9985 + (r.next() * 2 - 1) * 0.0015
      const hz = pitch(t) * (1 + drift * 0.9)
      phase += hz / RATE
      let sum = 0
      for (let k = 1; k * hz < 4500; k++) {
        const through = board.reduce((most, middle) => most + 1 / (1 + ((k * hz - middle) / 220) ** 2), 0.12)
        sum += (through / k ** 0.7) * Math.cos(2 * Math.PI * k * phase + k * k * 0.6)
      }
      return sum * level(t)
    }),
  )
}

// A plain note, sliding as it goes: a hum, a shimmer.
export function note(seconds: number, pitch: Curve, level: Curve): Wave {
  let phase = 0
  return silence(seconds).map((_, i) => {
    phase += (2 * Math.PI * pitch(i / RATE)) / RATE
    return Math.sin(phase) * level(i / RATE)
  })
}

// ---- crowds of small things

// A crowd of tiny snaps, each a few thousandths of a second of noise at a pitch between `from` and `to`: `rate` a second at
// `level`. Grass, twigs, snow, gravel and embers are all this, by how many, how high and how long each is (`size`).
export function grains(r: Rand, seconds: number, rate: Curve, level: Curve, from: number, to: number, size = 0.004, q = 2.5): Wave {
  const out = silence(seconds + size * 3)
  for (let t = 0; t < seconds;) {
    const loud = level(t) * r.next() ** 2
    if (loud > 0.001) {
      const length = r.range(0.5, 1.6) * size
      const snap = shape(band(hiss(r, length * 1.5), from * (to / from) ** r.next(), q), strike(0.0004, length))
      const at = Math.floor(t * RATE)
      for (let i = 0; i < snap.length && at + i < out.length; i++) out[at + i] += snap[i] * loud
    }
    t += -Math.log(1 - r.next() * 0.999) / Math.max(1, rate(t))
  }
  return out
}

// One bubble closing under water: a small round note, rising as it nears the top (`rise`), lower and longer the bigger
// it is.
export function bubble(pitch: number, rise = 0.6): Wave {
  const radius = 3 / pitch
  const damp = 0.13 / radius + 0.0072 * radius ** -1.5
  let phase = 0
  return silence(Math.min(0.35, 6 / damp)).map((_, i) => {
    const t = i / RATE
    phase += (2 * Math.PI * pitch * (1 + rise * damp * t * 0.25)) / RATE
    return Math.sin(phase) * Math.exp(-damp * t) * Math.min(1, t / 0.001)
  })
}

// Water moving: bubbles of every size between two pitches (more small ones than big, and the big ones louder).
export function bubbles(r: Rand, seconds: number, rate: Curve, level: Curve, from: number, to: number): Wave {
  const out = silence(seconds + 0.35)
  for (let t = 0; t < seconds;) {
    const along = r.next() ** 0.8
    const loud = level(t) * (1 - 0.75 * along) * r.range(0.3, 1)
    const one = bubble(from * (to / from) ** along, r.range(0.1, 1.2))
    const at = Math.floor(t * RATE)
    for (let i = 0; i < one.length && at + i < out.length; i++) out[at + i] += one[i] * loud
    t += -Math.log(1 - r.next() * 0.999) / Math.max(1, rate(t))
  }
  return out
}

// ---- voices

// What a mouth makes of a throat's note: the pitches it lets through, each how wide and how loud.
export type Mouth = ReadonlyArray<readonly [pitch: number, width: number, level: number]>

export type Cry = {
  seconds: number
  // The throat's note, and how loud it is.
  pitch: Curve
  level: Curve
  // The mouth's shape as it goes: from the first to the last, evenly, or as `along` says (0 to 1).
  mouths: readonly Mouth[]
  along?: Curve
  // How fast the high notes fall off (1 soft, 0.4 harsh), how much breath is in it (0 to 1), how rough it is (0 to 1:
  // a growl), and how unsteady its note is (0 to 1).
  soft?: number
  breath?: number
  rough?: number
  shaky?: number
}

export function voice(r: Rand, { seconds, pitch, level, mouths, along = (t) => t / seconds, soft = 0.8, breath = 0.15, rough = 0, shaky = 0.2 }: Cry): Wave {
  const out = silence(seconds)
  const STEP = 64
  // What comes out of the mouth of a note going in at `hz`, by how much of it is in step with it and how much a quarter
  // turn behind: each pitch the mouth lets through rings on a little, as a real one does, instead of only being louder.
  const through = (hz: number, at: number): readonly [number, number] => {
    const spot = Math.min(1, Math.max(0, at)) * (mouths.length - 1)
    const [a, b] = [mouths[Math.floor(spot)], mouths[Math.ceil(spot)]]
    const part = spot - Math.floor(spot)
    let [inStep, behind] = [0, 0]
    for (let i = 0; i < a.length; i++) {
      const [middle, width, loud] = [0, 1, 2].map((k) => a[i][k] + (b[i][k] - a[i][k]) * part)
      const off = (hz - middle) / (width / 2)
      const heard = ((i % 2 === 0 ? 1 : -1) * loud) / (1 + off * off)
      inStep += heard
      behind += heard * off
    }
    return [inStep, behind]
  }
  // The note's own wandering: slow drift and quick jitter.
  let [drift, jitter, phase, growl] = [0, 0, r.next(), r.next()]
  let before: Array<readonly [number, number]> = []
  let turn = 1
  let lastPhase = 0
  for (let from = 0; from < out.length; from += STEP) {
    const t = from / RATE
    drift = drift * 0.97 + (r.next() * 2 - 1) * 0.03
    jitter = jitter * 0.5 + (r.next() * 2 - 1) * 0.5
    const hz = Math.max(20, pitch(t) * (1 + shaky * (drift * 0.6 + jitter * 0.035)))
    const count = Math.min(90, Math.floor(11_000 / hz))
    const now = Array.from({ length: count }, (_, k) => {
      const [inStep, behind] = through(hz * (k + 1), along(t))
      return [inStep / (k + 1) ** soft, behind / (k + 1) ** soft] as const
    })
    const loud = level(t)
    for (let i = 0; i < STEP && from + i < out.length; i++) {
      phase += hz / RATE
      growl += (hz * 0.5) / RATE
      const whole = phase - Math.floor(phase)
      // (Each time round, a rough throat closes a little harder or softer than the last.)
      if (whole < lastPhase) turn = 1 - rough * r.next() * 0.8
      lastPhase = whole
      let sum = 0
      const part = i / STEP
      for (let k = 0; k < count; k++) {
        const [cos0, sin0] = before[k] ?? [0, 0]
        const [cos1, sin1] = now[k]
        const turned = 2 * Math.PI * (k + 1) * phase
        sum += (cos0 + (cos1 - cos0) * part) * Math.cos(turned) + (sin0 + (sin1 - sin0) * part) * Math.sin(turned)
      }
      out[from + i] = sum * loud * turn * (1 - rough * 0.35 * (0.5 + 0.5 * Math.cos(2 * Math.PI * growl)))
    }
    before = now
  }
  const sung = peak(out)
  if (breath === 0) return sung
  // The breath over it, through the same mouth.
  const air = hiss(r, seconds)
  const mouthAt = (t: number): Mouth => mouths[Math.min(mouths.length - 1, Math.max(0, Math.round(along(t) * (mouths.length - 1))))]
  const breaths = mouths[0].map((_, i) => band(air, (t) => mouthAt(t)[i][0] * 1.1, 2.2))
  const blown = peak(shape(mix(...breaths.map((wave, i) => [wave, 0, mouths[0][i][2]] as const)), level))
  return mix([sung, 0, 1 - breath * 0.6], [blown, 0, breath])
}

// ---- the place a sound is in

// A little of the room round a sound: `far` 0 to 1 how much of it, dying away in `fall` seconds, duller as it does.
export function room(r: Rand, wave: Wave, far: number, fall: number, bright = 4000): Wave {
  const out = silence(wave.length / RATE + fall)
  out.set(wave)
  const near = low(wave, bright)
  const later = low(near, bright * 0.45)
  const count = Math.round(fall * 1400)
  for (let k = 0; k < count; k++) {
    const t = 0.004 + (fall * (k + r.next())) / count
    const level = far * 0.12 * 10 ** ((-3 * t) / fall) * (r.next() < 0.5 ? -1 : 1)
    const from = Math.floor(t * RATE)
    const bounced = t < fall * 0.25 ? near : later
    for (let i = 0; i < bounced.length && from + i < out.length; i++) out[from + i] += bounced[i] * level
  }
  return out
}

// ---- finishing

// How loud a wave is to the ear, in dB: the loudest tenth of a second of it, with the deep notes the ear hardly hears
// counted less.
export function loudness(wave: Wave): number {
  const heard = high(high(wave, 120, 0.6), 60, 0.6)
  const size = samples(0.1)
  let sum = 0
  let most = 1e-12
  for (let i = 0; i < heard.length; i++) {
    sum += heard[i] ** 2 - (i >= size ? heard[i - size] ** 2 : 0)
    most = Math.max(most, sum / size)
  }
  return 10 * Math.log10(most)
}

// The loudest a sample may be: just under what a file can hold.
const CEILING = 0.89

// A wave ready to be a file: nothing below hearing, `level` dB loud (a sharp knock that would go over the ceiling is
// rounded off under it), its silent end cut off, and no click where it starts or stops.
export function finish(wave: Wave, level: number): Wave {
  const clean = high(wave, 28)
  let gain = 10 ** ((level - loudness(clean)) / 20)
  const limited = (): Wave => clean.map((value) => (Math.abs(value * gain) < CEILING * 0.6 ? value * gain : Math.sign(value) * soften(Math.abs(value * gain))))
  let out = limited()
  // (What the ceiling takes off is made up for, as far as it can be.)
  for (let i = 0; i < 4; i++) {
    gain *= 10 ** ((level - loudness(out)) / 40)
    out = limited()
  }
  let end = out.length
  while (end > 1 && Math.abs(out[end - 1]) < 0.0008) end--
  const last = Math.min(out.length, end + samples(0.005))
  const fade = Math.min(samples(0.02), last)
  return out.slice(0, last).map((value, i) => value * Math.min(1, (i + 1) / 20) * Math.min(1, (last - i) / fade))
}

// A wave that goes round and round with no seam: what runs past `seconds` is faded in under its start. As loud all
// through as `level` (dB).
export function looped(wave: Wave, seconds: number, level: number): Wave {
  const clean = high(wave, 28)
  const length = samples(seconds)
  const over = clean.length - length
  const out = clean.slice(0, length)
  for (let i = 0; i < over; i++) {
    const turn = ((i / over) * Math.PI) / 2
    out[i] = clean[i] * Math.sin(turn) + clean[length + i] * Math.cos(turn)
  }
  const heard = high(out, 120, 0.6)
  const gain = 10 ** (level / 20) / Math.sqrt(heard.reduce((sum, value) => sum + value * value, 0) / heard.length)
  return out.map((value) => Math.max(-CEILING, Math.min(CEILING, value * gain)))
}

const soften = (value: number): number => {
  const knee = CEILING * 0.6
  return knee + (CEILING - knee) * Math.tanh((value - knee) / (CEILING - knee))
}
