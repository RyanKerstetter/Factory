// The player's health over the hotbar, as a bar (see hotbar-view.ts): as long as the player's most health makes it, up
// to its full length at HEALTH_PER_BAR (half its full length for half as much), filled red as far as their health, and
// marked every HEALTH_TICK. Health past HEALTH_PER_BAR is yellow over the red, from its left end, the whole bar's worth
// at twice HEALTH_PER_BAR. Only numbers here, so the tests can load it.

// How much health the bar holds at its full length, and how much each of its marks marks off.
export const HEALTH_PER_BAR = 200
export const HEALTH_TICK = 25

export type HealthBarShape = {
  // How long the bar is, as a share of its full length (0 to 1).
  length: number
  // How much of it is red, and how much yellow over the red from its left end (health past HEALTH_PER_BAR), as shares
  // of its own length (0 to 1).
  fill: number
  over: number
  // Where its marks go, as shares of its own length (between 0 and 1, the ends left out).
  ticks: number[]
}

const share = (value: number): number => Math.max(0, Math.min(1, value))

// The bar for a player's health out of their most health.
export function healthBar(health: number, maxHealth: number): HealthBarShape {
  const most = Math.max(1, Math.min(HEALTH_PER_BAR, maxHealth))
  const ticks: number[] = []
  for (let at = HEALTH_TICK; at < most; at += HEALTH_TICK) ticks.push(at / most)
  return {
    length: most / HEALTH_PER_BAR,
    fill: share(health / most),
    over: share((health - HEALTH_PER_BAR) / HEALTH_PER_BAR),
    ticks,
  }
}
