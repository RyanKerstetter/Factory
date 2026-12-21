import {
  ALTAR_RECIPES,
  CASTING,
  CASTING_SLOT,
  castingStage,
  crucibleWith,
  crucibleWithout,
  isMolten,
  pourOut,
  altarBusy,
  altarRoomFor,
  altarSurroundings,
  flatOfferings,
  offeringsOf,
  planRitual,
  addItems,
  roomFor,
  cloneInventory,
  DROP_THROW,
  moveBetween,
  plainLimit,
  slotLimitIn,
  type SlotLimit,
  BREAK_RULES,
  BUILDINGS,
  checkBuild,
  checkPlace,
  canAfford,
  craftIn,
  PLAYER_CRAFT_SPEED,
  createEntity,
  cropIsGrown,
  cropOfSeed,
  dropToState,
  entityToState,
  BARREL_CAPACITY,
  CAMPFIRE_FUEL,
  moveBox,
  bucketFor,
  liquidIn,
  LIQUID_NONE,
  withMachine,
  STATION_RECIPES,
  waterAt,
  isSeaAt,
  isInDungeons,
  stationCan,
  stationTankOf,
  stationHasTool,
  STATION_LAYOUT,
  GATE_OPEN,
  GATE_SHUT,
  gateIsOpen,
  getCrop,
  getItem,
  getRecipe,
  DROP_TABLES,
  type DropList,
  hashInts,
  hasInventory,
  resourceDamage,
  weaponIn,
  type Weapon,
  inventoryTotals,
  isBeltLike,
  isClosed,
  isHittable,
  isNatural,
  isRaftItem,
  isFloorKind,
  isBedKind,
  floorDiv,
  isWithinReach,
  isStation,
  ITEMS,
  itemId,
  linkSpecsFor,
  linkToState,
  NO_ITEM,
  oreAt,
  PUNCH_COOLDOWN_TICKS,
  RACK_OUTPUT,
  rackRefusal,
  BRICKS_SLOT,
  bricksRefusal,
  putIn,
  SUB,
  takeFromSlot,
  transferItems,
  toolIn,
  fitsTool,
  type BuildingKind,
  type ComboState,
  type Command,
  type Entity,
  type FactoryWorld,
  type Inventory,
  type IsSolid,
  type ItemId,
  type PlayerPosition,
  type Refusal,
  type Terrain,
  type ToolKind,
  type WorldEvent,
  playerMaxHealth,
  POTION_COOLDOWN_TICKS,
  POTION_SLOT,
  isFood,
  isPotion,
  isLunchbox,
  fitsLunchbox,
  isHammered,
  WEAPONS,
  altarHasCore,
  ALTAR_CORE,
  fitsIn,
  BUGS,
  bugOfItem,
  CATCHABLE_BEES,
  dugGroundAt,
  type ItemDef,
  type Lunchboxes,
  type Slot,
  stackLimit,
  HOTBAR_SLOTS,
  CHEST_NAME_LENGTH,
  tileMiddle,
  isFoggedAt,
  nearWaystone,
  LOOM_RECIPES,
  loomState,
  drawFrom,
  fillTank,
  pourInto,
  takesBuckets,
  tankLiquid,
  type HiveEntity,
} from '../../../packages/shared/src/index.ts'
import type { Animals } from './animals.ts'
import type { Combat } from './combat.ts'
import { addEffect, type ActiveEffect } from './effects.ts'
import { useWrench } from './pipes.ts'

// What running a command needs from the game: the world as it is on the tick, who asked, and somewhere to write down
// what it changed. `emit` applies a world event to the server's world and logs it for the chunks' clients.
export type CommandContext = {
  world: FactoryWorld
  seed: number
  // The land: where the water is.
  terrain: Terrain
  // The tick the command runs on.
  tick: number
  // Who asked: the last tick they punched on (for PUNCH_COOLDOWN_TICKS), the work station they have open, when they can
  // attack again, their health, when they can take a potion again and what they ate is still doing (for eating), and
  // the bed they last slept in.
  player: {
    id: number
    position: PlayerPosition
    inventory: Inventory
    lastPunchTick: number
    using: number
    attackReadyAt: number
    // When they started holding the attack button down to charge an attack (see `charge`).
    chargeFrom?: number
    // Where they are in their weapon's attack sequence (see `combo` in weapons.ts).
    combo?: ComboState
    health?: number
    potionReadyAt?: number
    effects?: ActiveEffect[]
    bed?: { x: number; y: number }
    // Hand crafting: the recipes waiting to be made, the one being made first, how many ticks have gone into it, and
    // whether their inventory is open (with nothing else), which it only goes on while.
    crafting?: number[]
    craftingTicks?: number
    handOpen?: boolean
    // Travelling between two waystones: from and to which, and the tick it started (see waystones.ts).
    warp?: { from: number; to: number; at: number }
    // Whether they have eaten a truesight flesh: the fog over the far islands is lifted for them (see `isFoggedAt`).
    truesight?: boolean
    // Until when they go through creatures, dashing (see combat.ts).
    dashingUntil?: number
    // Until when (the tick, itself included) nothing hurts them: leaping, rushing or dashing (see combat.ts).
    invulnerableUntil?: number
  }
  // Whether the host has item spawning on (see the `give` command).
  itemSpawning?: boolean
  // Where every player is, for whether a gate is open.
  players?: () => ReadonlyArray<PlayerPosition>
  // A work station has been started (it is watched, and stopped when nobody is at it).
  onWork?: (id: number) => void
  // A target dummy was hit (by a swing of this player's), this hard.
  onDummyHit?: (id: number, amount: number) => void
  // A tool went into a work station's tool slot from the player's things when they pressed Craft (to go back to them
  // when they leave it: see GameRoom.returnLentTools); or one was put in or taken out of a station by hand.
  onToolLent?: (station: number, item: ItemId) => void
  onToolHandled?: (station: number) => void
  // A player started travelling between two waystones.
  onWarp?: (from: Entity, to: Entity) => void
  // Something was done to a beehive by the player (see the server's bees.ts): hit (or, `destroyed`, broken), or punched
  // for a honeycomb. Its bees answer.
  onHive?: (hive: HiveEntity, what: 'hit' | 'destroyed' | 'punched', by: number) => void
  // The player ate something that hurt them (`amount`), and something that gave them truesight: the room tells the
  // pages.
  onHurtSelf?: (amount: number) => void
  onTruesight?: () => void
  // What the player ate is doing to them changed (see effects.ts): the room tells their page.
  onEffects?: () => void
  // The player slept in a bed: at night, the room brings the morning.
  onSlept?: (bed: { x: number; y: number }) => void
  emit: (event: WorldEvent) => void
  nextEntityId: () => number
  nextLinkId: () => number
  // Where what a punch knocks loose goes: onto the ground round the plant (with these), or, without them, straight
  // into the puncher's inventory. `bind`: an item on the ground only one player can pick up (see `Dropped`).
  drops?: { nextId: () => number; solid: IsSolid; bind?: (drop: number, player: number) => void }
  // The animals, for the commands that act on them (the room's; tests of the factory alone go without).
  animals?: Animals
  // Attacks and what is in flight (the room's).
  combat?: Combat
  // The rafts (the room's): putting one down with its middle at a point (units), on the rope of the player who asked (false if it does not fit
  // there: see `raftFits`); an oar's stroke by the player who asked, pushing the raft they are aboard (if any) the way
  // `angle` points; a rope on a raft's post (or off it again); tying one to a fence, whether one is tied to a fence,
  // and untying it.
  rafts?: {
    place(x: number, y: number): boolean
    row(angle: number): void
    rope(raft: number, slot: number): CommandOutcome
    tie(raft: number, fence: { id: number; x: number; y: number }): CommandOutcome
    tiedTo(fence: number): boolean
    untie(fence: number): boolean
  }
  // What is in every lunchbox in the world that holds something (the room's: see lunchbox.ts).
  lunchboxes?: Lunchboxes
  // The spade and the bugs (the room's: see bugs.ts): a tile dug up, or put back as it was if it is dug already (or why
  // not: turned too lately); and a bug (or a bee: by its item) let go at a point (units), false if it cannot be there.
  dig?: (x: number, y: number) => Refusal | undefined
  release?: (item: ItemId, x: number, y: number) => boolean
}

export type CommandOutcome = { ok: true; moved?: number } | { ok: false; why: Refusal }

// What hitting things drops, and when (what each plant and rock drops is in data/drops.json: see DROP_TABLES). How
// many is a hash of the seed and the plant or rock, so the same one always drops the same.
//
// - A tree: a bare-handed punch does not hurt it, but every STICK_EVERY punches knock a stick loose, with a leaf, for
//   as long as it is punched (it never runs out). A knife does the same but strips bark instead of a stick. Only an axe
//   chops it, and when it falls it drops its logs, acorns, leaves and a stick (`felled` in drops.json).
// - A bush: every hit breaks it a little (an axe twice as much); when it is gone it drops its fiber and berries.
// - A rock: only a pickaxe breaks it, a little each hit, and when it is gone it drops stone and flint.
// - Grass: pulled up by hand, it now and then gives a seed; cut with a knife, it gives straw.
// - Farmland with a grown crop gives the crop's produce and seeds (see crops.json), and stays, empty, unhurt; one
//   with a crop still growing gives the seed back; an empty one is taken down with an axe and given back.
// - A drying rack with a dried hide on it gives the hide, and stays, empty, unhurt (as a plot with a grown crop); one
//   with nothing dried on it is like anything else put down.
// - A stack of bricks comes down at a hit, even a punch, and gives back every brick in it, fired or not.
// - An ingot mold put down comes up at a hit, even a punch: empty, as the mold; with a hardened ingot in it, as the ingot
//   (the mold is gone, as when it is taken out with a right click); not while the metal in it is still hardening.
// - Anything else a player put down (fences, gates, the stump, feed troughs) only comes down to an axe, and is given
//   back, with whatever was in it.
// - A sapling or berry sprout is dug back up as its acorn or berries, a sunflower seedling as its seed, a young cactus
//   as a cactus, a young palm as its coconut (a grown one gives more: see drops.json).
// - A palm tree (by the desert's shore) only comes down to a bronze axe, a little each hit, for palm logs and coconuts.
// - On the meadow and in the desert: clay, a copper rock or a tin rock only breaks to a pickaxe, a little each hit; sand
//   and a cactus to anything (sand even to fists); a sunflower, or a spider's cobweb, at a hit. Each gives what
//   drops.json says when it is gone.
// - A beehive: a punch knocks a honeycomb out of it (if it has honey) without hurting it; anything else hurts it (a
//   bee box only an axe, as anything put down), and broken it is gone (a bee box comes back as itself).
//   Either way its bees are angered (see `onHive`), and broken, its queen leaves.
// - What keeps a camp (a skeletons' tent or a goblins' lean-to to an axe, a mummies' tomb to a pickaxe), a little each
//   hit: broken, it gives what drops.json says, and the camp is gone with it (see the server's monsters.ts).
export const STICK_EVERY = DROP_TABLES.tree.punchesPerBranch

// What a hit drops: by item key and count, `stack` for a pile that lands as one (what was in a broken box), or `bound`
// to a player (by ID), the only one who can pick it up (what the frost lich leaves each who fought it).
export type Dropped = Array<[string, number] | [string, number, 'stack'] | [string, number, 'bound', number]>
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
  const fell = (): void => context.emit({ t: 'remove', id: target.id })
  // Nothing put in a dungeon (its chest, its door) can be broken; what lies loose in the ground there is knocked loose
  // as anywhere, and the sandstone walls between the pyramid's rooms give way to a bronze pickaxe.
  if (isInDungeons(target.x, target.y) && target.kind !== 'loose' && target.kind !== 'sandstone-wall') return { refused: 'dungeon' }
  const damage = resourceDamage(target.kind, weapon, tool)
  // What a list in drops.json comes to for this plant or rock: how many of each by a roll kept for it, any `chance`
  // rolled afresh.
  const from = (list: DropList, salt: number): Dropped =>
    list.flatMap((entry, i): Dropped => {
      if (entry.chance < 100 && rollNow(salt + i * 2 + 1, 100) >= entry.chance) return []
      const count = entry.min + roll(salt + i * 2, entry.max - entry.min + 1)
      return count > 0 ? [[getItem(entry.item).key, count]] : []
    })
  // The hit wears it down by its damage: it stands with what hits it has left, or, with none, is gone, dropping what
  // `broken` gives.
  const wearDown = (broken: () => Dropped): Hit => {
    const hp = ('hp' in target ? target.hp : 1) - damage
    if (hp > 0) {
      context.emit({ t: 'hp', id: target.id, hp })
      return { drops: [] }
    }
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
    case 'beebox':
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
        if (emptied.kind === 'plot') context.emit({ t: 'set', e: { ...emptied, crop: 0, growth: 0 } })
        const key = (id: ItemId): string => getItem(id).key
        if (!grown) return { drops: [[key(crop.seed), 1]] }
        const produce = crop.produceMin + rollNow(7, crop.produceMax - crop.produceMin + 1)
        const seeds = crop.seedsMin + rollNow(8, crop.seedsMax - crop.seedsMin + 1)
        return { drops: [[key(crop.produce), produce], [key(crop.seed), seeds]] }
      }
      return breakStructure(context, target, damage)
    }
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
  // The plants, rocks and camps that only come apart (see BREAK_RULES): gone at once, or worn down a hit at a time by
  // what wears them down, and anything else turned away (or doing nothing).
  const rule = BREAK_RULES[target.kind]
  if (rule) {
    // (Each kind its own rolls.)
    const salt = 600 + Object.keys(BREAK_RULES).indexOf(target.kind) * 8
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
    context.emit({ t: 'set', e: entityToState({ ...target, honey: target.honey - 1 }) })
    return { drops: [['honeycomb', 1]] }
  }
  if (target.kind === 'beebox') {
    const result = breakStructure(context, target, damage)
    if ('drops' in result) context.onHive?.(target, context.world.entity(target.id) ? 'hit' : 'destroyed', by)
    return result
  }
  const hp = target.hp - damage
  if (hp > 0) {
    context.emit({ t: 'hp', id: target.id, hp })
    context.onHive?.(target, 'hit', by)
    return { drops: [] }
  }
  context.emit({ t: 'remove', id: target.id })
  context.onHive?.(target, 'destroyed', by)
  return { drops: [] }
}

// A hit on something a player put down: without the building hammer it does nothing; with it it loses `damage`, and
// when it has none left it comes down and gives back the item that put it there and whatever was in it. (Never more hits
// left than its kind has now: one put down before its hits in data/buildings.json were lowered.)
function breakStructure(context: CommandContext, target: Entity, damage: number): Hit {
  if (damage === 0) return { refused: 'needsHammer' }
  const hp = Math.min('hp' in target ? target.hp : 1, BUILDINGS[target.kind].maxHp) - damage
  if (hp > 0) {
    context.emit({ t: 'hp', id: target.id, hp })
    return { drops: [] }
  }
  const drops: Dropped = []
  // The item that put it down, back (not a straw mat's: it comes apart).
  const item = BUILDINGS[target.kind].givesBack ? itemPlacing(target.kind) : undefined
  if (item) drops.push([item, 1])
  if (hasInventory(target)) {
    for (const { item: id, count } of inventoryTotals(target.inv)) drops.push([getItem(id).key, count, 'stack'])
  }
  // An altar broken in the middle of a ritual gives back the items it took (the liquids are spilt).
  if (target.kind === 'altar') {
    for (const offering of offeringsOf(target.offerings)) if (offering.item) drops.push([getItem(offering.item).key, offering.count, 'stack'])
  }
  context.emit({ t: 'remove', id: target.id })
  return { drops }
}

// Starts a ritual at an altar (see altar.ts): everything it takes comes off the pedestals and out of the barrels round
// it at once, and the altar keeps what came from where (its offerings, for showing it) and works through it on its own.
// What is on the altar need not be cleared first, so long as what the ritual makes fits with it (more of the same).
function startRitual(context: CommandContext, altar: Extract<Entity, { kind: 'altar' }>, index: number): CommandOutcome {
  const { player } = context
  if (!isWithinReach(player.position, altar.x, altar.y)) return { ok: false, why: 'reach' }
  const recipe = ALTAR_RECIPES[index]
  if (!recipe) return { ok: false, why: 'noRecipe' }
  if (altarBusy(altar)) return { ok: false, why: 'busy' }
  if (!altarRoomFor(altar, recipe)) return { ok: false, why: 'altarFull' }
  if (!drawRitual(context, altar, recipe)) return { ok: false, why: 'ritualLacking' }
  return { ok: true }
}

// Takes what a ritual needs off the pedestals and out of the barrels round an altar and sets it going (the altar as it
// is otherwise), or gives false if they do not hold it all.
export function drawRitual(
  context: Pick<CommandContext, 'world' | 'emit'>,
  altar: Extract<Entity, { kind: 'altar' }>,
  recipe: (typeof ALTAR_RECIPES)[number],
): boolean {
  const { world } = context
  const around = altarSurroundings(altar.x, altar.y, (x, y) => world.entityAt(x, y))
  const plan = planRitual(recipe, around)
  if (!plan || !altarHasCore(altar, recipe)) return false
  // What each barrel gives, all together (one barrel can give to more than one offering).
  const drawn = new Map<number, number>()
  for (const offering of plan) {
    if (offering.item) context.emit({ t: 'inv', id: offering.id, item: offering.item, delta: -offering.count })
    else drawn.set(offering.id, (drawn.get(offering.id) ?? 0) + offering.count)
  }
  for (const [id, count] of drawn) {
    const barrel = world.entity(id)
    if (barrel?.kind !== 'barrel') continue
    const amount = Math.max(0, barrel.amount - count)
    context.emit({ t: 'set', e: withMachine(barrel, { amount, liquid: amount === 0 ? LIQUID_NONE : barrel.liquid }) })
  }
  const offerings = flatOfferings(plan.map(({ id: _id, ...offering }) => offering))
  // (What it takes from the altar itself, a lich core, stays in its own slot till the end: see stepAltar.)
  context.emit({ t: 'set', e: entityToState({ ...altar, recipe: recipe.index + 1, progress: 0, glow: 0, offerings }) })
  return true
}

// Stops an altar's ritual before its end, as what it takes from the altar itself is taken out: it makes nothing, and
// what it took goes back where it came from, each item onto its pedestal and each liquid into its barrel (an item with
// no room there, or no pedestal, onto the ground there; a liquid with no barrel to take it is spilt).
function stopRitual(context: CommandContext, altar: Extract<Entity, { kind: 'altar' }>): void {
  const { world } = context
  for (const offering of offeringsOf(altar.offerings)) {
    const x = altar.x + offering.dx
    const y = altar.y + offering.dy
    const there = world.entityAt(x, y)
    if (offering.item) {
      if (there?.kind === 'pedestal' && fitsIn(there.inv, 0, offering.item, offering.count)) context.emit({ t: 'inv', id: there.id, item: offering.item, delta: offering.count })
      else if (context.drops) context.emit({ t: 'drop+', d: dropToState({ id: context.drops.nextId(), item: offering.item, count: offering.count, x: x * SUB + SUB / 2, y: y * SUB + SUB / 2, born: context.tick }) })
      continue
    }
    if (there?.kind !== 'barrel' || (there.liquid !== LIQUID_NONE && there.liquid !== offering.liquid)) continue
    context.emit({ t: 'set', e: withMachine(there, { amount: Math.min(BARREL_CAPACITY, there.amount + offering.count), liquid: offering.liquid }) })
  }
  context.emit({ t: 'set', e: entityToState({ ...altar, recipe: 0, progress: 0, glow: 0, offerings: [] }) })
}

// An altar in the middle of a ritual, if `entity` is one and taking `item` out of it (what the ritual takes from the
// altar itself) would stop it: stopped, and the altar as it is now. Otherwise `entity` as it is.
function stoppedFor<E extends Entity>(context: CommandContext, entity: E, item: number | undefined): E {
  if (entity.kind !== 'altar' || !altarBusy(entity)) return entity
  const core = entity.inv.slots[ALTAR_CORE]
  if (!core || core.count === 0 || (item !== undefined && core.item !== item)) return entity
  stopRitual(context, entity)
  return (context.world.entity(entity.id) as E | undefined) ?? entity
}

// How far from the middle of a plant's tile what it drops lands, in tiles.
const SCATTER_NEAR = 0.45
const SCATTER_FAR = 1.05
// How many spots are tried for each item before it is left where the last one fell, solid or not.
const SCATTER_TRIES = 8

// Drops `count` of an item round a point (in units), one item to a spot (or, with `stack`, all of them on one), each
// spot picked by a hash of the seed, `salt` (what dropped it), the tick and the item's number, at a random angle and
// distance, and clear of anything solid where it can be. Every copy gets the spots in the drop's world event, so only
// the server picks them. Gives how many were dropped.
export function scatterAt(
  context: Pick<CommandContext, 'seed' | 'tick' | 'emit'>,
  drops: { nextId: () => number; solid: IsSolid; bind?: (drop: number, player: number) => void },
  middle: { x: number; y: number },
  salt: number,
  item: ItemId,
  count: number,
  stack = false,
  boundTo?: number,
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
    context.emit({ t: 'drop+', d: dropToState({ id, item, count: stack ? count : 1, x, y, born: context.tick }) })
  }
  return count
}

// Hands what something dropped to the player: onto the ground round `middle`, or straight into the inventory where
// the game does not drop things on the ground. Gives how many.
export function giveDrops(context: CommandContext, middle: { x: number; y: number }, salt: number, drops: Dropped): number {
  let moved = 0
  for (const [key, count, how, to] of drops) {
    if (count <= 0) continue
    if (context.drops) moved += scatterAt(context, context.drops, middle, salt, itemId(key), count, how === 'stack', how === 'bound' ? to : undefined)
    // (Straight into the inventory, a bound item only goes to the one it is for.)
    else if (how !== 'bound' || to === context.player.id) moved += addItems(context.player.inventory, itemId(key), count)
  }
  return moved
}

// The crucible in a player's slot (its panel): one of what is in their slot `i` put in (`put`), or the thing at `i` in it
// taken out (`take`). The crucible is the item it is for what it holds (see crucible-items.ts): it is swapped for the
// one that holds one more, or one less.
function useCrucible(context: CommandContext, slot: number, action: 'put' | 'take', i: number): CommandOutcome {
  const { inventory } = context.player
  const held = inventory.slots[slot]
  if (!held || held.count === 0) return { ok: false, why: 'noCrucible' }
  if (action === 'put') {
    const from = inventory.slots[i]
    if (!from || from.count === 0 || i === slot) return { ok: false, why: 'nothing' }
    const filled = crucibleWith(held.item, from.item)
    if (typeof filled === 'string') return { ok: false, why: filled }
    takeFromSlot(inventory, i, 1)
    held.item = filled
    return { ok: true, moved: 1 }
  }
  const emptied = crucibleWithout(held.item, i)
  if (!emptied) return { ok: false, why: isMolten(held.item) ? 'molten' : 'nothing' }
  // (Swapped first, so what comes out may go back where the crucible is not; put back if there is no room for it.)
  const before = held.item
  held.item = emptied.crucible
  if (addItems(inventory, emptied.item, 1) === 0) {
    held.item = before
    return { ok: false, why: 'inventoryFull' }
  }
  return { ok: true, moved: 1 }
}

// The lunchbox in a player's slot (its panel): up to `count` of what is in their slot `i` put in (`put`: into its slot
// `to` if given, else onto its stacks of that and into its first empty slots), or up to `count` of its slot `i` taken
// out (`take`), into their inventory. A lunchbox is the item it is for what it holds (see lunchbox.ts): filled for the
// first time it gets a number of its own, and emptied it is the empty lunchbox again.
function useLunchbox(context: CommandContext, slot: number, action: 'put' | 'take', i: number, count: number, to: number | undefined): CommandOutcome {
  const { inventory } = context.player
  const boxes = context.lunchboxes
  const held = inventory.slots[slot]
  if (!boxes || !held || held.count === 0 || !isLunchbox(held.item)) return { ok: false, why: 'noLunchbox' }
  const contents = boxes.contents(held.item)
  if (action === 'put') {
    const from = inventory.slots[i]
    if (!from || from.count === 0 || i === slot) return { ok: false, why: 'nothing' }
    if (!fitsLunchbox(from.item)) return { ok: false, why: 'notLunchFood' }
    const item = from.item
    const wanted = Math.min(count, from.count)
    let put = 0
    if (to !== undefined) {
      const target = contents.slots[to]
      if (!target) return { ok: false, why: 'nothing' }
      const most = stackLimit(item, contents.stack)
      put = Math.min(wanted, target.count === 0 ? most : target.item === item ? most - target.count : 0)
      if (put > 0) contents.slots[to] = { item, count: target.count + put }
    } else {
      put = addItems(contents, item, wanted)
    }
    if (put <= 0) return { ok: false, why: 'lunchboxFull' }
    takeFromSlot(inventory, i, put)
    held.item = boxes.store(held.item, contents)
    return { ok: true, moved: put }
  }
  const from = contents.slots[i]
  if (!from || from.count === 0) return { ok: false, why: 'nothing' }
  const moved = addItems(inventory, from.item, Math.min(count, from.count))
  if (moved === 0) return { ok: false, why: 'inventoryFull' }
  takeFromSlot(contents, i, moved)
  held.item = boxes.store(held.item, contents)
  return { ok: true, moved }
}

// A swing of the building hammer at a tile in reach: at what stands there, if it was built (or is a camp), else at the
// floor under it once nothing stands on it. A hit a swing (see `resourceDamage`): what is broken comes down as a hit
// with anything else that breaks it would (see `breakStructure`), what it gives back round the tile.
function hammerAt(context: CommandContext, x: number, y: number, slot: number): CommandOutcome {
  const { player, world } = context
  if (toolIn(player.inventory, slot) !== 'building-hammer') return { ok: false, why: 'noHammer' }
  if (!isWithinReach(player.position, x, y)) return { ok: false, why: 'reach' }
  if (!player.truesight && isFoggedAt(context.terrain, x, y)) return { ok: false, why: 'fogged' }
  const on = world.entityAt(x, y)
  const target = on ?? world.floorAt(x, y)
  if (!target || !isHammered(target.kind)) return { ok: false, why: 'nothingBuilt' }
  // (Its own key, so a bee box is not punched for honeycomb: see hitHive.)
  const hammer = { ...WEAPONS.get('hand')!, key: 'building-hammer' }
  const result = hit(context, target, 'building-hammer', hammer)
  if ('refused' in result) return { ok: false, why: result.refused }
  const moved = giveDrops(context, tileMiddle(x, y), target.id, result.drops)
  return { ok: true, moved }
}

// Eats one of a food, if the player can now (else why not): food that hurts (a truesight flesh) not if it would knock
// them out; a potion only when they are hurt, and once every POTION_COOLDOWN_TICKS. Food that works for a while can be
// eaten while one of its kind still is: it takes that one's place, from the start (see addEffect). What it does is
// done here; taking it from where it was is for the caller.
function eatOne(context: CommandContext, food: ItemDef): Refusal | undefined {
  const { player } = context
  if (player.health === undefined || !isFood(food.id)) return 'notFood'
  if (food.hurts) {
    if (player.health - food.hurts <= 0) return 'wouldKill'
  } else if (isPotion(food.id)) {
    if (player.health >= playerMaxHealth(player.inventory, player.truesight)) return 'fullHealth'
    // A couple of ticks' grace, as for attacks: the page times the cooldown by its own clock.
    if (context.tick + 2 < (player.potionReadyAt ?? 0)) return 'eatTooSoon'
    player.potionReadyAt = context.tick + POTION_COOLDOWN_TICKS
  }
  if (food.heals) player.health = Math.min(playerMaxHealth(player.inventory, player.truesight), player.health + food.heals)
  if (food.effect) {
    addEffect(player, food.id, food.effect, context.tick)
    context.onEffects?.()
  }
  if (food.hurts) {
    player.health -= food.hurts
    context.onHurtSelf?.(food.hurts)
  }
  if (food.truesight) {
    player.truesight = true
    context.onTruesight?.()
  }
  return undefined
}

// Everything in the lunchbox held eaten, from its left slot to its right, each stack all of it: but what cannot be
// eaten now (see `eatOne`), which stays in it. Refused, with the first reason, if nothing could be.
function eatLunchbox(context: CommandContext, held: Slot): CommandOutcome {
  const boxes = context.lunchboxes
  if (!boxes) return { ok: false, why: 'notFood' }
  const contents = boxes.contents(held.item)
  let eaten = 0
  let refused: Refusal | undefined
  for (const slot of contents.slots) {
    while (slot.count > 0) {
      const why = eatOne(context, getItem(slot.item))
      if (why) {
        refused ??= why
        break
      }
      eaten++
      slot.count--
      if (slot.count === 0) slot.item = NO_ITEM
    }
  }
  if (eaten === 0) return { ok: false, why: refused ?? 'lunchboxEmpty' }
  held.item = boxes.store(held.item, contents)
  return { ok: true }
}

// A right click on an ingot mold put down, holding slot `slot` (see crucible.ts): the ingot taken out once it has
// hardened (and the mold is gone); else, into an empty mold, one ingot's worth of a crucible's molten metal poured in,
// at once.
function cast(context: CommandContext, id: number, slot: number): CommandOutcome {
  const { player, world } = context
  const mold = world.entity(id)
  if (!mold || mold.kind !== 'mold') return { ok: false, why: 'missing' }
  if (!isWithinReach(player.position, mold.x, mold.y)) return { ok: false, why: 'reach' }
  const { stage, ingot } = castingStage(mold)
  if (stage === 'done') {
    if (addItems(player.inventory, ingot, 1) === 0) return { ok: false, why: 'inventoryFull' }
    context.emit({ t: 'remove', id: mold.id })
    return { ok: true, moved: 1 }
  }
  if (stage === 'hardening') return { ok: false, why: 'hardening' }
  const held = player.inventory.slots[slot]
  const poured = held && held.count > 0 ? pourOut(held.item) : undefined
  if (!poured) return { ok: false, why: 'notMolten' }
  held.item = poured.crucible
  const inv = cloneInventory(mold.inv)
  inv.slots[CASTING_SLOT] = { item: poured.ingot, count: 1 }
  context.emit({ t: 'set', e: withMachine({ ...mold, inv }, { progress: 0 }) })
  return { ok: true }
}

// Why nothing can be taken out of a building or put into it by hand now, if it is closed (see `isClosed`): a sealed
// barrel, an altar in the middle of a ritual, or an ingot mold (only a right click works one: see `cast`).
function closedRefusal(entity: Entity): Refusal | undefined {
  if (!isClosed(entity)) return undefined
  return entity.kind === 'barrel' ? 'sealed' : entity.kind === 'mold' ? 'noDeposit' : 'busy'
}

// One side of a move between slots: the player's inventory (`id` 0), or a copy of a building's, handed back to the
// world as a `set` when the move is done (`commit`). A building has to be in reach and open (see `closedRefusal`).
type SlotSide = { inv: Inventory; limit: SlotLimit; commit: () => void }
// `from`: the slot it is to give from, if it gives (what a ritual takes from an altar itself, taken out of it in the
// middle of the ritual, stops the ritual).
function slotSide(context: CommandContext, id: number, from?: number): SlotSide | { why: Refusal } {
  const { player, world } = context
  if (id === 0) return { inv: player.inventory, limit: plainLimit(player.inventory), commit: () => {} }
  let entity = world.entity(id)
  if (!entity) return { why: 'missing' }
  if (!hasInventory(entity)) return { why: 'noInventory' }
  if (!isWithinReach(player.position, entity.x, entity.y)) return { why: 'reach' }
  if (from === ALTAR_CORE) entity = stoppedFor(context, entity, undefined)
  const closed = closedRefusal(entity)
  if (closed) return { why: closed }
  const inv = cloneInventory(entity.inv)
  const copy = { ...entity, inv } as Entity
  return {
    inv,
    limit: (index, item) => slotLimitIn(copy, index, item),
    commit: () => context.emit({ t: 'set', e: entityToState(copy) }),
  }
}

// Where something a player drops lands: DROP_THROW tiles off towards the point they aimed at, or nearer where that is
// solid, or at their feet.
function dropSpot(from: { x: number; y: number }, towards: { x: number; y: number }, solid: IsSolid): { x: number; y: number } {
  const dx = towards.x - from.x
  const dy = towards.y - from.y
  const length = Math.hypot(dx, dy) || 1
  // Thrown out, it stops against the first thing solid on the way (never over a fence or through a wall).
  return moveBox(from, Math.round((dx / length) * DROP_THROW * SUB), Math.round((dy / length) * DROP_THROW * SUB), DROP_HALF, solid)
}

// How far an item on the ground reaches from its middle, for what it cannot pass through as it is thrown or scattered.
const DROP_HALF = Math.round(SUB / 8)

export function runCommand(context: CommandContext, command: Command): CommandOutcome {
  const { world, player } = context
  switch (command.k) {
    case 'build': {
      const why = checkBuild(world, context.terrain, player.position, command.x, command.y, command.kind)
      if (why) return { ok: false, why }
      const entity = createEntity(
        context.nextEntityId(),
        command.kind,
        command.x,
        command.y,
        command.dir,
        oreAt(context.seed, command.x, command.y),
      )
      context.emit({ t: 'add', e: entityToState(entity) })
      const placed = world.entity(entity.id)!
      for (const spec of linkSpecsFor(placed, (x, y) => world.entityAt(x, y))) {
        context.emit({
          t: 'link+',
          l: linkToState({
            id: context.nextLinkId(),
            from: spec.from.id,
            to: spec.to.id,
            fromChunk: world.chunkOfEntity(spec.from.id)!,
            toChunk: world.chunkOfEntity(spec.to.id)!,
            entry: spec.entry,
            blocked: false,
          }),
        })
      }
      return { ok: true }
    }
    case 'remove': {
      const entity = world.entity(command.id)
      if (!entity) return { ok: false, why: 'missing' }
      if (isNatural(entity)) return { ok: false, why: 'natural' }
      if (isInDungeons(entity.x, entity.y)) return { ok: false, why: 'dungeon' }
      if (!isWithinReach(player.position, entity.x, entity.y)) return { ok: false, why: 'reach' }
      // What it held goes to the player, as much as fits.
      let moved = 0
      if (isBeltLike(entity)) {
        for (const item of entity.lane) moved += addItems(player.inventory, item.item, 1)
      } else if (hasInventory(entity)) {
        for (const { item, count } of inventoryTotals(entity.inv)) moved += addItems(player.inventory, item, count)
      }
      for (const link of world.linksOf(entity.id)) context.emit({ t: 'link-', id: link.id })
      context.emit({ t: 'remove', id: entity.id })
      return { ok: true, moved }
    }
    case 'take':
    case 'put': {
      let entity = world.entity(command.id)
      if (!entity) return { ok: false, why: 'missing' }
      if (!hasInventory(entity)) return { ok: false, why: 'noInventory' }
      if (!isWithinReach(player.position, entity.x, entity.y)) return { ok: false, why: 'reach' }
      if (command.k === 'put' && !BUILDINGS[entity.kind].acceptsDeposits) return { ok: false, why: 'noDeposit' }
      // What a ritual takes from the altar itself, taken out of it in the middle of the ritual, stops the ritual.
      if (command.k === 'take') entity = stoppedFor(context, entity, command.item)
      // A drying rack takes one hide, hung on it with a right click while nothing is on it.
      if (command.k === 'put' && entity.kind === 'rack') {
        const refused = rackRefusal(entity, command.item)
        if (refused) return { ok: false, why: refused }
      }
      // A stack of bricks takes unfired bricks, onto unfired bricks, up to its height.
      if (command.k === 'put' && entity.kind === 'bricks') {
        const refused = bricksRefusal(entity, command.item)
        if (refused) return { ok: false, why: refused }
      }
      const closed = closedRefusal(entity)
      if (closed) return { ok: false, why: closed }
      // Worked out on a copy of the building; the moves are sent, and change the real one the same way.
      const from = command.k === 'put' ? command.slot : undefined
      const moves = transferItems(player.inventory, { ...entity, inv: cloneInventory(entity.inv) }, command.item, command.max, command.k, from)
      let moved = 0
      for (const [item, count] of moves) {
        context.emit({ t: 'inv', id: entity.id, item, delta: command.k === 'take' ? -count : count })
        moved += count
        // A tool put into a work station by hand, or taken out, is the player's to look after: it is no longer one
        // Craft lent it.
        if (isStation(entity) && getItem(item).tool) context.onToolHandled?.(entity.id)
      }
      // A brick added to a stack starts its firing over (the whole stack fires at once).
      const stack = world.entity(entity.id)
      if (command.k === 'put' && moved > 0 && stack?.kind === 'bricks' && stack.progress !== 0) context.emit({ t: 'set', e: withMachine(stack, { progress: 0 }) })
      return moved > 0 ? { ok: true, moved } : { ok: false, why: 'nothing' }
    }
    case 'eat': {
      // From the potion slot (F), or the hotbar slot held (the attack button).
      if (command.slot !== POTION_SLOT && command.slot >= HOTBAR_SLOTS) return { ok: false, why: 'notFood' }
      const held = player.inventory.slots[command.slot]
      // A lunchbox held: everything in it.
      if (held && held.count > 0 && command.slot !== POTION_SLOT && isLunchbox(held.item)) return eatLunchbox(context, held)
      const food = held && held.count > 0 ? getItem(held.item) : undefined
      if (!food || !isFood(food.id) || player.health === undefined) return { ok: false, why: 'notFood' }
      // Only a potion is drunk from the potion slot (an older save may have food there, from when it was the food slot).
      if (command.slot === POTION_SLOT && !isPotion(food.id)) return { ok: false, why: 'notPotion' }
      const why = eatOne(context, food)
      if (why) return { ok: false, why }
      takeFromSlot(player.inventory, command.slot, 1)
      return { ok: true }
    }
    case 'sleep': {
      const bed = world.entity(command.id)
      if (!bed || !isBedKind(bed.kind)) return { ok: false, why: 'notBed' }
      if (!isWithinReach(player.position, bed.x, bed.y)) return { ok: false, why: 'reach' }
      player.bed = { x: bed.x, y: bed.y }
      context.onSlept?.({ x: bed.x, y: bed.y })
      return { ok: true }
    }
    case 'chest': {
      const chest = world.entity(command.id)
      if (!chest || chest.kind !== 'chest') return { ok: false, why: 'missing' }
      if (!isWithinReach(player.position, chest.x, chest.y)) return { ok: false, why: 'reach' }
      const inv = cloneInventory(chest.inv)
      let moved = 0
      if (command.action === 'sort') {
        // Everything taken out, and put back in item order, each kind in as few stacks as it fits in.
        const totals = inventoryTotals(inv).sort((a, b) => a.item - b.item)
        for (const slot of inv.slots) {
          slot.item = NO_ITEM
          slot.count = 0
        }
        for (const { item, count } of totals) addItems(inv, item, count)
      } else {
        // Each stack it has is topped up to a full stack from the player's things (not the hotbar, nor what they wear,
        // their ammunition or their food), and no more: nothing goes into an empty slot.
        for (const slot of inv.slots) {
          if (slot.count === 0) continue
          for (let i = HOTBAR_SLOTS; i < player.inventory.slots.length; i++) {
            const mine = player.inventory.slots[i]
            if (mine.only !== undefined || mine.count === 0 || mine.item !== slot.item) continue
            const want = stackLimit(slot.item, inv.stack) - slot.count
            if (want <= 0) break
            const taken = takeFromSlot(player.inventory, i, want)
            slot.count += taken
            moved += taken
          }
        }
        if (moved === 0) return { ok: false, why: 'nothing' }
      }
      context.emit({ t: 'set', e: entityToState({ ...chest, inv }) })
      return { ok: true, moved }
    }
    // A target dummy picked back up, as the item that put it down, if there is room for it.
    case 'lift': {
      const entity = world.entity(command.id)
      if (!entity || entity.kind !== 'dummy') return { ok: false, why: 'missing' }
      if (!isWithinReach(player.position, entity.x, entity.y)) return { ok: false, why: 'reach' }
      const item = itemId('target-dummy')
      if (roomFor(player.inventory, item, 1) < 1) return { ok: false, why: 'inventoryFull' }
      addItems(player.inventory, item, 1)
      context.emit({ t: 'remove', id: entity.id })
      return { ok: true, moved: 1 }
    }
    case 'rename': {
      // A chest or a waystone.
      const chest = world.entity(command.id)
      if (!chest || (chest.kind !== 'chest' && chest.kind !== 'waystone')) return { ok: false, why: 'missing' }
      if (!isWithinReach(player.position, chest.x, chest.y)) return { ok: false, why: 'reach' }
      const name = command.name.replace(/\s+/g, ' ').trim().slice(0, CHEST_NAME_LENGTH)
      const state = entityToState(chest)
      if (state.kind !== 'chest' && state.kind !== 'waystone') return { ok: false, why: 'missing' }
      const { name: _old, ...rest } = state
      context.emit({ t: 'set', e: name ? { ...rest, name } : rest })
      return { ok: true }
    }
    case 'hold':
      // The room keeps it (see GameRoom.run).
      return { ok: true }
    case 'crucible':
      return useCrucible(context, command.slot, command.action, command.i)
    case 'lunchbox':
      return useLunchbox(context, command.slot, command.action, command.i, command.count, command.to)
    case 'dig': {
      // Holding a spade, a tile within its reach: grass or sand with nothing on it (see bugs.ts).
      const { x, y } = command
      if (toolIn(player.inventory, command.slot) !== 'spade') return { ok: false, why: 'noSpade' }
      const middle = tileMiddle(x, y)
      if (Math.hypot(middle.x - player.position.x, middle.y - player.position.y) > BUGS.spadeReach) return { ok: false, why: 'reach' }
      if (!player.truesight && isFoggedAt(context.terrain, x, y)) return { ok: false, why: 'fogged' }
      if (!dugGroundAt(context.terrain, x, y) || world.entityAt(x, y) || world.floorAt(x, y)) return { ok: false, why: 'cannotDig' }
      if (!context.dig) return { ok: false, why: 'nothing' }
      const why = context.dig(x, y)
      return why ? { ok: false, why } : { ok: true }
    }
    case 'hammer':
      return hammerAt(context, command.x, command.y, command.slot)
    case 'release': {
      // A bug or a bee held, let go where the mouse is, within reach.
      const held = player.inventory.slots[command.slot]
      const item = held && held.count > 0 ? held.item : NO_ITEM
      if (item === NO_ITEM || (!bugOfItem(item) && !CATCHABLE_BEES.includes(getItem(item).key))) return { ok: false, why: 'notBug' }
      if (!isWithinReach(player.position, floorDiv(command.x, SUB), floorDiv(command.y, SUB))) return { ok: false, why: 'reach' }
      if (!context.release?.(item, command.x, command.y)) return { ok: false, why: 'cannotRelease' }
      takeFromSlot(player.inventory, command.slot, 1)
      return { ok: true }
    }
    case 'cast':
      return cast(context, command.id, command.slot)
    case 'wrench': {
      // One of a pipe's ends set with a wrench (see `useWrench` in pipes.ts).
      const pipe = world.entity(command.id)
      if (!pipe) return { ok: false, why: 'missing' }
      if (pipe.kind !== 'pipe') return { ok: false, why: 'notPipe' }
      if (!isWithinReach(player.position, pipe.x, pipe.y)) return { ok: false, why: 'reach' }
      if (toolIn(player.inventory, command.slot) !== 'wrench') return { ok: false, why: 'noWrench' }
      const why = useWrench(world, pipe, command.dir, context.emit)
      return why ? { ok: false, why } : { ok: true }
    }
    case 'warp': {
      // From a waystone the player is near (within WAYSTONE_REACH) to another, which the room carries out (see
      // GameRoom.stepWarps).
      const from = world.entity(command.id)
      if (!from || from.kind !== 'waystone') return { ok: false, why: 'missing' }
      if (!nearWaystone(player.position, from.x, from.y)) return { ok: false, why: 'reach' }
      const to = world.entity(command.to)
      if (!to || to.kind !== 'waystone' || to.id === from.id) return { ok: false, why: 'noWaystone' }
      if (player.warp) return { ok: false, why: 'warping' }
      // Not into the fog over the far islands, without truesight.
      if (!player.truesight && isFoggedAt(context.terrain, to.x, to.y)) return { ok: false, why: 'fogged' }
      player.warp = { from: from.id, to: to.id, at: context.tick }
      context.onWarp?.(from, to)
      return { ok: true }
    }
    case 'pvp':
    case 'items':
    case 'dayNight':
    case 'setTime':
    case 'clockSpeed':
    case 'fly':
      // A setting of the room's (or flying, the host's): the room runs it (see GameRoom.run).
      return { ok: false, why: 'notHost' }
    case 'pet':
      // The player's pet: the room's pets run it (see GameRoom.run).
      return { ok: false, why: 'noPet' }
    case 'give': {
      // Out of nothing, while the host has item spawning on: as many as fit.
      if (!context.itemSpawning) return { ok: false, why: 'noSpawning' }
      if (!ITEMS.some((item) => item.id === command.item)) return { ok: false, why: 'nothing' }
      const added = addItems(player.inventory, command.item, command.count)
      return added > 0 ? { ok: true, moved: added } : { ok: false, why: 'inventoryFull' }
    }
    case 'respawn':
      // The room runs it (see GameRoom.run): it moves the player.
      return { ok: false, why: 'nothing' }
    case 'slot': {
      const from = slotSide(context, command.from.id, command.from.i)
      if ('why' in from) return { ok: false, why: from.why }
      const to = command.to.id === command.from.id ? from : slotSide(context, command.to.id)
      if ('why' in to) return { ok: false, why: to.why }
      if (!moveBetween(from.inv, command.from.i, from.limit, to.inv, command.to.i, to.limit, command.count)) return { ok: false, why: 'nothing' }
      from.commit()
      if (to !== from) to.commit()
      return { ok: true }
    }
    case 'drop': {
      if (!context.drops) return { ok: false, why: 'nothing' }
      const from = slotSide(context, command.from.id, command.from.i)
      if ('why' in from) return { ok: false, why: from.why }
      const slot = from.inv.slots[command.from.i]
      if (!slot || slot.count === 0) return { ok: false, why: 'nothing' }
      const item = slot.item
      const count = takeFromSlot(from.inv, command.from.i, command.count)
      from.commit()
      const spot = dropSpot(player.position, command, context.drops.solid)
      context.emit({ t: 'drop+', d: dropToState({ id: context.drops.nextId(), item, count, x: spot.x, y: spot.y, born: context.tick }) })
      return { ok: true }
    }
    case 'punch': {
      const entity = world.entity(command.id)
      if (!entity) return { ok: false, why: 'missing' }
      if (!isHittable(entity)) return { ok: false, why: 'notPlant' }
      if (!isWithinReach(player.position, entity.x, entity.y)) return { ok: false, why: 'reach' }
      // Picking crops is not a punch: a whole field can be harvested as fast as the mouse goes over it. Nor is taking a
      // dried hide off a drying rack (done with a right click as well as a hit).
      const harvest = (entity.kind === 'plot' && entity.crop !== 0) || (entity.kind === 'rack' && entity.inv.slots[RACK_OUTPUT].count > 0)
      if (!harvest && context.tick - player.lastPunchTick < PUNCH_COOLDOWN_TICKS) return { ok: false, why: 'tooSoon' }
      const result = hit(context, entity, toolIn(player.inventory, command.slot), weaponIn(player.inventory, command.slot))
      if ('refused' in result) return { ok: false, why: result.refused }
      if (!harvest) player.lastPunchTick = context.tick
      const middle = tileMiddle(entity.x, entity.y)
      return { ok: true, moved: giveDrops(context, middle, entity.id, result.drops) }
    }
    case 'craft': {
      // Made by hand, it takes the recipe's time (see `handCraft`): it waits its turn behind any others asked for.
      const recipe = getRecipe(command.recipe)
      if (!recipe) return { ok: false, why: 'noRecipe' }
      if (!canAfford(player.inventory, recipe)) return { ok: false, why: 'lacking' }
      const queue = (player.crafting ??= [])
      if (queue.length >= HAND_CRAFT_QUEUE) return { ok: false, why: 'busy' }
      if (queue.length === 0) player.craftingTicks = 0
      queue.push(recipe.id)
      return { ok: true }
    }
    case 'work': {
      // The stump and the workbench work alike (see stations.ts): the recipe picked, with the tool it needs.
      const entity = world.entity(command.id)
      if (!entity) return { ok: false, why: 'missing' }
      if (entity.kind === 'altar') return startRitual(context, entity, command.recipe)
      if (entity.kind === 'loom') return pickWeave(context, entity, command.recipe)
      if (!isStation(entity)) return { ok: false, why: 'noInventory' }
      if (!isWithinReach(player.position, entity.x, entity.y)) return { ok: false, why: 'reach' }
      const recipe = STATION_RECIPES[entity.kind][command.recipe]
      if (!recipe) return { ok: false, why: 'noRecipe' }
      // Making something else: that carries on, and this does not start.
      if (entity.active !== 0 && entity.recipe !== 0 && entity.recipe !== recipe.index + 1) return { ok: false, why: 'busy' }
      const inv = cloneInventory(entity.inv)
      const mine = cloneInventory(player.inventory)
      // The tool it needs goes into the tool slot from the player's things (not used up), and whatever tool was there
      // goes back to the player: a knife there and planks picked, the knife comes out and an axe goes in.
      let lent: ItemId | undefined
      if (!stationHasTool(entity.kind, inv, recipe)) {
        const toolSlot = STATION_LAYOUT[entity.kind].tool
        const from = mine.slots.findIndex((slot) => slot.count > 0 && fitsTool(recipe, slot.item))
        if (from < 0) return { ok: false, why: 'needsTool' }
        const old = inv.slots[toolSlot]
        if (old.count > 0 && addItems(mine, old.item, old.count) < old.count) return { ok: false, why: 'full' }
        inv.slots[toolSlot] = { item: mine.slots[from].item, count: 1 }
        lent = mine.slots[from].item
        takeFromSlot(mine, from, 1)
      }
      if (!stationCan(entity.kind, inv, recipe, stationTankOf(entity))) return { ok: false, why: 'noWork' }
      player.inventory.slots = mine.slots
      // The same recipe again keeps how far it had got; another starts afresh.
      const same = entity.recipe === recipe.index + 1
      context.emit({ t: 'set', e: withMachine({ ...entity, inv }, { recipe: recipe.index + 1, progress: same ? entity.progress : 0, active: 1 }) })
      // The tool it put in goes back to them when they leave (if it is still there, and they have room).
      if (lent !== undefined) context.onToolLent?.(entity.id, lent)
      // Pressing Craft is being at it.
      player.using = entity.id
      context.onWork?.(entity.id)
      return { ok: true }
    }
    case 'machine': {
      const entity = world.entity(command.id)
      if (!entity) return { ok: false, why: 'missing' }
      if (!isWithinReach(player.position, entity.x, entity.y)) return { ok: false, why: 'reach' }
      if ((entity.kind === 'campfire' || entity.kind === 'oven' || entity.kind === 'kiln' || entity.kind === 'heater') && (command.action === 'light' || command.action === 'douse')) {
        const fuel = entity.inv.slots[CAMPFIRE_FUEL]
        if (command.action === 'light' && (fuel.count === 0 || !getItem(fuel.item).fuel) && entity.burn <= 0) return { ok: false, why: 'noFuel' }
        // Put out, it takes no more fuel, but what it has caught burns on to the end (see `isBurning`).
        context.emit({ t: 'set', e: withMachine(entity, { lit: command.action === 'light' ? 1 : 0 }) })
        return { ok: true }
      }
      if (entity.kind === 'barrel' && (command.action === 'seal' || command.action === 'unseal')) {
        context.emit({ t: 'set', e: withMachine(entity, { sealed: command.action === 'seal' ? 1 : 0 }) })
        return { ok: true }
      }
      return { ok: false, why: 'nothing' }
    }
    case 'apply':
      return apply(context, command.x, command.y, command.slot)
    case 'use':
      player.using = command.id
      player.handOpen = command.hand === true
      // Closing the inventory (or opening something else in its place) calls off everything being made by hand.
      if (!player.handOpen && player.crafting) {
        player.crafting.length = 0
        player.craftingTicks = 0
      }
      return { ok: true }
    case 'toggle': {
      const gate = world.entity(command.id)
      if (!gate) return { ok: false, why: 'missing' }
      // A gate, or a wooden door.
      if (gate.kind !== 'gate' && gate.kind !== 'wood-door') return { ok: false, why: 'nothing' }
      if (!isWithinReach(player.position, gate.x, gate.y)) return { ok: false, why: 'reach' }
      // Shut it if it looks open now, open it if it looks shut.
      const open = gateIsOpen(gate, context.players?.() ?? [player.position])
      context.emit({ t: 'set', e: { id: gate.id, kind: gate.kind, x: gate.x, y: gate.y, dir: gate.dir, hp: gate.hp, mode: open ? GATE_SHUT : GATE_OPEN } })
      return { ok: true }
    }
    case 'place': {
      // A raft goes on water, its middle at the point asked for (else the tile's middle), if it fits there, on the
      // player's rope.
      const holding = player.inventory.slots[command.slot]
      if (holding && holding.count > 0 && isRaftItem(holding.item)) {
        const at = command.at ?? { x: command.x * SUB + SUB / 2, y: command.y * SUB + SUB / 2 }
        if (!isWithinReach(player.position, floorDiv(at.x, SUB), floorDiv(at.y, SUB))) return { ok: false, why: 'reach' }
        if (!context.rafts?.place(at.x, at.y)) return { ok: false, why: 'raftWater' }
        takeFromSlot(player.inventory, command.slot, 1)
        return { ok: true }
      }
      const check = checkPlace(world, player.position, player.inventory, command.slot, command.x, command.y, context.terrain)
      if (!check.ok) return check
      const held = player.inventory.slots[command.slot]
      if ('sow' in check) {
        const plot = world.entity(check.sow)
        const crop = cropOfSeed(held.item)
        if (!plot || plot.kind !== 'plot' || !crop) return { ok: false, why: 'notPlaceable' }
        takeFromSlot(player.inventory, command.slot, 1)
        const sown = entityToState(plot)
        if (sown.kind === 'plot') context.emit({ t: 'set', e: { ...sown, crop: crop.id, growth: 0 } })
        return { ok: true }
      }
      const placing = held.item
      takeFromSlot(player.inventory, command.slot, 1)
      // A floor laid over a tuft of grass covers it: the tuft is gone.
      const covered = isFloorKind(check.kind) ? world.entityAt(command.x, command.y) : undefined
      if (covered?.kind === 'grass') context.emit({ t: 'remove', id: covered.id })
      // Facing the way it was turned, if it turns (see `rotatable`).
      const placed = createEntity(context.nextEntityId(), check.kind, command.x, command.y, command.dir ?? 0, NO_ITEM)
      // An unfired brick put down is a stack of bricks with it in.
      if (placed.kind === 'bricks') putIn(placed.inv, BRICKS_SLOT, placing, 1)
      // An ingot mold put down holds itself, until metal is poured into it.
      if (placed.kind === 'mold') putIn(placed.inv, CASTING_SLOT, placing, 1)
      context.emit({ t: 'add', e: entityToState(placed) })
      return { ok: true }
    }
    case 'attack':
      if (!context.combat) return { ok: false, why: 'nothing' }
      return context.combat.attack(context, command)
    case 'charge':
      context.player.chargeFrom = context.tick
      return { ok: true }
    case 'interact':
      if (!context.animals) return { ok: false, why: 'animalGone' }
      return context.animals.interact(context, command.animal, command.slot)
    case 'raftRope':
      if (!context.rafts) return { ok: false, why: 'raftGone' }
      return context.rafts.rope(command.raft, command.slot)
    case 'tie':
    case 'untie': {
      // A fence holds one animal or raft on a rope (see `fencePost`): tied from the fence, untied at it.
      const fence = world.entity(command.fence)
      if (!fence || fence.kind !== 'fence') return { ok: false, why: 'missing' }
      if (!isWithinReach(player.position, fence.x, fence.y)) return { ok: false, why: 'reach' }
      if (command.k === 'untie') {
        if (context.animals?.untie(context, fence.id) || context.rafts?.untie(fence.id)) return { ok: true }
        return { ok: false, why: 'notTied' }
      }
      if (context.animals?.tiedTo(fence.id) || context.rafts?.tiedTo(fence.id)) return { ok: false, why: 'postTaken' }
      if (command.animal !== undefined) return context.animals ? context.animals.tie(context, command.animal, fence) : { ok: false, why: 'animalGone' }
      if (command.raft !== undefined) return context.rafts ? context.rafts.tie(command.raft, fence) : { ok: false, why: 'raftGone' }
      return { ok: false, why: 'nothing' }
    }
  }
}

// How many hand recipes a player can have waiting at once.
const HAND_CRAFT_QUEUE = 100

// A mechanical loom's recipe picked (see steam.ts): it makes it by itself from then on, while it has what it takes and
// the steam (what it takes was put in by the page first, as at a station). Not while it is weaving another.
function pickWeave(context: CommandContext, loom: Extract<Entity, { kind: 'loom' }>, index: number): CommandOutcome {
  if (!isWithinReach(context.player.position, loom.x, loom.y)) return { ok: false, why: 'reach' }
  const recipe = LOOM_RECIPES[index]
  if (!recipe) return { ok: false, why: 'noRecipe' }
  if (loom.recipe === recipe.index + 1) return { ok: true }
  if (loom.progress > 0 && loomState(loom) === 'weaving') return { ok: false, why: 'busy' }
  context.emit({ t: 'set', e: withMachine(loom, { recipe: recipe.index + 1, progress: 0 }) })
  return { ok: true }
}

// A tick of a player's hand crafting, which only goes on while their inventory is open (`handOpen`; closing it calls
// the lot off: see 'use'): the first recipe waiting is made once its time (`ticks`, at PLAYER_CRAFT_SPEED) has gone into it, from
// what they have then, and the next is started. If they no longer have what it needs, or room for it, the rest is let
// go. Gives what went wrong, if anything did.
export function handCraft(player: CommandContext['player']): 'lacking' | 'full' | undefined {
  const queue = player.crafting
  if (!queue || queue.length === 0 || !player.handOpen) return undefined
  const recipe = getRecipe(queue[0])
  player.craftingTicks = (player.craftingTicks ?? 0) + 1
  if (recipe && player.craftingTicks < Math.ceil(recipe.ticks / PLAYER_CRAFT_SPEED)) return undefined
  const why = recipe ? craftIn(player.inventory, recipe) : undefined
  if (why) {
    queue.length = 0
    return why
  }
  queue.shift()
  player.craftingTicks = 0
  return undefined
}

// Using what is in a slot on a tile (a right click with it):
// - on a building with a tank (see tanks.ts: a barrel, the alchemy table, a boiler, a well): a full bucket is poured
//   into it, where it takes that liquid and has room; an empty one is filled from it, with what it holds;
// - a bucket of water waters a plot;
// - an empty bucket fills at a pond with fresh water, at the sea with salt water; a full one is emptied on bare ground.
function apply(context: CommandContext, x: number, y: number, slot: number): CommandOutcome {
  const { world, player } = context
  const held = player.inventory.slots[slot]
  if (!held || held.count === 0) return { ok: false, why: 'nothing' }
  if (!isWithinReach(player.position, x, y)) return { ok: false, why: 'reach' }
  const item = getItem(held.item)
  const target = world.entityAt(x, y)
  const swap = (key: string): void => {
    held.item = itemId(key)
    held.count = 1
  }
  // Emptying what is held: a bucket (a tool) is left empty; anything else that holds a liquid is used up.
  const emptied = (): void => {
    if (item.category === 'tool') swap('bucket')
    else takeFromSlot(player.inventory, slot, 1)
  }
  if (target && takesBuckets(target.kind)) {
    if (!item.bucket) return { ok: false, why: 'cannotApply' }
    // (Worked out on a copy, sent as the building now; a well's water never runs out, so a well is left as it is.)
    const changed = { ...target }
    if (item.bucket === 'empty') {
      const from = drawFrom(target)
      if (typeof from === 'string') return { ok: false, why: from }
      const liquid = tankLiquid(target, from)
      const filled = bucketFor(liquid)
      // A liquid kept in a bucket fills it; one that is its own item comes out as that, leaving the bucket.
      if (getItem(filled).category === 'tool') swap(getItem(filled).key)
      else if (addItems(player.inventory, filled, 1) === 0) return { ok: false, why: 'inventoryFull' }
      if (from.field) {
        fillTank(changed, from, liquid, -1)
        context.emit({ t: 'set', e: entityToState(changed) })
      }
      return { ok: true }
    }
    const liquid = liquidIn(held.item)
    const into = pourInto(target, liquid)
    if (typeof into === 'string') return { ok: false, why: into }
    fillTank(changed, into, liquid, 1)
    emptied()
    context.emit({ t: 'set', e: entityToState(changed) })
    return { ok: true }
  }
  if (target?.kind === 'plot' && item.bucket === 'water') {
    const state = entityToState(target)
    if (state.kind !== 'plot') return { ok: false, why: 'cannotApply' }
    swap('bucket')
    context.emit({ t: 'set', e: { ...state, water: 100 } })
    return { ok: true }
  }
  // An empty bucket fills at a pond with fresh water, and at the sea with salt water.
  if (!target && item.bucket === 'empty' && waterAt(context.terrain, x, y)) {
    swap(isSeaAt(context.terrain, x, y) ? 'salt-water-bucket' : 'water-bucket')
    return { ok: true }
  }
  // A bucket of anything is emptied out on bare ground.
  if (!target && item.bucket && item.bucket !== 'empty' && !waterAt(context.terrain, x, y)) {
    emptied()
    return { ok: true }
  }
  return { ok: false, why: 'cannotApply' }
}
