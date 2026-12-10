import { ARMOR_SETS, bugOfItem, getItem, isLunchbox, lunchboxLines, petOf, TPS, TRUESIGHT_HEALTH, WEAPONS, type ArmorSet, type ItemId } from '../../../../packages/shared/src/index.ts'
import { lunchboxContents } from '../game/lunchbox.ts'

// What the tooltip over an item says: its name, and under it its numbers. A weapon (or tool) its damage; food how much
// health it gives back (at once, a potion; or a second, for how long), the armour it gives or the poison in it (for how
// long), or what it takes, and truesight; armour its warmth and defense, and the set it is part of: its name,
// its pieces and what wearing them all gives. A crucible what is in it, and a lunchbox (as far as the page knows). A
// pet where it goes, and its damage.
export function itemTip(item: ItemId): string {
  const def = getItem(item)
  const lines = [def.name]
  const weapon = WEAPONS.get(def.key)
  if (weapon) lines.push(`Damage: ${weapon.damage}`)
  if (def.heals) lines.push(`Heals: ${def.heals} (a potion)`)
  if (def.effect) {
    const seconds = `${Math.round(def.effect.ticks / TPS)} s`
    if (def.effect.kind === 'regen') lines.push(`Heals: ${def.effect.amount} a second for ${seconds}`)
    else if (def.effect.kind === 'armor') lines.push(`Armour: +${def.effect.amount} for ${seconds}`)
    else lines.push(`Poison: ${def.effect.amount} a second for ${seconds}`)
  }
  if (def.hurts) lines.push(`Hurts: ${def.hurts}`)
  const bug = bugOfItem(item)
  if (bug) lines.push(`Bait: ${bug.bait}`)
  const pet = petOf(item)
  if (pet) lines.push('Pet: goes in the pet slot', `Damage: ${pet.damage}${pet.poison ? ` and poison, ${pet.poison.perSecond} a second for ${Math.round(pet.poison.ticks / TPS)} s` : ''}`)
  if (def.truesight) lines.push('Truesight')
  if (def.truesight && TRUESIGHT_HEALTH > 0) lines.push(`+${TRUESIGHT_HEALTH} max health`)
  if (def.armor) {
    lines.push(`Cold protection: +${def.armor.warmth}°C`)
    lines.push(`Armour: ${def.armor.defense}`)
  }
  if (def.crucible) lines.push(...crucibleLines(def.crucible))
  if (isLunchbox(item)) lines.push(...lunchboxLines(lunchboxContents(item)))
  for (const set of ARMOR_SETS) {
    if (!set.pieces.includes(item)) continue
    lines.push(`${set.name} set: ${set.pieces.map((piece) => getItem(piece).name).join(', ')}`)
    for (const effect of setEffects(set)) lines.push(`  Set bonus: ${effect}`)
  }
  return lines.join('\n')
}

// What is in a crucible: each thing, and how many; or, molten, how many ingots' worth.
function crucibleLines(holds: { contents: readonly ItemId[]; molten: ItemId; amount: number }): string[] {
  if (holds.amount > 0) return [`${holds.amount} × ${getItem(holds.molten).name}`]
  const counts = new Map<ItemId, number>()
  for (const item of holds.contents) counts.set(item, (counts.get(item) ?? 0) + 1)
  return [...counts].map(([item, count]) => `${count} × ${getItem(item).name}`)
}

// What wearing a whole set gives, in words.
function setEffects(set: ArmorSet): string[] {
  const effects: string[] = []
  if (set.attack) effects.push(`+${set.attack} damage`)
  if (set.health) effects.push(`+${set.health} max health`)
  if (set.healOnHit) effects.push(`+${set.healOnHit} health on hit`)
  if (set.armor) effects.push(`+${set.armor} armour`)
  return effects
}
