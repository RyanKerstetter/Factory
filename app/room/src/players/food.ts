import {
  addItems,
  getItem,
  NO_ITEM,
  takeFromSlot,
  type Refusal,
  playerMaxHealth,
  FOOD_COOLDOWN_TICKS,
  FOOD_SLOT,
  foodCoolsDown,
  isFood,
  isPotion,
  isLunchbox,
  fitsLunchbox,
  lunchData,
  lunchOf,
  setSlot,
  type ItemDef,
  type Slot,
  stackLimit,
  HOTBAR_SLOTS,
} from '@factory/shared'
import type { CommandContext, CommandOutcome } from '../commands/command-context.ts'
import { addEffect } from '../combat/effects.ts'

// Eating, and the lunchbox: what food does to whoever eats it (health back at once, or a soup's or a potion's effect
// over a while: health, armour, poison; truesight: see food.json), and a lunchbox's food put in, taken out and eaten
// all at once (see lunchbox.ts).

// Eats what is in a slot (the `eat` command): from the food slot (F), or the hotbar slot held (the attack button). A
// lunchbox held is everything in it.
export function eat(context: CommandContext, slot: number): CommandOutcome {
  const { player } = context
  if (slot !== FOOD_SLOT && slot >= HOTBAR_SLOTS) return { ok: false, why: 'notFood' }
  const held = player.inventory.slots[slot]
  if (held && held.count > 0 && slot !== FOOD_SLOT && isLunchbox(held.item)) return eatLunchbox(context, held)
  const food = held && held.count > 0 ? getItem(held.item) : undefined
  if (!food || !isFood(food.id) || player.health === undefined) return { ok: false, why: 'notFood' }
  // A potion is drunk from the hand, never from the food slot (one left there from before stays, to be taken out).
  if (slot === FOOD_SLOT && isPotion(food.id)) return { ok: false, why: 'potionInFoodSlot' }
  const why = eatOne(context, food)
  if (why) return { ok: false, why }
  takeFromSlot(player.inventory, slot, 1)
  return { ok: true }
}

// Eats one of a food, if the player can now (else why not): food that hurts (a truesight flesh) not if it would knock
// them out. Food that works at once once every FOOD_COOLDOWN_TICKS, whatever it is (see `foodCoolsDown`), and food that
// only heals not at full health (it would be wasted); what works for a while (a soup, a potion) whenever. What works
// for a while (a soup, a potion) can be taken while one of its kind still is: it takes that one's place, from the start
// (see addEffect). What it does is done here; taking it from where it was is for the caller.
function eatOne(context: CommandContext, food: ItemDef): Refusal | undefined {
  const { player } = context
  if (player.health === undefined || !isFood(food.id)) return 'notFood'
  if (food.hurts && player.health - food.hurts <= 0) return 'wouldKill'
  if (foodCoolsDown(food.id)) {
    if (food.heals && !food.effect && !food.hurts && player.health >= playerMaxHealth(player.inventory, player.truesight)) return 'fullHealth'
    // A couple of ticks' grace, as for attacks: the page times the cooldown by its own clock.
    if (context.tick + 2 < (player.foodReadyAt ?? 0)) return 'eatTooSoon'
    player.foodReadyAt = context.tick + FOOD_COOLDOWN_TICKS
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
// eaten now (see `eatOne`: a second food, before the cooldown is over), which stays in it. Refused, with the first
// reason, if nothing could be.
function eatLunchbox(context: CommandContext, held: Slot): CommandOutcome {
  const contents = lunchOf(held)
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
  setSlot(held, held.item, 1, lunchData(contents))
  return { ok: true }
}

// The lunchbox in a player's slot (its panel): up to `count` of what is in their slot `i` put in (`put`: into its slot
// `to` if given, else onto its stacks of that and into its first empty slots), or up to `count` of its slot `i` taken
// out (`take`), into their inventory. What it holds is what it carries (see lunchbox.ts): emptied, it carries nothing.
export function useLunchbox(context: CommandContext, slot: number, action: 'put' | 'take', i: number, count: number, to: number | undefined): CommandOutcome {
  const { inventory } = context.player
  const held = inventory.slots[slot]
  if (!held || held.count === 0 || !isLunchbox(held.item)) return { ok: false, why: 'noLunchbox' }
  const contents = lunchOf(held)
  if (action === 'put') {
    const from = inventory.slots[i]
    if (!from || from.count === 0 || i === slot) return { ok: false, why: 'nothing' }
    if (!fitsLunchbox(from.item)) return { ok: false, why: 'notLunchFood' }
    const item = from.item
    const wanted = Math.min(count, from.count)
    let put: number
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
    setSlot(held, held.item, 1, lunchData(contents))
    return { ok: true, moved: put }
  }
  const from = contents.slots[i]
  if (!from || from.count === 0) return { ok: false, why: 'nothing' }
  const moved = addItems(inventory, from.item, Math.min(count, from.count))
  if (moved === 0) return { ok: false, why: 'inventoryFull' }
  takeFromSlot(contents, i, moved)
  setSlot(held, held.item, 1, lunchData(contents))
  return { ok: true, moved }
}
