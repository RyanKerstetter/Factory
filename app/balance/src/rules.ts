import { CHARGE_TICKS, DASH_TICKS, damageAfterArmor, LUNGE_SECONDS, PLAYER_MAX_HEALTH, PUSH_MAX, SUB, TPS } from '@factory/shared'

// The balance tool's rules: what a hit does and how many it takes, worked out from the data files as they are being
// edited (not from the game's own parsed data, which is read once), but by the game's own rules, which
// tests/balance-rules.test.ts checks against the game's reckoning:
// - a hit does its damage (and a whole set's attack, for a player's) less the armour of what it hits, never below 1
//   (`damageAfterArmor`), but for what goes through armour;
// - a player's armour is what they wear, a whole set's armour, their accessories' (each kind once) and the armour of
//   what they ate; their health the game's base, truesight's and a whole set's;
// - poison goes through armour, building up every tick and landing every half second, and a new hit starts it again
//   (as the room's combat/effects.ts has it).

// The data files the rules read, parsed, as the edit store has them now.
export type Data = {
  weapons: Record<string, unknown>
  items: ReadonlyArray<{ key: string; name: string; icon?: string }>
  ammo: Record<string, { poison?: number; seconds?: number }>
  mobs: Record<string, Record<string, unknown>>
  armor: Record<string, { slot: string; defense: number }>
  sets: Record<string, { name?: string; pieces: string[]; attack?: number; health?: number; armor?: number; healOnHit?: number }>
  accessories: Record<string, { armor?: number; regen?: number }>
  food: Record<string, Record<string, unknown>>
}

// A weapon in weapons.json, and one of its attacks, as far as the rules go.
type WeaponEntry = {
  name?: string
  ammo?: string | string[]
  catches?: boolean
  combo: AttackEntry[]
  charged?: AttackEntry
}
type AttackEntry = {
  style?: string
  kind?: string
  damage?: number
  windup?: number
  chain?: number
  cooldown?: number
  charge?: number
  range?: number
  air?: number
  lunge?: number
  lungeTime?: number
  lungeHit?: number
}

// One hit of a weapon: what it does, how long from the button to it and on until the next can be made (`ticks`), and
// where it is in weapons.json.
export type WeaponHit = { damage: number; ticks: number; path: string }

// One of a weapon's attacks, with what it shoots if it shoots: its combo (`kind` "plain"), or its charged one. `style`
// is what it looks like ("jab", "throw": a combo's, its first hit's); `hits` its hits (a combo's, one after the other),
// which in a fight go round again and again. `catches` is for one that catches rather than hurts (the bug net).
export type WeaponAttack = {
  id: string
  weapon: string
  name: string
  style: string
  kind: 'plain' | 'charged'
  catches?: true
  ammo?: string
  hits: WeaponHit[]
  poison?: { perSecond: number; ticks: number }
}

// One of a creature's attacks: everything in its file with a `damage`. `path` is where it is in the file.
export type CreatureAttack = { name: string; path: string; damage: number; throughArmor: boolean }

// What a player has on: armour by where it is worn, accessories, and what is working on them (food.json keys,
// truesight's too).
export type Loadout = { head?: string; body?: string; feet?: string; accessories: string[]; effects: string[] }

// What a player's loadout comes to, with how their armour and health are made up.
export type PlayerStats = {
  armor: number
  health: number
  attack: number
  regen: number
  healOnHit: number
  sets: string[]
  armorParts: { worn: number; set: number; accessories: number; effect: number }
  healthParts: { base: number; truesight: number; set: number }
}

// What can be working on a player: an effect a food or potion gives for a while (one of each kind at a time), or
// truesight (more health for good). `path` is where its amount is in food.json.
export type EffectChoice = { key: string; kind: 'armor' | 'regen' | 'poison' | 'truesight'; amount: number; path: string }

// How many hits a kill is worked out to at most.
export const KILL_CAP = 999

// The attacks that go through armour: a rule in the game's code, not its data (the room's frost-lich.ts).
const THROUGH_ARMOR: Readonly<Record<string, readonly string[]>> = { 'frost-lich': ['attack/blizzard'] }

// Poison lands every so many ticks (twice a second), all that has built up since (the room's POISON_EVERY).
const POISON_EVERY = TPS / 2

// Seconds as ticks, as the game reads them.
const ticks = (seconds: number | undefined): number => Math.round((seconds ?? 0) * TPS)

// A weapon's name: its item's, else its own (the fists), else its key.
export function weaponName(data: Data, key: string): string {
  return data.items.find((item) => item.key === key)?.name ?? (data.weapons[key] as WeaponEntry | undefined)?.name ?? key
}

// From the button to an attack's hit: its windup, or as far through its lunge as the hit comes if that is later (see
// `attackTiming` in weapons.ts).
function untilHit(attack: AttackEntry): number {
  const lunging = attack.lunge ? Math.round((attack.lungeHit ?? 1) * Math.max(1, ticks(attack.lungeTime ?? LUNGE_SECONDS))) : 0
  return Math.max(ticks(attack.windup), lunging)
}

// How often a charged attack can come, as the game lets it (`attackTicks` in weapons.ts, and the page's charging): its
// charge is held through the cooldown of the one before, so it comes every charge, or every windup, travel (a rush's or
// a leap's: `travelTicks`) and cooldown, whichever is longer. Seconds as the game reads them: a charge or a leap's air
// time at least a tick, a charge left out the game's own.
function chargedPace(attack: AttackEntry): number {
  const atLeastATick = (seconds: number): number => Math.max(1, ticks(seconds))
  const charge = attack.charge === undefined ? CHARGE_TICKS : atLeastATick(attack.charge)
  const travel =
    attack.kind === 'rush' || attack.kind === 'leap'
      ? Math.max(
          attack.kind === 'leap' && attack.air !== undefined ? atLeastATick(attack.air) : DASH_TICKS,
          Math.ceil(Math.round((attack.range ?? 0) * SUB) / PUSH_MAX),
        )
      : 0
  return Math.max(charge, (travel > 0 ? ticks(attack.windup) + travel : untilHit(attack)) + ticks(attack.cooldown))
}

// Every weapon's attacks, in weapons.json's order: its combo, then its charged one; one that shoots, once for each kind of ammo the weapon takes.
export function weaponAttacks(data: Data): WeaponAttack[] {
  const rows: WeaponAttack[] = []
  for (const [key, value] of Object.entries(data.weapons)) {
    if (!value || typeof value !== 'object') continue
    const weapon = value as WeaponEntry
    const ammo = weapon.ammo === undefined ? [] : [weapon.ammo].flat()
    const combo = weapon.combo ?? []
    // (The next of the combo comes its chain after a hit; after the last, the first again, its cooldown after.)
    const hit = (attack: AttackEntry, path: string, last: boolean): WeaponHit => ({
      damage: attack.damage ?? 0,
      ticks: Math.max(1, untilHit(attack) + ticks(last ? attack.cooldown : attack.chain)),
      path,
    })
    const steps = combo.map((attack, i) => hit(attack, `${key}/combo/${i}`, i === combo.length - 1))
    const attacks: Array<Pick<WeaponAttack, 'kind' | 'style' | 'hits'>> = []
    if (steps.length > 0) attacks.push({ kind: 'plain', style: combo[0].style ?? 'attack', hits: steps })
    if (weapon.charged) {
      const { damage = 0, kind = 'charged' } = weapon.charged
      const one = [{ damage, ticks: Math.max(1, chargedPace(weapon.charged)), path: `${key}/charged` }]
      attacks.push({ kind: 'charged', style: kind, hits: one })
    }
    for (const attack of attacks) {
      const { style, kind } = attack
      const base = { ...attack, weapon: key, name: weaponName(data, key), ...(weapon.catches === true ? { catches: true as const } : {}) }
      const shoots = style === 'shot' && ammo.length > 0 ? ammo : [undefined]
      for (const one of shoots) {
        const poison = one ? data.ammo[one] : undefined
        rows.push({
          ...base,
          id: `${key}:${kind}${one ? `:${one}` : ''}`,
          ...(one ? { ammo: one } : {}),
          ...(poison?.poison ? { poison: { perSecond: poison.poison, ticks: ticks(poison.seconds) } } : {}),
        })
      }
    }
  }
  return rows
}

// What an attack is called beside its weapon: "swing", "charged slam".
export const attackName = ({ kind, style }: WeaponAttack): string => (kind === 'plain' ? style : `${kind} ${style}`)

// Every attack in a creature's file: each object in it with a `damage`, in the file's order. The one at the top is
// named by its `kind` (else its key), one inside another by the keys under the top ("throw", "swing · sweep").
export function creatureAttacks(key: string, mob: Record<string, unknown>): CreatureAttack[] {
  const found: CreatureAttack[] = []
  const walk = (value: unknown, path: string[]): void => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return
    const fields = value as Record<string, unknown>
    if (typeof fields.damage === 'number') {
      const name = path.length === 1 ? (typeof fields.kind === 'string' ? fields.kind : path[0]) : path.slice(1).join(' · ')
      found.push({ name, path: path.join('/'), damage: fields.damage, throughArmor: THROUGH_ARMOR[key]?.includes(path.join('/')) ?? false })
    }
    for (const [name, one] of Object.entries(fields)) walk(one, [...path, name])
  }
  walk(mob, [])
  return found
}

// Everything that can be working on a player, in food.json's order.
export function effectChoices(data: Data): EffectChoice[] {
  const choices: EffectChoice[] = []
  for (const [key, food] of Object.entries(data.food)) {
    if (food.truesight === true && typeof food.maxHealth === 'number') {
      choices.push({ key, kind: 'truesight', amount: food.maxHealth, path: `${key}/maxHealth` })
      continue
    }
    for (const kind of ['armor', 'regen', 'poison'] as const) {
      const amount = food[kind]
      if (typeof amount === 'number') choices.push({ key, kind, amount, path: `${key}/${kind}` })
    }
  }
  return choices
}

// A loadout with an effect added to what is working on the player, taking the place of any of its kind (as one food's
// effect takes the place of another's in the game).
export function withEffect(loadout: Loadout, key: string, data: Data): Loadout {
  const choices = effectChoices(data)
  const kind = choices.find((choice) => choice.key === key)?.kind
  if (!kind) return loadout
  const kept = loadout.effects.filter((one) => one !== key && choices.find((choice) => choice.key === one)?.kind !== kind)
  return { ...loadout, effects: [...kept, key] }
}

// What a player's loadout comes to. A set counts only worn whole; an accessory kind only once; of the effects, only
// the last of each kind.
export function playerStats(data: Data, loadout: Loadout): PlayerStats {
  const worn = [loadout.head, loadout.body, loadout.feet].filter((key): key is string => key !== undefined && data.armor[key] !== undefined)
  const sets = Object.entries(data.sets).filter(([, set]) => set.pieces.length > 0 && set.pieces.every((piece) => worn.includes(piece)))
  const sum = (pick: (set: Data['sets'][string]) => number | undefined): number => sets.reduce((total, [, set]) => total + (pick(set) ?? 0), 0)
  const accessories = [...new Set(loadout.accessories)].map((key) => data.accessories[key]).filter((one) => one !== undefined)
  const choices = effectChoices(data)
  const last = (kind: EffectChoice['kind']): EffectChoice | undefined =>
    [...loadout.effects]
      .reverse()
      .map((key) => choices.find((choice) => choice.key === key))
      .find((choice) => choice?.kind === kind)
  const armorParts = {
    worn: worn.reduce((total, key) => total + data.armor[key].defense, 0),
    set: sum((set) => set.armor),
    accessories: accessories.reduce((total, one) => total + (one.armor ?? 0), 0),
    effect: last('armor')?.amount ?? 0,
  }
  const healthParts = { base: PLAYER_MAX_HEALTH, truesight: last('truesight')?.amount ?? 0, set: sum((set) => set.health) }
  return {
    armor: armorParts.worn + armorParts.set + armorParts.accessories + armorParts.effect,
    health: healthParts.base + healthParts.truesight + healthParts.set,
    attack: sum((set) => set.attack),
    regen: accessories.reduce((total, one) => total + (one.regen ?? 0), 0) + (last('regen')?.amount ?? 0),
    healOnHit: sum((set) => set.healOnHit),
    sets: sets.map(([key]) => key),
    armorParts,
    healthParts,
  }
}

// What a player's hit does to a creature: its damage and their attack bonus, less the creature's armour.
export function hitOnCreature(damage: number, attack: number, armor: number): number {
  return damageAfterArmor(damage + attack, armor)
}

// What a creature's attack does to a player with so much armour (all of it, for one that goes through armour).
export function hitOnPlayer(attack: CreatureAttack, armor: number): number {
  return attack.throughArmor ? Math.max(1, Math.round(attack.damage)) : damageAfterArmor(attack.damage, armor)
}

// How many hits of so much take so much health (none ever, for no damage).
export function hitsToDown(perHit: number, health: number): number {
  return perHit > 0 ? Math.ceil(health / perHit) : Number.POSITIVE_INFINITY
}

// A kill: each of the attack's own hits after armour (a combo's, one after the other), how many hits it took, how long
// from the first to the end (seconds), how much the poison did, and whether it was given up at KILL_CAP hits.
export type Kill = { perHit: number[]; hits: number; seconds: number; poisonDealt: number; capped: boolean }

// An attack used on a creature again and again as fast as it can be (see `WeaponAttack`), with a player's attack bonus,
// until it is dead: tick by tick, the poison of what it shoots building up and landing between the hits. Undefined for
// what catches rather than hurts (the bug net); any other attack, even of no damage, does the least a hit does.
export function killCreature(attack: WeaponAttack, bonus: number, creature: { hp: number; armor: number }): Kill | undefined {
  if (attack.catches) return undefined
  const dealt = ({ damage }: WeaponHit): number => hitOnCreature(damage, bonus, creature.armor)
  const perHit = attack.hits.map(dealt)
  let hp = creature.hp
  let hits = 0
  let poisonDealt = 0
  let poison: { start: number; until: number; carry: number } | undefined
  let tick = 0
  let next = 0
  for (; ; tick++) {
    if (tick === next) {
      if (hits >= KILL_CAP) return { perHit, hits, seconds: tick / TPS, poisonDealt, capped: true }
      const hit = attack.hits[hits % attack.hits.length]
      hp -= dealt(hit)
      next = tick + hit.ticks
      hits++
      if (attack.poison) poison = { start: tick, until: tick + attack.poison.ticks, carry: 0 }
      if (hp <= 0) break
    }
    if (poison && attack.poison) {
      poison.carry += Math.round(attack.poison.perSecond * 100)
      if ((tick - poison.start) % POISON_EVERY === 0) {
        const whole = Math.floor(poison.carry / (100 * TPS))
        poison.carry -= whole * 100 * TPS
        hp -= whole
        poisonDealt += whole
      }
      if (tick >= poison.until) poison = undefined
      if (hp <= 0) break
    }
  }
  return { perHit, hits, seconds: tick / TPS, poisonDealt, capped: false }
}
