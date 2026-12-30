import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { GameRoom } from '@factory/room'
import {
  animalDef,
  boatOf,
  BUILDINGS,
  chunkOfTile,
  chunksAround,
  CRUCIBLE,
  crucibleData,
  crucibleHolds,
  emptyLunchbox,
  FACTORY_KINDS,
  getItem,
  HOTBAR_SLOTS,
  isFood,
  isLunchbox,
  itemId,
  LUNCHBOX_SETUP,
  lunchData,
  MAX_CLOCK_SPEED,
  monsterDef,
  PET_MODES,
  PLAYER_SLOTS,
  Rng,
  SAIL_PARTS,
  setSlot,
  SUB,
  TELEPORT_PLACES,
  tileMiddle,
  tileOfUnits,
  toolIn,
  waterAt,
  type BuildingKind,
} from '@factory/shared'
import { CommandSchema } from '@factory/shared/protocol-schemas'
import { differingChunks, run, TestClient } from '../tests/helpers.ts'

// The fuzzer: a real GameRoom and two test pages on a lossy, shuffling wire. Each is given useful things, puts
// buildings down round it, and sends commands aimed at what is near it with the right things in hand (and some at
// random), checked against the command schema as a page's are. It reports what a tick threw, desyncs (a page's hash
// disagreeing with the server's), inventories the server and its page see differently, and what each kind of command
// came to; and, last, `STATE` and a hash of the whole world as it ends (the save, every chunk's hash, every creature and
// player), which is the same every run with the same arguments: so a change meant to change nothing (a refactor) is
// checked by running the same seeds before and after it, and comparing the hashes.
//
//   npm run fuzz -- [seed] [ticks] [loss] [--creatures] [--seed-data] [--shore] [--stats] [--dump <file>] [--show-diff]
//
// `--creatures` puts herds of every animal and the camps' monsters round the players as it starts, so the hunting,
// herding and fighting are all gone through; `--seed-data`, things that carry something in each player's things
// (crucibles holding metal, a lunchbox of food); `--shore`, both players stay by the sea instead of the spawn, always
// with a rod and bait, so they fish, and boats, piers, a rope and an oar, and are put aboard a boat now and then; `--dump`, the end state as JSON, to compare two runs by; `--stats`, what the
// creatures did, counted tick by tick from outside (see `watchCreatures`): a change that changes how they are run
// (where the hash cannot stay the same) is checked by these coming out about the same over a few seeds.

const flags = process.argv.slice(2)
const numbers = flags.filter((flag) => !flag.startsWith('--') && flags[flags.indexOf(flag) - 1] !== '--dump')
const seed = Number(numbers[0] ?? 7)
const ticks = Number(numbers[1] ?? 3000)
const loss = Number(numbers[2] ?? 0.1)
const dumpTo = flags.includes('--dump') ? flags[flags.indexOf('--dump') + 1] : undefined
const rng = new Rng(seed * 7919 + 13)
const pick = <T>(list: readonly T[]): T => list[rng.nextInt(list.length)]
const int = (lo: number, hi: number): number => lo + rng.nextInt(hi - lo + 1)

const USEFUL = `chest campfire barrel drying-rack oak-workbench palm-workbench stump oven kiln carpenters-bench pottery-station anvil alchemy-table
altar pedestal waystone well bronze-boiler bronze-heater mechanical-loom copper-pipe ingot-mold feed-trough farmland beebox
armor-stand torch fence gate wood-wall wood-door wood-floor stone-floor sleeping-bag bed straw-mat raft sailboat pier target-dummy
unfired-brick acorn berries wheat-seed sunflower-seed coconut cactus grass-seed mushroom
axe pickaxe knife hammer building-hammer bronze-spade wrench bucket water-bucket honey-bucket crucible lunchbox rope bug-net
bronze-axe bronze-pickaxe bow arrow sling sling-stone wood-spear bronze-crossbow bolt bronze-hammer bronze-sword oar
oak-log oak-plank stone fiber stick charcoal leaves hide copper-chunk tin-chunk copper-ingot tin-ingot bronze-ingot
meat raw-chicken cooked-meat bread rejuvenation-potion truesight-flesh lich-core salt clay fire-clay empty-potion
leather-armor bronze-helmet pet-wolf earthworm bee queen-bee fishing-rod`
  .split(/\s+/)
  .filter(Boolean)
for (const key of USEFUL) itemId(key)
const PLACEABLE =
  'chest campfire barrel drying-rack oak-workbench palm-workbench stump oven kiln carpenters-bench pottery-station anvil alchemy-table altar pedestal waystone well bronze-boiler bronze-heater mechanical-loom copper-pipe ingot-mold farmland beebox fence gate wood-door sleeping-bag target-dummy unfired-brick pier'.split(
    ' ',
  )

const room = new GameRoom('FUZZ', seed, {})
const clients = [
  new TestClient(room, 'alice', { loss, shuffle: loss > 0, random: () => rng.next() }),
  new TestClient(room, 'bob', { loss: loss / 2, shuffle: loss > 0, random: () => rng.next() }),
]
clients[0].command({ k: 'items', on: true })
run(room, clients, 5)

if (flags.includes('--seed-data')) {
  const copper = itemId('copper-chunk')
  const tin = itemId('tin-chunk')
  const holding = [
    crucibleData({ contents: [copper], molten: 0, amount: 0 }),
    crucibleData({ contents: [copper, copper, copper, tin], molten: 0, amount: 0 }),
    crucibleData({ contents: [], molten: itemId('bronze-ingot'), amount: 4 }),
  ]
  const box = emptyLunchbox()
  box.slots[1] = { item: itemId('bread'), count: 5 }
  for (const client of clients) {
    holding.forEach((data, i) => setSlot(client.player.inventory.slots[30 + i], CRUCIBLE, 1, data))
    setSlot(client.player.inventory.slots[33], LUNCHBOX_SETUP.item, 1, lunchData(box))
  }
  run(room, clients, 3)
}

// Herds of every animal, and the camps' kinds of monster, round the spawn (a ring of them, each a few tiles out).
if (flags.includes('--creatures')) {
  const context = room.testing.mobContext()
  const animals = ['cow', 'chicken', 'deer', 'wolf', 'scarab']
  const monsters = ['skeleton', 'skeleton-archer', 'goblin', 'goblin-archer', 'goblin-shaman', 'mummy', 'dust-elemental']
  animals.forEach((kind, i) => {
    const angle = (i / animals.length) * Math.PI * 2
    room.mobs.animals.spawnHerd(context, animalDef(kind), Math.round(Math.cos(angle) * 9 * SUB), Math.round(Math.sin(angle) * 9 * SUB))
  })
  monsters.forEach((kind, i) => {
    const angle = (i / monsters.length) * Math.PI * 2 + 0.4
    room.mobs.monsters.spawn(monsterDef(kind), Math.round(Math.cos(angle) * 14 * SUB), Math.round(Math.sin(angle) * 14 * SUB))
  })
  run(room, clients, 3)
}

// By the sea, due east of the spawn: where the players stay with `--shore`, and what they always have there.
const shore = flags.includes('--shore') ? tileMiddle(shoreTile(), 0) : undefined
function shoreTile(): number {
  let x = 0
  while (!waterAt(room.terrain, x + 1, 0)) x++
  return x
}
function toTheShore(client: Client): void {
  if (shore) client.player.position = { ...shore }
}
function giveTackle(client: Client): void {
  for (const item of ['fishing-rod', 'earthworm', 'raft', 'sailboat', 'pier', 'rope', 'oar'].map(itemId))
    if (!client.player.inventory.slots.some((slot) => slot.count > 0 && slot.item === item)) client.command({ k: 'give', item, count: 5 })
}
if (shore) clients.forEach(toTheShore)

type Client = (typeof clients)[number]
const inv = (client: Client): Array<{ item: number; count: number }> => client.player.inventory.slots
const slotWhere = (client: Client, test: (item: number) => boolean): number => {
  const found: number[] = []
  inv(client).forEach((slot, i) => {
    if (slot.count > 0 && test(slot.item)) found.push(i)
  })
  return found.length > 0 ? pick(found) : int(0, HOTBAR_SLOTS - 1)
}
const emptySlots = (client: Client): number =>
  inv(client)
    .slice(0, 36)
    .filter((slot) => slot.count === 0).length
const near = (client: Client, radius = 10): Array<{ id: number; x: number; y: number; kind: string; inv?: unknown }> => {
  const p = client.player.position
  const found: Array<{ id: number; x: number; y: number; kind: string }> = []
  for (const chunk of chunksAround(chunkOfTile(tileOfUnits(p.x), tileOfUnits(p.y)), 1)) {
    for (const entity of room.world.chunk(chunk)?.entities ?? [])
      if (Math.hypot(entity.x * SUB + SUB / 2 - p.x, entity.y * SUB + SUB / 2 - p.y) < radius * SUB) found.push(entity)
  }
  return found
}
const nearOf = (client: Client, test: (entity: { kind: string; inv?: unknown }) => boolean): number => {
  const list = near(client).filter(test)
  return list.length > 0 ? pick(list).id : (near(client)[0]?.id ?? int(1, 3000))
}
const tileNear = (client: Client, radius = 6): { x: number; y: number } => {
  const p = client.player.position
  return { x: tileOfUnits(p.x) + int(-radius, radius), y: tileOfUnits(p.y) + int(-radius, radius) }
}
const has =
  (key: string) =>
  (item: number): boolean =>
    getItem(item).key === key
const places = (item: number): boolean => getItem(item).places !== undefined || getItem(item).crop !== undefined

function command(client: Client): unknown {
  const p = client.player.position
  const tile = tileNear(client)
  const building = (): number => nearOf(client, (entity) => 'inv' in entity)
  const kinds: Array<[number, () => unknown]> = [
    [emptySlots(client) > 4 ? 10 : 0, () => ({ k: 'give', item: itemId(rng.nextInt(2) ? pick(PLACEABLE) : pick(USEFUL)), count: int(1, 30) })],
    [
      emptySlots(client) < 10 ? 10 : 1,
      () => ({
        k: 'drop',
        from: { id: 0, i: slotWhere(client, () => true) },
        count: int(1, 60),
        x: p.x + int(-SUB * 3, SUB * 3),
        y: p.y + int(-SUB * 3, SUB * 3),
      }),
    ],
    [8, () => ({ k: 'place', x: tile.x, y: tile.y, slot: slotWhere(client, places), dir: int(0, 3) })],
    [
      shore ? 4 : 1,
      () => {
        const at = { x: p.x + int(shore ? SUB : -6 * SUB, 6 * SUB), y: p.y + int(-6 * SUB, 6 * SUB) }
        return { k: 'place', x: tileOfUnits(at.x), y: tileOfUnits(at.y), slot: slotWhere(client, (item) => boatOf(item) !== undefined), at, dir: int(0, 3) }
      },
    ],
    [
      5,
      () => ({
        k: 'take',
        id: building(),
        item: rng.nextInt(2) ? 0 : pick(inv(client)).item || itemId('stone'),
        max: int(1, 60),
        ...(rng.nextInt(2) ? { slot: int(0, 12) } : {}),
      }),
    ],
    [
      6,
      () => ({
        k: 'put',
        id: building(),
        item: rng.nextInt(4) === 0 ? 0 : inv(client)[slotWhere(client, () => true)].item || itemId('stone'),
        max: int(1, 60),
        ...(rng.nextInt(2) ? { slot: int(0, 35) } : {}),
      }),
    ],
    [
      5,
      () => {
        const id = building()
        const entity = room.world.entity(id) as { inv?: { slots: unknown[] } } | undefined
        const size = entity?.inv?.slots.length ?? 4
        const side = (): { id: number; i: number } => (rng.nextInt(2) ? { id: 0, i: int(0, PLAYER_SLOTS - 1) } : { id, i: int(0, Math.max(0, size - 1)) })
        return { k: 'slot', from: side(), to: side(), count: int(1, 60) }
      },
    ],
    [2, () => ({ k: 'drop', from: { id: building(), i: int(0, 5) }, count: int(1, 20), x: p.x, y: p.y })],
    [
      5,
      () => ({
        k: 'work',
        id: nearOf(client, (entity) =>
          ['stump', 'oak-workbench', 'palm-workbench', 'carpenter', 'pottery', 'anvil', 'alchemy-table', 'altar', 'loom'].includes(entity.kind),
        ),
        recipe: int(1, 60),
      }),
    ],
    [3, () => ({ k: 'open', id: nearOf(client, (entity) => 'inv' in entity || entity.kind === 'pipe') })],
    [2, () => ({ k: 'open', id: 0 })],
    // A right click on any building that takes one, holding anything.
    [
      4,
      () => ({
        k: 'use',
        id: nearOf(client, (entity) => BUILDINGS[entity.kind as keyof typeof BUILDINGS]?.use === true),
        slot: rng.nextInt(4) === 0 ? -1 : int(0, 8),
      }),
    ],
    [3, () => ({ k: 'craft', recipe: int(1, 60) })],
    [1, () => ({ k: 'cancelCraft', recipe: int(1, 60), count: int(1, 5) })],
    [
      4,
      () => ({
        k: 'machine',
        id: nearOf(client, (entity) => ['campfire', 'oven', 'kiln', 'heater', 'barrel'].includes(entity.kind)),
        action: pick(['light', 'douse', 'seal', 'unseal']),
      }),
    ],
    [5, () => ({ k: 'apply', x: tile.x, y: tile.y, slot: slotWhere(client, (item) => getItem(item).bucket !== undefined) })],
    [
      4,
      () => {
        const target = room.world.entity(nearOf(client, (entity) => ['barrel', 'boiler', 'well', 'alchemy-table', 'plot'].includes(entity.kind)))
        return { k: 'apply', x: target?.x ?? tile.x, y: target?.y ?? tile.y, slot: slotWhere(client, (item) => getItem(item).bucket !== undefined) }
      },
    ],
    [
      6,
      () => ({
        k: 'punch',
        id: nearOf(client, () => true),
        slot: rng.nextInt(3) === 0 ? -1 : slotWhere(client, (item) => getItem(item).tool !== undefined),
      }),
    ],
    [
      5,
      () => ({
        k: 'attack',
        slot: rng.nextInt(3) === 0 ? -1 : slotWhere(client, (item) => getItem(item).category === 'weapon' || getItem(item).tool !== undefined),
        x: p.x + int(-3 * SUB, 3 * SUB),
        y: p.y + int(-3 * SUB, 3 * SUB),
        seen: Math.max(0, room.tick - int(0, 5)),
        ...(rng.nextInt(4) === 0 ? { charged: 1 } : {}),
        ...(rng.nextInt(3) === 0 ? { at: client.player.input.lastQueued } : {}),
      }),
    ],
    [2, () => ({ k: 'charge', slot: slotWhere(client, (item) => getItem(item).category === 'weapon') })],
    [
      4,
      () => {
        const target = room.world.entity(nearOf(client, (entity) => !['grass'].includes(entity.kind)))
        return { k: 'hammer', x: target?.x ?? tile.x, y: target?.y ?? tile.y, slot: slotWhere(client, has('building-hammer')) }
      },
    ],
    [3, () => ({ k: 'dig', x: tile.x, y: tile.y, slot: slotWhere(client, (item) => toolIn({ slots: [{ item, count: 1 }], stack: 50 }, 0) === 'spade') })],
    [3, () => ({ k: 'eat', slot: rng.nextInt(4) === 0 ? 40 : slotWhere(client, (item) => isFood(item) || isLunchbox(item)) })],
    [
      3,
      () => ({
        k: 'crucible',
        slot: slotWhere(client, (item) => crucibleHolds({ item }) !== undefined),
        action: pick(['put', 'take']),
        i: rng.nextInt(2) ? slotWhere(client, (item) => ['copper-chunk', 'tin-chunk', 'copper-ingot', 'tin-ingot'].includes(getItem(item).key)) : int(0, 4),
      }),
    ],
    [
      3,
      () => ({
        k: 'lunchbox',
        slot: slotWhere(client, isLunchbox),
        action: pick(['put', 'take']),
        i: rng.nextInt(2) ? slotWhere(client, isFood) : int(0, 4),
        count: int(1, 10),
        ...(rng.nextInt(2) ? { to: int(0, 4) } : {}),
      }),
    ],
    [3, () => ({ k: 'use', id: nearOf(client, (entity) => entity.kind === 'mold'), slot: slotWhere(client, (item) => crucibleHolds({ item }) !== undefined) })],
    [3, () => ({ k: 'wrench', id: nearOf(client, (entity) => entity.kind === 'pipe'), dir: int(0, 3), slot: slotWhere(client, has('wrench')) })],
    [2, () => ({ k: 'use', id: nearOf(client, (entity) => entity.kind === 'gate' || entity.kind === 'wood-door'), slot: -1 })],
    [2, () => ({ k: 'lift', id: nearOf(client, (entity) => entity.kind === 'dummy') })],
    [2, () => ({ k: 'use', id: nearOf(client, (entity) => ['bed', 'straw-mat', 'wood-bed'].includes(entity.kind)), slot: -1 })],
    [2, () => ({ k: 'chest', id: nearOf(client, (entity) => entity.kind === 'chest'), action: pick(['sort', 'stash']) })],
    [
      1,
      () => ({
        k: 'rename',
        id: nearOf(client, (entity) => entity.kind === 'chest' || entity.kind === 'waystone'),
        name: pick(['', 'Home', 'Far', 'x'.repeat(30)]),
      }),
    ],
    [
      2,
      () => ({
        k: 'warp',
        id: nearOf(client, (entity) => entity.kind === 'waystone'),
        to: pick(
          room.world
            .ofKind('waystone')
            .map((stone) => stone.id)
            .concat([1]),
        ),
      }),
    ],
    [
      3,
      () => {
        const close = room.mobs.animals.list().filter((animal) => Math.hypot(animal.x - p.x, animal.y - p.y) < 10 * SUB)
        return {
          k: pick(['interact', 'milk'] as const),
          animal: close.length ? pick(close).id : int(1, 300),
          slot: slotWhere(client, (item) => has('rope')(item) || getItem(item).bucket === 'empty'),
        }
      },
    ],
    [
      2,
      () => {
        const boats = room.boats.list()
        return { k: 'boatRope', boat: boats.length ? pick(boats).id : 1, slot: slotWhere(client, has('rope')) }
      },
    ],
    [4, () => ({ k: 'sail', boat: client.player.aboard?.boat ?? int(1, 5), part: pick(SAIL_PARTS), to: int(-1500, 1500) })],
    [
      2,
      () => {
        const boats = room.boats.list()
        const animals = room.mobs.animals.list()
        return {
          k: 'tie',
          fence: nearOf(client, (entity) => entity.kind === 'fence'),
          ...(rng.nextInt(2) && animals.length ? { animal: pick(animals).id } : { boat: boats.length ? pick(boats).id : 1 }),
        }
      },
    ],
    [1, () => ({ k: 'use', id: nearOf(client, (entity) => entity.kind === 'fence'), slot: -1 })],
    [
      2,
      () => ({
        k: 'release',
        slot: slotWhere(client, (item) => ['earthworm', 'bee', 'queen-bee'].includes(getItem(item).key)),
        x: p.x + int(-SUB * 4, SUB * 4),
        y: p.y + int(-SUB * 4, SUB * 4),
      }),
    ],
    [2, () => ({ k: 'hold', slot: int(-1, 8) })],
    [1, () => ({ k: 'pet', act: pick([...PET_MODES, 'pet']) })],
    [1, () => ({ k: 'respawn', at: pick(['spawn', 'bed']) })],
    [1, () => ({ k: 'fly', on: rng.nextInt(3) === 0, percent: 200 })],
    [1, () => ({ k: 'setTime', time: int(0, 1000) })],
    [1, () => ({ k: 'dayNight', on: rng.nextInt(4) > 0 })],
    [1, () => ({ k: 'clockSpeed', speed: int(1, MAX_CLOCK_SPEED) })],
    [1, () => ({ k: 'pvp', on: rng.nextInt(4) > 0 })],
    [4, () => ({ k: 'build', x: tile.x, y: tile.y, kind: pick(FACTORY_KINDS), dir: int(0, 3) })],
    [2, () => ({ k: 'remove', id: nearOf(client, (entity) => FACTORY_KINDS.includes(entity.kind as BuildingKind)) })],
    [4, () => ({ k: 'cast', slot: slotWhere(client, has('fishing-rod')), x: p.x + int(shore ? 0 : -SUB * 8, SUB * 8), y: p.y + int(-SUB * 8, SUB * 8) })],
    [4, () => ({ k: 'reel', ...(rng.nextInt(4) ? { side: int(-1, 1) } : {}) })],
    // (Now and then: whoever goes is away from everything built round the spawn until they come back.)
    [1, () => (rng.nextInt(4) === 0 ? { k: 'teleport', to: pick(TELEPORT_PLACES) } : { k: 'hold', slot: int(-1, 8) })],
  ]
  const total = kinds.reduce((sum, [weight]) => sum + weight, 0)
  let roll = rng.nextInt(total)
  for (const [weight, make] of kinds) {
    if (roll < weight) return make()
    roll -= weight
  }
  return { k: 'hold', slot: 0 }
}

// What the creatures do, counted each tick (`--stats`): creature-ticks spent hunting a player, guarding (a bull), running
// away, grazing, eating from a feed trough and going to a mate; a monster's ticks after a player, and the attacks it
// begins; creatures come (born, spawned) and gone (killed, gone home); the players' health lost; and how far the
// creatures went, in tiles.
const creatureStats = {
  hunting: 0,
  guarding: 0,
  fleeing: 0,
  grazing: 0,
  feeding: 0,
  mating: 0,
  chasing: 0,
  attacks: 0,
  came: 0,
  gone: 0,
  hurt: 0,
  moved: 0,
}
const seen = new Map<string, { x: number; y: number; attacked?: number }>()
function watchCreatures(health: number[]): void {
  const tick = room.tick
  const now = new Map<string, { x: number; y: number; attacked?: number }>()
  for (const animal of room.mobs.animals.list()) {
    const key = `a${animal.id}`
    if (animal.hunt.guarding) creatureStats.guarding++
    else if (animal.target !== 0) creatureStats.hunting++
    if (animal.life.fleeUntil > tick) creatureStats.fleeing++
    if (animal.life.goal.k === 'graze' && animal.life.goal.eating > 0) creatureStats.grazing++
    if (animal.life.goal.k === 'feed') creatureStats.feeding++
    if (animal.life.goal.k === 'mate') creatureStats.mating++
    now.set(key, { x: animal.x, y: animal.y })
  }
  for (const monster of room.mobs.monsters.list()) {
    const key = `m${monster.id}`
    if (monster.target !== 0) creatureStats.chasing++
    const was = seen.get(key)
    if (monster.fight.attacked && monster.fight.attacked.at !== was?.attacked) creatureStats.attacks++
    now.set(key, { x: monster.x, y: monster.y, attacked: monster.fight.attacked?.at })
  }
  for (const [key, at] of now) {
    const was = seen.get(key)
    if (!was) creatureStats.came++
    else creatureStats.moved += Math.hypot(at.x - was.x, at.y - was.y) / SUB
  }
  for (const key of seen.keys()) if (!now.has(key)) creatureStats.gone++
  seen.clear()
  for (const [key, at] of now) seen.set(key, at)
  clients.forEach((client, i) => (creatureStats.hurt += Math.max(0, health[i] - client.player.health)))
}
const watching = flags.includes('--stats')
if (watching) watchCreatures(clients.map((client) => client.player.health))

const sentKind = new Map<string, string>()
let commands = 0
let rejected = 0
const errors: string[] = []
const differ = new Map<string, number>()
let invDiffer = 0
for (let t = 0; t < ticks; t++) {
  for (const [ci, client] of clients.entries()) {
    // Movement: short walks, mostly staying round the spawn (where everything is built), now and then further.
    const keys = rng.nextInt(3) === 0 ? 0 : pick([1, 2, 4, 8, 5, 9, 6, 10])
    room.receiveInputs(client.player, [[client.player.input.lastQueued + 1, keys]])
    const away = Math.hypot(client.player.position.x - (shore?.x ?? 0), client.player.position.y - (shore?.y ?? 0)) > 25 * SUB
    if (away && rng.nextInt(200) === 0) {
      if (shore) toTheShore(client)
      else client.command({ k: 'respawn', at: 'spawn' })
    }
    if (shore && t % 50 === 25) giveTackle(client)
    const boats = room.boats.list()
    if (shore && t % 150 === 75 && boats.length > 0) client.player.aboard = { boat: pick(boats).id, x: 0, y: 0 }
    for (let n = rng.nextInt(3); n > 0; n--) {
      const made = command(client)
      const parsed = CommandSchema.safeParse(made)
      if (!parsed.success) {
        rejected++
        continue
      }
      commands++
      const seq = client.command(parsed.data)
      sentKind.set(`${ci}:${seq}`, (made as { k: string }).k)
    }
  }
  const health = clients.map((client) => client.player.health)
  try {
    run(room, clients, 1)
    if (watching) watchCreatures(health)
  } catch (error) {
    errors.push(`tick ${room.tick}: ${error instanceof Error ? error.stack : String(error)}`)
    if (errors.length > 5) break
  }
  if (t % 50 !== 0) continue
  for (const client of clients) {
    if (client.mirror.simTick !== room.tick) continue
    const mine = JSON.stringify(client.player.inventory.slots.map((slot) => (slot.count > 0 ? [slot.item, slot.count, slot.data ?? null] : 0)))
    const page = JSON.stringify((client.inventory?.slots ?? []).map((slot) => (slot.count > 0 ? [slot.item, slot.count, slot.data ?? null] : 0)))
    // (Not before the first command: the server only sends an inventory when something it does changes it.)
    if (t > 0 && mine !== page) {
      invDiffer++
      if (flags.includes('--show-diff') && invDiffer <= 4)
        console.log(`t=${t} tick=${room.tick} ${client.player.name}\n mine=${mine.slice(0, 600)}\n page=${page.slice(0, 600)}`)
    }
    for (const chunk of differingChunks(room, client)) differ.set(`${client.player.name}:${chunk}`, (differ.get(`${client.player.name}:${chunk}`) ?? 0) + 1)
  }
}

const outcome = new Map<string, number>()
for (const [ci, client] of clients.entries()) {
  for (const result of client.results) {
    const key = `${sentKind.get(`${ci}:${result.seq}`) ?? '?'}:${result.ok ? 'ok' : result.why}`
    outcome.set(key, (outcome.get(key) ?? 0) + 1)
  }
}
const built = new Map<string, number>()
for (const chunk of room.world.chunkIds)
  for (const entity of room.world.chunk(chunk)?.entities ?? []) if (!BUILDINGS[entity.kind].natural) built.set(entity.kind, (built.get(entity.kind) ?? 0) + 1)
console.log(
  JSON.stringify({
    seed,
    ticks: room.tick,
    commands,
    rejected,
    errors: errors.length,
    invDiffer,
    desyncReports: clients.map((client) => client.desyncReports),
    differ: [...differ].slice(0, 20),
    animals: room.mobs.animals.list().length,
    monsters: room.mobs.monsters.list().length,
  }),
)
console.log('built:', [...built].map(([kind, count]) => `${kind}=${count}`).join(' '))
console.log(
  [...outcome]
    .sort()
    .map(([key, count]) => `${key}=${count}`)
    .join('  '),
)
for (const error of errors) console.log(error)
if (watching) console.log(`STATS ${JSON.stringify({ ...creatureStats, moved: Math.round(creatureStats.moved) })}`)

// The world as it ends, as one hash (see above): what the creatures do (where each is, and its health), not how they
// keep it, so a change to how they keep it that changes nothing they do leaves the hash as it was.
const creatures = (list: ReadonlyArray<{ id: number; x: number; y: number; hp: number; def: { kind: string } }>): unknown[] =>
  list.map((creature) => [creature.id, creature.def.kind, creature.x, creature.y, creature.hp])
const state = JSON.stringify({
  save: room.exportSave(0),
  chunks: room.world.chunkIds.map((chunk) => room.world.hashChunk(chunk)),
  animals: creatures(room.mobs.animals.list()),
  monsters: creatures(room.mobs.monsters.list()),
  pets: room.pets.list().map((pet) => [pet.id, pet.x, pet.y]),
  pages: clients.map((client) => [client.player.position, client.player.health, client.inventory?.slots]),
})
console.log(`STATE ${createHash('sha256').update(state).digest('hex').slice(0, 16)}`)
if (dumpTo) writeFileSync(dumpTo, state)
