import {
  dungeonBlocks,
  floorDiv,
  GOLEM_ATTACKS,
  inBossHall,
  moveBox,
  PLAYER_HALF_SIZE,
  PYRAMID_HALL_SIDE,
  Rng,
  SUB,
  type IsSolid,
  type PlayerPosition,
} from '@factory/shared'
import type { Combat } from '../../combat/combat.ts'
import type { Monster } from '../mob.ts'
import type { Monsters } from './monsters.ts'
import { pursue } from '../steering.ts'

// The golem's fight, once it has started (see dungeons.ts for its hall in the pyramid, the door and the line across the
// hall's mouth). The golem walks after the player it is set on, and when it is ready attacks: close in (within
// `closeRange`), a stomp or a swing; further off, a launch or a leap (each picked at random, a half of the time). Each
// winds up first, in its own pose (nothing shows on the ground where it will land: the pages draw only it, from what it
// is doing, see MonsterAct), and nothing stops it once it has started:
// - a stomp: quick, a foot raised and brought down, hurting everyone round it;
// - a swing: 2 or 3 blows, in turn a straight one (a fist raised and slammed into the ground in front of it, lunging
//   forward the way it swings, hurting along a strip out in front) and a sweep (its arm drawn back to its side and
//   swept round, hurting everyone close round it): straight, sweep, and (at random) straight again; the first aimed at
//   the player as it winds up, each after afresh as the one before lands;
// - a launch: a boulder drawn back, then thrown at the player, and another, and another (`count`, `between` apart),
//   each aimed straight at them as it is thrown and then off by up to `miss` either way, at random;
// - a leap: it crouches, aimed where the player was a moment ago, leaps there, and crashes down, hurting everyone round
//   where it lands; it can attack again sooner after a leap than after anything else (`afterLeap`), so a leap runs on into
//   a stomp or a swing.
// And now and then (`rockfall`) it pounds the ground with both fists, and rocks fall from the ceiling in waves all over
// its hall (one where each player stands, and more anywhere), each shown on the ground before it lands; it fights on as
// they fall. The pounding is no attack of its own: it comes in between two, as soon as the rocks are due and the golem
// is not in the middle of one (it never cuts one short), and the time it waits between attacks runs on through it (so
// it holds the next attack up only if that comes due before it is done). The rocks come `faster` sooner each time,
// down to every `fastest`. Every number is the golem's `attack` in data/mobs/golem.json (see GolemAttacks), where to tweak them.
const ATTACKS = GOLEM_ATTACKS
const { stomp: STOMP, swing: SWING, launch: LAUNCH, leap: LEAP, rockfall: ROCKFALL } = ATTACKS
const SWEEP = SWING.sweep
// How many ticks a swing's lunge takes (the last of each blow's windup).
const LUNGE_TICKS = 6
// Tries at a spot in the hall for each rock before it is left out.
const ROCK_TRIES = 8

// What the fight needs from the room on a tick.
export type GolemContext = {
  tick: number
  // The copy of the pyramid the hall is in.
  slot: number
  monsters: Monsters
  combat: Combat
  hurtPlayer: (id: number, damage: number, from: PlayerPosition, knockback: number, pierce?: boolean) => void
  // What the golem cannot walk or leap into: the hall's walls, and the door.
  blocked: IsSolid
  // Where a player was `ago` ticks before (or is now), for aiming behind them.
  playerWas: (id: number, ago: number) => PlayerPosition | undefined
}

type Players = ReadonlyArray<{ id: number; position: PlayerPosition }>

export class GolemFight {
  // When it can next begin an attack, and next bring the rocks down, and how long after that the time after.
  private readyAt: number
  private rockfallAt: number
  private rockfallGap: number
  // A launch's boulders still to throw after the one in the air.
  private boulders = 0
  // The waves of rocks still to fall: when each comes.
  private wavesDue: number[] = []
  // How many of a swing's blows are still to come after the one under way, and how many have come before it (the
  // even ones straight, the odd ones sweeps).
  private blowsLeft = 0
  private blowsDone = 0
  // Where a leap took off from (units).
  private leapFrom = { x: 0, y: 0 }

  constructor(
    start: number,
    private readonly rng: Rng,
  ) {
    this.readyAt = start + ATTACKS.firstAttack
    this.rockfallAt = start + ROCKFALL.first
    this.rockfallGap = ROCKFALL.every
  }

  // It calls nothing up (see LichFight's).
  calledUp(): number[] {
    return []
  }

  // A tick of the fight, with the players in the golem's rooms: what the golem does, and the rocks due falling (the
  // first wave as it pounds the ground).
  step(context: GolemContext, golem: Monster, players: Players): void {
    this.act(context, golem, players)
    while (this.wavesDue.length > 0 && context.tick >= this.wavesDue[0]) {
      this.wavesDue.shift()
      this.rocks(context, golem, players)
    }
  }

  private act(context: GolemContext, golem: Monster, players: Players): void {
    const { tick } = context
    const target = players.find((player) => player.id === golem.target) ?? players[0]
    if (golem.fight.act) {
      this.carryOn(context, golem, target, players)
      return
    }
    if (!target) return
    const prey = target.position
    if (tick >= this.rockfallAt) {
      golem.fight.act = { k: 'rockfall', at: tick, until: tick + ROCKFALL.windup, angle: Math.atan2(prey.y - golem.y, prey.x - golem.x) }
      this.rockfallAt = tick + ROCKFALL.windup + this.rockfallGap
      this.rockfallGap = Math.max(ROCKFALL.fastest, this.rockfallGap - ROCKFALL.faster)
      return
    }
    if (tick >= this.readyAt) {
      this.begin(context, golem, target)
      return
    }
    // Between attacks: after the player.
    pursue(golem, golem.def.halfSize, prey.x, prey.y, golem.def.speed, golem.def.halfSize + PLAYER_HALF_SIZE, context.blocked, tick)
  }

  // Which attack it begins, by how far the player is.
  private begin(context: GolemContext, golem: Monster, target: { id: number; position: PlayerPosition }): void {
    const { tick } = context
    const prey = target.position
    const angle = Math.atan2(prey.y - golem.y, prey.x - golem.x)
    const close = Math.hypot(prey.x - golem.x, prey.y - golem.y) <= ATTACKS.closeRange
    const either = this.rng.next() < 0.5
    if (close && either) {
      golem.fight.act = { k: 'stomp', at: tick, until: tick + STOMP.windup, angle }
    } else if (close) {
      this.blowsLeft = SWING.blows.min + this.rng.nextInt(SWING.blows.max - SWING.blows.min + 1) - 1
      this.blowsDone = 0
      golem.fight.act = { k: 'pound', at: tick, until: tick + SWING.windup, angle, to: this.blowAt(golem, angle) }
    } else if (either) {
      this.boulders = LAUNCH.count - 1
      golem.fight.act = { k: 'launch', at: tick, until: tick + LAUNCH.windup, angle }
    } else {
      const to = this.landing(context, golem, target.id)
      golem.fight.act = { k: 'leap', at: tick, until: tick + LEAP.windup, angle: Math.atan2(to.y - golem.y, to.x - golem.x), to }
    }
  }

  // An attack under way: its windup, then what it does.
  private carryOn(context: GolemContext, golem: Monster, target: { id: number; position: PlayerPosition } | undefined, players: Players): void {
    const { tick } = context
    const act = golem.fight.act!
    switch (act.k) {
      case 'stomp':
        if (tick < act.until) return
        this.hurtRound(context, players, golem, STOMP.radius, STOMP.damage, STOMP.knockback)
        return this.done(context, golem)
      case 'pound': {
        // Lunging the way it swings over the last LUNGE_TICKS of its windup (smoothly, as its fist comes down), then
        // sweeping the strip straight out in front of it.
        const lunging = Math.min(LUNGE_TICKS, act.until - act.at)
        const step = tick - (act.until - lunging)
        if (step > 0 && step <= lunging) {
          const share = (n: number): number => Math.round((SWING.lunge * n) / lunging)
          const by = share(step) - share(step - 1)
          Object.assign(golem, moveBox(golem, Math.round(Math.cos(act.angle) * by), Math.round(Math.sin(act.angle) * by), golem.def.halfSize, context.blocked))
        }
        if (tick < act.until) return
        this.hurtAlong(context, players, golem, act.angle, golem.def.halfSize + SWING.reach, SWING.width, SWING.damage, SWING.knockback)
        return this.nextBlow(context, golem, target, act.angle)
      }
      case 'sweep':
        // Its arm swept round, low, through everyone close round it.
        if (tick < act.until) return
        this.hurtRound(context, players, golem, SWEEP.radius, SWEEP.damage, SWEEP.knockback)
        return this.nextBlow(context, golem, target, act.angle)
      case 'launch':
        // It turns to face the player as it draws the boulder back, and throws it.
        if (target) act.angle = Math.atan2(target.position.y - golem.y, target.position.x - golem.x)
        if (tick < act.until) return
        return this.throwBoulder(context, golem, target)
      case 'launched':
        if (target) act.angle = Math.atan2(target.position.y - golem.y, target.position.x - golem.x)
        if (tick < act.until) return
        if (this.boulders <= 0) return this.done(context, golem)
        this.boulders--
        return this.throwBoulder(context, golem, target)
      case 'leap': {
        if (target) {
          act.to = this.landing(context, golem, target.id)
          act.angle = Math.atan2(act.to.y - golem.y, act.to.x - golem.x)
        }
        if (tick < act.until) return
        this.leapFrom = { x: golem.x, y: golem.y }
        golem.fight.act = { k: 'airborne', at: tick, until: tick + LEAP.air, angle: act.angle, to: act.to }
        return
      }
      case 'airborne': {
        // Through the air from where it took off to where it lands, kept out of the walls.
        const to = act.to ?? golem
        const done = Math.min(1, (tick - act.at) / Math.max(1, act.until - act.at))
        const x = this.leapFrom.x + (to.x - this.leapFrom.x) * done
        const y = this.leapFrom.y + (to.y - this.leapFrom.y) * done
        Object.assign(golem, moveBox(golem, Math.round(x - golem.x), Math.round(y - golem.y), golem.def.halfSize, context.blocked))
        if (tick < act.until) return
        this.hurtRound(context, players, golem, LEAP.radius, LEAP.damage, LEAP.knockback)
        return this.done(context, golem, ATTACKS.afterLeap)
      }
      case 'rockfall': {
        if (tick < act.until) return
        const waves = ROCKFALL.waves.min + this.rng.nextInt(ROCKFALL.waves.max - ROCKFALL.waves.min + 1)
        for (let wave = 0; wave < waves; wave++) this.wavesDue.push(tick + wave * ROCKFALL.between)
        this.wavesDue.sort((a, b) => a - b)
        // (Its wait for the next attack ran on all the while: see `act`.)
        golem.fight.act = undefined
        return
      }
      default:
        golem.fight.act = undefined
    }
  }

  // A boulder thrown: straight at the player (or on the way it faces, with none), then off by up to `miss` either way.
  // It stands `between` (at least a tick) before the next; after the last, `between` and then its `cooldown`.
  private throwBoulder(context: GolemContext, golem: Monster, target: { position: PlayerPosition } | undefined): void {
    const { tick } = context
    const aim = target ? Math.atan2(target.position.y - golem.y, target.position.x - golem.x) : (golem.fight.act?.angle ?? 0)
    const angle = aim + (this.rng.next() * 2 - 1) * LAUNCH.miss
    const ttl = Math.max(1, Math.ceil(LAUNCH.range / Math.max(1, LAUNCH.speed)))
    const out = golem.def.halfSize
    context.combat.hostileShot(
      LAUNCH.item,
      Math.round(golem.x + Math.cos(angle) * out),
      Math.round(golem.y + Math.sin(angle) * out),
      angle,
      LAUNCH.speed,
      LAUNCH.damage,
      ttl,
      LAUNCH.width,
    )
    golem.fight.act = { k: 'launched', at: tick, until: tick + Math.max(1, LAUNCH.between), angle }
  }

  // A swing's blow landed: the next, `between` on, aimed afresh at the player (straight after a sweep, a sweep after a
  // straight one), or the swing is done.
  private nextBlow(context: GolemContext, golem: Monster, target: { position: PlayerPosition } | undefined, was: number): void {
    if (this.blowsLeft <= 0) return this.done(context, golem)
    this.blowsLeft--
    this.blowsDone++
    const { tick } = context
    const angle = target ? Math.atan2(target.position.y - golem.y, target.position.x - golem.x) : was
    golem.fight.act =
      this.blowsDone % 2 === 1
        ? { k: 'sweep', at: tick, until: tick + SWING.between, angle }
        : { k: 'pound', at: tick, until: tick + SWING.between, angle, to: this.blowAt(golem, angle) }
  }

  // An attack over: it can begin another `wait` later.
  private done(context: GolemContext, golem: Monster, wait = ATTACKS.cooldown): void {
    golem.fight.act = undefined
    this.readyAt = context.tick + wait
  }

  // Where a swing's fist comes down, aimed along `angle` from where the golem stands: as far as it lunges, and its reach
  // on from there.
  private blowAt(golem: Monster, angle: number): { x: number; y: number } {
    const out = SWING.lunge + SWING.reach
    return { x: Math.round(golem.x + Math.cos(angle) * out), y: Math.round(golem.y + Math.sin(angle) * out) }
  }

  // Where a leap at a player comes down: where they were `lead` ago, no further than its range.
  private landing(context: GolemContext, golem: Monster, id: number): { x: number; y: number } {
    const was = context.playerWas(id, LEAP.lead) ?? golem
    const away = Math.hypot(was.x - golem.x, was.y - golem.y)
    const share = away > LEAP.range ? LEAP.range / away : 1
    return { x: Math.round(golem.x + (was.x - golem.x) * share), y: Math.round(golem.y + (was.y - golem.y) * share) }
  }

  // Hurts everyone in a strip straight out from a point along `angle`, `length` long and `width` across (units),
  // knocking them away from the point.
  private hurtAlong(
    context: GolemContext,
    players: Players,
    at: { x: number; y: number },
    angle: number,
    length: number,
    width: number,
    damage: number,
    knockback: number,
  ): void {
    const from = { x: Math.round(at.x), y: Math.round(at.y) }
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (const player of players) {
      const dx = player.position.x - from.x
      const dy = player.position.y - from.y
      const along = dx * cos + dy * sin
      const side = -dx * sin + dy * cos
      if (along >= -PLAYER_HALF_SIZE && along <= length + PLAYER_HALF_SIZE && Math.abs(side) <= width / 2 + PLAYER_HALF_SIZE)
        context.hurtPlayer(player.id, damage, from, knockback)
    }
  }

  // Hurts everyone within `radius` of a point, knocking them away from it.
  private hurtRound(context: GolemContext, players: Players, at: { x: number; y: number }, radius: number, damage: number, knockback: number): void {
    const from = { x: Math.round(at.x), y: Math.round(at.y) }
    for (const player of players) {
      if (Math.hypot(player.position.x - from.x, player.position.y - from.y) <= radius + PLAYER_HALF_SIZE)
        context.hurtPlayer(player.id, damage, from, knockback)
    }
  }

  // A wave of rocks: one where each player stands, and `rocks` more anywhere on the hall's floor.
  private rocks(context: GolemContext, golem: Monster, players: Players): void {
    const fall = (x: number, y: number): void => context.combat.icicle(ROCKFALL.item, x, y, ROCKFALL.warning, ROCKFALL.radius, ROCKFALL.damage)
    for (const player of players) fall(player.position.x, player.position.y)
    // Anywhere in the square round the hall's middle (where the golem keeps) that is its floor.
    const half = (PYRAMID_HALL_SIDE / 2) * SUB
    for (let i = 0; i < ROCKFALL.rocks; i++) {
      for (let attempt = 0; attempt < ROCK_TRIES; attempt++) {
        const x = Math.round(golem.fight.homeX + (this.rng.next() * 2 - 1) * half)
        const y = Math.round(golem.fight.homeY + (this.rng.next() * 2 - 1) * half)
        const tx = floorDiv(x, SUB)
        const ty = floorDiv(y, SUB)
        if (!inBossHall(context.slot, tx, ty) || dungeonBlocks(tx, ty)) continue
        fall(x, y)
        break
      }
    }
  }
}
