import { LIGHTS, type LightSource, type Offering } from '../../../packages/shared/src/index.ts'
import type { RitualView } from './render3d/frame.ts'

// How an altar's ritual is shown over its time (see altar.ts), as fractions of it, 0 to 1: the pedestals' items are drawn
// in one after another up to ITEMS_END, then the barrels' liquid one after another up to LIQUID_END, and the rest is
// the ending, the items closing in and the burst. (With no liquid the items take up to LIQUID_END; with no items the
// liquid starts at once.) The simulation knows nothing of this: only how far through the ritual the altar is.
export const ITEMS_END = 0.55
export const LIQUID_END = 0.8

// When each offering (in the altar's order) is drawn in: its beam from `start` to `end`.
export function offeringWindows(offerings: readonly Offering[]): Array<{ start: number; end: number }> {
  const items = offerings.filter((offering) => offering.item).length
  const liquids = offerings.length - items
  const itemsEnd = liquids === 0 ? LIQUID_END : items === 0 ? 0 : ITEMS_END
  let item = 0
  let liquid = 0
  return offerings.map((offering) => {
    if (offering.item) {
      const span = itemsEnd / items
      return { start: item * span, end: ++item * span }
    }
    const span = (LIQUID_END - itemsEnd) / liquids
    return { start: itemsEnd + liquid * span, end: itemsEnd + ++liquid * span }
  })
}

// How far through being drawn in an offering is at `t`, 0 (not yet) to 1 (done).
export function drawnAt(window: { start: number; end: number }, t: number): number {
  return Math.min(1, Math.max(0, (t - window.start) / Math.max(1e-6, window.end - window.start)))
}

// How strongly each pedestal of a ritual glows (0 to 1), by its offering's place in the altar's order (undefined for a
// barrel's): fading in as the ritual starts, breathing, brighter while its item is drawn from it, and fading with the
// burst after. It gives light round it so, as a torch does (`ritualLights`).
export function pedestalGlows(ritual: RitualView, now: number): Array<number | undefined> {
  const seconds = now / 1000
  if (ritual.glow > 0) return ritual.offerings.map((offering) => (offering.liquid ? undefined : ritual.glow))
  const fadeIn = Math.min(1, ritual.t * 12)
  const windows = offeringWindows(ritual.offerings)
  return ritual.offerings.map((offering, i) => {
    if (offering.liquid) return undefined
    const drawn = drawnAt(windows[i], ritual.t)
    const beam = drawn > 0 && drawn < 1 ? Math.sin(Math.PI * drawn) : 0
    return Math.min(1, fadeIn * (0.65 + 0.1 * Math.sin(seconds * 3 + i)) + 0.35 * beam)
  })
}

// How strongly a ritual's altar glows (0 to 1): fading in as it starts, breathing, brighter and brighter through the
// ending, and fading with the burst after. It gives light round it so, as a torch does (`ritualLights`).
export function altarGlow(ritual: RitualView, now: number): number {
  if (ritual.glow > 0) return ritual.glow
  const fadeIn = Math.min(1, ritual.t * 12)
  const end = Math.min(1, Math.max(0, (ritual.t - LIQUID_END) / (1 - LIQUID_END)))
  return Math.min(1, fadeIn * (0.55 + 0.08 * Math.sin((now / 1000) * 3)) + 0.45 * end * end)
}

// The light a ritual's altar and pedestals give round them, as torches do (drawn as the night's fires and torches are:
// see lighting.ts), as strong as each glows: the altar's a deep red, further and brighter; the pedestals' a torch's
// colour, dimmer (PEDESTAL_LIGHT_MOST of it at most). Each eases to how strong it should be rather than jumping (rising
// over about LIGHT_RISE_MS, falling over about LIGHT_FALL_MS), so it never flickers as a ritual starts or ends, and
// between one ritual and the next when the altar does it again it only dims a little and comes back up; in LIGHT_STEPS
// steps, fine enough to look smooth (the light is worked out again each time one changes).
const ALTAR_LIGHT = { reach: 5.5, color: [1, 0.14, 0.16] as const }
const PEDESTAL_LIGHT = { reach: 3.5, color: LIGHTS.torch.color }
const PEDESTAL_LIGHT_MOST = 0.6
const LIGHT_RISE_MS = 300
const LIGHT_FALL_MS = 900
const LIGHT_STEPS = 40
// Each light as drawn, by its tile and kind ("altar|x,y" or "pedestal|x,y"): how strong (0 to 1), and when that was.
const shining = new Map<string, { x: number; y: number; altar: boolean; strength: number }>()
let shiningAt: number | undefined
export function ritualLights(rituals: readonly RitualView[], now: number): LightSource[] {
  // How strong each should be now.
  const wanted = new Map<string, { x: number; y: number; altar: boolean; strength: number }>()
  for (const ritual of rituals) {
    wanted.set(`altar|${ritual.x},${ritual.y}`, { x: ritual.x, y: ritual.y, altar: true, strength: altarGlow(ritual, now) })
    pedestalGlows(ritual, now).forEach((glow, i) => {
      if (glow === undefined) return
      const offering = ritual.offerings[i]
      const x = ritual.x + offering.dx
      const y = ritual.y + offering.dy
      wanted.set(`pedestal|${x},${y}`, { x, y, altar: false, strength: glow })
    })
  }
  // Each eased towards that (one no longer wanted, towards nothing).
  const ms = shiningAt === undefined ? 0 : Math.min(250, Math.max(0, now - shiningAt))
  shiningAt = now
  for (const [key, want] of wanted) if (!shining.has(key)) shining.set(key, { ...want, strength: 0 })
  const lights: LightSource[] = []
  for (const [key, light] of shining) {
    const target = wanted.get(key)?.strength ?? 0
    const over = target > light.strength ? LIGHT_RISE_MS : LIGHT_FALL_MS
    light.strength += (target - light.strength) * (1 - Math.exp(-ms / over))
    const strength = Math.round(light.strength * LIGHT_STEPS) / LIGHT_STEPS
    if (strength <= 0) {
      if (target <= 0) shining.delete(key)
      continue
    }
    const { reach, color } = light.altar ? ALTAR_LIGHT : PEDESTAL_LIGHT
    const most = light.altar ? 1 : PEDESTAL_LIGHT_MOST
    lights.push({ x: light.x, y: light.y, reach, color: [color[0] * strength * most, color[1] * strength * most, color[2] * strength * most] })
  }
  return lights
}
