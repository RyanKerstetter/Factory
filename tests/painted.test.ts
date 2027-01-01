import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { ANIMAL_MODELS, MONSTER_MODELS } from '../app/client/src/render3d/creature-looks.ts'
import { paintedSurface } from '../app/client/src/render3d/painted.ts'

// The sheet every painted thing's pictures are on (see painted.ts), as the renderer gets it: when it first draws
// anything painted.
function sheetAsDrawn(): THREE.DataTexture {
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' }
  paintedSurface().onBeforeCompile(shader as never, undefined as never)
  return shader.uniforms.paintSheet.value as THREE.DataTexture
}

test('a creature first seen once the game is being drawn has its pictures on the sheet, not blanks', () => {
  const sheet = sheetAsDrawn()
  const before = sheet.version
  for (const [kind, make] of [...Object.entries(ANIMAL_MODELS), ...Object.entries(MONSTER_MODELS)]) {
    const model = (make as (male: boolean) => THREE.Object3D)(true)
    model.traverse((part) => {
      const area = part instanceof THREE.Mesh ? part.geometry.getAttribute('paintArea') : undefined
      if (!area) return
      const seen = new Set<string>()
      for (let i = 0; i < area.count; i++) {
        const [x, y, wide, high] = [area.getX(i), area.getY(i), Math.abs(area.getZ(i)), Math.abs(area.getW(i))]
        const key = `${x},${y},${wide},${high}`
        if (seen.has(key)) continue
        seen.add(key)
        const pixels = sheet.image.data as Uint8Array
        let shown = false
        for (let py = y; py < y + high; py++) for (let px = x; px < x + wide; px++) shown ||= pixels[(py * sheet.image.width + px) * 4 + 3] > 0
        assert.ok(shown, `${kind}: a picture of it is blank`)
      }
    })
  }
  assert.ok(sheet.version > before, 'and the renderer is told the sheet has changed')
})
