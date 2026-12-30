import { copySlots, pierAt, PLAYER_SPAWN, slotsChanged, type Command, type FactoryWorld, type Refusal, type Terrain } from '@factory/shared'
import { isRoomCommand, runCommand, type RoomCommand } from '../commands/commands.ts'
import type { Pets } from '../creatures/pets.ts'
import type { Fishing } from '../players/fishing.ts'
import type { ServerPlayer } from '../players/server-player.ts'
import type { RoomContexts } from './room-contexts.ts'
import type { RoomPlayers } from './room-players.ts'
import type { QueuedCommand, RoomState } from './room-state.ts'
import { inventoryEvent, type Session } from './session.ts'

// An attack waits for the input it was made at (its `at`) to be played, but no longer than this many ticks past its own
// tick (an input lost for good, or a page sending nonsense).
const ATTACK_INPUT_WAIT_TICKS = 10

// What running the commands is handed of the rest of the room.
export type RoomCommandsParts = {
  terrain: Terrain
  world: FactoryWorld
  fishing: Fishing
  pets: Pets
  players: RoomPlayers
  session: Session
  // The contexts the room hands its parts (made after this: see room-contexts.ts).
  contexts: () => RoomContexts
  // What the tests watch: every command just before it runs (see GameRoom.testing).
  testing: { readonly onCommand?: (command: Command, player: ServerPlayer) => void }
}

// The commands the pages send, run on their ticks: the world's (see commands.ts), and the room's own (what a player
// holds, fishing, respawning, their pet, flying and the room's settings: see RoomCommand). Each player is told how each
// went, and what it changed in their things; everyone sees an attack.
export class RoomCommands {
  constructor(
    private readonly state: RoomState,
    private readonly parts: RoomCommandsParts,
  ) {}

  // The commands due, in order of (tick, player, sequence). An attack made at an input (its `at`) waits until that input
  // has been played (see `inputReached`).
  step(): void {
    const { state } = this
    const tick = state.now
    const ready = (queued: QueuedCommand): boolean => queued.tick <= tick && this.inputReached(queued, tick)
    const due = state.commands.filter(ready)
    state.commands = state.commands.filter((queued) => !ready(queued))
    due.sort((a, b) => a.tick - b.tick || a.playerId - b.playerId || a.seq - b.seq)
    for (const queued of due) this.run(queued, tick)
  }

  // Whether a command made at one of its player's inputs (an attack's `at`) can be run: that input has been played, or
  // it has waited ATTACK_INPUT_WAIT_TICKS for it. Any other command can.
  private inputReached(queued: QueuedCommand, tick: number): boolean {
    if (queued.command.k !== 'attack' || queued.command.at === undefined) return true
    const player = this.state.players.get(queued.playerId)
    return !player || player.input.lastPlayed >= queued.command.at || tick >= queued.tick + ATTACK_INPUT_WAIT_TICKS
  }

  private run(queued: QueuedCommand, tick: number): void {
    const { state, parts } = this
    const player = state.players.get(queued.playerId)
    if (!player) return
    parts.testing.onCommand?.(queued.command, player)
    if (queued.late) {
      player.page.outbox.push({ k: 'result', tick, seq: queued.seq, ok: false, why: 'late' })
      return
    }
    const command = queued.command
    if (isRoomCommand(command)) {
      const why = this.runRoomCommand(player, command)
      player.page.outbox.push(why ? { k: 'result', tick, seq: queued.seq, ok: false, why } : { k: 'result', tick, seq: queued.seq, ok: true })
      return
    }
    const before = copySlots(player.inventory)
    // What they attack with, before the attack (a spear thrown is gone after it).
    const holding = command.k === 'attack' ? player.inventory.slots[command.slot] : undefined
    const swungWith = holding && holding.count > 0 ? holding.item : 0
    const outcome = runCommand(parts.contexts().command(player), command)
    player.page.outbox.push(
      outcome.ok
        ? { k: 'result', tick, seq: queued.seq, ok: true, ...(outcome.moved !== undefined ? { moved: outcome.moved } : {}) }
        : { k: 'result', tick, seq: queued.seq, ok: false, why: outcome.why },
    )
    if (slotsChanged(before, player.inventory)) player.page.outbox.push(inventoryEvent(player.inventory, tick))
    // Everyone else sees the attack.
    if (command.k === 'attack' && outcome.ok) {
      const angle = Math.atan2(command.y - player.position.y, command.x - player.position.x)
      const charged = command.charged ? { charged: 1 as const } : {}
      // Which step of an attack sequence it was (the attack left it in `combo`; none for the first).
      const step = !command.charged && player.combo && player.combo.step > 0 ? { step: player.combo.step } : {}
      for (const other of state.players.values())
        if (other !== player) other.page.outbox.push({ k: 'swung', id: player.id, item: swungWith, angle, ...charged, ...step })
    }
  }

  // A command the room runs itself (see RoomCommand), not on the world: gives why not, if it was not done.
  private runRoomCommand(player: ServerPlayer, command: RoomCommand): Refusal | undefined {
    const { state, parts } = this
    switch (command.k) {
      // What the player holds: kept here, and drawn on everyone's pages (see Session.sendGear).
      case 'hold':
        // (Holding anything but the rod a line is out on, it is let go.)
        if (player.fishing && player.fishing.slot !== command.slot) parts.fishing.stop(player)
        player.holding = command.slot
        return undefined
      // A click with a fishing rod (see fishing.ts): the line cast (the bait it takes gone from their things), or
      // reeled in.
      case 'cast': {
        const before = copySlots(player.inventory)
        const why = parts.fishing.cast(player, command.slot, command, parts.terrain, state.now, (x, y) => pierAt(parts.world, x, y))
        if (slotsChanged(before, player.inventory)) player.page.outbox.push(inventoryEvent(player.inventory, state.now))
        return why
      }
      // The mouse held (or let go) with a fish on the line: see fishing.ts.
      case 'reel':
        parts.fishing.reel(player, command.side)
        return undefined
      // Back to the spawn or their bed, from the menu (see RoomPlayers.moveTo): their health and things as they were.
      case 'respawn': {
        const bed = command.at === 'bed' ? parts.players.bedPlace(player) : undefined
        if (command.at === 'bed' && !bed) return 'noBed'
        parts.players.moveTo(player, bed ?? { ...PLAYER_SPAWN })
        return undefined
      }
      // Their pet (see pets.ts): what it goes for, or petting it.
      case 'pet':
        return parts.pets.command(player.id, command.act) ? undefined : 'noPet'
      // Flying, for the host only: on or off, and how fast (see PlayerMoves.move). Their page is told, to fly as the
      // server does.
      case 'fly':
        if (!state.settings.isHost(player)) return 'notHost'
        player.fly = command.on ? command.percent : undefined
        player.aboard = undefined
        player.page.outbox.push({ k: 'fly', percent: player.fly ?? 0 })
        return undefined
      // The room's own settings, which only the host can change.
      case 'pvp':
      case 'items':
      case 'dayNight':
      case 'setTime':
      case 'clockSpeed':
        if (!state.settings.isHost(player)) return 'notHost'
        state.settings.apply(command, state.tick)
        parts.session.sendRoom()
        return undefined
    }
  }
}
