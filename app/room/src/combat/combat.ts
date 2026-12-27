import {
  addItems,
  CHARGED_TRAITS,
  attackTicks,
  HIT_KNOCKBACK,
  SHOT_KNOCKBACK,
  angleTo,
  areaReach,
  basicArea,
  BUILDINGS,
  chainTicks,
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
  PLAYER_HALF_SIZE,
  removeItems,
  setBonus,
  SPIN_TICKS,
  strikeSpot,
  SUB,
  takeFromSlot,
  tileMiddle,
  tilesHitBy,
  toolIn,
  TPS,
  travelTicks,
  weaponIn,
  type AttackArea,
  type Command,
  type FactoryWorld,
  type ItemId,
  type PlayerPosition,
  type ToolKind,
  type Weapon,
  type WorldEvent,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from '../commands/command-context.ts'
import { giveDrops, type Dropped } from './drops.ts'
import { hit } from './hits.ts'
import type { Creatures } from '../creatures/creatures.ts'

// Attacks (see weapons.ts for each weapon's), and what is in flight: arrows, sling stones, and monsters' arrows and
// spells. Like the creatures, this is the server's alone: pages are told where each thing in flight is with the
// players' positions, and what an attack does to the world comes as world events. An attack runs from where the server
// has the player, towards the point the page aimed at.

// Every hit a player lands on a creature knocks it back its weapon's `knockback` (HIT_KNOCKBACK if it does not say;
// something shot, SHOT_KNOCKBACK: see weapons.ts) and stuns it for HIT_STUN_TICKS (a monster in the middle of its own
// attack, and a boss, is not knocked back: see monsters.ts). Another player hit by a melee attack is only knocked back
// by a leap (a shot knocks them back as it does a creature).
export { HIT_KNOCKBACK }
export const HIT_STUN_TICKS = Math.round(0.3 * TPS)
// How close to a creature's middle (plus its size) something in flight has to come to hit it, in units.
const HIT_MARGIN = SUB / 6
// How many ticks early an attack is still let through (see `attack`); and how many late the next step of an attack
// sequence still is (the page times its window by its own clock too).
const COOLDOWN_GRACE_TICKS = 2
const COMBO_GRACE_TICKS = 3
// How long something in flight that stopped is still sent, where it stopped (see `end`).
const ENDED_TICKS = 8
// How many ticks after a rush or a leap should have got its player where it goes its hit all round comes: a tick's grace
// for the page's steps getting here a little late (see `attack`).
const ARRIVAL_GRACE_TICKS = 1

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
  // A player's: how far it knocks what it hurts back (units: its weapon's), else SHOT_KNOCKBACK.
  knockback?: number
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

// A hit still to come of a player's attack (the second turn of a spin; a rush's or a leap's, once the player is where
// it takes them): at tick `at`, from where its player is then, knocking what it hurts `knockback` units away. (Its
// `damage` has the player's set bonus in it already.)
type Later = { at: number; owner: number; area: AttackArea; facing: number; damage: number; weapon: Weapon; tool: ToolKind | undefined; knockback: number }

// A shot being wound up (the bow being drawn, the sling going round, a spear drawn back to throw): it flies at `at`, from
// where its player is then (a thrown weapon sticking where it stops; one that `pierce`s going through what it hits).
type Winding = {
  at: number
  owner: number
  item: ItemId
  angle: number
  speed: number
  damage: number
  lands: ItemId
  ttl: number
  knockback: number
  sticks?: ItemId
  pierce?: boolean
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
}

// The other players, for attacks to hit (the room's; with players not hurting each other, none are ever near).
export type PlayerTargets = {
  // The players other than `except` near a point (within `reach` and their size), where they were at the end of tick
  // `seen` (where the attacker saw them), or where they are without it.
  near: (point: PlayerPosition, reach: number, seen: number | undefined, except: number) => Array<{ id: number; x: number; y: number }>
  // Hurts a player, from a point, pushing them `knockback` units away: whether it did, and they are still up.
  hurt: (id: number, damage: number, from: PlayerPosition, knockback: number) => boolean | undefined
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
    // A plain attack with a weapon that has an attack sequence is the step the page says, if it is the next one (made in
    // time: see nextComboStep), else the first; each step is an attack of its own (see `attacks` in weapons.ts).
    // Anything else (a charged attack, another weapon's) starts the sequence over.
    const step = !command.charged && held.combo ? (command.step === nextComboStep(held, player.combo, tick - COMBO_GRACE_TICKS) ? command.step : 0) : undefined
    // Going on with the sequence can come as soon as the step before's lunge is over (see chainTicks); anything else
    // waits out the cooldown. A couple of ticks' grace: the page times it by its own clock, and an attack sent the moment
    // it is over can land on a tick or two early here.
    const readyAt = step !== undefined && step > 0 && player.combo ? player.combo.at : player.attackReadyAt
    if (tick + COOLDOWN_GRACE_TICKS < readyAt) return { ok: false, why: 'tooSoon' }
    const weapon = step === undefined ? held : comboStep(held, step)
    player.combo = step === undefined ? undefined : { key: held.key, step, at: 0, until: 0 }
    // A charged attack: only with the button held down long enough (since its `charge`), a couple of ticks' grace again.
    const charged = command.charged ? weapon.charged : undefined
    if (command.charged) {
      if (!charged) return { ok: false, why: 'nothing' }
      if (player.chargeFrom === undefined || tick - player.chargeFrom + COOLDOWN_GRACE_TICKS < charged.charge) return { ok: false, why: 'tooSoon' }
    }
    player.chargeFrom = undefined
    // A set of armour worn whole can make every attack hit harder (see armor-sets.ts).
    const extra = setBonus(player.inventory).attack
    const origin = { ...player.position }
    const facing = command.x === origin.x && command.y === origin.y ? 0 : angleTo(origin, command)
    // Creatures are judged where the player saw them (see Animals.nearAt), never later than the tick before this one,
    // which is where they are now.
    const seen = command.seen === undefined ? undefined : Math.min(command.seen, tick - 1)

    if (weapon.basic === 'shot') {
      // Of what it shoots, what is in the ammo slot, or else the first the player has (see ammoFor).
      const ammo = ammoFor(weapon, player.inventory)
      if (ammo === undefined) return { ok: false, why: 'noAmmo' }
      removeItems(player.inventory, ammo, 1)
      // An arrow or a sling stone that misses (falls short at the end of its range, or hits a wall) lies where it came
      // down, to be picked up again. It flies once the windup is over; charged, it was drawn while the button was held,
      // so it flies at once, harder.
      const lands = ammo
      if (charged) {
        const ttl = flightTicks(charged.range, charged.speed)
        const pierce = charged.pierce ? { pierce: true } : {}
        const knockback = charged.knockback
        if (charged.windup > 0)
          this.winding.push({
            at: tick + charged.windup,
            owner: player.id,
            item: ammo,
            angle: facing,
            speed: charged.speed,
            damage: charged.damage + extra,
            lands,
            ttl,
            knockback,
            ...pierce,
          })
        else this.launch(origin, facing, ammo, charged.speed, charged.damage + extra, lands, player.id, { ttl, knockback, ...pierce })
        player.attackReadyAt = tick + charged.windup + charged.cooldown
      } else {
        const ttl = flightTicks(weapon.range, weapon.speed)
        this.winding.push({
          at: tick + weapon.windup,
          owner: player.id,
          item: ammo,
          angle: facing,
          speed: weapon.speed,
          damage: weapon.damage + extra,
          lands,
          ttl,
          knockback: weapon.knockback,
        })
        player.attackReadyAt = tick + weapon.windup + weapon.cooldown
      }
      return { ok: true, moved: 0 }
    }

    if (charged?.kind === 'blast') {
      // An icicle comes down on the spot aimed at (no further off than its range), and shatters there when its delay is
      // up, hurting everything round it.
      const reach = Math.min(charged.range, Math.hypot(command.x - origin.x, command.y - origin.y))
      const x = Math.round(origin.x + Math.cos(facing) * reach)
      const y = Math.round(origin.y + Math.sin(facing) * reach)
      const id = this.nextId++
      this.flying.set(id, {
        id,
        owner: player.id,
        item: charged.projectile ?? 0,
        x,
        y,
        vx: 0,
        vy: 0,
        ttl: Math.max(1, charged.windup + (charged.delay ?? 1)),
        damage: Math.max(1, Math.round(charged.damage + extra)),
        lands: 0,
        blast: { radius: charged.radius ?? SUB },
        knockback: charged.knockback,
      })
      player.attackReadyAt = tick + charged.windup + charged.cooldown
      return { ok: true, moved: 0 }
    }

    if (weapon.basic === 'cast') {
      // A staff: what it casts flies once the windup is over, using nothing up and leaving nothing where it comes down.
      const ttl = flightTicks(weapon.range, weapon.speed)
      this.winding.push({
        at: tick + weapon.windup,
        owner: player.id,
        item: weapon.projectile ?? 0,
        angle: facing,
        speed: weapon.speed,
        damage: weapon.damage + extra,
        lands: 0,
        ttl,
        knockback: weapon.knockback,
      })
      player.attackReadyAt = tick + weapon.windup + weapon.cooldown
      return { ok: true, moved: 0 }
    }

    if (charged?.kind === 'throw') {
      // The weapon itself flies, and sticks in the ground where it stops.
      const held = player.inventory.slots[command.slot]
      const item = held.item
      takeFromSlot(player.inventory, command.slot, 1)
      const ttl = flightTicks(charged.range, charged.speed)
      if (charged.windup > 0)
        this.winding.push({
          at: tick + charged.windup,
          owner: player.id,
          item,
          angle: facing,
          speed: charged.speed,
          damage: charged.damage + extra,
          lands: 0,
          ttl,
          knockback: charged.knockback,
          sticks: item,
        })
      else this.launch(origin, facing, item, charged.speed, charged.damage + extra, 0, player.id, { ttl, knockback: charged.knockback, sticks: item })
      player.attackReadyAt = tick + charged.windup + charged.cooldown
      return { ok: true, moved: 0 }
    }

    const area = charged?.area ?? basicArea(weapon)!
    const damage = (charged?.damage ?? weapon.damage) + extra
    const knockback = charged ? charged.knockback : weapon.knockback
    const tool = toolIn(player.inventory, command.slot)
    if (charged && CHARGED_TRAITS[charged.kind].travels) {
      // The player goes to the spot aimed at: their page moves them there, as for a dash (see `lungeOf`), through
      // whatever is in the way (a leap over it, a rush through it); once they are there, it hits everything all round
      // them, from where they are then (a leap knocking it all well away). Nothing hurts them on the way.
      const travel = travelTicks(charged)
      const arrives = tick + charged.windup + travel + ARRIVAL_GRACE_TICKS
      player.dashingUntil = arrives + 1
      player.invulnerableUntil = arrives
      this.later.push({ at: arrives, owner: player.id, area, facing, damage, weapon, tool, knockback })
      player.attackReadyAt = tick + attackTicks(weapon, true)
      return { ok: true, moved: 0 }
    }
    // A dash runs the player through whatever is in the way (see GameRoom.separateBodies), and nothing hurts them on
    // the way.
    if (charged?.kind === 'dash') {
      player.dashingUntil = tick + (charged.windup ?? 0) + DASH_THROUGH_TICKS
      player.invulnerableUntil = tick + (charged.windup ?? 0) + DASH_TICKS
    }
    // It lands after its windup (at once, without one): from where the player is then.
    const windup = charged ? charged.windup : weapon.windup
    const moved = windup > 0 ? 0 : this.strike(context, area, origin, facing, damage, seen, weapon, tool, knockback)
    if (windup > 0) this.later.push({ at: tick + windup, owner: player.id, area, facing, damage, weapon, tool, knockback })
    // An oar's stroke also pushes the raft its player is aboard the way it is aimed.
    if (weapon.basic === 'row' && !charged) context.rafts.row(facing)
    // A spin goes round again: each later turn hits from where the player is then.
    for (let turn = 1; turn < (charged?.hits ?? 1); turn++) {
      this.later.push({ at: tick + windup + turn * SPIN_TICKS, owner: player.id, area, facing, damage, weapon, tool, knockback })
    }
    player.attackReadyAt = tick + attackTicks(weapon, charged !== undefined)
    // The next step can be made once this one's lunge is over, until its window after that.
    if (player.combo) {
      player.combo.at = tick + chainTicks(weapon)
      player.combo.until = player.combo.at + held.combo!.window
    }
    return { ok: true, moved }
  }

  // A melee attack covering `area` from `origin` along `facing`: it hurts every creature and other player inside it
  // (judged where the attacker saw them, at `seen`), walls or not, and hits every plant, rock and
  // building in it too, so lining them up clears them faster. Gives how many items that dropped into the inventory.
  private strike(
    context: CommandContext,
    area: AttackArea,
    origin: PlayerPosition,
    facing: number,
    damage: number,
    seen: number | undefined,
    weapon: Weapon,
    tool: ToolKind | undefined,
    knockback: number,
  ): number {
    let moved = 0
    const reach = areaReach(area)
    // Knocked back from where a strike comes down, else from the attacker.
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
        moved += this.hurt(context, creatures, spot.id, damage, from, knockback)
        this.players?.dealt?.(context.player.id)
        this.players?.struck?.(context.player.id, creatures, spot.id)
      }
    }
    if (weapon.catches) return moved
    for (const other of this.players?.near(origin, reach, seen, context.player.id) ?? []) {
      if (!inArea(area, origin, facing, other, PLAYER_HALF_SIZE)) continue
      this.players!.hurt(other.id, damage, from, weapon.charged?.kind === 'leap' && area === weapon.charged.area ? knockback : 0)
      this.players!.dealt?.(context.player.id)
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

  // Hurts a creature (knocked back `knockback` units, and stunned a little); if that kills it, what it drops goes where
  // the player's drops go, round where it was. Gives how many items that was.
  private hurt(context: CommandContext, creatures: Creatures, id: number, damage: number, from: PlayerPosition, knockback: number): number {
    const where = creatures.where(id)
    const drops = creatures.damage(id, damage, from, context.tick, { knockback, stun: HIT_STUN_TICKS }, context.player.id)
    return drops && where ? giveDrops(context, where, id, drops) : 0
  }

  private launch(
    from: PlayerPosition,
    angle: number,
    item: ItemId,
    speed: number,
    damage: number,
    lands: ItemId,
    owner: number,
    options: { ttl: number; knockback: number; sticks?: ItemId; pierce?: boolean },
  ): void {
    const id = this.nextId++
    this.flying.set(id, {
      id,
      owner,
      item,
      x: from.x,
      y: from.y,
      vx: Math.round(Math.cos(angle) * speed),
      vy: Math.round(Math.sin(angle) * speed),
      ttl: options.ttl,
      damage: Math.max(1, Math.round(damage)),
      lands,
      knockback: options.knockback,
      ...(options.sticks ? { sticks: options.sticks } : {}),
      ...(options.pierce ? { pierced: new Set<string>() } : {}),
    })
  }

  // ---- monsters' attacks and spells

  // Something a monster shoots (an arrow, a shard of ice, the golem's fist) from a point (units) along `angle`, at
  // `speed` units a tick, for `ttl` ticks (`width` units across, if it is wider than an arrow). It only hurts players,
  // and flies through creatures.
  hostileShot(item: ItemId, x: number, y: number, angle: number, speed: number, damage: number, ttl: number, width?: number): void {
    const id = this.nextId++
    this.flying.set(id, {
      id,
      owner: 0,
      item,
      x,
      y,
      vx: Math.round(Math.cos(angle) * speed),
      vy: Math.round(Math.sin(angle) * speed),
      ttl,
      damage,
      lands: 0,
      hostile: true,
      ...(width !== undefined ? { reach: Math.max(HIT_MARGIN, Math.round(width / 2)) } : {}),
    })
  }

  // A twister from a point to a point (units), at `speed` units a tick, `width` units across, which then sits there
  // spinning for `linger` ticks: it blows through everything, hurting each player it reaches (or who walks into it) once.
  twister(item: ItemId, x: number, y: number, toX: number, toY: number, speed: number, damage: number, linger: number, width: number): void {
    const id = this.nextId++
    const length = Math.hypot(toX - x, toY - y)
    const moving = Math.max(1, Math.ceil(length / Math.max(1, speed)))
    const angle = Math.atan2(toY - y, toX - x)
    const stop = { x: Math.round(toX), y: Math.round(toY) }
    this.flying.set(id, {
      id,
      owner: 0,
      item,
      x,
      y,
      vx: Math.round(Math.cos(angle) * speed),
      vy: Math.round(Math.sin(angle) * speed),
      ttl: moving + Math.max(1, linger),
      damage,
      lands: 0,
      hostile: true,
      twister: { width, blown: new Set(), moving, stop },
    })
  }

  // Something lobbed from one point to another (units) over `ticks` ticks, `peak` units up at the top of its arc: where
  // it comes down it bursts, hurting every player within `radius` units (a goblin shaman's hex).
  lob(item: ItemId, fromX: number, fromY: number, toX: number, toY: number, ticks: number, peak: number, radius: number, damage: number): void {
    const id = this.nextId++
    const total = Math.max(1, ticks)
    this.flying.set(id, {
      id,
      owner: 0,
      item,
      x: fromX,
      y: fromY,
      vx: 0,
      vy: 0,
      ttl: total,
      damage,
      lands: 0,
      hostile: true,
      blast: { radius },
      lob: { fromX, fromY, toX, toY, total, peak },
    })
  }

  // An icicle falling on a point (units): `ttl` ticks after this (while pages show it falling, and where), it shatters,
  // hurting every player within `radius` units.
  icicle(item: ItemId, x: number, y: number, ttl: number, radius: number, damage: number): void {
    const id = this.nextId++
    this.flying.set(id, { id, owner: 0, item, x, y, vx: 0, vy: 0, ttl, damage, lands: 0, hostile: true, blast: { radius } })
  }

  // ---- what is in flight

  // Lets fly the shots whose windup is over, then moves everything in flight on, in steps short enough not to pass
  // through anything: it stops in whatever solid it flies into, hurts the first creature (or, a monster's, player) it
  // reaches, and otherwise comes down when its time is up.
  step(context: CombatContext): void {
    // The later turns of spins, from where their players are now.
    const hits = this.later.filter((later) => later.at <= context.tick)
    this.later = this.later.filter((later) => later.at > context.tick)
    for (const later of hits) {
      const as = context.asPlayer(later.owner)
      if (as) this.strike(as, later.area, { ...as.player.position }, later.facing, later.damage, undefined, later.weapon, later.tool, later.knockback)
    }
    const due = this.winding.filter((shot) => shot.at <= context.tick)
    this.winding = this.winding.filter((shot) => shot.at > context.tick)
    for (const shot of due) {
      const from = this.players?.position(shot.owner)
      if (from)
        this.launch(from, shot.angle, shot.item, shot.speed, shot.damage, shot.lands, shot.owner, {
          ttl: shot.ttl,
          knockback: shot.knockback,
          ...(shot.sticks ? { sticks: shot.sticks } : {}),
          ...(shot.pierce ? { pierce: true } : {}),
        })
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
        for (const player of this.players?.everyone(shot, shot.blast?.radius ?? 0) ?? [])
          this.players!.hurt(player.id, shot.damage, shot, shot.knockback ?? SHOT_KNOCKBACK)
        this.end(context, shot)
        continue
      }
      // A twister: on through everything to where it stops, then spinning there, hurting each player it reaches once,
      // until its time is up.
      if (shot.twister) {
        const twister = shot.twister
        const blown = twister.blown
        if (twister.moving > 0) {
          twister.moving--
          shot.x = twister.moving === 0 ? twister.stop.x : shot.x + shot.vx
          shot.y = twister.moving === 0 ? twister.stop.y : shot.y + shot.vy
        }
        for (const player of this.players?.everyone(shot, shot.twister.width / 2) ?? []) {
          if (blown.has(player.id)) continue
          blown.add(player.id)
          this.players!.hurt(player.id, shot.damage, { x: shot.x - shot.vx, y: shot.y - shot.vy }, shot.knockback ?? SHOT_KNOCKBACK)
        }
        if (--shot.ttl <= 0) this.end(context, shot)
        continue
      }
      if (shot.blast) {
        if (--shot.ttl > 0) continue
        if (shot.hostile) {
          for (const player of this.players?.everyone(shot, shot.blast.radius) ?? [])
            this.players!.hurt(player.id, shot.damage, shot, shot.knockback ?? SHOT_KNOCKBACK)
        } else {
          // A player's: every creature round it, and every other player (with players hurting each other).
          for (const creatures of this.hurtable) {
            for (const target of creatures.nearAt(shot, shot.blast.radius)) {
              const drops = creatures.damage(
                target.id,
                shot.damage,
                shot,
                context.tick,
                { knockback: shot.knockback ?? SHOT_KNOCKBACK, stun: HIT_STUN_TICKS },
                shot.owner,
              )
              if (drops) context.dropRound({ x: target.x, y: target.y }, target.id, drops)
              this.players?.dealt?.(shot.owner)
              this.players?.struck?.(shot.owner, creatures, target.id)
            }
          }
          for (const other of this.players?.near(shot, shot.blast.radius, undefined, shot.owner) ?? []) {
            this.players!.hurt(other.id, shot.damage, shot, shot.knockback ?? SHOT_KNOCKBACK)
            this.players!.dealt?.(shot.owner)
          }
        }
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
        const struck = shot.hostile ? this.players?.everyone(shot, shot.reach ?? HIT_MARGIN)[0] : this.players?.near(shot, HIT_MARGIN, undefined, shot.owner)[0]
        if (struck) {
          const hurt = this.players!.hurt(struck.id, shot.damage, from, shot.knockback ?? SHOT_KNOCKBACK)
          if (!shot.hostile) {
            this.players!.dealt?.(shot.owner)
            if (hurt) this.afflictWith(shot, context.tick, { player: struck.id })
          }
          this.end(context, shot)
          this.stickIn(context, shot)
          done = true
          break
        }
        if (shot.hostile) continue
        for (const creatures of this.hurtable) {
          const target = creatures.nearAt(shot, HIT_MARGIN)[0]
          if (!target) continue
          const drops = creatures.damage(
            target.id,
            shot.damage,
            from,
            context.tick,
            { knockback: shot.knockback ?? SHOT_KNOCKBACK, stun: HIT_STUN_TICKS },
            shot.owner,
          )
          if (drops) context.dropRound({ x: target.x, y: target.y }, target.id, drops)
          else this.afflictWith(shot, context.tick, { creatures, id: target.id })
          this.players?.dealt?.(shot.owner)
          this.players?.struck?.(shot.owner, creatures, target.id)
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

  // A player's piercing shot where it has got to: every other player (with players hurting each other) and every
  // creature it reaches that it has not hurt yet is hurt (each once: `pierced`), and it flies on.
  private pierce(context: CombatContext, shot: Projectile, pierced: Set<string>, from: PlayerPosition): void {
    for (const player of this.players?.near(shot, HIT_MARGIN, undefined, shot.owner) ?? []) {
      if (pierced.has(`p${player.id}`)) continue
      pierced.add(`p${player.id}`)
      const hurt = this.players!.hurt(player.id, shot.damage, from, shot.knockback ?? SHOT_KNOCKBACK)
      this.players!.dealt?.(shot.owner)
      if (hurt) this.afflictWith(shot, context.tick, { player: player.id })
    }
    this.hurtable.forEach((creatures, set) => {
      for (const target of creatures.nearAt(shot, HIT_MARGIN)) {
        if (pierced.has(`${set}:${target.id}`)) continue
        pierced.add(`${set}:${target.id}`)
        const drops = creatures.damage(
          target.id,
          shot.damage,
          from,
          context.tick,
          { knockback: shot.knockback ?? SHOT_KNOCKBACK, stun: HIT_STUN_TICKS },
          shot.owner,
        )
        if (drops) context.dropRound({ x: target.x, y: target.y }, target.id, drops)
        else this.afflictWith(shot, context.tick, { creatures, id: target.id })
        this.players?.dealt?.(shot.owner)
        this.players?.struck?.(shot.owner, creatures, target.id)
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

  // Something in flight comes down: what lands (an arrow, a sling stone) lies there, and a thrown spear sticks in the ground.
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
