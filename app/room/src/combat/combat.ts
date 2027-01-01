import {
  addItems,
  CHARGED_TRAITS,
  attackTiming,
  SHOT_KNOCKBACK,
  angleTo,
  areaReach,
  BUILDINGS,
  comboStep,
  chunkOfTile,
  ammoFor,
  DASH_TICKS,
  dungeonBlocks,
  floorDiv,
  getItem,
  inArea,
  flightTicks,
  nextComboStep,
  NO_ITEM,
  plainArea,
  PLAYER_HALF_SIZE,
  removeItems,
  setBonus,
  shoveOf,
  SPIN_TICKS,
  strikeSpot,
  SUB,
  takeFromSlot,
  tileMiddle,
  tilesHitBy,
  toolIn,
  weaponIn,
  type AttackArea,
  type Command,
  type FactoryWorld,
  type HitForce,
  type ItemId,
  type PlayerPosition,
  type ToolKind,
  type Weapon,
  type WorldEvent,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from '../commands/command-context.ts'
import { giveDrops, type Dropped } from './drops.ts'
import { hit } from './hits.ts'
import type { Creatures, HitEffects } from '../creatures/creatures.ts'

// Attacks (see weapons.ts for each weapon's), and what is in flight: arrows, sling stones, and monsters' arrows and
// spells. Like the creatures, this is the server's alone: pages are told where each thing in flight is with the
// players' positions, and what an attack does to the world comes as world events. An attack runs from where the server
// has the player, towards the point the page aimed at.

// Every hit a player lands on a creature pushes it, and stuns it, as its attack says (see `HitForce` in weapons.ts; a
// boss it only hurts: see monsters.ts). Another player hit by a melee attack is only knocked back by a leap (a shot
// knocks them back as it does a creature).

// How close to a creature's middle (plus its size) something in flight has to come to hit it, in units.
const HIT_MARGIN = SUB / 6
// How many ticks early an attack is still let through (see `attack`); and how many late the next step of an attack
// sequence still is (the page times its window by its own clock too).
const COOLDOWN_GRACE_TICKS = 2
const COMBO_GRACE_TICKS = 3
// How long something in flight that stopped is still sent, where it stopped (see `end`).
const ENDED_TICKS = 8
// How many ticks past its own a hit still to come waits for its player's input it goes with to be played (see `Later`).
const HIT_WAIT_TICKS = 5

type Projectile = {
  id: number
  item: ItemId
  x: number
  y: number
  vx: number
  vy: number
  ttl: number
  damage: number
  // The player who shot it, whom it never hits.
  owner: number
  // What lands on the ground where it comes down (an arrow or a sling stone that missed).
  lands: ItemId
  // A monster's (an archer's arrow, the frost lich's spells): it hurts any player, whether players can hurt each other
  // or not, and passes through creatures. `reach`: how near a player it must pass to hit them (units; a big one's, the
  // golem's fist, half as wide as it is), else HIT_MARGIN.
  hostile?: boolean
  reach?: number
  // Something that falls where it is (an icicle): when its time is up it hurts every player within `radius` units (a
  // monster's), or every creature (and, with players hurting each other, every other player) there (a player's: a
  // staff's charged blast).
  blast?: { radius: number }
  // A thrown weapon (a spear): wherever it stops, it sticks in the ground, as this item, to be knocked loose again.
  sticks?: ItemId
  // A player's: how far it knocks what it hurts back (units), and how long it stuns it (ticks): its attack's.
  knockback?: number
  stun?: number
  // A twister (a dust elemental's): it goes through everything solid (it is wind) and through players, hurting each one
  // it reaches once (those in `blown`), `width` units across: on for `moving` more ticks, to `stop`, and then it sits
  // there spinning until its time is up.
  twister?: { width: number; blown: Set<number>; moving: number; stop: { x: number; y: number } }
  // A player's shot that pierces (a crossbow's, charged): it flies on through every creature and player it reaches,
  // hurting each once (those in it: "p" and a player's ID, or the creature set's place and the creature's ID), until it
  // hits something solid or comes down.
  pierced?: Set<string>
  // Something lobbed up and over (a goblin shaman's hex): from a point to a point (units) over `total` ticks, `peak`
  // units up at the top of its arc; it bursts (its `blast`) where it comes down.
  lob?: { fromX: number; fromY: number; toX: number; toY: number; total: number; peak: number }
}

// A melee attack's hit: what it covers, which way, and what it does. (Its `damage` has the player's set bonus in it
// already.)
type Hit = { area: AttackArea; facing: number; damage: number; weapon: Weapon; tool: ToolKind | undefined; force: HitForce }

// A hit still to come of a player's attack (once its windup is over, the player has stepped forward, or a rush or a
// leap has them where it goes; or a later turn of a spin): at tick `at`, from where its player is then. It goes with
// one of their inputs (`input`), so it comes with the player just where their page had them as it drew the hit: until
// that one has been played it waits, no longer than HIT_WAIT_TICKS. What it hits is judged where the page drew it then,
// at the end of tick `seen`.
type Later = Hit & { at: number; owner: number; input?: number; seen?: number }

// What an attack that shoots something goes by: a weapon's plain one, or its charged one.
type ShotNumbers = Pick<Weapon, 'damage' | 'range' | 'speed' | 'windup' | 'cooldown' | 'knockback' | 'stun'>

// A shot of a player's: what flies, which way, how fast and for how long, and what it does (a thrown weapon sticking
// where it stops; one that `pierce`s going through what it hits).
type Shot = {
  owner: number
  item: ItemId
  angle: number
  speed: number
  damage: number
  lands: ItemId
  ttl: number
  knockback: number
  stun: number
  sticks?: ItemId
  pierce?: boolean
}

// A shot being wound up (the bow being drawn, the sling going round, a spear drawn back to throw): it flies at `at`, from
// where its player is then.
type Winding = Shot & { at: number }

// What came of hurting a player: nothing (they had a moment's grace, or were leaping or dashing out of the way:
// undefined), they were hurt, or it knocked them out.
export type Hurt = 'hurt' | 'knockedOut' | undefined

// The first of some attacks still to come that is due, taken off the list.
function takeDue<T>(waiting: T[], due: (one: T) => boolean): T | undefined {
  const next = waiting.findIndex(due)
  return next < 0 ? undefined : waiting.splice(next, 1)[0]
}

// What flying things need from the room on a tick.
export type CombatContext = {
  tick: number
  emit: (event: WorldEvent) => void
  // Puts an item on the ground at a point (units).
  dropAt: (item: ItemId, count: number, x: number, y: number) => void
  // What a creature killed by something in flight drops, round it.
  dropRound: (middle: PlayerPosition, salt: number, drops: Dropped) => void
  // A target dummy hit by something a player shot or threw, this hard.
  dummyHit: (id: number, amount: number) => void
  // A thrown weapon sticking in the ground at a point (units), as something to knock loose (or, where it cannot stand,
  // lying there).
  stick: (item: ItemId, x: number, y: number) => void
  // A player's own context, as their commands get, for the later hits of their attacks (undefined if they have gone).
  asPlayer: (id: number) => CommandContext | undefined
  // The last of a player's inputs that has been played.
  played: (id: number) => number
}

// The other players, for attacks to hit (the room's; with players not hurting each other, none are ever near).
export type PlayerTargets = {
  // The players other than `except` near a point (within `reach` and their size), where they were at the end of tick
  // `seen` (where the attacker saw them), or where they are without it.
  near: (point: PlayerPosition, reach: number, seen: number | undefined, except: number) => Array<{ id: number; x: number; y: number }>
  // Hurts a player, from a point, pushing them `knockback` units away: what came of it.
  hurt: (id: number, damage: number, from: PlayerPosition, knockback: number) => Hurt
  // Poisons a player, `perSecond` health a second for `ticks`, from what hit them (`item`: a poison arrow).
  poison?: (id: number, item: ItemId, perSecond: number, ticks: number) => void
  // Every player near a point (within `reach` and their size), as they are now, PvP or not: for monsters' attacks.
  everyone: (point: PlayerPosition, reach: number) => Array<{ id: number; x: number; y: number }>
  // Where a player is now (undefined if they have gone).
  position: (id: number) => PlayerPosition | undefined
  // A player's attack hurt a creature or another player (for a set that heals them for it: see armor-sets.ts).
  dealt?: (id: number) => void
  // A player's attack hurt a creature (for their pet: see pets.ts), of which set and which.
  struck?: (id: number, creatures: Creatures, creature: number) => void
}

// How many ticks after a dash a player still goes through creatures (see GameRoom.separateBodies).
export const DASH_THROUGH_TICKS = DASH_TICKS + 2

export class Combat {
  private readonly flying = new Map<number, Projectile>()
  private readonly ended = new Map<number, { shot: Projectile; until: number }>()
  private winding: Winding[] = []
  private later: Later[] = []
  private nextId = 1

  // The creatures attacks hurt: all but those only a bug net touches (the bugs).
  private readonly hurtable: readonly Creatures[]

  constructor(
    private readonly world: FactoryWorld,
    private readonly creatures: readonly Creatures[],
    private readonly players?: PlayerTargets,
  ) {
    this.hurtable = creatures.filter((set) => !set.catchOnly)
  }

  // ---- attacking

  attack(context: CommandContext, command: Extract<Command, { k: 'attack' }>): CommandOutcome {
    const { player, tick } = context
    const held = weaponIn(player.inventory, command.slot)
    if (command.charged && !held.charged) return { ok: false, why: 'nothing' }
    const charging = command.charged === 1
    // A plain attack with a weapon that has a combo is the step the page says, if it is the next one (made in time: see
    // nextComboStep), else the first; each step is an attack of its own (see `combo` in weapons.ts). Anything else (a
    // charged attack, another weapon's) starts the combo over.
    const step = !charging && command.step !== undefined && command.step === nextComboStep(held, player.combo, tick - COMBO_GRACE_TICKS) ? command.step : 0
    // Going on with the combo, or from it into a charged attack, can come a moment after the last one's hit (see
    // chainTicks); anything else waits out the cooldown. A couple of ticks' grace: the page times it by its own clock,
    // and an attack sent the moment it is over can land on a tick or two early here.
    const goesOn = player.combo?.key === held.key && (step > 0 || charging)
    const ready = goesOn ? player.combo!.at : player.attackReadyAt
    if (tick + COOLDOWN_GRACE_TICKS < ready) return { ok: false, why: 'tooSoon' }
    // How long the button has been held down: long enough for a charged attack, or the weapon part drawn (a couple of
    // ticks' grace again).
    const heldFor = player.chargeFrom === undefined ? undefined : tick - player.chargeFrom
    if (charging && (heldFor === undefined || heldFor + COOLDOWN_GRACE_TICKS < held.charged!.charge)) return { ok: false, why: 'tooSoon' }
    const charged = charging ? held.charged : undefined
    const weapon = comboStep(held, step)
    player.combo = undefined
    player.chargeFrom = undefined
    // Made: when its hit comes, and when the next can be made (the next of the combo, and any other).
    const made = (hit: number): void => {
      player.attackReadyAt = tick + hit + (charged ?? weapon).cooldown
      if (charged || !held.combo) return
      const at = step + 1 < held.combo.steps.length ? tick + hit + weapon.chain : player.attackReadyAt
      player.combo = { key: held.key, step, at, until: at + held.combo.window }
    }
    // A set of armour worn whole can make every attack hit harder (see armor-sets.ts).
    const extra = setBonus(player.inventory).attack
    const origin = { ...player.position }
    const facing = command.x === origin.x && command.y === origin.y ? 0 : angleTo(origin, command)
    // Creatures are judged where the player saw them (see Animals.nearAt), never later than the tick before this one,
    // which is where they are now.
    const seen = command.seen === undefined ? undefined : Math.min(command.seen, tick - 1)

    // Shoots something as an attack (the weapon's plain one, or its charged one) does: once its windup is over, or at
    // once without one.
    const shoot = (attack: ShotNumbers, what: Pick<Shot, 'item' | 'lands' | 'sticks' | 'pierce'>): CommandOutcome => {
      const { speed, knockback, stun } = attack
      const shot = { ...what, owner: player.id, angle: facing, speed, damage: attack.damage + extra, ttl: flightTicks(attack.range, speed), knockback, stun }
      // What it was drawn already, with the button held, it does not wait for again.
      const windup = Math.max(0, attack.windup - (heldFor ?? 0))
      if (windup > 0) this.winding.push({ ...shot, at: tick + windup })
      else this.launch(origin, shot)
      made(windup)
      return { ok: true, moved: 0 }
    }

    if (weapon.style === 'shot') {
      // Of what it shoots, what is in the ammo slot, or else the first the player has (see ammoFor).
      const ammo = ammoFor(weapon, player.inventory)
      if (ammo === undefined) return { ok: false, why: 'noAmmo' }
      removeItems(player.inventory, ammo, 1)
      // An arrow or a sling stone that misses (falls short at the end of its range, or hits a wall) lies where it came
      // down, to be picked up again. (Charged, it was drawn while the button was held: it flies sooner, and harder.)
      return shoot(charged ?? weapon, { item: ammo, lands: ammo, ...(charged?.pierce ? { pierce: true } : {}) })
    }

    if (charged?.kind === 'blast') {
      // An icicle comes down on the spot aimed at (no further off than its range), and shatters there when its delay is
      // up, hurting everything round it.
      const reach = Math.min(charged.range, Math.hypot(command.x - origin.x, command.y - origin.y))
      const x = Math.round(origin.x + Math.cos(facing) * reach)
      const y = Math.round(origin.y + Math.sin(facing) * reach)
      this.fly({
        owner: player.id,
        item: charged.projectile ?? NO_ITEM,
        x,
        y,
        vx: 0,
        vy: 0,
        ttl: Math.max(1, charged.windup + (charged.delay ?? 1)),
        damage: Math.max(1, Math.round(charged.damage + extra)),
        lands: NO_ITEM,
        blast: { radius: charged.radius ?? SUB },
        knockback: charged.knockback,
        stun: charged.stun,
      })
      made(charged.windup)
      return { ok: true, moved: 0 }
    }

    if (weapon.style === 'cast') {
      // A staff: what it casts uses nothing up, and leaves nothing where it comes down.
      return shoot(weapon, { item: weapon.projectile ?? NO_ITEM, lands: NO_ITEM })
    }

    if (charged?.kind === 'throw') {
      // The weapon itself flies, and sticks in the ground where it stops.
      const { item } = player.inventory.slots[command.slot]
      takeFromSlot(player.inventory, command.slot, 1)
      return shoot(charged, { item, lands: NO_ITEM, sticks: item })
    }

    const blow = charged ?? weapon
    const hit: Hit = {
      area: charged?.area ?? plainArea(weapon)!,
      facing,
      damage: blow.damage + extra,
      weapon,
      tool: toolIn(player.inventory, command.slot),
      force: blow,
    }
    // It lands after its windup, or once the player has stepped far enough forward (at once, with neither): see
    // `attackTiming`. A spin goes round again: each later turn hits from where the player is then. (Held down, the
    // weapon is drawn back from when it could be: once the attack before is over.)
    const drawn = charged || heldFor === undefined ? 0 : Math.max(0, Math.min(heldFor, tick - ready))
    const { hit: lands } = attackTiming(weapon, charged !== undefined, drawn)
    const strikeIn = (ticks: number): void =>
      void this.later.push({
        ...hit,
        at: tick + ticks,
        owner: player.id,
        ...(command.at !== undefined ? { input: command.at + ticks } : {}),
        ...(command.seen !== undefined ? { seen: command.seen + ticks } : {}),
      })
    const moved = lands > 0 ? 0 : this.strike(context, hit, origin, seen)
    if (lands > 0) strikeIn(lands)
    for (let turn = 1; turn < (charged?.hits ?? 1); turn++) strikeIn(lands + turn * SPIN_TICKS)
    if (charged && CHARGED_TRAITS[charged.kind].travels) {
      // The player goes to the spot aimed at: their page moves them there, as for a dash (see `lungeOf`), through
      // whatever is in the way (a leap over it, a rush through it), and it hits everything all round them there.
      // Nothing hurts them on the way (nor in the tick or two their steps can be late in getting here).
      player.dashingUntil = tick + lands + 2
      player.invulnerableUntil = tick + lands + 1
    } else if (charged?.kind === 'dash') {
      // A dash runs the player through whatever is in the way (see GameRoom.separateBodies), and nothing hurts them on
      // the way.
      player.dashingUntil = tick + charged.windup + DASH_THROUGH_TICKS
      player.invulnerableUntil = tick + charged.windup + DASH_TICKS
    }
    // An oar's stroke also pushes the boat its player is aboard the way it is aimed.
    if (weapon.style === 'row' && !charged) context.boats.row(facing)
    made(lands)
    return { ok: true, moved }
  }

  // A player's attacks still to come are called off (they are knocked out, or somewhere else at once, or have left the
  // game): the shot being drawn, the later turns of a spin. Gives what those shots had taken from their things (the arrow
  // on the string, the spear drawn back), for them to have back.
  callOff(owner: number): ItemId[] {
    const drawn = this.winding.filter((shot) => shot.owner === owner).map((shot) => shot.sticks ?? shot.lands)
    this.winding = this.winding.filter((shot) => shot.owner !== owner)
    this.later = this.later.filter((later) => later.owner !== owner)
    return drawn.filter((item) => item !== NO_ITEM)
  }

  // A melee attack's hit, from `origin`: it hurts every creature and other player inside its area (judged where the
  // attacker saw them, at `seen`), walls or not, and hits every plant, rock and building in it too, so lining them up
  // clears them faster. Gives how many items that dropped into the inventory.
  private strike(context: CommandContext, { area, facing, damage, weapon, tool, force }: Hit, origin: PlayerPosition, seen: number | undefined): number {
    let moved = 0
    const reach = areaReach(area)
    // Another player is knocked back from where a strike comes down, else from the attacker.
    const from = area.kind === 'circle' ? strikeSpot(origin, facing, area.distance) : origin
    // A bug net catches what it can (a bug, a bee) into the player's inventory, and does nothing else: it hurts nothing
    // and breaks nothing.
    for (const creatures of weapon.catches ? this.creatures : this.hurtable) {
      for (const spot of creatures.nearAt(origin, reach, seen)) {
        if (!inArea(area, origin, facing, spot, spot.halfSize)) continue
        if (weapon.catches) {
          const caught = creatures.capture?.(spot.id)
          if (caught !== undefined) moved += this.keepCaught(context, caught, spot, spot.id)
          continue
        }
        moved += this.hurt(context, creatures, spot.id, damage, origin, { push: shoveOf(area, origin, facing, spot, force), stun: force.stun })
        this.players?.dealt?.(context.player.id)
        this.players?.struck?.(context.player.id, creatures, spot.id)
      }
    }
    if (weapon.catches) return moved
    for (const other of this.players?.near(origin, reach, seen, context.player.id) ?? []) {
      if (!inArea(area, origin, facing, other, PLAYER_HALF_SIZE)) continue
      const hurt = this.players!.hurt(other.id, damage, from, weapon.charged?.kind === 'leap' && area === weapon.charged.area ? force.knockback : 0)
      if (hurt) this.players!.dealt?.(context.player.id)
    }
    for (const target of tilesHitBy(this.world, area, origin, facing)) {
      // A target dummy shows the hit it took (what it would do to a creature), and never breaks.
      if (target.kind === 'dummy') context.onDummyHit?.(target.id, damage)
      const result = hit(context, target, tool, weapon)
      if ('drops' in result) moved += giveDrops(context, tileMiddle(target.x, target.y), target.id, result.drops)
    }
    return moved
  }

  // What a bug net caught: into the player's inventory, or, with no room there, where what they knock loose goes.
  // Gives how many went into the inventory.
  private keepCaught(context: CommandContext, item: ItemId, where: PlayerPosition, salt: number): number {
    if (addItems(context.player.inventory, item, 1) > 0) return 1
    return giveDrops(context, where, salt, [[getItem(item).key, 1]])
  }

  // Hurts a creature; if that kills it, what it drops goes where the player's drops go, round where it was. Gives how
  // many items that was.
  private hurt(context: CommandContext, creatures: Creatures, id: number, damage: number, from: PlayerPosition, effects: HitEffects): number {
    const where = creatures.where(id)
    const drops = creatures.damage(id, damage, from, context.tick, effects, context.player.id)
    return drops && where ? giveDrops(context, where, id, drops) : 0
  }

  // Something new in flight.
  private fly(shot: Omit<Projectile, 'id'>): void {
    const id = this.nextId++
    this.flying.set(id, { id, ...shot })
  }

  // A player's shot flies, from a point.
  private launch(from: PlayerPosition, shot: Shot): void {
    const { owner, item, ttl, lands, knockback, stun, sticks, pierce } = shot
    this.fly({
      owner,
      item,
      x: from.x,
      y: from.y,
      vx: Math.round(Math.cos(shot.angle) * shot.speed),
      vy: Math.round(Math.sin(shot.angle) * shot.speed),
      ttl,
      damage: Math.max(1, Math.round(shot.damage)),
      lands,
      knockback,
      stun,
      ...(sticks ? { sticks } : {}),
      ...(pierce ? { pierced: new Set<string>() } : {}),
    })
  }

  // ---- monsters' attacks and spells

  // Something a monster shoots (an arrow, a shard of ice, the golem's fist) from a point (units) along `angle`, at
  // `speed` units a tick, for `ttl` ticks (`width` units across, if it is wider than an arrow). It only hurts players,
  // and flies through creatures.
  hostileShot(item: ItemId, x: number, y: number, angle: number, speed: number, damage: number, ttl: number, width?: number): void {
    this.fly({
      owner: 0,
      item,
      x,
      y,
      vx: Math.round(Math.cos(angle) * speed),
      vy: Math.round(Math.sin(angle) * speed),
      ttl,
      damage,
      lands: NO_ITEM,
      hostile: true,
      ...(width !== undefined ? { reach: Math.max(HIT_MARGIN, Math.round(width / 2)) } : {}),
    })
  }

  // A twister from a point to a point (units), at `speed` units a tick, `width` units across, which then sits there
  // spinning for `linger` ticks: it blows through everything, hurting each player it reaches (or who walks into it) once.
  twister(item: ItemId, x: number, y: number, toX: number, toY: number, speed: number, damage: number, linger: number, width: number): void {
    const length = Math.hypot(toX - x, toY - y)
    const moving = Math.max(1, Math.ceil(length / Math.max(1, speed)))
    const angle = Math.atan2(toY - y, toX - x)
    const stop = { x: Math.round(toX), y: Math.round(toY) }
    this.fly({
      owner: 0,
      item,
      x,
      y,
      vx: Math.round(Math.cos(angle) * speed),
      vy: Math.round(Math.sin(angle) * speed),
      ttl: moving + Math.max(1, linger),
      damage,
      lands: NO_ITEM,
      hostile: true,
      twister: { width, blown: new Set(), moving, stop },
    })
  }

  // Something lobbed from one point to another (units) over `ticks` ticks, `peak` units up at the top of its arc: where
  // it comes down it bursts, hurting every player within `radius` units (a goblin shaman's hex).
  lob(item: ItemId, fromX: number, fromY: number, toX: number, toY: number, ticks: number, peak: number, radius: number, damage: number): void {
    const total = Math.max(1, ticks)
    this.fly({
      owner: 0,
      item,
      x: fromX,
      y: fromY,
      vx: 0,
      vy: 0,
      ttl: total,
      damage,
      lands: NO_ITEM,
      hostile: true,
      blast: { radius },
      lob: { fromX, fromY, toX, toY, total, peak },
    })
  }

  // An icicle falling on a point (units): `ttl` ticks after this (while pages show it falling, and where), it shatters,
  // hurting every player within `radius` units.
  icicle(item: ItemId, x: number, y: number, ttl: number, radius: number, damage: number): void {
    this.fly({ owner: 0, item, x, y, vx: 0, vy: 0, ttl, damage, lands: NO_ITEM, hostile: true, blast: { radius } })
  }

  // ---- what is in flight

  // Lets fly the shots whose windup is over, then moves everything in flight on, in steps short enough not to pass
  // through anything: it stops in whatever solid it flies into, hurts the first creature (or, a monster's, player) it
  // reaches, and otherwise comes down when its time is up.
  step(context: CombatContext): void {
    // The hits still to come that are due, from where their players are now. (One at a time: a hit that knocks out
    // another player calls off theirs.)
    const hits = (later: Later): boolean =>
      later.at <= context.tick && (later.input === undefined || context.played(later.owner) >= later.input || context.tick >= later.at + HIT_WAIT_TICKS)
    for (let later = takeDue(this.later, hits); later; later = takeDue(this.later, hits)) {
      const as = context.asPlayer(later.owner)
      if (as) this.strike(as, later, { ...as.player.position }, later.seen === undefined ? undefined : Math.min(later.seen, context.tick - 1))
    }
    const flies = (shot: Winding): boolean => shot.at <= context.tick
    for (let shot = takeDue(this.winding, flies); shot; shot = takeDue(this.winding, flies)) {
      const from = this.players?.position(shot.owner)
      if (from) this.launch(from, shot)
    }
    for (const shot of [...this.flying.values()].sort((a, b) => a.id - b.id)) {
      // Lobbed: along the ground from where it was thrown to where it comes down (over everything), bursting there.
      if (shot.lob) {
        const lob = shot.lob
        shot.ttl--
        const done = (lob.total - shot.ttl) / lob.total
        shot.x = Math.round(lob.fromX + (lob.toX - lob.fromX) * done)
        shot.y = Math.round(lob.fromY + (lob.toY - lob.fromY) * done)
        if (shot.ttl > 0) continue
        for (const player of this.players?.everyone(shot, shot.blast?.radius ?? 0) ?? []) this.shotHitsPlayer(context, shot, player.id, shot)
        this.end(context, shot)
        continue
      }
      // A twister: on through everything to where it stops, then spinning there, hurting each player it reaches once,
      // until its time is up.
      if (shot.twister) {
        const { twister } = shot
        if (twister.moving > 0) {
          twister.moving--
          shot.x = twister.moving === 0 ? twister.stop.x : shot.x + shot.vx
          shot.y = twister.moving === 0 ? twister.stop.y : shot.y + shot.vy
        }
        for (const player of this.players?.everyone(shot, twister.width / 2) ?? []) {
          if (twister.blown.has(player.id)) continue
          twister.blown.add(player.id)
          this.shotHitsPlayer(context, shot, player.id, { x: shot.x - shot.vx, y: shot.y - shot.vy })
        }
        if (--shot.ttl <= 0) this.end(context, shot)
        continue
      }
      if (shot.blast) {
        if (--shot.ttl > 0) continue
        // A player's hurts every creature round it too.
        if (!shot.hostile) {
          for (const creatures of this.hurtable) {
            for (const target of creatures.nearAt(shot, shot.blast.radius)) this.shotHits(context, shot, creatures, target, shot)
          }
        }
        for (const player of this.playersReached(shot, shot.blast.radius)) this.shotHitsPlayer(context, shot, player.id, shot)
        this.end(context, shot)
        continue
      }
      const steps = Math.max(1, Math.ceil(Math.hypot(shot.vx, shot.vy) / (SUB / 4)))
      let done = false
      for (let i = 0; i < steps && !done; i++) {
        const x = shot.x + Math.round(shot.vx / steps)
        const y = shot.y + Math.round(shot.vy / steps)
        const tile = this.world.entityAt(floorDiv(x, SUB), floorDiv(y, SUB))
        // Into something solid, or a dungeon's wall: it stops where it was, short of it.
        if ((tile && BUILDINGS[tile.kind].solid) || dungeonBlocks(floorDiv(x, SUB), floorDiv(y, SUB))) {
          // A player's shot into a target dummy shows how hard it hit.
          if (tile?.kind === 'dummy' && !shot.hostile) context.dummyHit(tile.id, shot.damage)
          this.land(context, shot)
          done = true
          break
        }
        shot.x = x
        shot.y = y
        const from = { x: shot.x - shot.vx, y: shot.y - shot.vy }
        // One that pierces hurts everything it reaches, each once, and flies on.
        if (shot.pierced) {
          this.pierce(context, shot, shot.pierced, from)
          continue
        }
        const struck = this.playersReached(shot, shot.reach ?? HIT_MARGIN)[0]
        if (struck) {
          this.shotHitsPlayer(context, shot, struck.id, from)
          this.end(context, shot)
          this.stickIn(context, shot)
          done = true
          break
        }
        if (shot.hostile) continue
        for (const creatures of this.hurtable) {
          const target = creatures.nearAt(shot, HIT_MARGIN)[0]
          if (!target) continue
          this.shotHits(context, shot, creatures, target, from)
          this.end(context, shot)
          this.stickIn(context, shot)
          done = true
          break
        }
      }
      if (done) continue
      shot.ttl--
      if (shot.ttl <= 0) this.land(context, shot)
    }
  }

  // The players something in flight can hurt within `reach` of where it is: a monster's, anyone; a player's, every other
  // player (none while players cannot hurt each other).
  private playersReached(shot: Projectile, reach: number): Array<{ id: number }> {
    return (shot.hostile ? this.players?.everyone(shot, reach) : this.players?.near(shot, reach, undefined, shot.owner)) ?? []
  }

  // A player's shot hurts a creature, from a point: what it drops, if that kills it, lands round it; else it does
  // whatever else the shot does (see `afflictWith`).
  private shotHits(context: CombatContext, shot: Projectile, creatures: Creatures, target: { id: number; x: number; y: number }, from: PlayerPosition): void {
    const effects = { knockback: shot.knockback ?? SHOT_KNOCKBACK, stun: shot.stun ?? 0 }
    const drops = creatures.damage(target.id, shot.damage, from, context.tick, effects, shot.owner)
    if (drops) context.dropRound({ x: target.x, y: target.y }, target.id, drops)
    else this.afflictWith(shot, context.tick, { creatures, id: target.id })
    this.players?.dealt?.(shot.owner)
    this.players?.struck?.(shot.owner, creatures, target.id)
  }

  // Something in flight hurts a player, from a point; another player's does whatever else it does, too.
  private shotHitsPlayer(context: CombatContext, shot: Projectile, id: number, from: PlayerPosition): void {
    const hurt = this.players!.hurt(id, shot.damage, from, shot.knockback ?? SHOT_KNOCKBACK)
    if (!hurt || shot.hostile) return
    this.players!.dealt?.(shot.owner)
    if (hurt === 'hurt') this.afflictWith(shot, context.tick, { player: id })
  }

  // A player's piercing shot where it has got to: every other player (with players hurting each other) and every
  // creature it reaches that it has not hurt yet is hurt (each once: `pierced`), and it flies on.
  private pierce(context: CombatContext, shot: Projectile, pierced: Set<string>, from: PlayerPosition): void {
    for (const player of this.playersReached(shot, HIT_MARGIN)) {
      if (pierced.has(`p${player.id}`)) continue
      pierced.add(`p${player.id}`)
      this.shotHitsPlayer(context, shot, player.id, from)
    }
    this.hurtable.forEach((creatures, set) => {
      for (const target of creatures.nearAt(shot, HIT_MARGIN)) {
        if (pierced.has(`${set}:${target.id}`)) continue
        pierced.add(`${set}:${target.id}`)
        this.shotHits(context, shot, creatures, target, from)
      }
    })
  }

  // What a player's shot does to what it hits (and did not kill, or miss in a player's moment of grace) besides hurting
  // it: a poison arrow poisons it (see `ammo` in items.ts).
  private afflictWith(shot: Projectile, tick: number, hit: { creatures: Creatures; id: number } | { player: number }): void {
    const poison = getItem(shot.item).ammo?.poison
    if (!poison) return
    if ('player' in hit) this.players?.poison?.(hit.player, shot.item, poison.perSecond, poison.ticks)
    else hit.creatures.afflict?.(hit.id, 'poison', poison.perSecond, poison.ticks, tick, shot.owner)
  }

  // Something in flight comes down: what lands (an arrow, a sling stone) lies there, and a thrown spear sticks in the
  // ground.
  private land(context: CombatContext, shot: Projectile): void {
    this.end(context, shot)
    if (shot.lands) context.dropAt(shot.lands, 1, shot.x, shot.y)
    this.stickIn(context, shot)
  }

  // A thrown weapon stops where it is: in the ground there.
  private stickIn(context: CombatContext, shot: Projectile): void {
    if (shot.sticks) context.stick(shot.sticks, shot.x, shot.y)
  }

  // Something in flight stops (in what it hit, or on the ground). Pages draw what is in flight a few ticks in the past,
  // so it is still sent, where it stopped and marked as stopped, for ENDED_TICKS: a page draws it flying all the way
  // there, rather than it vanishing short of what it hit.
  private end(context: CombatContext, shot: Projectile): void {
    this.flying.delete(shot.id)
    this.ended.set(shot.id, { shot, until: context.tick + ENDED_TICKS })
  }

  // What is in flight over some chunks, and what stopped there lately: [id, item, x, y, stopped (1) or not (0)], and
  // for something lobbed still in the air, how high it is (units).
  inChunks(chunks: ReadonlySet<number>, tick: number): Array<[number, number, number, number, number] | [number, number, number, number, number, number]> {
    const found: Array<[number, number, number, number, number] | [number, number, number, number, number, number]> = []
    for (const [id, ended] of this.ended) if (tick > ended.until) this.ended.delete(id)
    const near = (shot: Projectile): boolean => chunks.has(chunkOfTile(floorDiv(shot.x, SUB), floorDiv(shot.y, SUB)))
    for (const shot of this.flying.values()) {
      if (!near(shot)) continue
      if (shot.lob) {
        const done = (shot.lob.total - shot.ttl) / shot.lob.total
        found.push([shot.id, shot.item, shot.x, shot.y, 0, Math.round(4 * shot.lob.peak * done * (1 - done))])
      } else found.push([shot.id, shot.item, shot.x, shot.y, 0])
    }
    for (const { shot } of this.ended.values()) if (near(shot)) found.push([shot.id, shot.item, shot.x, shot.y, 1])
    return found
  }
}
