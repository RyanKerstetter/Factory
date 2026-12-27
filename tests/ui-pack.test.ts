import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { PACK_SCALE, UI_PACK_FILES, uiPackLayout, type PackLayout, type PackPicture, type PieceSize } from '../app/client/src/ui/ui-pack-layout.ts'

// The pixel art UI pack's pieces, as Ryan cut them out (res/ui/material/): the tests read their sizes from the files,
// so they hold whatever size a piece is redrawn at.
const MATERIAL = resolve(import.meta.dirname, '../res/ui/material')

// A PNG's size, from its header (the width and height are bytes 16 to 23), or undefined if there is no such file.
function pngSize(file: string): PieceSize | undefined {
  const path = resolve(MATERIAL, file)
  if (!existsSync(path)) return undefined
  const bytes = readFileSync(path)
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

function layout(): PackLayout {
  const made = uiPackLayout(pngSize)
  assert.ok(made, 'every piece has a size')
  return made
}

function picture(made: PackLayout, property: string): PackPicture {
  const found = made.pictures.find((each) => each.property === property)
  assert.ok(found, `a picture for ${property}`)
  return found
}

// A length as CSS writes it ("12px"), in pixels.
function px(length: string): number {
  assert.match(length, /^\d+px$/)
  return Number.parseInt(length, 10)
}

// The four sides (top, right, bottom, left) of a CSS list of one to four values, as border-image takes them.
function sides<T>(values: T[]): [T, T, T, T] {
  const [top, right = top, bottom = top, left = right] = values
  return [top, right, bottom, left]
}
const cutOf = (made: PackLayout, name: string): number[] => sides(made.properties[`--pack-${name}-cut`].split(' ').map(Number))
const edgeOf = (made: PackLayout, name: string): number[] => sides(made.properties[`--pack-${name}-edge`].split(' ').map(px))

test('every UI pack file is in res/ui/material', () => {
  for (const file of UI_PACK_FILES) assert.ok(existsSync(resolve(MATERIAL, file)), file)
})

test('each picture is its pieces edge to edge, none outside it or over another', () => {
  const made = layout()
  for (const each of made.pictures) {
    const boxes = each.pieces.map((piece) => ({ ...piece, ...pngSize(piece.file)! }))
    for (const box of boxes) {
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= each.width && box.y + box.height <= each.height, `${box.file} inside ${each.property}`)
    }
    for (const [i, one] of boxes.entries()) {
      for (const other of boxes.slice(i + 1)) {
        const apart = one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y
        assert.ok(apart, `${one.file} and ${other.file} do not overlap in ${each.property}`)
      }
    }
    if (['--pack-panel', '--pack-health', '--pack-track'].includes(each.property)) {
      const area = boxes.reduce((sum, box) => sum + box.width * box.height, 0)
      assert.equal(area, each.width * each.height, `${each.property} has no gaps`)
    }
  }
})

test("the border-image cuts are the pieces' own sizes, drawn at PACK_SCALE", () => {
  const made = layout()
  const topLeft = pngSize('panel/panel-top-left.png')!
  const topRight = pngSize('panel/panel-top-right.png')!
  const bottomLeft = pngSize('panel/panel-bottom-left.png')!
  assert.deepEqual(cutOf(made, 'panel'), [topLeft.height, topRight.width, bottomLeft.height, topLeft.width])
  for (const name of ['panel', 'slot', 'health', 'track', 'thumb']) {
    assert.deepEqual(
      edgeOf(made, name),
      cutOf(made, name).map((cut) => cut * PACK_SCALE),
      `${name}: each edge is its cut at PACK_SCALE`,
    )
  }
  const health = edgeOf(made, 'health')
  assert.equal(health[1], pngSize('healthbar/healthbar-right.png')!.width * PACK_SCALE)
  assert.equal(health[3], pngSize('healthbar/healthbar-left.png')!.width * PACK_SCALE)
  assert.equal(px(made.properties['--pack-health-height']), pngSize('healthbar/healthbar-middle.png')!.height * PACK_SCALE)
  assert.equal(px(made.properties['--pack-health-rim']), health[0], 'the bar is inset by its rim')
})

test("a slot's inside is a 32px icon, and a hotbar slot's a 64px one", () => {
  const made = layout()
  const rim = px(made.properties['--pack-slot-edge'])
  assert.equal(px(made.properties['--pack-slot-size']) - 2 * rim, 32)
  assert.equal(px(made.properties['--pack-hotbar-slot-size']) - 2 * rim, 64)
  assert.equal(picture(made, '--pack-slot').width * PACK_SCALE, px(made.properties['--pack-slot-size']), 'the slot is its square at PACK_SCALE')
})

test('the scroll thumb sits in the middle of the track', () => {
  const made = layout()
  const track = pngSize('scroll/scroll-middle.png')!
  const thumb = pngSize('scroll/scrollbar.png')!
  const thumbPicture = picture(made, '--pack-thumb')
  assert.equal(thumbPicture.width, track.width)
  assert.equal(thumbPicture.pieces.length, 1)
  assert.equal(thumbPicture.pieces[0].x, (track.width - thumb.width) / 2)
  assert.equal(px(made.properties['--pack-scroll-width']), track.width * PACK_SCALE)
})

test('the close button is the X button as it is drawn, at PACK_SCALE', () => {
  const made = layout()
  const button = pngSize('x-button.png')!
  const close = picture(made, '--pack-close')
  assert.deepEqual(close.pieces, [{ file: 'x-button.png', x: 0, y: 0 }])
  assert.deepEqual([close.width, close.height], [button.width, button.height])
  assert.equal(px(made.properties['--pack-close-width']), button.width * PACK_SCALE)
  assert.equal(px(made.properties['--pack-close-height']), button.height * PACK_SCALE)
})

test('a missing file: no layout (the page stays on Default)', () => {
  const missing = UI_PACK_FILES[3]
  assert.equal(
    uiPackLayout((file) => (file === missing ? undefined : pngSize(file))),
    undefined,
  )
})

test('everything the layout sets is named --pack-…, so the Default pack is left as it is', () => {
  for (const name of [...Object.keys(layout().properties), ...layout().pictures.map((each) => each.property)]) assert.match(name, /^--pack-/)
})

test("a framed box is at least as tall as its frame's top and bottom corners, so the frame is never shrunk to fit", () => {
  const made = layout()
  const [top, , bottom] = edgeOf(made, 'panel')
  assert.equal(px(made.properties['--pack-panel-least-height']), top + bottom)
})

test('a health bar is at least as long as its two ends, so they are never shrunk to fit', () => {
  const made = layout()
  const [, right, , left] = edgeOf(made, 'health')
  assert.equal(px(made.properties['--pack-health-least-width']), left + right)
})

test("the thumb's travel stops inside the track's caps, at PACK_SCALE", () => {
  const made = layout()
  const inset = px(made.properties['--pack-track-inset'])
  const [top, , bottom] = edgeOf(made, 'track')
  assert.equal(inset % PACK_SCALE, 0)
  assert.ok(inset > 0 && inset < Math.min(top, bottom), `${inset}px, inside caps ${top}px and ${bottom}px tall`)
})

test("a framed box's border clears the frame's band and stays inside its corners, at PACK_SCALE", () => {
  const made = layout()
  const frame = px(made.properties['--pack-frame'])
  assert.equal(frame % PACK_SCALE, 0)
  assert.ok(frame > 0 && frame < Math.min(...edgeOf(made, 'panel')), `${frame}px, inside corners ${made.properties['--pack-panel-edge']}`)
})
