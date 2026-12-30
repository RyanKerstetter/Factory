import {
  dungeonBlocks,
  floorDiv,
  GOLEM_ATTACKS,
  inBossHall,
  laserAngle,
  laserReach,
  laserTicks,
  PLAYER_HALF_SIZE,
  PYRAMID_HALL_SIDE,
  Rng,
  SUB,
  type IsSolid,
  type LaserWay,
  type PlayerPosition,
} from '@factory/shared'
import type { Combat } from '../../combat/combat.ts'
import type { Monster } from '../mob.ts'
import type { Monsters } from './monsters.ts'
import { pursue } from '../steering.ts'

// The golem's fight, once it has started (see dungeons.ts for its hall in the pyramid, the door and the line across the
// hall's mouth). The golem walks after the player it is set on, and when it is ready attacks: close in (within
// `closeRange`), gravel or a stomp; further off, a launch or the laser (which of the two at random, by
// their `chance`).
// Each winds up first, in its own pose (the pages draw it from what it is doing, see MonsterAct: only the laser's
// line and the ground splitting after a stomp show where), and nothing stops it once it has started:
// - gravel: it scoops some up, then flings it in a fan at where the player was a moment before (`behind`), each bit a
//   shot of its own, so a player on the move is not where it goes; then it scoops and flings again at each other player
//   within the gravel's range, a moment (`between`) apart;
// - a stomp: a foot raised and stamped down, hurting everyone close round it; the ground splits open from there (the
//   pages draw the cracks), and a moment after the earthquake hurts everyone still within the cracks' reach, further out
//   than the stomp's;
// - a launch: a boulder drawn back, then thrown at the player, and another, and another (`count`, `between` apart),
//   each aimed straight at them as it is thrown and then off by up to `miss` either way, at random; then `others` more
//   at each other player in the fight, after a `pause`;
// - the laser: its core glows, aimed `lead` to one side of the player (either, at random) and following them, then a
//   beam fires from it and turns towards them and on past, `turn` round, speeding up as it starts and slowing as it
//   ends, the golem standing still, hurting each player it passes over, once a pass. At its fastest it turns as fast as a player running round `outrun` from it goes round (`laserSpin`), so
//   closer than that they can keep ahead of it, and further out it catches them.
// And now and then (`rockfall`) it pounds the ground with both fists, and rocks fall from the ceiling in waves all over
// its hall (one where each player stands, and more anywhere), each shown on the ground before it lands; it fights on as
// they fall. The pounding is no attack of its own: it comes in between two, as soon as the rocks are due and the golem
// is not in the middle of one (it never cuts one short), and the time it waits between attacks runs on through it (so
// it holds the next attack up only if that comes due before it is done). The rocks come `faster` sooner each time, down
// to every `fastest`. Every number is the golem's `attack` in data/creatures/mobs/golem.json (see GolemAttacks), where
// to tweak them.
const ATTACKS = GOLEM_ATTACKS
const { gravel: GRAVEL, stomp: STOMP, launch: LAUNCH, laser: LASER, rockfall: ROCKFALL } = ATTACKS
const QUAKE = STOMP.quake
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
  // What the golem cannot walk into: the hall's walls, and the door.
  blocked: IsSolid
  // Where a player was `ago` ticks before (or is now), for aiming behind them.
  playerWas: (id: number, ago: number) => PlayerPosition | undefined
}

type Players = ReadonlyArray<{ id: number; position: PlayerPosition }>

const times = (count: number, id: number): number[] => Array.from({ length: count }, () => id)

export class GolemFight {
  // When it can next begin an attack, and next bring the rocks down, and how long after that the time after.
  private readyAt: number
  private rockfallAt: number
  private rockfallGap: number
  // Whom the throws of the gravel or launch under way are at, in turn (players' IDs, one for each throw still to come,
  // the one it is winding up first).
  private throwsAt: number[] = []
  // The waves of rocks still to fall: when each comes.
  private wavesDue: number[] = []
  // Who the laser firing now has hurt (once a pass each).
  private readonly lasered = new Set<number>()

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
      this.begin(context, golem, target, players)
      return
    }
    // Between attacks: after the player.
    pursue(golem, golem.def.halfSize, prey.x, prey.y, golem.def.speed, golem.def.halfSize + PLAYER_HALF_SIZE, context.blocked, tick)
  }

  // Which attack it begins, by how far the player is.
  private begin(context: GolemContext, golem: Monster, target: { id: number; position: PlayerPosition }, players: Players): void {
    const { tick } = context
    const prey = target.position
    const angle = Math.atan2(prey.y - golem.y, prey.x - golem.x)
    const close = Math.hypot(prey.x - golem.x, prey.y - golem.y) <= ATTACKS.closeRange
    const [first, second] = close ? [GRAVEL, STOMP] : [LAUNCH, LASER]
    const isFirst = this.rng.next() * (first.chance + second.chance) < first.chance
    if (close && isFirst) {
      const near = players.filter(({ position }) => Math.hypot(position.x - golem.x, position.y - golem.y) <= golem.def.halfSize + GRAVEL.range)
      this.throwsAt = [target.id, ...near.map(({ id }) => id).filter((id) => id !== target.id)]
      golem.fight.act = { k: 'gravel', at: tick, until: tick + GRAVEL.windup, angle }
    } else if (close) {
      golem.fight.act = { k: 'stomp', at: tick, until: tick + STOMP.windup, angle }
    } else if (isFirst) {
      const others = players.filter(({ id }) => id !== target.id)
      this.throwsAt = [...times(LAUNCH.count, target.id), ...others.flatMap(({ id }) => times(LAUNCH.others, id))]
      golem.fight.act = { k: 'launch', at: tick, until: tick + LAUNCH.windup, angle }
    } else {
      const way = this.rng.next() * 100 < LASER.clockwise ? 1 : -1
      golem.fight.act = { k: 'laser', at: tick, until: tick + LASER.windup, angle: angle - way * LASER.lead, way }
    }
  }

  // An attack under way: its windup, then what it does.
  private carryOn(context: GolemContext, golem: Monster, target: { id: number; position: PlayerPosition } | undefined, players: Players): void {
    const { tick } = context
    const act = golem.fight.act!
    switch (act.k) {
      case 'gravel':
        // It turns to face the player as it scoops, and flings it.
        this.face(golem, act, players)
        if (tick < act.until) return
        this.throwGravel(context, golem, this.nextThrow(players))
        this.throwsAt.shift()
        if (!this.nextThrow(players)) return this.done(context, golem)
        golem.fight.act = { k: 'gravel', at: tick, until: tick + GRAVEL.between, angle: act.angle }
        return
      case 'stomp':
        // Its foot down: everyone close round it is hurt, and the ground starts to split.
        if (tick < act.until) return
        this.hurtRound(context, players, golem, STOMP.radius, STOMP.damage, STOMP.knockback)
        golem.fight.act = { k: 'quake', at: tick, until: tick + QUAKE.after, angle: act.angle }
        return
      case 'quake':
        if (tick < act.until) return
        this.hurtRound(context, players, golem, QUAKE.radius, QUAKE.damage, QUAKE.knockback)
        return this.done(context, golem)
      case 'launch':
        // It turns to face the player as it draws the boulder back, and throws it.
        this.face(golem, act, players)
        if (tick < act.until) return
        return this.throwBoulder(context, golem, players)
      case 'launched':
        this.face(golem, act, players)
        if (tick < act.until) return
        if (!this.nextThrow(players)) return this.done(context, golem)
        return this.throwBoulder(context, golem, players)
      case 'laser':
        // Aimed its lead short of the player, the way it will turn, following them, until it fires.
        if (target) act.angle = Math.atan2(target.position.y - golem.y, target.position.x - golem.x) - (act.way ?? 1) * LASER.lead
        if (tick < act.until) return
        this.lasered.clear()
        golem.fight.act = { k: 'lasing', at: tick, until: tick + Math.max(1, Math.ceil(laserTicks())), angle: act.angle, way: act.way }
        return
      case 'lasing':
        this.burn(context, golem, act, players)
        if (tick < act.until) return
        return this.done(context, golem)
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

  // Who the next throw is at, passing over those no longer in the fight (undefined: none left).
  private nextThrow(players: Players): Players[number] | undefined {
    while (this.throwsAt.length > 0) {
      const found = players.find(({ id }) => id === this.throwsAt[0])
      if (found) return found
      this.throwsAt.shift()
    }
    return undefined
  }

  // Turns it to face whoever its next throw is at.
  private face(golem: Monster, act: { angle: number }, players: Players): void {
    const at = this.nextThrow(players)?.position
    if (at) act.angle = Math.atan2(at.y - golem.y, at.x - golem.x)
  }

  // A boulder thrown: straight at the player (or on the way it faces, with none), then off by up to `miss` either way.
  // It stands `between` (at least a tick) before the next, or `pause` if that is at someone else; after the last,
  // `between` and then its `cooldown`.
  private throwBoulder(context: GolemContext, golem: Monster, players: Players): void {
    const { tick } = context
    const target = this.nextThrow(players)
    this.throwsAt.shift()
    const next = this.nextThrow(players)
    const wait = next && next.id !== target?.id ? LAUNCH.pause : LAUNCH.between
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
    golem.fight.act = { k: 'launched', at: tick, until: tick + Math.max(1, wait), angle }
  }

  // Gravel flung: `count` bits, fanned evenly `arc` wide about where the target was `behind` before (where they are, if
  // that is not known; the way it faces, with no target).
  private throwGravel(context: GolemContext, golem: Monster, target: { id: number; position: PlayerPosition } | undefined): void {
    const was = target ? (context.playerWas(target.id, GRAVEL.behind) ?? target.position) : undefined
    const aim = was ? Math.atan2(was.y - golem.y, was.x - golem.x) : (golem.fight.act?.angle ?? 0)
    const ttl = Math.max(1, Math.ceil(GRAVEL.range / Math.max(1, GRAVEL.speed)))
    const out = golem.def.halfSize
    for (let i = 0; i < GRAVEL.count; i++) {
      const angle = aim + GRAVEL.arc * (GRAVEL.count === 1 ? 0 : i / (GRAVEL.count - 1) - 0.5)
      const x = Math.round(golem.x + Math.cos(angle) * out)
      const y = Math.round(golem.y + Math.sin(angle) * out)
      context.combat.hostileShot(GRAVEL.item, x, y, angle, GRAVEL.speed, GRAVEL.damage, ttl, GRAVEL.width)
    }
  }

  // A tick of the laser firing: everyone it passes over (between where the beam was last tick and where it is now, or
  // within its width of it now), out to the hall's walls (see `laserReach`), is hurt, once a pass. Right beside the
  // golem is no shelter; behind a wall is.
  private burn(context: GolemContext, golem: Monster, act: { angle: number; at: number; way?: LaserWay }, players: Players): void {
    const elapsed = context.tick - act.at
    if (elapsed <= 0) return
    const now = laserAngle(act, elapsed)
    const before = laserAngle(act, elapsed - 1)
    const cos = Math.cos(now)
    const sin = Math.sin(now)
    for (const player of players) {
      if (this.lasered.has(player.id)) continue
      const dx = player.position.x - golem.x
      const dy = player.position.y - golem.y
      const away = Math.hypot(dx, dy)
      if (away > LASER.length + PLAYER_HALF_SIZE) continue
      // Swept over since last tick: its bearing between the beam's two angles (going the way it turns).
      const way = act.way ?? 1
      const turned = (((way * (Math.atan2(dy, dx) - before)) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      const swept = turned <= way * (now - before)
      // Or within the beam's width of it now, in front of the golem.
      const along = dx * cos + dy * sin
      const side = Math.abs(-dx * sin + dy * cos)
      const touching = along >= -PLAYER_HALF_SIZE && side <= LASER.width / 2 + PLAYER_HALF_SIZE
      if (!swept && !touching) continue
      // As far as the beam reaches their way before a wall stops it.
      if (away > laserReach(golem.x, golem.y, Math.atan2(dy, dx), (x, y) => Boolean(context.blocked(x, y))) + PLAYER_HALF_SIZE) continue
      this.lasered.add(player.id)
      context.hurtPlayer(player.id, LASER.damage, { x: golem.x, y: golem.y }, 0)
    }
  }

  // An attack over: it can begin another its `cooldown` later.
  private done(context: GolemContext, golem: Monster): void {
    golem.fight.act = undefined
    this.readyAt = context.tick + ATTACKS.cooldown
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
