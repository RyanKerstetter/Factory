import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import {
  ACCESSORY_SLOT,
  ARMOR_SLOT,
  ARMOR_SLOTS,
  damageAfterArmor,
  getItem,
  itemId,
  playerInventory,
  playerMaxHealth,
  setBonus,
  TPS,
  WEAPONS,
  attackTicks,
  chainTicks,
  wornAccessories,
  wornArmor,
} from '@factory/shared'
import {
  creatureAttacks,
  effectChoices,
  hitOnCreature,
  hitOnPlayer,
  hitsToDown,
  KILL_CAP,
  killCreature,
  playerStats,
  weaponAttacks,
  type WeaponHit,
  withEffect,
  type Data,
  type Loadout,
  type WeaponAttack,
} from '../app/balance/src/rules.ts'

// The balance tool's rules (see app/balance): they must come out as the game's do, so they are checked here against
// the game's own reckoning, on the data as it is.

const read = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const DATA: Data = {
  weapons: read('data/items/weapons.json') as Data['weapons'],
  items: read('data/items/items.json') as Data['items'],
  ammo: read('data/items/ammo.json') as Data['ammo'],
  mobs: Object.fromEntries(
    readdirSync('data/creatures/mobs')
      .filter((name) => name.endsWith('.json'))
      .map((name) => [name.replace(/\.json$/, ''), read(`data/creatures/mobs/${name}`)]),
  ) as Data['mobs'],
  armor: read('data/items/armor.json') as Data['armor'],
  sets: read('data/items/armor-sets.json') as Data['sets'],
  accessories: read('data/items/accessories.json') as Data['accessories'],
  food: read('data/items/food.json') as Data['food'],
}
const NONE: Loadout = { accessories: [], effects: [] }

// Every object with a damage in a creature's file, by its path, found here on its own.
function damagesIn(value: unknown, path: string[] = [], found: string[] = []): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return found
  if (typeof (value as { damage?: unknown }).damage === 'number') found.push(path.join('/'))
  for (const [key, one] of Object.entries(value)) damagesIn(one, [...path, key], found)
  return found
}

test('every weapon has a row for its combo and for its charged attack, and one for each kind it shoots', () => {
  const rows = weaponAttacks(DATA)
  const weapons = Object.entries(DATA.weapons).filter(([, entry]) => typeof entry === 'object')
  assert.ok(weapons.length > 5)
  for (const [key, entry] of weapons) {
    const weapon = entry as { ammo?: string | string[]; combo: Array<{ style?: string }>; charged?: { kind?: string } }
    const shoots = weapon.ammo === undefined ? 1 : [weapon.ammo].flat().length
    const plain = weapon.combo[0].style === 'shot' ? shoots : 1
    const charged = weapon.charged ? (weapon.charged.kind === 'shot' ? shoots : 1) : 0
    const mine = rows.filter((row) => row.weapon === key)
    assert.equal(mine.length, plain + charged, key)
    assert.equal(mine.find((row) => row.kind === 'plain')!.hits.length, weapon.combo.length, `${key}: every hit of its combo`)
    assert.ok(
      mine.every((row) => row.hits.every((hit) => hit.ticks > 0)),
      `${key}: every attack takes time`,
    )
    // What it shoots poisons as ammo.json says.
    for (const row of mine.filter((one) => one.ammo !== undefined)) {
      assert.equal(row.poison?.perSecond, DATA.ammo[row.ammo!]?.poison, `${key} with ${row.ammo}`)
    }
  }
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length, 'each row its own id')
})

test('every damage in a creature file is one of its attacks, found once', () => {
  let through = 0
  for (const [key, mob] of Object.entries(DATA.mobs)) {
    const attacks = creatureAttacks(key, mob)
    assert.deepEqual(
      attacks.map((attack) => attack.path),
      damagesIn(mob),
      key,
    )
    for (const attack of attacks) assert.ok(attack.name.length > 0, `${key}: ${attack.path} is named`)
    through += attacks.filter((attack) => attack.throughArmor).length
  }
  assert.equal(through, 1, 'only the blizzard goes through armour')
  assert.ok(creatureAttacks('frost-lich', DATA.mobs['frost-lich']).find((attack) => attack.path === 'attack/blizzard')?.throughArmor)
})

test("a player's armour, health and attack match the game's own reckoning, whole sets included", () => {
  // The game's inventory with the same things on.
  const inventoryOf = (loadout: Loadout) => {
    const inventory = playerInventory()
    for (const part of ARMOR_SLOTS) {
      const key = { head: loadout.head, body: loadout.body, feet: loadout.feet }[part]
      if (key) inventory.slots[ARMOR_SLOT + ARMOR_SLOTS.indexOf(part)] = { item: itemId(key), count: 1 }
    }
    loadout.accessories.forEach((key, i) => (inventory.slots[ACCESSORY_SLOT + i] = { item: itemId(key), count: 1 }))
    return inventory
  }
  const check = (loadout: Loadout, what: string): void => {
    const inventory = inventoryOf(loadout)
    const stats = playerStats(DATA, loadout)
    const effects = loadout.effects.map((key) => getItem(itemId(key)))
    const armorEffect = [...effects].reverse().find((item) => item.effect?.kind === 'armor')?.effect?.amount ?? 0
    const truesight = effects.some((item) => item.truesight)
    assert.equal(stats.armor, wornArmor(inventory).defense + setBonus(inventory).armor + wornAccessories(inventory).armor + armorEffect, `${what}: armour`)
    assert.equal(stats.health, playerMaxHealth(inventory, truesight), `${what}: health`)
    assert.equal(stats.attack, setBonus(inventory).attack, `${what}: attack`)
    assert.equal(stats.healOnHit, setBonus(inventory).healOnHit, `${what}: heal on hit`)
    const parts = stats.armorParts
    assert.equal(parts.worn + parts.set + parts.accessories + parts.effect, stats.armor, `${what}: the armour's parts add up`)
    const health = stats.healthParts
    assert.equal(health.base + health.truesight + health.set, stats.health, `${what}: the health's parts add up`)
  }
  const pieceFor = (key: string): Partial<Loadout> => ({ [DATA.armor[key].slot]: key })
  for (const [name, set] of Object.entries(DATA.sets)) {
    const whole: Loadout = { ...NONE, ...Object.assign({}, ...set.pieces.map(pieceFor)) }
    check(whole, `the ${name} set`)
    assert.deepEqual(playerStats(DATA, whole).sets, [name], `the ${name} set is worn`)
    const short: Loadout = { ...NONE, ...Object.assign({}, ...set.pieces.slice(1).map(pieceFor)) }
    check(short, `the ${name} set but a piece`)
    assert.deepEqual(playerStats(DATA, short).sets, [], `the ${name} set but a piece is not worn`)
  }
  const accessory = Object.keys(DATA.accessories)[0]
  check({ ...NONE, accessories: [accessory, accessory] }, 'one accessory twice')
  for (const choice of effectChoices(DATA)) check({ ...NONE, effects: [choice.key] }, choice.key)
  // Two of one kind: the later alone works.
  const armors = effectChoices(DATA).filter((choice) => choice.kind === 'armor')
  assert.ok(armors.length >= 2, 'two armour effects to try')
  const both = withEffect(withEffect(NONE, armors[0].key, DATA), armors[1].key, DATA)
  assert.deepEqual(both.effects, [armors[1].key], 'the later takes the place of the first')
  check(both, 'two armour effects')
  assert.ok(
    effectChoices(DATA).some((choice) => choice.kind === 'truesight'),
    'truesight is one',
  )
})

test("a hit is the game's damage after armour", () => {
  for (const damage of [0, 1, 7, 20, 33.4, 90]) {
    for (const bonus of [0, 3, 10]) {
      for (const armor of [0, 5, 30, 200]) assert.equal(hitOnCreature(damage, bonus, armor), damageAfterArmor(damage + bonus, armor))
    }
  }
  const melee = { name: 'melee', path: 'attack', damage: 30, throughArmor: false }
  assert.equal(hitOnPlayer(melee, 12), damageAfterArmor(30, 12))
  assert.equal(hitOnPlayer({ ...melee, throughArmor: true }, 12), 30, 'through armour: all of it')
  assert.equal(hitsToDown(20, 100), 5)
  assert.equal(hitsToDown(21, 100), 5)
  assert.equal(hitsToDown(0, 100), Number.POSITIVE_INFINITY)
})

// An attack of the test's own.
const attack = (damage: number, paceTicks: number, poison?: WeaponAttack['poison']): WeaponAttack => ({
  id: 'test',
  weapon: 'test',
  name: 'Test',
  style: 'jab',
  kind: 'plain',
  hits: [{ damage, ticks: paceTicks, path: 'test/combo/0' }],
  ...(poison ? { poison } : {}),
})

test("hits and seconds to kill: hits come at the attack's pace; poison lands between them and can finish it off", () => {
  const plain = killCreature(attack(10, 10), 0, { hp: 35, armor: 0 })!
  assert.equal(plain.hits, 4)
  assert.equal(plain.seconds, (3 * 10) / TPS)
  assert.equal(plain.poisonDealt, 0)
  assert.equal(killCreature(attack(10, 10), 5, { hp: 35, armor: 0 })!.hits, 3, 'a set bonus adds to each hit')
  assert.equal(killCreature(attack(10, 10), 0, { hp: 35, armor: 8 })!.perHit[0], 2, 'armour takes off each hit')
  // One hit leaves it on 2: the poison after it finishes it off, with no second hit.
  const poison = { perSecond: 1, ticks: 5 * TPS }
  const poisoned = killCreature(attack(18, 10 * TPS, poison), 0, { hp: 20, armor: 0 })!
  assert.equal(poisoned.hits, 1, 'poison finished it')
  assert.ok(poisoned.poisonDealt >= 2 && poisoned.seconds > 0 && poisoned.seconds <= 5)
  // Poison, unlike a hit, goes through armour.
  const armored = killCreature(attack(18, 10 * TPS, poison), 0, { hp: 3, armor: 50 })!
  assert.equal(armored.hits, 1)
  assert.ok(armored.poisonDealt >= 2, 'the poison did the rest')
})

test('what catches rather than hurts (the bug net) is no kill; any other attack, even one of no damage, does the least a hit does', () => {
  assert.equal(killCreature({ ...attack(10, 10), catches: true }, 0, { hp: 10, armor: 0 }), undefined)
  assert.equal(killCreature(attack(0, 10), 0, { hp: 10, armor: 0 })!.perHit[0], damageAfterArmor(0, 0))
  assert.equal(killCreature(attack(0, 10), 4, { hp: 10, armor: 0 })!.perHit[0], damageAfterArmor(4, 0), 'a set bonus on a hit of no damage')
  for (const row of weaponAttacks(DATA)) {
    const weapon = DATA.weapons[row.weapon] as { catches?: boolean }
    assert.equal(row.catches === true, weapon.catches === true, `${row.weapon}: catches as weapons.json says`)
  }
})

test("a weapon's attacks come as often as the game lets them: a charged one charging through the cooldown before", () => {
  const rows = weaponAttacks(DATA)
  for (const [key, weapon] of WEAPONS) {
    const row = (kind: string): WeaponAttack | undefined => rows.find((one) => one.weapon === key && one.kind === kind)
    const steps = weapon.combo?.steps ?? [weapon]
    // Each of a combo's hits its chain after the one before, and the first again its cooldown after the last.
    const paces = steps.map((step, i) => Math.max(1, i < steps.length - 1 ? chainTicks(step) : attackTicks(step, false)))
    assert.deepEqual(
      row('plain')?.hits.map((hit) => hit.ticks),
      paces,
      `${key}: its combo`,
    )
    assert.deepEqual(
      row('plain')?.hits.map((hit) => hit.damage),
      steps.map((step) => step.damage),
      `${key}: its hits`,
    )
    if (weapon.charged) assert.equal(row('charged')?.hits[0].ticks, Math.max(weapon.charged.charge, attackTicks(weapon, true)), `${key}: charged`)
  }
})

test('a combo goes round hit by hit', () => {
  const hit = (damage: number, ticks: number): WeaponHit => ({ damage, ticks, path: 'test' })
  const steps = [hit(1, 5), hit(2, 5), hit(7, 20)]
  const combo: WeaponAttack = { ...attack(0, 1), hits: steps }
  const whole = killCreature(combo, 0, { hp: 11, armor: 0 })!
  assert.deepEqual([whole.perHit, whole.hits, whole.seconds], [[1, 2, 7], 4, 30 / TPS], 'three hits, then the first again after the finisher')
})

test('a long fight stops at the cap', () => {
  const long = killCreature(attack(1, 1), 0, { hp: 5_000, armor: 0 })!
  assert.equal(long.capped, true)
  assert.equal(long.hits, KILL_CAP)
})
