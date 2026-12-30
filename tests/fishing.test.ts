import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom, type ServerPlayer } from '@factory/room'
import { LocalPlayer } from '../app/client/src/net/local-player.ts'
import { FULL_SIDE_TILES, reelSide } from '../app/client/src/game/player/reeling.ts'
import { creakEvery } from '../app/client/src/game/player/fishing-sounds.ts'
import {
  biomeSiteAt,
  biteTicks,
  FISHING,
  fishingWaterAt,
  itemId,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  pickFish,
  waterAt as isWater,
  setSlot,
  tileMiddle,
  tileOfUnits,
  pullDirection,
  rodOf,
  stepFight,
  SUB,
  terrainOf,
  waterAt,
  type FishDef,
  type Fight,
  type FishingWater,
  type RodDef,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

// A rod and a fish of the test's own (so no test leans on the numbers in data/world/fishing.json, which are for
// tuning).
const rod: RodDef = {
  item: itemId('fishing-rod'),
  castDistance: 6 * SUB,
  lineLength: 12 * SUB,
  snap: 100,
  pull: 4,
  tension: 1,
  ease: 2,
  reel: 60,
  counter: 0.5,
}
const still: FishDef = {
  key: 'test-fish',
  item: itemId('anchovy'),
  water: 'shallow',
  chance: 1,
  better: false,
  strength: { min: 0, max: 0 },
  burst: 1,
  wait: { min: 1_000_000, max: 1_000_000 },
  mass: 1,
}
const fightAt = (x: number, y: number, more: Partial<Fight> = {}): Fight => ({ x, y, vx: 0, vy: 0, tension: 0, angle: 0, nextBurstAt: 1_000_000, ...more })
const from = { x: 0, y: 0 }
// Water everywhere (units).
const everywhere = (): boolean => true

test('every water has a usual fish and a better one, and the fishing rod is a rod', () => {
  for (const water of ['shallow', 'deep', 'river'] as const) {
    const fish = FISHING.fish.filter((def) => def.water === water)
    assert.ok(
      fish.some((def) => def.better),
      `${water} has a better fish`,
    )
    assert.ok(
      fish.some((def) => !def.better),
      `${water} has a usual fish`,
    )
  }
  const fishingRod = rodOf(itemId('fishing-rod'))
  assert.ok(fishingRod, 'the fishing rod is a rod')
  assert.ok(fishingRod.castDistance < fishingRod.lineLength, 'the line reaches further than it casts')
  assert.equal(rodOf(itemId('stick')), undefined)
})

test('the shelf is shallow water, the open sea deep, a meadow river a river, and land none', () => {
  const terrain = terrainOf(5)
  const forest = terrain.sites[0]
  let shore = forest.x
  while (biomeSiteAt(terrain, shore + 1, forest.y)) shore++
  assert.equal(fishingWaterAt(terrain, shore + 2, forest.y), 'shallow', 'two tiles off the shore')
  assert.equal(fishingWaterAt(terrain, 10_000, 10_000), 'deep', 'far out')
  assert.equal(fishingWaterAt(terrain, forest.x, forest.y), undefined, 'land')
  const meadow = terrain.sites.find((site) => site.biome.key === 'meadow')!
  let river: { x: number; y: number } | undefined
  for (let dy = -meadow.radius; dy <= meadow.radius && !river; dy++) {
    for (let dx = -meadow.radius; dx <= meadow.radius && !river; dx++) {
      const x = meadow.x + dx
      const y = meadow.y + dy
      if (biomeSiteAt(terrain, x, y) === meadow && waterAt(terrain, x, y)) river = { x, y }
    }
  }
  assert.ok(river, 'the meadow has a river')
  assert.equal(fishingWaterAt(terrain, river.x, river.y), 'river')
})

test('better bait bites sooner, and brings the better fish more often', () => {
  for (const roll of [0, 0.5, 0.99]) assert.ok(biteTicks(3, roll) < biteTicks(1, roll), `roll ${roll}`)
  const better = (bait: number, water: FishingWater): number => {
    let count = 0
    for (let i = 0; i < 1000; i++) if (pickFish(water, bait, i / 1000).better) count++
    return count
  }
  for (const water of ['shallow', 'deep', 'river'] as const) assert.ok(better(3, water) > better(1, water), water)
})

test('a pull is toward the player, turned to their right (side 1) or left (-1) as they face the fish, always as strong', () => {
  const near = (a: { x: number; y: number }, x: number, y: number): boolean => Math.abs(a.x - x) < 1e-9 && Math.abs(a.y - y) < 1e-9
  // The fish east of the player (they face east: their left is north, y less).
  assert.ok(near(pullDirection(0, 0), -1, 0), 'straight toward them')
  assert.ok(near(pullDirection(1, 0), 0, 1), 'fully to their right')
  assert.ok(near(pullDirection(-1, 0), 0, -1), 'fully to their left')
  assert.ok(near(pullDirection(0.5, 0), -Math.SQRT1_2, Math.SQRT1_2), 'halfway to the right')
  for (const side of [-1, -0.3, 0, 0.7, 1]) assert.ok(Math.abs(Math.hypot(pullDirection(side, 2).x, pullDirection(side, 2).y) - 1) < 1e-9, `${side}`)
})

test('a fish swims off within the cone, never toward the player', () => {
  const swimmer: FishDef = { ...still, strength: { min: 1, max: 2 }, burst: 1, wait: { min: 0, max: 0 } }
  const fight = fightAt(5 * SUB, 0, { angle: 0.7, nextBurstAt: 0 })
  let roll = 0
  const rolls = (): number => {
    roll = (roll + 0.137) % 1
    return roll
  }
  for (let tick = 0; tick < 400; tick++) {
    fight.x = 5 * SUB
    fight.y = 0
    stepFight(fight, swimmer, rod, from, undefined, tick, everywhere, rolls)
    assert.ok(fight.burst, 'bursting')
    const off = Math.atan2(fight.burst.fy, fight.burst.fx) - fight.angle
    assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= FISHING.cone / 2 + 1e-9, `burst ${tick} within the cone`)
  }
})

test('pulling brings the fish in until it is landed', () => {
  const fight = fightAt(5 * SUB, 0)
  let outcome = 'on'
  for (let tick = 0; tick < 3000 && outcome === 'on'; tick++)
    outcome = stepFight(fight, still, { ...rod, snap: 1_000_000 }, from, 0, tick, everywhere, () => 0.5)
  assert.equal(outcome, 'landed')
})

test('pulling a fish that runs away strains the line more than pulling a still one', () => {
  const steady = fightAt(5 * SUB, 0)
  const running = fightAt(5 * SUB, 0, { vx: 20 })
  stepFight(steady, still, rod, from, 0, 0, everywhere, () => 0.5)
  stepFight(running, still, rod, from, 0, 0, everywhere, () => 0.5)
  assert.ok(steady.tension > 0, 'pulling strains the line')
  assert.ok(running.tension > steady.tension, `${running.tension} > ${steady.tension}`)
})

test('tension eases off when not pulling', () => {
  const fight = fightAt(5 * SUB, 0, { tension: 50 })
  stepFight(fight, still, rod, from, undefined, 0, everywhere, () => 0.5)
  assert.ok(fight.tension < 50 && fight.tension >= 0)
  fight.tension = 1
  stepFight(fight, still, rod, from, undefined, 1, everywhere, () => 0.5)
  assert.equal(fight.tension, 0, 'never below none')
})

test('too much tension snaps the line', () => {
  const fight = fightAt(5 * SUB, 0, { tension: rod.snap - 0.1 })
  assert.equal(
    stepFight(fight, still, rod, from, 0, 0, everywhere, () => 0.5),
    'snapped',
  )
})

test("pulling straight against a run pulls harder for the same strain (the rod's counter); side-on, or between runs, it does not", () => {
  // The fish's speed toward the player after a tick of pulling straight in (side 0), running the way `runAngle` points
  // (or not running), with a rod that counters or one that does not; and the strain on the line.
  const pulled = (counter: number, runAngle: number | undefined): { toward: number; tension: number } => {
    const fight = fightAt(5 * SUB, 0, runAngle === undefined ? {} : { burst: { fx: Math.cos(runAngle) * 3, fy: Math.sin(runAngle) * 3, until: 1_000 } })
    stepFight(fight, still, { ...rod, counter }, from, 0, 0, everywhere, () => 0.5)
    return { toward: -fight.vx, tension: fight.tension }
  }
  // A run straight away (the pull straight back is right against it): the counter's whole bonus, on the pull alone.
  const plain = pulled(0, 0)
  const countered = pulled(rod.counter, 0)
  const away = 3 * FISHING.keep
  assert.ok(Math.abs(countered.toward + away - (plain.toward + away) * (1 + rod.counter)) < 1e-9, 'pulled harder by the counter')
  assert.equal(countered.tension, plain.tension, 'for the same strain')
  // A run off to the side (straight across the pull): no more than without the counter.
  assert.ok(Math.abs(pulled(rod.counter, Math.PI / 2).toward - pulled(0, Math.PI / 2).toward) < 1e-9, 'side-on: no bonus')
  // Between runs: no more either.
  assert.ok(Math.abs(pulled(rod.counter, undefined).toward - pulled(0, undefined).toward) < 1e-9, 'between runs: no bonus')
  // 60 degrees off: half the bonus (on what the pull does, the run's own share taken out).
  const off = Math.PI / 3
  const run = 3 * Math.cos(off) * FISHING.keep
  const share = (pulled(rod.counter, off).toward + run) / (pulled(0, off).toward + run)
  assert.ok(Math.abs(share - (1 + rod.counter / 2)) < 1e-9, `60 degrees off: half (${share})`)
})

test("a fish is blocked by land, sliding along it; at the water's edge within landReach of the player, it is landed", () => {
  // Land from 10 tiles out (east of the player), and the fish running at it: it stops at the shore, and slides on along
  // it.
  const sea = (x: number): boolean => x < 10 * SUB
  const runner: FishDef = { ...still, strength: { min: 3, max: 3 }, burst: 1_000_000, wait: { min: 0, max: 0 } }
  const into = fightAt(9 * SUB, 0, { angle: 0.6, nextBurstAt: 0 })
  for (let tick = 0; tick < 300; tick++) {
    stepFight(into, runner, { ...rod, lineLength: 100 * SUB }, from, undefined, tick, sea, () => 0.5)
    assert.ok(into.x < 10 * SUB, `never on the land (${into.x / SUB} tiles out, tick ${tick})`)
  }
  assert.ok(Math.abs(into.y) > 2 * SUB, `it slid along the shore (${into.y / SUB} tiles)`)
  // Land from the player out to half a tile short of `landReach`, the water beyond: pulled in to the water's edge, it is
  // near enough to be landed.
  const near = FISHING.landReach
  const shore = (x: number): boolean => x >= near - SUB / 2
  const landed = fightAt(near + 2 * SUB, 0)
  let outcome = 'on'
  for (let tick = 0; tick < 3000 && outcome === 'on'; tick++) outcome = stepFight(landed, still, { ...rod, snap: 1_000_000 }, from, 0, tick, shore, () => 0.5)
  assert.equal(outcome, 'landed')
  // But not with the water's edge a tile further out than that: it is stuck there, never landed, never on the land.
  const far = (x: number): boolean => x >= near + SUB
  const stuck = fightAt(near + 3 * SUB, 0)
  for (let tick = 0; tick < 600; tick++)
    assert.equal(
      stepFight(stuck, still, { ...rod, snap: 1_000_000 }, from, 0, tick, far, () => 0.5),
      'on',
      `still on the line (tick ${tick})`,
    )
  assert.ok(stuck.x >= near + SUB, `stuck at the edge (${stuck.x / SUB} tiles out)`)
})

test('a fish further out than the line snaps it', () => {
  const fight = fightAt(rod.lineLength + SUB, 0)
  assert.equal(
    stepFight(fight, still, rod, from, undefined, 0, everywhere, () => 0.5),
    'snapped',
  )
})

// ---- in the room

// A player on the forest's east shore (`inland` tiles back from the water's edge), the sea to the east, holding a
// fishing rod (slot 0) and given the bait asked for (in the slots after it); and points to aim at, out to sea and
// inland.
function atTheShore(
  bait: Record<string, number> = { earthworm: 5 },
  inland = 0,
): {
  room: GameRoom
  client: TestClient
  east: { x: number; y: number }
  west: { x: number; y: number }
} {
  const room = new GameRoom('FISH', 7, { plants: false, animals: false })
  const client = new TestClient(room, 'Angler')
  run(room, [client], 3)
  const terrain = room.terrain
  const forest = terrain.sites[0]
  let x = forest.x
  while (!isWater(terrain, x + 1, forest.y)) x++
  client.player.position = tileMiddle(x - inland, forest.y)
  const slots = client.player.inventory.slots
  setSlot(slots[0], itemId('fishing-rod'), 1)
  Object.entries(bait).forEach(([key, count], i) => setSlot(slots[1 + i], itemId(key), count))
  client.command({ k: 'hold', slot: 0 })
  run(room, [client], 2)
  const at = client.player.position
  return { room, client, east: { x: at.x + 10 * SUB, y: at.y }, west: { x: at.x - 10 * SUB, y: at.y } }
}

// The answer to a command (undefined until it has come).
const answer = (client: TestClient, seq: number): { ok: boolean; why?: string } | undefined => client.results.find((result) => result.seq === seq)

const countOf = (client: TestClient, key: string): number =>
  client.player.inventory.slots.filter((slot) => slot.count > 0 && slot.item === itemId(key)).reduce((sum, slot) => sum + slot.count, 0)

// Runs until a fish bites (or long enough that one should have).
function untilBite(room: GameRoom, client: TestClient): void {
  for (let i = 0; i < FISHING.bite.max + 10 && !client.player.fishing?.fight; i++) run(room, [client], 1)
}

test('casting needs a rod and a bug for bait, uses up the best bait, and casts toward the aim', () => {
  const bare = atTheShore({})
  const none = bare.client.command({ k: 'cast', slot: 0, x: bare.east.x, y: bare.east.y })
  run(bare.room, [bare.client], 2)
  assert.equal(answer(bare.client, none)?.why, 'noBait')
  assert.equal(bare.client.player.fishing, undefined)
  const { room, client, east } = atTheShore({ earthworm: 2, beetle: 1 })
  const empty = client.command({ k: 'cast', slot: 7, x: east.x, y: east.y })
  run(room, [client], 2)
  assert.equal(answer(client, empty)?.why, 'noRod')
  const seq = client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 2)
  assert.equal(answer(client, seq)?.ok, true)
  assert.equal(countOf(client, 'beetle'), 0, 'the best bait is used up')
  assert.equal(countOf(client, 'earthworm'), 2)
  const line = client.player.fishing!
  const rodDef = rodOf(itemId('fishing-rod'))!
  assert.ok(
    Math.abs(line.x - client.player.position.x - rodDef.castDistance) < 2 && Math.abs(line.y - client.player.position.y) < 2,
    'out east, as far as the rod casts',
  )
  assert.ok(
    client.fishing?.some(([id]) => id === client.player.id),
    'the line is in the state message',
  )
})

test('a cast that would land on land is refused, and spends no bait', () => {
  const { room, client, west } = atTheShore({ earthworm: 3 })
  const seq = client.command({ k: 'cast', slot: 0, x: west.x, y: west.y })
  run(room, [client], 2)
  assert.equal(answer(client, seq)?.why, 'castOnLand')
  assert.equal(countOf(client, 'earthworm'), 3)
  assert.equal(client.player.fishing, undefined)
})

test('a cast from too far up the shore is refused, though it would land in the water, and spends no bait', () => {
  const reach = FISHING.shoreReach / SUB
  const { room, client, east } = atTheShore({ earthworm: 3 }, Math.ceil(reach) + 1)
  const rodDef = rodOf(itemId('fishing-rod'))!
  const lands = { x: client.player.position.x + rodDef.castDistance, y: client.player.position.y }
  assert.ok(isWater(room.terrain, tileOfUnits(lands.x), tileOfUnits(lands.y)), 'it would land in the water')
  const seq = client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 2)
  assert.equal(answer(client, seq)?.why, 'castFar')
  assert.equal(countOf(client, 'earthworm'), 3)
  assert.equal(client.player.fishing, undefined)
})

test('while fishing the player is rooted, and the movement keys neither move them nor pull', () => {
  const { room, client, east } = atTheShore()
  client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 2)
  untilBite(room, client)
  const at = { ...client.player.position }
  for (let i = 0; i < 20; i++) {
    room.receiveInputs(client.player, [[client.player.input.lastQueued + 1, KEY_DOWN | KEY_LEFT]])
    run(room, [client], 1)
  }
  assert.deepEqual(client.player.position, at)
  assert.equal(client.player.fishing?.fight?.tension, 0, 'nothing pulled')
})

test('the reel command pulls, at the side asked for, until it is let go; the state message carries the pull', () => {
  const { room, client, east } = atTheShore()
  // With no line out it does nothing, and says nothing (a release can come just after the line has ended).
  const line = (): ServerPlayer['fishing'] => client.player.fishing
  const reel = client.command({ k: 'reel', side: 0.5 })
  run(room, [client], 2)
  assert.equal(answer(client, reel)?.ok, true)
  assert.equal(line(), undefined)
  client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 2)
  untilBite(room, client)
  client.command({ k: 'reel', side: 0.5 })
  run(room, [client], 3)
  assert.equal(line()?.pull, 0.5)
  assert.ok(line()!.fight!.tension > 0, 'it strains the line')
  assert.equal(client.fishing?.find(([id]) => id === client.player.id)?.[5], 500, 'the side, in thousandths')
  client.command({ k: 'reel' })
  run(room, [client], 3)
  assert.equal(line()?.pull, undefined)
  assert.equal(client.fishing?.find(([id]) => id === client.player.id)?.[5], null, 'not pulling')
  // The way the fish is running (thousandths of a radian), while it is.
  for (let i = 0; i < 90 && !(client.player.fishing?.fight?.burst && room.tick < client.player.fishing.fight.burst.until); i++) run(room, [client], 1)
  run(room, [client], 1)
  const burst = client.player.fishing?.fight?.burst
  const sent = client.fishing?.find(([id]) => id === client.player.id)?.[6]
  if (burst && room.tick <= burst.until) assert.equal(sent, Math.round(Math.atan2(burst.fy, burst.fx) * 1000), 'the run')
})

test("a fish bites from the water's own fish, and a careful player lands it into their things", () => {
  const { room, client, east } = atTheShore({ earthworm: 20 })
  for (let attempt = 0; attempt < 5 && client.fished.at(-1) !== 'caught'; attempt++) {
    client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
    run(room, [client], 2)
    const line = client.player.fishing!
    const water = fishingWaterAt(room.terrain, tileOfUnits(line.x), tileOfUnits(line.y))
    untilBite(room, client)
    assert.ok(client.player.fishing?.fish, 'a fish bites')
    assert.equal(client.player.fishing.fish.water, water)
    // Pulling while the line is not too strained, and letting it ease off when it is.
    const snap = client.player.fishing.rod.snap
    let pulling = false
    for (let i = 0; i < 180 * 30 && client.player.fishing; i++) {
      const want = client.player.fishing.fight!.tension < snap * 0.6
      if (want !== pulling) client.command(want ? { k: 'reel', side: 0 } : { k: 'reel' })
      pulling = want
      run(room, [client], 1)
    }
  }
  assert.equal(client.fished.at(-1), 'caught')
  assert.equal(
    FISHING.fish.reduce((sum, def) => sum + countOf(client, def.key), 0),
    1,
    'the fish is in their things',
  )
})

test('a click with no fish on reels the bobber all the way back in, nothing biting on the way, and gives the bait back', () => {
  const { room, client, east } = atTheShore({ earthworm: 3 })
  client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 2)
  const line = (): ServerPlayer['fishing'] => client.player.fishing
  const away = (): number => Math.hypot(line()!.x - client.player.position.x, line()!.y - client.player.position.y)
  const out = away()
  line()!.biteAt = room.tick + 3
  client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 3)
  assert.ok(line(), 'still out, coming in')
  assert.ok(away() < out, `nearer (${away()} < ${out})`)
  assert.equal(line()!.fish, undefined, 'nothing bites it')
  const ticks = Math.ceil(out / rodOf(itemId('fishing-rod'))!.reel) + 5
  run(room, [client], ticks)
  assert.equal(line(), undefined, 'in, and the line is gone')
  assert.equal(countOf(client, 'earthworm'), 3, 'the bait it was cast with is back')
  assert.ok(!client.fished.length, 'nothing caught or snapped')
})

test('a fish landed with no room in their things is dropped at their feet', () => {
  const { room, client, east } = atTheShore()
  client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 2)
  untilBite(room, client)
  const fishing = client.player.fishing!
  const fight = fishing.fight!
  Object.assign(fight, { x: client.player.position.x + SUB / 2, y: client.player.position.y, vx: 0, vy: 0, nextBurstAt: Number.MAX_SAFE_INTEGER })
  for (const slot of client.player.inventory.slots) if (slot.count === 0) setSlot(slot, itemId('fishing-rod'), 1)
  run(room, [client], 2)
  assert.equal(client.player.fishing, undefined)
  assert.equal(client.fished.at(-1), 'caught')
  const near = room.world.allDrops().filter((drop) => drop.item === fishing.fish!.item)
  assert.equal(near.length, 1, 'the fish lies on the ground')
  assert.ok(Math.hypot(near[0].x - client.player.position.x, near[0].y - client.player.position.y) < 2 * SUB, 'at their feet')
})

test('holding another slot, or the rod gone from its slot, ends fishing', () => {
  const held = atTheShore()
  held.client.command({ k: 'cast', slot: 0, x: held.east.x, y: held.east.y })
  run(held.room, [held.client], 2)
  held.client.command({ k: 'hold', slot: 3 })
  run(held.room, [held.client], 2)
  assert.equal(held.client.player.fishing, undefined, 'another slot held')
  const gone = atTheShore()
  gone.client.command({ k: 'cast', slot: 0, x: gone.east.x, y: gone.east.y })
  run(gone.room, [gone.client], 2)
  setSlot(gone.client.player.inventory.slots[0], 0, 0)
  run(gone.room, [gone.client], 2)
  assert.equal(gone.client.player.fishing, undefined, 'the rod gone')
})

test('respawning ends fishing', () => {
  const { room, client, east } = atTheShore()
  client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client], 2)
  client.command({ k: 'respawn', at: 'spawn' })
  run(room, [client], 2)
  assert.equal(client.player.fishing, undefined)
})

test('a player leaving in the middle of a fight throws nothing', () => {
  const { room, client, east } = atTheShore()
  const other = new TestClient(room, 'Watcher')
  client.command({ k: 'cast', slot: 0, x: east.x, y: east.y })
  run(room, [client, other], 2)
  untilBite(room, client)
  room.leave(client.player)
  run(room, [other], 10)
  assert.ok(!other.fishing?.some(([id]) => id === client.player.id), 'their line is gone')
})

// ---- on the page

test('a drag across the line turns the pull that way, fully at FULL_SIDE_TILES; along the line it does nothing', () => {
  // The fish east of the player: their right is south (y more).
  const player = { x: 0, y: 0 }
  const fish = { x: 5, y: 0 }
  const press = { x: 3, y: 1 }
  assert.equal(reelSide(press, press, player, fish), 0, 'held still: straight toward them')
  assert.equal(reelSide(press, { x: 3, y: 1 + FULL_SIDE_TILES / 2 }, player, fish), 0.5, 'half way to their right')
  assert.equal(reelSide(press, { x: 3, y: 1 - FULL_SIDE_TILES * 2 }, player, fish), -1, 'all the way to their left, and no further')
  assert.ok(Math.abs(reelSide(press, { x: 0, y: 1 }, player, fish)) < 1e-9, 'toward the player does nothing')
  // The fish south of them: their right is west, so a drag west on the screen pulls to their right.
  assert.equal(reelSide(press, { x: 3 - FULL_SIDE_TILES, y: 1 }, player, { x: 0, y: 5 }), 1)
})

test('the line creaks once it is 70% of the way to snapping, more and more often the nearer it is', () => {
  assert.equal(creakEvery(0), undefined)
  assert.equal(creakEvery(0.69), undefined)
  assert.equal(creakEvery(0.7), 0.7)
  assert.equal(creakEvery(1), 0.25)
  const middle = creakEvery(0.85)!
  assert.ok(middle < 0.7 && middle > 0.25, `${middle}`)
})

test("fishing, the page's own player stands still as the server has them", () => {
  let rooted = true
  const local = new LocalPlayer({ rooted: () => rooted })
  const from = { ...local.position }
  const sent = local.step(KEY_RIGHT)
  assert.deepEqual(local.position, from, 'rooted')
  assert.equal(sent.at(-1)![1], KEY_RIGHT, 'the keys are sent')
  rooted = false
  local.step(KEY_RIGHT)
  assert.ok(local.position.x > from.x, 'free again, they walk')
})
