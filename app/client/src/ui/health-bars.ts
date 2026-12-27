// The player's health over the hotbar, as bars (see hotbar-view.ts). The first runs from no health to HEALTH_PER_BAR,
// as long as the player's most health makes it (half its full length for half as much), and marked every HEALTH_TICK;
// past HEALTH_PER_BAR a second, over it, does the same for the next HEALTH_PER_BAR. Only numbers here, so the tests can
// load it.

// How much health a bar holds at its full length, and how much each of its marks marks off.
export const HEALTH_PER_BAR = 200
export const HEALTH_TICK = 25
// How many bars there are: health past the last one's full length is not shown.
export const HEALTH_BARS = 2

export type HealthBarShape = {
  // How long the bar is, as a share of its full length (0 to 1).
  length: number
  // How much of it is filled, as a share of its own length (0 to 1).
  fill: number
  // Where its marks go, as shares of its own length (between 0 and 1, the ends left out).
  ticks: number[]
}

// The bars for a player's health out of their most health, the first (the bottom one) first. A bar the most health does
// not reach is left out.
export function healthBars(health: number, maxHealth: number): HealthBarShape[] {
  const bars: HealthBarShape[] = []
  for (let bar = 0; bar < HEALTH_BARS; bar++) {
    const start = bar * HEALTH_PER_BAR
    const most = Math.min(HEALTH_PER_BAR, maxHealth - start)
    if (most <= 0) break
    const ticks: number[] = []
    for (let at = HEALTH_TICK; at < most; at += HEALTH_TICK) ticks.push(at / most)
    bars.push({ length: most / HEALTH_PER_BAR, fill: Math.max(0, Math.min(most, health - start)) / most, ticks })
  }
  return bars
}
