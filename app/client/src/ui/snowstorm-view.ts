import { createOverlayCanvas, easeToward } from './overlay-canvas.ts'

// The snowstorm's haze: in the cold, a white haze over whichever view draws the world, on a canvas of its own,
// thickest at the edges of the view, so the deep cold is a near whiteout. How heavy the snow is (0 to 1, see snowAt in
// terrain.ts) sets how white it goes. It eases from one strength to the next, so walking into the cold it thickens
// rather than switching on. (The snow itself falls in the world: see render3d/snowfall.ts.)

// How fast the strength follows where the player is, per second.
const EASE_PER_SECOND = 0.6

export type Snowstorm = {
  // How heavy the snow should be now, the ms since the last frame, and the sky's light (0 to 1: see lighting.ts), which
  // the haze is as bright as, as the snow on the ground is.
  update(target: number, elapsedMs: number, light?: number): void
  // How much of the haze is shown, as a share of all of it (the Graphics settings's weather effects).
  setAmount(amount: number): void
  dispose(): void
}

export function createSnowstorm(container: HTMLElement): Snowstorm {
  const { canvas, context, size, dispose } = createOverlayCanvas(container, 'snowstorm')
  let strength = 0
  let amount = 1
  // The strength the haze was last drawn at (it is drawn again only when that changes, or the view's size does).
  let drawn = { strength: -1, width: 0, height: 0, light: -1 }

  return {
    setAmount(next) {
      amount = next
    },
    update(target, elapsedMs, light = 1) {
      if (!context) return
      strength = easeToward(strength, target * amount, EASE_PER_SECOND, elapsedMs / 1000)
      const { width, height, ratio } = size
      if (strength < 0.002) {
        if (canvas.style.opacity !== '0') {
          context.setTransform(ratio, 0, 0, ratio, 0, 0)
          context.clearRect(0, 0, width, height)
          canvas.style.opacity = '0'
        }
        drawn = { strength: -1, width: 0, height: 0, light: -1 }
        return
      }
      canvas.style.opacity = '1'
      if (Math.abs(strength - drawn.strength) < 0.002 && Math.abs(light - drawn.light) < 0.004 && width === drawn.width && height === drawn.height) return
      drawn = { strength, width, height, light }
      // Its white in that light, as the screen shows a lit surface's (the light made the screen's colour).
      const shade = light >= 0.0031308 ? 1.055 * Math.pow(Math.min(1, light), 1 / 2.4) - 0.055 : 12.92 * Math.max(0, light)
      const [r, g, b] = [235, 242, 250].map((value) => Math.round(value * shade))
      // Drawn in the view's own pixels (sizing the canvas to the view starts it afresh).
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      // A white haze over everything, thickest at the edges.
      const haze = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.2, width / 2, height / 2, Math.max(width, height) * 0.75)
      // Many stops along a smooth curve, so the haze has no rings in it.
      const inner = 0.12 * strength
      const outer = 0.7 * strength * strength + 0.12 * strength
      for (let i = 0; i <= 8; i++) {
        const t = i / 8
        haze.addColorStop(t, `rgba(${r}, ${g}, ${b}, ${(inner + (outer - inner) * t * t * (3 - 2 * t)).toFixed(4)})`)
      }
      context.fillStyle = haze
      context.fillRect(0, 0, width, height)
    },
    dispose,
  }
}
