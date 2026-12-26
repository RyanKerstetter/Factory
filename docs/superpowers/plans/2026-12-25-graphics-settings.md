# Graphics Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Graphics tab in the pause menu's settings: icon style (pixel art or high resolution), shadows, render
resolution, antialiasing, frame rate limit, interface size, weather effects, FPS counter and fullscreen.

**Architecture:** The graphics settings join `Settings` (localStorage) beside bindings and volumes. Each part of the
page subscribes and applies its own: icons.ts swaps pictures, three-view.ts its renderer, game.ts the screen.

**Tech Stack:** TypeScript, three.js, DOM, node:test via tsx.

**Spec:** `docs/superpowers/specs/2026-12-25-graphics-settings-design.md`

## Global Constraints

- No commit, stage or push (Ryan's rule): files are left in the working tree.
- Defaults are today's look: pixel art, shadows High, 100%, antialiasing on, unlimited, interface 100%, weather Full, FPS
  counter off.
- No server, save or gameplay change. The frost overlay always stays.
- LF, comments hand-wrapped at 120, Prettier at 160. Plain-word comments in the code's style.
- Checks: `npm run typecheck`, `npx eslint .`, `npx prettier --check .`, `npm test` (477 tests, 475 pass, 2 skipped now).
- Settings open from the pause menu only (the main menu has none): the tab is there.

## Review Focus

1. Saved settings from before this change (no `graphics` key) load as the defaults.
2. A high-res file missing (maple-log) falls back to the pixel picture, in menus and in the world.
3. Switching antialiasing keeps the mouse working (the listeners' element stays), and the world still draws (shadow map
   and textures remade on the new renderer).
4. Interface size: the drag ghost, tooltip and pet ring land under the mouse at 75% and 150%.
5. Metal items keep their painted colours after switching icon style back and forth.

---

### Task 1: The graphics settings, kept

**Files:** Modify `app/client/src/settings.ts`. Test: `tests/graphics-settings.test.ts`.

**Interfaces — Produces:**

```ts
export type IconStyle = 'pixel' | 'high'
export type ShadowQuality = 'off' | 'low' | 'high'
export type WeatherEffects = 'full' | 'reduced' | 'off'
export type Graphics = {
  icons: IconStyle; shadows: ShadowQuality; resolution: 0.5 | 0.75 | 1; antialias: boolean
  frameLimit: 30 | 60 | 0 // 0: unlimited
  interfaceScale: number // 0.75 to 1.5, in steps of 0.05
  weather: WeatherEffects; fpsCounter: boolean
}
export const DEFAULT_GRAPHICS: Readonly<Graphics>
Settings.graphics: Graphics
Settings.setGraphics(change: Partial<Graphics>): void // each value checked as load checks it; changed() after
Settings.resetGraphics(): void
```

- [ ] Write tests (a `localStorage` stub on globalThis, a Map): defaults with nothing stored; defaults when stored
      settings have no `graphics` (bindings kept); a stored valid graphics loads; bad values (`shadows: 'ultra'`,
      `interfaceScale: 9`, `resolution: 0.3`) fall back per field (scale clamped to 1.5); `setGraphics` saves and tells
      subscribers; `resetGraphics` puts the defaults back.
- [ ] Run `npx tsx --test tests/graphics-settings.test.ts`: FAIL (no `graphics`).
- [ ] Implement in settings.ts; save writes `graphics` with the rest.
- [ ] Run again: PASS.

### Task 2: Icon style

**Files:** Modify `app/client/src/ui/icons.ts`, `app/client/src/ui/dom.ts` (or icons.ts) for an item image helper,
`app/client/src/ui/recipe-book.ts`, `app/client/src/ui/inventory-view.ts`, `app/client/src/render3d/item-pictures.ts`,
`app/client/src/style.css`. Test: `tests/graphics-settings.test.ts`.

**Interfaces — Produces:**

```ts
// icons.ts
export function iconPath(file: string, style: IconStyle, has: (path: string) => boolean): string
//   'icons/x.png' → 'high-res-icons/x.png' when style is 'high' and has() it, else the file as given
export function isSmoothPicture(width: number): boolean // wider than 32 pixels
export function setIconStyle(style: IconStyle): Promise<void> // repaints metals, swaps every shown icon
export function subscribeIcons(listener: () => void): () => void
// item-pictures.ts listens and reloads each texture it made into the same texture object
```

- [ ] Tests: `iconPath` for both styles, a missing high-res file falling back, a path outside `icons/` untouched;
      `isSmoothPicture(16)` false, `(32)` false, `(1024)` true. Run: FAIL. Implement. Run: PASS.
- [ ] Every icon `<img>` carries `data-item`; `showIcon` and a new `itemImage(className, item)` (used where
      `pixelImage(..., iconUrl(item))` is now) set it. On load, an image is smooth or pixelated by its natural width.
      `setIconStyle` clears painted metals, prepares again for the style, then resets every `img[data-item]`.
- [ ] item-pictures.ts: filters by the picture's width (Nearest for small; Linear with mipmaps for large), set when it
      loads; on a style change each made texture gets the new picture (`needsUpdate`).
- [ ] game.ts: `setIconStyle(settings.graphics.icons)` before the game draws (with `prepareIcons`), and on change.

### Task 3: The 3D view's settings

**Files:** Modify `app/client/src/render3d/three-view.ts`, `app/client/src/render3d/game-view.ts`,
`app/client/src/game/controls.ts`, `app/client/src/game/panel-actions.ts` (and whatever the typecheck names). Test:
`tests/graphics-settings.test.ts`.

**Interfaces — Produces:**

```ts
// three-view.ts (exported for tests)
export function pixelRatioFor(resolution: number, devicePixelRatio: number): number // min(2, dpr || 1) × resolution
export function frameDue(now: number, last: number, limit: number): boolean // limit 0 always; else now - last ≥ 1000 / limit - 1
export function shadowTexels(quality: ShadowQuality): number // high: today's SHADOW_TEXELS; low: half; off: 0
// GameView
readonly surface: HTMLElement // replaces `canvas`: a holder the WebGL canvas sits in, kept when the renderer is remade
setGraphics(graphics: Graphics): void
stats(): ViewStats & { fps: number } // frames drawn in the last second
```

- [ ] Tests for the three helpers (`frameDue(1000, 984, 60)` true at a 60 Hz frame, `frameDue(1000, 984, 30)` false,
      `frameDue(x, x, 0)` true). Run: FAIL. Implement. Run: PASS.
- [ ] `setGraphics`: resolution sets the pixel ratio and size; shadows set `sun.castShadow` and the texels (map size cap
      halves on low), the map remade; antialias, when changed, makes a new renderer (same settings), moves the canvas
      into `surface`, nulls the shadow map and disposes the old renderer; frame limit gates the loop with `frameDue`.
- [ ] Callers use `surface` (pointer listeners, `setPointerCapture`, the `elementFromPoint` check becomes
      `surface.contains(...)`).

### Task 4: The screen: interface size, weather, FPS counter, fullscreen

**Files:** Modify `app/client/src/game.ts`, `app/client/src/style.css`, `app/client/src/ui/snowstorm-view.ts`,
`app/client/src/render3d/snowfall.ts` / `world-scene.ts` (a weather amount), `app/client/src/game/frame-loop.ts`, the
HUD (an FPS readout), and the drag ghost / tooltip / pet ring if they land off the mouse when scaled.

- [ ] Interface size: CSS `zoom` on `.game-hud` (and body-level popups: drag ghost, tooltip) from the setting; fix any
      element placed from mouse coordinates so it lands under the mouse.
- [ ] Weather: an amount (Full 1, Reduced 0.4, Off 0) multiplies the haze strength and how much snow falls.
- [ ] FPS counter: a small readout in a corner, from `view.stats().fps`, shown when on.
- [ ] Fullscreen: `requestFullscreen` / `exitFullscreen` on the page; not saved; the settings view refreshes on
      `fullscreenchange`.

### Task 5: The Graphics tab, docs, and a look in the game

**Files:** Modify `app/client/src/ui/settings-view.ts`, `app/client/src/style.css`, `docs/playing.md` (and
`docs/architecture.md` where settings or icons are described), `README.md` only if it names the settings.

- [ ] A Graphics tab after Audio: a dropdown each for icon style, shadows, resolution, frame limit, weather; a slider
      for interface size; checkboxes for antialiasing, FPS counter, fullscreen; Reset to defaults (not fullscreen).
- [ ] Docs: the graphics settings in plain words, the high-res icons folder and its fallback (no data values).
- [ ] All checks (Global Constraints). Then the real game in a browser: each setting changed and seen to apply, a
      screenshot each for icons (both styles), shadows off, interface 150%; the mouse still works after antialiasing is
      switched; settings survive a reload.
