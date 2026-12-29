import { MeshDepthMaterial, Vector4, type Material, type Mesh } from 'three';
import type { CSM } from 'three/addons/csm/CSM.js';
import { bent } from './bend';

let csm: CSM | null = null;

/** Register the cascaded-shadow manager before any world material is created. */
export function useCSM(c: CSM | null): void {
  csm = c;
}

/**
 * Prepare a material for the world: hook it into cascaded shadows (if on), then into the
 * planet bend. Order matters: CSM replaces onBeforeCompile and `bent` chains onto it.
 */
export function worldMat<T extends Material>(m: T): T {
  if (csm) csm.setupMaterial(m);
  return bent(m);
}

/**
 * Add more shader code on top of a material's existing hooks (CSM, bend). `key` keeps
 * the compiled program separate from other variants.
 */
export function extendShader<T extends Material>(m: T, key: string, fn: Material['onBeforeCompile']): T {
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    fn(sh, r);
  };
  const prevKey = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => prevKey() + '|' + key;
  return m;
}

/** What the hand would take hold of: where it stands (x, z), how brightly it is lit (0 = nothing), and how far that reaches (0 for one thing, above it for a patch of wheat, below it for a heap in the store). */
export const aimed = { uAim: { value: new Vector4() } };
/** Whatever the pointer is on is lit from within, so you always see what the hand will take. For instanced things, told apart by where they stand;
 * wheat is taken by the `patch` and the store's goods by the `heap`. */
export function glows<T extends Material>(m: T, by: 'one' | 'patch' | 'heap' = 'one'): T {
  return extendShader(m, 'glows' + by, (sh) => {
    sh.uniforms.uAim = aimed.uAim;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uAim;\nflat varying float vAim;').replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
  vAim = 0.0;
#ifdef USE_INSTANCING
  vec2 aimBy = abs((modelMatrix * instanceMatrix[3]).xz - uAim.xy);
  if (uAim.z > 0.0 && ${{ one: 'uAim.w == 0.0 && max(aimBy.x, aimBy.y) < 0.03', patch: 'max(aimBy.x, aimBy.y) < uAim.w', heap: 'max(aimBy.x, aimBy.y) < -uAim.w' }[by]}) vAim = uAim.z;
#endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vAim;').replace('#include <opaque_fragment>', `
  if (vAim > 0.0) outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.45, 1.36, 1.1) + diffuseColor.rgb * vec3(0.6, 0.47, 0.2) + vec3(0.05, 0.034, 0.004), vAim);
#include <opaque_fragment>`);
  });
}

/**
 * A vertex-coloured material whose instance colour only tints the parts built with
 * `tint` (Kit.add): a building's paint, cloth and flags take the tribe's colour while
 * its thatch, timber and stone keep their own, all in one draw call.
 */
export function tintable<T extends Material>(m: T): T {
  return extendShader(m, 'tint', (sh) => {
    // three's color_vertex chunk, with the instance colour applied only where tint = 1
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tint;').replace(
      '#include <color_vertex>',
      `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR )
  vColor = vec4( 1.0 );
#endif
#ifdef USE_COLOR_ALPHA
  vColor *= color;
#elif defined( USE_COLOR )
  vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, tint );
#endif`,
    );
  });
}

/** Shadow-pass material that bends like everything else, so shadows line up. */
export const bentDepth = bent(new MeshDepthMaterial());

export function castsShadow(mesh: Mesh, depth: Material = bentDepth): void {
  mesh.castShadow = true;
  mesh.customDepthMaterial = depth;
}
