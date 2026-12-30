import {
  addItems,
  BODY_NORMAL,
  bodyTenths,
  chunkOfTile,
  chunksAround,
  COLD_DAMAGE,
  COLD_DAMAGE_EVERY,
  coldLevel,
  coldSpeedPercent,
  copySlots,
  damageAfterArmor,
  driftBody,
  DROP_LIFETIME_TICKS,
  fromBoat,
  groundStops,
  HASH_INTERVAL,
  HURT_GRACE_TICKS,
  INPUT_BACKLOG_TICKS,
  isBedKind,
  itemByKey,
  MOVE_KEYS,
  itemId,
  MAX_INPUTS_PER_TICK,
  moveBox,
  PICKUP_DELAY_TICKS,
  PICKUP_RADIUS,
  PLAYER_HALF_SIZE,
  PLAYER_SPAWN,
  playerMaxHealth,
  pushOf,
  setBonus,
  setSlot,
  SLEEP_TICKS,
  slotsChanged,
  tileMiddle,
  tileOfUnits,
  TPS,
  warmthAround,
  withoutPush,
  withPush,
  wornAccessories,
  wornArmor,
  type Entity,
  type FactoryWorld,
  type ItemId,
  type PlayerPosition,
  type Refusal,
  type Terrain,
  type WorldEvent,
} from '@factory/shared'
import type { Upkeep } from '../buildings/upkeep.ts'
import type { Combat, Hurt } from '../combat/combat.ts'
import { scatterAt } from '../combat/drops.ts'
import { addEffect, armorFromEffects, effectsEvent, stepEffects } from '../combat/effects.ts'
import { handCraft } from '../commands/commands.ts'
import type { Mobs } from '../creatures/mobs.ts'
import type { Pets } from '../creatures/pets.ts'
import type { Digging } from '../players/digging.ts'
import type { Fishing } from '../players/fishing.ts'
import type { PlayerMoves } from '../players/player-moves.ts'
import type { Boats } from '../players/boats.ts'
import {
  flush,
  gearOf,
  newPlayer,
  playerSave,
  PUSH_ALLOWANCE,
  PUSH_REFILL,
  tellAll,
  type PlayerTransport,
  type ServerPlayer,
} from '../players/server-player.ts'
import type { Warps } from '../players/warps.ts'
import type { Dungeons } from '../world/dungeons.ts'
import type { ChunkSync } from './chunk-sync.ts'
import type { RoomContexts } from './room-contexts.ts'
import { attackWaiting, type RoomState } from './room-state.ts'
import { inventoryEvent, type Session } from './session.ts'

// How many ticks a knockback takes.
const KNOCKBACK_TICKS = 5

// What the players' side of the room is handed of the rest of it.
export type RoomPlayersParts = {
  code: string
  seed: number
  name: string
  world: FactoryWorld
  terrain: Terrain
  boats: Boats
  warps: Warps
  digging: Digging
  upkeep: Upkeep
  sync: ChunkSync
  combat: Combat
  fishing: Fishing
  pets: Pets
  mobs: Mobs
  dungeons: Dungeons
  moves: PlayerMoves
  session: Session
  // The contexts the room hands its parts (made after this: see room-contexts.ts).
  contexts: () => RoomContexts
  // A world event done and logged on a tick (see GameRoom.logWorldEvent).
  logWorldEvent: (event: WorldEvent, tick: number) => void
}

// The players in the room: coming and going; what the tick does to them (their movement, their fishing lines, what
// they make by hand, their bodies, being knocked along, picking things up); being hurt, waking up and sleeping; and being
// put somewhere else at once.
export class RoomPlayers {
  constructor(
    private readonly state: RoomState,
    private readonly parts: RoomPlayersParts,
  ) {}

  // ---- coming and going

  join(name: string, transport: PlayerTransport): ServerPlayer {
    const { state, parts } = this
    const player = newPlayer(state.nextPlayer++, name, transport)
    // Someone who has played here before comes back where they were, with what they had.
    const saved = state.savedPlayers.get(name.toLowerCase())
    if (saved) {
      state.savedPlayers.delete(name.toLowerCase())
      player.position = { x: saved.x, y: saved.y }
      if (saved.bed) player.bed = { x: saved.bed[0], y: saved.bed[1] }
      // Back on the boat they were aboard, where it is now. If it is gone (or where they were is somewhere nobody can
      // stand: the sea, rock), they wake at their bed, or the spawn, rather than stuck out there.
      const boat = saved.aboard ? parts.boats.get(saved.aboard[0]) : undefined
      if (saved.aboard && boat) {
        player.aboard = { boat: boat.id, x: saved.aboard[1], y: saved.aboard[2] }
        player.position = fromBoat(boat, player.aboard)
      } else if (saved.aboard || groundStops(parts.world, parts.terrain, tileOfUnits(saved.x), tileOfUnits(saved.y))) {
        player.position = this.wakingPlace(player)
      }
      saved.inventory.forEach((slot, i) => {
        const item = slot ? itemByKey(slot[0]) : undefined
        if (slot && item && i < player.inventory.slots.length) setSlot(player.inventory.slots[i], item.id, slot[1], slot[2])
      })
      if (saved.truesight) player.truesight = true
      const most = playerMaxHealth(player.inventory, player.truesight)
      player.health = saved.health > 0 ? Math.min(saved.health, most) : most
    }
    state.players.set(player.id, player)
    state.playerList = [...state.players.values()]
    state.namesById.set(player.id, name.toLowerCase())
    // What everyone already here holds and wears (theirs goes to everyone on the next tick).
    for (const other of state.players.values()) if (other !== player) player.page.outbox.push({ k: 'gear', id: other.id, ...gearOf(other) })
    state.settings.host ??= name
    state.emptySince = undefined
    // The client starts on the tick that has just been run: the chunks it is sent are as they are at its end.
    player.page.outbox.push({
      k: 'welcome',
      tick: state.tick,
      playerId: player.id,
      seed: parts.seed,
      code: parts.code,
      name: parts.name,
      terrain: parts.terrain.settings,
    })
    player.page.outbox.push(inventoryEvent(player.inventory, state.tick))
    player.page.outbox.push({ k: 'waystones', list: parts.warps.list() })
    const dug = parts.digging.joinEvent()
    if (dug) player.page.outbox.push(dug)
    if (player.truesight) player.page.outbox.push({ k: 'sight' })
    parts.session.updateChunks(player, state.tick)
    parts.session.sendRoster()
    parts.session.sendRoom()
    flush(player, state.tick)
    return player
  }

  leave(player: ServerPlayer): void {
    const { state, parts } = this
    if (!state.players.delete(player.id)) return
    state.playerList = [...state.players.values()]
    // What this changes in the world, between two ticks, the pages do at the start of the next one (they may have
    // simulated the last one already, and would never do it).
    state.now = state.tick + 1
    const contexts = parts.contexts()
    // The tools Craft lent from their things come back with them; a warp they were on is called off.
    parts.upkeep.returnLentTools(state.playerList, contexts.upkeep, player)
    if (player.warp) parts.warps.end(player, false, state.players.values())
    this.callOffAttacks(player)
    // Animals and boats they were leading are let go, the ropes back in their things (or at their feet, with no room).
    for (const { id, lead } of this.leads()) {
      if (lead.leader !== player.id) continue
      lead.leader = 0
      this.handTo(player, itemId('rope'), id)
    }
    state.savedPlayers.set(player.name.toLowerCase(), playerSave(player, parts.terrain))
    parts.sync.forget(player)
    state.commands = state.commands.filter((queued) => queued.playerId !== player.id)
    if (state.players.size === 0) state.emptySince = Date.now()
    parts.session.sendRoster()
    for (const other of state.players.values()) flush(other, state.tick)
  }

  // One of an item into a player's things (their page is told), or, with no room there, on the ground by them (`salt`:
  // see scatterAt).
  private handTo(player: ServerPlayer, item: ItemId, salt: number): void {
    const { drops } = this.parts.contexts()
    if (addItems(player.inventory, item, 1) > 0) player.page.outbox.push(inventoryEvent(player.inventory, this.state.tick + 1))
    else scatterAt(drops, drops.drops, player.position, salt, item, 1)
  }

  // A player's attacks still to come are called off (see Combat.callOff), and what they had drawn back to shoot or throw
  // is theirs again.
  private callOffAttacks(player: ServerPlayer): void {
    for (const item of this.parts.combat.callOff(player.id)) this.handTo(player, item, player.id)
  }

  // What can be led on a rope, the animals and then the boats: each one's ID, and who leads it (0: nobody).
  leads(): Array<{ id: number; lead: { leader: number } }> {
    return [
      ...this.parts.mobs.animals.list().map((animal) => ({ id: animal.id, lead: animal.life })),
      ...this.parts.boats.list().map((boat) => ({ id: boat.id, lead: boat })),
    ]
  }

  // ---- what the tick does to them

  // Movement: an input a tick. Inputs that have queued up (two or more waiting, INPUT_BACKLOG_TICKS ticks running, or a
  // pile of them at once) are caught up on, MAX_INPUTS_PER_TICK a tick, so the server does not keep a player a few ticks
  // behind where they are (which would hold up everything they walk into, like picking things up); a single burst off
  // the network is not. A player whose body is freezing is slowed (their page slows them alike, by the body temperature
  // it is sent).
  stepMovement(): void {
    const { state, parts } = this
    const tick = state.now
    for (const player of state.playerList) {
      // Their seat gone (broken, picked up), they are standing where it was.
      if (player.seat && !parts.moves.seatTile(player.seat.id)) player.seat = undefined
      player.input.backlog = player.input.waiting.length >= 2 ? player.input.backlog + 1 : 0
      const catchUp = player.input.waiting.length > 3 || player.input.backlog >= INPUT_BACKLOG_TICKS
      if (catchUp) player.input.backlog = 0
      const plays = Math.min(player.input.waiting.length, catchUp ? MAX_INPUTS_PER_TICK : 1)
      const speed = coldSpeedPercent(bodyTenths(player.body))
      for (let i = 0; i < plays; i++) {
        // An attack made at an input already played waits to be made before any later input is: the step forward it
        // takes the player comes after it (see `attackWaiting`).
        if (attackWaiting(state.commands, player, tick)) break
        const [seq, sent] = player.input.waiting.shift()!
        // A push beyond what the player may still push themselves is not played.
        const push = pushOf(sent)
        player.input.pushAllowance = Math.min(PUSH_ALLOWANCE, player.input.pushAllowance + Math.round(PUSH_REFILL / TPS))
        const keys = push && push.length > player.input.pushAllowance ? withoutPush(sent) : sent
        if (push && keys === sent) player.input.pushAllowance -= push.length
        // (Fishing, they are rooted: see fishing.ts.)
        parts.moves.move(player, player.warp || player.fishing ? 0 : keys, speed)
        player.input.lastPlayed = seq
        player.input.lastKeys = keys
      }
    }
  }

  // Every fishing line out (see fishing.ts): a fish landed, or the bait of a bobber reeled back in, goes into its
  // player's things (at their feet, with no room there), and they are told how a fight ended.
  stepFishing(): void {
    const { state, parts } = this
    const tick = state.now
    for (const end of parts.fishing.step(state.playerList, parts.terrain, tick)) {
      const player = end.angler
      if (end.outcome === 'caught' || end.outcome === 'reeled') this.handTo(player, end.item, player.id)
      if (end.outcome !== 'reeled') player.page.outbox.push({ k: 'fished', outcome: end.outcome, ...(end.outcome === 'caught' ? { item: end.item } : {}) })
    }
  }

  // Hand crafting goes on, whatever the player has open: what is being made by hand is made once its time is up (and,
  // if what it needs is gone by then, the rest is let go).
  stepHandCrafting(): void {
    for (const player of this.state.playerList) {
      if (player.crafting.queue.length === 0) continue
      const before = copySlots(player.inventory)
      handCraft(player)
      if (slotsChanged(before, player.inventory)) player.page.outbox.push(inventoryEvent(player.inventory, this.state.now))
    }
  }

  // Bodies warm and cool towards the air round them (or a campfire); one in deadly cold loses health. And what they ate
  // works on them: food healing them over a while, poison hurting them (through any armour), and what has run out wears
  // off (their page is told). Accessories that heal heal them all the time.
  stepBodies(): void {
    const { state, parts } = this
    const tick = state.now
    const players = state.playerList
    for (const player of players) {
      const hall = parts.dungeons.airAt(tileOfUnits(player.position.x), tileOfUnits(player.position.y))
      player.body = driftBody(player.body, warmthAround(parts.terrain, parts.world, player.position, wornArmor(player.inventory).insulation, hall).target)
    }
    if (tick % COLD_DAMAGE_EVERY === 0) {
      for (const player of players) if (coldLevel(player.body) === 'deadly') this.hurt(player.id, COLD_DAMAGE, player.position, 0, true)
    }
    for (const player of players) {
      const heal = (amount: number): void => {
        player.health = Math.min(playerMaxHealth(player.inventory, player.truesight), player.health + amount)
      }
      const hurt = (amount: number): void => void this.hurt(player.id, amount, player.position, 0, true, true)
      if (stepEffects(player, tick, heal, hurt)) player.page.outbox.push(effectsEvent(player, tick))
      // A point at a time as each comes due, as an effect heals; at their most, nothing builds up.
      const regen = wornAccessories(player.inventory).regen
      if (regen <= 0 || player.health >= playerMaxHealth(player.inventory, player.truesight)) player.regenCarry = undefined
      else {
        const carry = (player.regenCarry ?? 0) + Math.round(regen * 100)
        const whole = Math.floor(carry / (100 * TPS))
        player.regenCarry = carry - whole * 100 * TPS
        if (whole > 0) heal(whole)
      }
    }
  }

  // Knockbacks carry players on, a little each tick.
  stepKnockbacks(): void {
    const { moves } = this.parts
    for (const player of this.state.playerList) {
      const slide = player.slide
      if (!slide) continue
      // Aboard a boat, they are knocked about its deck (never off it).
      if (player.aboard) moves.move(player, withPush(0, Math.atan2(slide.vy, slide.vx), Math.hypot(slide.vx, slide.vy)), 100)
      else player.position = moveBox(player.position, slide.vx, slide.vy, PLAYER_HALF_SIZE, moves.solidFor(player))
      if (--slide.ticks <= 0) player.slide = undefined
    }
  }

  // Players pick up what they walk over, and what has lain too long is gone. And never more health than they can have,
  // once they can have less (armour that gave more taken off).
  stepPickups(): void {
    const { state, parts } = this
    const tick = state.now
    const players = state.playerList
    for (const player of players) this.pickUp(player, tick)
    if (tick % HASH_INTERVAL === 0) {
      for (const drop of parts.world.allDrops()) {
        if (tick - drop.born > DROP_LIFETIME_TICKS && !state.bound.has(drop.id)) parts.logWorldEvent({ t: 'dropRemove', id: drop.id }, tick)
      }
      for (const id of [...state.bound.keys()]) if (!parts.world.drop(id)) state.bound.delete(id)
    }
    for (const player of players) {
      const most = playerMaxHealth(player.inventory, player.truesight)
      if (player.mostHealth !== undefined && most < player.mostHealth) player.health = Math.min(player.health, most)
      player.mostHealth = most
    }
  }

  // A player picks up every item on the ground within PICKUP_RADIUS that has lain there PICKUP_DELAY_TICKS, as much of
  // it as fits (but not one bound to someone else: see RoomState.bound); what does not fit stays where it is.
  private pickUp(player: ServerPlayer, tick: number): void {
    const { state, parts } = this
    const { x, y } = player.position
    let changed = false
    for (const chunk of chunksAround(chunkOfTile(tileOfUnits(x), tileOfUnits(y)), 1)) {
      for (const drop of parts.world.dropsInChunk(chunk)) {
        if (tick - drop.born < PICKUP_DELAY_TICKS) continue
        if ((drop.x - x) ** 2 + (drop.y - y) ** 2 > PICKUP_RADIUS * PICKUP_RADIUS) continue
        // One left for someone else is theirs alone.
        const owner = state.bound.get(drop.id)
        if (owner !== undefined && owner !== player.name.toLowerCase()) continue
        const taken = addItems(player.inventory, drop.item, drop.count, drop.data)
        if (taken === 0) continue
        changed = true
        parts.logWorldEvent(taken === drop.count ? { t: 'dropRemove', id: drop.id } : { t: 'dropCount', id: drop.id, count: drop.count - taken }, tick)
      }
    }
    if (changed) player.page.outbox.push(inventoryEvent(player.inventory, tick))
  }

  // ---- hurting each other, sleeping and waking

  // The players other than `except` near a point, where they were at the end of tick `seen` (or are now): none while
  // players cannot hurt each other.
  near(point: PlayerPosition, reach: number, seen: number | undefined, except: number): Array<{ id: number; x: number; y: number }> {
    const { state } = this
    if (!state.settings.pvp) return []
    const then = state.playersPast.at(seen)
    const found: Array<{ id: number; x: number; y: number }> = []
    for (const player of state.players.values()) {
      if (player.id === except) continue
      const spot = then?.get(player.id) ?? player.position
      if (Math.hypot(spot.x - point.x, spot.y - point.y) <= reach + PLAYER_HALF_SIZE) found.push({ id: player.id, x: spot.x, y: spot.y })
    }
    return found
  }

  // Where a player was `ago` ticks back (as far back as is remembered), or is now.
  was(id: number, ago: number): PlayerPosition | undefined {
    return this.state.playersPast.at(this.state.tick - ago)?.get(id) ?? this.state.players.get(id)?.position
  }

  // A player is hurt (less what their armour stops, but always at least 1; `pierce`: all of it, armour or not, like the
  // cold): knocked back, or, with no health left, back where they last slept (or the spawn) with all of it. Everyone
  // is told, to show it. Gives what came of it.
  hurt(id: number, damage: number, from: PlayerPosition, knockback: number, pierce = false, poison = false): Hurt {
    const { state } = this
    const player = state.players.get(id)
    if (!player) return undefined
    // Leaping, rushing or dashing (see combat.ts): nothing hurts them.
    const tick = state.tick + 1
    if (tick <= (player.invulnerableUntil ?? -1)) return undefined
    // Just hurt: a moment's grace (but not from the cold).
    if (!pierce) {
      if (tick < player.graceUntil) return undefined
      player.graceUntil = tick + HURT_GRACE_TICKS
    }
    // (Armour worn, with a whole set's bonus, their accessories' armour, and armour from what they ate.)
    const { inventory } = player
    const armor = wornArmor(inventory).defense + setBonus(inventory).armor + wornAccessories(inventory).armor + armorFromEffects(player)
    const amount = pierce ? Math.max(1, Math.round(damage)) : damageAfterArmor(damage, armor)
    player.health -= amount
    const died = player.health <= 0
    if (died) {
      player.health = playerMaxHealth(player.inventory, player.truesight)
      player.body = BODY_NORMAL
      // What they ate is done with.
      if (player.effects && player.effects.length > 0) {
        player.effects = []
        player.page.outbox.push(effectsEvent(player, tick))
      }
      // Woken where they last slept, as a respawn from the menu puts them there (see `moveTo`).
      this.moveTo(player, this.wakingPlace(player))
      // The wolves that got them leave off the chase.
      this.parts.mobs.animals.forgetPlayer(id)
    } else if (knockback > 0) {
      const dx = player.position.x - from.x
      const dy = player.position.y - from.y
      const length = Math.hypot(dx, dy) || 1
      if (player.seat) this.knockedOffSeat(player, dx / length, dy / length)
      player.slide = {
        vx: Math.round((dx / length) * (knockback / KNOCKBACK_TICKS)),
        vy: Math.round((dy / length) * (knockback / KNOCKBACK_TICKS)),
        ticks: KNOCKBACK_TICKS,
      }
    }
    tellAll(state.players.values(), { k: 'hurt', id, amount, died, ...(poison ? { poison: true } : {}) })
    return died ? 'knockedOut' : 'hurt'
  }

  // A player poisoned by what hit them (`item`: a poison arrow), `perSecond` health a second for `ticks` (see
  // effects.ts), and told so.
  poison(id: number, item: ItemId, perSecond: number, ticks: number): void {
    const player = this.state.players.get(id)
    if (!player) return
    addEffect(player, item, { kind: 'poison', amount: perSecond, ticks }, this.state.tick + 1)
    player.page.outbox.push(effectsEvent(player, this.state.tick + 1))
  }

  // Where a knocked-out player wakes up: beside the bed they last slept in, if it is still there; else the
  // spawn.
  wakingPlace(player: ServerPlayer): PlayerPosition {
    return this.bedPlace(player) ?? { ...PLAYER_SPAWN }
  }

  // The bed a player last slept in, if it is still there (else they are told they have none).
  bedPlace(player: ServerPlayer): PlayerPosition | undefined {
    const bed = player.bed ? this.parts.world.entityAt(player.bed.x, player.bed.y) : undefined
    if (!player.bed || !isBedKind(bed?.kind)) {
      player.bed = undefined
      return undefined
    }
    return tileMiddle(player.bed.x, player.bed.y)
  }

  // A seated player knocked out of their seat, the way `dx`, `dy` points (a unit length): stood up onto the tile next
  // to it that way (the nearest of the eight round it), as a movement key that way would, if they can stand there; else
  // knocked on from where they sat.
  private knockedOffSeat(player: ServerPlayer, dx: number, dy: number): void {
    const seat = player.seat && this.parts.moves.seatTile(player.seat.id)
    player.seat = undefined
    if (!seat || (dx === 0 && dy === 0)) return
    // The nearest of the eight ways round, an eighth of a turn each.
    const eighth = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
    const off = tileMiddle(seat.x + Math.round(Math.cos(eighth)), seat.y + Math.round(Math.sin(eighth)))
    if (this.parts.moves.canLandFor(player)(off)) player.position = off
  }

  // A player sits down in a seat (see seats.ts), one nobody else sits in: put on it until a movement key stands them up
  // (those held down as they sit do not count until let go: see Seat). Off any boat, no longer knocked along or pulled
  // by a rope, and a fishing line they had out let go.
  sit(player: ServerPlayer, seat: Entity): Refusal | undefined {
    if (this.state.playerList.some((other) => other.id !== player.id && other.seat?.id === seat.id)) return 'seatTaken'
    player.position = tileMiddle(seat.x, seat.y)
    player.aboard = undefined
    player.slide = undefined
    player.rope = undefined
    this.parts.fishing.stop(player)
    player.seat = { id: seat.id, held: player.input.lastKeys & MOVE_KEYS }
    return undefined
  }

  // Puts a player somewhere else at once (respawning from the menu, waking up knocked out, going down a dungeon's
  // stairs or up them): off any boat or seat, no longer knocked along or pulled by a rope, their attacks still to come
  // called off, and the inputs they already sent dropped (they were for where they were), so their page starts again
  // from there. A rope they held snaps once they are far enough from what is on it (LEAD_BREAK).
  moveTo(player: ServerPlayer, position: PlayerPosition): void {
    this.callOffAttacks(player)
    player.position = { ...position }
    player.aboard = undefined
    player.seat = undefined
    player.rising = undefined
    player.slide = undefined
    player.rope = undefined
    player.input.waiting = []
    // A fishing line out is let go.
    this.parts.fishing.stop(player)
    // Their pet jumps to them there.
    this.parts.pets.ownerMoved(player.id, player.position, this.state.tick + 1, this.parts.contexts().petBlocked)
  }

  // A player lies down in a bed: moved onto it at once (lying there SLEEP_TICKS, every page shows, and then up on top
  // of it), and at night it is morning (see RoomSettings.slept).
  sleptIn(player: ServerPlayer, bed: { x: number; y: number }): void {
    const { state } = this
    this.moveTo(player, tileMiddle(bed.x, bed.y))
    tellAll(state.players.values(), { k: 'sleep', id: player.id, x: bed.x, y: bed.y, ticks: SLEEP_TICKS })
    if (state.settings.slept(state.tick)) this.parts.session.sendRoom()
  }
}
