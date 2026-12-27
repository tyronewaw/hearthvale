import { Color, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from 'three';
import { bent } from './bend';
import { groundUniforms } from './ground';
import { extendShader } from './materials';

/** A flame's card: it stands on the hearth and always turns to face the camera. */
export function flameGeo(): BufferGeometry {
  return new PlaneGeometry(0.66, 0.78).translate(0, 0.36, 0);
}

/** Licking flames painted from rising noise, white-hot at the heart. Bright enough to bloom. */
export function flameMaterial(): MeshBasicMaterial {
  return extendShader(bent(new MeshBasicMaterial({ color: new Color('#ffffff'), transparent: true, depthWrite: false, fog: false })), 'flame', (sh) => {
    sh.uniforms.uNoise = groundUniforms.uNoise;
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vF;\nvarying float vSeed;')
      .replace('#include <begin_vertex>', `
  vF = vec2(position.x / 0.33, (position.y + 0.03) / 0.78);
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
  float x = vF.x + (n - 0.5) * 1.5 * h + sin(t * 2.3) * 0.07 * h;
  float wide = (0.66 - 0.62 * pow(h, 0.8)) * smoothstep(-0.03, 0.12, vF.y);
  float body = 1.0 - abs(x) / max(wide, 0.02);
  float f = smoothstep(0.0, 0.55, body + (n2 - 0.52) * 1.7 * (0.25 + h)) * smoothstep(1.0, 0.55, h);
  float hot = clamp(f * 1.0 - h * 0.75 - abs(x) * 0.45 + (n2 - 0.5) * 1.1, 0.0, 1.0);
  vec3 fire = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.52, 0.10), smoothstep(0.0, 0.45, hot));
  fire = mix(fire, vec3(1.0, 0.86, 0.46), smoothstep(0.45, 1.0, hot));
  diffuseColor = vec4(fire * (0.95 + 0.75 * hot), f * 0.92);`);
  });
}
