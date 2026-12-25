import { TPS } from '../core/constants.ts'
import {
  failIn,
  fieldsOf,
  numberField,
  onlyFields,
  rangeFields,
  secondsField,
  speedField,
  textField,
  ticksField,
  tilesField,
  wholeField,
  type Fail,
  type Fields,
} from '../core/data-check.ts'
import { ITEMS, itemFromKey, type EffectKind } from '../items/items.ts'
import { HUNGER_MAX, type Guard, type Hunt, type Roll, type Sex, type StatDef, type Temper } from './animals.ts'
import { attackOf } from './mob-attacks.ts'
import { MOB_FILES } from './mob-files.ts'
import type { GolemAttacks, LichSpells, MonsterAct, MonsterAttack } from './monsters.ts'
import { type ItemId } from '../core/item-id.ts'

// The mobs: every creature the server runs but the pets and the bugs, each in its own file in data/mobs (its kind is the
// file's name; see mob-files.ts). A mob either lives with a herd (an animal: chickens and deer in the forest, wolves in
// the mountains, cows on the meadow, spiders and scarabs in the desert; its file has `life`) or fights from where it
// keeps (a monster: the skeletons that keep the mountains' camps and guard the dungeon, the frost lich and what it calls
// up, the goblins that keep the meadow's camps and the mummies the desert's tombs, the golem, and the bees; its file
// has `attack`). Neither is part of the factory's simulation: the server runs them (app/room/src/creatures/animals/animals.ts and
// monsters.ts) and sends where they are with the players, and what they are whenever that changes.
//
// In every mob's file:
// - `name`; `hp`, and `armor`: how much it takes off every hit on it (see damageAfterArmor; never all of it).
// - `speed` in tiles a second (an animal's walking pace; how fast a monster goes after a player, twice that going
//   home); `size`: how big it is drawn, in tiles; `halfSize`: how far it reaches from its middle to each side, in tiles,
//   for walking into things; `mass`: how hard it is to push about (and how hard it pulls on a rope), against a player's
//   1; `unclump`: how hard others of its kind push it away when they come closer than its `size` (see the server's
//   `unclump` in creatures.ts), in tiles a second, right on top of each other (less the further apart; 0: not at all).
// - `drops`: what it drops when killed (an animal only when grown up): a fixed `min` to `max` of each item, or (an
//   animal) about as many as its `stat` (meat).
//
// An animal's (one with `life`):
// - `foods`: what it eats from a feed trough, by item key, or "#tag" for every item with that tag.
// - `herd`: how many come together when a herd is spawned; `biomes`: the biomes its wild herds live in (see
//   terrain.ts; none: it is never spawned by itself); `population`: how many wild ones each of those biomes keeps, for
//   every 10,000 tiles of it (its area, as a circle of its radius), topped up with herds as they are killed (see the
//   server's `populate` in animals.ts).
// - `temper`: "calm" (the default: it runs only from a hit), "skittish" (it runs from any player within `fleeRadius`
//   tiles, and from a hit, at `fleePace` times its speed, and its herd runs with it) or "hostile" (see `hunt`).
// - `hunt`, for a hostile one (a wolf): it keeps to its ground, and goes for a player who comes within `aggroRadius`
//   tiles or hurts it, and so does every one of its pack within `packRadius` tiles of it. It chases at `pace` times its
//   speed, bites for `damage` when within `reach` tiles, every `cooldown` seconds, and never gives a player up once it
//   has gone for them (only if they leave the game). With `flank`, the pack spreads out round its prey and darts in from different
//   sides, falling back between bites, rather than all running straight at it. It only notices a player it can see.
//   Packs keep apart: a wolf wanders where it likes, but with a wolf of another pack within half of `territory` tiles,
//   it walks off away from it; and no new pack turns up within `territory` tiles of another's wolves. Hit, a hunter does not bite again for `recoil` seconds (1 if not given), so a
//   player who lands a blow is not bitten straight back; one with `flank` backs off meanwhile, anything else keeps
//   coming.
//   With `roll` (a scarab), it chases and bites like any hunter for a while, `chaseMin` to `chaseMax` seconds (picked
//   by chance afresh at the start of a chase and after each roll, so a pack does not all roll at once); then, from
//   wherever it is, it curls up for `windup` seconds, the way to its prey fixed as it starts, and rolls that way in a
//   straight line at `speed` tiles a second, on to where they were and `past` tiles beyond (never more than
//   `distance` tiles in all; sooner if something stops it), hurting everyone within `width` tiles across of its line
//   once each, for the roll's `damage`. Then it chases and bites again.
// - `guard` (cows): its bulls (grown males) stand up for the herd. One of its kind hurt by a player angers every bull
//   within `radius` tiles of it (the one hurt too, if it is a bull, which then does not run), and they go for that
//   player: at `pace` times their speed for `fastSeconds`, then at `slowPace`, butting them for `damage` when within
//   `reach` tiles (after a `windup` of seconds, which a hit stops), every `cooldown` seconds. Once the player is more
//   than `leash` tiles from a bull, it calms down and walks back to where it was when it was angered.
// - `grazes`: whether it eats grass (true unless false).
// - `solitary`: it lives alone (a spider): it never goes back to others of its kind, and turns up one at a time (each
//   one's sex by chance), whatever its `herd` says.
// - `home`: it keeps to a home (a spider): the spot it turned up on, which it goes back to whenever it is not running
//   or eating, and wanders only a little way from; led on a rope (or tied up) once, it has none from then on.
// - `webs`: it spins cobwebs round itself (a spider): one every `everySeconds` or so, on a free tile within `radius`
//   tiles of it, while fewer than `most` of the cobwebs it has spun still stand (wherever it has wandered since).
// - `milk`: the item a cow is milked for (as many as its milk stat, built up over time); `lays`: the item a chicken
//   lays (every eggTime seconds).
// - `life`: how fast it gets hungry (`hungerMinutes` from full to starving), how hungry it has to be to go looking for
//   grass (`hungryAt`, percent) and how far it looks (`grassRadius`, tiles), how much a tuft of grass fills it
//   (`grassFills`, percent), how long a meal from a feed trough keeps it well fed (`wellFedMinutes`), how long after
//   breeding before it breeds again (`breedCooldownMinutes`), and how long a cow takes to make a unit of milk
//   (`milkMinutes`).
// - `stats`: what every animal of the kind is born with: `base` give or take `spread` for a wild one, kept within
//   `min` and `max`. A baby gets about the average of its parents'. `growth` is how long a baby takes to grow up, in
//   seconds; `eggTime` is in seconds too.
//
// A monster's (one with `attack`):
// - `aggroRadius`: how close (in tiles) a player it can see must come for it to go for them; `leash`: how far from
//   where it keeps (its camp, its post) it chases a player before it gives up and goes back.
// - `boss`: fought in its own hall (see dungeons.ts), its health over the top of the screen; never knocked back.
// - `attack`: how it fights, by its `kind` (see mob-attacks.ts).
// - `rewards` (a boss): what it leaves each player who hurt it when it is killed (even one who fell in the fight): one
//   of these items, picked at random for each, which only that player can pick up.

// What a page is told of a mob near its player, on the log, whenever any of it changes (see CreatureEvent): its health
// out of `maxHp` (a boss's more with more players fighting it); `angry`: after a player; `act`: what it is doing that
// the pages show (see AnimalAct and MonsterAct); `struck`: the tick of its last blow (a bite, a goblin's jab, a mummy's
// blow), for the pages to show it; `effects`: what is working on it, if anything (see `effect` in items.ts: a poisoned
// one is drawn so); `poisoned`: whether the health it last lost was to poison (its number is drawn in poison's colour).
// And an animal's own (see AnimalInfo): `stats`, in the order of the kind's stats in its file; `growth`, how grown up
// it is, in percent (100 is an adult); `hunger` in percent too; `fed` from a feed trough; `leader`, the player
// leading it on a rope, or 0; `post`, the fence it is tied to, if it is; its `milk`; and `doing`, what it is doing, in
// a few words (for the debug view).
export type MobInfo = {
  id: number
  kind: string
  hp: number
  maxHp: number
  angry?: boolean
  act?: MobAct
  struck?: number
  effects?: EffectKind[]
  poisoned?: boolean
  sex?: Sex
  stats?: number[]
  growth?: number
  hunger?: number
  fed?: boolean
  leader?: number
  post?: number
  milk?: number
  doing?: string
}
// What an animal is doing that the pages show: a roller (a scarab) curling up to roll, or rolling, or a hunter drawing
// back to bite (`windup`): which way, for how many ticks from tick `at` (which also tells one from the next).
export type AnimalAct = { k: 'curl' | 'roll' | 'windup'; angle: number; ticks: number; at: number }
export type MobAct = AnimalAct | MonsterAct
// What a page is told about an animal (see MobInfo): all of an animal's own.
export type AnimalInfo = MobInfo & Required<Pick<MobInfo, 'sex' | 'stats' | 'growth' | 'hunger' | 'fed' | 'leader' | 'milk' | 'doing'>> & { act?: AnimalAct }
// What a page is told about a monster (see MobInfo).
export type MonsterInfo = MobInfo & { act?: MonsterAct }

// Whether a mob a page is told of is an animal (it lives with a herd), or a monster.
export function isAnimalInfo(info: MobInfo): info is AnimalInfo {
  return info.sex !== undefined
}
export function isMonsterInfo(info: MobInfo): info is MonsterInfo {
  return info.sex === undefined
}

// What a mob drops when killed: `min` to `max` of the item, or (an animal) about as many as its stat `stat` (by its place
// in the kind's stats).
export type MobDrop = { item: ItemId; stat?: number; min: number; max: number }

// An animal's life (see "An animal's" above), in units, ticks and hunger points (HUNGER_MAX is starving).
export type LifeDef = {
  foods: ReadonlySet<ItemId>
  herd: readonly [number, number]
  biomes: readonly string[]
  population: number
  temper: Temper
  // Units; 0 for an animal that only runs from a hit.
  fleeRadius: number
  fleePace: number
  grazes: boolean
  solitary: boolean
  home: boolean
  // Ticks, tiles, and how many.
  webs?: { every: number; radius: number; most: number }
  milk?: ItemId
  lays?: ItemId
  stats: readonly StatDef[]
  hungerEvery: number
  hungryAt: number
  grassFills: number
  grassRadius: number
  wellFed: number
  breedCooldown: number
  milkEvery: number
}

// A monster's fighting (see "A monster's" above), in units.
export type FightDef = {
  aggroRadius: number
  leash: number
  boss: boolean
  attack: MonsterAttack
  rewards: readonly ItemId[]
}

export type MobDef = {
  kind: string
  name: string
  hp: number
  // How much it takes off every hit on it (see damageAfterArmor).
  armor: number
  // Units a tick.
  speed: number
  size: number
  // Units a tick (see `unclump` above).
  unclump: number
  // Units.
  halfSize: number
  mass: number
  drops: readonly MobDrop[]
  // What it does (see each above): lives with a herd (`life`), hunts players (`hunt`) or guards its herd from them
  // (`guard`), or fights from where it keeps (`fight`).
  life?: LifeDef
  hunt?: Hunt
  guard?: Guard
  fight?: FightDef
}

// An animal's def, and a monster's.
export type AnimalDef = MobDef & { life: LifeDef }
export type MonsterDef = MobDef & { fight: FightDef }

// Every mob has these; an animal also those of LIFE_FIELDS, and a monster those of FIGHT_FIELDS.
const MOB_FIELDS = ['name', 'hp', 'armor', 'speed', 'size', 'halfSize', 'unclump', 'mass', 'drops']
const LIFE_FIELDS = [
  'foods',
  'herd',
  'population',
  'biomes',
  'temper',
  'fleeRadius',
  'fleePace',
  'hunt',
  'guard',
  'grazes',
  'solitary',
  'home',
  'webs',
  'milk',
  'lays',
  'life',
  'stats',
]
const FIGHT_FIELDS = ['aggroRadius', 'leash', 'boss', 'attack', 'rewards']
const LIFE_NUMBERS = ['hungerMinutes', 'hungryAt', 'grassFills', 'grassRadius', 'wellFedMinutes', 'breedCooldownMinutes', 'milkMinutes']
const HUNT_FIELDS = ['aggroRadius', 'packRadius', 'pace', 'windup', 'damage', 'reach', 'cooldown', 'flank', 'territory', 'recoil', 'roll']

export const MOBS: readonly MobDef[] = Object.entries(MOB_FILES).map(([kind, entry]) => parseMob(kind, entry))
const BY_KIND = new Map(MOBS.map((def) => [def.kind, def]))

export function isAnimalDef(def: MobDef): def is AnimalDef {
  return def.life !== undefined
}
export function isMonsterDef(def: MobDef): def is MonsterDef {
  return def.fight !== undefined
}

export const ANIMALS: readonly AnimalDef[] = MOBS.filter(isAnimalDef)
export const MONSTERS: readonly MonsterDef[] = MOBS.filter(isMonsterDef)

export function mobDef(kind: string): MobDef {
  const def = BY_KIND.get(kind)
  if (!def) throw new Error(`There is no mob "${kind}".`)
  return def
}

export function animalDef(kind: string): AnimalDef {
  const def = BY_KIND.get(kind)
  if (!def || !isAnimalDef(def)) throw new Error(`There is no animal ${kind}.`)
  return def
}

export function monsterDef(kind: string): MonsterDef {
  const def = BY_KIND.get(kind)
  if (!def || !isMonsterDef(def)) throw new Error(`There is no monster "${kind}".`)
  return def
}

// The frost lich's spells (from its "attack").
export const LICH_SPELLS: LichSpells = (() => {
  const attack = BY_KIND.get('frost-lich')?.fight?.attack
  if (attack?.kind !== 'spells') throw new Error('data/mobs needs a "frost-lich" whose attack is "spells".')
  return attack
})()

// The golem's attacks (from its "attack").
export const GOLEM_ATTACKS: GolemAttacks = (() => {
  const attack = BY_KIND.get('golem')?.fight?.attack
  if (attack?.kind !== 'golem') throw new Error('data/mobs needs a "golem" whose attack is "golem".')
  return attack
})()

// The index of a stat in an animal's stats, or -1.
export function statIndex(def: AnimalDef, key: string): number {
  return def.life.stats.findIndex((stat) => stat.key === key)
}

function parseMob(kind: string, entry: unknown): MobDef {
  const fail: Fail = failIn(`data/mobs/${kind}.json`)
  const raw = fieldsOf(entry, 'it', fail)
  const lives = raw.life !== undefined
  const fights = raw.attack !== undefined
  if (lives && fights) fail('a mob lives with a herd ("life") or fights from where it keeps ("attack"), not both')
  if (!lives && !fights) fail('a mob needs "life" (it lives with a herd) or "attack" (it fights from where it keeps)')
  for (const field of lives ? FIGHT_FIELDS : LIFE_FIELDS) {
    if (raw[field] !== undefined) fail(lives ? `"${field}" is for a monster (one with "attack")` : `"${field}" is for an animal (one with "life")`)
  }
  onlyFields(raw, [...MOB_FIELDS, ...(lives ? LIFE_FIELDS : FIGHT_FIELDS)], fail)
  const life = lives ? lifeOf(raw, fail) : undefined
  const stats = life?.stats ?? []
  const statIndex = (key: unknown): number => {
    const index = stats.findIndex((stat) => stat.key === key)
    return index >= 0 ? index : fail(`there is no stat "${String(key)}"`)
  }
  const drops = ((raw.drops ?? []) as unknown[]).map((value) => {
    const drop = fieldsOf(value, 'a drop', fail)
    onlyFields(drop, lives ? ['item', 'stat', 'min', 'max'] : ['item', 'min', 'max'], fail, '"drops": ')
    return {
      item: itemFromKey(drop.item, fail),
      ...(drop.stat !== undefined ? { stat: statIndex(drop.stat) } : {}),
      ...rangeFields(drop, fail, lives ? 1 : undefined, '"drops": '),
    }
  })
  const speed = speedField(raw, 'speed', fail)
  return {
    kind,
    name: textField(raw, 'name', fail),
    hp: numberField(raw, 'hp', fail, 1),
    armor: numberField(raw, 'armor', fail, 0, 0),
    // (An animal goes a unit a tick at least.)
    speed: lives ? Math.max(1, speed) : speed,
    size: numberField(raw, 'size', fail),
    unclump: speedField(raw, 'unclump', fail, 0),
    halfSize: tilesField(raw, 'halfSize', fail),
    mass: numberField(raw, 'mass', fail),
    drops,
    ...(life ? { life } : {}),
    ...(raw.hunt !== undefined ? { hunt: huntOf(fieldsOf(raw.hunt, '"hunt"', fail), fail) } : {}),
    ...(raw.guard !== undefined ? { guard: guardOf(fieldsOf(raw.guard, '"guard"', fail), fail) } : {}),
    ...(fights
      ? {
          fight: {
            aggroRadius: tilesField(raw, 'aggroRadius', fail),
            leash: tilesField(raw, 'leash', fail),
            boss: raw.boss === true,
            attack: attackOf(fieldsOf(raw.attack, '"attack"', fail), fail),
            rewards: (() => {
              if (raw.rewards === undefined) return []
              if (raw.boss !== true || !Array.isArray(raw.rewards)) fail('"rewards" is a list of item keys, for a boss')
              return (raw.rewards as unknown[]).map((key) => itemFromKey(key, fail))
            })(),
          },
        }
      : {}),
  }
}

// An animal's life, from its file.
function lifeOf(raw: Fields, fail: Fail): LifeDef {
  const foods = new Set<ItemId>()
  if (!Array.isArray(raw.foods)) fail('"foods" must be a list')
  for (const food of raw.foods as unknown[]) {
    if (typeof food === 'string' && food.startsWith('#')) {
      const tag = food.slice(1)
      // Every item with the tag (see `tags` in items.json).
      for (const candidate of ITEMS) if (candidate.tags.includes(tag)) foods.add(candidate.id)
    } else foods.add(itemFromKey(food, fail))
  }
  const herd = raw.herd as number[]
  if (!Array.isArray(herd) || herd.length !== 2 || !(herd[0] >= 1) || !(herd[1] >= herd[0])) fail('"herd" must be [fewest, most]')
  const stats = Object.entries(fieldsOf(raw.stats ?? {}, '"stats"', fail)).map(([key, value]) => {
    const stat = fieldsOf(value, `"stats.${key}"`, fail)
    onlyFields(stat, ['label', 'base', 'spread', 'min', 'max'], fail, `"stats.${key}": `)
    return {
      key,
      label: textField(stat, 'label', fail, key),
      base: numberField(stat, 'base', fail),
      spread: numberField(stat, 'spread', fail),
      min: numberField(stat, 'min', fail),
      max: numberField(stat, 'max', fail),
    }
  })
  if (!stats.some((stat) => stat.key === 'growth')) fail('every animal needs a "growth" stat')
  const hasStat = (key: string): void => {
    if (!stats.some((stat) => stat.key === key)) fail(`there is no stat "${key}"`)
  }
  const life = fieldsOf(raw.life, '"life"', fail)
  onlyFields(life, LIFE_NUMBERS, fail, '"life": ')
  const minutes = (name: string, fallback: number): number => Math.max(1, Math.round(numberField(life, name, fail, 0, fallback) * 60 * TPS))
  const percent = (name: string, fallback: number): number => Math.round((numberField(life, name, fail, 0, fallback) * HUNGER_MAX) / 100)
  if (raw.milk !== undefined) hasStat('milk')
  if (raw.lays !== undefined) hasStat('eggTime')
  const temper = (raw.temper ?? 'calm') as Temper
  if (temper !== 'calm' && temper !== 'skittish' && temper !== 'hostile') fail('"temper" must be calm, skittish or hostile')
  const biomes = (raw.biomes ?? []) as unknown[]
  if (!Array.isArray(biomes) || !biomes.every((biome) => typeof biome === 'string')) fail('"biomes" must be a list of biome keys')
  if (temper === 'hostile' && raw.hunt === undefined) fail('a hostile animal needs "hunt"')
  return {
    foods,
    herd: [herd[0], herd[1]] as const,
    biomes: biomes as string[],
    population: numberField(raw, 'population', fail, 0, 0),
    temper,
    fleeRadius: tilesField(raw, 'fleeRadius', fail, 0),
    fleePace: numberField(raw, 'fleePace', fail, 0, 1.8),
    grazes: raw.grazes !== false,
    solitary: raw.solitary === true,
    home: raw.home === true,
    ...(raw.webs !== undefined ? { webs: websOf(fieldsOf(raw.webs, '"webs"', fail), fail) } : {}),
    ...(raw.milk !== undefined ? { milk: itemFromKey(raw.milk, fail) } : {}),
    ...(raw.lays !== undefined ? { lays: itemFromKey(raw.lays, fail) } : {}),
    stats,
    hungerEvery: Math.max(1, Math.round(minutes('hungerMinutes', 10) / HUNGER_MAX)),
    hungryAt: percent('hungryAt', 40),
    grassFills: percent('grassFills', 35),
    grassRadius: numberField(life, 'grassRadius', fail, 0, 12),
    wellFed: minutes('wellFedMinutes', 5),
    breedCooldown: minutes('breedCooldownMinutes', 10),
    milkEvery: minutes('milkMinutes', 3),
  }
}

function websOf(webs: Fields, fail: Fail): { every: number; radius: number; most: number } {
  onlyFields(webs, ['everySeconds', 'radius', 'most'], fail, '"webs": ')
  return { every: secondsField(webs, 'everySeconds', fail), radius: wholeField(webs, 'radius', fail, 1), most: wholeField(webs, 'most', fail, 1) }
}

function huntOf(hunt: Fields, fail: Fail): Hunt {
  onlyFields(hunt, HUNT_FIELDS, fail, '"hunt": ')
  const roll = hunt.roll === undefined ? undefined : rollOf(fieldsOf(hunt.roll, '"roll"', fail), fail)
  return {
    aggroRadius: tilesField(hunt, 'aggroRadius', fail),
    packRadius: tilesField(hunt, 'packRadius', fail),
    pace: numberField(hunt, 'pace', fail),
    windup: ticksField(hunt, 'windup', fail, 0),
    damage: numberField(hunt, 'damage', fail, 1),
    reach: tilesField(hunt, 'reach', fail),
    ...(roll ? { roll } : {}),
    cooldown: secondsField(hunt, 'cooldown', fail),
    flank: hunt.flank === true,
    territory: tilesField(hunt, 'territory', fail),
    recoil: secondsField(hunt, 'recoil', fail, 1),
  }
}

function guardOf(guard: Fields, fail: Fail): Guard {
  onlyFields(guard, ['radius', 'pace', 'fastSeconds', 'slowPace', 'leash', 'damage', 'reach', 'windup', 'cooldown'], fail, '"guard": ')
  return {
    radius: tilesField(guard, 'radius', fail),
    pace: numberField(guard, 'pace', fail),
    fast: secondsField(guard, 'fastSeconds', fail),
    slowPace: numberField(guard, 'slowPace', fail),
    leash: tilesField(guard, 'leash', fail),
    damage: numberField(guard, 'damage', fail, 1),
    reach: tilesField(guard, 'reach', fail),
    windup: ticksField(guard, 'windup', fail, 0),
    cooldown: secondsField(guard, 'cooldown', fail),
  }
}

function rollOf(roll: Fields, fail: Fail): Roll {
  onlyFields(roll, ['chaseMin', 'chaseMax', 'windup', 'past', 'distance', 'speed', 'width', 'damage'], fail, '"roll": ')
  const chaseMin = ticksField(roll, 'chaseMin', fail)
  const chaseMax = ticksField(roll, 'chaseMax', fail)
  if (chaseMin > chaseMax) fail('"roll": "chaseMin" is more than "chaseMax"')
  return {
    chaseMin,
    chaseMax,
    damage: numberField(roll, 'damage', fail, 1),
    past: tilesField(roll, 'past', fail, 0),
    windup: ticksField(roll, 'windup', fail),
    distance: tilesField(roll, 'distance', fail),
    speed: speedField(roll, 'speed', fail),
    width: tilesField(roll, 'width', fail),
  }
}
