// What a material's shader has in place of `#include <map_fragment>` to draw a painted picture (`width` by `height`
// pixels): the edges of its pixels are smoothed over just the one pixel of the screen they cross, so they stay sharp
// but do not crawl as the view moves.
export function sharpPixels(width: number, height: number): string {
  const size = `vec2(${width.toFixed(1)}, ${height.toFixed(1)})`
  return `
      {
        vec2 at = vMapUv * ${size};
        vec2 edge = floor(at + 0.5);
        at = edge + clamp((at - edge) / max(fwidth(at), vec2(0.0001)), -0.5, 0.5);
        diffuseColor *= textureGrad(map, at / ${size}, dFdx(vMapUv), dFdy(vMapUv));
      }`
}
