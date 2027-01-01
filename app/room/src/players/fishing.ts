import {
  baitOf,
  biteTicks,
  FISHING,
  fishingWaterAt,
  pickFish,
  Rng,
  rodOf,
  stepFight,
  takeFromSlot,
  tileOfUnits,
  waterAhead,
  wetAt,
  type Fight,
  type FishDef,
  type FishingWater,
  type Inventory,
  type ItemId,
  type PlayerPosition,
  type Refusal,
  type RodDef,
  type Terrain,
} from '@factory/shared'

// Fishing (see app/shared/src/player/fishing.ts for how it plays, and data/world/fishing.json for its numbers), run
// here alone: each player's line, from the cast to the fish landed or the line snapped or reeled in. The player is
// rooted while fishing (see the room's movement step), and pulls by holding the mouse button (the `reel` command, sent
// as it changes: the side pulled to, or let go). Everyone near is sent each line (the state message's `fishing`).

// A player's line out: the rod and the slot it is in, the bait it was cast with (how good, and the item: given back if
// the line is reeled in before a fish bites), the water it landed in, where the bobber is (units) and the way it was
// cast (radians), when a fish bites, and once one has, the fish and the fight (where it is, and the line's tension);
// the pull, while the player is pulling (its side: see `pullDirection`); and whether the bobber is being reeled back in
// (clicked with no fish on: see `cast`).
export type FishingLine = {
  rod: RodDef
  slot: number
  bait: number
  baitItem: ItemId
  water: FishingWater
  x: number
  y: number
  angle: number
  biteAt: number
  fish?: FishDef
  fight?: Fight
  pull?: number
  reeling?: boolean
}

// A player as fishing sees them.
export type Angler = { id: number; position: PlayerPosition; inventory: Inventory; fishing?: FishingLine }

// How a line out came to an end on a tick: the fish landed (its item, to the player), the line snapped, or the bobber
// reeled back in with nothing on it (its bait, to the player).
export type FishingEnd<A extends Angler = Angler> =
  { angler: A; outcome: 'caught'; item: ItemId } | { angler: A; outcome: 'snapped' } | { angler: A; outcome: 'reeled'; item: ItemId }

export class Fishing {
  private readonly rng: Rng

  constructor(seed: number) {
    this.rng = new Rng((seed ^ 0xf15a) >>> 0)
  }

  // A click with a rod (in slot `slot`, aimed at a point, units): with a line out and no fish on it, the bobber is reeled
  // all the way back in (see `step`; with a fish on, the line is let go: the page pulls with a press instead); else the
  // line is cast, the rod's cast distance toward the point, into the water there, from near enough the water
  // (`shoreReach`), with the best bait the player carries (used up). (`covered`: whether a tile of water has a pier over
  // it.) Gives why not, if it was not.
  cast(
    angler: Angler,
    slot: number,
    aim: PlayerPosition,
    terrain: Terrain,
    tick: number,
    covered: (x: number, y: number) => boolean = () => false,
  ): Refusal | undefined {
    if (angler.fishing) {
      if (angler.fishing.fight) this.stop(angler)
      else angler.fishing.reeling = true
      return undefined
    }
    const held = angler.inventory.slots[slot]
    const rod = held && held.count > 0 ? rodOf(held.item) : undefined
    if (!rod) return 'noRod'
    let baitSlot = -1
    let bait = 0
    let baitItem: ItemId | undefined
    angler.inventory.slots.forEach((candidate, i) => {
      const level = candidate.count > 0 ? baitOf(candidate.item) : undefined
      if (level !== undefined && level > bait) {
        bait = level
        baitSlot = i
        baitItem = candidate.item
      }
    })
    if (baitSlot < 0 || baitItem === undefined) return 'noBait'
    const { x: px, y: py } = angler.position
    const angle = aim.x === px && aim.y === py ? 0 : Math.atan2(aim.y - py, aim.x - px)
    const x = Math.round(px + Math.cos(angle) * rod.castDistance)
    const y = Math.round(py + Math.sin(angle) * rod.castDistance)
    const water = wetAt(terrain, x, y) > 0 ? fishingWaterAt(terrain, tileOfUnits(x), tileOfUnits(y)) : undefined
    if (!water || covered(tileOfUnits(x), tileOfUnits(y))) return 'castOnLand'
    if (!waterAhead(terrain, angler.position, angle, FISHING.shoreReach)) return 'castFar'
    takeFromSlot(angler.inventory, baitSlot, 1)
    angler.fishing = { rod, slot, bait, baitItem, water, x, y, angle, biteAt: tick + biteTicks(bait, this.rng.next()) }
    return undefined
  }

  // The mouse held with a fish on the line (`side`: which way it pulls: see `pullDirection`), or let go (none). With
  // no line out it does nothing (a release can come just after the line has ended).
  reel(angler: Angler, side: number | undefined): void {
    const line = angler.fishing
    if (!line) return
    if (side === undefined) delete line.pull
    else line.pull = side
  }

  // The line reeled in, or let go: no more fishing (what was on it is gone).
  stop(angler: Angler): void {
    angler.fishing = undefined
  }

  // A tick of every line out: one whose rod has left its slot is let go; a bobber being reeled in comes the rod's
  // `reel` nearer the player, and the line is gone once it is within `landReach` of them (its bait back to them); a
  // fish bites when it is time (not on one being reeled in); and a fish on the line is fought (see `stepFight`), landed
  // or lost. Gives how the lines that came to an end with a fish on them did.
  step<A extends Angler>(anglers: readonly A[], terrain: Terrain, tick: number): Array<FishingEnd<A>> {
    const ends: Array<FishingEnd<A>> = []
    for (const angler of anglers) {
      const line = angler.fishing
      if (!line) continue
      const held = angler.inventory.slots[line.slot]
      if (!held || held.count === 0 || held.item !== line.rod.item) {
        this.stop(angler)
        continue
      }
      if (line.reeling) {
        const { x, y } = angler.position
        const away = Math.hypot(line.x - x, line.y - y)
        if (away - line.rod.reel <= FISHING.landReach) {
          this.stop(angler)
          ends.push({ angler, outcome: 'reeled', item: line.baitItem })
        } else {
          line.x -= ((line.x - x) / away) * line.rod.reel
          line.y -= ((line.y - y) / away) * line.rod.reel
        }
        continue
      }
      if (!line.fish || !line.fight) {
        if (tick < line.biteAt) continue
        line.fish = pickFish(line.water, line.bait, this.rng.next())
        line.fight = { x: line.x, y: line.y, vx: 0, vy: 0, tension: 0, angle: line.angle, nextBurstAt: tick }
        continue
      }
      const { fight } = line
      const water = (x: number, y: number): boolean => wetAt(terrain, x, y) > 0
      const outcome = stepFight(fight, line.fish, line.rod, angler.position, line.pull, tick, water, () => this.rng.next())
      if (outcome === 'on') continue
      this.stop(angler)
      ends.push(outcome === 'landed' ? { angler, outcome: 'caught', item: line.fish.item } : { angler, outcome: 'snapped' })
    }
    return ends
  }

  // Each line out among the players, for the state message: [the player's ID, where the bobber or the fish is (units),
  // the line's tension (thousandths of what snaps it), whether a fish is on it (1) or not (0), the side it is being
  // pulled to (thousandths) or null while it is not, and the way the fish is running (thousandths of a radian) or null
  // while it is not].
  lines(anglers: readonly Angler[], tick: number): Array<[number, number, number, number, number, number | null, number | null]> {
    const lines: Array<[number, number, number, number, number, number | null, number | null]> = []
    for (const angler of anglers) {
      const line = angler.fishing
      if (!line) continue
      const at = line.fight ?? line
      const tension = line.fight ? Math.min(1000, Math.round((line.fight.tension / line.rod.snap) * 1000)) : 0
      const run = line.fight?.burst && tick < line.fight.burst.until ? Math.round(Math.atan2(line.fight.burst.fy, line.fight.burst.fx) * 1000) : null
      lines.push([
        angler.id,
        Math.round(at.x),
        Math.round(at.y),
        tension,
        line.fight ? 1 : 0,
        line.pull === undefined ? null : Math.round(line.pull * 1000),
        run,
      ])
    }
    return lines
  }
}
