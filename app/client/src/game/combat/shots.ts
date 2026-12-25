import { GOLEM_ATTACKS, itemByKey, MONSTERS, SUB, TICK_MS, TPS, WEAPONS, type StateMessage } from '@factory/shared'
import type { Sounds } from '../../audio/sounds.ts'
import { frostGathering } from './clouds.ts'
import { rockShadow } from './ground-marks.ts'
import { RemotePlayers } from '../../net/remote-players.ts'
import type { AttackView } from '../../render3d/frame.ts'
import { tilesOf } from '../context.ts'
import { ROCK_WAVE_QUAKE, type Effects } from './effects.ts'

// What a monster lobs (a goblin shaman's hex), by item: how far round where it lands it hurts (tiles), its poison
// billowing out that far.
const HEX_REACH: ReadonlyMap<number, number> = new Map(
  MONSTERS.flatMap((def) => (def.fight.attack.kind === 'lob' ? [[def.fight.attack.item, def.fight.attack.radius / SUB] as const] : [])),
)
// What falls from above, by item: the frost lich's icicles, a staff's ice spear (see `blast` in weapons.ts), and the
// golem's rocks. How long one takes to fall, and how far round where it lands it hurts (tiles), shown by cold mist
// gathering there (a rock shows only its shadow, darkening as it comes, and a small clump of dust where it lands).
const ICICLE = itemByKey('icicle')?.id ?? -1
const ROCK = GOLEM_ATTACKS.rockfall.item
// A falling rock's size (tiles across): its shadow is that big, and so is the clump of dust it throws up landing.
const ROCK_SIZE = 0.65
// The golem's boulders: where one comes down, a clump of dust as big as it is.
const BOULDER = GOLEM_ATTACKS.launch.item
const BOULDER_SIZE = GOLEM_ATTACKS.launch.width / SUB
const FALLING: ReadonlyMap<number, { ms: number; ring: number }> = new Map([
  [ICICLE, { ms: 1200, ring: 0.9 }],
  [ROCK, { ms: GOLEM_ATTACKS.rockfall.warning * TICK_MS, ring: GOLEM_ATTACKS.rockfall.radius / SUB }],
  ...[...WEAPONS.values()].flatMap((weapon) => {
    const charged = weapon.charged
    return charged?.kind === 'blast' && charged.projectile
      ? [[charged.projectile, { ms: ((charged.delay ?? 0) * 1000) / TPS, ring: (charged.radius ?? 0) / SUB }] as const]
      : []
  }),
])

// What is in flight (arrows, stones, spears, hexes, ice), as the state messages say: drawn a little in the past, like
// the other players, until the tick each stopped on; and what lands, bursting there.
export class Shots {
  private readonly tracks = new RemotePlayers()
  // What each one is (its item).
  private readonly items = new Map<number, number>()
  // The tick each one stopped on (it is drawn flying until then, and then not at all).
  private readonly stopped = new Map<number, number>()
  // How high each thing lobbed up and over was on the last few ticks the server sent ([tick, units]).
  private readonly lifts = new Map<number, Array<[number, number]>>()
  // When each icicle was first seen (it is drawn falling from then), and those that have shattered.
  private readonly seen = new Map<number, number>()
  private readonly shattered = new Set<number>()

  constructor(
    private readonly sounds: Sounds,
    private readonly effects: Effects,
  ) {}

  // What a state message says is in flight on its tick.
  update(tick: number, shots: NonNullable<StateMessage['shots']>): void {
    this.tracks.update(
      tick,
      shots.map(([id, , x, y]): [number, number, number] => [id, x, y]),
      -1,
    )
    for (const [id, item, , , stopped, lift] of shots) {
      this.items.set(id, item)
      if (stopped && !this.stopped.has(id)) this.stopped.set(id, tick)
      // How high something lobbed is, tick by tick (the last few), to draw it between them.
      if (lift !== undefined) {
        const heights = this.lifts.get(id) ?? []
        heights.push([tick, lift])
        if (heights.length > 4) heights.shift()
        this.lifts.set(id, heights)
      }
    }
  }

  // Into a frame's attacks: what is in flight as drawn at `tick` (and the cold mist gathering under ice falling); and
  // what has just landed: a hex bursting, ice shattering (forgetting what is gone).
  draw(view: AttackView, now: number, tick: number): void {
    const present = new Set<number>()
    for (const shot of this.tracks.positionsAt(tick)) {
      present.add(shot.id)
      const item = this.items.get(shot.id)
      const stopped = this.stopped.get(shot.id)
      // Drawn flying until the tick it stopped on (it is drawn in the past, so it reaches what it hit), then gone.
      if (item === undefined || (stopped !== undefined && tick >= stopped)) {
        // A hex bursts where it lands, its poison billowing out as far as it hurts.
        if (item !== undefined && HEX_REACH.has(item) && !this.shattered.has(shot.id)) {
          this.shattered.add(shot.id)
          const at = tilesOf(shot)
          this.effects.burst({ kind: 'poison', ...at, at: now, reach: HEX_REACH.get(item)!, seed: shot.id })
          this.sounds.play('hex/burst', at)
        }
        // A boulder thrown throws up a clump of dust where it comes down.
        if (item === BOULDER && !this.shattered.has(shot.id)) {
          this.shattered.add(shot.id)
          this.effects.burst({ kind: 'dust', ...tilesOf(shot), at: now, reach: BOULDER_SIZE, seed: shot.id })
        }
        // Ice shatters where it lands, its frost flowing out as far as it hurts; a rock throws up dust.
        if (item !== undefined && FALLING.has(item) && !this.shattered.has(shot.id)) {
          this.shattered.add(shot.id)
          const at = tilesOf(shot)
          this.effects.burst({
            kind: item === ROCK ? 'dust' : 'frost',
            ...at,
            at: now,
            reach: item === ROCK ? ROCK_SIZE : FALLING.get(item)!.ring,
            seed: shot.id,
          })
          this.sounds.play(item === ROCK ? 'attack/slam' : 'punch/stone', at)
        }
        continue
      }
      const falling = FALLING.get(item)
      if (falling) {
        // Falling from above, over where it will land: cold mist gathering on the ground there, as far as it will hurt,
        // thicker as it comes down.
        if (!this.seen.has(shot.id)) {
          this.seen.set(shot.id, now)
          // Each wave of the golem's rocks shakes the screen a little as it starts to fall (its rocks all at once: the
          // hardest shake going is what is felt).
          if (item === ROCK) this.effects.quake(ROCK_WAVE_QUAKE, now)
        }
        const fall = Math.min(1, (now - this.seen.get(shot.id)!) / falling.ms)
        const { x: landX, y: landY } = tilesOf(shot)
        if (item === ROCK) view.marks.push(...rockShadow(landX, landY, ROCK_SIZE, fall))
        else view.puffs.push(...frostGathering(landX, landY, falling.ring, fall, now, shot.id))
        view.shots.push({ id: shot.id, item, x: landX, y: landY, angle: 0, fall })
        continue
      }
      view.shots.push({
        id: shot.id,
        item,
        ...tilesOf(shot),
        angle: Math.atan2(shot.dy, shot.dx),
        ...(this.lifts.has(shot.id) ? { lift: this.liftAt(shot.id, tick) / SUB } : {}),
      })
    }
    for (const id of this.items.keys()) {
      if (present.has(id)) continue
      this.items.delete(id)
      this.stopped.delete(id)
      this.seen.delete(id)
      this.lifts.delete(id)
      this.shattered.delete(id)
    }
  }

  // How high something lobbed is at a tick: between the heights the server sent (as high as the first before it, and as
  // the last after it).
  private liftAt(id: number, tick: number): number {
    const heights = this.lifts.get(id)
    if (!heights || heights.length === 0) return 0
    if (tick <= heights[0][0]) return heights[0][1]
    for (let i = 1; i < heights.length; i++) {
      const [t1, h1] = heights[i]
      if (tick > t1) continue
      const [t0, h0] = heights[i - 1]
      return h0 + ((h1 - h0) * (tick - t0)) / Math.max(1, t1 - t0)
    }
    return heights[heights.length - 1][1]
  }
}
