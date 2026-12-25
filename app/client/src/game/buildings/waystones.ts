import { TICK_MS, WARP_TICKS, waystoneTitle, type WaystoneEntity } from '@factory/shared'
import type { CommandResult } from '../../net/factory-mirror.ts'
import type { WarpFlashView, WarpView } from '../../render3d/frame.ts'
import type { WaystoneView } from '../../ui/waystone-view.ts'
import { tilesOf, type Game } from '../context.ts'

// How long the flash of someone going from or arriving at a waystone lasts (ms), and how long past the end of a warp
// this page waits to hear of it before letting the player move again anyway.
const WARP_FLASH_MS = 900
const WARP_GRACE_MS = 2000

// Which way something is (tiles across and down) as a compass point.
function compassWay(dx: number, dy: number): string {
  if (dx === 0 && dy === 0) return ''
  const points = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE']
  return points[(Math.round(Math.atan2(-dy, dx) / (Math.PI / 4)) + 8) % 8]
}

// Travelling by waystone: the players travelling (page time: when the stone started charging, and when they go), the
// flashes where they went and where they arrived, and this player held still from picking where to go until they get
// there.
export class Travel {
  private readonly warps = new Map<number, { from: { x: number; y: number }; to: { x: number; y: number }; at: number; until: number }>()
  private readonly flashes: Array<{ x: number; y: number; at: number; arriving: boolean; salt: number; stone: { x: number; y: number } }> = []
  // Until when (page time) this player is held still: from picking a waystone to go to until the server says they
  // have arrived (or it was called off, or turned down). The warp command asked for, and to which waystone.
  private heldUntil = 0
  private warpSeq: number | undefined
  private warpTo: number | undefined

  constructor(private readonly game: Game) {}

  // Asks to go from one waystone to another (held still at once, so what the server plays matches), unless already
  // going.
  go(from: number, to: number): void {
    if (this.travelling()) return
    const seq = this.game.send({ k: 'warp', id: from, to })
    if (seq === undefined) return
    this.warpSeq = seq
    this.warpTo = to
    this.heldUntil = performance.now() + WARP_TICKS * TICK_MS + WARP_GRACE_MS
  }

  // Whether this player is held still, travelling.
  holds(now: number): boolean {
    return now < this.heldUntil
  }

  // A player starting to travel by waystone: the stone charging (and this player held still, if it is them).
  started({ id, from, to, ticks }: { id: number; from: { x: number; y: number }; to: { x: number; y: number }; ticks: number }): void {
    const now = performance.now()
    this.warps.set(id, { from, to, at: now, until: now + ticks * TICK_MS })
    const mine = id === this.game.mirror.playerId
    if (mine) this.heldUntil = now + ticks * TICK_MS + WARP_GRACE_MS
    this.game.sounds.play('warp/charge', mine ? undefined : { x: from.x + 0.5, y: from.y + 0.5, other: true })
  }

  // And the end of it: the flash where they went and where they arrived (in front of the stone, unless that was
  // blocked), or, called off, nothing.
  ended(id: number, arrived: boolean): void {
    const { hud, sounds } = this.game
    const warp = this.warps.get(id)
    this.warps.delete(id)
    const mine = id === this.game.mirror.playerId
    if (mine) {
      this.heldUntil = 0
      this.warpTo = undefined
    }
    if (!warp) return
    if (!arrived) {
      if (mine) hud.toast('The waystone lost its hold on you.', 'error')
      return
    }
    const now = performance.now()
    const there = mine ? this.game.local.position : this.game.remotes.positionOf(id, this.game.remoteTick)
    const leftAt = there ? tilesOf(there) : { x: warp.from.x + 0.5, y: warp.from.y + 1.5 }
    const arrivedAt = { x: warp.to.x + 0.5, y: warp.to.y + 1.5 }
    this.flashes.push({ ...leftAt, at: now, arriving: false, salt: id, stone: warp.from })
    this.flashes.push({ ...arrivedAt, at: now, arriving: true, salt: id + 1, stone: warp.to })
    if (mine) {
      this.game.open.close()
      sounds.play('warp/arrive')
    } else {
      sounds.play('warp/arrive', { ...leftAt, other: true })
      sounds.play('warp/arrive', { ...arrivedAt, other: true })
    }
  }

  // One of this page's commands answered: a warp turned down leaves the player free to move again.
  answered(result: CommandResult): void {
    if (result.seq !== this.warpSeq) return
    this.warpSeq = undefined
    if (result.ok) return
    this.heldUntil = 0
    this.warpTo = undefined
  }

  // A waystone's panel: its name, and every other waystone, how far and which way.
  panel(stone: WaystoneEntity): WaystoneView {
    return {
      id: stone.id,
      name: stone.name ?? '',
      destinations: this.game.session.waystones
        .filter((other) => other.id !== stone.id)
        .map((other) => ({
          id: other.id,
          title: waystoneTitle(other),
          distance: Math.round(Math.hypot(other.x - stone.x, other.y - stone.y)),
          direction: compassWay(other.x - stone.x, other.y - stone.y),
        })),
      travelling: this.travelling(),
      ...(this.warpTo !== undefined ? { travellingTo: this.warpTo } : {}),
    }
  }

  // Each player travelling by waystone, and how far through the charge (this player at x, y, in tiles; the others as
  // drawn at `remoteTick`); a warp never heard to end is forgotten.
  views(now: number, playerX: number, playerY: number, remoteTick: number): WarpView[] {
    const playerId = this.game.mirror.playerId
    const shown: WarpView[] = []
    for (const [id, warp] of this.warps) {
      if (now > warp.until + WARP_GRACE_MS) {
        this.warps.delete(id)
        continue
      }
      const remote = id === playerId ? undefined : this.game.remotes.positionOf(id, remoteTick)
      const player = id === playerId ? { x: playerX, y: playerY } : remote ? tilesOf(remote) : undefined
      shown.push({ x: warp.from.x, y: warp.from.y, t: Math.min(1, Math.max(0, (now - warp.at) / (warp.until - warp.at))), ...(player ? { player } : {}) })
    }
    return shown
  }

  // The flashes where players went from and arrived at, forgetting those that are over.
  flashViews(now: number): WarpFlashView[] {
    const flashes = this.flashes
    for (let i = flashes.length - 1; i >= 0; i--) if (now - flashes[i].at > WARP_FLASH_MS) flashes.splice(i, 1)
    return flashes.map((flash) => ({
      x: flash.x,
      y: flash.y,
      age: (now - flash.at) / WARP_FLASH_MS,
      arriving: flash.arriving,
      salt: flash.salt,
      stone: flash.stone,
    }))
  }

  // Whether this player is travelling, or has asked to.
  private travelling(): boolean {
    return this.warps.has(this.game.mirror.playerId) || performance.now() < this.heldUntil
  }
}
