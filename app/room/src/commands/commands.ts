import {
  CASTING_SLOT,
  addItems,
  roomFor,
  cloneInventory,
  moveBetween,
  plainLimit,
  slotLimitIn,
  type SlotLimit,
  BUILDINGS,
  checkTile,
  checkPlace,
  canAfford,
  craftIn,
  PLAYER_CRAFT_SPEED,
  createEntity,
  cropOfSeed,
  dropToState,
  entityToState,
  bucketFor,
  liquidIn,
  waterAt,
  isSeaAt,
  isInDungeons,
  STATION_LAYOUT,
  getItem,
  getRecipe,
  hasInventory,
  weaponIn,
  inventoryTotals,
  isBeltLike,
  isClosed,
  isHittable,
  isNatural,
  isRaftItem,
  isFloorKind,
  floorDiv,
  isWithinReach,
  isStation,
  ITEMS,
  itemId,
  linkSpecsFor,
  linkToState,
  NO_ITEM,
  PUNCH_COOLDOWN_TICKS,
  RACK_OUTPUT,
  BRICKS_SLOT,
  putIn,
  SUB,
  takeFromSlot,
  transferItems,
  toolIn,
  type BuildingKind,
  type Command,
  type Direction,
  type Entity,
  type Inventory,
  type ItemId,
  type Refusal,
  setSlot,
  sameKind,
  ALTAR_CORE,
  BUGS,
  bugOfItem,
  CATCHABLE_BEES,
  dugGroundAt,
  stackLimit,
  HOTBAR_SLOTS,
  CHEST_NAME_LENGTH,
  tileMiddle,
  isFoggedAt,
  nearWaystone,
  drawFrom,
  fillTank,
  pourInto,
  takesBuckets,
  tankLiquid,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from './command-context.ts'
import { byRule, poursOn } from './building-rules.ts'
import { dropSpot, giveDrops } from '../combat/drops.ts'
import { eat, useLunchbox } from '../players/food.ts'
import { hammerAt, hit } from '../combat/hits.ts'
import { useCrucible } from '../buildings/metalwork.ts'
import { useWrench } from '../buildings/pipes.ts'
import { stoppedFor } from '../buildings/rituals.ts'

// The commands the room runs itself (see GameRoom.runRoomCommand), not on the world: what the player holds, going
// back to the spawn or their bed, their pet, flying, and the room's settings. Every other command is a WorldCommand,
// run by `runCommand`.
const ROOM_COMMANDS = ['hold', 'respawn', 'pet', 'fly', 'cast', 'reel', 'pvp', 'items', 'dayNight', 'setTime', 'clockSpeed'] as const satisfies ReadonlyArray<
  Command['k']
>
export type RoomCommand = Extract<Command, { k: (typeof ROOM_COMMANDS)[number] }>
export type WorldCommand = Exclude<Command, RoomCommand>
export function isRoomCommand(command: Command): command is RoomCommand {
  return (ROOM_COMMANDS as ReadonlyArray<string>).includes(command.k)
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
    limit: (index, item, data) => slotLimitIn(copy, index, item, data),
    commit: () => context.emit({ t: 'set', entity: entityToState(copy) }),
  }
}

// A slot moved from or to by hand (a `slot` or `drop` command): if it is a work station's tool slot, the tool there is
// the player's to look after, no longer one Craft lent it (as for `take` and `put`: see `onToolHandled`).
function handledTool(context: CommandContext, side: { id: number; i: number }): void {
  const station = side.id === 0 ? undefined : context.world.entity(side.id)
  if (station && isStation(station) && side.i === STATION_LAYOUT[station.kind].tool) context.onToolHandled?.(side.id)
}

// Puts a building down on a tile (already checked: see `checkTile`), facing `dir` if it turns, from the item
// `placing` (NO_ITEM: out of nothing): an unfired brick as a stack of bricks with it in, an ingot mold holding itself.
// And joins it to the factory round it (see `linkSpecsFor`: a belt hands on to what is in front of it, an extractor
// pulls from the inventory behind it), so whatever puts the factory's buildings down links them.
function putDown(context: CommandContext, kind: BuildingKind, x: number, y: number, dir: Direction, placing: ItemId): void {
  const { world } = context
  const placed = createEntity(context.nextEntityId(), kind, x, y, dir)
  if (placed.kind === 'bricks') putIn(placed.inv, BRICKS_SLOT, placing, 1)
  if (placed.kind === 'mold') putIn(placed.inv, CASTING_SLOT, placing, 1)
  context.emit({ t: 'add', entity: entityToState(placed) })
  const added = world.entity(placed.id)!
  for (const spec of linkSpecsFor(added, (tx, ty) => world.entityAt(tx, ty))) {
    context.emit({
      t: 'linkAdd',
      link: linkToState({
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
}

// Runs a command on the world for the player who asked (see CommandContext), as far as it can be: what it changes is
// emitted as world events (and done to the player's own things directly). Gives whether it was done, and why not.
export function runCommand(context: CommandContext, command: WorldCommand): CommandOutcome {
  const { world, player } = context
  switch (command.k) {
    case 'build': {
      // One of the factory's buildings out of nothing (no item puts a belt or an extractor down yet), only while the
      // host has item spawning on, as `give`.
      if (!context.itemSpawning) return { ok: false, why: 'noSpawning' }
      const why = checkTile(world, context.terrain, player.position, command.x, command.y, command.kind)
      if (why) return { ok: false, why }
      putDown(context, command.kind, command.x, command.y, command.dir, NO_ITEM)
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
        for (const { item, count, data } of inventoryTotals(entity.inv)) moved += addItems(player.inventory, item, count, data)
      }
      for (const link of world.linksOf(entity.id)) context.emit({ t: 'linkRemove', id: link.id })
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
      return moveItems(context, entity, command.k, command.item, command.max, command.slot)
    }
    case 'eat':
      return eat(context, command.slot)
    case 'chest': {
      const chest = world.entity(command.id)
      if (!chest || chest.kind !== 'chest') return { ok: false, why: 'missing' }
      if (!isWithinReach(player.position, chest.x, chest.y)) return { ok: false, why: 'reach' }
      const inv = cloneInventory(chest.inv)
      let moved = 0
      if (command.action === 'sort') {
        // Everything taken out, and put back in item order, each kind in as few stacks as it fits in (what carries
        // something on its own, after the plain ones of its item).
        const totals = inventoryTotals(inv)
        for (const slot of inv.slots) setSlot(slot, NO_ITEM, 0)
        for (const { item, count, data } of totals) addItems(inv, item, count, data)
      } else {
        // Each stack it has is topped up to a full stack from the player's things (not the hotbar, nor what they wear,
        // their ammunition or their potion), and no more: nothing goes into an empty slot.
        for (const slot of inv.slots) {
          if (slot.count === 0) continue
          for (let i = HOTBAR_SLOTS; i < player.inventory.slots.length; i++) {
            const mine = player.inventory.slots[i]
            if (mine.only !== undefined || mine.count === 0 || !sameKind(mine, slot)) continue
            const want = stackLimit(slot.item, inv.stack) - slot.count
            if (want <= 0) break
            const taken = takeFromSlot(player.inventory, i, want)
            slot.count += taken
            moved += taken
          }
        }
        if (moved === 0) return { ok: false, why: 'nothing' }
      }
      context.emit({ t: 'set', entity: entityToState({ ...chest, inv }) })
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
      context.emit({ t: 'set', entity: name ? { ...rest, name } : rest })
      return { ok: true }
    }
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
      if (!context.release(item, command.x, command.y)) return { ok: false, why: 'cannotRelease' }
      takeFromSlot(player.inventory, command.slot, 1)
      return { ok: true }
    }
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
      // Warps.step).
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
    case 'give': {
      // Out of nothing, while the host has item spawning on: as many as fit.
      if (!context.itemSpawning) return { ok: false, why: 'noSpawning' }
      if (!ITEMS.some((item) => item.id === command.item)) return { ok: false, why: 'nothing' }
      const added = addItems(player.inventory, command.item, command.count)
      return added > 0 ? { ok: true, moved: added } : { ok: false, why: 'inventoryFull' }
    }
    case 'slot': {
      const from = slotSide(context, command.from.id, command.from.i)
      if ('why' in from) return { ok: false, why: from.why }
      const to = command.to.id === command.from.id ? from : slotSide(context, command.to.id)
      if ('why' in to) return { ok: false, why: to.why }
      if (!moveBetween(from.inv, command.from.i, from.limit, to.inv, command.to.i, to.limit, command.count)) return { ok: false, why: 'nothing' }
      from.commit()
      if (to !== from) to.commit()
      handledTool(context, command.from)
      handledTool(context, command.to)
      return { ok: true }
    }
    case 'drop': {
      const from = slotSide(context, command.from.id, command.from.i)
      if ('why' in from) return { ok: false, why: from.why }
      const slot = from.inv.slots[command.from.i]
      if (!slot || slot.count === 0) return { ok: false, why: 'nothing' }
      const { item, data } = slot
      const count = takeFromSlot(from.inv, command.from.i, command.count)
      from.commit()
      handledTool(context, command.from)
      const spot = dropSpot(player.position, command, context.drops.solid)
      context.emit({
        t: 'dropAdd',
        drop: dropToState({ id: context.drops.nextId(), item, count, x: spot.x, y: spot.y, born: context.tick, ...(data ? { data } : {}) }),
      })
      return { ok: true }
    }
    case 'punch': {
      const entity = world.entity(command.id)
      if (!entity) return { ok: false, why: 'missing' }
      if (!isHittable(entity)) return { ok: false, why: 'notPlant' }
      if (!isWithinReach(player.position, entity.x, entity.y)) return { ok: false, why: 'reach' }
      return punchAt(context, entity, command.slot)
    }
    case 'craft': {
      // Made by hand, it takes the recipe's time (see `handCraft`): it waits its turn behind any others asked for.
      const recipe = getRecipe(command.recipe)
      if (!recipe) return { ok: false, why: 'noRecipe' }
      if (!canAfford(player.inventory, recipe)) return { ok: false, why: 'lacking' }
      const queue = player.crafting.queue
      if (queue.length >= HAND_CRAFT_QUEUE) return { ok: false, why: 'busy' }
      if (queue.length === 0) player.crafting.ticks = 0
      queue.push(recipe.number)
      return { ok: true }
    }
    // A recipe picked at a building, or one of its panel's buttons: its kind's rule (see building-rules.ts).
    case 'work':
      return byRule(context, 'work', command.id, command.recipe)
    case 'machine':
      return byRule(context, 'press', command.id, command.action)
    case 'apply':
      return apply(context, command.x, command.y, command.slot)
    case 'open':
      player.using = command.id
      player.crafting.open = command.hand === true
      // Closing the inventory (or opening something else in its place) calls off everything being made by hand.
      if (!player.crafting.open) {
        player.crafting.queue.length = 0
        player.crafting.ticks = 0
      }
      return { ok: true }
    case 'use':
      return byRule(context, 'use', command.id, command.slot)
    case 'place': {
      // A raft goes on water, its middle at the point asked for (else the tile's middle), if it fits there, on the
      // player's rope.
      const holding = player.inventory.slots[command.slot]
      if (holding && holding.count > 0 && isRaftItem(holding.item)) {
        const at = command.at ?? { x: command.x * SUB + SUB / 2, y: command.y * SUB + SUB / 2 }
        if (!isWithinReach(player.position, floorDiv(at.x, SUB), floorDiv(at.y, SUB))) return { ok: false, why: 'reach' }
        if (!context.rafts.place(at.x, at.y)) return { ok: false, why: 'raftWater' }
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
        if (sown.kind === 'plot') context.emit({ t: 'set', entity: { ...sown, crop: crop.id, growth: 0 } })
        return { ok: true }
      }
      const placing = held.item
      takeFromSlot(player.inventory, command.slot, 1)
      // A floor laid over a tuft of grass covers it: the tuft is gone.
      const covered = isFloorKind(check.kind) ? world.entityAt(command.x, command.y) : undefined
      if (covered?.kind === 'grass') context.emit({ t: 'remove', id: covered.id })
      // Facing the way it was turned, if it turns (see `rotatable`).
      putDown(context, check.kind, command.x, command.y, command.dir ?? 0, placing)
      return { ok: true }
    }
    case 'attack':
      return context.combat.attack(context, command)
    case 'charge':
      context.player.chargeFrom = context.tick
      return { ok: true }
    case 'interact':
      return context.animals.interact(context, command.animal, command.slot)
    case 'raftRope':
      return context.rafts.rope(command.raft, command.slot)
    case 'tie': {
      // A fence holds one animal or raft on a rope (see `fencePost`): tied from the fence (untied at it: see
      // building-uses.ts).
      const fence = world.entity(command.fence)
      if (!fence || fence.kind !== 'fence') return { ok: false, why: 'missing' }
      if (!isWithinReach(player.position, fence.x, fence.y)) return { ok: false, why: 'reach' }
      if (context.animals.tiedTo(fence.id) || context.rafts.tiedTo(fence.id)) return { ok: false, why: 'postTaken' }
      if (command.animal !== undefined) return context.animals.tie(context, command.animal, fence)
      if (command.raft !== undefined) return context.rafts.tie(command.raft, fence)
      return { ok: false, why: 'nothing' }
    }
  }
}

// How many hand recipes a player can have waiting at once.
const HAND_CRAFT_QUEUE = 100

// Items moved between the player's inventory and a building's (in reach, open to it: see `take` and `put`, and the
// building rules that put one thing in: building-uses.ts): up to `max` of `item` (0: every kind), from slot `slot`
// first. Worked out on a copy of the building; the moves are sent, and change the real one the same way.
export function moveItems(
  context: CommandContext,
  entity: Entity & { inv: Inventory },
  way: 'take' | 'put',
  item: ItemId,
  max: number,
  slot?: number,
): CommandOutcome {
  const closed = closedRefusal(entity)
  if (closed) return { ok: false, why: closed }
  const moves = transferItems(context.player.inventory, { ...entity, inv: cloneInventory(entity.inv) } as Entity, item, max, way, slot)
  let moved = 0
  for (const [what, count, data] of moves) {
    context.emit({
      t: 'inv',
      id: entity.id,
      item: what,
      delta: way === 'take' ? -count : count,
      ...(data ? { data } : {}),
      // (Out of the slot clicked first, as `transferItems` took it.)
      ...(way === 'take' && slot !== undefined ? { slot } : {}),
    })
    moved += count
    // A tool put into a work station by hand, or taken out, is the player's to look after: it is no longer one Craft
    // lent it.
    if (isStation(entity) && getItem(what).tool) context.onToolHandled?.(entity.id)
  }
  return moved > 0 ? { ok: true, moved } : { ok: false, why: 'nothing' }
}

// A hit with what is in slot `slot` on something hittable in reach (see hits.ts), what it drops landing round it.
// Picking crops is not a punch: a whole field can be harvested as fast as the mouse goes over it. Nor is taking a dried
// hide off a drying rack (done with a right click as well as a hit).
export function punchAt(context: CommandContext, entity: Entity, slot: number): CommandOutcome {
  const { player } = context
  const harvest = (entity.kind === 'plot' && entity.crop !== 0) || (entity.kind === 'rack' && entity.inv.slots[RACK_OUTPUT].count > 0)
  if (!harvest && context.tick - player.lastPunchTick < PUNCH_COOLDOWN_TICKS) return { ok: false, why: 'tooSoon' }
  const result = hit(context, entity, toolIn(player.inventory, slot), weaponIn(player.inventory, slot))
  if ('refused' in result) return { ok: false, why: result.refused }
  if (!harvest) player.lastPunchTick = context.tick
  return { ok: true, moved: giveDrops(context, tileMiddle(entity.x, entity.y), entity.id, result.drops) }
}

// A tick of a player's hand crafting, which only goes on while their inventory is open (`crafting.open`; closing it calls
// the lot off: see 'use'): the first recipe waiting is made once its time (`ticks`, at PLAYER_CRAFT_SPEED) has gone into it, from
// what they have then, and the next is started. If they no longer have what it needs, or room for it, the rest is let
// go. Gives what went wrong, if anything did.
export function handCraft(player: CommandContext['player']): 'lacking' | 'full' | undefined {
  const queue = player.crafting.queue
  if (queue.length === 0 || !player.crafting.open) return undefined
  const recipe = getRecipe(queue[0])
  player.crafting.ticks++
  if (recipe && player.crafting.ticks < Math.ceil(recipe.ticks / PLAYER_CRAFT_SPEED)) return undefined
  const why = recipe ? craftIn(player.inventory, recipe) : undefined
  if (why) {
    queue.length = 0
    return why
  }
  queue.shift()
  player.crafting.ticks = 0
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
  const swap = (key: string): void => setSlot(held, itemId(key), 1)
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
        context.emit({ t: 'set', entity: entityToState(changed) })
      }
      return { ok: true }
    }
    const liquid = liquidIn(held.item)
    const into = pourInto(target, liquid)
    if (typeof into === 'string') return { ok: false, why: into }
    fillTank(changed, into, liquid, 1)
    emptied()
    context.emit({ t: 'set', entity: entityToState(changed) })
    return { ok: true }
  }
  // A building with a rule of its own for a bucket poured on it (farmland: see building-rules.ts).
  if (target && poursOn(target.kind)) return byRule(context, 'pour', target.id, slot)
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
