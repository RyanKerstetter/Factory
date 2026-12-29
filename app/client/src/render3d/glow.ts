import * as THREE from 'three'
import { Pool, showObject } from './reuse.ts'

// What glows (a ritual's beams and sparks, a waystone's lights): added on, not lit, drawn after the solid world, not
// hiding what is behind it.
export type Glow = { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }

// A pool of glowing meshes of one shape, in a group; `order`: when they are drawn (see renderOrder), the higher the
// later.
export function glowPool(group: THREE.Group, geometry: THREE.BufferGeometry, color: number, order: number, side: THREE.Side = THREE.FrontSide): Pool<Glow> {
  return new Pool<Glow>(
    () => {
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.renderOrder = order
      mesh.frustumCulled = false
      group.add(mesh)
      return { mesh, material }
    },
    (glow, shown) => showObject(glow.mesh, shown),
  )
}
