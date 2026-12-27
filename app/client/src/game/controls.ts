import type { Zoom } from '../camera.ts'
import { isMovementAction, isTypingIn, type HeldKeys } from '../input.ts'
import { HOTBAR_ACTIONS } from '../settings.ts'
import type { InventoryPanels } from '../ui/inventory-view.ts'
import type { MapView } from '../ui/map-view.ts'
import type { PetMenu } from '../ui/pet-menu-view.ts'
import type { Attacks } from './combat/attacks.ts'
import type { Game } from './context.ts'
import type { DebugInfo } from './debug.ts'
import type { PageUi } from './page-ui.ts'
import type { Pets } from './creatures/pets.ts'
import type { Reeling } from './player/reeling.ts'
import type { Use } from './player/use.ts'

// A notch of the mouse wheel, in pixels (about what browsers call one): a hotbar slot.
const WHEEL_NOTCH = 100

export type ControlParts = {
  keys: HeldKeys
  zoom: Zoom
  attacks: Attacks
  use: Use
  pageUi: PageUi
  map: MapView
  panels: InventoryPanels
  debug: DebugInfo
  pets: Pets
  petMenu: PetMenu
  reeling: Reeling
}

// The player's input, from when it is made until `dispose`: the mouse over the world (the left button attacks, or puts
// down what is held; the right uses things, or, pressed over the player's pet, holds its menu open: see PetMenu; the
// wheel picks the hotbar slot, or zooms with Alt held), and the keys (see settings.ts for which key does what). While
// the pause menu is open, neither reaches the game.
export class Controls {
  // Whether the left button is held down to attack (see Attacks.update), or to put down what is held (dragged across
  // tiles, it goes on putting it down: see Use.putDown); whether the right is (dragged across drying racks or stacks of
  // bricks, it goes on hanging or stacking what is held: see Use.drag); and the tile either was last over.
  private leftHeld = false
  private placing = false
  private rightHeld = false
  private lastDragTile: { x: number; y: number } | undefined
  // A trackpad's small turns of the wheel, added up, in hotbar slots (see `onWheel`).
  private wheelSlots = 0

  constructor(
    private readonly game: Game,
    private readonly parts: ControlParts,
  ) {
    const canvas = game.view.canvas
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointerleave', this.onPointerLeave)
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    // No browser menu on a right click anywhere in the game (over the panels as much as the world).
    window.addEventListener('contextmenu', this.onContextMenu)
    window.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    // The browser lets the page make sound only once the player has pressed something.
    window.addEventListener('pointerdown', this.unlockSound, true)
    window.addEventListener('keydown', this.unlockSound, true)
  }

  get leftDown(): boolean {
    return this.leftHeld
  }

  dispose(): void {
    const canvas = this.game.view.canvas
    canvas.removeEventListener('pointermove', this.onPointerMove)
    canvas.removeEventListener('pointerdown', this.onPointerDown)
    canvas.removeEventListener('pointerleave', this.onPointerLeave)
    canvas.removeEventListener('wheel', this.onWheel)
    window.removeEventListener('contextmenu', this.onContextMenu)
    window.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    window.removeEventListener('pointerdown', this.unlockSound, true)
    window.removeEventListener('keydown', this.unlockSound, true)
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const { pause, pointer } = this.game
    pointer.at = { x: event.offsetX, y: event.offsetY }
    this.parts.reeling.move()
    if (this.parts.petMenu.isOpen) {
      this.parts.petMenu.move(pointer.at)
      return
    }
    const tile = pointer.tile()
    if (!tile || pause.isOpen) return
    const placing = this.placing && this.parts.use.holdsPutDown()
    if (!placing && !(this.rightHeld && this.parts.use.holdsHung())) return
    const last = this.lastDragTile ?? tile
    if (last.x === tile.x && last.y === tile.y) return
    this.lastDragTile = tile
    // Every tile on the way from the last one, not only where the mouse was seen: a quick drag skips none.
    const steps = Math.max(Math.abs(tile.x - last.x), Math.abs(tile.y - last.y))
    for (let step = 1; step <= steps; step++) {
      const on = { x: last.x + Math.round(((tile.x - last.x) * step) / steps), y: last.y + Math.round(((tile.y - last.y) * step) / steps) }
      if (placing) this.parts.use.putDown(on, true)
      else this.parts.use.drag(on)
    }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    const { pause, pointer } = this.game
    pointer.at = { x: event.offsetX, y: event.offsetY }
    const tile = pointer.tile()
    if (!tile || pause.isOpen) return
    this.lastDragTile = tile
    if (event.button === 0) {
      // With a fish on the line, the left button held pulls it in (see reeling.ts), followed wherever the pointer goes.
      if (this.parts.reeling.press()) {
        this.game.view.canvas.setPointerCapture(event.pointerId)
        return
      }
      // Holding something put down (a building, an acorn, berries, a seed, a raft), the left button only puts it down,
      // wherever it is pressed: it never attacks (nor eats berries or mushrooms), and where the thing cannot go (over a
      // grown crop, a tree, an animal) the press says why not. Held and dragged, it goes on putting it down along the
      // way.
      if (this.parts.use.holdsPutDown()) {
        this.placing = true
        this.parts.use.putDown(tile, false)
        return
      }
      // Holding food, the left button eats it (it does not attack).
      if (this.parts.use.eatHeld()) return
      // Holding a spade, it digs; holding a bug, it is let go.
      if (this.parts.use.useHeld(tile)) return
      this.leftHeld = true
      this.parts.attacks.press()
    } else if (event.button === 2) {
      // Over the player's own pet: its menu, held open while the button is.
      const pet = this.parts.pets.hovered !== undefined ? this.parts.pets.mine() : undefined
      if (pet && pet.id === this.parts.pets.hovered) {
        this.parts.petMenu.open(pointer.at, pet.mode)
        return
      }
      this.rightHeld = true
      this.parts.use.click(tile, event.ctrlKey)
    }
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.button === 0) {
      this.leftHeld = false
      this.placing = false
      this.parts.attacks.release()
      this.parts.reeling.release()
    }
    if (event.button === 2) {
      this.rightHeld = false
      if (this.parts.petMenu.isOpen) {
        const choice = this.parts.petMenu.pick()
        if (choice) this.game.send({ k: 'pet', act: choice })
      }
    }
  }

  private readonly onPointerLeave = (): void => {
    this.game.pointer.at = undefined
  }

  // The wheel picks the hotbar slot, a slot a notch (down for the next, wrapping round; from bare hands, from the slot
  // held before); with Alt held it zooms. A trackpad's many small turns are added up, a slot for each notch's worth.
  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    // Lines or pages (some mice, some browsers) as pixels, a notch being about 100.
    const scale = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 800 : 1
    if (event.altKey) {
      this.parts.zoom.wheel(event.deltaY * scale)
      return
    }
    const pixels = event.deltaY * scale
    if (pixels === 0) return
    let steps: number
    if (Math.abs(pixels) >= WHEEL_NOTCH / 2) {
      // A mouse wheel's notch (however many pixels the browser calls it): one slot.
      steps = Math.sign(pixels)
      this.wheelSlots = 0
    } else {
      // A trackpad's small turns, added up (starting again when it turns the other way).
      if (Math.sign(pixels) !== Math.sign(this.wheelSlots)) this.wheelSlots = 0
      this.wheelSlots += pixels / WHEEL_NOTCH
      steps = Math.trunc(this.wheelSlots)
      this.wheelSlots -= steps
      if (steps === 0) return
    }
    this.game.selection.scroll(steps)
  }

  private readonly onContextMenu = (event: Event): void => event.preventDefault()

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const { open, pause, selection, settings } = this.game
    const { debug, keys, map, pageUi, use } = this.parts
    if (isTypingIn(event.target)) return
    // Alt (held to zoom) is the game's: the browser does not take it to its menu.
    if (event.key === 'Alt') event.preventDefault()
    // Escape goes back: out of the pause menu, the map, or what is open; with nothing open, into the pause menu.
    if (event.code === 'Escape') {
      event.preventDefault()
      if (this.parts.petMenu.isOpen) this.parts.petMenu.close()
      else if (pause.isOpen) pause.back()
      else if (map.isOpen) map.close()
      else if (open.anything) open.close()
      else {
        this.letGo()
        pause.open()
      }
      return
    }
    if (pause.isOpen) return
    if (event.code === 'F9' && import.meta.env.DEV) {
      event.preventDefault()
      debug.corrupt()
      return
    }
    const action = settings.actionOf(event.code)
    if (!action) return
    event.preventDefault()
    if (isMovementAction(action)) {
      keys.press(event.code)
      return
    }
    if (event.repeat) return
    const slot = HOTBAR_ACTIONS.indexOf(action)
    if (slot >= 0) this.hotbarKey(slot)
    else if (action === 'hand') selection.toggleHand()
    else if (action === 'inventory') {
      if (open.anything) open.close()
      else open.show({ k: 'inventory' })
    } else if (action === 'eat') use.drink()
    else if (action === 'rotate') selection.rotate()
    else if (action === 'players') pageUi.showingPlayers = true
    else if (action === 'map') map.toggle()
    else if (action === 'debug') debug.on = !debug.on
  }

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Alt') event.preventDefault()
    this.parts.keys.release(event.code)
    this.parts.keys.modifierUp(event.code)
    if (this.game.settings.actionOf(event.code) === 'players') this.parts.pageUi.showingPlayers = false
  }

  private readonly unlockSound = (): void => this.game.sounds.unlock()

  private readonly onBlur = (): void => {
    this.parts.pageUi.showingPlayers = false
    this.letGo()
  }

  // A hotbar slot's key: that slot picked; or, over a stack in the open inventory, that stack swapped with the slot.
  private hotbarKey(slot: number): void {
    const { open, selection, send, sounds } = this.game
    const over = open.inventory || open.building !== undefined ? this.parts.panels.hovered() : undefined
    if (!over) {
      selection.slot = slot
      return
    }
    const from = over.side === 'player' ? { id: 0, i: over.index } : open.building !== undefined ? { id: open.building, i: over.index } : undefined
    if (!from || (from.id === 0 && from.i === slot)) return
    send({ k: 'slot', from, to: { id: 0, i: slot }, count: 100_000 })
    sounds.play('move')
  }

  // Everything held let go (the keys, the buttons, a charge), as the game is left for the pause menu or another window.
  private letGo(): void {
    this.parts.keys.clear()
    this.leftHeld = false
    this.placing = false
    this.rightHeld = false
    this.parts.attacks.cancelCharge()
    this.parts.petMenu.close()
    this.parts.reeling.release()
  }
}
