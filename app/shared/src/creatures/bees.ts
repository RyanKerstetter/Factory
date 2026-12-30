import beesData from '../../../../data/creatures/bees.json' with { type: 'json' }
import { failIn, fieldsOf, onlyFields, secondsField, wholeField } from '../core/data-check.ts'
import type { ItemId } from '../core/item-id.ts'
import { itemId } from '../items/items.ts'

// The bees, from data/creatures/bees.json (the bees themselves, how hard they sting and how fast they fly, are bee.json
// and queen-bee.json in data/creatures/mobs). Each beehive, and each bee box a player makes, keeps a colony: a queen and
// its worker bees (see HiveEntity and BeeBoxEntity, and the room's bees.ts for what they do):
// - `workers`: how many worker bees a wild hive has; `boxWorkers`: how many fit in a bee box.
// - Foraging: every `forageEverySeconds` a worker sets out for a sunflower within `forageRadius` tiles of its hive (with
//   none there, none sets out), gathers at it for `gatherSeconds`, and flies home with it.
// - A wild hive sends one at a time, and leaves the flower: its honey goes up by one, to at most `honeyMost`. Each punch
//   at it knocks one out as a honeycomb (cooked in a barrel, it is honey: see data/recipes/barrel.json).
// - A bee box is run through its slots (BEE_BOX): the queen and the workers put in it, and the honeycomb it makes. Each
//   of its workers sets out that often, and uses its flower up. With a queen in it and room for another worker, each
//   flower makes a worker; otherwise a honeycomb (see `boxMakes` in bee-box.ts).
// - A queen without a home (hers destroyed, or every worker of hers killed) looks for the nearest hive with no queen in
//   it within `searchRadius` tiles, and moves in, her workers after her.
// - Anger: each hit or punch at a hive brings `comeOut` more of its workers out after whoever did it (those already out
//   go for them too); a hive destroyed, all of them.
// - Smoke: angry bees within `smokeRadius` tiles (across or diagonally) of a fire cooking leaves calm down, and a hive
//   with such a fire that near it is not angered at all (none come out, whatever is done to it).
// Everything a colony does goes on only where something is going on, as for the animals (near a player, or where a
// player has built: a bee box keeps working while its keeper is away).
export type BeeData = {
  workers: number
  boxWorkers: number
  // Tiles.
  forageRadius: number
  // Ticks.
  forageEvery: number
  gather: number
  honeyMost: number
  // Tiles.
  searchRadius: number
  smokeRadius: number
  comeOut: number
}

export const BEES: Readonly<BeeData> = parseBees(beesData)

// A bee box's slots: its queen, its workers (all of them, those out at the flowers too), and the honeycomb they make.
export const BEE_BOX = { queen: 0, workers: 1, honeycomb: 2 } as const
export const BEE_BOX_SLOTS = 3
export const QUEEN_BEE: ItemId = itemId('queen-bee')
export const WORKER_BEE: ItemId = itemId('bee')
export const HONEYCOMB: ItemId = itemId('honeycomb')

// Which of a bee box's slots an item goes in by hand, and how many of it (none for anything but a bee: the honeycomb
// only comes out).
export function beeBoxSlotFor(item: ItemId): { slots: readonly number[]; limit: number } | undefined {
  if (item === QUEEN_BEE) return { slots: [BEE_BOX.queen], limit: 1 }
  if (item === WORKER_BEE) return { slots: [BEE_BOX.workers], limit: BEES.boxWorkers }
  return undefined
}

function parseBees(data: unknown): BeeData {
  const fail = failIn('data/creatures/bees.json')
  const raw = fieldsOf(data, 'it', fail)
  onlyFields(raw, ['workers', 'boxWorkers', 'forageRadius', 'forageEverySeconds', 'gatherSeconds', 'honeyMost', 'searchRadius', 'smokeRadius', 'comeOut'], fail)
  const bees = {
    workers: wholeField(raw, 'workers', fail, 1),
    boxWorkers: wholeField(raw, 'boxWorkers', fail, 1),
    forageRadius: wholeField(raw, 'forageRadius', fail, 1),
    forageEvery: secondsField(raw, 'forageEverySeconds', fail),
    gather: secondsField(raw, 'gatherSeconds', fail),
    honeyMost: wholeField(raw, 'honeyMost', fail, 1),
    searchRadius: wholeField(raw, 'searchRadius', fail, 1),
    smokeRadius: wholeField(raw, 'smokeRadius', fail, 1),
    comeOut: wholeField(raw, 'comeOut', fail, 1),
  }
  return bees
}
