import { Color, Vector2, Vector3 } from 'three';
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
  /** Where the moon is, how bright it is (0 by day), and which way its lit side faces (as seen from below). */
  uMoon: { value: new Vector3(0, -1, 0) },
  uMoonUp: { value: 0 },
  /** How far the stars are out, 0 to 1. */
  uStars: { value: 0 },
  /** How high the colour of the horizon reaches. */
  uSpread: { value: 0.7 },
  uMoonLit: { value: new Vector3(0, 0, 1) },
  /** Sunrise and sunset: how strong the fire along the horizon is (x), and how far the sun has sunk below it (y). */
  uDusk: { value: new Vector2() },
  /** The air at dawn and dusk: aglow on the sun's side of the sky, violet with the planet's own shadow on the other. */
  uGlow: { value: new Color('#f7b56c') },
  uShade: { value: new Color('#9a86b4') },
  /** The horizon the way the camera is facing: what far-off things fade into. */
  uHaze: { value: new Color() },
  /** The face of the sun: white-hot by day, a soft gold and then orange as it goes down. */
  uDisc: { value: new Color() },
  /** Turns the heavens: the way the band of faint stars runs across the sky. */
  uBand: { value: new Vector3(0.5, 0.42, -0.76).normalize() },
};
/** The moon's radius as an angle: about four times life size, so it reads as a moon in a small world. */
export const MOON_R = 0.034, SUN_R = 0.03;
export const skyNoise = { uNoise: groundUniforms.uNoise, uTime: groundUniforms.uTime };

/** GLSL: the sky's colour in a direction. `detail` 0 leaves the clouds soft (for reflections). */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uTop, uHorizon, uSunCol, uSun, uCloudHi, uCloudLo, uMoon, uMoonLit, uDisc, uBand, uGlow, uShade;
uniform vec2 uDusk;
uniform float uMoonUp, uStars, uSpread;
/** How much high cloud lies in a direction (r), and how lit it is (g). */
vec2 skyCloud(vec3 d, float soft) {
  // two sheets of high cloud, stretched by the wind and thinning to haze at the horizon
  vec2 p = d.xz / (max(d.y, 0.0) + 0.16);
  float w = textureLod(uNoise, p * 0.05 + vec2(uTime * 0.0011, 0.0), 1.0).r;
  vec2 q = p * vec2(0.075, 0.12) + vec2(uTime * 0.0023, uTime * 0.0008) + w * 0.14;
  float n = textureLod(uNoise, q, soft).r * 0.68 + textureLod(uNoise, q * 3.1 + 0.37, soft).g * 0.32;
  float n2 = textureLod(uNoise, q + normalize(uSun.xz + 1e-4) * 0.018, 1.5).r * 0.68 + 0.16;
  return vec2(smoothstep(0.52, 0.8, n) * smoothstep(0.0, 0.16, d.y), clamp(0.62 + (n - n2) * 3.0, 0.0, 1.0));
}
/** The sea of cloud the planet floats over, seen from high up: how much (r), and how lit (g). */
vec2 skyBed(vec3 d) {
  vec2 p = d.xz / (0.2 - d.y) + uTime * vec2(0.0016, 0.0007);
  float w = textureLod(uNoise, p * 0.11, 1.0).r;
  vec2 q = p * vec2(0.34, 0.44) + w * 0.2;
  float n = textureLod(uNoise, q, 1.0).r * 0.56 + textureLod(uNoise, q * 2.7 + 0.21, 0.0).g * 0.27 + textureLod(uNoise, q * 7.3 + 0.6, 0.0).r * 0.17;
  vec2 to = normalize(uSun.xz + 1e-4) * 0.03;
  float n2 = textureLod(uNoise, q + to, 1.0).r * 0.56 + textureLod(uNoise, (q + to) * 2.7 + 0.21, 0.0).g * 0.27 + 0.085;
  return vec2(smoothstep(0.38, 0.64, n) * smoothstep(-0.12, -0.42, d.y), clamp(0.45 + (n - n2) * 4.0, 0.0, 1.0));
}
/** The horizon's colour towards \`side\`: 1 where the sun is, -1 straight away from it. */
vec3 skyRim(float side) {
  return mix(mix(uHorizon, uGlow, smoothstep(0.1, 1.0, side) * uDusk.x * (1.0 - uDusk.y) * 0.7), uShade * dot(uHorizon, vec3(0.75)), smoothstep(0.35, -0.8, side) * uDusk.x * 0.75);
}
vec3 skyColour(vec3 d, float detail) {
  // at dusk and by night the sky deepens faster, so the little of it you see over the hills has a slope of colour
  float side = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5));
  vec3 c = mix(skyRim(side), uTop, pow(smoothstep(mix(-0.13, -0.02, smoothstep(0.34, 0.7, uSpread)), uSpread, d.y), 0.65));
  float s = max(dot(d, uSun), 0.0);
  c += uSunCol * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.3);
  // sunset: a fire along the horizon under the sun, spreading wide and staying low
  float along = max(dot(d.xz, normalize(uSun.xz + 1e-5)), 0.0);
  float low = exp(-max(d.y + 0.12, 0.0) * 4.2), h = max(d.y + 0.13, 0.0); // measured from the planet's edge, about 7 degrees down
  vec3 fire = mix(mix(vec3(1.0, 0.60, 0.21), vec3(0.90, 0.31, 0.10), uDusk.y), mix(vec3(0.90, 0.33, 0.16), vec3(0.50, 0.16, 0.17), uDusk.y), smoothstep(0.0, 0.22, h));
  fire = mix(fire, mix(vec3(0.52, 0.27, 0.36), vec3(0.19, 0.12, 0.27), uDusk.y), smoothstep(0.10, 0.44, h));
  c = mix(c, fire, clamp((pow(along, 2.5) * 0.72 + pow(along, 24.0) * 0.28) * low * uDusk.x * 1.1, 0.0, 0.94));
  vec2 cl = skyCloud(d, (1.0 - detail) * 3.5);
  float cover = cl.x;
  // the moon and its light on the air
  float m = max(dot(d, uMoon), 0.0);
  c += vec3(0.32, 0.42, 0.72) * uMoonUp * (pow(m, 14.0) * 0.10 + pow(m, 160.0) * 0.20);
  if (detail > 0.5) {
    // a band of faint stars, with dark lanes through it
    float off = dot(d, uBand);
    float dust = textureLod(uNoise, d.xz * 0.21 + d.y * 0.13, 1.0).r, fine = textureLod(uNoise, d.zy * 0.9 + d.x * 0.4, 0.0).g;
    float band = exp(-off * off * 26.0) * smoothstep(0.3, 0.75, dust * 0.65 + fine * 0.35) * smoothstep(-0.35, 0.0, d.y);
    c += mix(vec3(0.10, 0.12, 0.24), vec3(0.22, 0.17, 0.24), fine) * band * uStars * 0.9 * (1.0 - cover);
    float away = acos(clamp(dot(d, uMoon), -1.0, 1.0)) / ${MOON_R.toFixed(4)};
    if (away < 1.1 && uMoonUp > 0.0) {
      vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), my = cross(uMoon, mx);
      vec2 f = vec2(dot(d, mx), dot(d, my)) / ${MOON_R.toFixed(4)};
      vec3 n = vec3(f, sqrt(max(1.0 - dot(f, f), 0.0)));
      float lit = smoothstep(-0.12, 0.3, dot(n, uMoonLit));
      vec2 g = f * (0.8 + 0.3 * dot(f, f));
      float seas = smoothstep(0.42, 0.62, textureLod(uNoise, g * 0.11 + 0.31, 1.0).r);
      float pits = textureLod(uNoise, g * 0.42 + 0.7, 0.0).g - 0.5;
      vec3 face = mix(vec3(1.0, 0.97, 0.88), vec3(0.60, 0.64, 0.72), seas * 0.75) * (1.0 + pits * 0.45) * (0.72 + 0.28 * n.z);
      float disc = smoothstep(1.0, 0.95, length(f)) * min(uMoonUp * 1.6, 1.0);
      c = mix(c, mix(mix(c, c * 0.8 + vec3(0.014, 0.018, 0.03), smoothstep(0.8, 1.0, uMoonUp)), face * 1.25, lit), disc);
    }
  }
  float shine = pow(s, 4.0) * 0.5 + pow(m, 24.0) * uMoonUp * 0.7;
  c = mix(c, mix(uCloudLo, uCloudHi, clamp(cl.y + shine, 0.0, 1.0)) * (1.0 + pow(m, 40.0) * uMoonUp * 0.9), cover * mix(0.22, 0.82, detail));
  // below the planet's edge the sky deepens, so the haze stands out as a rim of light
  c = mix(c, uTop, smoothstep(-0.04, -0.75, d.y) * 0.62 * (1.0 - low * uDusk.x * pow(along, 5.0)));
  if (detail > 0.5 && d.y < -0.1) {
    vec2 bed = skyBed(d);
    // at dusk the tops catch fire on the sun's side, over undersides already in shadow
    vec3 lit = mix(uCloudHi, uGlow * 1.25, smoothstep(-0.2, 0.9, side) * uDusk.x);
    c = mix(c, mix(mix(uCloudLo, uTop, 0.35 + 0.3 * uDusk.x), lit, bed.y), bed.x * mix(0.58, 0.34, uStars));
  }
  // the sun itself: a small fierce disc by day, a big soft-edged one as it goes down
  float sd = acos(clamp(dot(d, uSun), -1.0, 1.0)) / ${SUN_R.toFixed(4)};
  c += uDisc * pow(s, 260.0) * 0.16 * uDusk.x * min(uSunCol.r * 1.5, 1.0) * (1.0 - cover * 0.6);
  float up = clamp((d.y - uSun.y) / ${SUN_R.toFixed(4)} * 0.5 + 0.5, 0.0, 1.0);
  c = mix(c, uDisc * mix(1.0, mix(0.62, 1.12, up), uDusk.x), smoothstep(1.04, 0.95, sd) * (1.0 - cover * 0.6) * min(uSunCol.r * 1.5, 1.0));
  return c;
}
`;
