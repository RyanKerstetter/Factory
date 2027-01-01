// The player's settings: which keys do what, how loud the game is, and how it is drawn. They are kept in this browser
// (localStorage), so they last from one game to the next; anything missing or unreadable falls back to the default.

// What a key can be bound to. The mouse buttons (attack, place), Escape (the menu) and the wheel (zoom) are fixed.
export type Action =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'inventory'
  | 'hotbar1'
  | 'hotbar2'
  | 'hotbar3'
  | 'hotbar4'
  | 'hotbar5'
  | 'hotbar6'
  | 'hotbar7'
  | 'hotbar8'
  | 'hotbar9'
  | 'hand'
  | 'eat'
  | 'rotate'
  | 'players'
  | 'map'
  | 'quests'
  | 'debug'

export type ActionInfo = { action: Action; label: string; group: string }

// Every action, in the order the controls list shows them.
export const ACTIONS: readonly ActionInfo[] = [
  { action: 'up', label: 'Up', group: 'Movement' },
  { action: 'down', label: 'Down', group: 'Movement' },
  { action: 'left', label: 'Left', group: 'Movement' },
  { action: 'right', label: 'Right', group: 'Movement' },
  { action: 'inventory', label: 'Inventory', group: 'Inventory' },
  { action: 'hotbar1', label: 'Slot 1', group: 'Inventory' },
  { action: 'hotbar2', label: 'Slot 2', group: 'Inventory' },
  { action: 'hotbar3', label: 'Slot 3', group: 'Inventory' },
  { action: 'hotbar4', label: 'Slot 4', group: 'Inventory' },
  { action: 'hotbar5', label: 'Slot 5', group: 'Inventory' },
  { action: 'hotbar6', label: 'Slot 6', group: 'Inventory' },
  { action: 'hotbar7', label: 'Slot 7', group: 'Inventory' },
  { action: 'hotbar8', label: 'Slot 8', group: 'Inventory' },
  { action: 'hotbar9', label: 'Slot 9', group: 'Inventory' },
  { action: 'hand', label: 'Put away', group: 'Inventory' },
  { action: 'eat', label: 'Eat', group: 'Inventory' },
  { action: 'rotate', label: 'Rotate', group: 'Inventory' },
  { action: 'players', label: 'Players', group: 'Other' },
  { action: 'map', label: 'Map', group: 'Other' },
  { action: 'quests', label: 'Quests', group: 'Other' },
  { action: 'debug', label: 'Debug', group: 'Other' },
]

export const HOTBAR_ACTIONS: readonly Action[] = ['hotbar1', 'hotbar2', 'hotbar3', 'hotbar4', 'hotbar5', 'hotbar6', 'hotbar7', 'hotbar8', 'hotbar9']

// Each action has two keys, either of which may be unbound (null). Keys are KeyboardEvent codes ("KeyW"), which
// name the key's place on the keyboard whatever the layout.
export type Binding = [string | null, string | null]
export type Bindings = Record<Action, Binding>

export const DEFAULT_BINDINGS: Readonly<Bindings> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  inventory: ['KeyE', null],
  hotbar1: ['Digit1', null],
  hotbar2: ['Digit2', null],
  hotbar3: ['Digit3', null],
  hotbar4: ['Digit4', null],
  hotbar5: ['Digit5', null],
  hotbar6: ['Digit6', null],
  hotbar7: ['Digit7', null],
  hotbar8: ['Digit8', null],
  hotbar9: ['Digit9', null],
  hand: ['KeyQ', null],
  eat: ['KeyF', null],
  rotate: ['KeyR', null],
  players: ['Tab', null],
  map: ['KeyM', null],
  quests: ['KeyL', null],
  debug: ['F3', null],
}

// Keys that cannot be bound: Escape always opens the menu.
export const RESERVED_KEYS: ReadonlySet<string> = new Set(['Escape'])

const STORAGE_KEY = 'factory-game.settings'

// The sound has a volume of its own for each kind of sound, under the master volume, which sets them all.
export type VolumeChannel = 'master' | 'effects' | 'footsteps' | 'others' | 'ambience'
export type Volumes = Record<VolumeChannel, number>

export const VOLUME_CHANNELS: ReadonlyArray<{ channel: VolumeChannel; label: string }> = [
  { channel: 'master', label: 'Master' },
  { channel: 'effects', label: 'Effects' },
  { channel: 'footsteps', label: 'Footsteps' },
  { channel: 'others', label: 'Other players' },
  { channel: 'ambience', label: 'Ambience' },
]

export const DEFAULT_VOLUMES: Readonly<Volumes> = { master: 0.5, effects: 1, footsteps: 0.8, others: 0.5, ambience: 0.8 }

// How the game is drawn (the Graphics tab). The icons: the pixel art under res/icons/, or the high resolution pictures
// under res/high-res-icons/ (see ui/icons.ts). The sun's shadows: none, cheaper with their corners a little rounder, or
// as sharp as they come. How many pixels the 3D view draws, as a share of the screen's own (at most 2 a CSS pixel). At
// most how many frames a second it draws (0: as many as the screen shows). How big the interface over the game is (as
// chosen: it is drawn at the nearest size the screen offers). How much of the snow (its haze over the view, and the
// snow falling) is shown: the frost as the player cools always is. And whether the frames a second are shown. (The 3D
// view's edges are never smoothed: it is drawn as hard edged as the pixel art.) And the UI pack the interface is drawn
// in: a folder under res/ui/, by its name (see ui/ui-pack.ts; one with no such folder is drawn as DEFAULT_UI_PACK).
export type IconStyle = 'pixel' | 'high'
export type UiPack = string
export type ShadowQuality = 'off' | 'low' | 'high'
export type WeatherEffects = 'full' | 'reduced' | 'off'
export type Graphics = {
  icons: IconStyle
  shadows: ShadowQuality
  resolution: number
  frameLimit: number
  interfaceScale: number
  weather: WeatherEffects
  fpsCounter: boolean
  uiPack: UiPack
}

export const ICON_STYLES: readonly IconStyle[] = ['pixel', 'high']
export const SHADOW_QUALITIES: readonly ShadowQuality[] = ['off', 'low', 'high']
export const RESOLUTIONS: readonly number[] = [0.5, 0.75, 1]
export const FRAME_LIMITS: readonly number[] = [30, 60, 0]
export const WEATHER_EFFECTS: readonly WeatherEffects[] = ['full', 'reduced', 'off']
// What a UI pack's name can be: a folder's name, in lower case, of letters, digits, dashes and underscores. And the
// one the interface is drawn in until another is chosen.
const UI_PACK_NAME = /^[a-z0-9][a-z0-9_-]*$/
export const DEFAULT_UI_PACK: UiPack = 'gray'
// The interface's size: from INTERFACE_SMALLEST to INTERFACE_LARGEST, as a screen offers it (see interfaceSteps).
export const INTERFACE_SMALLEST = 0.5
export const INTERFACE_LARGEST = 2

// The pixel art icons (16 pixels a side) are shown at ICON_LEAST_TIMES their size or a whole multiple of it (32 CSS
// pixels in the slots, the recipes and their ingredients; 64 in the hotbar: see style.css).
const ICON_LEAST_TIMES = 2

// The interface's sizes a screen offers, smallest first: those at which a pixel of the pixel art icons is a whole number
// of the screen's pixels wherever they are shown, so each is as wide as the next. That is, the size times the screen's
// own scaling (devicePixelRatio: Windows' display scaling, or a sharp laptop's 2) times ICON_LEAST_TIMES is whole: on a
// screen without scaling, every half. (Kept to four places: a third is 0.3333.)
export function interfaceSteps(devicePixelRatio: number): number[] {
  const perStep = (devicePixelRatio || 1) * ICON_LEAST_TIMES
  const steps: number[] = []
  for (let whole = Math.ceil(INTERFACE_SMALLEST * perStep - 1e-9); whole / perStep <= INTERFACE_LARGEST + 1e-9; whole++) {
    if (whole > 0) steps.push(Math.round((whole / perStep) * 10_000) / 10_000)
  }
  return steps.length > 0 ? steps : [1]
}

// The size the interface is drawn at on a screen: of the sizes it offers, the nearest to the one chosen (the smaller of
// two as near).
export function interfaceScaleOn(chosen: number, devicePixelRatio: number): number {
  let best = 1
  let bestOff = Number.POSITIVE_INFINITY
  for (const step of interfaceSteps(devicePixelRatio)) {
    const off = Math.abs(step - chosen)
    if (off < bestOff - 1e-9) {
      best = step
      bestOff = off
    }
  }
  return best
}

export const DEFAULT_GRAPHICS: Readonly<Graphics> = {
  icons: 'pixel',
  shadows: 'high',
  resolution: 1,
  frameLimit: 0,
  interfaceScale: 1,
  weather: 'full',
  fpsCounter: false,
  uiPack: DEFAULT_UI_PACK,
}

// A graphics setting as it can be, or undefined if it cannot be (the interface's size is held to its range, in steps).
const GRAPHICS_CHECKS: { [K in keyof Graphics]: (value: unknown) => Graphics[K] | undefined } = {
  icons: (value) => ICON_STYLES.find((style) => style === value),
  shadows: (value) => SHADOW_QUALITIES.find((quality) => quality === value),
  resolution: (value) => RESOLUTIONS.find((resolution) => resolution === value),
  frameLimit: (value) => FRAME_LIMITS.find((limit) => limit === value),
  interfaceScale: (value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(Math.min(INTERFACE_LARGEST, Math.max(INTERFACE_SMALLEST, value)) * 10_000) / 10_000
      : undefined,
  weather: (value) => WEATHER_EFFECTS.find((weather) => weather === value),
  fpsCounter: (value) => (typeof value === 'boolean' ? value : undefined),
  uiPack: (value) => (typeof value === 'string' && UI_PACK_NAME.test(value) ? value : undefined),
}

// Those of `values` that can be, checked.
function checkedGraphics(values: Partial<Record<string, unknown>>): Partial<Graphics> {
  const checked: Partial<Record<keyof Graphics, unknown>> = {}
  for (const key of Object.keys(GRAPHICS_CHECKS) as Array<keyof Graphics>) {
    const value = GRAPHICS_CHECKS[key](values[key])
    if (value !== undefined) checked[key] = value
  }
  return checked as Partial<Graphics>
}

type Stored = {
  bindings?: Partial<Record<string, unknown>>
  volumes?: Partial<Record<string, unknown>>
  muted?: unknown
  graphics?: Partial<Record<string, unknown>>
}

export class Settings {
  private bindings: Bindings = cloneBindings(DEFAULT_BINDINGS)
  private byCode = new Map<string, Action>()
  private listeners = new Set<() => void>()
  volumes: Volumes = { ...DEFAULT_VOLUMES }
  muted = false
  graphics: Graphics = { ...DEFAULT_GRAPHICS }

  constructor() {
    this.load()
    this.index()
  }

  // The action a key does, if any.
  actionOf(code: string): Action | undefined {
    return this.byCode.get(code)
  }

  binding(action: Action): Binding {
    return this.bindings[action]
  }

  // Binds one of an action's two keys (or unbinds it, with null). A key bound to another action is taken from it, so
  // one key never does two things.
  bind(action: Action, which: 0 | 1, code: string | null): void {
    if (code !== null && RESERVED_KEYS.has(code)) return
    if (code !== null) {
      for (const other of ACTIONS) {
        const binding = this.bindings[other.action]
        if (binding[0] === code) binding[0] = null
        if (binding[1] === code) binding[1] = null
      }
    }
    this.bindings[action][which] = code
    this.changed()
  }

  setVolume(channel: VolumeChannel, volume: number): void {
    this.volumes[channel] = clamp01(volume)
    this.changed()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.changed()
  }

  resetAudio(): void {
    this.volumes = { ...DEFAULT_VOLUMES }
    this.muted = false
    this.changed()
  }

  // Changes graphics settings: any that cannot be are left as they were.
  setGraphics(change: Partial<Graphics>): void {
    this.graphics = { ...this.graphics, ...checkedGraphics(change) }
    this.changed()
  }

  resetGraphics(): void {
    this.graphics = { ...DEFAULT_GRAPHICS }
    this.changed()
  }

  resetControls(): void {
    this.bindings = cloneBindings(DEFAULT_BINDINGS)
    this.changed()
  }

  // A short name for the first key bound to an action, for hints ("E"), or an empty string if it has none.
  keyLabel(action: Action): string {
    const [first, second] = this.bindings[action]
    const code = first ?? second
    return code ? keyName(code) : ''
  }

  // Calls `listener` whenever a setting changes. Gives back a function that stops it.
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private changed(): void {
    this.index()
    this.save()
    for (const listener of this.listeners) listener()
  }

  private index(): void {
    this.byCode = new Map()
    for (const { action } of ACTIONS) {
      for (const code of this.bindings[action]) if (code && !this.byCode.has(code)) this.byCode.set(code, action)
    }
  }

  private load(): void {
    let stored: Stored | undefined
    try {
      const text = localStorage.getItem(STORAGE_KEY)
      stored = text ? (JSON.parse(text) as Stored) : undefined
    } catch {
      stored = undefined
    }
    if (!stored || typeof stored !== 'object') return
    const volume = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? clamp01(value) : undefined)
    for (const { channel } of VOLUME_CHANNELS) this.volumes[channel] = volume(stored.volumes?.[channel]) ?? this.volumes[channel]
    if (typeof stored.muted === 'boolean') this.muted = stored.muted
    if (stored.graphics && typeof stored.graphics === 'object') this.graphics = { ...this.graphics, ...checkedGraphics(stored.graphics) }
    const saved = stored.bindings
    if (!saved || typeof saved !== 'object') return
    for (const { action } of ACTIONS) {
      const binding = saved[action]
      if (!Array.isArray(binding) || binding.length !== 2) continue
      const key = (value: unknown): string | null => (typeof value === 'string' && !RESERVED_KEYS.has(value) ? value : null)
      this.bindings[action] = [key(binding[0]), key(binding[1])]
    }
    // An action new since the settings were saved keeps its default keys, taken from whatever had them (Tab, once the
    // inventory's second key, is now who is playing).
    for (const { action } of ACTIONS) {
      if (Array.isArray(saved[action])) continue
      for (const code of DEFAULT_BINDINGS[action]) {
        if (!code) continue
        for (const { action: other } of ACTIONS) {
          if (other === action) continue
          this.bindings[other] = this.bindings[other].map((bound) => (bound === code ? null : bound)) as Binding
        }
      }
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ bindings: this.bindings, volumes: this.volumes, muted: this.muted, graphics: this.graphics }))
    } catch {
      // Storage is off or full: the settings still hold for this visit.
    }
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function cloneBindings(bindings: Readonly<Bindings>): Bindings {
  const copy = {} as Bindings
  for (const { action } of ACTIONS) copy[action] = [...bindings[action]] as Binding
  return copy
}

const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  Backspace: 'Backspace',
  ShiftLeft: 'L Shift',
  ShiftRight: 'R Shift',
  ControlLeft: 'L Ctrl',
  ControlRight: 'R Ctrl',
  AltLeft: 'L Alt',
  AltRight: 'R Alt',
  MetaLeft: 'L Meta',
  MetaRight: 'R Meta',
  CapsLock: 'Caps',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
}

// How a key code is written for a player: "KeyW" is W, "Digit1" is 1, "Numpad1" is Num 1.
export function keyName(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code]
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`
  return code
}
