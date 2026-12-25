import { SUB } from '@factory/shared'
import { tilesOf, type Game } from '../context.ts'

// The sounds of fishing, from each line out as the state messages tell of it (so a player near hears another's too):
// a small splash at the bobber when a fish takes it, and the rod creaking in its player's hands as the line nears
// snapping, more and more often the nearer it is (see `creakEvery`). (Casting is the rod's swing: see use.ts.)

// The creak: from CREAK_FROM of the way to snapping, once every CREAK_SLOWEST seconds, down to every CREAK_FASTEST at
// snapping.
const CREAK_FROM = 0.7
const CREAK_SLOWEST = 0.7
const CREAK_FASTEST = 0.25

// How long (seconds) between creaks for a line this strained (0 slack to 1 snapping); undefined: it does not creak.
export function creakEvery(tension: number): number | undefined {
  if (tension < CREAK_FROM) return undefined
  const near = Math.min(1, (tension - CREAK_FROM) / (1 - CREAK_FROM))
  return CREAK_SLOWEST + (CREAK_FASTEST - CREAK_SLOWEST) * near
}

export class FishingSounds {
  // Which lines had a fish on them at the last state message, and when each line last creaked (page time, ms).
  private readonly hooked = new Set<number>()
  private readonly creaked = new Map<number, number>()

  constructor(private readonly game: Game) {}

  // A state message heard (`session.fishing` brought up to date), at page time `now` (ms).
  heard(now: number): void {
    const { session, sounds, mirror, remotes, remoteTick } = this.game
    for (const [id, line] of session.fishing) {
      const mine = id === mirror.playerId
      if (line.hooked && !this.hooked.has(id)) sounds.play('fish/splash', { x: line.x / SUB, y: line.y / SUB, ...(mine ? {} : { other: true }) })
      const every = creakEvery(line.tension)
      if (every === undefined || now - (this.creaked.get(id) ?? Number.NEGATIVE_INFINITY) < every * 1000) continue
      this.creaked.set(id, now)
      // (This player's own, in their hands; another's, where they are, if the page knows.)
      const angler = mine ? undefined : remotes.positionOf(id, remoteTick)
      if (mine) sounds.play('fish/creak')
      else if (angler) sounds.play('fish/creak', { ...tilesOf(angler), other: true })
    }
    this.hooked.clear()
    for (const [id, line] of session.fishing) if (line.hooked) this.hooked.add(id)
    for (const id of this.creaked.keys()) if (!session.fishing.has(id)) this.creaked.delete(id)
  }
}
