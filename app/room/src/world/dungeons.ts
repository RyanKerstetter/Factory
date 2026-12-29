import {
  BOSS_AIR,
  BOSS_COLD_EVERY,
  BUILDINGS,
  CHUNK_SIZE,
  chunkId,
  createEntity,
  DUNGEON_KINDS,
  DUNGEON_TRAPS,
  dungeonBlocks,
  dungeonCorner,
  dungeonEntrance,
  dungeonKindOf,
  dungeonLayoutOf,
  dungeonSlotAt,
  dungeonSlotsOf,
  dungeonTile,
  dungeonTrapAt,
  entityToState,
  floorDiv,
  inBossRooms,
  monsterDef,
  NO_ITEM,
  playerOverlapsTile,
  pyramidDoorway,
  Rng,
  SUB,
  TPS,
  TRAP_ACTIVE,
  tileOfUnits,
  dropToState,
  type DungeonKind,
  type DungeonPost,
  type FactoryWorld,
  type IsSolid,
  type PlayerPosition,
  type StreamEvent,
  type Terrain,
  type WorldEvent,
  tileMiddle,
  dungeonExit,
} from '@factory/shared'
import type { Combat } from '../combat/combat.ts'
import type { Dropped } from '../combat/drops.ts'
import { LichFight } from '../creatures/monsters/frost-lich.ts'
import { GolemFight } from '../creatures/monsters/golem.ts'
import type { Monsters } from '../creatures/monsters/monsters.ts'

// The dungeons' copies (see dungeon.ts for the layouts and where the copies are).
//
// A player who steps onto a way in (the ice crypt's, deep in the mountains' snow; the pyramid's doorway, in the desert)
// is taken into a copy of that dungeon: the one another player is already in (so friends go in together), or else a
// fresh one, its guards in their rooms (and in the pyramid, its sandstone walls between them, whole again). The stairs
// out (at the start, and once the boss has fallen the ones at the back of its hall) take a player back to just outside
// the way in. A copy nobody has been in for CLOSE_AFTER is cleared away (its monsters and whatever lies on its floor),
// and its slot is free again. A player saved inside one comes back outside the way in.
//
// A copy is only cleared away once its boss has fallen. Until then it stays as it was left, with nobody in it: the rooms
// cleared of every guard stay cleared and the walls broken stay down, and whoever goes in next goes into that one. But a
// room with any guard left standing has all of them back, unhurt, as soon as nobody is in the copy (see `regroup`). Which those are
// is saved with the world (see `toSave`), and nothing else of any copy is.
//
// The door ('D') to the boss's rooms stays shut until every guard in the copy is dead. Through it is a waiting room,
// and then the line across the mouth of the boss's hall: whoever crosses it starts the fight. The door shuts behind
// everyone in the boss's rooms then (so nobody else gets in, but whoever is in the waiting room can still join in), and
// the boss's health is BOSS_HP_PER_PLAYER more of its own for every player there after the first. The frost lich's
// rooms start at BOSS_AIR (cold enough that only the warmest armour keeps a player moving) and get a degree colder
// every BOSS_COLD_EVERY ticks, so a slow fight freezes (the golem's are as warm as the rest of the pyramid). When the
// boss falls the door opens; if everyone in its rooms falls or gets out, after GIVE_UP_AFTER the door opens and the
// boss is whole again, for the next try. See frost-lich.ts and golem.ts for the fights themselves.
//
// The spike traps (DUNGEON_TRAPS, only in the crypt): anything stepping on one (a player, or a monster: a skeleton walks
// into them as readily) sets it off; TRAP_DELAY ticks later its spikes come up, for TRAP_ACTIVE ticks, and everyone on it
// then is hurt once (TRAP_DAMAGE); then it takes TRAP_RECHARGE ticks to be ready again. So the way past one is to set it
// off, step back, and go while it recharges.

const CLOSE_AFTER = 20 * TPS
export const BOSS_HP_PER_PLAYER = 0.8
// How long the boss's rooms must be empty of challengers before the fight is given up (and the boss is whole again).
const GIVE_UP_AFTER = 3 * TPS
export const TRAP_DELAY = Math.round(0.4 * TPS)
export const TRAP_RECHARGE = 5 * TPS
export const TRAP_DAMAGE = 25
const TRAP_KNOCKBACK = Math.round(0.3 * SUB)

// `hit`: who has been hurt by the spikes this time ('p' and a player's ID, 'm' and a monster's).
type Trap = { readyAt: number; firesAt: number; until: number; hit: Set<string> }

// A place in a layout: tiles from its top left corner.
type Place = readonly [x: number, y: number]
// How a dungeon was left, its boss standing: where the guards of the rooms cleared stood and the walls broken were.
export type DungeonLeft = { guards: Array<[number, number]>; walls: Array<[number, number]> }

// A boss's fight, once it is on: the frost lich's or the golem's.
type BossFight = { kind: 'crypt'; fight: LichFight } | { kind: 'pyramid'; fight: GolemFight }

type Copy = {
  slot: number
  kind: DungeonKind
  // The boss and the guards (monster IDs), and the door to the boss's rooms (its entity, while it is shut).
  boss: number
  guards: Array<{ id: number; post: DungeonPost }>
  door?: number
  // What seals the way out at the back of the boss's hall (its entity, while the boss stands).
  seal?: number
  fight?: { startedAt: number; boss: BossFight; emptySince?: number }
  traps: Trap[]
  // When it last had nobody in it (undefined while somebody is).
  emptySince: number | undefined
}

export type DungeonContext = {
  tick: number
  world: FactoryWorld
  terrain: Terrain
  emit: (event: WorldEvent) => void
  nextEntityId: () => number
  monsters: Monsters
  // Grows a chunk now if nobody has been near it (so the monsters have ground to stand on).
  growChunk: (chunk: number) => void
  // Whether an item on the ground is bound to one player (what a boss left them), which a copy cleared away keeps.
  isBound?: (drop: number) => boolean
  // Moves a player somewhere else at once.
  teleport: (id: number, position: PlayerPosition) => void
  // The room's attacks and what is in flight, for the bosses' attacks.
  combat: Combat
  // Hurts a player, from a point, pushing them `knockback` units away (`pierce`: armour or not).
  hurtPlayer: (id: number, damage: number, from: PlayerPosition, knockback: number, pierce?: boolean) => void
  // Tells the pages of the players in a copy something (a trap going off, a spell).
  tell: (slot: number, event: StreamEvent) => void
  // Drops what a monster killed (by a trap) leaves, round where it fell.
  dropRound: (middle: PlayerPosition, salt: number, drops: Dropped) => void
  // Where a player was `ago` ticks before (or is now), for aiming behind them.
  playerWas?: (id: number, ago: number) => PlayerPosition | undefined
}

// A copy's guards, room by room.
function roomsOf(copy: Copy): Array<Copy['guards']> {
  const rooms = new Map<number, Copy['guards']>()
  for (const guard of copy.guards) rooms.set(guard.post.room, [...(rooms.get(guard.post.room) ?? []), guard])
  return [...rooms.values()]
}

// The chunks a copy lies over, row by row.
function chunksOf(slot: number): number[] {
  const layout = dungeonLayoutOf(slot)
  const corner = dungeonCorner(slot)
  const chunks: number[] = []
  for (let cy = floorDiv(corner.y, CHUNK_SIZE); cy <= floorDiv(corner.y + layout.height - 1, CHUNK_SIZE); cy++) {
    for (let cx = floorDiv(corner.x, CHUNK_SIZE); cx <= floorDiv(corner.x + layout.width - 1, CHUNK_SIZE); cx++) chunks.push(chunkId(cx, cy))
  }
  return chunks
}

export class Dungeons {
  private readonly copies = new Map<number, Copy>()
  private readonly rng: Rng
  // How each dungeon was left when the world was saved, until somebody goes into it again.
  private readonly left = new Map<DungeonKind, DungeonLeft>()
  // The tick being run (for the hall's cold).
  private tick = 0

  constructor(seed: number) {
    this.rng = new Rng((seed ^ 0xd06e0) >>> 0)
  }

  step(context: DungeonContext, players: ReadonlyArray<{ id: number; position: PlayerPosition }>): void {
    this.tick = context.tick
    const ways: Array<{ kind: DungeonKind; at: { x: number; y: number } | undefined }> = [
      { kind: 'crypt', at: dungeonEntrance(context.terrain) },
      { kind: 'pyramid', at: pyramidDoorway(context.terrain) },
    ]
    const inside = new Map<number, Array<{ id: number; position: PlayerPosition }>>()
    for (const player of players) {
      const x = tileOfUnits(player.position.x)
      const y = tileOfUnits(player.position.y)
      const slot = dungeonSlotAt(x, y)
      if (slot === undefined) {
        const way = ways.find((candidate) => candidate.at?.x === x && candidate.at.y === y)
        if (way) {
          const into = this.enter(context, way.kind)
          if (into === undefined) continue
          const start = dungeonTile(into, dungeonLayoutOf(into).start)
          context.teleport(player.id, tileMiddle(start.x, start.y))
        }
        continue
      }
      const layout = dungeonLayoutOf(slot)
      const exit = dungeonTile(slot, layout.exit)
      const hallExit = dungeonTile(slot, layout.hallExit)
      if ((x === exit.x && y === exit.y) || (x === hallExit.x && y === hallExit.y && !context.monsters.get(this.copies.get(slot)?.boss ?? 0))) {
        const outside = dungeonExit(context.terrain, dungeonKindOf(slot))
        if (outside) context.teleport(player.id, outside)
        continue
      }
      const list = inside.get(slot) ?? []
      list.push(player)
      inside.set(slot, list)
    }
    for (const copy of [...this.copies.values()]) {
      const here = inside.get(copy.slot) ?? []
      this.door(context, copy, here)
      this.seal(context, copy)
      this.fight(context, copy, here)
      this.traps(context, copy, here)
      if (here.length > 0) copy.emptySince = undefined
      else if (copy.emptySince === undefined) {
        copy.emptySince = context.tick
        this.regroup(context, copy)
      } else if (context.tick - copy.emptySince >= CLOSE_AFTER && !this.unfinished(copy, context.monsters)) this.close(context, copy)
    }
  }

  // Where the cheat panel's teleport puts a player going to a dungeon's boss: into the copy of it they would go into
  // stepping in (see `enter`), in its waiting room one row short of the line across the mouth of its boss's hall (so no
  // fight starts), in line with the door. None, if every copy of it is taken.
  doorstep(context: DungeonContext, kind: DungeonKind): PlayerPosition | undefined {
    const slot = this.enter(context, kind)
    if (slot === undefined) return undefined
    const layout = dungeonLayoutOf(slot)
    const tile = dungeonTile(slot, { x: layout.door.x, y: layout.line + 1 })
    return tileMiddle(tile.x, tile.y)
  }

  // Whether a copy is kept though nobody is in it: its boss still stands.
  private unfinished(copy: Copy, monsters: Monsters): boolean {
    return monsters.get(copy.boss) !== undefined
  }

  // The copy of a dungeon a player stepping in goes into: one of it somebody is in now, or one left unfinished, or
  // a new one (none, if every slot of it is taken).
  private enter(context: DungeonContext, kind: DungeonKind): number | undefined {
    const occupied = [...this.copies.values()].filter((copy) => copy.kind === kind && copy.emptySince === undefined).sort((a, b) => a.slot - b.slot)[0]
    if (occupied) return occupied.slot
    const unfinished = [...this.copies.values()].find((copy) => copy.kind === kind && this.unfinished(copy, context.monsters))
    if (unfinished) return unfinished.slot
    for (const slot of dungeonSlotsOf(kind)) {
      if (this.copies.has(slot)) continue
      this.open(context, slot)
      return slot
    }
    return undefined
  }

  // Fills a fresh copy: its guards in their rooms, the boss in its hall, and its sandstone walls ('W': only a bronze
  // pickaxe breaks them) across the ways into its rooms; but for those already gone, in one saved unfinished.
  private open(context: DungeonContext, slot: number): void {
    const layout = dungeonLayoutOf(slot)
    const kind = dungeonKindOf(slot)
    const left = this.left.get(kind)
    this.left.delete(kind)
    const gone = (list: ReadonlyArray<Place> | undefined, at: { x: number; y: number }): boolean => list?.some(([x, y]) => x === at.x && y === at.y) ?? false
    for (const chunk of chunksOf(slot)) context.growChunk(chunk)
    const boss = this.spawn(context, slot, layout.bossKind, layout.boss)
    const guards = layout.posts.map((post) => ({ id: gone(left?.guards, post) ? 0 : this.spawn(context, slot, post.monster, post), post }))
    for (const at of layout.walls) {
      if (gone(left?.walls, at)) continue
      const tile = dungeonTile(slot, at)
      if (context.world.entityAt(tile.x, tile.y)) continue
      context.emit({ t: 'add', entity: entityToState(createEntity(context.nextEntityId(), 'sandstone-wall', tile.x, tile.y, 0, NO_ITEM)) })
    }
    const traps = kind === 'crypt' ? DUNGEON_TRAPS.map(() => ({ readyAt: 0, firesAt: -1, until: -1, hit: new Set<string>() })) : []
    this.copies.set(slot, { slot, kind, boss, guards, traps, emptySince: undefined })
  }

  // Puts a monster at its place in a copy: its ID.
  private spawn(context: DungeonContext, slot: number, kind: string, at: { x: number; y: number; room?: number }): number {
    const tile = dungeonTile(slot, at)
    const middle = tileMiddle(tile.x, tile.y)
    return context.monsters.spawn(monsterDef(kind), middle.x, middle.y, { dungeon: slot, ...(at.room !== undefined ? { room: at.room } : {}) }).id
  }

  // Everyone out of a copy: each room not cleared, any of its guards killed or hurt, has them all back at their posts,
  // unhurt.
  private regroup(context: DungeonContext, copy: Copy): void {
    const { monsters } = context
    for (const guards of roomsOf(copy)) {
      const standing = guards.map(({ id }) => monsters.get(id))
      if (standing.every((guard) => !guard) || standing.every((guard) => guard && guard.hp >= guard.maxHp)) continue
      for (const guard of guards) {
        if (monsters.get(guard.id)) monsters.remove(guard.id)
        guard.id = this.spawn(context, copy.slot, guard.post.monster, guard.post)
      }
    }
  }

  // Clears a copy away: its monsters, and anything left lying in it, but for what the boss left a player who
  // has not picked it up yet (they may have fallen in the fight): that is put down just outside the way in, for them.
  private close(context: DungeonContext, copy: Copy): void {
    this.copies.delete(copy.slot)
    for (const monster of context.monsters.list()) if (monster.fight.dungeon === copy.slot) context.monsters.remove(monster.id)
    for (const chunk of chunksOf(copy.slot)) {
      for (const entity of [...(context.world.chunk(chunk)?.entities ?? [])]) {
        if (dungeonSlotAt(entity.x, entity.y) === copy.slot) context.emit({ t: 'remove', id: entity.id })
      }
      for (const drop of [...context.world.dropsInChunk(chunk)]) {
        if (dungeonSlotAt(tileOfUnits(drop.x), tileOfUnits(drop.y)) !== copy.slot) continue
        context.emit({ t: 'dropRemove', id: drop.id })
        const outside = context.isBound?.(drop.id) ? dungeonExit(context.terrain, copy.kind) : undefined
        if (outside) context.emit({ t: 'dropAdd', drop: dropToState({ ...drop, x: outside.x, y: outside.y }) })
      }
    }
  }

  // How many of a copy's guards are still standing (for tests).
  guardsLeft(slot: number, monsters: Monsters): number {
    return this.copies.get(slot)?.guards.filter(({ id }) => monsters.get(id)).length ?? 0
  }

  // For saving: how each dungeon was left that has been fought some way through, its boss still standing.
  toSave(world: FactoryWorld, monsters: Monsters): Partial<Record<DungeonKind, DungeonLeft>> {
    const saved: Partial<Record<DungeonKind, DungeonLeft>> = {}
    for (const kind of DUNGEON_KINDS) {
      const left = this.leftOf(kind, world, monsters)
      if (left) saved[kind] = left
    }
    return saved
  }

  private leftOf(kind: DungeonKind, world: FactoryWorld, monsters: Monsters): DungeonLeft | undefined {
    const copy = [...this.copies.values()].find((one) => one.kind === kind && this.unfinished(one, monsters))
    if (!copy) return this.left.get(kind)
    // (Only the rooms cleared: a world loaded has nobody in its dungeons, so the rest are whole again: see `regroup`.)
    const cleared = roomsOf(copy).filter((room) => room.every(({ id }) => !monsters.get(id)))
    const guards = cleared.flat().map(({ post }): [number, number] => [post.x, post.y])
    const walls = dungeonLayoutOf(copy.slot)
      .walls.filter((at) => {
        const tile = dungeonTile(copy.slot, at)
        return world.entityAt(tile.x, tile.y)?.kind !== 'sandstone-wall'
      })
      .map(({ x, y }): [number, number] => [x, y])
    return guards.length > 0 || walls.length > 0 ? { guards, walls } : undefined
  }

  loadSave(saved: Partial<Record<DungeonKind, DungeonLeft>>): void {
    for (const kind of DUNGEON_KINDS) if (saved[kind]) this.left.set(kind, saved[kind])
  }

  // The air in a frost lich's rooms while it is being fought (colder the longer it goes on), if a tile is in them; else
  // none.
  airAt(x: number, y: number): number | undefined {
    const slot = dungeonSlotAt(x, y)
    const copy = slot === undefined ? undefined : this.copies.get(slot)
    const fight = copy?.fight
    if (!fight || copy!.kind !== 'crypt' || !inBossRooms(slot!, x, y)) return undefined
    return BOSS_AIR - Math.floor((this.tick - fight.startedAt) / BOSS_COLD_EVERY)
  }

  // Whether a copy's fight with its boss is on (for tests).
  fighting(slot: number): boolean {
    return this.copies.get(slot)?.fight !== undefined
  }

  // The way out at the back of the boss's hall: sealed while the boss stands, open once it has fallen.
  private seal(context: DungeonContext, copy: Copy): void {
    const standing = context.monsters.get(copy.boss) !== undefined
    if (standing && copy.seal === undefined) {
      const tile = dungeonTile(copy.slot, dungeonLayoutOf(copy.slot).hallExit)
      if (context.world.entityAt(tile.x, tile.y)) return
      const seal = createEntity(context.nextEntityId(), 'door', tile.x, tile.y, 0, NO_ITEM)
      context.emit({ t: 'add', entity: entityToState(seal) })
      copy.seal = seal.id
    } else if (!standing && copy.seal !== undefined) {
      if (context.world.entity(copy.seal)) context.emit({ t: 'remove', id: copy.seal })
      copy.seal = undefined
    }
  }

  // The door to the boss's rooms: shut while any guard stands, or while the boss is being fought; open otherwise. It
  // waits to shut while somebody stands in the doorway.
  private door(context: DungeonContext, copy: Copy, players: ReadonlyArray<{ position: PlayerPosition }>): void {
    const guarded = copy.guards.some(({ id }) => context.monsters.get(id))
    const shut = guarded || copy.fight !== undefined
    const tile = dungeonTile(copy.slot, dungeonLayoutOf(copy.slot).door)
    if (shut && copy.door === undefined) {
      if (players.some((player) => playerOverlapsTile(player.position, tile.x, tile.y))) return
      if (context.world.entityAt(tile.x, tile.y)) return
      const door = createEntity(context.nextEntityId(), 'door', tile.x, tile.y, 0, NO_ITEM)
      context.emit({ t: 'add', entity: entityToState(door) })
      copy.door = door.id
    } else if (!shut && copy.door !== undefined) {
      if (context.world.entity(copy.door)) context.emit({ t: 'remove', id: copy.door })
      copy.door = undefined
    }
  }

  // The fight in a copy's hall: started when a player crosses the line, fought on, won, or given up.
  private fight(context: DungeonContext, copy: Copy, players: ReadonlyArray<{ id: number; position: PlayerPosition }>): void {
    const monsters = context.monsters
    const boss = monsters.get(copy.boss)
    const corner = dungeonCorner(copy.slot)
    const inRooms = players.filter((player) => inBossRooms(copy.slot, tileOfUnits(player.position.x), tileOfUnits(player.position.y)))
    const fight = copy.fight
    if (!fight) {
      if (!boss) return
      // Somebody on the line, or past it: the fight is on, for everyone in the boss's rooms.
      const crossed = inRooms.some((player) => tileOfUnits(player.position.y) - corner.y <= dungeonLayoutOf(copy.slot).line)
      if (!crossed) return
      const hp = Math.round(boss.def.hp * (1 + BOSS_HP_PER_PLAYER * (inRooms.length - 1)))
      monsters.reset(boss.id, context.tick, hp)
      monsters.provoke(boss.id, inRooms[0].id, context.tick)
      const started: BossFight =
        copy.kind === 'crypt'
          ? { kind: 'crypt', fight: new LichFight(context.tick, this.rng) }
          : { kind: 'pyramid', fight: new GolemFight(context.tick, this.rng) }
      copy.fight = { startedAt: context.tick, boss: started }
      return
    }
    const end = (): void => {
      for (const id of fight.boss.fight.calledUp()) monsters.remove(id)
      copy.fight = undefined
    }
    // Won: the door opens.
    if (!boss) return end()
    // Everyone in the boss's rooms fallen or gone: after a moment, given up.
    if (inRooms.length === 0) {
      fight.emptySince ??= context.tick
      if (context.tick - fight.emptySince >= GIVE_UP_AFTER) {
        end()
        monsters.reset(boss.id, context.tick)
      }
      return
    }
    fight.emptySince = undefined
    if (!inRooms.some((player) => player.id === boss.target)) monsters.provoke(boss.id, inRooms[0].id, context.tick)
    const base = { tick: context.tick, slot: copy.slot, monsters, combat: context.combat, hurtPlayer: context.hurtPlayer }
    if (fight.boss.kind === 'crypt') {
      fight.boss.fight.step(
        { ...base, spell: (spell, x, y, radius, ticks) => context.tell(copy.slot, { k: 'spell', spell, x, y, radius, ticks }) },
        boss,
        inRooms,
      )
    } else {
      // The golem keeps to the floor, and out of the door.
      const blocked: IsSolid = (x, y) => {
        if (dungeonBlocks(x, y)) return true
        const entity = context.world.entityAt(x, y)
        return entity !== undefined && BUILDINGS[entity.kind].solid
      }
      const playerWas = (id: number, ago: number): PlayerPosition | undefined =>
        context.playerWas?.(id, ago) ?? inRooms.find((player) => player.id === id)?.position
      fight.boss.fight.step({ ...base, blocked, playerWas }, boss, inRooms)
    }
  }

  // The spike traps: set off by anything stepping on one (a player or a monster: not a boss), then the spikes, hurting
  // everything on it then, then the recharge.
  private traps(context: DungeonContext, copy: Copy, players: ReadonlyArray<{ id: number; position: PlayerPosition }>): void {
    if (copy.traps.length === 0) return
    const { tick } = context
    const on = (position: PlayerPosition): number | undefined => {
      const x = tileOfUnits(position.x)
      const y = tileOfUnits(position.y)
      const index = dungeonTrapAt(x, y)
      // Only its floor: the wall its spikes come out of is rock.
      return index !== undefined && DUNGEON_TRAPS[index].tiles.some((tile) => dungeonTile(copy.slot, tile).x === x && dungeonTile(copy.slot, tile).y === y)
        ? index
        : undefined
    }
    // Everything that walks the copy's floor: its players, and its monsters.
    const walkers: Array<{ key: string; position: PlayerPosition; hurt: (from: PlayerPosition, knockback: number) => void }> = players.map((player) => ({
      key: `p${player.id}`,
      position: player.position,
      hurt: (from, knockback) => context.hurtPlayer(player.id, TRAP_DAMAGE, from, knockback),
    }))
    for (const monster of context.monsters.list()) {
      if (monster.fight.dungeon !== copy.slot || monster.def.fight.boss) continue
      const position = { x: monster.x, y: monster.y }
      walkers.push({
        key: `m${monster.id}`,
        position,
        hurt: (from, knockback) => {
          const drops = context.monsters.damage(monster.id, TRAP_DAMAGE, from, tick, { knockback })
          if (drops) context.dropRound(position, monster.id, drops)
        },
      })
    }
    for (const walker of walkers) {
      const index = on(walker.position)
      if (index === undefined) continue
      const trap = copy.traps[index]
      if (tick >= trap.readyAt) {
        trap.firesAt = tick + TRAP_DELAY
        trap.until = trap.firesAt + TRAP_ACTIVE
        trap.readyAt = trap.until + TRAP_RECHARGE
        trap.hit.clear()
        context.tell(copy.slot, { k: 'trap', slot: copy.slot, trap: index, delay: TRAP_DELAY })
      }
      if (tick >= trap.firesAt && tick < trap.until && !trap.hit.has(walker.key)) {
        trap.hit.add(walker.key)
        // Spikes from a wall push what they hit on the way they shoot; spikes from the floor only hurt.
        const dir = DUNGEON_TRAPS[index].wall?.dir
        const from = dir ? { x: walker.position.x - dir.x * SUB, y: walker.position.y - dir.y * SUB } : walker.position
        walker.hurt(from, dir ? TRAP_KNOCKBACK : 0)
      }
    }
  }

  // How many copies are open (for tests).
  get openCount(): number {
    return this.copies.size
  }
}
