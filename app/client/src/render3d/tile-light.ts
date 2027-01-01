import * as THREE from 'three'
import type { LightMap } from '@factory/shared'

// The light of fires and torches as every lit surface draws it (see light.ts for how it is worked out, tile by tile):
// one texture of it, a texel a tile, over a square round the player (LightMap), and a few lines added to every
// MeshStandardMaterial's shader. So however many fires (and torches carried) there are, each pixel only looks up the
// four tiles round it.
//
// - The light between tiles is smoothed (a mix of the four tiles' middles round the point), leaving out any tile that
//   stops light, so none leaks through a wall; a wall's top has the light falling on it (its brightest side's).
// - A surface looks for its light half a tile out the way it faces: so each face of a wall takes the light of the side
//   it faces (lit inside a room, dark outside).
// - It flickers a little, as fire does, in slow waves over the ground.
// What the lights do not light (the pictures of items) is matched to it on the page (see lighting.ts); the surf reads
// it in its own shader (tileFireOnGround), so its foam is lit by a torch as the water under it is.

// The light map's texture and the rest of what the shaders read, shared by every material (each material's shader is
// given these very objects: setting a value sets it for all).
export const TILE_LIGHT = {
  tileLightMap: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) as THREE.DataTexture },
  tileLightOrigin: { value: new THREE.Vector2() },
  tileLightSize: { value: 1 },
  // How strong the fires' light is drawn (0 by day: see lighting.ts), and the time (seconds), for the flicker.
  tileLightStrength: { value: 0 },
  tileLightTime: { value: 0 },
}

// Puts a light map into the texture (made the first time, at its size): each tile's light as red, green and blue, and
// whether light passes through it as alpha.
export function uploadLightMap(map: LightMap): void {
  let texture = TILE_LIGHT.tileLightMap.value
  if (texture.image.width !== map.size) {
    texture.dispose()
    texture = new THREE.DataTexture(new Uint8Array(map.size * map.size * 4), map.size, map.size, THREE.RGBAFormat, THREE.UnsignedByteType)
    texture.magFilter = THREE.NearestFilter
    texture.minFilter = THREE.NearestFilter
    texture.generateMipmaps = false
    TILE_LIGHT.tileLightMap.value = texture
    TILE_LIGHT.tileLightSize.value = map.size
  }
  const data = texture.image.data as Uint8Array
  const count = map.size * map.size
  for (let i = 0; i < count; i++) {
    data[i * 4] = Math.round(map.rgb[i * 3] * 255)
    data[i * 4 + 1] = Math.round(map.rgb[i * 3 + 1] * 255)
    data[i * 4 + 2] = Math.round(map.rgb[i * 3 + 2] * 255)
    data[i * 4 + 3] = map.open[i] ? 255 : 0
  }
  texture.needsUpdate = true
  TILE_LIGHT.tileLightOrigin.value.set(map.left, map.top)
}

const VERTEX_DECLARE = `
varying vec3 vTileWorld;`

const VERTEX_WORLD = `
{
  vec4 tileWorld = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
  tileWorld = batchingMatrix * tileWorld;
  #endif
  #ifdef USE_INSTANCING
  tileWorld = instanceMatrix * tileWorld;
  #endif
  vTileWorld = ( modelMatrix * tileWorld ).xyz;
}`

const FRAGMENT_DECLARE = `
uniform sampler2D tileLightMap;
uniform vec2 tileLightOrigin;
uniform float tileLightSize;
uniform float tileLightStrength;
uniform float tileLightTime;
varying vec3 vTileWorld;
vec4 tileLightTexel( vec2 at ) {
  if ( at.x < 0.0 || at.y < 0.0 || at.x >= tileLightSize || at.y >= tileLightSize ) return vec4( 0.0, 0.0, 0.0, 1.0 );
  return texelFetch( tileLightMap, ivec2( at ), 0 );
}
// The light at a point (x, z in tiles): between the middles of the four tiles round it, of one sort only: those light
// passes through (open 1: as LightMap.at does, so none leaks through a wall), or those it does not (open 0: the
// light falling on walls, so a wall's top is smooth along it, and takes nothing from the ground beside it).
vec3 tileLightBetween( vec2 at, float open ) {
  vec2 p = at - tileLightOrigin - 0.5;
  vec2 b = floor( p );
  vec2 f = p - b;
  vec4 a = tileLightTexel( b );
  vec4 c = tileLightTexel( b + vec2( 1.0, 0.0 ) );
  vec4 d = tileLightTexel( b + vec2( 0.0, 1.0 ) );
  vec4 e = tileLightTexel( b + vec2( 1.0, 1.0 ) );
  float wa = ( 1.0 - f.x ) * ( 1.0 - f.y ) * mix( 1.0 - a.a, a.a, open );
  float wc = f.x * ( 1.0 - f.y ) * mix( 1.0 - c.a, c.a, open );
  float wd = ( 1.0 - f.x ) * f.y * mix( 1.0 - d.a, d.a, open );
  float we = f.x * f.y * mix( 1.0 - e.a, e.a, open );
  float total = wa + wc + wd + we;
  return total > 0.0001 ? ( a.rgb * wa + c.rgb * wc + d.rgb * wd + e.rgb * we ) / total : vec3( 0.0 );
}
vec3 tileLightAt( vec2 at ) {
  return tileLightBetween( at, 1.0 );
}
// The fires' light on open ground facing up at a point (x, z in tiles), as strong as it is drawn now and flickering as
// it does on every lit surface: for what is not lit by the lights but should match the ground round it (the surf).
vec3 tileFireOnGround( vec2 at ) {
  if ( tileLightStrength <= 0.0 ) return vec3( 0.0 );
  float flicker = 1.0 + 0.07 * sin( tileLightTime * 6.3 + at.x * 0.9 + at.y * 0.6 ) * sin( tileLightTime * 4.1 - at.y * 0.8 + at.x * 0.3 );
  return tileLightAt( at ) * ( tileLightStrength * flicker );
}`

// How high a wall's top is: what is higher on a wall's tile is on top of it, down to the lowest of it (the seam along a
// wooden wall's beam, the notches in a stone or brick one's edge). The ground, floors and what stands out from a wall's
// face are below.
export const WALL_TOP = 0.7
// How far in from its tile's edge a wall's side can be (tiles): what faces out from further in is a step on its top.
const WALL_SIDE = 0.235

const FRAGMENT_LIGHT = `
{
  vec3 tileNormal = inverseTransformDirection( normal, viewMatrix );
  if ( tileLightStrength > 0.0 ) {
    // Anything's light is that of the tiles half a tile out the way it faces; but up on top of a tile light does not
    // pass through (a wall's, above WALL_TOP: not the ground or a floor beside the wall in its tile), what faces up has
    // the light falling on it (its brightest side's), and so do the steps between its blocks (what faces across the top,
    // or along it to the next of the wall, not out of its side): smoothed between the wall tiles round it, so it fades
    // along the wall, no seams.
    vec2 tileAt = floor( vTileWorld.xz - tileLightOrigin );
    vec4 own = tileLightTexel( tileAt );
    vec2 out_ = vTileWorld.xz + tileNormal.xz * 0.5;
    bool onTop = own.a < 0.5 && vTileWorld.y > ${WALL_TOP.toFixed(2)};
    vec3 fire = onTop && ( tileNormal.y > 0.5 || floor( vTileWorld.xz + tileNormal.xz * ${WALL_SIDE.toFixed(3)} - tileLightOrigin ) == tileAt || tileLightTexel( floor( out_ - tileLightOrigin ) ).a < 0.5 ) ? tileLightBetween( vTileWorld.xz, 0.0 ) : tileLightAt( out_ );
    float flicker = 1.0 + 0.07 * sin( tileLightTime * 6.3 + vTileWorld.x * 0.9 + vTileWorld.z * 0.6 ) * sin( tileLightTime * 4.1 - vTileWorld.z * 0.8 + vTileWorld.x * 0.3 );
    reflectedLight.indirectDiffuse += material.diffuseColor * fire * ( tileLightStrength * flicker );
  }
}`

// The declarations a shader of its own needs to read the tile light (its uniforms are TILE_LIGHT's): tileFireOnGround.
export const TILE_LIGHT_GLSL = FRAGMENT_DECLARE

// Adds the tile light to a MeshStandardMaterial's shader (as it is compiled: see onBeforeCompile).
export function withTileLight(shader: THREE.WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, TILE_LIGHT)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>${VERTEX_DECLARE}`)
    .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>${VERTEX_WORLD}`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>${FRAGMENT_DECLARE}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>${FRAGMENT_LIGHT}`)
}

// Every MeshStandardMaterial (and so every lit thing in the world) gets it, unless it has a hook of its own (which then
// calls withTileLight itself: the ground's sea, see ground.ts).
THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (shader: THREE.WebGLProgramParametersWithUniforms): void {
  withTileLight(shader)
}
