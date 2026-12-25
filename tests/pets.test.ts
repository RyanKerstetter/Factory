import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  ALTAR_RECIPES,
  animalDef,
  fitsSlot,
  itemId,
  monsterDef,
  PET_SLOT,
  petDef,
  PETS,
  playerInventory,
  STATION_RECIPES,
  PLAYER_SPEED,
  SUB,
  TPS,
  type PlayerPosition,
} from '@factory/shared'
import { run, TestClient } from './helpers.ts'

function arena(code: string): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: true })
  const client = new TestClient(room, 'Owner')
  run(room, [client], 5)
  client.player.health = 1_000_000
  return { room, client }
}

// Puts a pet in the player's pet slot (keeping the slot's mark), or takes it out.
function setPet(client: TestClient, key: string | undefined): void {
  Object.assign(client.player.inventory.slots[PET_SLOT], key ? { item: itemId(key), count: 1 } : { item: 0, count: 0 })
}

const apart = (a: PlayerPosition, b: PlayerPosition): number => Math.hypot(a.x - b.x, a.y - b.y) / SUB

test('the pets: each an item, the straw golem made at the stump, the wolf at the altar; only a pet goes in the pet slot', () => {
  assert.deepEqual([...PETS.keys()].sort(), ['pet-wolf', 'straw-golem'])
  const made = (
    key: string,
    recipes: ReadonlyArray<{ output: number; inputs: ReadonlyArray<readonly [unknown, number]> }>,
  ): Map<unknown, number> | undefined => {
    const recipe = recipes.find((recipe) => recipe.output === itemId(key))
    return recipe ? new Map(recipe.inputs) : undefined
  }
  assert.deepEqual(
    made('straw-golem', STATION_RECIPES.stump),
    new Map([
      [itemId('essence'), 5],
      [itemId('straw'), 20],
    ]),
  )
  assert.deepEqual(
    made('pet-wolf', ALTAR_RECIPES),
    new Map([
      [itemId('fang'), 10],
      [itemId('hide'), 10],
    ]),
  )
  assert.deepEqual(
    ALTAR_RECIPES.find((recipe) => recipe.output === itemId('pet-wolf'))!.onAltar,
    { item: itemId('lich-core'), count: 1 },
    'a lich core on the altar',
  )
  const slot = playerInventory().slots[PET_SLOT]
  assert.ok(fitsSlot(slot, itemId('pet-wolf')))
  assert.ok(!fitsSlot(slot, itemId('oak-log')))
})

test('a pet in the pet slot is out beside its owner and keeps within its wander range of them (left be inside it, running back into it from outside); taken out, it is gone; left far behind, it jumps to them', () => {
  const { room, client } = arena('FOLLOW')
  setPet(client, 'straw-golem')
  run(room, [client], 3)
  const pet = room.pets.of(client.player.id)!
  assert.ok(pet, 'out')
  assert.equal(pet.kind, 'straw-golem')
  assert.ok(apart(pet, client.player.position) < 2, 'beside its owner')
  const wander = petDef('straw-golem').wander / SUB
  // The owner steps a little way off, still within its range: it stays where it is.
  run(room, [client], TPS)
  const stood = { x: pet.x, y: pet.y }
  client.player.position = { x: client.player.position.x + Math.round(SUB / 2), y: client.player.position.y }
  run(room, [client], TPS)
  assert.deepEqual({ x: pet.x, y: pet.y }, stood, 'left be within its range')
  // The owner walks well off: it runs back within its range (not right up to them), and stands there.
  client.player.position = { x: client.player.position.x + Math.round((wander + 4) * SUB), y: client.player.position.y }
  run(room, [client], 3 * TPS)
  const off = apart(pet, client.player.position)
  assert.ok(off <= wander, `back within its range (${off.toFixed(2)} tiles off, its range ${wander})`)
  const there = { x: pet.x, y: pet.y }
  run(room, [client], TPS)
  assert.deepEqual({ x: pet.x, y: pet.y }, there, 'and stands there')
  // Far off at once: it jumps to them.
  client.player.position = { x: client.player.position.x + 40 * SUB, y: client.player.position.y }
  run(room, [client], 2)
  assert.ok(apart(pet, client.player.position) < 2, 'jumped to them')
  assert.equal(room.pets.info(pet).act?.k, 'jump')
  setPet(client, undefined)
  run(room, [client], 2)
  assert.equal(room.pets.of(client.player.id), undefined, 'gone with it')
})

test('aggressive, a pet goes for a monster near its owner but not a cow; defensive, only for what is after its owner; nothing hurts it', () => {
  const { room, client } = arena('MODES')
  setPet(client, 'straw-golem')
  run(room, [client], 3)
  const at = client.player.position
  const cow = room.mobs.animals.spawn(animalDef('cow'), at.x - 3 * SUB, at.y)
  const skeleton = room.mobs.monsters.spawn(monsterDef('skeleton'), at.x + 4 * SUB, at.y + 3 * SUB)
  skeleton.hp = skeleton.maxHp = 100_000
  // Defensive (as it comes out): the skeleton is after nobody yet.
  skeleton.fight.calmUntil = Number.MAX_SAFE_INTEGER
  run(room, [client], 2 * TPS)
  assert.equal(skeleton.hp, 100_000, 'defensive: not after its owner, left alone')
  client.command({ k: 'pet', act: 'aggressive' })
  run(room, [client], 4 * TPS)
  assert.ok(skeleton.hp < 100_000, 'aggressive: it went for the skeleton')
  assert.equal(room.mobs.animals.get(cow.id)?.hp, animalDef('cow').hp, 'not the cow')
  assert.equal(room.pets.info(room.pets.of(client.player.id)!).mode, 'aggressive')
  // Neutral: the cow its owner hits.
  client.command({ k: 'pet', act: 'neutral' })
  room.mobs.monsters.remove(skeleton.id)
  run(room, [client], 3)
  room.pets.struck(client.player.id, cow.id, room.tick)
  run(room, [client], 4 * TPS)
  assert.ok((room.mobs.animals.get(cow.id)?.hp ?? 0) < animalDef('cow').hp, 'neutral: what its owner hurt')
})

test('defensive, a pet goes for a monster after its owner', () => {
  const { room, client } = arena('DEFEND')
  setPet(client, 'pet-wolf')
  run(room, [client], 3)
  const at = client.player.position
  const skeleton = room.mobs.monsters.spawn(monsterDef('skeleton'), at.x + 5 * SUB, at.y)
  skeleton.hp = skeleton.maxHp = 100_000
  room.mobs.monsters.provoke(skeleton.id, client.player.id, room.tick)
  run(room, [client], 6 * TPS)
  assert.ok(skeleton.hp < 100_000, 'bitten')
})

test('a wolf stalks: it waits off out of reach, then darts in to bite and backs off again', () => {
  const { room, client } = arena('STALK')
  setPet(client, 'pet-wolf')
  client.command({ k: 'pet', act: 'aggressive' })
  run(room, [client], 3)
  const at = client.player.position
  const skeleton = room.mobs.monsters.spawn(monsterDef('skeleton'), at.x + 4 * SUB, at.y)
  skeleton.hp = skeleton.maxHp = 100_000
  // It stands still (stunned for ever), so only the wolf moves.
  skeleton.stunnedUntil = Number.MAX_SAFE_INTEGER
  const wolf = room.pets.of(client.player.id)!
  const stalk = petDef('pet-wolf').stalk!
  const distances: number[] = []
  let crouched = 0
  const bites: number[] = []
  let hp = skeleton.hp
  for (let i = 0; i < 8 * TPS; i++) {
    run(room, [client], 1)
    distances.push(Math.hypot(wolf.x - skeleton.x, wolf.y - skeleton.y))
    if (room.pets.info(wolf).act?.k === 'crouch') crouched++
    if (skeleton.hp < hp) bites.push(i)
    hp = skeleton.hp
  }
  assert.ok(bites.length >= 2, `${bites.length} bites`)
  assert.ok(crouched > stalk.wait / 2, 'crouched, waiting')
  // Between bites it backs off to about its distance.
  const between = distances.slice(bites[0] + 1, bites[1])
  assert.ok(Math.max(...between) >= stalk.distance * 0.8, `backed off to ${(Math.max(...between) / SUB).toFixed(2)} tiles`)
})

test('a pet whose hits poison (`poison`; none has it now, so the straw golem is given it here): health lost twice a second through any armour, even after it stops', () => {
  const def = petDef('straw-golem') as { poison?: { perSecond: number; ticks: number } }
  const had = def.poison
  def.poison = { perSecond: 4, ticks: 5 * TPS }
  try {
    const { room, client } = arena('SPORES')
    setPet(client, 'straw-golem')
    client.command({ k: 'pet', act: 'aggressive' })
    run(room, [client], 3)
    const at = client.player.position
    const goblin = room.mobs.monsters.spawn(monsterDef('goblin'), at.x + 3 * SUB, at.y)
    goblin.hp = goblin.maxHp = 100_000
    goblin.stunnedUntil = Number.MAX_SAFE_INTEGER
    let poisoned = false
    for (let i = 0; i < 4 * TPS && !poisoned; i++) {
      run(room, [client], 1)
      poisoned = room.mobs.monsters.info(goblin).effects?.includes('poison') === true
    }
    assert.ok(poisoned, 'poisoned (and the pages are told)')
    // The pet put away: only the poison works on it now.
    setPet(client, undefined)
    run(room, [client], 2)
    const before = goblin.hp
    // It hurts twice a second (and the pages are told that it was poison).
    let hurts = 0
    for (let i = 0; i < 2 * TPS; i++) {
      const was = goblin.hp
      run(room, [client], 1)
      if (goblin.hp < was) {
        hurts++
        assert.equal(room.mobs.monsters.info(goblin).poisoned, true, 'lost to poison')
      }
    }
    assert.equal(hurts, 4, 'twice a second')
    const poison = def.poison!
    assert.ok(
      Math.abs(before - goblin.hp - 2 * poison.perSecond) <= poison.perSecond,
      `${before - goblin.hp} lost in 2 seconds, its armour (${goblin.def.armor}) or not`,
    )
    run(room, [client], poison.ticks)
    assert.equal(room.mobs.monsters.info(goblin).effects, undefined, 'worn off')
  } finally {
    if (had) def.poison = had
    else delete def.poison
  }
})

test('petted, a pet comes to its owner and is petted there; with none out, there is nothing to pet', () => {
  const { room, client } = arena('PETTING')
  client.command({ k: 'pet', act: 'pet' })
  run(room, [client], 3)
  assert.equal(client.results.at(-1)?.why, 'noPet')
  setPet(client, 'straw-golem')
  run(room, [client], TPS)
  const pet = room.pets.of(client.player.id)!
  pet.x += 4 * SUB
  client.command({ k: 'pet', act: 'pet' })
  let petted = false
  for (let i = 0; i < 3 * TPS && !petted; i++) {
    run(room, [client], 1)
    petted = room.pets.info(pet).act?.k === 'petted'
  }
  assert.ok(petted, 'petted')
  assert.ok(apart(pet, client.player.position) < 2, 'by its owner')
})

test('knocked out, its owner wakes at the spawn and their pet jumps to them there', () => {
  const { room, client } = arena('WAKE')
  setPet(client, 'straw-golem')
  run(room, [client], 3)
  client.player.position = { x: client.player.position.x + 10 * SUB, y: client.player.position.y }
  run(room, [client], 2 * TPS)
  client.player.health = 1
  room.testing.hurtPlayer(client.player.id, 50, client.player.position)
  run(room, [client], 1)
  const pet = room.pets.of(client.player.id)!
  assert.ok(apart(pet, client.player.position) < 2, 'beside them where they woke')
  assert.equal(room.pets.info(pet).act?.k, 'jump')
})

test('a pet keeps pace beside its owner running in a line: faster while far behind, then at their speed, never stopping and starting; once they stop, it stands', () => {
  const { room, client } = arena('PACE')
  setPet(client, 'straw-golem')
  run(room, [client], TPS)
  const pet = room.pets.of(client.player.id)!
  const steps: number[] = []
  for (let t = 0; t < 4 * TPS; t++) {
    const was = { x: pet.x, y: pet.y }
    client.player.position = { x: client.player.position.x + PLAYER_SPEED, y: client.player.position.y }
    run(room, [client], 1)
    steps.push(Math.hypot(pet.x - was.x, pet.y - was.y))
  }
  const going = steps.slice(steps.findIndex((step) => step > 0))
  assert.ok(Math.max(...going) > PLAYER_SPEED, 'faster than its owner while far behind')
  assert.ok(
    going.every((step) => step > 0),
    'never stopping',
  )
  for (let i = 1; i < going.length; i++) assert.ok(Math.abs(going[i] - going[i - 1]) <= PLAYER_SPEED / 4, 'no sudden changes of pace')
  assert.ok(
    going.slice(-TPS).every((step) => Math.abs(step - PLAYER_SPEED) <= 1),
    'at last, at their speed',
  )
  assert.ok(apart(pet, client.player.position) <= room.pets.of(client.player.id)!.def.wander, 'within its range')
  run(room, [client], 3 * TPS)
  const stood = { x: pet.x, y: pet.y }
  run(room, [client], TPS)
  assert.deepEqual({ x: pet.x, y: pet.y }, stood, 'stands once they stop')
})
