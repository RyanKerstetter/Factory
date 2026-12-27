import assert from 'node:assert/strict'
import test from 'node:test'
import { HEALTH_BARS, HEALTH_PER_BAR, HEALTH_TICK, healthBars } from '../app/client/src/ui/health-bars.ts'

// The health bars over the hotbar, from the player's health and their most health (the numbers in health-bars.ts, so
// these hold whatever they are set to).

const near = (actual: number, expected: number, what: string): void => assert.ok(Math.abs(actual - expected) < 1e-9, `${what}: ${actual}, not ${expected}`)

test("the first bar is as long as the player's most health makes it: half a bar's worth, half its length", () => {
  const half = healthBars(HEALTH_PER_BAR / 2, HEALTH_PER_BAR / 2)
  assert.equal(half.length, 1, 'one bar')
  near(half[0].length, 0.5, 'half a bar')
  const whole = healthBars(HEALTH_PER_BAR, HEALTH_PER_BAR)
  assert.equal(whole.length, 1, 'still one bar at a whole bar')
  near(whole[0].length, 1, 'a whole bar')
})

test('it grows with the most health', () => {
  const lengths = [0.25, 0.5, 0.75, 1].map((share) => healthBars(1, share * HEALTH_PER_BAR)[0].length)
  for (const [i, length] of lengths.entries()) near(length, [0.25, 0.5, 0.75, 1][i], `${[0.25, 0.5, 0.75, 1][i]} of a bar`)
})

test('it is filled as far as the health in it', () => {
  const most = HEALTH_PER_BAR / 2
  near(healthBars(most, most)[0].fill, 1, 'whole')
  near(healthBars(most / 2, most)[0].fill, 0.5, 'half')
  near(healthBars(0, most)[0].fill, 0, 'none')
  near(healthBars(-5, most)[0].fill, 0, 'below none')
})

test('it is marked every HEALTH_TICK of health, its ends left out', () => {
  for (const most of [HEALTH_PER_BAR / 2, HEALTH_PER_BAR, HEALTH_PER_BAR / 2 + HEALTH_TICK / 2]) {
    const { ticks } = healthBars(most, most)[0]
    const marked = ticks.map((at) => at * most)
    const expected: number[] = []
    for (let at = HEALTH_TICK; at < most; at += HEALTH_TICK) expected.push(at)
    assert.equal(marked.length, expected.length, `${most}: ${marked.length} marks`)
    for (const [i, at] of marked.entries()) near(at, expected[i], `${most}: mark ${i + 1}`)
  }
})

test('a second bar shows only past a whole bar, and grows and fills the same way from there', () => {
  assert.equal(healthBars(HEALTH_PER_BAR, HEALTH_PER_BAR).length, 1, 'none at a whole bar')
  const more = HEALTH_PER_BAR + HEALTH_PER_BAR / 2
  const bars = healthBars(HEALTH_PER_BAR + HEALTH_PER_BAR / 4, more)
  assert.equal(bars.length, 2)
  near(bars[0].length, 1, 'the first bar whole')
  near(bars[0].fill, 1, 'the first bar full')
  near(bars[1].length, 0.5, 'the second bar half its length')
  near(bars[1].fill, 0.5, 'the second bar half full')
  const marks = bars[1].ticks.map((at) => at * (HEALTH_PER_BAR / 2))
  assert.equal(marks.length, Math.ceil(HEALTH_PER_BAR / 2 / HEALTH_TICK) - 1, 'the second bar marked from its own start')
  near(healthBars(HEALTH_PER_BAR - 1, more)[1].fill, 0, 'the second bar empty while the first is not full')
})

test('past every bar, they are all whole and the rest is not shown', () => {
  const bars = healthBars(10 * HEALTH_PER_BAR, 10 * HEALTH_PER_BAR)
  assert.equal(bars.length, HEALTH_BARS)
  for (const bar of bars) {
    near(bar.length, 1, 'whole')
    near(bar.fill, 1, 'full')
  }
})
