import { SUB } from '@factory/shared'
import type { Game } from '../context.ts'

// Pulling a fish in with the mouse (see the shared fishing.ts and the room's): with a fish on this player's line, the
// left button held pulls it straight toward them, and dragged across the line while held turns the pull that way, the
// further the more (fully sideways at FULL_SIDE_TILES of drag on the ground; along the line a drag does nothing). The
// pull is always as strong. The server is told as it changes (the `reel` command: the side, in steps of SIDE_STEP, or
// let go), and this page's own rod shows the pull at once (see `side`).

// How far across the line (tiles, on the ground) a drag turns the pull fully to that side.
export const FULL_SIDE_TILES = 3
// The steps the side is sent in.
const SIDE_STEP = 0.05

type Point = { x: number; y: number }

// The side a drag pulls to (see `pullDirection`): how far the pointer has gone across the line, from `press` to `now`
// (points on the ground, tiles), over FULL_SIDE_TILES, from -1 to 1: more than 0 to the player's right as they face the
// fish.
export function reelSide(press: Point, now: Point, player: Point, fish: Point): number {
  const toFish = Math.atan2(fish.y - player.y, fish.x - player.x)
  const across = (now.x - press.x) * Math.cos(toFish + Math.PI / 2) + (now.y - press.y) * Math.sin(toFish + Math.PI / 2)
  const side = Math.max(-1, Math.min(1, across / FULL_SIDE_TILES))
  return side === 0 ? 0 : side
}

export class Reeling {
  // Where on the ground the button went down (tiles), while pulling; and the side last sent.
  private pressAt: Point | undefined
  private sent = 0

  constructor(private readonly game: Game) {}

  // The side this player is pulling to now, as this page has it (undefined while not pulling).
  get side(): number | undefined {
    return this.pressAt ? this.sent : undefined
  }

  // The left button down over the world: with a fish on this player's line, pulling starts (straight toward them), and
  // the press does nothing else. Gives whether it took the press.
  press(): boolean {
    const { pointer, view } = this.game
    if (!this.line()?.hooked || !pointer.at) return false
    this.pressAt = view.pick(pointer.at)
    this.sent = 0
    this.game.send({ k: 'reel', side: 0 })
    return true
  }

  // The pointer moved: the pull turned as far across the line as it has gone, sent when it has moved a step.
  move(): void {
    const { pointer, view, local } = this.game
    const line = this.line()
    if (!this.pressAt || !pointer.at) return
    if (!line?.hooked) return this.stop()
    const fish = { x: line.x / SUB, y: line.y / SUB }
    const player = { x: local.position.x / SUB, y: local.position.y / SUB }
    const side = Math.round(reelSide(this.pressAt, view.pick(pointer.at), player, fish) / SIDE_STEP) * SIDE_STEP
    if (Math.abs(side - this.sent) < SIDE_STEP / 2) return
    this.sent = side
    this.game.send({ k: 'reel', side })
  }

  // The left button let go (anywhere), or the page losing the focus: no more pulling.
  release(): void {
    if (!this.pressAt) return
    this.stop()
    this.game.send({ k: 'reel' })
  }

  // The state message heard: with the line gone, or no fish on it, pulling stops (the server has let it go already).
  heard(): void {
    if (this.pressAt && !this.line()?.hooked) this.stop()
  }

  private stop(): void {
    this.pressAt = undefined
    this.sent = 0
  }

  private line(): ReturnType<Game['session']['fishing']['get']> {
    return this.game.session.fishing.get(this.game.mirror.playerId)
  }
}
