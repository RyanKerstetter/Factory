import { GOLEM_ATTACKS, itemId, LICH_SPELLS, MONSTERS, SUB, TICK_MS, WEAPONS, type StateMessage } from '@factory/shared'
import type { Sounds } from '../../audio/sound-player.ts'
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
const ROCK = GOLEM_ATTACKS.rockfall.item
// A falling rock's size (tiles across): its shadow is that big, and so is the clump of dust it throws up landing.
const ROCK_SIZE = 0.65
// The golem's boulders: where one comes down, a clump of dust as big as it is.
const BOULDER = GOLEM_ATTACKS.launch.item
const BOULDER_SIZE = GOLEM_ATTACKS.launch.width / SUB
const FALLING: ReadonlyMap<number, { ms: number; ring: number }> = new Map([
  [itemId('icicle'), { ms: LICH_SPELLS.icicles.warning * TICK_MS, ring: LICH_SPELLS.icicles.radius / SUB }],
  [ROCK, { ms: GOLEM_ATTACKS.rockfall.warning * TICK_MS, ring: GOLEM_ATTACKS.rockfall.radius / SUB }],
  ...[...WEAPONS.values()].flatMap((weapon) => {
    const charged = weapon.charged
    return charged?.kind === 'blast' && charged.projectile
      ? [[charged.projectile, { ms: (charged.delay ?? 0) * TICK_MS, ring: (charged.radius ?? 0) / SUB }] as const]
      : []
  }),
])

// One thing in flight: its item; the tick it stopped on, if it has, and whether it has been seen landing; how high it
// was, if it was lobbed up and over, on the last few ticks the server sent ([tick, units]); and when it was first seen,
// if it falls from above (it is drawn falling from then).
type Shot = { item: number; stopped?: number; landed?: true; lifts: Array<[number, number]>; seen?: number }

// What is in flight (arrows, stones, spears, hexes, ice), as the state messages say: drawn a little in the past, like
// the other players, until the tick each stopped on; and what lands, bursting there.
export class Shots {
  private readonly tracks = new RemotePlayers()
  private readonly shots = new Map<number, Shot>()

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
      let shot = this.shots.get(id)
      if (!shot) this.shots.set(id, (shot = { item, lifts: [] }))
      if (stopped) shot.stopped ??= tick
      if (lift !== undefined) {
        shot.lifts.push([tick, lift])
        if (shot.lifts.length > 4) shot.lifts.shift()
      }
    }
  }

  // Into a frame's attacks: what is in flight as drawn at `tick` (and the cold mist gathering under ice falling); and
  // what has just landed: a hex bursting, ice shattering (forgetting what is gone).
  draw(view: AttackView, now: number, tick: number): void {
    const present = new Set<number>()
    for (const track of this.tracks.positionsAt(tick)) {
      present.add(track.id)
      const shot = this.shots.get(track.id)
      if (!shot) continue
      const at = tilesOf(track)
      // Drawn flying until the tick it stopped on (it is drawn in the past, so it reaches what it hit), then gone.
      if (shot.stopped !== undefined && tick >= shot.stopped) {
        if (!shot.landed) this.land(shot.item, at, track.id, now)
        shot.landed = true
        continue
      }
      const { item } = shot
      const falling = FALLING.get(item)
      if (falling) {
        // Falling from above, over where it will land: cold mist gathering on the ground there, as far as it will hurt,
        // thicker as it comes down.
        if (shot.seen === undefined) {
          shot.seen = now
          // Each wave of the golem's rocks shakes the screen a little as it starts to fall (its rocks all at once: the
          // hardest shake going is what is felt).
          if (item === ROCK) this.effects.quake(ROCK_WAVE_QUAKE, now)
        }
        const fall = Math.min(1, (now - shot.seen) / falling.ms)
        if (item === ROCK) view.marks.push(...rockShadow(at.x, at.y, ROCK_SIZE, fall))
        else view.puffs.push(...frostGathering(at.x, at.y, falling.ring, fall, now, track.id))
        view.shots.push({ id: track.id, item, ...at, angle: 0, fall })
        continue
      }
      const lift = shot.lifts.length > 0 ? { lift: liftAt(shot.lifts, tick) / SUB } : {}
      view.shots.push({ id: track.id, item, ...at, angle: Math.atan2(track.dy, track.dx), ...lift })
    }
    for (const id of this.shots.keys()) if (!present.has(id)) this.shots.delete(id)
  }

  // Something in flight has come down (tiles): a hex bursts, its poison billowing out as far as it hurts; a boulder
  // thrown throws up a clump of dust; ice shatters, its frost flowing out as far as it hurts; a rock throws up dust.
  private land(item: number, at: { x: number; y: number }, seed: number, now: number): void {
    const hex = HEX_REACH.get(item)
    const falling = FALLING.get(item)
    if (hex !== undefined) {
      this.effects.burst({ kind: 'poison', ...at, at: now, reach: hex, seed })
      this.sounds.play('hex/burst', at)
    } else if (item === BOULDER) {
      this.effects.burst({ kind: 'dust', ...at, at: now, reach: BOULDER_SIZE, seed })
    } else if (item === ROCK) {
      this.effects.burst({ kind: 'dust', ...at, at: now, reach: ROCK_SIZE, seed })
      this.sounds.play('golem/rock', at)
    } else if (falling) {
      this.effects.burst({ kind: 'frost', ...at, at: now, reach: falling.ring, seed })
      this.sounds.play('ice/shatter', at)
    }
  }
}

// How high something lobbed is at a tick: between the heights the server sent (as high as the first before it, and as
// the last after it).
function liftAt(heights: ReadonlyArray<[number, number]>, tick: number): number {
  if (tick <= heights[0][0]) return heights[0][1]
  for (let i = 1; i < heights.length; i++) {
    const [t1, h1] = heights[i]
    if (tick > t1) continue
    const [t0, h0] = heights[i - 1]
    return h0 + ((h1 - h0) * (tick - t0)) / Math.max(1, t1 - t0)
  }
  return heights[heights.length - 1][1]
}
