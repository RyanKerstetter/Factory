import {
  aboardFromState,
  CREATURE_KINDS,
  getItem,
  playerFromState,
  REFUSALS,
  SIGHTINGS,
  SUB,
  TICK_MS,
  type CreatureInfos,
  type CreatureKind,
  type Sighting,
} from '@factory/shared'
import { changeSound } from '../audio/item-sounds.ts'
import type { ConnectionHandlers } from '../net/connection.ts'
import type { DesyncDumps } from '../net/desync-diff.ts'
import { tilesOf, type Game } from './context.ts'
import type { GameParts } from './parts.ts'

// Refusals answered with a sound only.
const QUIET_REFUSALS: ReadonlySet<string> = new Set(['busy', 'noWork', 'needsTool', 'noRecipe', 'notFood', 'fullHealth', 'eatTooSoon'])

// What the page does with what comes in besides the game and its parts: those to tell when the room's settings change
// (the pause menu's settings, while they are open), the chunks found to differ from the server's (see desync-diff.ts),
// and leaving the game, with why.
export type NewsPage = {
  readonly roomListeners: ReadonlySet<() => void>
  readonly desyncs: DesyncDumps
  readonly leave: (message: string, isError: boolean) => void
}

// What the server tells of goes to the part of the game it is for: what the page's copy of the world hears as it reaches
// each tick (see factory-mirror.ts), listened to from now on; and what comes over the connection (the state message
// each tick: where everyone is), in the handlers given back, for the connection to be started with.
export function listenToServer(game: Game, parts: GameParts, page: NewsPage): ConnectionHandlers {
  const { connection, hud, local, mirror, prediction, boatTracks, remotes, session, sounds } = game
  const { attacks, crafting, effects, fishingSounds, monsters, playerViews, reeling, shots, traps, travel } = parts
  const { roomListeners, desyncs, leave } = page
  const creatures = creatureParts(game, parts)

  mirror.listen({
    on: {
      welcome: (welcome) => {
        session.welcomed = true
        if (welcome.name) session.worldName = welcome.name
        hud.setConnecting(undefined)
      },
      roster: ({ players }) => {
        // Who has come and gone since the last time (not everyone already here, the first time).
        const { joined, left } = session.setRoster(players)
        for (const [id, playerName] of joined) if (id !== mirror.playerId) hud.notice(`${playerName} joined the game`)
        for (const playerName of left) hud.notice(`${playerName} left the game`)
      },
      room: ({ host, pvp, items, dayNight, clock }) => {
        session.room = { host, pvp, items, dayNight, clock }
        for (const listener of roomListeners) listener()
      },
      // A player hurt by another: it flashes red with the damage rising off it; knocked out, it wakes up where it last
      // slept.
      hurt: ({ id, amount, died, poison }) => {
        const now = performance.now()
        playerViews.hurt(id, now)
        const spot = id === mirror.playerId ? local.position : remotes.positionOf(id, game.remoteTick)
        if (spot) effects.damage(spot.x / SUB, spot.y / SUB, amount, now, poison === true)
        // Hurt yourself: a thud and a grunt; someone else, the dull thump of the hit, from where they are.
        if (id === mirror.playerId) sounds.play('hurt')
        else if (spot) sounds.play('hit/animal', { ...tilesOf(spot), other: true })
        if (died)
          hud.toast(
            id === mirror.playerId
              ? 'You were knocked out, and woke up where you last slept (or back at the start).'
              : `${session.roster.get(id) ?? 'Someone'} was knocked out.`,
          )
      },
      // The player has truesight: the far islands' fog lifts (and they are told so, having just eaten what gives it).
      sight: () => {
        session.truesight = true
        if (session.expectingSight) hud.toast('The fog over the far islands lifts: you can see your way there now.')
        session.expectingSight = false
      },
      // What the player ate that is still working on them: shown in the buff bar, each wearing off when the server said.
      effects: ({ list }) => {
        const now = performance.now()
        session.effects = list.map(([kind, item, left, total]) => ({ kind, item, until: now + left * TICK_MS, total: total * TICK_MS }))
      },
      fly: ({ percent }) => {
        session.fly = percent
        for (const listener of roomListeners) listener()
      },
      // A target dummy hit (by anyone): it sways, with how hard rising off it.
      dummy: ({ id, amount }) => {
        const dummy = mirror.world.entity(id)
        if (!dummy) return
        const now = performance.now()
        effects.shake(id, now)
        effects.damage(dummy.x + 0.5, dummy.y + 0.5, amount, now)
      },
      gear: (gear) => playerViews.dress(gear),
      swung: (swing) => {
        attacks.swung(swing)
        playerViews.turn(swing.id, swing.angle)
      },
      trap: (trap) => traps.heard(trap),
      spell: (spell) => monsters.spell(spell),
      waystones: ({ list }) => {
        session.waystones = list
      },
      net: ({ id, net }) => {
        session.pipeNet = { id, net }
      },
      warp: (warp) => travel.started(warp),
      warpEnd: ({ id, arrived }) => travel.ended(id, arrived),
      sleep: (sleep) => playerViews.sleep(sleep, performance.now()),
      // The player's fight with a fish over: landed (the fish shows coming into their things), or the line snapped.
      fished: ({ outcome }) => {
        if (outcome === 'snapped') hud.toast('The line snapped.')
      },
    },
    onCreature: (kind, info) => creatures[kind].heard(info),
    onCreatureGone: (kind, id, died, poison) => creatures[kind].gone(id, died, poison),
    onResult: (result) => {
      prediction.settle(result.seq)
      travel.answered(result)
      // A punch a little too soon after the last is simply not counted; it is not worth a message. Crafting and eating
      // that cannot be done only make their sound.
      if (!result.ok && result.why && QUIET_REFUSALS.has(result.why)) sounds.play('craft/fail')
      else if (!result.ok && result.why && result.why !== 'tooSoon') hud.toast(REFUSALS[result.why], 'error')
    },
    onPlayerInventory: (inventory) => {
      const { gained, lost } = session.setInventory(inventory)
      for (const { item, count } of gained) hud.pickup(`+${count} ${getItem(item).name}`)
      const sound = changeSound(gained, lost)
      if (sound) sounds.play(sound)
    },
    onDesync: (report, snapshot) => {
      connection.sendDesync(report)
      desyncs.found(report, snapshot)
    },
    onDump: (chunk, tick, server) => desyncs.compare(chunk, tick, server),
  })

  // The tick of the last state message heard (they can come out of order: an older one is passed over).
  let lastStateTick = -1
  return {
    onLog: (message) => mirror.receiveLog(message),
    onState: (state) => {
      if (state.tick <= lastStateTick) return
      lastStateTick = state.tick
      mirror.noteState(state.tick, state.logSeq)
      boatTracks.update(state.tick, state.boats ?? [], state.aboard ?? [])
      if (state.fleet) boatTracks.heard(state.fleet)
      crafting.heard(state.crafting, performance.now())
      const self = state.players.map(playerFromState).find((player) => player.id === mirror.playerId)
      const aboard = state.standingOn ? aboardFromState(state.standingOn) : undefined
      session.seats = new Map(state.seats ?? [])
      if (self && mirror.started) {
        const at = { x: self.x, y: self.y }
        if (!session.placed) {
          local.place(at, aboard)
          session.placed = true
        } else {
          const [ropeX, ropeY] = state.rope ?? [0, 0]
          const seat = state.sittingIn ? { id: state.sittingIn[0], held: state.sittingIn[1] } : undefined
          const [movingX, movingY] = state.moving ?? [0, 0]
          local.reconcile(at, state.lastInput, {
            moving: { x: movingX, y: movingY },
            aboard,
            rope: { x: ropeX, y: ropeY },
            seat,
            rising: state.rising,
          })
        }
      }
      remotes.update(state.tick, state.players, mirror.playerId)
      for (const kind of CREATURE_KINDS) creatures[kind].sighted(state.tick, state[SIGHTINGS[kind]] ?? [])
      shots.update(state.tick, state.shots ?? [])
      if (state.health !== undefined) session.health = state.health
      if (state.body !== undefined) session.bodyTenths = state.body
      session.hallAir = state.hallAir
      session.fishing = new Map(
        (state.fishing ?? []).map(([id, x, y, tension, hooked, side, run]) => [
          id,
          {
            x,
            y,
            tension: tension / 1000,
            hooked: hooked === 1,
            ...(side === null ? {} : { side: side / 1000 }),
            ...(run === null ? {} : { run: run / 1000 }),
          },
        ]),
      )
      reeling.heard()
      fishingSounds.heard(performance.now())
    },
    // (Turned away, or the world a singleplayer game runs in this browser has stopped: either way, there is no game.)
    onError: (message) => leave(message, true),
    onDisconnect: () => leave('The connection to the game was lost.', true),
  }
}

// What the game does with the news of one kind of creature (see `creatureParts`).
type CreaturePart<Info> = {
  heard(info: Info): void
  gone(id: number, died: number | undefined, poison: boolean): void
  sighted(tick: number, sightings: ReadonlyArray<Sighting>): void
}

// The part of the game that keeps each kind of creature near the player: what the server says each one is, that one
// has gone, and where they are (see CreatureKind).
function creatureParts(game: Game, parts: GameParts): { readonly [K in CreatureKind]: CreaturePart<CreatureInfos[K]> } {
  const { mobTracks, petTracks } = game
  const { bugs, mobs, pets } = parts
  return {
    mob: {
      heard: (info) => mobs.heard(info),
      gone: (id, died, poison) => mobs.gone(id, died, poison),
      sighted: (tick, seen) => mobTracks.update(tick, seen),
    },
    pet: { heard: (info) => pets.heard(info), gone: (id) => pets.gone(id), sighted: (tick, seen) => petTracks.update(tick, seen) },
    bug: { heard: (info) => bugs.heard(info), gone: (id) => bugs.gone(id), sighted: (tick, seen) => bugs.update(tick, seen) },
  }
}
