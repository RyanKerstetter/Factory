import { BUGS, floorDiv, Rng, SUB, tileMiddle, type BugDef, type BugInfo, type ItemId } from '@factory/shared'
import type { Dropped } from '../combat/drops.ts'
import { CreatureSet, type Creature } from './creatures.ts'

// The bugs that come out of broken grass and sand (see bugs.ts in the shared code): each crawls about near where it was found, a short way at
// a time, keeping to ground it can crawl on (not water, not anything solid), until it is caught with a bug net or its
// time is up (BUGS.lifetime), when it is gone. Nothing hurts them: only a bug net touches them (they are `catchOnly`).
// They are not saved: a world loaded has none.

export type Bug = Creature & {
  kind: BugDef
  // The tick it goes away at.
  until: number
  // Where it is crawling to (units), and until when it waits there before crawling on.
  toX: number
  toY: number
  restUntil: number
}

// What the bugs need from the room on a tick: whether a tile is somewhere a bug cannot crawl (water, something solid).
export type BugContext = { tick: number; blocked: (x: number, y: number) => boolean }

// How far a bug crawls at a time (units), and how long it rests between (ticks, at most).
const WANDER = Math.round(SUB * 1.2)
const REST_MOST = 45

export class Bugs extends CreatureSet<Bug> {
  readonly catchOnly = true
  private readonly rng: Rng

  constructor(seed: number) {
    super()
    this.rng = new Rng((seed ^ 0xb06) >>> 0)
  }

  // A bug of a kind, at a point (units), from now until BUGS.lifetime has passed.
  spawn(kind: BugDef, x: number, y: number, tick: number): Bug {
    const half = (kind.size * SUB) / 2
    return this.add({
      id: this.nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      stunnedUntil: 0,
      def: { halfSize: Math.max(8, Math.round(half)), armor: 0, size: kind.size, unclump: 0 },
      kind,
      until: tick + BUGS.lifetime,
      toX: x,
      toY: y,
      restUntil: tick,
    })
  }

  // What breaking something on a tile turns up, if anything (`where`: which of BUGS.turnsUp).
  turnUp(where: string | undefined, x: number, y: number, tick: number): void {
    const found = BUGS.turnsUp.get(where ?? '')?.find(({ chance }) => this.rng.next() < chance)
    if (!found) return
    const middle = tileMiddle(x, y)
    this.spawn(BUGS.bugs.get(found.bug)!, middle.x, middle.y, tick)
  }

  // Nothing hurts a bug: only a bug net catches it (see `capture`).
  damage(): Dropped | undefined {
    return undefined
  }

  // A bug caught: gone from the world, its item to the one who caught it.
  capture(id: number): ItemId | undefined {
    const bug = this.all.get(id)
    if (!bug) return undefined
    this.remove(id)
    return bug.kind.item
  }

  info(bug: Bug): BugInfo {
    return { id: bug.id, kind: bug.kind.key }
  }

  step(context: BugContext): void {
    this.tickNow = context.tick
    for (const bug of this.list()) {
      if (context.tick >= bug.until) {
        this.remove(bug.id)
        continue
      }
      const dx = bug.toX - bug.x
      const dy = bug.toY - bug.y
      const distance = Math.hypot(dx, dy)
      if (distance <= bug.kind.speed) {
        bug.x = bug.toX
        bug.y = bug.toY
        if (context.tick < bug.restUntil) continue
        // Somewhere new near it to crawl to, if it is somewhere it can crawl (else it stays a while longer).
        const angle = this.rng.next() * Math.PI * 2
        const far = WANDER * (0.3 + 0.7 * this.rng.next())
        const toX = Math.round(bug.x + Math.cos(angle) * far)
        const toY = Math.round(bug.y + Math.sin(angle) * far)
        if (!context.blocked(floorDiv(toX, SUB), floorDiv(toY, SUB))) {
          bug.toX = toX
          bug.toY = toY
        }
        bug.restUntil = context.tick + this.rng.nextInt(REST_MOST)
        continue
      }
      const x = Math.round(bug.x + (dx / distance) * bug.kind.speed)
      const y = Math.round(bug.y + (dy / distance) * bug.kind.speed)
      // Something in the way since (put down there): it stops where it is.
      if (context.blocked(floorDiv(x, SUB), floorDiv(y, SUB))) {
        bug.toX = bug.x
        bug.toY = bug.y
        continue
      }
      bug.x = x
      bug.y = y
    }
  }
}
