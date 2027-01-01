import { biomeFromKey, type BiomeKey } from '../core/biomes.ts'
import { SUB, TPS } from '../core/constants.ts'
import {
  failIn,
  fieldsOf,
  flagField,
  numberField,
  degreesField,
  onlyFields,
  rangeFields,
  secondsField,
  speedField,
  textField,
  ticksField,
  tilesField,
  type Fail,
  type Fields,
} from '../core/data-check.ts'
import { tileOfUnits } from '../core/geometry.ts'
import { WALK_SPEED } from '../core/pace.ts'
import { ITEMS, itemFromKey, type EffectKind } from '../items/items.ts'
import { HUNGER_MAX, type Flank, type Guard, type Hunt, type Roll, type Sex, type StatDef, type Temper } from './animals.ts'
import { attackOf } from './mob-attacks.ts'
import { MOB_FILES } from './mob-files.ts'
import type { GolemAttacks, LaserWay, LichSpells, MonsterAct, MonsterAttack } from './monsters.ts'
import { type ItemId } from '../core/item-id.ts'

// The mobs: every creature the server runs but the pets and the bugs, each in its own file in data/creatures/mobs (its
// kind is the file's name; see mob-files.ts). A mob either lives with a herd (an animal: chickens and deer in the
// forest, wolves in the mountains, cows on the meadow, scarabs in the desert; its file has `life`) or fights from where
// it keeps (a monster: the skeletons that keep the mountains' camps and guard the dungeon, the frost lich and what it
// calls up, the goblins that keep the meadow's camps and the mummies the desert's tombs, the golem, and the bees; its
// file has `attack`). Neither is part of the factory's simulation: the server runs them
// (app/room/src/creatures/animals/animals.ts and monsters.ts) and sends where they are with the players, and what they
// are whenever that changes.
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
//   speed, bites for `damage` every `cooldown` seconds (as a "melee" monster hits, see mob-attacks.ts: with its
//   `windup`, `lunge` and `reach`), and never gives a player up once it has gone for them (only if they leave the
//   game). `flock` (0 to 1, 0 if not given): how close its pack keeps together as it goes for them, as a monster's
//   (below). With `flank`, the pack keeps off its prey instead, side by side `ring` tiles from them and `spread`
//   degrees apart, and one that can bite darts in once it is within `dart` tiles of its place there, falling back
//   between bites. It only notices a player it can see. Packs keep apart: a wolf wanders where it likes, but with a
//   wolf of another pack within half of `territory` tiles, it walks off away from it; and no new pack turns up within
//   `territory` tiles of another's wolves. Hit, whatever it was doing is called off, and once it is over that (the
//   hit's `stun`) it does not bite for `recoil` seconds more (0 if not given); one with `flank` backs off meanwhile.
//   With `roll` (a scarab), it chases and bites like any hunter for a while, `chaseMin` to `chaseMax` seconds (picked
//   by chance afresh at the start of a chase and after each roll, so a pack does not all roll at once); then, from
//   wherever it is, it curls up for `windup` seconds, the way to its prey fixed as it starts, and rolls that way in a
//   straight line at `speed` tiles a second, on to where they were and `past` tiles beyond (never more than `distance`
//   tiles in all; sooner if something stops it), hurting everyone within `width` tiles across of its line once each,
//   for the roll's `damage`. Then it chases and bites again.
// - `guard` (cows): its bulls (grown males) stand up for the herd. One of its kind hurt by a player angers every bull
//   within `radius` tiles of it (the one hurt too, if it is a bull, which then does not run), and they go for that
//   player: at `pace` times their speed for `fastSeconds`, then at `slowPace`, butting them for `damage` when within
//   `reach` tiles (with a `windup` and a `lunge`, as above), every `cooldown` seconds. Once the player is more
//   than `leash` tiles from a bull, it calms down and walks back to where it was when it was angered.
// - `grazes`: whether it eats grass (true unless false).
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
// - `flock` (0 to 1, 0 if not given): how much it bunches together with the others after the same player (all that have
//   a `flock`): it comes at them from its own side (0), or from that much of the way round to where the rest of them
//   are.
// - `recoil`: hit, whatever it was doing is called off, and once it is over that (the hit's `stun`: see weapons.json)
//   it does not attack for this many seconds more (0 if not given): with its `windup`, how soon it strikes back after a
//   combo.
// - `boss`: fought in its own hall (see dungeons.ts), its health over the top of the screen; never knocked back,
//   stunned or stopped by a hit.
// - `attack`: how it fights, by its `kind` (see mob-attacks.ts).
// - `rewards` (a boss): what it leaves each player who hurt it when it is killed (even one who fell in the fight): one
//   of these items, picked for each by its `chance` (in percent; each is picked that share of the time, against the
//   others' chances added up: see `pickReward`), which only that player can pick up.

// One of a boss's rewards: an item, and its chance (percent) of being the one a player is left.
export type Reward = { item: ItemId; chance: number }

// The reward a roll (0 to 1) picks: each takes up its chance's share of the rolls, in their order, against their
// chances added up.
export function pickReward(rewards: readonly Reward[], roll: number): ItemId {
  const total = rewards.reduce((sum, reward) => sum + reward.chance, 0)
  let at = roll * total
  for (const reward of rewards) {
    if (at < reward.chance) return reward.item
    at -= reward.chance
  }
  return rewards[rewards.length - 1].item
}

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
  biomes: readonly BiomeKey[]
  population: number
  temper: Temper
  // Units; 0 for an animal that only runs from a hit.
  fleeRadius: number
  fleePace: number
  grazes: boolean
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
  // 0 to 1, and ticks (see above).
  flock: number
  recoil: number
  attack: MonsterAttack
  rewards: readonly Reward[]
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
const LIFE_FIELDS = ['foods', 'herd', 'population', 'biomes', 'temper', 'fleeRadius', 'fleePace', 'hunt', 'guard', 'grazes', 'milk', 'lays', 'life', 'stats']
const FIGHT_FIELDS = ['aggroRadius', 'leash', 'flock', 'recoil', 'boss', 'attack', 'rewards']
const LIFE_NUMBERS = ['hungerMinutes', 'hungryAt', 'grassFills', 'grassRadius', 'wellFedMinutes', 'breedCooldownMinutes', 'milkMinutes']
const HUNT_FIELDS = ['aggroRadius', 'packRadius', 'pace', 'windup', 'lunge', 'damage', 'reach', 'cooldown', 'flock', 'flank', 'territory', 'recoil', 'roll']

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
  if (attack?.kind !== 'spells') throw new Error('data/creatures/mobs needs a "frost-lich" whose attack is "spells".')
  return attack
})()

// The golem's attacks (from its "attack").
export const GOLEM_ATTACKS: GolemAttacks = (() => {
  const attack = BY_KIND.get('golem')?.fight?.attack
  if (attack?.kind !== 'golem') throw new Error('data/creatures/mobs needs a "golem" whose attack is "golem".')
  return attack
})()

// How fast the golem's laser turns (radians a tick): as fast as a player running round `outrun` from the golem at
// their full speed goes round, so within that they can keep ahead of it, and further out cannot.
export function laserSpin(): number {
  return WALK_SPEED / GOLEM_ATTACKS.laser.outrun
}

// How long (ticks) the golem's laser takes over its whole turn: at its spin, but for speeding up to it over its `ease` as
// it fires and slowing again over as long at the end.
export function laserTicks(): number {
  const { turn } = GOLEM_ATTACKS.laser
  return turn / laserSpin() + laserEase()
}

// (No longer than leaves it a moment at its full spin, however short its turn.)
function laserEase(): number {
  return Math.min(GOLEM_ATTACKS.laser.ease, GOLEM_ATTACKS.laser.turn / laserSpin())
}

// Where the golem's laser points `elapsed` ticks after it fired (its act's `angle` is where it started, and
// `way` the way it turns: 1 clockwise as the screen shows it, where the world's y runs down, so the angle grows).
export function laserAngle(act: { angle: number; way?: LaserWay }, elapsed: number): number {
  return act.angle + (act.way ?? 1) * laserTurned(elapsed)
}

// How far round it has turned by then.
function laserTurned(elapsed: number): number {
  const { turn } = GOLEM_ATTACKS.laser
  const spin = laserSpin()
  const ease = laserEase()
  const left = laserTicks() - elapsed
  if (left <= 0) return turn
  if (elapsed < ease) return (spin * elapsed ** 2) / (2 * ease)
  if (left < ease) return turn - (spin * left ** 2) / (2 * ease)
  return spin * (elapsed - ease / 2)
}

// How far (units) the golem's laser reaches from (x, y) along `angle`: out to the first tile `blocked` says is solid (a
// wall, a door), and never past its `length`. Worked out the same on the server, for whom it hurts, and on a page, to
// draw it: in steps of a quarter tile, then closer in on where it meets the wall, so its end runs smoothly along it.
export function laserReach(x: number, y: number, angle: number, blocked: (tileX: number, tileY: number) => boolean): number {
  const step = SUB / 4
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  const length = GOLEM_ATTACKS.laser.length
  for (let out = step; out < length; out += step) {
    if (blocked(tileOfUnits(x + dx * out), tileOfUnits(y + dy * out))) {
      let [open, wall] = [out - step, out]
      while (wall - open > 2) {
        const middle = (open + wall) / 2
        if (blocked(tileOfUnits(x + dx * middle), tileOfUnits(y + dy * middle))) wall = middle
        else open = middle
      }
      return wall
    }
  }
  return length
}

// The index of a stat in an animal's stats, or -1.
export function statIndex(def: AnimalDef, key: string): number {
  return def.life.stats.findIndex((stat) => stat.key === key)
}

function parseMob(kind: string, entry: unknown): MobDef {
  const fail: Fail = failIn(`data/creatures/mobs/${kind}.json`)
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
            boss: flagField(raw, 'boss', fail, false),
            flock: shareField(raw, 'flock', fail),
            recoil: ticksField(raw, 'recoil', fail, 0),
            attack: attackOf(fieldsOf(raw.attack, '"attack"', fail), fail),
            rewards: (() => {
              if (raw.rewards === undefined) return []
              if (raw.boss !== true || !Array.isArray(raw.rewards)) fail('"rewards" is a list of items and their chances, for a boss')
              return (raw.rewards as unknown[]).map((entry) => {
                const reward = fieldsOf(entry, 'each of "rewards"', fail)
                onlyFields(reward, ['item', 'chance'], fail, '"rewards": ')
                return { item: itemFromKey(reward.item, fail), chance: numberField(reward, 'chance', fail, 0, 100) }
              })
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
  const biomes = raw.biomes ?? []
  if (!Array.isArray(biomes)) fail('"biomes" must be a list of biome keys')
  if (temper === 'hostile' && raw.hunt === undefined) fail('a hostile animal needs "hunt"')
  return {
    foods,
    herd: [herd[0], herd[1]] as const,
    biomes: (biomes as unknown[]).map((biome) => biomeFromKey(biome, fail)),
    population: numberField(raw, 'population', fail, 0, 0),
    temper,
    fleeRadius: tilesField(raw, 'fleeRadius', fail, 0),
    fleePace: numberField(raw, 'fleePace', fail, 0, 1.8),
    grazes: raw.grazes !== false,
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

// A field that is a share of something, 0 (if not given) to 1.
function shareField(raw: Fields, field: string, fail: Fail): number {
  const share = numberField(raw, field, fail, 0, 0)
  return share <= 1 ? share : fail(`"${field}" must be 0 to 1`)
}

function flankOf(flank: Fields, fail: Fail): Flank {
  onlyFields(flank, ['ring', 'spread', 'dart'], fail, '"flank": ')
  return { ring: tilesField(flank, 'ring', fail), spread: degreesField(flank, 'spread', fail), dart: tilesField(flank, 'dart', fail) }
}

function huntOf(hunt: Fields, fail: Fail): Hunt {
  onlyFields(hunt, HUNT_FIELDS, fail, '"hunt": ')
  const roll = hunt.roll === undefined ? undefined : rollOf(fieldsOf(hunt.roll, '"roll"', fail), fail)
  const flank = hunt.flank === undefined ? undefined : flankOf(fieldsOf(hunt.flank, '"flank"', fail), fail)
  return {
    aggroRadius: tilesField(hunt, 'aggroRadius', fail),
    packRadius: tilesField(hunt, 'packRadius', fail),
    pace: numberField(hunt, 'pace', fail),
    windup: ticksField(hunt, 'windup', fail, 0),
    lunge: tilesField(hunt, 'lunge', fail, 0),
    damage: numberField(hunt, 'damage', fail, 1),
    reach: tilesField(hunt, 'reach', fail),
    ...(roll ? { roll } : {}),
    cooldown: secondsField(hunt, 'cooldown', fail),
    ...(flank ? { flank } : {}),
    flock: shareField(hunt, 'flock', fail),
    territory: tilesField(hunt, 'territory', fail),
    recoil: ticksField(hunt, 'recoil', fail, 0),
  }
}

function guardOf(guard: Fields, fail: Fail): Guard {
  onlyFields(guard, ['radius', 'pace', 'fastSeconds', 'slowPace', 'leash', 'damage', 'reach', 'windup', 'lunge', 'cooldown'], fail, '"guard": ')
  return {
    radius: tilesField(guard, 'radius', fail),
    pace: numberField(guard, 'pace', fail),
    fast: secondsField(guard, 'fastSeconds', fail),
    slowPace: numberField(guard, 'slowPace', fail),
    leash: tilesField(guard, 'leash', fail),
    damage: numberField(guard, 'damage', fail, 1),
    reach: tilesField(guard, 'reach', fail),
    windup: ticksField(guard, 'windup', fail, 0),
    lunge: tilesField(guard, 'lunge', fail, 0),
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
