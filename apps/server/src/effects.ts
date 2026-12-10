import { TPS, type EffectKind, type FoodEffect, type ItemId, type StreamEvent } from '../../../packages/shared/src/index.ts'

// What a player has eaten that is still working on them (see `effect` in items.ts and data/food.json): health back
// over a while (`regen`), more armour (`armor`) or health lost through any armour (`poison`). A creature can have
// them too (see CreatureSet.afflict: a mushroom guy's bite poisons). At most one of each kind
// at once: eating another of a kind while one is on takes its place, from the start (see the `eat` command). None of it
// is saved, and a knock-out ends it all.

export type ActiveEffect = {
  kind: EffectKind
  // The food it came from (the pages draw its picture).
  item: ItemId
  // How much a second (health), or of armour.
  amount: number
  // The tick it wears off on, and how many ticks it lasts all told.
  until: number
  ticks: number
  // Health (in hundredths) owed but not yet whole (regen and poison go a whole point at a time).
  carry: number
  // On a creature: the player it is from (whose pet bit it), who it goes for; 0 for nobody.
  by?: number
}

export type HasEffects = { effects?: ActiveEffect[] }

// The effect of a kind on a player, if one is on them.
export function effectOn(player: HasEffects, kind: EffectKind): ActiveEffect | undefined {
  return player.effects?.find((effect) => effect.kind === kind)
}

// Puts what a food does on a player, from tick `tick`.
export function addEffect(player: HasEffects, item: ItemId, effect: FoodEffect, tick: number): void {
  const list = (player.effects ??= []).filter((on) => on.kind !== effect.kind)
  list.push({ kind: effect.kind, item, amount: effect.amount, until: tick + effect.ticks, ticks: effect.ticks, carry: 0 })
  player.effects = list
}

// How much armour what a player ate gives them now.
export function armorFromEffects(player: HasEffects): number {
  return effectOn(player, 'armor')?.amount ?? 0
}

// Poison hurts every POISON_EVERY ticks (twice a second), all that has come due since at once.
export const POISON_EVERY = TPS / 2

// A tick of a player's effects: regen heals (a point at a time, as each whole point comes due) and poison hurts (every
// POISON_EVERY ticks, what has come due since), and what has run out wears off. `heal` and `hurt` change their health; gives whether any wore off.
export function stepEffects(player: HasEffects, tick: number, heal: (amount: number) => void, hurt: (amount: number) => void): boolean {
  const effects = player.effects
  if (!effects || effects.length === 0) return false
  for (const effect of effects) {
    if (effect.kind === 'armor') continue
    // Hundredths of a point a tick: a point every TPS * 100 / (amount * 100) ticks.
    effect.carry += Math.round(effect.amount * 100)
    if (effect.kind === 'poison' && (tick - (effect.until - effect.ticks)) % POISON_EVERY !== 0) continue
    const whole = Math.floor(effect.carry / (100 * TPS))
    if (whole <= 0) continue
    effect.carry -= whole * 100 * TPS
    if (effect.kind === 'regen') heal(whole)
    else hurt(whole)
  }
  const left = effects.filter((effect) => tick < effect.until)
  if (left.length === effects.length) return false
  player.effects = left
  return true
}

// What the player's page is told of their effects (see `effects` in protocol.ts).
export function effectsEvent(player: HasEffects, tick: number): StreamEvent {
  return { k: 'effects', list: (player.effects ?? []).map((effect) => [effect.kind, effect.item, Math.max(0, effect.until - tick), effect.ticks]) }
}
