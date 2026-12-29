import { interfaceScale } from './dom.ts'

// How far the pointer goes with the button held before it is a drag rather than a click (pixels of the screen).
const DRAG_FROM = 4

// Lets an element be dragged with the left button to look around what is in it (the map, the quests): `pan` is told how
// far the pointer has gone since it was last told (CSS pixels inside the interface, whatever size it is drawn at). A
// press that hardly moves is left to be a click on what is under it.
export function dragToPan(target: HTMLElement, pan: (dx: number, dy: number) => void): void {
  let drag: { id: number; x: number; y: number; moving: boolean } | undefined
  const end = (event: PointerEvent): void => {
    if (event.pointerId !== drag?.id) return
    drag = undefined
    target.classList.remove('is-panning')
  }
  target.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: false }
  })
  target.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return
    // Let go somewhere else before it was a drag.
    if ((event.buttons & 1) === 0) return end(event)
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!drag.moving) {
      if (Math.hypot(dx, dy) < DRAG_FROM) return
      // Followed from here wherever it goes, and no longer a click on what it was pressed on.
      target.setPointerCapture(event.pointerId)
      target.classList.add('is-panning')
    }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: true }
    const scale = interfaceScale()
    pan(dx / scale, dy / scale)
  })
  target.addEventListener('pointerup', end)
  target.addEventListener('pointercancel', end)
}
