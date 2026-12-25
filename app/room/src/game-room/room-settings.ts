import { clockFrom, isNight, timeOfDay, type Clock } from '@factory/shared'
import type { RoomCommand } from '../commands/commands.ts'

// A host's change to one of the settings (see RoomCommand).
export type SettingCommand = Extract<RoomCommand, { k: 'pvp' | 'items' | 'dayNight' | 'setTime' | 'clockSpeed' }>

// The room's own settings, which only the host can change. The host is the first player to join the game (whoever made
// it). Whether players can hurt each other (on unless the host turns it off), and whether every player can take any
// item out of nothing, for testing (off unless the host turns it on: the `give` command). Day and night (see
// daylight.ts): whether there is any (on unless the host turns it off: then it is always day), and the clock, which
// starts in the morning (how fast it runs, for testing, is never saved).
export class RoomSettings {
  host: string | undefined
  pvp = true
  itemSpawning = false
  dayNight = true
  clock: Clock = { time: 0, at: 0, speed: 1 }

  // Whether a player is the host, who can change the room's settings.
  isHost(player: { name: string }): boolean {
    return player.name.toLowerCase() === this.host?.toLowerCase()
  }

  // The time of day on a tick (see daylight.ts).
  timeOfDay(tick: number): number {
    return timeOfDay(this.clock, tick)
  }

  // The host changed a setting, on tick `tick`.
  apply(command: SettingCommand, tick: number): void {
    if (command.k === 'pvp') this.pvp = command.on
    else if (command.k === 'items') this.itemSpawning = command.on
    else if (command.k === 'dayNight') this.dayNight = command.on
    else if (command.k === 'setTime') this.clock = clockFrom(this.clock, tick, { time: command.time })
    else this.clock = clockFrom(this.clock, tick, { speed: command.speed })
  }

  // Someone slept in a bed: at night (with day and night on), the morning comes, for everyone. Whether it did.
  slept(tick: number): boolean {
    if (!this.dayNight || !isNight(this.timeOfDay(tick))) return false
    this.clock = clockFrom(this.clock, tick, { time: 0 })
    return true
  }

  // What every page is told of the settings.
  event() {
    return { k: 'room', host: this.host ?? '', pvp: this.pvp, items: this.itemSpawning, dayNight: this.dayNight, clock: { ...this.clock } } as const
  }
}
