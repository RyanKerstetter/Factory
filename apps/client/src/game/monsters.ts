import { GOLEM_ATTACKS, JAB_WIDTH, LICH_SPELLS, monsterDef, PLAYER_HALF_SIZE, SUB, TICK_MS, type LichSpell, type MonsterInfo } from '../../../../packages/shared/src/index.ts'
import { monsterSound } from '../audio/sounds.ts'
import { blizzard } from '../clouds.ts'
import { castMarks, golemMarks } from '../ground-marks.ts'
import type { AttackView, MonsterView } from '../render3d/frame.ts'
import { tilesOf, type Game } from './context.ts'
import type { Effects } from './effects.ts'

// How long a monster's swing or dash is drawn for once it lands, and how often a dashing one kicks up dust.
const MONSTER_SWISH_MS = 360
const DUST_EVERY_MS = 45
// How long a goblin's jab or throw going (or a mummy's slam coming down) is drawn.
const MONSTER_STRIKE_MS = 260

// The monsters near the player, as the server tells of them (see `onMonster` in factory-mirror.ts) and as they are
// drawn; and the frost lich's spells.
export class Monsters {
  // When the page first heard of what each monster is doing (to draw how far through it is).
  private readonly actHeard = new Map<number, { at: number; heardAt: number }>()
  // A goblin's jab or throw just made (the arm going, after its windup), or a mummy's slam coming down, or the golem's
  // blow landing, by monster: drawn for MONSTER_STRIKE_MS.
  private readonly strikes = new Map<number, { k: 'thrust' | 'hurl' | 'smash' | 'swipe' | 'stamp' | 'pounded' | 'landed'; at: number; angle: number }>()
  // The frost lich's blizzards blowing (tiles, and from and until when).
  private readonly blizzards: Array<{ x: number; y: number; radius: number; at: number; until: number }> = []
  // When dust was last kicked up behind a monster dashing.
  private lastDustAt = 0

  constructor(
    private readonly game: Game,
    private readonly effects: Effects,
  ) {}

  // What a monster is now, as the server says whenever it changes.
  heard(info: MonsterInfo): void {
    const { monsterTracks, sounds } = this.game
    const effects = this.effects
    const now = performance.now()
    const before = monsterTracks.info.get(info.id)
    const lost = monsterTracks.told(info, now)
    if (info.act && this.actHeard.get(info.id)?.at !== info.act.at) this.actHeard.set(info.id, { at: info.act.at, heardAt: now })
    const spot = monsterTracks.spot(info.id)
    if (!spot) return
    if (lost > 0) effects.creatureHurt(spot, lost, monsterSound(info.kind))
    // An archer that stops aiming without being hurt has loosed its arrow; a skeleton raising its sword, or crouching to
    // charge, is heard, and so is the swing that ends its windup (with a red swish where it cuts) and the dash that ends
    // its charge (a red streak along it, and dust kicked up behind); the lich starting a spell is heard.
    const from = tilesOf(spot)
    const started = info.act !== undefined && before?.act?.at !== info.act.at
    if (before?.act?.k === 'aim' && info.act?.k !== 'aim' && lost === 0) sounds.play(monsterDef(info.kind).attack.kind === 'lob' ? 'hex/cast' : 'attack/shoot', from)
    // A goblin's jab or throw going, once it is drawn back, or a mummy's slam coming down once its arms are up: heard,
    // and its arms seen going (see `strikes`).
    for (const [drawn, going] of [['jab', 'thrust'], ['throw', 'hurl'], ['slam', 'smash']] as const) {
      if (before?.act?.k !== drawn || info.act?.k === drawn) continue
      this.strikes.set(info.id, { k: going, at: now, angle: before.act.angle })
      sounds.play(drawn === 'jab' ? 'attack/jab' : drawn === 'slam' ? 'attack/slam' : 'attack/thrust', from)
    }
    if (started && info.act?.k === 'slam') sounds.play('monster/raise', from)
    if (started && info.act?.k === 'swing') sounds.play('monster/raise', from)
    if (started && info.act?.k === 'charge') sounds.play('monster/charge', from)
    const attack = monsterDef(info.kind).attack
    if (before?.act?.k === 'swing' && info.act?.k !== 'swing') {
      sounds.play('attack/swing', from)
      if (attack.kind === 'blade') effects.enemySwish({ ...from, angle: before.act.angle, shape: 'arc', arc: attack.swing.arc, inner: 0.3, outer: (attack.swing.reach + PLAYER_HALF_SIZE) / SUB, width: 0, distance: 0, at: now, ms: MONSTER_SWISH_MS })
    }
    if (started && info.act?.k === 'dash') {
      sounds.play('attack/dash', from)
      if (attack.kind === 'blade') effects.enemySwish({ ...from, angle: info.act.angle, shape: 'band', arc: 0, inner: 0, outer: attack.charge.distance / SUB, width: attack.charge.width / SUB, distance: 0, at: now, ms: MONSTER_SWISH_MS })
    }
    // A blow landing (a goblin's jab, a mummy's slam): a red streak over the strip its jab covered, from where it
    // started its lunge; a red ring on the ground in front of a mummy where its slam came down, as far as it reached. (A
    // mummy's plain blow shows nothing on the ground: its arms swipe.)
    if (info.struck !== undefined && before !== undefined && before.struck !== info.struck) {
      const half = monsterDef(info.kind).halfSize
      if (attack.kind === 'spear') {
        const angle = before.act && 'angle' in before.act ? before.act.angle : monsterTracks.facingOf(info.id)
        effects.enemySwish({ ...from, angle, shape: 'band', arc: 0, inner: 0, outer: (half + attack.lunge + attack.reach) / SUB, width: JAB_WIDTH / SUB, distance: 0, at: now, ms: MONSTER_SWISH_MS })
      }
      if (attack.kind === 'melee' && before.act?.k !== 'slam') this.strikes.set(info.id, { k: 'swipe', at: now, angle: monsterTracks.facingOf(info.id) })
      if (attack.kind === 'melee' && attack.slam && before.act?.k === 'slam') {
        const outer = (attack.slam.radius + PLAYER_HALF_SIZE) / SUB
        effects.enemySwish({ ...from, angle: before.act.angle, shape: 'ring', arc: 0, inner: 0, outer, width: 0, distance: attack.slam.ahead / SUB, at: now, ms: MONSTER_SWISH_MS })
      }
    }
    if (info.act?.k === 'cast' && before?.act?.at !== info.act.at) sounds.play('cast', from)
    if (attack.kind === 'golem') this.golemHeard(info, before, from, now)
  }

  // The golem: each attack heard as it winds up (a creak as it raises a foot or a fist, a rising rumble as it draws a
  // boulder back or crouches to leap), each boulder heard thrown and its leap taking off; and each blow heard landing,
  // its arm or foot seen coming down (see `strikes`), and a red ring on the ground as far as it reached (a stomp's round
  // it, a swing's blow's and a leap's where they came down).
  private golemHeard(info: MonsterInfo, before: MonsterInfo | undefined, from: { x: number; y: number }, now: number): void {
    const { sounds } = this.game
    const was = before?.act
    const act = info.act
    if (act && act.k !== 'cast' && was?.at !== act.at) {
      if (act.k === 'stomp' || act.k === 'pound' || act.k === 'rockfall') sounds.play('monster/raise', from)
      if (act.k === 'launch' || act.k === 'leap') sounds.play('monster/charge', from)
      if (act.k === 'launched') sounds.play('attack/thrust', from)
      if (act.k === 'airborne') sounds.play('attack/dash', from)
    }
    if (!was || was.k === 'cast' || act?.at === was.at) return
    const half = PLAYER_HALF_SIZE / SUB
    const ring = (x: number, y: number, radius: number): void => this.effects.enemySwish({ x, y, angle: 0, shape: 'ring', arc: 0, inner: 0, outer: radius / SUB + half, width: 0, distance: 0, at: now, ms: MONSTER_SWISH_MS })
    const to = was.to ? { x: was.to[0] / SUB, y: was.to[1] / SUB } : from
    const landed = (k: 'stamp' | 'pounded' | 'landed' | 'smash'): void => {
      this.strikes.set(info.id, { k, at: now, angle: was.angle })
      sounds.play('attack/slam', k === 'pounded' ? to : from)
    }
    if (was.k === 'stomp') {
      landed('stamp')
      ring(from.x, from.y, GOLEM_ATTACKS.stomp.radius)
    } else if (was.k === 'pound') {
      landed('pounded')
      ring(to.x, to.y, GOLEM_ATTACKS.swing.radius)
    } else if (was.k === 'airborne') {
      landed('landed')
      ring(to.x, to.y, GOLEM_ATTACKS.leap.radius)
    } else if (was.k === 'rockfall') landed('smash')
  }

  // A monster gone from near the player. Killed: the blow's number rises off it, and it falls over (a wisp does not: it
  // bursts). A wisp that is gone without being killed burst against someone.
  gone(id: number, died: number | undefined): void {
    this.actHeard.delete(id)
    const gone = this.game.monsterTracks.gone(id, died, performance.now(), (info) => info.kind !== 'frost-wisp')
    if (!gone) return
    if (died !== undefined) this.effects.creatureHurt(gone.spot, died, monsterSound(gone.info.kind))
    else if (gone.info.kind === 'frost-wisp') {
      const at = tilesOf(gone.spot)
      this.effects.spark(at.x, at.y, 0xcfeaff, performance.now())
      this.game.sounds.play('punch/stone', tilesOf(gone.spot))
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
    const { local, monsterTracks } = this.game
    const views: MonsterView[] = []
    for (const track of monsterTracks.at(tick)) {
      if (this.game.inFog(track.x / SUB, track.y / SUB)) continue
      const { info } = track
      const def = monsterDef(info.kind)
      // An attack faces its way; a boss that never moves (the frost lich) faces the player.
      const act = info.act
      const strike = this.strikes.get(track.id)
      const striking = !act && strike && now - strike.at < MONSTER_STRIKE_MS ? strike : undefined
      if (strike && !striking) this.strikes.delete(track.id)
      const facing = striking
        ? striking.angle
        : act && act.k !== 'cast'
          ? act.angle
          : def.boss && def.speed === 0
            ? Math.atan2(local.position.y - track.y, local.position.x - track.x)
            : monsterTracks.facingOf(track.id)
      views.push({
        id: track.id,
        kind: info.kind,
        x: track.x / SUB,
        y: track.y / SUB,
        size: def.size,
        facing,
        hurt: monsterTracks.isHurt(track.id, now),
        angry: info.angry === true && !def.boss,
        // Hurt (and not yet dead): its health bar (not a boss's, which has its own across the screen).
        ...(!def.boss && info.hp > 0 && info.hp < info.maxHp ? { health: info.hp / info.maxHp } : {}),
        ...(act ? { act: { k: act.k, progress: this.actProgress(info, now), ...(act.k === 'cast' ? { spell: act.spell } : {}) } } : {}),
        ...(striking ? { act: { k: striking.k, progress: (now - striking.at) / MONSTER_STRIKE_MS } } : {}),
        ...(info.fx?.includes('poison') ? { poisoned: true } : {}),
      })
    }
    for (const dead of monsterTracks.falling(now)) {
      views.push({ id: -dead.info.id, kind: dead.info.kind, x: dead.x, y: dead.y, size: monsterDef(dead.info.kind).size, facing: dead.facing, hurt: true, angry: false, dying: dead.fall })
    }
    return views
  }

  // Into a frame's attacks: what the monsters are doing that shows on the ground, and the blizzards blowing. A
  // skeleton's attacks show nothing on the ground as they come (its pose and its sounds give them away); dust is kicked
  // up behind one dashing. The frost lich casting shows, and so does where each of the golem's attacks will land (see
  // ground-marks.ts).
  drawActs(view: AttackView, now: number): void {
    const dust = now - this.lastDustAt > DUST_EVERY_MS
    if (dust) this.lastDustAt = now
    for (const { info, ...spot } of this.game.monsterTracks.drawn()) {
      const act = info.act
      if (!act) continue
      const attack = monsterDef(info.kind).attack
      const { x: cx, y: cy } = tilesOf(spot)
      const progress = this.actProgress(info, now)
      if (attack.kind === 'blade') {
        if (act.k === 'dash' && dust) this.effects.spark(cx - Math.cos(act.angle) * 0.3, cy - Math.sin(act.angle) * 0.3, 0xb8a68a, now)
      }
      if (act.k === 'cast') view.marks.push(...castMarks(cx, cy, act.spell, progress))
      // The golem's attack coming: where it will land.
      else if (attack.kind === 'golem') view.marks.push(...golemMarks(cx, cy, act, progress))
      // A blizzard coming: its snow gathering round the lich, as far as it will blow, thicker as the cast goes on.
      if (act.k === 'cast' && act.spell === 'blizzard') view.puffs.push(...blizzard(cx, cy, LICH_SPELLS.blizzard.radius / SUB, 0.15 + 0.45 * progress, now, info.id))
    }
    // Each blizzard blowing.
    const blizzards = this.blizzards
    for (let i = blizzards.length - 1; i >= 0; i--) if (now > blizzards[i].until) blizzards.splice(i, 1)
    for (const blowing of blizzards) {
      const fade = Math.min(1, (now - blowing.at) / 250, (blowing.until - now) / 400)
      view.puffs.push(...blizzard(blowing.x, blowing.y, blowing.radius, fade, now, Math.round(blowing.at)))
    }
  }

  // How far through what a monster is doing it is, 0 to 1 (from when the page heard of it).
  private actProgress(info: MonsterInfo, now: number): number {
    const heard = this.actHeard.get(info.id)
    return info.act && heard ? Math.min(1, (now - heard.heardAt) / Math.max(1, info.act.ticks * TICK_MS)) : 0
  }
}
