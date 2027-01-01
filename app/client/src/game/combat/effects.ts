import type { Sounds } from '../../audio/sound-player.ts'
import type { SoundId } from '../../audio/sounds.ts'
import { dustBurst, frostBurst, poisonBurst, steamPuff } from './clouds.ts'
import type { AttackView, PuffView, Swish } from '../../render3d/frame.ts'
import { tilesOf } from '../context.ts'

// How long a hit plant sways (and a player hit is lit up: see players.ts), a spark lasts, and a damage number rises.
export const SHAKE_MS = 260
const SPARK_MS = 280
const NUMBER_MS = 900
// The colour of a number for health lost to poison (others are drawn in the labels' own).
export const POISON_NUMBER = '#8fdc58'
// How long a hex's poison billows out where it landed, the frost off ice that has landed flows out, and the steam off
// an ingot that has just hardened rises, and the dust where a rock fell settles.
const HEX_BURST_MS = 1100
const FROST_BURST_MS = 800
const STEAM_MS = 1200
const DUST_BURST_MS = 900
// The screen shaking: how far the view is thrown about at most (tiles) and how long it takes to die away
// (milliseconds), when the golem pounds the ground for a rockfall, (less) when each wave of its rocks starts to fall, when
// it stomps, and when the earthquake after that comes.
export const ROCKFALL_QUAKE = { strength: 0.3, ms: 650 }
export const ROCK_WAVE_QUAKE = { strength: 0.12, ms: 350 }
export const STOMP_QUAKE = { strength: 0.2, ms: 400 }
export const EARTHQUAKE = { strength: 0.45, ms: 800 }

// An enemy's attack landing, drawn in red for `ms` from `at` (page time), where it was made (tiles).
export type EnemySwish = Omit<Swish, 'progress' | 'tint'> & { at: number; ms: number }
// A cloud bursting out where something landed (tiles; see clouds.ts), as far as `reach`, with its own `seed` (the shot's
// ID, or the mold's).
export type Burst = { kind: 'poison' | 'frost' | 'steam' | 'dust'; x: number; y: number; at: number; reach: number; seed: number }

const burstMs = (kind: Burst['kind']): number =>
  kind === 'poison' ? HEX_BURST_MS : kind === 'steam' ? STEAM_MS : kind === 'dust' ? DUST_BURST_MS : FROST_BURST_MS

// What hits and landings leave for a moment: plants swaying, sparks, damage numbers rising, the enemies' attacks
// traced in red, and clouds bursting out (a hex's poison, ice's frost, a mold's steam, a fallen rock's dust).
export class Effects {
  // When each plant (or target dummy) was last hit, by ID, while it still sways.
  private readonly shakes = new Map<number, number>()
  // Sparks where hits land, and the numbers that rise off what is hurt (tiles).
  private readonly sparks: Array<{ x: number; y: number; at: number; color: number }> = []
  private readonly numbers: Array<{ x: number; y: number; text: string; at: number; color?: string }> = []
  // Enemies' attacks landing, tracing what each covered: a skeleton's swing and its dash, a goblin's jab, a mummy's slam,
  // a scarab's roll.
  private readonly enemySwishes: EnemySwish[] = []
  private readonly bursts: Burst[] = []
  // The screen shaking: each shake from `at` (page time), dying away over its `ms`.
  private readonly quakes: Array<{ at: number; strength: number; ms: number }> = []

  constructor(private readonly sounds: Sounds) {}

  // The screen shaking (see ROCKFALL_QUAKE), from now.
  quake(shake: { strength: number; ms: number }, now: number): void {
    this.quakes.push({ at: now, ...shake })
  }

  // How far the view is thrown about now (tiles): by the hardest shake still going, dying away to nothing at its end,
  // forgetting those that are over.
  quakeOffset(now: number): { x: number; y: number } {
    let amount = 0
    for (let i = this.quakes.length - 1; i >= 0; i--) {
      const quake = this.quakes[i]
      const left = 1 - (now - quake.at) / quake.ms
      if (left <= 0) this.quakes.splice(i, 1)
      else amount = Math.max(amount, quake.strength * left)
    }
    if (amount === 0) return { x: 0, y: 0 }
    const t = now / 1000
    return {
      x: amount * (Math.sin(t * 71) * 0.6 + Math.sin(t * 113 + 1.3) * 0.4),
      y: amount * (Math.sin(t * 89 + 0.7) * 0.6 + Math.sin(t * 131 + 2.1) * 0.4),
    }
  }

  shake(id: number, now: number): void {
    this.shakes.set(id, now)
  }

  spark(x: number, y: number, color: number, now: number): void {
    this.sparks.push({ x, y, at: now, color })
  }

  // The damage rising off what was hurt (tiles); green for poison.
  damage(x: number, y: number, amount: number, now: number, poison = false): void {
    this.numbers.push({ x, y, text: `-${amount}`, at: now, ...(poison ? { color: POISON_NUMBER } : {}) })
  }

  enemySwish(swish: EnemySwish): void {
    this.enemySwishes.push(swish)
  }

  burst(burst: Burst): void {
    this.bursts.push(burst)
  }

  // A creature hurt (or killed) where it was drawn (units): the damage rising off it, a spark, and its cry, from there.
  // Poison only puts its number up.
  creatureHurt(spot: { x: number; y: number }, amount: number, sound: SoundId | undefined, poison = false): void {
    const now = performance.now()
    const at = tilesOf(spot)
    this.damage(at.x, at.y, amount, now, poison)
    if (poison) return
    this.spark(at.x, at.y, 0xd9483b, now)
    if (sound) this.sounds.play(sound, at)
  }

  // How hard each hit plant still sways, from 1 at the hit down to 0, forgetting those that have stopped.
  shaking(now: number): Map<number, number> {
    const amounts = new Map<number, number>()
    for (const [id, at] of this.shakes) {
      const amount = 1 - (now - at) / SHAKE_MS
      if (amount > 0) amounts.set(id, amount)
      else this.shakes.delete(id)
    }
    return amounts
  }

  // Into a frame's attacks: the enemies' attacks in red, the sparks and the damage numbers (forgetting those that are
  // over).
  drawHits(view: AttackView, now: number): void {
    while (this.sparks.length > 0 && now - this.sparks[0].at > SPARK_MS) this.sparks.shift()
    while (this.numbers.length > 0 && now - this.numbers[0].at > NUMBER_MS) this.numbers.shift()
    const swishes = this.enemySwishes
    for (let i = swishes.length - 1; i >= 0; i--) if (now - swishes[i].at > swishes[i].ms) swishes.splice(i, 1)
    for (const { at, ms, ...swish } of swishes) view.swishes.push({ ...swish, tint: 0xff5a4a, progress: (now - at) / ms })
    for (const spark of this.sparks) view.sparks.push({ x: spark.x, y: spark.y, age: (now - spark.at) / SPARK_MS, color: spark.color })
    for (const number of this.numbers)
      view.numbers.push({ x: number.x, y: number.y, text: number.text, age: (now - number.at) / NUMBER_MS, ...(number.color ? { color: number.color } : {}) })
  }

  // Into a frame's puffs: each cloud bursting out (forgetting those that are over).
  drawBursts(puffs: PuffView[], now: number): void {
    const bursts = this.bursts
    for (let i = bursts.length - 1; i >= 0; i--) if (now - bursts[i].at > burstMs(bursts[i].kind)) bursts.splice(i, 1)
    for (const burst of bursts) {
      const age = (now - burst.at) / burstMs(burst.kind)
      if (burst.kind === 'poison') puffs.push(...poisonBurst(burst.x, burst.y, burst.reach, age, burst.seed))
      else if (burst.kind === 'steam') puffs.push(...steamPuff(burst.x, burst.y, age, burst.seed))
      else if (burst.kind === 'dust') puffs.push(...dustBurst(burst.x, burst.y, burst.reach, age, burst.seed))
      else puffs.push(...frostBurst(burst.x, burst.y, burst.reach, age, burst.seed))
    }
  }
}
