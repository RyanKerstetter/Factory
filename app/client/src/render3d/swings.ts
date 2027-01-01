import * as THREE from 'three'
import { smooth } from '@factory/shared'
import { SWING_ROUND, type Swish } from './frame.ts'
import { PIXELS_PER_TILE_3D } from './ground-textures.ts'

// The swishes behind swinging weapons (see Swish), in the ground's size of pixel: the air cut by a swing, in streaks
// one pixel deep that trail off one after another behind its bright leading edge; a thrust's, straight out; a strike's,
// a ring bursting out along the ground. Each reaches exactly as far as the attack does. When a swing has come all the
// way round, its tail catches up with it, rather than the whole of it fading.

// The heights (tiles) they are drawn at: about where a weapon swings, and just over the ground.
const HEIGHT = 0.55
const GROUND = 0.08
// How far (tiles) a thrust's swish is across at the least.
const THINNEST = 0.16
// The colour of a player's, and how much of what is under each of the four tones of a swish they hide.
const AIR = 0x9dbede
const HIDES = [0.45, 0.7, 0.9, 1]
const KINDS = { arc: 0, band: 1, ring: 2 } as const

const VERTEX = `
varying vec2 vAt;
void main() {
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vAt = world.xz - modelMatrix[3].xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`
// `head` and `tail`: how far on (radians round, or tiles along or out) its leading edge has got, and where it ends.
const FRAGMENT = `
#define PIXEL ${PIXELS_PER_TILE_3D.toFixed(1)}
#define TURN 6.2831853
uniform int kind;
uniform float start, way, head, tail, inner, outer, across, salt;
uniform vec4 tones[4];
varying vec2 vAt;
float chance( float n ) { return fract( sin( n * 12.9898 + salt ) * 43758.5453 ); }
void main() {
  vec2 at = ( floor( vAt * PIXEL ) + 0.5 ) / PIXEL;
  float far = length( at );
  // How far behind the leading edge (0) this is, towards the end of its own streak (1); how far across the swish (0 the
  // bright side of it); and which streak it is in.
  float behind, side, streak, ends;
  bool leading;
  if ( kind == 1 ) {
    vec2 out_ = vec2( cos( start ), sin( start ) );
    float along = dot( at, out_ );
    if ( way < 0.0 ) along = outer - along;
    float off = dot( at, vec2( -out_.y, out_.x ) );
    side = abs( off ) / across;
    if ( side > 1.0 || along < 0.0 ) discard;
    streak = floor( off * PIXEL );
    float front = head - side * side * min( across, 0.3 );
    behind = ( front - along ) / max( front - tail, 0.001 );
    leading = ( front - along ) * PIXEL < 2.0;
    ends = 1.0 - 0.45 * side - 0.3 * chance( streak );
  } else {
    float angle = atan( at.y, at.x );
    if ( kind == 0 ) {
      if ( far > outer || far < inner ) discard;
      float round = mod( way * ( start - angle ), TURN );
      side = ( outer - far ) / ( outer - inner );
      streak = floor( ( outer - far ) * PIXEL );
      behind = ( head - round ) / max( head - tail, 0.001 );
      leading = ( head - round ) * far * PIXEL < 1.6;
      // (The outermost streak goes back to where the swing began: how far it reaches.)
      ends = streak < 1.0 ? 1.0 : 1.0 - 0.6 * side - 0.28 * chance( streak );
    } else {
      streak = floor( ( angle + 3.1415927 ) * outer * PIXEL / 3.0 );
      side = 0.0;
      behind = ( head - far ) / max( head - tail, 0.001 );
      leading = ( head - far ) * PIXEL < 1.0;
      ends = 0.45 + 0.55 * chance( streak );
    }
  }
  if ( behind < 0.0 || behind > ends ) discard;
  float level = leading ? 3.0 : 3.1 - 3.0 * behind / ends - 1.1 * side + 0.7 * ( chance( streak + 31.0 ) - 0.5 );
  gl_FragColor = tones[ int( clamp( floor( level + 0.5 ), 0.0, 3.0 ) ) ];
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// The four tones of a colour, from the darkest: the brightest nearly white.
const tones = new Map<number, THREE.Vector4[]>()
function tonesOf(hex: number): THREE.Vector4[] {
  let made = tones.get(hex)
  if (made) return made
  const own = new THREE.Color(hex)
  const white = new THREE.Color(0xffffff)
  const each = [own.clone().multiplyScalar(0.6), own, own.clone().lerp(white, 0.5), own.clone().lerp(white, 0.94)]
  made = each.map((color, i) => new THREE.Vector4(color.r, color.g, color.b, HIDES[i]))
  tones.set(hex, made)
  return made
}

const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const none = (): { value: number } => ({ value: 0 })

export type SwishMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
export function makeSwish(): SwishMesh {
  const uniforms = {
    ...{ kind: none(), start: none(), way: none(), head: none(), tail: none() },
    ...{ inner: none(), outer: none(), across: none(), salt: none() },
    tones: { value: tonesOf(AIR) },
  }
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false })
  const mesh = new THREE.Mesh(flat, material)
  mesh.renderOrder = 7
  mesh.frustumCulled = false
  return mesh
}

// Shows a swish as it is now.
export function drawSwish(mesh: SwishMesh, swish: Swish): void {
  const { shape, angle, progress, outer } = swish
  const { uniforms } = mesh.material
  const show = (start: number, way: number, head: number, tail: number): void => {
    uniforms.start.value = start
    uniforms.way.value = way
    uniforms.head.value = head
    uniforms.tail.value = tail
  }
  // How much of the way to the end of it its tail has caught up, from `from` of the way through.
  const caught = (from: number): number => smooth(Math.min(1, Math.max(0, (progress - from) / (1 - from))))
  let [x, y] = [swish.x, swish.y]
  if (shape === 'arc') {
    // (Eased as the arm is: see `poseArms` in player-pose.ts.)
    const way = swish.mirrored ? -1 : 1
    const head = swish.arc * smooth(Math.min(1, progress / SWING_ROUND))
    show(angle + (way * swish.arc) / 2, way, head, head * caught(SWING_ROUND * 0.8))
  } else if (shape === 'band') {
    const reached = swish.pull ? 0.85 : 0.5
    const head = outer * Math.min(1, progress / reached)
    show(angle, swish.pull ? -1 : 1, head, head * caught(reached * 0.8))
  } else {
    x += Math.cos(angle) * swish.distance
    y += Math.sin(angle) * swish.distance
    const head = outer * (0.4 + 0.6 * Math.min(1, progress / 0.5))
    show(0, 1, head, head * (0.45 + 0.55 * caught(0.2)))
  }
  uniforms.kind.value = KINDS[shape]
  uniforms.inner.value = swish.inner
  uniforms.outer.value = outer
  uniforms.across.value = Math.max(THINNEST, swish.width) / 2
  // (Its own streaks, the same all the way through.)
  uniforms.salt.value = (Math.round(angle * 7) % 13) + (swish.mirrored ? 5 : 0)
  uniforms.tones.value = tonesOf(swish.tint ?? AIR)
  mesh.position.set(x, shape === 'ring' ? GROUND : HEIGHT, y)
  mesh.scale.setScalar(2 * Math.hypot(outer, swish.width) + 0.25)
}
