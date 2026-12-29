import * as THREE from 'three'
import type { AttackView } from './frame.ts'
import { Pool, showObject } from './reuse.ts'

// The golem's laser: a beam from the core in its chest slanting down to the floor where it ends. As it aims, a thin
// line of light (`power` 0: see BeamView); firing, a hot white core inside a glowing orange beam, flaring where it
// leaves the chest and where it lands.
type Part = { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }

// A tube a tile long from the origin along +z, a little narrower at its start; and a ball a tile across.
const TUBE = new THREE.CylinderGeometry(0.5, 0.36, 1, 12, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2)
const BALL = new THREE.SphereGeometry(0.5, 14, 10)
const ORANGE = 0xff8a2a
const HOT = 0xfff4d0
// How high over the floor it ends (tiles).
const END_HEIGHT = 0.12

export class LaserBeams {
  readonly group = new THREE.Group()
  private readonly tubes = this.pool(TUBE)
  private readonly balls = this.pool(BALL)
  private readonly end = new THREE.Vector3()

  // `chestOf`: where a golem's core is in the scene (undefined: it is not drawn).
  update(beams: AttackView['beams'], chestOf: (id: number) => THREE.Vector3 | undefined, now: number): void {
    for (const beam of beams) {
      const from = chestOf(beam.from)
      if (!from) continue
      const to = this.end.set(beam.x, END_HEIGHT, beam.y)
      const { power, aim } = beam
      if (power <= 0) {
        this.tube(from, to, 0.09 + 0.05 * aim, ORANGE, 0.45 + 0.45 * aim)
        this.ball(to, 0.25 + 0.15 * aim, ORANGE, 0.45 + 0.45 * aim)
        continue
      }
      const width = beam.width * power * (1 + 0.07 * Math.sin(now * 0.045))
      this.tube(from, to, width * 1.7, ORANGE, 0.28)
      this.tube(from, to, width, ORANGE, 0.8)
      this.tube(from, to, width * 0.45, HOT, 0.95)
      const flare = 1 + 0.15 * Math.sin(now * 0.07)
      for (const [at, size] of [
        [from, width * 1.3],
        [to, width * 1.9],
      ] as const) {
        this.ball(at, size * flare, ORANGE, 0.45)
        this.ball(at, size * 0.55 * flare, HOT, 0.9)
      }
    }
    this.tubes.finish()
    this.balls.finish()
  }

  private tube(from: THREE.Vector3, to: THREE.Vector3, width: number, color: number, alpha: number): void {
    const mesh = this.part(this.tubes, color, alpha)
    mesh.position.copy(from)
    mesh.lookAt(to)
    mesh.scale.set(width, width, from.distanceTo(to))
  }

  private ball(at: THREE.Vector3, size: number, color: number, alpha: number): void {
    const mesh = this.part(this.balls, color, alpha)
    mesh.position.copy(at)
    mesh.scale.setScalar(size)
  }

  private part(pool: Pool<Part>, color: number, alpha: number): THREE.Mesh {
    const { mesh, material } = pool.next()
    material.color.setHex(color)
    material.opacity = alpha
    return mesh
  }

  // (Drawn in the order they are asked for, each over the last.)
  private pool(geometry: THREE.BufferGeometry): Pool<Part> {
    let made = 0
    return new Pool<Part>(
      () => {
        const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
        const mesh = new THREE.Mesh(geometry, material)
        mesh.renderOrder = 8 + made++ * 0.01
        mesh.frustumCulled = false
        this.group.add(mesh)
        return { mesh, material }
      },
      (part, shown) => showObject(part.mesh, shown),
    )
  }
}
