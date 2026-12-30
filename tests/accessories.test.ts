import assert from 'node:assert/strict'
import test from 'node:test'
import { GameRoom } from '@factory/room'
import {
  ACCESSORY_SLOT,
  ALTAR_RECIPES,
  DROP_TABLES,
  ITEMS,
  damageAfterArmor,
  getItem,
  itemId,
  playerInventory,
  playerMaxHealth,
  TPS,
  wornAccessories,
  wornArmor,
  type PlayerPosition,
} from '@factory/shared'
import { itemTip } from '../app/client/src/ui/item-tip.ts'
import { run, TestClient } from './helpers.ts'

// Accessories (data/items/accessories.json): what each does while it is worn in an accessory slot; the gnarled band
// from felled trees, and biomass from the altar.

function arena(code: string): { room: GameRoom; client: TestClient } {
  const room = new GameRoom(code, 11, { wildAnimals: false, plants: false, animals: false })
  const client = new TestClient(room, 'Wearer')
  run(room, [client], 5)
  return { room, client }
}

const band = (): ReturnType<typeof getItem> => getItem(itemId('gnarled-band'))
const biomass = (): ReturnType<typeof getItem> => getItem(itemId('biomass'))

test('accessories.json is only for accessories: the gnarled band gives armour, biomass heals, the ice crystal does nothing yet', () => {
  for (const item of ITEMS) if (item.accessory) assert.equal(item.category, 'accessory', `${item.key} is an accessory`)
  assert.equal(band().category, 'accessory')
  assert.equal(biomass().category, 'accessory')
  assert.ok((band().accessory?.armor ?? 0) > 0, 'the gnarled band gives armour')
  assert.ok((biomass().accessory?.regen ?? 0) > 0, 'biomass heals')
  assert.equal(getItem(itemId('ice-crystal')).accessory, undefined, 'the ice crystal does nothing yet')
})

test('what is worn in the accessory slots adds up, each kind once (a second the same adds nothing); carried anywhere else, it does nothing', () => {
  const inventory = playerInventory()
  inventory.slots[0] = { item: band().id, count: 1 }
  inventory.slots[1] = { item: biomass().id, count: 1 }
  assert.deepEqual(wornAccessories(inventory), { armor: 0, regen: 0 }, 'only carried')
  inventory.slots[ACCESSORY_SLOT] = { item: band().id, count: 1 }
  inventory.slots[ACCESSORY_SLOT + 1] = { item: biomass().id, count: 1 }
  assert.deepEqual(wornAccessories(inventory), { armor: band().accessory!.armor, regen: biomass().accessory!.regen })
  inventory.slots[ACCESSORY_SLOT + 2] = { item: band().id, count: 1 }
  assert.deepEqual(wornAccessories(inventory), { armor: band().accessory!.armor, regen: biomass().accessory!.regen }, "two bands, one band's armour")
  inventory.slots[ACCESSORY_SLOT + 3] = { item: biomass().id, count: 1 }
  assert.deepEqual(wornAccessories(inventory), { armor: band().accessory!.armor, regen: biomass().accessory!.regen }, "two biomass, one's healing")
})

test('a gnarled band worn: every hit does its armour less', () => {
  const { room, client } = arena('BAND')
  const from: PlayerPosition = { x: client.player.position.x + 100, y: client.player.position.y }
  const taken = (): number => {
    client.player.health = 100
    client.player.graceUntil = 0
    room.testing.hurtPlayer(client.player.id, 40, from)
    return 100 - client.player.health
  }
  const bare = taken()
  assert.equal(bare, damageAfterArmor(40, wornArmor(client.player.inventory).defense))
  client.player.inventory.slots[0] = { item: band().id, count: 1 }
  assert.equal(taken(), bare, 'carried, not worn: nothing')
  client.player.inventory.slots[0] = { item: 0, count: 0 }
  client.player.inventory.slots[ACCESSORY_SLOT] = { item: band().id, count: 1 }
  assert.equal(taken(), damageAfterArmor(40, wornArmor(client.player.inventory).defense + band().accessory!.armor), 'worn: its armour off')
})

test('biomass worn heals its wearer all the time, a point at a time as each comes due, never past their most; taken off, it stops', () => {
  const { room, client } = arena('MOSS')
  const seconds = 10
  client.player.health = 50
  client.player.inventory.slots[ACCESSORY_SLOT] = { item: biomass().id, count: 1 }
  run(room, [client], seconds * TPS)
  assert.equal(client.player.health, 50 + Math.floor(biomass().accessory!.regen * seconds), `${biomass().accessory!.regen} a second`)
  const most = playerMaxHealth(client.player.inventory, client.player.truesight)
  client.player.health = most - 1
  run(room, [client], seconds * TPS)
  assert.equal(client.player.health, most, 'no more than their most')
  client.player.inventory.slots[ACCESSORY_SLOT] = { item: 0, count: 0 }
  client.player.health = 50
  run(room, [client], seconds * TPS)
  assert.equal(client.player.health, 50, 'taken off, no more')
})

test('a felled tree now and then drops a gnarled band', () => {
  const drop = DROP_TABLES.tree.felled.find((entry) => entry.item === band().id)
  assert.ok(drop && drop.chance > 0 && drop.chance < 100, 'in its drops, by chance')
})

test('biomass is made at the altar', () => {
  assert.ok(ALTAR_RECIPES.some((recipe) => recipe.output === biomass().id))
})

test("an accessory's tip says what it does while worn", () => {
  const bandLines = itemTip(band().id).split('\n')
  assert.ok(bandLines.includes(`Armour: ${band().accessory!.armor}`), bandLines.join(' | '))
  const biomassLines = itemTip(biomass().id).split('\n')
  assert.ok(biomassLines.includes(`Heals: ${biomass().accessory!.regen} a second`), biomassLines.join(' | '))
})
