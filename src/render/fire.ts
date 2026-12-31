import { AddEquation, Color, CustomBlending, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type BufferGeometry } from 'three';
import { bent } from './bend';
import { groundUniforms } from './ground';
import { extendShader } from './materials';

/** A flame's card: it stands on the hearth and always turns to face the camera. */
export function flameGeo(): BufferGeometry {
  return new PlaneGeometry(0.96, 0.78).translate(0, 0.36, 0);
}

/** Licking flames painted from rising noise, white-hot at the heart. Bright enough to bloom. */
export function flameMaterial(): MeshBasicMaterial {
  return extendShader(bent(new MeshBasicMaterial({ color: new Color('#ffffff'), transparent: true, depthWrite: false, fog: false })), 'flame', (sh) => {
    sh.uniforms.uNoise = groundUniforms.uNoise;
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vF;\nvarying float vSeed;')
      .replace('#include <begin_vertex>', `
  vF = vec2(position.x / 0.48, (position.y + 0.03) / 0.78);
  vSeed = fract(dot(instanceMatrix[3].xz, vec2(0.137, 0.271)));
  vec2 fX = normalize(instanceMatrix[0].xz), fR = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0]));
  vec2 fL = vec2(dot(fR, fX), dot(fR, vec2(-fX.y, fX.x)));
  vec3 transformed = vec3(fL.x * position.x, position.y, fL.y * position.x);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vF;\nvarying float vSeed;\nuniform sampler2D uNoise;\nuniform float uTime;')
      .replace('#include <color_fragment>', `
  float h = clamp(vF.y, 0.0, 1.0), t = uTime + vSeed * 40.0;
  float n = texture2D(uNoise, vec2(vF.x * 0.07 + vSeed, vF.y * 0.075 - t * 0.17)).g;
  float n2 = texture2D(uNoise, vec2(vF.x * 0.17 - vSeed, vF.y * 0.12 - t * 0.31)).g;
  float x = vF.x + (n - 0.5) * 1.2 * h + sin(t * 2.3) * 0.07 * h;
  float wide = (0.62 - 0.58 * pow(h, 0.7)) * smoothstep(-0.03, 0.12, vF.y);
  float body = 1.0 - abs(x) / max(wide, 0.02);
  float f = smoothstep(0.0, 0.55, body + (n2 - 0.54) * 2.3 * (0.2 + h)) * smoothstep(1.0, 0.5, h) * smoothstep(1.0, 0.72, abs(vF.x)); // tongues with gaps, never cut off by the card's edge
  float hot = clamp(f * 0.95 - h * 1.05 - abs(x) * 0.6 + (n2 - 0.5) * 1.1, 0.0, 1.0);
  vec3 fire = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.52, 0.10), smoothstep(0.0, 0.45, hot));
  fire = mix(fire, vec3(1.0, 0.86, 0.46), smoothstep(0.45, 1.0, hot));
  diffuseColor = vec4(fire * (0.9 + 0.4 * hot), f * 0.85);
#ifdef USE_INSTANCING_COLOR
  diffuseColor.rgb *= vColor.rgb; // clear and golden, or low and sullen (see the Hearth in buildings.ts)
#endif`);
  });
}

/** A stretch of wildfire: a wide card whose tongues part, tear off and climb. It always turns to face the camera. */
export function blazeGeo(): BufferGeometry {
  return new PlaneGeometry(1, 1).translate(0, 0.5, 0);
}

export function blazeMaterial(): MeshBasicMaterial {
  return extendShader(bent(new MeshBasicMaterial({ color: new Color('#ffffff'), transparent: true, depthWrite: false, fog: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })), 'blaze', (sh) => {
    sh.uniforms.uNoise = groundUniforms.uNoise;
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vF;\nvarying float vSeed;')
      .replace('#include <begin_vertex>', `
  vF = vec2(position.x * 2.0, position.y);
  vSeed = fract(dot(instanceMatrix[3].xz, vec2(1.37, 2.71)));
  vec2 fX = normalize(instanceMatrix[0].xz), fR = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0]));
  vec2 fL = vec2(dot(fR, fX), dot(fR, vec2(-fX.y, fX.x)));
  vec3 transformed = vec3(fL.x * position.x, position.y, fL.y * position.x);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vF;\nvarying float vSeed;\nuniform sampler2D uNoise;\nuniform float uTime;')
      .replace('#include <color_fragment>', `
  float h = clamp(vF.y, 0.0, 1.0), t = uTime * (0.9 + 0.2 * vSeed) + vSeed * 40.0;
  // the air shoves it about, more the higher it climbs
  float sway = (texture2D(uNoise, vec2(vSeed, t * 0.06)).r - 0.5) * 1.2 * h * h;
  float x = vF.x + sway + (texture2D(uNoise, vec2(vF.x * 0.05 + vSeed * 3.0, h * 0.10 - t * 0.17)).g - 0.5) * 1.0 * h;
  float big = texture2D(uNoise, vec2(x * 0.115 + vSeed * 7.0, h * 0.055 - t * 0.105)).g, small = texture2D(uNoise, vec2(x * 0.21 - vSeed * 5.0, h * 0.13 - t * 0.27)).b;
  float d = (1.0 - x * x * 1.35) * 1.05 - h * 1.28 + (big - 0.5) * 2.2 * (0.25 + h) + (small - 0.5) * 1.1 * (0.2 + h);
  // it has no foot: down among the grass it thins to nothing, a different height at every point
  float root = smoothstep(0.02, 0.40, h + (small - 0.5) * 0.75 + (big - 0.5) * 0.45 - 0.34 * x * x);
  float f = smoothstep(0.02, 0.42, d) * root * smoothstep(1.0, 0.84, h) * smoothstep(1.0, 0.72, abs(vF.x));
  // hot in its heart and low down, cooling to red as it thins; no dark edge, so flames side by side run together
  float heat = d * (1.0 - 0.45 * h) + (small - 0.5) * 0.35;
  vec3 fire = mix(vec3(0.62, 0.062, 0.004), vec3(0.84, 0.205, 0.012), smoothstep(0.05, 0.42, heat));
  fire = mix(fire, vec3(0.98, 0.47, 0.055), smoothstep(0.42, 0.80, heat));
  fire = mix(fire, vec3(1.10, 0.80, 0.26), smoothstep(0.74, 1.10, heat));
  // (it hides less than it shines, so where two overlap it is brighter)
  diffuseColor = vec4(fire * f, f * 0.80);`);
  });
}
