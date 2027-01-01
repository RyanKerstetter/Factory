// The attacks' sounds, made up on the spot with Web Audio each time they are played, never quite the same twice: air parted
// by a swing, a twang, a thud. (Everything else is played from files: see sounds.ts. A file for one of these is played in
// its place.)

export type LiveSound = (context: AudioContext, out: AudioNode, at: number, noise: AudioBuffer) => void

export const LIVE_SOUNDS = {
  // Attacks: a quick puff for a jab, a whoosh for a swing, a sharp hiss for a thrust, and a twang for a shot.
  'attack/jab': (context, out, at, noise) => {
    burst(context, out, noise, { at, length: 0.06, gain: 0.25, filter: 'bandpass', frequency: 1400 * vary(0.1), q: 1, attack: 0.005 })
  },
  'attack/swing': (context, out, at, noise) => {
    burst(context, out, noise, { at, length: 0.16, gain: 0.25, filter: 'bandpass', frequency: 900 * vary(0.1), to: 2200, q: 1.2, attack: 0.04 })
  },
  'attack/thrust': (context, out, at, noise) => {
    burst(context, out, noise, { at, length: 0.1, gain: 0.25, filter: 'bandpass', frequency: 2600 * vary(0.1), to: 1600, q: 2, attack: 0.01 })
  },
  'attack/shoot': (context, out, at, noise) => {
    tone(context, out, { at, type: 'triangle', from: 320 * vary(0.08), to: 180, length: 0.12, gain: 0.3 })
    burst(context, out, noise, { at, length: 0.12, gain: 0.15, filter: 'bandpass', frequency: 3000, to: 1800, q: 1.5, attack: 0.005 })
  },
  // A shot being wound up: a bowstring creaking back, or a sling's cord starting to whoosh round.
  'attack/draw': (context, out, at, noise) => {
    tone(context, out, { at, type: 'triangle', from: 140 * vary(0.08), to: 190, length: 0.22, gain: 0.08 })
    burst(context, out, noise, { at, length: 0.24, gain: 0.06, filter: 'bandpass', frequency: 900, to: 1400, q: 2, attack: 0.08 })
  },
  // A charge ready to let go: something to pick up on in the background, not a beep: a soft, low creak of the grip
  // tightening, muffled.
  'charge/ready': (context, out, at, noise) => {
    tone(context, out, { at, type: 'sine', from: 260 * vary(0.05), to: 300, length: 0.09, gain: 0.06 })
    burst(context, out, noise, { at, length: 0.1, gain: 0.04, filter: 'bandpass', frequency: 700, to: 900, q: 1.5, attack: 0.02 })
  },
  // A spin: two whooshes round, one after the other, a turn apart.
  'attack/spin': (context, out, at, noise) => {
    for (const turn of [0, 0.27])
      burst(context, out, noise, { at: at + turn, length: 0.22, gain: 0.28, filter: 'bandpass', frequency: 700 * vary(0.1), to: 2400, q: 1.1, attack: 0.06 })
  },
  // A slam or a big strike: a heavy whoosh down and a deep thud into the ground.
  'attack/slam': (context, out, at, noise) => {
    burst(context, out, noise, { at, length: 0.16, gain: 0.25, filter: 'bandpass', frequency: 1400, to: 500, q: 1, attack: 0.04 })
    tone(context, out, { at: at + 0.13, type: 'sine', from: 120 * vary(0.08), to: 40, length: 0.3, gain: 0.7 })
    burst(context, out, noise, { at: at + 0.13, length: 0.22, gain: 0.45, filter: 'lowpass', frequency: 300 })
  },
  // A dash: a fast rush of air going past.
  'attack/dash': (context, out, at, noise) => {
    burst(context, out, noise, { at, length: 0.24, gain: 0.3, filter: 'bandpass', frequency: 600 * vary(0.1), to: 3000, q: 0.9, attack: 0.02 })
    burst(context, out, noise, { at, length: 0.1, gain: 0.2, filter: 'lowpass', frequency: 240 })
  },
} satisfies Record<string, LiveSound>

// ---- the pieces they are made of

// A number near 1, up to `amount` either way, so a sound played again is not quite the same.
function vary(amount: number): number {
  return 1 + (Math.random() * 2 - 1) * amount
}

export function whiteNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

// A short burst of filtered noise that dies away, its filter sliding to `to` if given.
function burst(
  context: AudioContext,
  out: AudioNode,
  noise: AudioBuffer,
  shape: { at: number; length: number; gain: number; filter: BiquadFilterType; frequency: number; to?: number; q?: number; attack?: number },
): void {
  const source = context.createBufferSource()
  source.buffer = noise
  const filter = context.createBiquadFilter()
  filter.type = shape.filter
  filter.frequency.setValueAtTime(shape.frequency, shape.at)
  if (shape.to !== undefined) filter.frequency.exponentialRampToValueAtTime(shape.to, shape.at + shape.length)
  if (shape.q !== undefined) filter.Q.value = shape.q
  const gain = envelope(context, shape.at, shape.length, shape.gain, shape.attack)
  source.connect(filter).connect(gain).connect(out)
  source.start(shape.at, Math.random() * 0.5)
  source.stop(shape.at + shape.length + 0.02)
}

// A note sliding from one pitch to another, dying away.
function tone(
  context: AudioContext,
  out: AudioNode,
  shape: { at: number; type: OscillatorType; from: number; to: number; length: number; gain: number },
): void {
  const oscillator = context.createOscillator()
  oscillator.type = shape.type
  oscillator.frequency.setValueAtTime(shape.from, shape.at)
  oscillator.frequency.exponentialRampToValueAtTime(shape.to, shape.at + shape.length)
  oscillator.connect(envelope(context, shape.at, shape.length, shape.gain)).connect(out)
  oscillator.start(shape.at)
  oscillator.stop(shape.at + shape.length + 0.02)
}

// A gain that rises to `peak` over `attack` seconds and dies away by `length`. The attack is never more than a quarter
// of the length, so a very short sound still rises before it falls.
function envelope(context: AudioContext, at: number, length: number, peak: number, attack = 0.004): GainNode {
  const rise = Math.min(attack, length / 4)
  const gain = context.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + rise)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  return gain
}
