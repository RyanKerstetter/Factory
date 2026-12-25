import { TICK_MS } from '@factory/shared'
import type { GameRoom } from './game-room/game-room.ts'

// The rooms' ticks, on time: TPS times a second, on a timer that makes up for its own lateness, catching up (up to five
// ticks at a time) when it was held up, and skipping ahead after more than a second behind (the machine slept, the tab
// was put to sleep) rather than racing through what it missed. The hosted server ticks all its rooms on one; a page's
// offline world runs its one room on one in its Web Worker. A room whose tick throws is handed to `failed` (and the
// others tick on). Gives a function that stops it.
export function startTicking(rooms: () => Iterable<GameRoom>, failed: (room: GameRoom, error: unknown) => void): () => void {
  let nextTickAt = performance.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const run = (): void => {
    const now = performance.now()
    if (now - nextTickAt > 1_000) nextTickAt = now
    let ran = 0
    while (now >= nextTickAt && ran < 5) {
      for (const room of rooms()) {
        try {
          room.step()
        } catch (error) {
          failed(room, error)
        }
      }
      nextTickAt += TICK_MS
      ran++
    }
    for (const room of rooms()) room.resend(now)
    if (!stopped) timer = setTimeout(run, Math.max(0, nextTickAt - performance.now()))
  }
  run()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
