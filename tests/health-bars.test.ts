import assert from 'node:assert/strict'
import test from 'node:test'
import { HEALTH_PER_BAR, HEALTH_TICK, healthBar } from '../app/client/src/ui/health-bars.ts'

// The health bar over the hotbar, from the player's health and their most health (the numbers in health-bars.ts, so
// these hold whatever they are set to).

const near = (actual: number, expected: number, what: string): void => assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: ${actual}, not ${expected}`)

test("the bar is as long as the player's most health makes it: half a bar's worth, half its length", () => {
  near(healthBar(HEALTH_PER_BAR / 2, HEALTH_PER_BAR / 2).length, 0.5, 'half a bar')
  near(healthBar(HEALTH_PER_BAR, HEALTH_PER_BAR).length, 1, 'a whole bar')
  near(healthBar(HEALTH_PER_BAR, 2 * HEALTH_PER_BAR).length, 1, 'no longer past a whole bar')
})

test('it grows with the most health', () => {
  for (const share of [0.25, 0.5, 0.75, 1]) near(healthBar(1, share * HEALTH_PER_BAR).length, share, `${share} of a bar`)
})

test('it is filled red as far as the health in it', () => {
  const most = HEALTH_PER_BAR / 2
  near(healthBar(most, most).fill, 1, 'whole')
  near(healthBar(most / 2, most).fill, 0.5, 'half')
  near(healthBar(0, most).fill, 0, 'none')
  near(healthBar(-5, most).fill, 0, 'below none')
  near(healthBar(most, most).over, 0, 'no yellow within a bar')
})

test('it is marked every HEALTH_TICK of health, its ends left out', () => {
  for (const most of [HEALTH_PER_BAR / 2, HEALTH_PER_BAR, HEALTH_PER_BAR / 2 + HEALTH_TICK / 2, 3 * HEALTH_PER_BAR]) {
    const { ticks } = healthBar(most, most)
    const shown = Math.min(most, HEALTH_PER_BAR)
    const marked = ticks.map((at) => at * shown)
    const expected: number[] = []
    for (let at = HEALTH_TICK; at < shown; at += HEALTH_TICK) expected.push(at)
    assert.equal(marked.length, expected.length, `${most}: ${marked.length} marks`)
    for (const [i, at] of marked.entries()) near(at, expected[i], `${most}: mark ${i + 1}`)
  }
})

test('past a whole bar, the health beyond it is yellow over the red, from its left end; past two, all of it', () => {
  const most = 2 * HEALTH_PER_BAR
  near(healthBar(HEALTH_PER_BAR + HEALTH_PER_BAR / 4, most).over, 0.25, 'a quarter of a bar past')
  near(healthBar(HEALTH_PER_BAR + HEALTH_PER_BAR / 4, most).fill, 1, 'the red full under it')
  near(healthBar(HEALTH_PER_BAR - 1, most).over, 0, 'none short of a whole bar')
  near(healthBar(5 * HEALTH_PER_BAR, 5 * HEALTH_PER_BAR).over, 1, 'past two bars: all yellow')
})
