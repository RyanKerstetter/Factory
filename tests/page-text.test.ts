import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readdirSync } from 'node:fs'
import { createEntity, getItem, itemId, LIQUIDS, LOOM_RECIPES, petDef, playerInventory, type Entity, type Inventory } from '@factory/shared'
import { machineView } from '../app/client/src/game/buildings/machine-views.ts'
import { itemTip } from '../app/client/src/ui/item-tip.ts'
import { liquidLook } from '../app/client/src/ui/liquids.ts'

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

test("a loom's recipe shows only the items it takes, not the steam it uses", () => {
  const line = LOOM_RECIPES.find((recipe) => recipe.output === itemId('fishing-line'))!
  const loom = { ...createEntity(1, 'loom', 0, 0, 0), steam: line.steam - 1 } as Entity & { inv: Inventory }
  const player = playerInventory()
  for (const [match, need] of line.inputs) player.slots[0] = { item: match as number, count: need }
  const entry = machineView(loom, player, loom.inv)!.recipes!.entries.find((one) => one.output === line.output)!
  assert.equal(entry.inputs.length, line.inputs.length, 'just its items')
  assert.equal(
    entry.inputs.find((input) => input.liquid !== undefined),
    undefined,
    'no steam',
  )
  assert.equal(entry.how, undefined, 'nor said in words')
  // (Steam is piped in: the loom can be filled and set going before it has enough.)
  assert.equal(entry.ready, true)
})

test('every liquid has a look of its own (none drawn as water but water), and rejuvenation soup is red', () => {
  for (const name of LIQUIDS.filter((liquid) => liquid !== '' && liquid !== 'water')) assert.notEqual(liquidLook(name).tone, 'water', name)
  const { color } = liquidLook('rejuvenation soup')
  const [red, green, blue] = [(color >> 16) & 255, (color >> 8) & 255, color & 255]
  assert.ok(red > 2 * green && red > 2 * blue, `red (#${color.toString(16)})`)
})

test("each liquid's picture is a file under res/, and every picture in res/icons/liquids/ is some liquid's", () => {
  const res = (path: string): URL => new URL(`../res/${path}`, import.meta.url)
  const pictures = LIQUIDS.filter((liquid) => liquid !== '').flatMap((liquid) => liquidLook(liquid).picture ?? [])
  for (const picture of pictures) assert.ok(existsSync(res(picture)), picture)
  for (const file of readdirSync(res('icons/liquids')).filter((name) => name.endsWith('.png'))) {
    assert.ok(pictures.includes(`icons/liquids/${file}`), `icons/liquids/${file} is no liquid's picture (see ui/liquids.ts)`)
  }
})
