import {
  CATCHABLE_BEES,
  itemId,
  attackClear,
  BUILDINGS,
  CAMP_KINDS,
  CAMPS,
  CAMP_ROCKS,
  campFrostgrassSpots,
  campFrostgrass,
  campRockSpots,
  chunkOfTile,
  dungeonBlocks,
  floorDiv,
  getItem,
  graveyardBoxes,
  groundBlocks,
  inSwing,
  isInsideWorld,
  monsterDef,
  moveBox,
  PLAYER_HALF_SIZE,
  Rng,
  SUB,
  tileMiddle,
  TPS,
  type CampKind,
  type Entity,
  type FactoryWorld,
  type IsSolid,
  type ItemId,
  type MonsterAct,
  type MonsterAttack,
  type MonsterDef,
  type MonsterInfo,
  type PlayerPosition,
  type Terrain,
} from '@factory/shared'
import type { Body } from '../bodies.ts'
import type { Dropped } from '../../combat/drops.ts'
import { looksNow, type HitEffects } from '../creatures.ts'
import { isMonster, type Monster } from '../mob.ts'
import { callOthers, lookRound, stepBlow, type LookRules } from '../hunting.ts'
import type { Foe } from '../pets.ts'
import { pursue, sightClear, stepToward, straightClear } from '../steering.ts'
import type { MobStore } from '../mob-store.ts'

// The monsters (see data/mobs): the skeletons that keep the mountains' camps (see `tendCamps`) and guard the
// dungeons' rooms (see dungeons.ts), the bosses (the frost lich and what it calls up, see frost-lich.ts, and the golem, see golem.ts), the goblins (and their
// archers and shamans) that keep the meadow's camps and the mummies the desert's tombs, and the bees out of their hives
// (what they do is bees.ts's: here they are only kept, and hit). Like the animals,
// they are the server's alone: pages are sent where they are with the players' positions, and what each one is
// (MonsterInfo) whenever that changes.
//
// What a monster does:
// Like the hostile animals, it hunts players as every hunter does (see hunting.ts), its own way:
// - It stands where it keeps (its post round a camp's fire, or in its room) until it sees a player within its
//   `aggroRadius` (walls hide them), and then goes for them, calling every other monster within ALERT_RADIUS that can
//   see it. Hurt, it goes for whoever hurt it, and calls the others the same way.
// - It gives a chase up once the player is more than its `leash` from where it keeps, or out of its sight for
//   LOST_TICKS, and goes back, not taking up another chase by itself for CALM_TICKS.
// - It attacks (see `attack` in its file in data/mobs): a skeleton winds up and swings its sword close in, or from further off
//   winds up a charge and dashes through the player; an archer (a skeleton's or a goblin's) aims and looses an arrow, and a goblin shaman a hex; a wisp drifts after the nearest
//   player and bursts against them; a goblin walks up to the player and hits them. A monster winding up or making an attack (a skeleton's
//   swing, charge or dash, a goblin's jab, a mummy's slam) is not knocked back (nor stunned) by a hit; and a boss never
//   is. The charge and the arrow are aimed where the player was a moment before, so one who
//   keeps moving can get out of the way.
// - Every hit on it knocks it back a little and stuns it for a moment (see combat.ts).

// Going home after giving up, a monster goes RETURN_PACE times as fast as it chases.
const RETURN_PACE = 2
// How long a monster that gave up a chase leaves players alone, and how long a player out of its sight it chases.
const CALM_TICKS = 6 * TPS
const LOST_TICKS = 4 * TPS
// Noticing, or hurt, a monster calls the others within this many tiles that can see it.
const ALERT_RADIUS = 10
// A skeleton starts its swing with the player within this share of its reach (so it lands as they move).
const SWING_START = 0.8
// An arrow flies for as long as it takes to go this many times the archer's range.
const ARROW_FLIGHT = 1.5
// A wisp bursting against a player knocks them back this far (units).
const WISP_KNOCKBACK = Math.round(0.4 * SUB)

// The camps: one round each skeletons' tent, goblins' lean-to and mummies' tomb standing in the world (see `isCampKind`:
// the seed grows them, and a camp made or spawned can be put down in its own land). Each keeps the monsters its kind
// has in data/camps.json (see CAMPS), first put CAMP_POST tiles out from what keeps it. One that is killed comes back
// its camp's `respawnSeconds` later, once a player is within CAMP_ACTIVE tiles of the camp and none is within
// CAMP_UNSEEN tiles (so they never appear in front of anyone); and as one comes back, the camp's rocks that have been
// broken come back too, and its frostgrass that was picked (see `refillRocks`). Broken, what keeps a camp is gone, and so is the camp: its monsters still
// standing stay, but none comes back. Looked after every CAMP_EVERY ticks.
const CAMP_POST = 2.2
// A camp's middle, where its monsters keep to (its fire), is this many tiles in front of (south of) what keeps it, which
// stands in the way.
const CAMP_FRONT = 2
const CAMP_ACTIVE = 64
const CAMP_UNSEEN = 14
const CAMP_EVERY = TPS
// A camp's monsters patrol: each walks (at PATROL_PACE of its chasing speed) to a spot within its camp's `patrolRadius`
// tiles of the camp's fire (PATROL_RADIUS for one with no camp), stands there PATROL_WAIT_MIN to PATROL_WAIT_MAX ticks,
// and picks another. Of PATROL_TRIES spots it takes the one furthest from the others of its camp (and where they are
// going), so they spread out rather than clump.
const PATROL_RADIUS = CAMPS['skeleton-camp'].patrolRadius
const PATROL_PACE = 0.4
const PATROL_WAIT_MIN = 2 * TPS
const PATROL_WAIT_MAX = 6 * TPS
const PATROL_TRIES = 8
// Wisps that overlap push each other apart by this share of the overlap each tick.
const WISP_PUSH = 0.35

// What the monsters need from the room on a tick.
export type MonsterContext = {
  world: FactoryWorld
  terrain: Terrain
  seed: number
  tick: number
  players: ReadonlyArray<{ id: number; position: PlayerPosition }>
  // Whether a chunk has been grown yet; monsters keep to ground that has.
  isGrown: (chunk: number) => boolean
  // What players cannot walk into, for where a monster pushes one.
  solidForPlayers: IsSolid
  // Hurts a player, from a point, pushing them `knockback` units away.
  hurtPlayer: (id: number, damage: number, from: PlayerPosition, knockback: number) => void
  // Looses something at the players (it flies through creatures): from a point, along `angle`, at `speed` units a
  // tick, for `ttl` ticks.
  shoot: (item: ItemId, x: number, y: number, angle: number, speed: number, damage: number, ttl: number) => void
  // Looses a twister (it blows through everything, hurting each player it reaches once): from a point to a point, at
  // `speed` units a tick, `width` units across, where it sits spinning for `linger` ticks.
  twister: (item: ItemId, x: number, y: number, toX: number, toY: number, speed: number, damage: number, linger: number, width: number) => void
  // Lobs something up and over from a point to a point (units), coming down `ticks` later, `peak` units up at the top,
  // and bursting there, hurting every player within `radius` units.
  lob: (item: ItemId, x: number, y: number, toX: number, toY: number, ticks: number, peak: number, radius: number, damage: number) => void
  // Where a player was `ago` ticks before (or is, if that is not known), for aiming behind them.
  playerWas: (id: number, ago: number) => PlayerPosition | undefined
  // Puts a camp's rock, or its frostgrass, back on a tile (see `refillRocks`).
  addRock?: (kind: 'rock' | 'tin-rock' | 'copper-rock' | 'frostgrass', x: number, y: number) => void
}

// A camp: what keeps it (its ID, kind and tile), its middle (units: the fire, CAMP_FRONT tiles in front of what keeps
// it), how far round it they patrol (tiles), how long one killed takes to come back (ticks), and its places (each with
// the monster that keeps it).
type Camp = {
  id: number
  kind: CampKind
  tileX: number
  tileY: number
  x: number
  y: number
  patrol: number
  respawn: number
  // Each place round it and the monster in it (0 while it waits to come back); `extra`, one still standing from before
  // the camp's numbers were rolled again, fewer, which nothing takes the place of once it is gone (see `rollPlaces`).
  places: Array<{ id: number; respawnAt: number; def: MonsterDef; extra?: boolean }>
}

export class Monsters {
  private readonly rng: Rng
  // By the ID of what keeps each.
  private readonly camps = new Map<number, Camp>()

  // `keepCamps`: whether the camps are kept (off for tests that want the mountains empty).
  constructor(
    private readonly store: MobStore,
    seed: number,
    private readonly keepCamps = true,
  ) {
    this.rng = new Rng((seed ^ 0x5ce1e7) >>> 0)
  }

  // ---- what there is

  // The monsters, in ID order (as the set keeps them), and one by its ID (undefined if it is gone, or no monster).
  list(): Monster[] {
    return this.store.list().filter(isMonster)
  }

  get(id: number): Monster | undefined {
    const mob = this.store.get(id)
    return mob && isMonster(mob) ? mob : undefined
  }

  // Takes one away (let go, cleared away, gone home): not killed, it drops nothing.
  remove(id: number): void {
    if (this.get(id)) this.store.remove(id)
  }

  // A bug net's swing over a bee (a worker or a queen): it is caught, as the item of its kind, and gone (to its hive,
  // as if it had been killed: see bees.ts). Nothing else is caught.
  capture(id: number): ItemId | undefined {
    const monster = this.get(id)
    if (!monster || !CATCHABLE_BEES.includes(monster.def.kind)) return undefined
    this.remove(id)
    return itemId(monster.def.kind)
  }

  info(monster: Monster): MonsterInfo {
    const act = monster.fight.casting ?? this.actInfo(monster)
    return {
      id: monster.id,
      kind: monster.def.kind,
      hp: Math.max(0, Math.round(monster.hp)),
      maxHp: monster.maxHp,
      ...(monster.target !== 0 ? { angry: true } : {}),
      ...(act ? { act } : {}),
      ...(monster.struckAt !== undefined ? { struck: monster.struckAt } : {}),
      ...(this.store.effectKinds(monster) ? { effects: this.store.effectKinds(monster) } : {}),
      ...(monster.poisoned ? { poisoned: true } : {}),
    }
  }

  private actInfo(monster: Monster): MonsterAct | undefined {
    const windup = monster.windup
    if (!monster.fight.act && windup && monster.def.fight.attack.kind === 'melee')
      return { k: 'jab', angle: Math.round(windup.angle * 100) / 100, ticks: windup.until - windup.at, at: windup.at }
    const act = monster.fight.act
    if (!act || act.k === 'recover') return undefined
    return {
      k: act.k,
      angle: Math.round(act.angle * 100) / 100,
      ticks: act.until - act.at,
      at: act.at,
      ...(act.to ? { to: [Math.round(act.to.x), Math.round(act.to.y)] as [number, number] } : {}),
    }
  }

  // A monster as a pet sees it on a tick, to fight (see Foe): hostile, but for a bee not yet angry; a boss fights whoever
  // it is after all the while.
  foe(monster: Monster, tick: number): Foe {
    return {
      id: monster.id,
      x: monster.x,
      y: monster.y,
      halfSize: monster.def.halfSize,
      after: monster.target,
      ...(monster.def.fight.boss && monster.target !== 0
        ? { attacked: { player: monster.target, at: tick } }
        : monster.fight.attacked
          ? { attacked: monster.fight.attacked }
          : {}),
      hostile: !isBee(monster) || monster.target !== 0,
    }
  }

  // The camps' middles (units), for tests and the debug view.
  campMiddles(): ReadonlyArray<{ x: number; y: number }> {
    return [...this.camps.values()]
  }

  // ---- making them

  spawn(def: MonsterDef, x: number, y: number, options: { dungeon?: number; room?: number; post?: { camp: number; slot: number }; hp?: number } = {}): Monster {
    const hp = options.hp ?? def.hp
    const monster: Monster = {
      id: this.store.newId(),
      def,
      x,
      y,
      hp,
      maxHp: hp,
      vx: 0,
      vy: 0,
      stunnedUntil: 0,
      target: 0,
      readyAt: 0,
      fight: {
        homeX: x,
        homeY: y,
        calmUntil: 0,
        bornAt: this.store.tick(),
        ...(options.dungeon !== undefined ? { dungeon: options.dungeon } : {}),
        ...(options.room !== undefined ? { room: options.room } : {}),
        ...(options.post ? { post: options.post } : {}),
      },
    }
    return this.store.add(monster)
  }

  // Sets a monster on a player.
  provoke(id: number, playerId: number, tick: number): void {
    const monster = this.get(id)
    if (!monster) return
    monster.target = playerId
    monster.fight.lostSince = undefined
    monster.fight.calmUntil = tick
  }

  // A monster is whole again, after no one, back where it keeps (a boss whose challengers have all fallen or fled).
  reset(id: number, tick: number, hp?: number): void {
    const monster = this.get(id)
    if (!monster) return
    monster.target = 0
    monster.maxHp = hp ?? monster.def.hp
    monster.hp = monster.maxHp
    monster.x = monster.fight.homeX
    monster.y = monster.fight.homeY
    monster.fight.act = undefined
    monster.fight.casting = undefined
    monster.fight.hurtBy = undefined
    monster.fight.calmUntil = tick + CALM_TICKS
  }

  // ---- being hit (see combat.ts)

  // A monster is hurt by `amount` (less its armour, never all of it), from a point, by a player (`by`): knocked back
  // and stunned (unless it is winding up or making an attack, or is a boss), and it goes for whoever hurt it, calling the
  // others. Gives what it drops if that killed it: a boss also leaves everyone who hurt it one of its `rewards`, bound
  // to them.
  damage(id: number, amount: number, from: PlayerPosition, tick: number, effects: HitEffects = {}, by = 0): Dropped | undefined {
    const monster = this.get(id)
    if (!monster) return undefined
    // Winding up a plain blow (a mummy's or a goblin's, a bee's sting: see `stepBlow`) is not an attack it is committed
    // to, as a swing, a charge or a slam is: a hit stops it, and knocks it back as any hit does.
    const plain = monster.windup !== undefined
    const attacking =
      monster.fight.act?.k === 'swing' || monster.fight.act?.k === 'charge' || monster.fight.act?.k === 'dash' || monster.fight.act?.k === 'slam'
    if (monster.def.fight.boss && by !== 0) (monster.fight.hurtBy ??= new Set()).add(by)
    this.store.takeBlow(monster, amount, from, tick, effects, monster.def.fight.boss || attacking)
    if (!effects.quiet) {
      if (plain) monster.windup = undefined
    }
    if (monster.hp > 0) {
      if (by !== 0 && !monster.def.fight.boss && monster.def.fight.aggroRadius > 0) {
        monster.target = by
        monster.fight.lostSince = undefined
        this.alert(monster, by, tick)
      }
      return undefined
    }
    const drops: Dropped = []
    for (const drop of monster.def.drops) {
      const count = drop.min + this.rng.nextInt(drop.max - drop.min + 1)
      if (count > 0) drops.push([getItem(drop.item).key, count])
    }
    const rewards = monster.def.fight.rewards
    if (rewards.length > 0) {
      for (const player of [...(monster.fight.hurtBy ?? [])].sort((a, b) => a - b))
        drops.push([getItem(rewards[this.rng.nextInt(rewards.length)]).key, 1, 'bound', player])
    }
    return drops
  }

  // ---- each tick

  step(context: MonsterContext): void {
    if (this.keepCamps && context.tick % CAMP_EVERY === 0) this.tendCamps(context)
    const blocked = this.blockedFor(context)
    for (const monster of this.list()) {
      if (!this.store.has(monster.id)) continue
      // Bees fly, knocked about over anything, and do what bees.ts has them do.
      if (isBee(monster)) {
        this.store.slide(monster, () => false)
        continue
      }
      this.store.slide(monster, blocked)
      if (monster.def.fight.attack.kind === 'touch') {
        this.drift(context, monster)
        continue
      }
      // A boss fights as its fight has it (see dungeons.ts).
      if (monster.def.fight.attack.kind === 'spells' || monster.def.fight.attack.kind === 'golem') continue
      if (monster.stunnedUntil > context.tick) continue
      if (looksNow(monster, context.tick)) lookRound(context, monster, this.looking)
      const was = { act: monster.fight.act, windup: monster.windup, struck: monster.struckAt }
      this.act(context, monster, blocked)
      // An attack begun on a player (anything but standing after one, a blow wound up too), or a blow struck straight off.
      const began =
        (monster.fight.act !== undefined && monster.fight.act !== was.act && monster.fight.act.k !== 'recover') ||
        (monster.windup !== undefined && monster.windup !== was.windup)
      if (monster.target !== 0 && (began || monster.struckAt !== was.struck)) monster.fight.attacked = { player: monster.target, at: context.tick }
    }
    this.spreadWisps()
    // Ones of a kind crowding together spread apart a little (a bee over anything); not one dashing.
    this.store.unclump(
      this.list().filter((monster) => monster.fight.act?.k !== 'dash'),
      (monster) => (isBee(monster) ? () => false : blocked),
    )
  }

  // Wisps that overlap push each other apart (they are not bodies, see `bodies`), kept out of the dungeon's walls.
  private spreadWisps(): void {
    const wisps = this.list().filter((monster) => monster.def.fight.attack.kind === 'touch')
    const walls: IsSolid = (x, y) => dungeonBlocks(x, y)
    for (let i = 0; i < wisps.length; i++) {
      for (let j = i + 1; j < wisps.length; j++) {
        const a = wisps[i]
        const b = wisps[j]
        if (a.fight.dungeon !== b.fight.dungeon) continue
        // As far apart as they are drawn wide, so they never look to overlap.
        const apart = Math.max(a.def.halfSize + b.def.halfSize, ((a.def.size + b.def.size) / 2) * SUB)
        let dx = b.x - a.x
        let dy = b.y - a.y
        let distance = Math.hypot(dx, dy)
        if (distance >= apart) continue
        if (distance < 1) {
          // Right on top of each other: apart along a way picked from their ids.
          const angle = a.id * 1.7 + b.id * 2.3
          dx = Math.cos(angle)
          dy = Math.sin(angle)
          distance = 1
        }
        const push = ((apart - distance) / 2) * WISP_PUSH + 1
        const px = Math.round((dx / distance) * push)
        const py = Math.round((dy / distance) * push)
        Object.assign(a, moveBox(a, -px, -py, a.def.halfSize, walls))
        Object.assign(b, moveBox(b, px, py, b.def.halfSize, walls))
      }
    }
  }

  // How a monster looks round for players (see hunting.ts). After someone, it gives them up once they are more than its
  // leash from where it keeps (or gone), or out of its sight for LOST_TICKS. After nobody, once it is calm again, it
  // notices a player within its `aggroRadius` that it can see (walls hide them), no further than its leash from where it
  // keeps; and goes for them, calling the others (see `alert`).
  private readonly looking: LookRules<Monster, MonsterContext> = {
    keepAfter: (context, monster, target) => {
      const { tick } = context
      const fromHome = target ? Math.hypot(target.position.x - monster.fight.homeX, target.position.y - monster.fight.homeY) : Infinity
      if (!target || fromHome > monster.def.fight.leash) return this.giveUp(monster, tick)
      if (this.canSee(context, monster, target.position)) monster.fight.lostSince = undefined
      else {
        monster.fight.lostSince ??= tick
        if (tick - monster.fight.lostSince >= LOST_TICKS) this.giveUp(monster, tick)
      }
    },
    reach: (context, monster) => (context.tick < monster.fight.calmUntil || monster.def.fight.aggroRadius <= 0 ? undefined : monster.def.fight.aggroRadius),
    notices: (context, monster, player) =>
      Math.hypot(player.position.x - monster.fight.homeX, player.position.y - monster.fight.homeY) <= monster.def.fight.leash &&
      this.canSee(context, monster, player.position),
    goFor: (context, monster, player) => {
      monster.target = player.id
      monster.fight.lostSince = undefined
      this.alert(monster, player.id, context.tick)
    },
    ties: 'first',
  }

  // Calls the monsters near one (within ALERT_RADIUS, that can see it) that are not after anyone onto a player; a camp's
  // skeleton calls every other of its camp, wherever they are on their patrols, and a dungeon's guard every other in its
  // room. (Those called do not call others in turn.)
  private alert(monster: Monster, playerId: number, tick: number): void {
    callOthers(
      monster,
      () => this.list(),
      (other) => {
        if (other === monster || other.target !== 0 || other.def.fight.aggroRadius <= 0 || other.fight.dungeon !== monster.fight.dungeon) return false
        const campmate =
          (monster.fight.post !== undefined && other.fight.post?.camp === monster.fight.post.camp) ||
          (monster.fight.room !== undefined && other.fight.room === monster.fight.room)
        return campmate || (Math.hypot(other.x - monster.x, other.y - monster.y) <= ALERT_RADIUS * SUB && sightClear(other, monster))
      },
      (other) => {
        other.target = playerId
        other.fight.lostSince = undefined
        other.fight.calmUntil = tick
        other.fight.patrol = undefined
      },
      false,
    )
  }

  private giveUp(monster: Monster, tick: number): void {
    monster.target = 0
    monster.fight.patrol = undefined
    monster.fight.lostSince = undefined
    monster.fight.act = undefined
    monster.windup = undefined
    monster.fight.calmUntil = tick + CALM_TICKS
  }

  // Whether nothing solid lies between a monster and a point (a dungeon's walls, a tree, a rock).
  private canSee(context: MonsterContext, monster: Monster, point: PlayerPosition): boolean {
    return sightClear(monster, point) && attackClear(context.world, monster, point)
  }

  // Chasing and attacking, or going back to where it keeps.
  private act(context: MonsterContext, monster: Monster, blocked: IsSolid): void {
    const { tick } = context
    const attack = monster.def.fight.attack
    // In the middle of an attack: it carries on with it, standing.
    if (monster.fight.act) {
      if (monster.fight.act.k === 'recover') {
        if (tick >= monster.fight.act.until) monster.fight.act = undefined
        return
      }
      const target = context.players.find((player) => player.id === monster.target)
      if (monster.fight.act.k === 'aim' && (attack.kind === 'bow' || attack.kind === 'lob' || attack.kind === 'twister')) {
        // Aiming: it turns to follow where the player was a moment ago while it can see them, and looses at the end (an
        // arrow straight at them, or a spell lobbed up and over onto where they are).
        if (!target) {
          monster.fight.act = undefined
          return
        }
        if (this.canSee(context, monster, target.position)) monster.fight.act.angle = this.aimBehind(context, monster, target.id, attack.lead)
        if (tick < monster.fight.act.until) return
        if (attack.kind === 'bow') {
          context.shoot(
            attack.item,
            monster.x,
            monster.y,
            monster.fight.act.angle,
            attack.speed,
            attack.damage,
            Math.ceil((attack.range * ARROW_FLIGHT) / Math.max(1, attack.speed)),
          )
        } else if (attack.kind === 'twister') {
          // On to `past` beyond where the player was, the way it aimed, and there it sits spinning for `linger`.
          const at = context.playerWas(target.id, attack.lead) ?? target.position
          const away = Math.hypot(at.x - monster.x, at.y - monster.y) + attack.past
          const angle = monster.fight.act.angle
          context.twister(
            attack.item,
            monster.x,
            monster.y,
            monster.x + Math.cos(angle) * away,
            monster.y + Math.sin(angle) * away,
            attack.speed,
            attack.damage,
            attack.linger,
            attack.width,
          )
        } else {
          const at = context.playerWas(target.id, attack.lead) ?? target.position
          const away = Math.hypot(at.x - monster.x, at.y - monster.y)
          context.lob(
            attack.item,
            monster.x,
            monster.y,
            at.x,
            at.y,
            attack.base + Math.ceil(away / Math.max(1, attack.speed)),
            attack.peak,
            attack.radius,
            attack.damage,
          )
        }
        monster.fight.act = undefined
        monster.readyAt = tick + attack.cooldown
        return
      }
      if (attack.kind === 'melee' && monster.fight.act.k === 'slam') {
        this.slam(context, monster, attack)
        return
      }
      if (attack.kind === 'melee' && monster.fight.act.k === 'throw') {
        this.hurl(context, monster, attack)
        return
      }
      if (attack.kind === 'blade') {
        this.blade(context, monster, attack, blocked)
        return
      }
      monster.fight.act = undefined
      return
    }
    const target = context.players.find((player) => player.id === monster.target)
    if (!target) {
      monster.windup = undefined
      // A camp's skeleton patrols round its camp; any other goes back to where it keeps.
      if (monster.fight.post) this.patrol(context, monster, blocked)
      else pursue(monster, monster.def.halfSize, monster.fight.homeX, monster.fight.homeY, monster.def.speed * RETURN_PACE, SUB / 3, blocked, tick)
      return
    }
    const prey = target.position
    const distance = Math.hypot(prey.x - monster.x, prey.y - monster.y)
    const angle = Math.atan2(prey.y - monster.y, prey.x - monster.x)
    if (attack.kind === 'blade') {
      const within = (attack.swing.reach + PLAYER_HALF_SIZE) * SWING_START
      const ready = tick >= monster.readyAt
      // Close in: a swing, the way the player is.
      if (distance <= within && ready && this.canSee(context, monster, prey)) {
        monster.fight.act = { k: 'swing', at: tick, until: tick + attack.swing.windup, angle }
        return
      }
      // Further off, now and then: a charge, `chance` of the times it could (else it closes in to swing, and does
      // not think of charging again for a while), so a fight does not open the same way every time.
      const charge = attack.charge
      if (distance >= charge.near && distance <= charge.from && ready && tick >= (monster.fight.chargeReadyAt ?? 0) && this.canSee(context, monster, prey)) {
        if (this.rng.next() >= charge.chance) {
          monster.fight.chargeReadyAt = tick + charge.cooldown
        } else {
          monster.fight.act = { k: 'charge', at: tick, until: tick + charge.windup, angle: this.aimBehind(context, monster, target.id, charge.lead) }
          monster.fight.chargeReadyAt = tick + charge.windup + charge.cooldown
          return
        }
      }
      if (distance > within * 0.7) pursue(monster, monster.def.halfSize, prey.x, prey.y, monster.def.speed, within * 0.7, blocked, tick)
      return
    }
    // A mummy or a goblin: up to the player, and hits them once it is close enough (after its windup, if it has one: a
    // hit during it stops the blow, see `damage`); now and then, with them in front of it near enough, a mummy slams
    // instead; and a goblin, ready, picks its next attack (a throw by its chance, else a blow) and keeps to it, a spear
    // thrown from wherever it is within its range.
    if (attack.kind === 'melee') {
      const within = monster.def.halfSize + PLAYER_HALF_SIZE + attack.reach
      // Winding up a blow: it stands, and the blow comes down at the end of it (see `stepBlow`).
      if (monster.windup) {
        const blow = stepBlow(monster, tick, attack, distance <= within, distance, within, angle)
        if (blow === 'land' || blow === 'miss') this.strike(context, monster, attack, blow === 'land')
        return
      }
      const thrown = attack.throw
      if (thrown && tick >= monster.readyAt) {
        monster.fight.next ??= this.rng.next() < thrown.chance ? 'throw' : 'jab'
        if (monster.fight.next === 'throw' && distance <= thrown.range && this.canSee(context, monster, prey)) {
          monster.fight.act = { k: 'throw', at: tick, until: tick + thrown.windup, angle: this.aimBehind(context, monster, target.id, thrown.lead) }
          monster.fight.next = undefined
          return
        }
      }
      const slam = attack.slam
      if (slam) {
        monster.fight.slamReadyAt ??= tick + slam.cooldown
        if (tick >= monster.readyAt && tick >= monster.fight.slamReadyAt && distance <= slam.ahead + slam.radius && this.canSee(context, monster, prey)) {
          monster.fight.act = { k: 'slam', at: tick, until: tick + slam.windup, angle }
          monster.fight.slamReadyAt = tick + slam.windup + slam.cooldown
          return
        }
      }
      if (distance <= within) {
        if (monster.fight.next !== 'throw' && this.canSee(context, monster, prey)) {
          const blow = stepBlow(monster, tick, attack, true, distance, within, angle)
          if (blow) monster.fight.next = undefined
          if (blow === 'land') this.strike(context, monster, attack, true)
        }
        return
      }
      pursue(monster, monster.def.halfSize, prey.x, prey.y, monster.def.speed, Math.max(1, within - 4), blocked, tick)
      return
    }
    // A goblin shaman: where it can see the player within its range, it raises its staff to lob a spell at them.
    if (attack.kind === 'lob') {
      if (distance <= attack.range && this.canSee(context, monster, prey)) {
        if (tick >= monster.readyAt) monster.fight.act = { k: 'aim', at: tick, until: tick + attack.aim, angle }
        return
      }
      pursue(monster, monster.def.halfSize, prey.x, prey.y, monster.def.speed, Math.round(attack.range * 0.75), blocked, tick)
      return
    }
    if (attack.kind === 'bow' || attack.kind === 'twister') {
      const clear = distance <= attack.range && this.canSee(context, monster, prey)
      if (clear) {
        if (tick >= monster.readyAt)
          monster.fight.act = { k: 'aim', at: tick, until: tick + attack.aim, angle: this.aimBehind(context, monster, target.id, attack.lead) }
        return
      }
      pursue(monster, monster.def.halfSize, prey.x, prey.y, monster.def.speed, Math.round(attack.range * 0.75), blocked, tick)
    }
  }

  // A camp's skeleton with no one to chase: off to a spot round the camp (see PATROL_RADIUS), standing a while there,
  // then another. Further out than its patrol (back from a chase), it hurries.
  private patrol(context: MonsterContext, monster: Monster, blocked: IsSolid): void {
    const { tick } = context
    monster.fight.patrol ??= this.patrolSpot(monster, blocked)
    const spot = monster.fight.patrol
    if (spot.waitUntil !== undefined) {
      if (tick >= spot.waitUntil) monster.fight.patrol = this.patrolSpot(monster, blocked)
      return
    }
    const away = Math.hypot(monster.x - monster.fight.homeX, monster.y - monster.fight.homeY)
    const pace = away > (this.patrolOf(monster) + 1) * SUB ? RETURN_PACE : PATROL_PACE
    const speed = Math.max(1, Math.round(monster.def.speed * pace))
    if (pursue(monster, monster.def.halfSize, spot.x, spot.y, speed, SUB / 3, blocked, tick)) {
      spot.waitUntil = tick + PATROL_WAIT_MIN + this.rng.nextInt(PATROL_WAIT_MAX - PATROL_WAIT_MIN + 1)
    }
  }

  // Somewhere to patrol to round a camp skeleton's camp: open ground within PATROL_RADIUS of the fire, in a straight line
  // from it, as far as can be from the others of the camp and from where they are going.
  private patrolSpot(monster: Monster, blocked: IsSolid): { x: number; y: number } {
    const others: Array<{ x: number; y: number }> = []
    for (const other of this.list()) {
      if (other === monster || other.fight.post === undefined || other.fight.post.camp !== monster.fight.post?.camp) continue
      others.push(other)
      if (other.fight.patrol) others.push(other.fight.patrol)
    }
    const home = { x: monster.fight.homeX, y: monster.fight.homeY }
    let best: { x: number; y: number; score: number } | undefined
    for (let attempt = 0; attempt < PATROL_TRIES * 3 && (!best || attempt < PATROL_TRIES); attempt++) {
      const angle = this.rng.next() * Math.PI * 2
      // Evenly over the round, not bunched in its middle.
      const out = Math.sqrt(this.rng.next()) * this.patrolOf(monster) * SUB
      const x = Math.round(home.x + Math.cos(angle) * out)
      const y = Math.round(home.y + Math.sin(angle) * out)
      if (blocked(floorDiv(x, SUB), floorDiv(y, SUB)) !== false || !straightClear(home, x, y, blocked, monster.def.halfSize)) continue
      const score = others.reduce((nearest, other) => Math.min(nearest, Math.hypot(other.x - x, other.y - y)), Infinity)
      if (!best || score > best.score) best = { x, y, score }
    }
    return best ? { x: best.x, y: best.y } : { ...home }
  }

  // How far round its camp a camp's monster patrols (tiles).
  private patrolOf(monster: Monster): number {
    return monster.fight.post !== undefined ? (this.camps.get(monster.fight.post.camp)?.patrol ?? PATROL_RADIUS) : PATROL_RADIUS
  }

  // The way from a monster to where a player was `lead` ticks ago (so a player who keeps moving is not where it aims).
  private aimBehind(context: MonsterContext, monster: Monster, playerId: number, lead: number): number {
    const was = context.playerWas(playerId, lead)
    return was ? Math.atan2(was.y - monster.y, was.x - monster.x) : (monster.fight.act?.angle ?? 0)
  }

  // A skeleton in the middle of a sword attack:
  // - winding up a swing, then swinging: everyone within its reach and arc (the way it was wound up) is hurt;
  // - winding up a charge, turning after where the player was a moment ago; then dashing that way, straight through
  //   anyone in its path (each hit once), until it has gone its distance or runs into something;
  // and after either, it stands a moment.
  private blade(context: MonsterContext, monster: Monster, attack: Extract<MonsterAttack, { kind: 'blade' }>, blocked: IsSolid): void {
    const { tick } = context
    const act = monster.fight.act!
    const recover = (): void => {
      monster.fight.act = { k: 'recover', at: tick, until: tick + attack.recover, angle: act.angle }
      monster.readyAt = tick + attack.recover + attack.cooldown
    }
    if (act.k === 'swing') {
      if (tick < act.until) return
      const { reach, arc, damage, knockback } = attack.swing
      for (const player of context.players) {
        if (inSwing(monster, act.angle, reach, arc, player.position, PLAYER_HALF_SIZE)) {
          context.hurtPlayer(player.id, damage, monster, knockback)
        }
      }
      recover()
      return
    }
    const charge = attack.charge
    if (act.k === 'charge') {
      if (monster.target !== 0) act.angle = this.aimBehind(context, monster, monster.target, charge.lead)
      if (tick < act.until) return
      monster.fight.act = { k: 'dash', at: tick, until: tick + Math.ceil(charge.distance / Math.max(1, charge.speed)), angle: act.angle, hit: new Set() }
      return
    }
    if (act.k !== 'dash') {
      monster.fight.act = undefined
      return
    }
    const from = { x: monster.x, y: monster.y }
    const ax = Math.cos(act.angle)
    const ay = Math.sin(act.angle)
    Object.assign(monster, moveBox(monster, Math.round(ax * charge.speed), Math.round(ay * charge.speed), monster.def.halfSize, blocked))
    const travelled = Math.hypot(monster.x - from.x, monster.y - from.y)
    // Everyone the dash passed through this tick (within its width of the stretch it went), pushed on the way it goes.
    for (const player of context.players) {
      if (act.hit!.has(player.id)) continue
      const dx = player.position.x - from.x
      const dy = player.position.y - from.y
      const along = Math.max(0, Math.min(travelled, dx * ax + dy * ay))
      const off = Math.hypot(dx - ax * along, dy - ay * along)
      if (off > charge.width / 2 + PLAYER_HALF_SIZE) continue
      act.hit!.add(player.id)
      context.hurtPlayer(
        player.id,
        charge.damage,
        { x: player.position.x - Math.round(ax * SUB), y: player.position.y - Math.round(ay * SUB) },
        charge.knockback,
      )
    }
    if (tick >= act.until || travelled < charge.speed / 3) recover()
  }

  // A goblin's spear thrown, once it is drawn back, at where the player was a moment before (it keeps its own).
  private hurl(context: MonsterContext, monster: Monster, attack: Extract<MonsterAttack, { kind: 'melee' }>): void {
    const { tick } = context
    const act = monster.fight.act!
    const thrown = attack.throw
    if (!thrown) {
      monster.fight.act = undefined
      return
    }
    if (monster.target !== 0) {
      const target = context.players.find((player) => player.id === monster.target)
      if (target && this.canSee(context, monster, target.position)) act.angle = this.aimBehind(context, monster, target.id, thrown.lead)
    }
    if (tick < act.until) return
    context.shoot(
      thrown.item,
      monster.x,
      monster.y,
      act.angle,
      thrown.speed,
      thrown.damage,
      Math.ceil((thrown.range * ARROW_FLIGHT) / Math.max(1, thrown.speed)),
    )
    monster.fight.act = undefined
    monster.readyAt = tick + thrown.cooldown
  }

  // A mummy's or a goblin's plain blow coming down (see `stepBlow`): on the player it is after, if it `lands` on them
  // (they have not got far enough away since it began), and on anyone else within its reach.
  private strike(context: MonsterContext, monster: Monster, attack: Extract<MonsterAttack, { kind: 'melee' }>, lands: boolean): void {
    monster.struckAt = context.tick
    const reach = monster.def.halfSize + attack.reach + PLAYER_HALF_SIZE
    for (const player of context.players) {
      const away = Math.hypot(player.position.x - monster.x, player.position.y - monster.y)
      if (player.id === monster.target ? lands : away <= reach) context.hurtPlayer(player.id, attack.damage, { x: monster.x, y: monster.y }, attack.knockback)
    }
  }

  // A mummy's slam, once its arms are up: brought down on the ground in front of it, hurting everyone within its radius
  // of there.
  private slam(context: MonsterContext, monster: Monster, attack: Extract<MonsterAttack, { kind: 'melee' }>): void {
    const { tick } = context
    const act = monster.fight.act!
    const slam = attack.slam
    if (!slam) {
      monster.fight.act = undefined
      return
    }
    if (tick < act.until) return
    const middle = { x: monster.x + Math.cos(act.angle) * slam.ahead, y: monster.y + Math.sin(act.angle) * slam.ahead }
    for (const player of context.players) {
      if (Math.hypot(player.position.x - middle.x, player.position.y - middle.y) <= slam.radius + PLAYER_HALF_SIZE)
        context.hurtPlayer(player.id, slam.damage, { x: Math.round(middle.x), y: Math.round(middle.y) }, slam.knockback)
    }
    monster.struckAt = tick
    monster.fight.act = undefined
    monster.readyAt = tick + attack.cooldown
  }

  // A wisp: it drifts after the nearest player (in its copy of the dungeon), and bursts against one it reaches; it is
  // gone at the end of its life.
  private drift(context: MonsterContext, monster: Monster): void {
    const attack = monster.def.fight.attack
    if (attack.kind !== 'touch') return
    if (context.tick - monster.fight.bornAt >= attack.lifetime) {
      this.remove(monster.id)
      return
    }
    if (monster.stunnedUntil > context.tick) return
    let nearest: { id: number; position: PlayerPosition; distance: number } | undefined
    for (const player of context.players) {
      const distance = Math.hypot(player.position.x - monster.x, player.position.y - monster.y)
      if (distance > 40 * SUB || (nearest && distance >= nearest.distance)) continue
      nearest = { id: player.id, position: player.position, distance }
    }
    if (!nearest) return
    if (nearest.distance <= monster.def.halfSize + PLAYER_HALF_SIZE) {
      context.hurtPlayer(nearest.id, attack.damage, monster, WISP_KNOCKBACK)
      this.remove(monster.id)
      return
    }
    stepToward(monster, monster.def.halfSize, nearest.position.x, nearest.position.y, monster.def.speed, 0, (x, y) => dungeonBlocks(x, y))
  }

  // Each monster as a body, to be kept from standing on any other body (see bodies.ts): pushed, it is kept out of what it
  // cannot walk into; a boss never budges. Wisps are not bodies: they burst against whoever they touch.
  bodies(context: MonsterContext): Body[] {
    const blocked = this.blockedFor(context)
    // A skeleton dashing goes straight through whoever is in its way; the golem leaping goes over them.
    return this.list()
      .filter(
        (monster) => monster.def.fight.attack.kind !== 'touch' && !isBee(monster) && monster.fight.act?.k !== 'dash' && monster.fight.act?.k !== 'airborne',
      )
      .map((monster) => ({
        x: monster.x,
        y: monster.y,
        half: monster.def.halfSize,
        mass: monster.def.mass,
        fixed: monster.def.fight.boss === true,
        move: (dx, dy) => {
          Object.assign(monster, moveBox(monster, dx, dy, monster.def.halfSize, blocked))
          return { x: monster.x, y: monster.y }
        },
      }))
  }

  // What a monster cannot walk into: water and the dungeon's walls, ground not grown yet, and anything solid or that
  // fences animals in (a fence, a gate, a tree's trunk, with its own shape).
  private blockedFor(context: MonsterContext): IsSolid {
    return (x, y) => {
      if (!isInsideWorld(x, y) || !context.isGrown(chunkOfTile(x, y)) || groundBlocks(context.terrain, x, y)) return true
      const grave = graveyardBoxes(context.terrain, x, y)
      if (grave) return grave
      const entity = context.world.entityAt(x, y)
      if (!entity) return false
      return BUILDINGS[entity.kind].solid || BUILDINGS[entity.kind].blocksAnimals
    }
  }

  // ---- the camps

  // Each camp keeps its monsters: a place whose one was killed waits its camp's `respawn` (`respawnSeconds` in
  // data/camps.json), then gets a new one, once a player is near enough for it to matter and
  // none near enough to see it appear; and with it the camp's rocks that were broken come back. A camp is kept for as
  // long as what keeps it stands.
  private tendCamps(context: MonsterContext): void {
    const standing = new Set<number>()
    for (const kind of CAMP_KINDS) {
      for (const entity of context.world.ofKind(kind)) {
        standing.add(entity.id)
        if (!this.camps.has(entity.id)) this.camps.set(entity.id, this.makeCamp(entity))
      }
    }
    for (const id of [...this.camps.keys()]) if (!standing.has(id)) this.camps.delete(id)
    const blocked = this.blockedFor(context)
    for (const camp of [...this.camps.values()].sort((a, b) => a.id - b.id)) {
      const near = (radius: number): boolean =>
        context.players.some((player) => Math.hypot(player.position.x - camp.x, player.position.y - camp.y) <= radius * SUB)
      // One gone that was left over from before the numbers were rolled again: nothing takes its place.
      camp.places = camp.places.filter((place) => !place.extra || this.store.has(place.id))
      let due: number[] = []
      for (const [slot, place] of camp.places.entries()) {
        if (place.id !== 0) {
          if (this.store.has(place.id)) continue
          place.id = 0
          place.respawnAt = context.tick + camp.respawn
        }
        if (context.tick < place.respawnAt || !near(CAMP_ACTIVE) || near(CAMP_UNSEEN)) continue
        if (!context.isGrown(chunkOfTile(camp.tileX, camp.tileY))) continue
        due.push(slot)
      }
      // Coming back: how many of each kind keep it is rolled again (see `rollPlaces`), those still standing kept on, and
      // every place left empty filled now. The rocks first (on their own spots, clear of anyone), then the monsters
      // (clear of the rocks).
      if (due.length > 0) {
        this.rollPlaces(camp, context.tick)
        due = camp.places.flatMap((place, slot) => (place.id === 0 ? [slot] : []))
        this.refillRocks(context, camp)
      }
      for (const slot of due) {
        const place = camp.places[slot]
        // Its post on the ring round the camp (or a little round from it, where that is in the way).
        let spot: { x: number; y: number } | undefined
        for (let turn = 0; turn < 8 && !spot; turn++) {
          const angle = (slot / camp.places.length) * Math.PI * 2 + camp.id + turn * 0.4
          const x = Math.round(camp.x + Math.cos(angle) * CAMP_POST * SUB)
          const y = Math.round(camp.y + Math.sin(angle) * CAMP_POST * SUB)
          if (blocked(floorDiv(x, SUB), floorDiv(y, SUB)) === false) spot = { x, y }
        }
        if (!spot) continue
        const guard = this.spawn(place.def, spot.x, spot.y, { post: { camp: camp.id, slot } })
        // It keeps to the camp as a whole: it patrols round it, and chases a player no further than its leash from it.
        guard.fight.homeX = camp.x
        guard.fight.homeY = camp.y
        place.id = guard.id
      }
    }
  }

  // A camp round what keeps it, its places as many as it rolls (see `campRoll`).
  private makeCamp(keeper: Entity): Camp {
    const { x, y } = keeper
    const kind = keeper.kind as CampKind
    const def = CAMPS[kind]
    return {
      id: keeper.id,
      kind,
      tileX: x,
      tileY: y,
      ...tileMiddle(x, y + CAMP_FRONT),
      patrol: def.patrolRadius,
      respawn: def.respawn,
      places: this.campRoll(kind).map((place) => ({ id: 0, respawnAt: 0, def: place })),
    }
  }

  // How many of each kind keep a camp, rolled afresh each time (each kind `min` to `max`, see CAMPS): the first
  // kind's places round the ring, and the others' spread evenly between them.
  private campRoll(kind: CampKind): MonsterDef[] {
    const counts = CAMPS[kind].monsters.map((monster) => ({
      def: monsterDef(monster.kind),
      count: monster.min + this.rng.nextInt(monster.max - monster.min + 1),
    }))
    const [first, ...rest] = counts
    const others = rest.flatMap(({ def: other, count }) => Array.from({ length: count }, () => other))
    const total = first.count + others.length
    const defs = Array.from({ length: total }, () => first.def)
    others.forEach((other, i) => (defs[Math.floor(((i + 0.5) * total) / others.length)] = other))
    return defs
  }

  // A camp's numbers rolled again as it comes back (see `campRoll`): each of those still standing keeps a place of its
  // kind, the rest of the places are empty and filled at once; one still standing that the new numbers have no room
  // for stays on (`extra`), but nothing takes its place once it is gone.
  private rollPlaces(camp: Camp, tick: number): void {
    const standing = camp.places.filter((place) => place.id !== 0 && this.store.has(place.id))
    const places: Camp['places'] = this.campRoll(camp.kind).map((def) => {
      const kept = standing.findIndex((place) => place.def === def)
      if (kept < 0) return { id: 0, respawnAt: tick, def }
      const [place] = standing.splice(kept, 1)
      return { id: place.id, respawnAt: 0, def }
    })
    for (const place of standing) places.push({ id: place.id, respawnAt: 0, def: place.def, extra: true })
    camp.places = places
  }

  // A camp's rocks (see CAMP_ROCKS and campRockSpots in world-gen.ts) and its frostgrass (see `frostgrass` in
  // data/camps.json and campFrostgrassSpots), each put back on its spot if it was broken or picked: where that is open
  // ground, with nothing on it and nobody standing there.
  private refillRocks(context: MonsterContext, camp: Camp): void {
    const add = context.addRock
    if (!add) return
    const { rock, count } = CAMP_ROCKS[camp.kind]
    const refill = (kind: 'rock' | 'tin-rock' | 'copper-rock' | 'frostgrass', spots: ReadonlyArray<{ x: number; y: number }>): void => {
      for (const spot of spots) {
        if (context.world.entityAt(spot.x, spot.y) || context.world.floorAt(spot.x, spot.y) || groundBlocks(context.terrain, spot.x, spot.y)) continue
        const middle = tileMiddle(spot.x, spot.y)
        const on = (at: { x: number; y: number }): boolean => Math.abs(at.x - middle.x) < SUB && Math.abs(at.y - middle.y) < SUB
        if (this.list().some(on) || context.players.some((player) => on(player.position))) continue
        add(kind, spot.x, spot.y)
      }
    }
    refill(rock, campRockSpots(context.seed, camp.tileX, camp.tileY, count))
    // (Frostgrass only by a camp in the snow: see campFrostgrass.)
    refill(
      'frostgrass',
      campFrostgrassSpots(context.seed, camp.tileX, camp.tileY, count, campFrostgrass(context.terrain, { kind: camp.kind, x: camp.tileX, y: camp.tileY })),
    )
  }
}

// Whether a monster is a bee (a worker or a queen), which bees.ts moves.
export function isBee(monster: Monster): boolean {
  return monster.def.fight.attack.kind === 'sting' || monster.def.fight.attack.kind === 'queen'
}
