import {
  dungeonBlocks,
  GOLEM_ATTACKS,
  hashInts,
  isMonsterInfo,
  laserAngle,
  laserReach,
  laserTicks,
  LICH_SPELLS,
  monsterDef,
  PLAYER_HALF_SIZE,
  SUB,
  TICK_MS,
  smooth,
  type LichSpell,
  type MonsterAct,
  type MonsterInfo,
} from '@factory/shared'
import { creatureSound } from '../../audio/creature-sounds.ts'
import { blizzard } from '../combat/clouds.ts'
import { castMarks, crackMarks } from '../combat/ground-marks.ts'
import type { AttackView, MonsterView } from '../../render3d/frame.ts'
import { tilesOf, type Game } from '../context.ts'
import { EARTHQUAKE, ROCKFALL_QUAKE, STOMP_QUAKE, type Effects } from '../combat/effects.ts'

// How long a monster's swing or dash is drawn for once it lands, and how often a dashing one kicks up dust.
const MONSTER_SWISH_MS = 360
const DUST_EVERY_MS = 45
// How long a blow or a throw going (or a mummy's slam coming down) is drawn.
const MONSTER_STRIKE_MS = 260
// How long the ground split by a golem's stomp takes to fade once its earthquake has come.
const SPLIT_FADE_MS = 1400
// How quickly the golem turns as drawn (the time it takes to close most of the way): it is too heavy to snap round.
const GOLEM_TURNS_MS = 90
// Aiming its laser it follows closer and closer, down to this by the time it fires; and how long what is left between
// the line it aimed along and where the beam starts takes to close, once it has.
const GOLEM_LOCKS_MS = 20
const BEAM_SETTLES_MS = 45
// Its laser as drawn: how long the beam takes to swell to its full width and to die away at the end of its turn.
const BEAM_SWELLS_MS = 110
const BEAM_DIES_MS = 220

// The monsters near the player, as the server tells of them (see mobs.ts) and as they are
// drawn; and the frost lich's spells.
export class Monsters {
  // A mummy's or a goblin's plain blow just made, a goblin's throw (its arm going, after its windup), a mummy's slam
  // coming down, or the golem's gravel flung or its fists pounding the ground, by monster: drawn for MONSTER_STRIKE_MS.
  private readonly strikes = new Map<number, { k: 'hurl' | 'smash' | 'swipe' | 'flung'; at: number; angle: number; follows?: number }>()
  // The frost lich's blizzards blowing (tiles, and from and until when).
  private readonly blizzards: Array<{ x: number; y: number; radius: number; at: number; until: number }> = []
  // The ground split by a golem's stomp (tiles): since when, when its earthquake comes, and how its cracks run.
  private readonly splits: Array<{ x: number; y: number; reach: number; at: number; quakeAt: number; seed: number }> = []
  // Which way each golem is drawn facing (see `golemTurned`), and when that was worked out.
  private readonly turned = new Map<number, { angle: number; at: number; off?: number }>()
  // When dust was last kicked up behind a monster dashing.
  private lastDustAt = 0

  constructor(
    private readonly game: Game,
    private readonly effects: Effects,
  ) {}

  // What a monster is now, as the server says whenever it changes.
  heard(info: MonsterInfo): void {
    const { mobTracks, sounds } = this.game
    const effects = this.effects
    const now = performance.now()
    const before = this.infoOf(info.id)
    const lost = mobTracks.told(info, now)
    const spot = mobTracks.spot(info.id)
    if (!spot) return
    if (lost > 0) effects.creatureHurt(spot, lost, creatureSound(info.kind), info.poisoned === true)
    // An archer that stops aiming without being hurt has loosed its arrow; a skeleton raising its sword, or crouching to
    // charge, is heard, and so is the swing that ends its windup (with a red swish where it cuts) and the dash that ends
    // its charge (a red streak along it, and dust kicked up behind); the lich starting a spell is heard.
    const from = tilesOf(spot)
    const started = info.act !== undefined && before?.act?.at !== info.act.at
    if (before?.act?.k === 'aim' && info.act?.k !== 'aim' && lost === 0)
      sounds.play(monsterDef(info.kind).fight.attack.kind === 'lob' ? 'hex/cast' : 'attack/shoot', from)
    // A goblin's throw going, once it is drawn back, or a mummy's slam coming down once its arms are up: heard, and its
    // arms seen going (see `strikes`). (A mummy's or a goblin's plain blow shows as its swipe when it lands, below.)
    // What a hit called off (it did not strike: see `struck`) shows nothing.
    const struck = info.struck !== undefined && before !== undefined && before.struck !== info.struck
    for (const [drawn, going] of [
      ['throw', 'hurl'],
      ['slam', 'smash'],
    ] as const) {
      if (!struck || before?.act?.k !== drawn) continue
      this.strikes.set(info.id, { k: going, at: now, angle: before.act.angle })
      sounds.play(drawn === 'slam' ? 'attack/slam' : 'attack/thrust', from)
    }
    if (started && info.act?.k === 'slam') sounds.play('mummy/raise', from)
    if (started && info.act?.k === 'swing') sounds.play('monster/raise', from)
    if (started && info.act?.k === 'charge') sounds.play('monster/charge', from)
    const attack = monsterDef(info.kind).fight.attack
    if (struck && before?.act?.k === 'swing') {
      sounds.play('attack/swing', from)
      if (attack.kind === 'blade')
        effects.enemySwish({
          ...from,
          angle: before.act.angle,
          shape: 'arc',
          arc: attack.swing.arc,
          inner: 0.3,
          outer: (attack.swing.reach + PLAYER_HALF_SIZE) / SUB,
          width: 0,
          distance: 0,
          at: now,
          ms: MONSTER_SWISH_MS,
        })
    }
    if (started && info.act?.k === 'dash') {
      sounds.play('attack/dash', from)
      if (attack.kind === 'blade')
        effects.enemySwish({
          ...from,
          angle: info.act.angle,
          shape: 'band',
          arc: 0,
          inner: 0,
          outer: attack.charge.distance / SUB,
          width: attack.charge.width / SUB,
          distance: 0,
          at: now,
          ms: MONSTER_SWISH_MS,
        })
    }
    // A blow landing: a red ring on the ground in front of a mummy where its slam came down, as far as it reached. (A
    // mummy's or a goblin's plain blow shows nothing on the ground: its arms swipe.)
    if (struck) {
      if (attack.kind === 'melee' && before.act?.k !== 'slam' && before.act?.k !== 'throw')
        this.strikes.set(info.id, { k: 'swipe', at: now, angle: mobTracks.facingOf(info.id) })
      if (attack.kind === 'melee' && attack.slam && before.act?.k === 'slam') {
        const outer = (attack.slam.radius + PLAYER_HALF_SIZE) / SUB
        effects.enemySwish({
          ...from,
          angle: before.act.angle,
          shape: 'ring',
          arc: 0,
          inner: 0,
          outer,
          width: 0,
          distance: attack.slam.ahead / SUB,
          at: now,
          ms: MONSTER_SWISH_MS,
        })
      }
    }
    if (info.act?.k === 'cast' && before?.act?.at !== info.act.at) sounds.play('cast', from)
    if (attack.kind === 'golem') this.golemHeard(info, before, from, now)
  }

  // The golem: each attack heard as it winds up (stone grinding as it scoops gravel or raises a foot or its fists, a rising
  // rumble as it draws a boulder back or its core glows for the laser), each boulder and the gravel heard thrown, the
  // laser heard firing. Its stomp lands with dust as far as it hurts, and starts the ground splitting (see `splits`); the
  // earthquake comes with the screen shaking hard and dust thrown up over all it reaches.
  private golemHeard(info: MonsterInfo, before: MonsterInfo | undefined, from: { x: number; y: number }, now: number): void {
    const { sounds } = this.game
    const was = before?.act
    const act = info.act
    if (act && act.k !== 'cast' && was?.at !== act.at) {
      if (act.k === 'gravel' || act.k === 'stomp' || act.k === 'rockfall') sounds.play('golem/raise', from)
      if (act.k === 'launch' || act.k === 'laser') sounds.play('golem/charge', from)
      if (act.k === 'launched') sounds.play('golem/throw', from)
      if (act.k === 'lasing') sounds.play('golem/laser', from)
    }
    if (!was || was.k === 'cast' || act?.at === was.at) return
    const landed = (k: 'flung' | 'smash'): void => {
      // (Gravel flung, and straight on to scooping more for the next player: see `views`.)
      const follows = k === 'flung' && act?.k === 'gravel' ? act.at : undefined
      this.strikes.set(info.id, { k, at: now, angle: was.angle, ...(follows !== undefined ? { follows } : {}) })
      sounds.play(k === 'flung' ? 'golem/throw' : 'attack/slam', from)
    }
    const half = PLAYER_HALF_SIZE / SUB
    const { stomp } = GOLEM_ATTACKS
    const dust = (x: number, y: number, reach: number, salt: number): void =>
      this.effects.burst({ kind: 'dust', x, y, at: now, reach, seed: info.id * 997 + was.at * 13 + salt })
    // Clumps of dust scattered round it, from `near` to `far` out, each about `reach` big.
    const scatter = (count: number, near: number, far: number, reach: number, salt: number): void => {
      for (let i = 0; i < count; i++) {
        const rand = (k: number): number => (hashInts(info.id, was.at, salt + i, k) >>> 0) / 2 ** 32
        const turn = ((i + rand(0)) / count) * Math.PI * 2
        const out = near + (far - near) * rand(1)
        dust(from.x + Math.cos(turn) * out, from.y + Math.sin(turn) * out, reach * (0.7 + 0.6 * rand(2)), salt + i)
      }
    }
    if (was.k === 'gravel') {
      // Thrown: dust where it scooped it up, at its feet the way it threw.
      landed('flung')
      const out = monsterDef(info.kind).halfSize / SUB
      dust(from.x + Math.cos(was.angle) * out, from.y + Math.sin(was.angle) * out, out * 0.8, 0)
    } else if (was.k === 'stomp') {
      sounds.play('attack/slam', from)
      this.effects.quake(STOMP_QUAKE, now)
      const reach = stomp.radius / SUB + half
      scatter(9, reach * 0.35, reach * 0.8, reach * 0.35, 1)
      if (act?.k === 'quake')
        this.splits.push({ ...from, reach: stomp.quake.radius / SUB + half, at: now, quakeAt: now + act.ticks * TICK_MS, seed: info.id * 997 + act.at })
    } else if (was.k === 'quake') {
      sounds.play('golem/quake', from)
      this.effects.quake(EARTHQUAKE, now)
      const reach = stomp.quake.radius / SUB + half
      scatter(20, reach * 0.2, reach * 0.9, reach * 0.22, 1)
    } else if (was.k === 'rockfall') {
      // Pounding the ground for a rockfall shakes the screen.
      landed('smash')
      this.effects.quake(ROCKFALL_QUAKE, now)
    }
  }

  // A monster gone from near the player. Killed: the blow's number rises off it, and it falls over (a wisp does not: it
  // bursts). A wisp that is gone without being killed burst against someone.
  gone(id: number, died: number | undefined, poison = false): void {
    this.strikes.delete(id)
    this.turned.delete(id)
    const gone = this.game.mobTracks.gone(id, died, performance.now(), (info) => info.kind !== 'frost-wisp')
    if (!gone) return
    if (died !== undefined) this.effects.creatureHurt(gone.spot, died, creatureSound(gone.info.kind), poison)
    else if (gone.info.kind === 'frost-wisp') {
      const at = tilesOf(gone.spot)
      this.effects.spark(at.x, at.y, 0xcfeaff, performance.now())
      this.game.sounds.play('ice/shatter', tilesOf(gone.spot))
    }
  }

  // A spell the frost lich has cast that the page draws (at x, y, in units): a blizzard blowing there (and heard), or
  // anything else a flash (a summoning's purple).
  spell({ spell, x, y, radius, ticks }: { spell: LichSpell; x: number; y: number; radius: number; ticks: number }): void {
    const now = performance.now()
    const at = tilesOf({ x, y })
    if (spell === 'blizzard') {
      this.blizzards.push({ ...at, radius, at: now, until: now + ticks * TICK_MS })
      this.game.sounds.play('blizzard', at)
    } else this.effects.spark(at.x, at.y, spell === 'summon' ? 0x9a7ad8 : 0xcfeaff, now)
  }

  // The monsters, drawn at `tick` (a little in the past, like the animals), and those just killed falling over.
  views(tick: number, now: number): MonsterView[] {
    const { local, mobTracks } = this.game
    const views: MonsterView[] = []
    for (const track of mobTracks.at(tick)) {
      const { info } = track
      if (!isMonsterInfo(info) || this.game.inFog(track.x / SUB, track.y / SUB)) continue
      const def = monsterDef(info.kind)
      // An attack faces its way; a boss that never moves (the frost lich) faces the player.
      const act = info.act
      const strike = this.strikes.get(track.id)
      // Gravel flung is seen going even as the golem starts on the next scoop (`follows`), which then plays out over what
      // is left of its windup.
      const chained = act !== undefined && strike?.follows === act.at
      const striking = (!act || chained) && strike && now - strike.at < MONSTER_STRIKE_MS ? strike : undefined
      if (strike && !striking && !chained) this.strikes.delete(track.id)
      const progress = (): number => {
        const p = this.actProgress(info, now)
        if (!chained) return p
        const from = Math.min(0.9, MONSTER_STRIKE_MS / Math.max(1, act.ticks * TICK_MS))
        return Math.max(0, (p - from) / (1 - from))
      }
      // (Aiming and firing its laser, the golem faces along it.)
      const facing = striking
        ? striking.angle
        : act && (act.k === 'laser' || act.k === 'lasing')
          ? this.laserAim(info.id, act, this.actProgress(info, now), now)
          : act && act.k !== 'cast'
            ? act.angle
            : def.fight.boss && def.speed === 0
              ? Math.atan2(local.position.y - track.y, local.position.x - track.x)
              : mobTracks.facingOf(track.id)
      views.push({
        id: track.id,
        kind: info.kind,
        x: track.x / SUB,
        y: track.y / SUB,
        size: def.size,
        // (The laser's way is worked out already turned: see `laserAim`.)
        facing: info.kind !== 'golem' || act?.k === 'laser' || act?.k === 'lasing' ? facing : this.golemTurned(track.id, facing, now),
        hurt: mobTracks.isHurt(track.id, now),
        angry: info.angry === true && !def.fight.boss,
        // Hurt (and not yet dead): its health bar (not a boss's, which has its own across the screen).
        ...(!def.fight.boss && info.hp > 0 && info.hp < info.maxHp ? { health: info.hp / info.maxHp } : {}),
        ...(act && !striking ? { act: { k: act.k, progress: progress(), ...(act.k === 'cast' ? { spell: act.spell } : {}) } } : {}),
        ...(striking ? { act: { k: striking.k, progress: (now - striking.at) / MONSTER_STRIKE_MS } } : {}),
        ...(info.effects?.includes('poison') ? { poisoned: true } : {}),
      })
    }
    for (const dead of mobTracks.falling(now)) {
      if (!isMonsterInfo(dead.info)) continue
      views.push({
        id: -dead.info.id,
        kind: dead.info.kind,
        x: dead.x,
        y: dead.y,
        size: monsterDef(dead.info.kind).size,
        facing: dead.facing,
        hurt: true,
        angry: false,
        dying: dead.fall,
      })
    }
    return views
  }

  // Into a frame's attacks: what the monsters are doing that shows on the ground, and the blizzards blowing. A
  // skeleton's attacks show nothing on the ground as they come (its pose and its sounds give them away); dust is kicked
  // up behind one dashing. The frost lich casting shows (see ground-marks.ts); of the golem's attacks, only its laser (a
  // thin line of light from its core as it winds up, then the beam turning as it fires) and the ground its stomp splits.
  drawActs(view: AttackView, now: number): void {
    const dust = now - this.lastDustAt > DUST_EVERY_MS
    if (dust) this.lastDustAt = now
    for (const { info, ...spot } of this.game.mobTracks.drawn()) {
      const act = info.act
      if (!act || !isMonsterInfo(info)) continue
      const attack = monsterDef(info.kind).fight.attack
      const { x: cx, y: cy } = tilesOf(spot)
      const progress = this.actProgress(info, now)
      if (attack.kind === 'blade') {
        if (act.k === 'dash' && dust) this.effects.spark(cx - Math.cos(act.angle) * 0.3, cy - Math.sin(act.angle) * 0.3, 0xb8a68a, now)
      }
      if (act.k === 'cast') view.marks.push(...castMarks(cx, cy, act.spell, progress))
      if (attack.kind === 'golem' && (act.k === 'laser' || act.k === 'lasing')) {
        // Out to the hall's walls (and its door), as the server has it.
        const world = this.game.mirror.world
        const firing = act.k === 'lasing'
        const angle = this.laserAim(info.id, act, progress, now)
        const reach = laserReach(spot.x, spot.y, angle, (x, y) => dungeonBlocks(x, y) || world.entityAt(x, y)?.kind === 'door') / SUB
        const width = GOLEM_ATTACKS.laser.width / SUB
        const since = progress * act.ticks * TICK_MS
        const left = act.ticks * TICK_MS - since
        const power = firing ? Math.max(0.05, Math.min(1, since / BEAM_SWELLS_MS, left / BEAM_DIES_MS)) : 0
        view.beams.push({
          from: info.id,
          x: cx + Math.cos(angle) * reach,
          y: cy + Math.sin(angle) * reach,
          width,
          aim: progress,
          power,
        })
      }
      // A blizzard coming: its snow gathering round the lich, as far as it will blow, thicker as the cast goes on.
      if (act.k === 'cast' && act.spell === 'blizzard')
        view.puffs.push(...blizzard(cx, cy, LICH_SPELLS.blizzard.radius / SUB, 0.15 + 0.45 * progress, now, info.id))
    }
    // The ground split: the cracks run out over the first half of the wait, stay until the earthquake, and then fade.
    const splits = this.splits
    for (let i = splits.length - 1; i >= 0; i--) if (now > splits[i].quakeAt + SPLIT_FADE_MS) splits.splice(i, 1)
    for (const split of splits) {
      const through = Math.min(1, (now - split.at) / Math.max(1, split.quakeAt - split.at))
      const fade = 1 - Math.max(0, now - split.quakeAt) / SPLIT_FADE_MS
      view.marks.push(...crackMarks(split.x, split.y, split.reach, Math.min(1, through / 0.5), fade, split.seed))
    }
    // Each blizzard blowing.
    const blizzards = this.blizzards
    for (let i = blizzards.length - 1; i >= 0; i--) if (now > blizzards[i].until) blizzards.splice(i, 1)
    for (const blowing of blizzards) {
      const fade = Math.min(1, (now - blowing.at) / 250, (blowing.until - now) / 400)
      view.puffs.push(...blizzard(blowing.x, blowing.y, blowing.radius, fade, now, Math.round(blowing.at)))
    }
  }

  // Which way a golem's laser is drawn pointing, and the golem facing. Aiming, it has its sights on the player to begin
  // with and draws back to where the beam will start (its `lead` off them, on the side it will turn from) as it is about
  // to fire, following them smoothly, and closer the nearer that is, so the beam starts where the line is. Firing, it
  // is where it hurts (but for its first moment, closing what little was left between the two).
  private laserAim(id: number, act: Exclude<MonsterAct, { k: 'cast' }>, progress: number, now: number): number {
    if (act.k === 'lasing') {
      const angle = laserAngle(act, Math.min(laserTicks(), progress * act.ticks))
      const was = this.turned.get(id)
      const off = was?.off ?? (was && now - was.at < 500 ? Math.atan2(Math.sin(was.angle - angle), Math.cos(was.angle - angle)) : 0)
      const drawn = angle + off * Math.exp((-progress * act.ticks * TICK_MS) / BEAM_SETTLES_MS)
      this.turned.set(id, { angle: drawn, at: now, off })
      return drawn
    }
    const wanted = act.angle + (act.way ?? 1) * GOLEM_ATTACKS.laser.lead * (1 - smooth(progress))
    return this.golemTurned(id, wanted, now, GOLEM_TURNS_MS + (GOLEM_LOCKS_MS - GOLEM_TURNS_MS) * progress)
  }

  // A golem turning to face `wanted`, a little further each frame (`over`: see GOLEM_TURNS_MS): which way it is drawn facing now.
  private golemTurned(id: number, wanted: number, now: number, over = GOLEM_TURNS_MS): number {
    const was = this.turned.get(id)
    // (Begun afresh if it was last drawn a while ago.)
    const from = was && now - was.at < 500 ? was.angle : wanted
    const off = Math.atan2(Math.sin(wanted - from), Math.cos(wanted - from))
    const angle = from + off * (1 - Math.exp(-(now - (was?.at ?? now)) / over))
    this.turned.set(id, { angle, at: now })
    return angle
  }

  // What the page last heard a monster is (undefined: nothing, or not a monster).
  private infoOf(id: number): MonsterInfo | undefined {
    const info = this.game.mobTracks.info.get(id)
    return info && isMonsterInfo(info) ? info : undefined
  }

  // How far through what a monster is doing it is, 0 to 1 (from when the page heard of it).
  private actProgress(info: MonsterInfo, now: number): number {
    return this.game.mobTracks.actProgress(info.id, now)
  }
}
