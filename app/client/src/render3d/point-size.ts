import * as THREE from 'three'

// Points (puffs, snow) whose sizes are in tiles: `scale`, a uniform of their shader, is kept at how many pixels a tile is
// across on the screen, worked out as they are drawn.
export function sizeInTiles(points: THREE.Points, scale: THREE.IUniform<number>): void {
  const drawing = new THREE.Vector2()
  points.onBeforeRender = (renderer, _scene, camera) => {
    if (!(camera instanceof THREE.OrthographicCamera)) return
    renderer.getDrawingBufferSize(drawing)
    scale.value = (drawing.y * camera.zoom) / (camera.top - camera.bottom)
  }
}
