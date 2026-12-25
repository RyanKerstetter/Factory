import { moveBox, PLAYER_HALF_SIZE, SUB, TPS, type Hunt, type PlayerPosition, type Roll } from '@factory/shared'
import { isAdult, onRope, type Animal } from '../mob.ts'
import { callOthers, lookRound, stepBlow, type LookRules } from '../hunting.ts'
import { sightClear, straightClear } from '../steering.ts'
import type { AnimalContext, Herd } from './animal-context.ts'

// How the hostile animals hunt players (a wolf, a spider, a scarab: see `hunt` in its file in data/mobs), as every hunter
// does (see hunting.ts), their own way: a hostile one goes for a player who comes onto its ground (one it can see,
// within its `aggroRadius`) or hurts it, and its pack with it, and bites them until they are knocked out, have gone, or
// it cannot get at them (see UNREACHABLE_TICKS). A pack that flanks (wolves) spreads out round its prey and darts in
// from different sides, falling back between bites and when hit; a roller (a scarab) curls up now and then and rolls
// through its prey. A hunter whose straight way to where it is going is blocked (a wall, a fence, a tree) finds a way
// round (see steering.ts). And the bulls of a herd with them (see `guard`) go for a player who hurts one of it.

// A hunter that cannot get at its prey (behind a fence, over water) gives up: one that has not closed on them (come
// CLOSER_BY nearer than it was, counting from where they got to if they got further away) and not bitten them for
// UNREACHABLE_TICKS lets them be, and leaves them alone for
// IGNORE_TICKS after (unless they hurt it), so a penned wolf goes back to eating and breeding.
const UNREACHABLE_TICKS = 8 * TPS
const IGNORE_TICKS = 30 * TPS
const CLOSER_BY = SUB / 2
// How far a bite knocks a player back (units).
const BITE_KNOCKBACK = SUB / 3
// Flanking: the pack spreads round its prey FLANK_RING tiles out, at least FLANK_SPREAD radians apart (or evenly all
// the way round, for a big pack), and one darts in to bite once it is within FLANK_LUNGE tiles of its place there.
const FLANK_RING = 3.2
const FLANK_SPREAD = 1.25
const FLANK_LUNGE = 1.6

export class AnimalHunting {
  constructor(private readonly herd: Herd) {}

  // How a hostile one looks round (see hunting.ts): after someone, it lets them be only once they have gone from the game
  // (see `chase` for the rest); else it goes for a player it can see, close by (not one it could not get at, a while
  // ago), and calls its pack at once (see `rouse`).
  private readonly looking: LookRules<Animal, AnimalContext> = {
    keepAfter: (_context, animal, prey) => {
      if (prey) return
      animal.target = 0
      this.herd.giveUp(animal)
    },
    reach: (_context, animal) => animal.def.hunt?.aggroRadius,
    notices: (context, animal, player) => !this.ignores(animal, player.id, context.tick) && sightClear(animal, player.position),
    goFor: (context, animal, player) => this.rouse(animal, player.id, context.tick),
    ties: 'last',
  }

  // A hostile animal watching for players: it goes for one who comes near, and never gives them up (see `chase`) until
  // they are gone from the game, or it cannot get at them.
  watch(context: AnimalContext, animal: Animal): void {
    if (!animal.def.hunt) return
    lookRound(context, animal, this.looking)
  }

  // A hostile animal goes for a player, by itself.
  private hunt(animal: Animal, playerId: number, tick: number): void {
    if (animal.target !== playerId) animal.hunt.chase = undefined
    animal.target = playerId
    animal.life.goal = { k: 'hunt' }
    animal.life.fleeUntil = 0
    animal.life.decideAt = tick + TPS
  }

  // A hostile animal goes for a player, and so does its pack: every one of its kind within `packRadius` of it (or of
  // one of the others roused) that is not after someone already.
  // Not one that is letting that player be (it could not get at them), unless it is the one hurt (`hurt`).
  private rouse(animal: Animal, playerId: number, tick: number, hurt = false): void {
    const hunt = animal.def.hunt
    if (!hunt) return
    if (hurt) animal.hunt.ignoring = undefined
    this.hunt(animal, playerId, tick)
    callOthers(
      animal,
      () => this.herd.list(),
      (other, from) =>
        other.def === animal.def &&
        other.target === 0 &&
        !onRope(other) &&
        !this.ignores(other, playerId, tick) &&
        Math.hypot(other.x - from.x, other.y - from.y) <= hunt.packRadius,
      (other) => this.hunt(other, playerId, tick),
      true,
    )
  }

  // Whether a hunter is letting a player be, having not been able to get at them a while ago.
  private ignores(animal: Animal, playerId: number, tick: number): boolean {
    return animal.hunt.ignoring !== undefined && animal.hunt.ignoring.player === playerId && tick < animal.hunt.ignoring.until
  }

  // A player has been knocked out: every hunter after them stops, and goes back to what it was doing.
  forgetPlayer(playerId: number): void {
    for (const animal of this.herd.list()) {
      if (animal.target !== playerId) continue
      if (animal.hunt.guarding) {
        this.standDown(animal)
        continue
      }
      animal.target = 0
      animal.hunt.chase = undefined
      animal.hunt.roll = undefined
      animal.hunt.rollReadyAt = undefined
      this.herd.giveUp(animal)
    }
  }

  // A hostile animal hurt (not on a rope) goes for whoever hurt it (`by`), and calls its pack; one of a herd with bulls
  // hurt by a player calls its bulls on them (see `callBulls`). Gives whether it is now after them, so it does not run
  // (nor does a bull so angered, one hurt itself).
  hurt(animal: Animal, tick: number, by: number): boolean {
    const hunt = animal.def.hunt
    if (hunt && !onRope(animal)) {
      // Hurt, it goes for whoever hurt it, and calls the others of its kind near it (even one already on a chase);
      // but it does not bite again until its recoil is over (after any stun), and a flanker backs off meanwhile.
      if (by !== 0) this.rouse(animal, by, tick, true)
      animal.hunt.roll = undefined
      const until = Math.max(tick, animal.stunnedUntil) + hunt.recoil
      animal.hunt.recoilUntil = until
      animal.readyAt = Math.max(animal.readyAt, until)
      return true
    }
    // Hurt by a player, a cow calls its herd's bulls on them; a bull so angered (one hurt itself) does not run.
    if (animal.def.guard && by !== 0 && !onRope(animal)) {
      this.callBulls(animal, by, tick)
      if (animal.hunt.guarding) return true
    }
    return false
  }

  // A hunter that has come no nearer its prey and not bitten them for UNREACHABLE_TICKS gives up on them, and lets them
  // be for IGNORE_TICKS. Gives whether it gave up.
  private giveUpIfStuck(animal: Animal, prey: PlayerPosition, tick: number): boolean {
    const distance = Math.hypot(prey.x - animal.x, prey.y - animal.y)
    const chase = (animal.hunt.chase ??= { from: distance, since: tick })
    if (distance < chase.from - CLOSER_BY) {
      chase.from = distance
      chase.since = tick
    } else if (distance > chase.from) chase.from = distance
    if (tick - chase.since < UNREACHABLE_TICKS) return false
    animal.hunt.ignoring = { player: animal.target, until: tick + IGNORE_TICKS }
    animal.target = 0
    animal.hunt.chase = undefined
    this.herd.giveUp(animal)
    return true
  }

  // A hunt going on (its goal `hunt`): after its prey, to bite them, its own way.
  chase(context: AnimalContext, animal: Animal): void {
    const hunt = animal.def.hunt
    const target = context.players.find((player) => player.id === animal.target)
    if (!hunt || !target) {
      animal.target = 0
      animal.hunt.roll = undefined
      animal.hunt.rollReadyAt = undefined
      this.herd.giveUp(animal)
      return
    }
    // Curled up to roll, or rolling: it carries on with that.
    if (animal.hunt.roll && hunt.roll) {
      this.rolling(context, animal, hunt, hunt.roll)
      return
    }
    // Chase, and bite when close enough; but not for ever at what it cannot get at (see UNREACHABLE_TICKS). A flanker
    // goes to its place round the prey first, and darts in from there when it can bite, falling back to it after.
    animal.life.stuck = 0
    if (this.giveUpIfStuck(animal, target.position, context.tick)) return
    // Just hit, a flanker (a wolf) backs away from the prey, out to the flanking ring on its own side, until its recoil
    // is over. Anything else (a scarab) keeps coming, only not biting until then (see `damage`).
    if (hunt.flank && context.tick < (animal.hunt.recoilUntil ?? 0)) {
      const away = Math.atan2(animal.y - target.position.y, animal.x - target.position.x)
      const back = {
        x: Math.round(target.position.x + Math.cos(away) * FLANK_RING * SUB),
        y: Math.round(target.position.y + Math.sin(away) * FLANK_RING * SUB),
      }
      this.herd.pursue(context, animal, back.x, back.y, hunt.pace, 0.25 * SUB)
      animal.life.stuck = 0
      return
    }
    // A roller chases and bites like any hunter for a while, then rolls at its prey from where it is (see `roll` in
    // its hunt).
    if (hunt.roll) {
      if (animal.hunt.rollReadyAt === undefined) this.planRoll(animal, hunt.roll, context.tick)
      if (context.tick >= animal.hunt.rollReadyAt!) {
        this.rollAt(context, animal, target.position, hunt.roll)
        return
      }
    }
    // Flanking only in the open: with something in the way, it finds its way to the prey first.
    if (hunt.flank && straightClear(animal, target.position.x, target.position.y, this.herd.blockedFor(animal, context))) {
      const place = this.flankPlace(animal, target.position)
      const fromPlace = Math.hypot(place.x - animal.x, place.y - animal.y)
      const ready = context.tick >= animal.readyAt
      const close = Math.hypot(target.position.x - animal.x, target.position.y - animal.y) <= (FLANK_RING + FLANK_LUNGE) * SUB
      if (!ready || (fromPlace > FLANK_LUNGE * SUB && !close)) {
        this.herd.pursue(context, animal, place.x, place.y, hunt.pace, 0.25 * SUB)
        animal.life.stuck = 0
        return
      }
    }
    this.closeAndBite(context, animal, target, hunt, hunt.pace)
  }

  // A bull after whoever hurt its herd (its goal `guard`): fast at first, then slower; it calms down and walks back once
  // they are more than its leash away (or gone, or it is put on a rope).
  guard(context: AnimalContext, animal: Animal): void {
    const guard = animal.def.guard
    const target = context.players.find((player) => player.id === animal.target)
    const since = animal.hunt.guarding?.since
    if (!guard || since === undefined || !target || onRope(animal) || Math.hypot(target.position.x - animal.x, target.position.y - animal.y) > guard.leash) {
      this.standDown(animal)
      return
    }
    animal.life.stuck = 0
    this.closeAndBite(context, animal, target, guard, context.tick - since < guard.fast ? guard.pace : guard.slowPace)
  }

  // Goes after a player at `pace`, and bites (or butts) them from up close: its own size, the player's, and its reach
  // between them. Begun once they are in reach (drawing back for its windup, keeping after them meanwhile), the bite goes
  // through at its end even if they have got out of reach since (see BLOW_GOES_THROUGH); only a hit during the windup
  // stops it (see `damage`).
  private closeAndBite(
    context: AnimalContext,
    animal: Animal,
    target: AnimalContext['players'][number],
    attack: { reach: number; cooldown: number; damage: number; windup: number },
    pace: number,
  ): void {
    const biteRange = animal.def.halfSize + PLAYER_HALF_SIZE + attack.reach
    const near = this.herd.pursue(context, animal, target.position.x, target.position.y, pace, biteRange)
    if (near) animal.life.stuck = 0
    const { x, y } = target.position
    const blow = stepBlow(animal, context.tick, attack, near, Math.hypot(x - animal.x, y - animal.y), biteRange, Math.atan2(y - animal.y, x - animal.x))
    if (blow !== 'land') return
    animal.struckAt = context.tick
    if (animal.hunt.chase) animal.hunt.chase.since = context.tick
    context.hurtPlayer(target.id, attack.damage, { x: animal.x, y: animal.y }, BITE_KNOCKBACK)
  }

  // One of a herd with bulls (see `guard` in its file in data/mobs) hurt by a player: every grown bull of its kind within the
  // guard's radius of it (it too, if it is one), not on a rope, goes for them (already angry, it goes fast again, from
  // where it was first angered).
  private callBulls(animal: Animal, by: number, tick: number): void {
    const guard = animal.def.guard
    if (!guard) return
    for (const bull of this.herd.list()) {
      if (bull.def !== animal.def || bull.life.sex !== 'm' || !isAdult(bull) || onRope(bull)) continue
      if (Math.hypot(bull.x - animal.x, bull.y - animal.y) > guard.radius) continue
      bull.hunt.guarding = { since: tick, x: bull.hunt.guarding?.x ?? bull.x, y: bull.hunt.guarding?.y ?? bull.y }
      bull.target = by
      bull.life.goal = { k: 'guard' }
      bull.life.fleeUntil = 0
      bull.life.decideAt = tick + TPS
    }
  }

  // An angry bull calms down, and walks back to where it was when it was angered.
  private standDown(animal: Animal): void {
    const from = animal.hunt.guarding
    animal.target = 0
    animal.hunt.guarding = undefined
    animal.windup = undefined
    if (!from) {
      this.herd.giveUp(animal)
      return
    }
    animal.life.goal = { k: 'walk', x: from.x, y: from.y, pace: 0.8 }
    const away = Math.hypot(from.x - animal.x, from.y - animal.y)
    animal.life.decideAt = this.herd.tick() + Math.ceil(away / Math.max(1, animal.def.speed * 0.8)) + TPS
  }

  // A roller whose chase is up (see `roll` in its `hunt`): from where it is, it curls up to roll at its prey, the way to
  // them fixed as it starts, to roll on to where they are and its `past` beyond (its `distance` at most).
  private rollAt(context: AnimalContext, animal: Animal, prey: PlayerPosition, roll: Roll): void {
    const { tick } = context
    const distance = Math.hypot(prey.x - animal.x, prey.y - animal.y)
    animal.life.stuck = 0
    animal.hunt.roll = {
      k: 'curl',
      at: tick,
      until: tick + roll.windup,
      angle: Math.atan2(prey.y - animal.y, prey.x - animal.x),
      length: Math.min(roll.distance, Math.round(distance + roll.past)),
      hit: new Set(),
    }
  }

  // A roller curled up rolls once its windup is over; rolling, it goes on the way it set out (through whoever is on
  // it, each hurt once and knocked on that way) until it has gone as far as it meant to or something stops it; then it
  // chases and bites again, until its next roll.
  private rolling(context: AnimalContext, animal: Animal, hunt: Hunt, roll: Roll): void {
    const { tick } = context
    const act = animal.hunt.roll!
    animal.life.stuck = 0
    if (act.k === 'curl') {
      if (tick >= act.until)
        animal.hunt.roll = {
          k: 'roll',
          at: tick,
          until: tick + Math.ceil(act.length / Math.max(1, roll.speed)),
          angle: act.angle,
          length: act.length,
          hit: new Set(),
        }
      return
    }
    const from = { x: animal.x, y: animal.y }
    const ax = Math.cos(act.angle)
    const ay = Math.sin(act.angle)
    Object.assign(animal, moveBox(animal, Math.round(ax * roll.speed), Math.round(ay * roll.speed), animal.def.halfSize, this.herd.blockedFor(animal, context)))
    const travelled = Math.hypot(animal.x - from.x, animal.y - from.y)
    // Everyone it rolled over this tick (within its width of the stretch it went).
    for (const player of context.players) {
      if (act.hit.has(player.id)) continue
      const dx = player.position.x - from.x
      const dy = player.position.y - from.y
      const along = Math.max(0, Math.min(travelled, dx * ax + dy * ay))
      if (Math.hypot(dx - ax * along, dy - ay * along) > roll.width / 2 + PLAYER_HALF_SIZE) continue
      act.hit.add(player.id)
      if (animal.hunt.chase) animal.hunt.chase.since = tick
      context.hurtPlayer(player.id, roll.damage, { x: player.position.x - Math.round(ax * SUB), y: player.position.y - Math.round(ay * SUB) }, BITE_KNOCKBACK)
    }
    if (tick < act.until && travelled >= roll.speed / 3) return
    animal.hunt.roll = undefined
    animal.readyAt = tick + hunt.cooldown
    this.planRoll(animal, roll, tick)
  }

  // A roller's next roll: how long it chases first, from `from` (anywhere from its `chaseMin` to its `chaseMax`, by
  // chance, so its pack does not all roll at once).
  private planRoll(animal: Animal, roll: Roll, from: number): void {
    animal.hunt.rollReadyAt = from + roll.chaseMin + Math.round(this.herd.rng.next() * (roll.chaseMax - roll.chaseMin))
  }

  // Where a flanker keeps round its prey: its pack (every one of its kind after the same player) spread round the prey
  // in the order they stand round it, centred on the side they came from, FLANK_RING tiles out.
  private flankPlace(animal: Animal, prey: PlayerPosition): PlayerPosition {
    const pack = this.herd.list().filter((other) => other.def === animal.def && other.target === animal.target)
    const angleOf = (other: Animal): number => Math.atan2(other.y - prey.y, other.x - prey.x)
    let sx = 0
    let sy = 0
    for (const other of pack) {
      const angle = angleOf(other)
      sx += Math.cos(angle)
      sy += Math.sin(angle)
    }
    const middle = sx === 0 && sy === 0 ? angleOf(animal) : Math.atan2(sy, sx)
    const offset = (other: Animal): number => {
      const d = angleOf(other) - middle
      return Math.atan2(Math.sin(d), Math.cos(d))
    }
    pack.sort((a, b) => offset(a) - offset(b) || a.id - b.id)
    const n = pack.length
    const step = Math.min(FLANK_SPREAD, (Math.PI * 2) / n)
    const angle = middle + (pack.indexOf(animal) - (n - 1) / 2) * step
    return { x: Math.round(prey.x + Math.cos(angle) * FLANK_RING * SUB), y: Math.round(prey.y + Math.sin(angle) * FLANK_RING * SUB) }
  }
}
