import type { Command } from '@factory/shared'
import { PositionHistory } from '../creatures/creatures.ts'
import type { ServerPlayer } from '../players/server-player.ts'
import type { PlayerSave } from '../save/save.ts'
import type { RoomIds } from '../world/chunk-growth.ts'
import { RoomSettings } from './room-settings.ts'

// A command off the wire, waiting for its tick (see RoomCommands). `late`: it came after its tick, too far behind to
// run, and is answered as refused.
export type QueuedCommand = { tick: number; playerId: number; seq: number; command: Command; late: boolean }

// What the room keeps that its parts share (the players coming and going, the session with each page, the commands,
// saving): the tick, the players, the commands waiting, and the room's settings. Each part is handed it.
export class RoomState {
  // The last tick run (what the pages have), and the tick being worked on: what everything done now is done on, and
  // logged at (the next tick, between two).
  tick = 0
  now = 1
  // When the room last had no players, for closing rooms nobody uses.
  emptySince: number | undefined = Date.now()
  // The IDs given out next (see chunk-growth.ts).
  readonly ids: RoomIds = { entity: 1, link: 1, drop: 1 }
  readonly players = new Map<number, ServerPlayer>()
  // The players, in the order they joined (made again as they come and go).
  playerList: ServerPlayer[] = []
  nextPlayer = 1
  commands: QueuedCommand[] = []
  // Everyone who has played here and is not here now, by name (lower case): where they were and what they had, for
  // when they come back.
  readonly savedPlayers = new Map<string, PlayerSave>()
  // Items on the ground only one player can pick up (by drop ID: that player's name, lower case), what the frost lich
  // leaves each who fought it. They never go away by themselves. And every player's name by the IDs they have had, so
  // one who has left can still be given one.
  readonly bound = new Map<number, string>()
  readonly namesById = new Map<number, string>()
  // Where every player was over the last few ticks, so an attack is judged against where its player saw the others
  // (as for creatures: see creatures.ts).
  readonly playersPast = new PositionHistory()
  // Who the host is, and what they have set (see room-settings.ts).
  readonly settings = new RoomSettings()
}

// Whether the player has an attack to be made this tick at an input already played, so no later input is played
// before it (see RoomPlayers.stepMovement and RoomCommands).
export function attackWaiting(commands: readonly QueuedCommand[], player: ServerPlayer, tick: number): boolean {
  return commands.some(
    (queued) =>
      queued.playerId === player.id &&
      queued.tick <= tick &&
      queued.command.k === 'attack' &&
      queued.command.at !== undefined &&
      player.input.lastPlayed >= queued.command.at,
  )
}
