import { BOOM_MOST, getItem, SUB, type SailPart } from '@factory/shared'
import type { SailsView } from '../../render3d/frame.ts'
import { sailHandle } from '../../render3d/models/boats.ts'
import type { Game } from '../context.ts'
import type { BoatViews } from './boat-views.ts'

// Working a sailboat by hand, from anywhere on it: the right button pressed on its tiller, its boom or the halyard on its
// mast, and dragged, moves that part as the mouse moves it, and it stays where it is let go (see `setSail` in the shared
// sailing.ts). Meanwhile the player walks about and does all else as ever. Over a part, the mouse shows a hand.

type Point = { x: number; y: number }
type Hold = { part: SailPart; boat: number; value: number; at: Point; sent: number; sentAt: number }

// How near the mouse has to be to a part to take it (tiles, as the ground is drawn).
const NEAR = 0.3
// How far a part has to be moved to be sent (in its own measure: see SailPart), and how often at most (ms).
const STEP = 0.01
const EVERY = 80
const SETTLES = 800
const RANGE: Readonly<Record<SailPart, readonly [number, number]>> = { tiller: [-1, 1], boom: [-BOOM_MOST, BOOM_MOST], halyard: [0, 1] }

export class Rigging {
  private held: Hold | undefined
  // When the last one was let go (ms).
  private letGoAt = 0

  constructor(
    private readonly game: Game,
    private readonly boats: BoatViews,
  ) {}

  // The right button down: takes the part under the mouse, if there is one. Gives whether it did.
  press(): boolean {
    const over = this.under()
    const { pointer } = this.game
    if (!over || !pointer.at) return false
    this.held = { ...over, at: pointer.at, sent: over.value, sentAt: 0 }
    this.show()
    return true
  }

  // The mouse moved: the part held goes with it. Gives whether one is held.
  move(): boolean {
    const { held } = this
    const { pointer } = this.game
    const sails = held && this.boats.sails(held.boat)
    if (!held || !pointer.at) return held !== undefined
    if (!sails || this.game.local.aboard?.boat !== held.boat) {
      this.release()
      return true
    }
    // How far that moved it: as far as takes the part's own handle along as the mouse went.
    const from = this.handleAt(held.boat, held.part, held.value, sails)
    const to = this.handleAt(held.boat, held.part, held.value + 0.05, sails)
    if (from && to) {
      const along = { x: (to.x - from.x) / 0.05, y: (to.y - from.y) / 0.05 }
      const moved = ((pointer.at.x - held.at.x) * along.x + (pointer.at.y - held.at.y) * along.y) / Math.max(1, along.x ** 2 + along.y ** 2)
      let [least, most] = RANGE[held.part]
      // With the sail up, the wind has the boom out on one side: it is let out and hauled in on that one.
      const side = Math.sign(sails.boom)
      if (held.part === 'boom' && sails.set > 0 && side !== 0) [least, most] = side > 0 ? [0, most] : [least, 0]
      held.value = Math.max(least, Math.min(most, held.value + moved))
    }
    held.at = pointer.at
    this.show()
    return true
  }

  // The right button let go (anywhere), or the page losing the focus: what was held stays as it is.
  release(): void {
    if (!this.held) return
    this.send(this.held)
    this.held = undefined
    this.letGoAt = performance.now()
  }

  // A frame: what the hand has moved is sent, and the mouse shows what it is over.
  frame(): void {
    const { held } = this
    const now = performance.now()
    if (held && now - held.sentAt >= EVERY) this.send(held)
    // A tiller let go is drawn where it was left until the server has it there.
    const { steered } = this.boats
    if (!held && steered) {
      const rudder = this.game.boatTracks.sailingAt(steered.boat, this.game.remoteTick)?.rudder ?? steered.rudder
      if (now - this.letGoAt > SETTLES || Math.abs(rudder - steered.rudder) < 0.02) this.boats.steered = undefined
    }
    this.game.view.canvas.style.cursor = held ? 'grabbing' : this.under() ? 'grab' : ''
  }

  private show(): void {
    const { held } = this
    this.boats.steered = held?.part === 'tiller' ? { boat: held.boat, rudder: held.value } : undefined
  }

  private send(held: Hold): void {
    if (Math.abs(held.value - held.sent) < STEP && !(held.sent !== held.value && this.atEnd(held))) return
    held.sent = held.value
    held.sentAt = performance.now()
    this.game.send({ k: 'sail', boat: held.boat, part: held.part, to: Math.round(held.value * 1000) })
  }

  private atEnd({ part, value }: Hold): boolean {
    return RANGE[part].includes(value)
  }

  // The part under the mouse on the sailboat the player is aboard, and how it is now. None with a rope in hand (it goes
  // on the boat's post).
  private under(): { part: SailPart; boat: number; value: number } | undefined {
    const { local, open, pause, pointer, selection, view } = this.game
    const boat = local.aboard?.boat
    if (boat === undefined || !pointer.at || pause.isOpen || open.anything) return undefined
    const sails = this.boats.sails(boat)
    if (!sails) return undefined
    const item = this.game.predictedInventory().slots[selection.slot]
    if (item && item.count > 0 && getItem(item.item).key === 'rope') return undefined
    const tile = view.project({ x: 1, y: 0 }, 0).x - view.project({ x: 0, y: 0 }, 0).x
    const values: Record<SailPart, number> = { tiller: sails.rudder, boom: sails.boom, halyard: sails.set }
    let best: { part: SailPart; boat: number; value: number } | undefined
    let nearest = NEAR * tile
    for (const part of ['tiller', 'boom', 'halyard'] as const) {
      const [from, to] = sailHandle(part, values[part]).line.map((point) => this.onScreen(boat, point, sails))
      if (!from || !to) continue
      const away = distanceTo(pointer.at, from, to)
      if (away >= nearest) continue
      nearest = away
      best = { part, boat, value: values[part] }
    }
    return best
  }

  // Where the point a part is moved by would be on the screen, with it set to `value`.
  private handleAt(boat: number, part: SailPart, value: number, sails: SailsView): Point | undefined {
    return this.onScreen(boat, sailHandle(part, value).grip, sails)
  }

  // A point on a boat (tiles: towards its bow, up, to its right), leaning as it does, on the screen.
  private onScreen(boat: number, [along, up, right]: readonly [number, number, number], { lean }: SailsView): Point | undefined {
    const { boatTracks, remoteTick, view } = this.game
    const pose = boatTracks.poseAt(boat, remoteTick)
    if (!pose) return undefined
    const height = up * Math.cos(lean) - right * Math.sin(lean)
    const aside = right * Math.cos(lean) + up * Math.sin(lean)
    const cos = Math.cos(pose.angle)
    const sin = Math.sin(pose.angle)
    return view.project({ x: pose.x / SUB + along * cos - aside * sin, y: pose.y / SUB + along * sin + aside * cos }, height)
  }
}

// How far a point is from a line between two others.
function distanceTo(at: Point, from: Point, to: Point): number {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const t = Math.max(0, Math.min(1, ((at.x - from.x) * dx + (at.y - from.y) * dy) / Math.max(1e-6, dx * dx + dy * dy)))
  return Math.hypot(at.x - from.x - dx * t, at.y - from.y - dy * t)
}
