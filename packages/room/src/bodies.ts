import { pushApart, SUB, floorDiv, type PlayerPosition } from '@factory/shared'

// Bodies blocking each other: every player, animal and monster takes up a round space (its `half` from its middle, in
// units), and none can stand on another. Once everything has moved on a tick, any two that overlap are pushed apart
// (see `pushApart`: the lighter one more), SEPARATE_PASSES times over, so a crowd (skeletons closing in, a herd of deer
// in a corner) settles out instead of piling up. Each body moves itself, so it is kept out of whatever it cannot walk
// into (a wall, a fence); one that cannot move at all (a boss) is `fixed`, and the other takes the whole push.
export type Body = {
  x: number
  y: number
  half: number
  mass: number
  fixed?: boolean
  // Moves the body by dx, dy (units) as far as it can go, and gives where it ends up.
  move: (dx: number, dy: number) => PlayerPosition
}

export const SEPARATE_PASSES = 3
// How heavy a body that never moves counts as.
const FIXED_MASS = 1_000_000

export function separateBodies(bodies: readonly Body[]): void {
  if (bodies.length < 2) return
  // Bodies by the square of the grid they stand in, so each is only checked against those in the squares round it (made
  // again each pass, as they move). A square is at least as wide as the two biggest bodies reach together, so any two
  // that overlap are in squares side by side.
  let biggest = 0
  for (const body of bodies) biggest = Math.max(biggest, body.half)
  const size = Math.max(SUB, 2 * biggest)
  // The squares by column, and in each column by row (each a small whole number, which a Map finds quickest).
  const columns = new Map<number, Map<number, number[]>>()
  const around: Array<Map<number, number[]> | undefined> = [undefined, undefined, undefined]
  for (let pass = 0; pass < SEPARATE_PASSES; pass++) {
    columns.clear()
    for (let i = 0; i < bodies.length; i++) {
      const cx = floorDiv(bodies[i].x, size)
      const cy = floorDiv(bodies[i].y, size)
      let column = columns.get(cx)
      if (!column) columns.set(cx, (column = new Map()))
      const list = column.get(cy)
      if (list) list.push(i)
      else column.set(cy, [i])
    }
    let moved = false
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]
      const cx = floorDiv(a.x, size)
      const cy = floorDiv(a.y, size)
      for (let dx = -1; dx <= 1; dx++) around[dx + 1] = columns.get(cx + dx)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const near = around[dx + 1]?.get(cy + dy)
          if (!near) continue
          for (const j of near) {
            if (j <= i) continue
            const b = bodies[j]
            if (a.fixed && b.fixed) continue
            const push = pushApart(a, a.half, a.fixed ? FIXED_MASS : a.mass, b, b.half, b.fixed ? FIXED_MASS : b.mass)
            if (!push) continue
            moved = true
            if (!a.fixed) Object.assign(a, a.move(push.a.x, push.a.y))
            if (!b.fixed) Object.assign(b, b.move(push.b.x, push.b.y))
          }
        }
      }
    }
    if (!moved) return
  }
}
