import assert from 'node:assert/strict'
import test from 'node:test'
import { createEntity, getItem, itemId, LOOM_RECIPES, petDef, playerInventory, type Entity, type Inventory } from '@factory/shared'
import { machineView } from '../app/client/src/game/buildings/machine-views.ts'
import { itemTip } from '../app/client/src/ui/item-tip.ts'

// What the page says about things: an item's tip, and what a machine's recipes show.

test("a pet's tip shows the damage it does, not where it goes", () => {
  const lines = itemTip(itemId('pet-wolf')).split('\n')
  assert.ok(!lines.some((line) => line.startsWith('Pet:')), lines.join(' | '))
  assert.ok(lines.includes(`Damage: ${petDef('pet-wolf').damage}`), lines.join(' | '))
})

test("an armour piece's tip shows its insulation (and nothing of degrees)", () => {
  const lines = itemTip(itemId('wolf-helmet')).split('\n')
  assert.ok(lines.includes(`Insulation: ${getItem(itemId('wolf-helmet')).armor!.insulation}`), lines.join(' | '))
  assert.ok(!lines.some((line) => line.includes('°')), lines.join(' | '))
})

test("a loom's recipe shows the buckets of steam it uses among what it takes, against what the loom holds", () => {
  const line = LOOM_RECIPES.find((recipe) => recipe.output === itemId('fishing-line'))!
  const loom = { ...createEntity(1, 'loom', 0, 0, 0), steam: line.steam - 1 } as Entity & { inv: Inventory }
  const player = playerInventory()
  for (const [match, need] of line.inputs) player.slots[0] = { item: match as number, count: need }
  const entry = machineView(loom, player, loom.inv)!.recipes!.entries.find((one) => one.output === line.output)!
  const steam = entry.inputs.find((input) => input.liquid?.name === 'steam')
  assert.deepEqual(steam && { need: steam.need, have: steam.have }, { need: line.steam, have: line.steam - 1 })
  assert.equal(entry.how, undefined, 'not said in words')
  // (Steam is piped in: the loom can be filled and set going before it has enough.)
  assert.equal(entry.ready, true)
})
