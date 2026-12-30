import { BUILDINGS, getItem, hpOf, isHittable, boatOf, isWithinReach, SUB, toolIn, type Entity } from '@factory/shared'
import type { BuildingView, GhostView, OverlayView } from '../../render3d/frame.ts'
import type { Attacks } from '../combat/attacks.ts'
import type { Game } from '../context.ts'
import type { Use } from './use.ts'

// The plant, rock or building on a tile that bare hands would hit: in reach.
function punchable(game: Game, x: number, y: number): Entity | undefined {
  const entity = game.mirror.world.entityAt(x, y)
  return entity && isHittable(entity) && isWithinReach(game.local.position, x, y) ? entity : undefined
}

// What is drawn over the world (see OverlayView), round the `buildings` in view: the tile under the mouse lit up, and
// what a punch there would hit; a ghost of what the left button would put down there (red where it cannot go); bars
// on what is being broken a bit at a time; what is about to go; the building open; and a named chest's name.
export function overlayView(game: Game, attacks: Attacks, use: Use, buildings: readonly BuildingView[]): OverlayView {
  const { mirror, open, pause, pointer, prediction, selection, view } = game
  // Holding a weapon or tool, a click is an attack the way the mouse points, not at a tile: no tile lights up. Holding
  // a spade, the tile it would dig lights up, only within its reach (see bugs.ts); holding the building hammer, what it
  // would swing at (see Use.hammerTarget).
  const tool = toolIn(game.predictedInventory(), selection.slot)
  const spade = tool === 'spade'
  const hammer = tool === 'building-hammer'
  const pointed = pointer.at && !pause.isOpen && attacks.heldWeapon().key === 'hand' ? pointer.tile() : undefined
  const hover = pointed && (!spade || use.canDig(pointed)) && (!hammer || use.hammerTarget(pointed)) ? pointed : undefined
  const target =
    hover && hammer
      ? use.hammerTarget(hover)
      : hover && !spade && pointer.animal === undefined && !game.inFog(hover.x, hover.y)
        ? punchable(game, hover.x, hover.y)
        : undefined
  // With something that can be put down in the picked slot, a ghost of it under the mouse, red where it cannot go.
  let ghost: GhostView | undefined
  let boatGhost: OverlayView['boatGhost']
  if (hover && !target && game.session.welcomed) {
    const inventory = game.predictedInventory()
    const held = inventory.slots[selection.slot]
    const kind = held && held.count > 0 ? getItem(held.item).places : undefined
    const boat = held && held.count > 0 ? boatOf(held.item) : undefined
    if (boat && pointer.at) {
      const point = view.pick(pointer.at)
      const spot = use.boatSpot(boat, point)
      const at = 'pose' in spot ? { x: spot.pose.x / SUB, y: spot.pose.y / SUB } : point
      boatGhost = { kind: boat, x: at.x, y: at.y, angle: (selection.boatFacing * Math.PI) / 2, valid: 'pose' in spot }
    }
    if (kind) {
      const valid = !prediction.occupies(hover.x, hover.y) && use.checkPut(inventory, hover.x, hover.y).ok
      ghost = { kind, x: hover.x, y: hover.y, dir: selection.facingFor(kind), valid }
    }
  }
  const bars: Array<OverlayView['bars'][number]> = []
  for (const building of buildings) {
    // Whatever is broken a little at a time (not what goes at a hit).
    if (!(BUILDINGS[building.kind].natural || BUILDINGS[building.kind].breakable) || BUILDINGS[building.kind].maxHp <= 1) continue
    const entity = mirror.world.entity(building.id)
    if (!entity) continue
    const max = BUILDINGS[entity.kind].maxHp
    const left = hpOf(entity)
    if (left < max && left > 0) bars.push({ x: entity.x, y: entity.y, fraction: left / max, tall: entity.kind === 'tree' || entity.kind === 'palm-tree' })
  }
  const removing: Array<{ x: number; y: number }> = []
  for (const id of prediction.removals()) {
    const entity = mirror.world.entity(id)
    if (entity) removing.push({ x: entity.x, y: entity.y })
  }
  const opened = open.building !== undefined ? mirror.world.entity(open.building) : undefined
  // A named chest under the mouse shows its name, whatever is held (not only when the tile lights up).
  const under = pointer.at && !pause.isOpen ? pointer.tile() : undefined
  const hovered = under && !game.inFog(under.x, under.y) ? mirror.world.entityAt(under.x, under.y) : undefined
  const named = hovered?.kind === 'chest' && hovered.name ? { x: hovered.x, y: hovered.y, name: hovered.name } : undefined
  return {
    ...(hover ? { hover } : {}),
    ...(target ? { target: { x: target.x, y: target.y } } : {}),
    ...(ghost ? { ghost } : {}),
    ...(boatGhost ? { boatGhost } : {}),
    pending: prediction.builds(game.session.inventory).map((build) => ({ ...build, valid: true })),
    removing,
    bars,
    ...(opened ? { selected: { x: opened.x, y: opened.y } } : {}),
    ...(named ? { label: { x: named.x, y: named.y, text: named.name } } : {}),
  }
}
