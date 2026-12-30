import type { TileBounds } from '../camera.ts'
import type { Graphics } from '../settings.ts'
import type { WorldFrame } from './frame.ts'

// How the world is shown on the page (three-view.ts: three.js, from above at a slant). The game (game.ts) works out
// what to draw (a WorldFrame) and talks to the view only through this.
export type ViewStats = { renderMs: number; calls: number; triangles: number; fps: number }

export interface GameView {
  readonly canvas: HTMLCanvasElement
  // Points the camera at `focus` (in tiles) at `zoom` (see camera.ts's camera tuning) for this frame. `pick` and
  // `visible` answer for where it last looked.
  look(focus: { x: number; y: number }, zoom: number): void
  // The point on the ground, in tiles, under a point on the canvas (in CSS pixels from its top left).
  pick(point: { x: number; y: number }): { x: number; y: number }
  // The point on the ground itself under a point on the canvas, whatever stands there (for aiming an attack: `pick`
  // takes a tree or a building under the mouse to be at the middle of its tile).
  aim(point: { x: number; y: number }): { x: number; y: number }
  // Where a point in the world (tiles, `height` over the ground) is on the canvas, as `pick` takes one.
  project(at: { x: number; y: number }, height: number): { x: number; y: number }
  // The tiles in view, with a margin all round.
  visible(): TileBounds
  draw(frame: WorldFrame): void
  // Calls `frame` before drawing, every frame, from now on.
  start(frame: () => void): void
  // Draws as the Graphics settings now say (see settings.ts): the shadows, the render resolution and the frame rate
  // limit.
  setGraphics(graphics: Readonly<Graphics>): void
  // A line about the view for the debug overlay.
  describe(): string
  // How much the last frame drawn took: the time spent drawing it (on the page: the graphics card's own time comes
  // after), and how many draw calls and triangles it was; and how many frames it drew in the last second.
  stats(): ViewStats
  destroy(): void
}
