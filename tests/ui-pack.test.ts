import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { DEFAULT_UI_PACK } from '../app/client/src/settings.ts'
import {
  MARKED_SLOTS,
  PACK_PIECES,
  PACK_SCALE,
  pieceSource,
  uiPackLayout,
  type PackLayout,
  type PackPart,
  type PackPicture,
  type PieceSize,
} from '../app/client/src/ui/ui-pack-layout.ts'

// The UI packs: every folder under res/ui (each one Ryan's), its pieces found by their file names wherever they are in
// it. The tests read the pieces' sizes from the files, so they hold whatever size a piece is drawn at, and whatever
// packs there are.
const UI = resolve(import.meta.dirname, '../res/ui')
const PACKS = readdirSync(UI).filter((name) => statSync(join(UI, name)).isDirectory())

// Every file in a folder and the folders in it, by its name (the first found).
function filesIn(folder: string): Map<string, string> {
  const found = new Map<string, string>()
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (!found.has(name)) found.set(name, path)
    }
  }
  walk(folder)
  return found
}

// A pack's pieces' sizes, from their PNG headers (the width and height are bytes 16 to 23), by file name.
function sizesOf(pack: string): (name: string) => PieceSize | undefined {
  const files = filesIn(join(UI, pack))
  return (name) => {
    const path = files.get(name)
    if (!path) return undefined
    const bytes = readFileSync(path)
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
}

const picture = (made: PackLayout, property: string): PackPicture => {
  const found = made.pictures.find((each) => each.property === property)
  assert.ok(found, `a picture for ${property}`)
  return found
}
const px = (length: string): number => {
  assert.match(length, /^\d+px$/)
  return Number.parseInt(length, 10)
}
function sides<T>(values: T[]): [T, T, T, T] {
  const [top, right = top, bottom = top, left = right] = values
  return [top, right, bottom, left]
}
const cutOf = (made: PackLayout, name: string): number[] => sides(made.properties[`--pack-${name}-cut`].split(' ').map(Number))
const edgeOf = (made: PackLayout, name: string): number[] => sides(made.properties[`--pack-${name}-edge`].split(' ').map(px))

test('there are packs, and each draws some part of the interface', () => {
  assert.ok(PACKS.length > 0)
  for (const pack of PACKS) assert.ok(uiPackLayout(sizesOf(pack)).parts.length > 0, `${pack} draws something`)
})

test('the pack the interface is drawn in until another is chosen is one of them', () => {
  assert.ok(PACKS.includes(DEFAULT_UI_PACK), DEFAULT_UI_PACK)
})

test("a part a pack has not every piece of is the default pack's, whole; the rest are its own", () => {
  const [one, two] = PACK_PIECES.health
  const own = (file: string): string | undefined => (file === one ? undefined : 'own')
  assert.equal(
    pieceSource(two, own, () => 'default'),
    'default',
  )
  assert.equal(
    pieceSource(PACK_PIECES.close[0], own, () => 'default'),
    'own',
  )
})

test('a part is laid out only with all its pieces', () => {
  for (const pack of PACKS) {
    const sizeOf = sizesOf(pack)
    const made = uiPackLayout(sizeOf)
    for (const part of Object.keys(PACK_PIECES) as PackPart[]) {
      // (A special slot's pictures: see below.)
      if (MARKED_SLOTS.some((mark) => part.startsWith(`slot-${mark}`))) continue
      const all = PACK_PIECES[part].every((name) => sizeOf(name) !== undefined) && (part !== 'slot-hover' || sizeOf('inventory-slot.png') !== undefined)
      assert.equal(made.parts.includes(part), all, `${pack}: ${part}`)
    }
    // One piece taken away: only its part goes.
    const missing = PACK_PIECES.panel[0]
    const without = uiPackLayout((name) => (name === missing ? undefined : sizeOf(name)))
    assert.ok(!without.parts.includes('panel'), `${pack}: no frame without ${missing}`)
    assert.deepEqual(
      without.parts,
      made.parts.filter((part) => part !== 'panel'),
      `${pack}: the rest as they were`,
    )
  }
})

test('each picture is its pieces edge to edge, none outside it or over another', () => {
  for (const pack of PACKS) {
    const sizeOf = sizesOf(pack)
    for (const each of uiPackLayout(sizeOf).pictures) {
      const boxes = each.pieces.map((piece) => ({ ...piece, ...sizeOf(piece.file)! }))
      for (const box of boxes) {
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= each.width && box.y + box.height <= each.height, `${pack}: ${box.file} in ${each.property}`)
      }
      for (const [i, one] of boxes.entries()) {
        for (const other of boxes.slice(i + 1)) {
          const apart = one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y
          assert.ok(apart, `${pack}: ${one.file} and ${other.file} apart in ${each.property}`)
        }
      }
    }
  }
})

test("the border-image cuts are the pieces' own sizes, drawn at PACK_SCALE", () => {
  for (const pack of PACKS) {
    const sizeOf = sizesOf(pack)
    const made = uiPackLayout(sizeOf)
    for (const name of ['panel', 'slot', 'health', 'track', 'thumb']) {
      if (!made.properties[`--pack-${name}-cut`]) continue
      assert.deepEqual(
        edgeOf(made, name),
        cutOf(made, name).map((cut) => cut * PACK_SCALE),
        `${pack}: ${name}`,
      )
    }
    if (made.parts.includes('panel')) {
      const topLeft = sizeOf('panel-top-left.png')!
      assert.deepEqual(cutOf(made, 'panel'), [topLeft.height, sizeOf('panel-top-right.png')!.width, sizeOf('panel-bottom-left.png')!.height, topLeft.width])
      const [top, , bottom] = edgeOf(made, 'panel')
      assert.equal(px(made.properties['--pack-panel-least-height']), top + bottom, `${pack}: never shorter than its corners`)
      const frame = px(made.properties['--pack-frame'])
      assert.ok(frame % PACK_SCALE === 0 && frame > 0 && frame < Math.min(...edgeOf(made, 'panel')), `${pack}: a frame border inside its corners`)
      // The bar inside a box: the frame's side between its corners, no thicker than the border.
      const [barTop, barRight, barBottom, barLeft] = cutOf(made, 'bar')
      const [cutTop, , cutBottom] = cutOf(made, 'panel')
      assert.deepEqual([barTop, barRight, barBottom], [cutTop, 0, cutBottom], pack)
      assert.equal(px(made.properties['--pack-bar-width']), barLeft * PACK_SCALE, pack)
      assert.ok(barLeft > 0 && barLeft * PACK_SCALE <= frame, `${pack}: a bar as thick as the frame`)
    }
    if (made.parts.includes('health')) {
      const [, right, , left] = edgeOf(made, 'health')
      assert.equal(px(made.properties['--pack-health-least-width']), left + right, `${pack}: never shorter than its ends`)
      assert.equal(px(made.properties['--pack-health-height']), sizeOf('healthbar-middle.png')!.height * PACK_SCALE)
    }
  }
})

test("a slot's inside is a 32px icon, and a hotbar slot's a 64px one; its hovered picture is drawn the same", () => {
  for (const pack of PACKS) {
    const made = uiPackLayout(sizesOf(pack))
    if (!made.parts.includes('slot')) continue
    const rim = px(made.properties['--pack-slot-edge'])
    assert.equal(px(made.properties['--pack-slot-size']) - 2 * rim, 32, pack)
    assert.equal(px(made.properties['--pack-hotbar-slot-size']) - 2 * rim, 64, pack)
    if (made.parts.includes('slot-hover')) {
      const [slot, hovered] = [picture(made, '--pack-slot'), picture(made, '--pack-slot-hovered')]
      assert.deepEqual([hovered.width, hovered.height], [slot.width, slot.height], `${pack}: the hovered slot as big as the slot`)
    }
  }
})

test("a special slot (ammo, food, pet, an accessory, a piece of armour) has its own picture only beside the slot's, as big as it; its hovered picture likewise", () => {
  const sizes = new Map<string, PieceSize>([
    ['inventory-slot.png', { width: 20, height: 20 }],
    ['inventory-slot-ammo.png', { width: 20, height: 20 }],
    ['inventory-slot-ammo-hovered.png', { width: 20, height: 20 }],
    ['inventory-slot-food.png', { width: 20, height: 20 }],
    ['inventory-slot-food-hovered.png', { width: 18, height: 18 }],
    ['inventory-slot-pet.png', { width: 18, height: 18 }],
  ])
  const made = uiPackLayout((name) => sizes.get(name))
  assert.ok(made.parts.includes('slot-ammo') && made.parts.includes('slot-ammo-hover'), 'ammo, and under the mouse')
  assert.deepEqual([picture(made, '--pack-slot-ammo').width, picture(made, '--pack-slot-ammo-hovered').width], [20, 20])
  assert.ok(made.parts.includes('slot-food') && !made.parts.includes('slot-food-hover'), 'food, but not its hovered one of another size')
  assert.ok(!made.parts.includes('slot-pet'), 'not a pet slot of another size')
  assert.ok(!made.parts.includes('slot-accessory'), 'nor one the pack does not have')
  const slotless = uiPackLayout((name) => (name === 'inventory-slot.png' ? undefined : sizes.get(name)))
  assert.ok(!slotless.parts.some((part) => part.startsWith('slot')), 'none without the slot')
  // Each pack, by the same rule.
  for (const pack of PACKS) {
    const sizeOf = sizesOf(pack)
    const real = uiPackLayout(sizeOf)
    const slot = sizeOf('inventory-slot.png')
    const fits = (name: string): boolean => {
      const own = sizeOf(name)
      return slot !== undefined && own !== undefined && own.width === slot.width && own.height === slot.height
    }
    for (const mark of MARKED_SLOTS) {
      const drawn = fits(`inventory-slot-${mark}.png`)
      assert.equal(real.parts.includes(`slot-${mark}`), drawn, `${pack}: ${mark}`)
      assert.equal(real.parts.includes(`slot-${mark}-hover`), drawn && fits(`inventory-slot-${mark}-hovered.png`), `${pack}: ${mark}, hovered`)
    }
  }
})

test('the scroll thumb sits in the middle of the track, its travel inside the caps', () => {
  for (const pack of PACKS) {
    const sizeOf = sizesOf(pack)
    const made = uiPackLayout(sizeOf)
    if (!made.parts.includes('scroll')) continue
    const track = sizeOf('scroll-middle.png')!
    const thumb = picture(made, '--pack-thumb')
    assert.equal(thumb.width, track.width)
    assert.equal(thumb.pieces[0].x, (track.width - sizeOf('scrollbar.png')!.width) / 2)
    const inset = px(made.properties['--pack-track-inset'])
    const [top, , bottom] = edgeOf(made, 'track')
    assert.ok(inset % PACK_SCALE === 0 && inset > 0 && inset < Math.min(top, bottom), `${pack}: ${inset}px`)
  }
})

test('the close button and the switch are drawn whole, at PACK_SCALE', () => {
  for (const pack of PACKS) {
    const sizeOf = sizesOf(pack)
    const made = uiPackLayout(sizeOf)
    if (made.parts.includes('close')) {
      const button = sizeOf('x-button.png')!
      assert.deepEqual(picture(made, '--pack-close').pieces, [{ file: 'x-button.png', x: 0, y: 0 }])
      assert.equal(px(made.properties['--pack-close-width']), button.width * PACK_SCALE)
    }
    if (made.parts.includes('switch')) {
      const off = sizeOf('switch-off.png')!
      assert.equal(px(made.properties['--pack-switch-width']), off.width * PACK_SCALE)
      assert.equal(px(made.properties['--pack-switch-height']), off.height * PACK_SCALE)
      assert.ok(picture(made, '--pack-switch-on') && picture(made, '--pack-switch-off'))
    }
  }
})

test('everything a layout sets is named --pack-…', () => {
  for (const pack of PACKS) {
    const made = uiPackLayout(sizesOf(pack))
    for (const name of [...Object.keys(made.properties), ...made.pictures.map((each) => each.property)]) assert.match(name, /^--pack-/, pack)
  }
})
