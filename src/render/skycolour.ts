import { Color, Vector3 } from 'three';
import { groundUniforms } from './ground';

/** The sky's colours, shared by the dome and the sea that mirrors it. */
export const skyUniforms = {
  uTop: { value: new Color() },
  uHorizon: { value: new Color() },
  uSun: { value: new Vector3(0, 1, 0) },
  uSunCol: { value: new Color() },
  /** Sunlit side and shaded underside of the high clouds. */
  uCloudHi: { value: new Color() },
  uCloudLo: { value: new Color() },
};
export const skyNoise = { uNoise: groundUniforms.uNoise, uTime: groundUniforms.uTime };

/** GLSL: the sky's colour in a direction. `detail` 0 leaves the clouds soft (for reflections). */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uTop, uHorizon, uSunCol, uSun, uCloudHi, uCloudLo;
vec3 skyColour(vec3 d, float detail) {
  float up = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uTop, pow(smoothstep(-0.02, 0.7, d.y), 0.65));
  float s = max(dot(d, uSun), 0.0);
  c += uSunCol * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.3);
  // two sheets of high cloud, stretched by the wind and thinning to haze at the horizon
  vec2 p = d.xz / (up + 0.16);
  float w = textureLod(uNoise, p * 0.05 + vec2(uTime * 0.0011, 0.0), 1.0).r;
  vec2 q = p * vec2(0.075, 0.12) + vec2(uTime * 0.0023, uTime * 0.0008) + w * 0.14;
  float soft = (1.0 - detail) * 3.5;
  float n = textureLod(uNoise, q, soft).r * 0.68 + textureLod(uNoise, q * 3.1 + 0.37, soft).g * 0.32;
  float n2 = textureLod(uNoise, q + normalize(uSun.xz + 1e-4) * 0.018, 1.5).r * 0.68 + 0.16;
  float cover = smoothstep(0.52, 0.8, n) * smoothstep(0.0, 0.16, d.y);
  float lit = clamp(0.62 + (n - n2) * 3.0 + pow(s, 4.0) * 0.5, 0.0, 1.0);
  c = mix(c, mix(uCloudLo, uCloudHi, lit), cover * mix(0.22, 0.82, detail));
  // below the planet's edge the sky deepens, so the haze stands out as a rim of light
  c = mix(c, uTop, smoothstep(-0.04, -0.75, d.y) * 0.62);
  c += uSunCol * pow(s, 1400.0) * 9.0 * (1.0 - cover * 0.8);
  return c;
}
`;
