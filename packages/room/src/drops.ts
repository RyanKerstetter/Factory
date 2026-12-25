import { DROP_THROW, dropToState, moveBox, hashInts, itemId, SUB, type IsSolid, type ItemId, type WorldEvent, type ItemData } from '@factory/shared'

// What lands on the ground: what is knocked loose, what something killed drops, what a player throws down, a rope let
// go of. Each item's spot is picked here, on the server alone, and goes in its world event (`dropAdd`), so every copy
// puts it in the same place.

// What a hit drops: by item key and count, `stack` for a pile that lands as one (what was in a broken box, and what it
// carries, if anything: see item-data.ts), or `bound` to a player (by ID), the only one who can pick it up (what the
// frost lich leaves each who fought it).
export type Dropped = Array<[string, number] | [string, number, 'stack'] | [string, number, 'stack', ItemData] | [string, number, 'bound', number]>

// How what lands on the ground is placed: the IDs it takes, what it cannot be thrown through, and how one is bound to a
// player (the only one who can pick it up: see `Dropped`).
export type DropPlacing = { nextId: () => number; solid: IsSolid; bind?: (drop: number, player: number) => void }

// What dropping things needs from the tick: the seed and the tick each spot is rolled from, where its world events go,
// and how what lands is placed. (A command's context is one.)
export type DropContext = {
  seed: number
  tick: number
  emit: (event: WorldEvent) => void
  drops: DropPlacing
}

// How far an item on the ground reaches from its middle, for what it cannot pass through as it is thrown or scattered.
const DROP_HALF = Math.round(SUB / 8)

// How far from the middle of a plant's tile what it drops lands, in tiles.
const SCATTER_NEAR = 0.45
const SCATTER_FAR = 1.05
// How many spots are tried for each item before it is left where the last one fell, solid or not.
const SCATTER_TRIES = 8

// Drops `count` of an item (carrying `data`, or plain) round a point (in units), one item to a spot (or, with `stack`,
// all of them on one), each spot picked by a hash of the seed, `salt` (what dropped it), the tick and the item's number,
// at a random angle and distance, and clear of anything solid where it can be. Every copy gets the spots in the drop's
// world event, so only the server picks them. Gives how many were dropped.
export function scatterAt(
  context: Pick<DropContext, 'seed' | 'tick' | 'emit'>,
  drops: DropPlacing,
  middle: { x: number; y: number },
  salt: number,
  item: ItemId,
  count: number,
  stack = false,
  boundTo?: number,
  data?: ItemData,
): number {
  const spots = stack ? 1 : count
  for (let n = 0; n < spots; n++) {
    let x = middle.x
    let y = middle.y
    for (let attempt = 0; attempt < SCATTER_TRIES; attempt++) {
      const roll = (r: number): number => hashInts(context.seed, salt, context.tick, item, n, attempt, r) / 0x1_0000_0000
      const angle = roll(1) * Math.PI * 2
      const distance = (SCATTER_NEAR + roll(2) * (SCATTER_FAR - SCATTER_NEAR)) * SUB
      const aimX = Math.round(middle.x + Math.cos(angle) * distance)
      const aimY = Math.round(middle.y + Math.sin(angle) * distance)
      // It travels out from the middle, and stops against anything solid on the way (a fence, a wall): it never ends
      // up on the far side of one. A spot it gets all the way to is taken; else, after the last try, where it stopped.
      const reached = moveBox(middle, aimX - middle.x, aimY - middle.y, DROP_HALF, drops.solid)
      x = reached.x
      y = reached.y
      if (x === aimX && y === aimY) break
    }
    const id = drops.nextId()
    if (boundTo !== undefined) drops.bind?.(id, boundTo)
    context.emit({ t: 'dropAdd', drop: dropToState({ id, item, count: stack ? count : 1, x, y, born: context.tick, ...(data ? { data } : {}) }) })
  }
  return count
}

// Puts what something dropped on the ground round `middle`, for whoever walks over it to pick up. Gives how many.
export function giveDrops(context: DropContext, middle: { x: number; y: number }, salt: number, drops: Dropped): number {
  let moved = 0
  for (const [key, count, how, to] of drops) {
    if (count <= 0) continue
    const bound = how === 'bound' ? (to as number) : undefined
    const data = how === 'stack' ? (to as ItemData | undefined) : undefined
    moved += scatterAt(context, context.drops, middle, salt, itemId(key), count, how === 'stack', bound, data)
  }
  return moved
}

// Where something a player drops lands: DROP_THROW tiles off towards the point they aimed at, or nearer where that is
// solid, or at their feet.
export function dropSpot(from: { x: number; y: number }, towards: { x: number; y: number }, solid: IsSolid): { x: number; y: number } {
  const dx = towards.x - from.x
  const dy = towards.y - from.y
  const length = Math.hypot(dx, dy) || 1
  // Thrown out, it stops against the first thing solid on the way (never over a fence or through a wall).
  return moveBox(from, Math.round((dx / length) * DROP_THROW * SUB), Math.round((dy / length) * DROP_THROW * SUB), DROP_HALF, solid)
}
