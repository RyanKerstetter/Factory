import {
  biomeAt,
  withNumbers,
  CASTING,
  castingStage,
  offeringsOf,
  BUILDINGS,
  cropIsGrown,
  entityToState,
  isInDungeons,
  getCrop,
  getItem,
  DROP_TABLES,
  type DropList,
  dropToState,
  chunkOfTile,
  hashInts,
  hasInventory,
  resourceDamage,
  type Weapon,
  inventoryTotals,
  isWithinReach,
  ITEMS,
  RACK_OUTPUT,
  BRICKS_SLOT,
  toolIn,
  type BuildingKind,
  type Entity,
  type ItemId,
  type Refusal,
  type ToolKind,
  isHammered,
  WEAPONS,
  tileMiddle,
  tileOfUnits,
  isFoggedAt,
  type HiveEntity,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from '../commands/command-context.ts'
import { giveDrops, type Dropped } from './drops.ts'

// Hitting what stands in the world (a plant, a rock, a building): what each hit does to it, and what it drops (see
// drops.ts for where that lands). The `punch` command, the building hammer, and every attack that reaches a tile
// (combat.ts) come here.

// What hitting things drops, and when (what each plant and rock drops is in data/world/drops.json: see DROP_TABLES).
// How many is a hash of the seed and the plant or rock, so the same one always drops the same.
//
// - A tree: a bare-handed punch does not hurt it, but every STICK_EVERY punches knock a stick loose, with a leaf, for
//   as long as it is punched (it never runs out). A knife does the same but strips bark instead of a stick. Only an axe
//   chops it, and when it falls it drops its logs, acorns, leaves and a stick (`felled` in drops.json).
// - A bush: every hit breaks it a little (an axe twice as much); when it is gone it drops its fiber and berries.
// - A rock: only a pickaxe breaks it, a little each hit, and when it is gone it drops stone and flint.
// - Grass: pulled up by hand, it now and then gives a seed (some only in one biome); cut with a knife, it gives straw.
// - Farmland with a grown crop gives the crop's produce and seeds (see crops.json), and stays, empty, unhurt; one
//   with a crop still growing gives the seed back; an empty one is taken down with the building hammer and given back.
// - A drying rack with a dried hide on it gives the hide, and stays, empty, unhurt (as a plot with a grown crop); one
//   with nothing dried on it is like anything else put down.
// - A stack of bricks comes down at a hit, even a punch, and gives back every brick in it, fired or not.
// - An ingot mold put down comes up at a hit, even a punch: empty, as the mold; with a hardened ingot in it, as the ingot
//   (the mold is gone, as when it is taken out with a right click); not while the metal in it is still hardening.
// - Anything else a player put down (fences, gates, the stump, feed troughs) only comes down to the building hammer, and
//   is given back, with whatever was in it.
// - A sapling or berry sprout is dug back up as its acorn or berries, a young cactus as a cactus, a young palm as its
//   coconut (a grown one gives more: see drops.json).
// - A palm tree (by the desert's shore) only comes down to a bronze axe, a little each hit, for palm logs and coconuts.
// - On the meadow and in the desert: clay, a copper rock, a tin rock or a pocket of sand only breaks to a pickaxe, a
//   little each hit; a cactus to anything; a sunflower at a hit. Each gives what drops.json says
//   when it is gone.
// - A beehive: a punch knocks a honeycomb out of it (if it has honey) without hurting it; anything else hurts it, and
//   broken it is gone. Either way its bees are angered (see `onHive`), and broken, its queen leaves.
// - What keeps a camp (a skeletons' statue to a pickaxe, as rock; a goblins' lean-to or a mummies' tomb to the building
//   hammer), a little each hit: broken, it gives what drops.json says, and the camp is gone with it (see the server's
//   monsters.ts).
export const STICK_EVERY = DROP_TABLES.tree.punchesPerBranch

export type Hit = { drops: Dropped } | { refused: Refusal }

// The item that puts a kind of building down (a fence item puts up a fence), by kind.
const PLACED_BY = new Map(ITEMS.flatMap((item) => (item.places ? [[item.places, item.key] as const] : [])))
function itemPlacing(kind: BuildingKind): string | undefined {
  return PLACED_BY.get(kind)
}

// A hit on a plant, a rock or a building with a weapon (see `resourceDamage` in weapons.ts for how much it does).
export function hit(context: CommandContext, target: Entity, tool: ToolKind | undefined, weapon: Weapon): Hit {
  const roll = (salt: number, below: number): number => hashInts(context.seed, target.id, salt) % below
  // A roll that is different on every hit, for what can come of any one hit.
  const rollNow = (salt: number, below: number): number => hashInts(context.seed, target.id, context.tick, salt) % below
  // (Grass and sand may have had a bug in them.)
  const fell = (): void => {
    context.emit({ t: 'remove', id: target.id })
    if (target.kind === 'grass' || target.kind === 'sand') context.turnUp(target.kind, target.x, target.y)
  }
  // Nothing put in a dungeon (its chest, its door) can be broken; what lies loose in the ground there is knocked loose
  // as anywhere, and the sandstone walls between the pyramid's rooms give way to a bronze pickaxe.
  if (isInDungeons(target.x, target.y) && target.kind !== 'loose' && target.kind !== 'sandstone-wall') return { refused: 'dungeon' }
  const damage = resourceDamage(target.kind, weapon, tool)
  // What a list in drops.json comes to for this plant or rock: how many of each by a roll kept for it, any `chance`
  // rolled afresh, and what is only from one biome only if it stood there.
  const from = (list: DropList, salt: number): Dropped =>
    list.flatMap((entry, i): Dropped => {
      if (entry.biome !== undefined && biomeAt(context.terrain, target.x, target.y)?.key !== entry.biome) return []
      if (entry.chance < 100 && rollNow(salt + i * 2 + 1, 100) >= entry.chance) return []
      const count = entry.min + roll(salt + i * 2, entry.max - entry.min + 1)
      return count > 0 ? [[getItem(entry.item).key, count]] : []
    })
  // The hit wears it down by its damage: it stands with what hits it has left, or, with none, is gone, dropping what
  // `broken` gives.
  const wearDown = (broken: () => Dropped): Hit => {
    if (!wearsOut(context, target, damage)) return { drops: [] }
    fell()
    return { drops: broken() }
  }
  switch (target.kind) {
    // A target dummy takes every hit and never breaks (the hit is shown: see Combat's strike).
    case 'dummy':
      return { drops: [] }
    // A clump of mushrooms gives every mushroom on it.
    case 'mushroom':
      fell()
      return { drops: [['mushroom', Math.max(1, target.bulbs)]] }
    case 'hive':
      return hitHive(context, target, damage, weapon)
    // A tree hit with anything but an axe: every STICK_EVERY punches give a stick (or bark), without end. (An axe fells
    // it, by its rule.)
    case 'tree':
      if (damage === 0) {
        const punches = (target.punches + 1) % STICK_EVERY
        context.emit({ t: 'punches', id: target.id, punches })
        if (punches !== 0) return { drops: [] }
        return { drops: tool === 'knife' ? from(DROP_TABLES.tree.branchWithKnife, 160) : from(DROP_TABLES.tree.branch, 140) }
      }
      break
    case 'loose':
      // Knocked loose by any hit.
      fell()
      return { drops: [[getItem(target.item).key, target.count]] }
    case 'grass':
      fell()
      return { drops: tool === 'knife' ? from(DROP_TABLES.grass.cut, 260) : from(DROP_TABLES.grass.pulled, 240) }
    case 'plot': {
      const crop = getCrop(target.crop)
      if (crop) {
        const grown = cropIsGrown(target)
        // A crop still growing is not pulled up bare-handed: it takes a tool.
        if (!grown && !tool) return { refused: 'unripe' }
        const emptied = entityToState(target)
        if (emptied.kind === 'plot') context.emit({ t: 'set', entity: { ...emptied, crop: 0, growth: 0 } })
        const key = (id: ItemId): string => getItem(id).key
        if (!grown) return { drops: [[key(crop.seed), 1]] }
        const produce = crop.produceMin + rollNow(7, crop.produceMax - crop.produceMin + 1)
        const seeds = crop.seedsMin + rollNow(8, crop.seedsMax - crop.seedsMin + 1)
        return {
          drops: [
            [key(crop.produce), produce],
            [key(crop.seed), seeds],
          ],
        }
      }
      return breakStructure(context, target, damage)
    }
    // A floor: the building hammer's first hit lays it as a path instead, and the next takes it up, whatever hits it
    // has (so it never mends back into a floor).
    case 'wood-floor':
    case 'stone-floor':
      if (damage === 0) return { refused: 'needsHammer' }
      if (target.path === 0) {
        context.emit({ t: 'set', entity: withNumbers(target, { path: 1 }) })
        return { drops: [] }
      }
      return breakStructure(context, target, BUILDINGS[target.kind].maxHp)
    // A pier: not from under anyone.
    case 'pier':
      if (damage > 0 && context.stoodOn?.(target.x, target.y)) return { refused: 'pierInUse' }
      return breakStructure(context, target, damage)
    case 'bricks': {
      const { item, count } = target.inv.slots[BRICKS_SLOT]
      fell()
      // Each brick pops out by itself.
      return { drops: count > 0 ? [[getItem(item).key, count]] : [] }
    }
    case 'mold': {
      const { stage, ingot } = castingStage(target)
      if (stage === 'hardening') return { refused: 'hardening' }
      fell()
      return { drops: [[getItem(stage === 'done' ? ingot : CASTING.mold).key, 1, 'stack']] }
    }
    case 'rack': {
      // (Read before it is taken off: the event empties the slot as it is sent.)
      const { item, count } = target.inv.slots[RACK_OUTPUT]
      if (count === 0) return breakStructure(context, target, damage)
      context.emit({ t: 'inv', id: target.id, item, delta: -count })
      return { drops: [[getItem(item).key, count]] }
    }
  }
  // The plants, rocks and camps that only come apart (see `breaks` in buildings.ts): gone at once, or worn down a hit
  // at a time by what wears them down, and anything else turned away (or doing nothing).
  const rule = BUILDINGS[target.kind].breaks
  if (rule) {
    // (Each kind its own rolls.)
    const salt = BUILDINGS[target.kind].code
    const broken = (): Dropped => (rule.drops ? from(rule.drops(DROP_TABLES), salt) : [])
    if (rule.pops) {
      fell()
      return { drops: broken() }
    }
    if (damage === 0) return rule.refuse ? { refused: rule.refuse } : { drops: [] }
    return wearDown(broken)
  }
  // Anything a player put down (see `breakable` in buildings.ts): fences, gates, the stations, chests...
  return BUILDINGS[target.kind].breakable ? breakStructure(context, target, damage) : { refused: 'notPlant' }
}

// A hit on a beehive (see `hit`): a punch for a honeycomb, anything else to break it; its bees are angered either way.
function hitHive(context: CommandContext, target: HiveEntity, damage: number, weapon: Weapon): Hit {
  const by = context.player.id
  if (weapon.key === 'hand') {
    context.onHive?.(target, 'punched', by)
    if (target.honey <= 0) return { drops: [] }
    context.emit({ t: 'set', entity: entityToState({ ...target, honey: target.honey - 1 }) })
    return { drops: [['honeycomb', 1]] }
  }
  const broken = wearsOut(context, target, damage)
  if (broken) context.emit({ t: 'remove', id: target.id })
  context.onHive?.(target, broken ? 'destroyed' : 'hit', by)
  return { drops: [] }
}

// Takes a hit's `damage` off the hits a thing has left. Gives whether that was the last of them (it is still for the
// caller to take away). (Never more hits left than its kind has now: one from before its hits in
// data/buildings/buildings.json were lowered.)
function wearsOut(context: CommandContext, target: Entity, damage: number): boolean {
  const hp = Math.min('hp' in target ? target.hp : 1, BUILDINGS[target.kind].maxHp) - damage
  if (hp > 0) context.emit({ t: 'hp', id: target.id, hp })
  return hp <= 0
}

// A hit on something a player put down: without the building hammer it does nothing; with it it loses `damage`, and
// when it has none left it comes down and gives back the item that put it there and whatever was in it.
function breakStructure(context: CommandContext, target: Entity, damage: number): Hit {
  if (damage === 0) return { refused: 'needsHammer' }
  if (!wearsOut(context, target, damage)) return { drops: [] }
  const drops: Dropped = []
  // The item that put it down, back (not a straw mat's: it comes apart).
  const item = BUILDINGS[target.kind].givesBack ? itemPlacing(target.kind) : undefined
  if (item) drops.push([item, 1])
  if (hasInventory(target)) {
    for (const { item: id, count, data } of inventoryTotals(target.inv))
      drops.push(data ? [getItem(id).key, count, 'stack', data] : [getItem(id).key, count, 'stack'])
  }
  // An altar broken in the middle of a ritual gives back the items it took (the liquids are spilt).
  if (target.kind === 'altar') {
    for (const offering of offeringsOf(target.offerings)) if (offering.item) drops.push([getItem(offering.item).key, offering.count, 'stack'])
  }
  context.emit({ t: 'remove', id: target.id })
  return { drops }
}

// The building hammer as a weapon: as a fist is.
const HAMMER: Weapon = WEAPONS.get('hand')!

// A swing of the building hammer at a tile in reach: at what stands there, if it was built (or is a camp), else at the
// floor under it once nothing stands on it. A hit a swing (see `resourceDamage`): what is broken comes down as a hit
// with anything else that breaks it would (see `breakStructure`), what it gives back round the tile.
export function hammerAt(context: CommandContext, x: number, y: number, slot: number): CommandOutcome {
  const { player, world } = context
  if (toolIn(player.inventory, slot) !== 'building-hammer') return { ok: false, why: 'noHammer' }
  if (!isWithinReach(player.position, x, y)) return { ok: false, why: 'reach' }
  if (!player.truesight && isFoggedAt(context.terrain, x, y)) return { ok: false, why: 'fogged' }
  const on = world.entityAt(x, y)
  const target = on ?? world.floorAt(x, y)
  if (!target || !isHammered(target.kind)) return { ok: false, why: 'nothingBuilt' }
  const result = hit(context, target, 'building-hammer', HAMMER)
  if ('refused' in result) return { ok: false, why: result.refused }
  // (What a pier gives back, and what lay on it, comes to whoever took it up, not into the water.)
  const pier = target.kind === 'pier' && !world.entity(target.id)
  const moved = giveDrops(context, pier ? player.position : tileMiddle(x, y), target.id, result.drops)
  if (pier) bringDrops(context, x, y)
  return { ok: true, moved }
}

// What lies on a tile, put at the player's feet.
function bringDrops(context: CommandContext, x: number, y: number): void {
  const { position } = context.player
  for (const drop of context.world.dropsInChunk(chunkOfTile(x, y))) {
    if (tileOfUnits(drop.x) !== x || tileOfUnits(drop.y) !== y) continue
    context.emit({ t: 'dropRemove', id: drop.id })
    context.emit({ t: 'dropAdd', drop: dropToState({ ...drop, x: position.x, y: position.y }) })
  }
}
