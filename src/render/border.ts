import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, RepeatWrapping, Vector2, Vector4, type Scene } from 'three';
import { influenceField, influenceSources } from '../sim/village';
import { N, type State, type Tribe } from '../sim/world';
import { BorderStones } from './borderstones';
import type { GroundMaps } from './ground';
import { Spread } from './spread';

const field = new Uint16Array(N * N * 2);
const tex = new DataTexture(field, N, N, RGFormat, HalfFloatType);
tex.wrapS = tex.wrapT = RepeatWrapping;
tex.magFilter = tex.minFilter = LinearFilter;

/** Marks painted straight onto the ground and the sea: land borders, and the blessing cursor. */
export const markUniforms = {
  uField: { value: tex },
  /** How visible each tribe's border is: ours, theirs. */
  uBorder: { value: new Vector2() },
  /** How bright the borders are drawn: they dim at night so they don't glow. */
  uMarkDay: { value: 1 },
  /** How strongly the line itself shows: faint while you look around, clear while you build or bless. */
  uMarkUp: { value: 0.62 },
  /** The blessing cursor: x, z, radius, and 1 for a ring, 2 for a square, 3 for the jagged warning round a home about to fall, 0 for none. */
  uCursor: { value: new Vector4() },
  uCursorCol: { value: new Color() },
};

/** GLSL: how strongly the blessing cursor lights a point, on the ground and on the grass that stands on it. Expects uTime. */
export const CURSOR_GLSL = /* glsl */ `
uniform vec4 uCursor;
uniform vec3 uCursorCol;
#ifndef CURSOR_BLUR
#define CURSOR_BLUR(r) fwidth(r)
#endif
float cursorMark(vec2 p, float soft) {
  if (uCursor.w < 0.5) return 0.0;
  vec2 d = mod(p - uCursor.xy + ${N / 2}.0, ${N}.0) - ${N / 2}.0;
  float r = uCursor.w > 2.5 ? length(d) * (1.0 + 0.24 * abs(fract(atan(d.y, d.x) * 14.0 / 6.28318) - 0.5)) : uCursor.w > 1.5 ? max(abs(d.x), abs(d.y)) : length(d), e = max(CURSOR_BLUR(r), 0.01) + soft;
  float rim = smoothstep(0.045 + e, 0.03, abs(r - uCursor.z)), inside = smoothstep(uCursor.z + e, uCursor.z - e, r);
  // light wells up just inside the edge, and motes of it travel round
  float halo = inside * pow(smoothstep(uCursor.z * 0.45, uCursor.z, r), 3.0) * (0.24 + 0.05 * sin(uTime * 3.0));
  float turn = 0.75 + 0.25 * sin(atan(d.y, d.x) * 10.0 - uTime * 2.5);
  // while the hand gathers: no drawn line, but wisps of light blowing round the edge
  if (uCursor.w < 0.9) {
    float a = atan(d.y, d.x), wisp = sin(a * 3.0 - uTime * 2.3) * 0.5 + sin(a * 7.0 - uTime * 3.7) * 0.3, off = 0.07 * sin(a * 5.0 - uTime * 1.9);
    rim = smoothstep(0.16 + e, 0.0, abs(r - uCursor.z + 0.1 + off)) * (0.22 + 0.78 * smoothstep(-0.45, 0.5, wisp));
    return max(rim * 0.85, halo * 0.55);
  }
  if (uCursor.w > 2.5) return max(smoothstep(0.075 + e, 0.045, abs(r - uCursor.z)), halo * 0.9 + inside * 0.16) * (0.82 + 0.18 * sin(uTime * 6.0));
  return max(rim * 0.9 * turn, halo);
}`;

/** GLSL: the marks' colour and strength at a point. Expects uNoise and uTime. */
export const MARKS_GLSL = /* glsl */ `
uniform sampler2D uField;
uniform vec2 uBorder;
uniform float uMarkDay, uMarkUp;
${CURSOR_GLSL}
// a smooth (B-spline) reading of the influence field, so borders curve
vec2 smoothField(vec2 p) {
  vec2 q = p + 0.5, i = floor(q - 0.5) + 0.5, f = q - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = i - 1.0 + w1 / g0, b = i + 1.0 + w3 / g1;
  const float S = ${N}.0;
  return (textureLod(uField, vec2(a.x, a.y) / S, 0.0).rg * g0.x + textureLod(uField, vec2(b.x, a.y) / S, 0.0).rg * g1.x) * g0.y
       + (textureLod(uField, vec2(a.x, b.y) / S, 0.0).rg * g0.x + textureLod(uField, vec2(b.x, b.y) / S, 0.0).rg * g1.x) * g1.y;
}
// land is how strongly borders show: less on the sea, and none on paving. The blessing cursor always shows in full.
vec4 groundMarks(vec2 p, float viewDist, float land) {
  vec4 m = vec4(0.0);
  if (land > 0.0 && uBorder.x + uBorder.y > 0.0) {
    vec2 f = smoothField(p);
    // a little fainter while you just look around than when you build or bless
    float far = smoothstep(14.0, 40.0, viewDist), up = mix(uMarkUp, max(uMarkUp, 0.6), far);
    // dye powder shaken along the edge by hand: wide here, thin there, thinning to dust at the sides
    vec2 px = max(fwidth(f), vec2(1e-4)), line = vec2(0.0);
    if (min(abs(f.x), abs(f.y)) < 0.5) {
      vec2 gx = (smoothField(p + vec2(0.1, 0.0)) - f) * 10.0, gz = (smoothField(p + vec2(0.0, 0.1)) - f) * 10.0;
      float grain = max(length(dFdx(p)), length(dFdy(p)));
      vec3 spill = textureLod(uNoise, p / 8.0, 0.0).rgb, dust = texture2D(uNoise, p / 2.0).rgb;
      vec2 dist = abs(f) / max(sqrt(gx * gx + gz * gz), vec2(0.3)); // tiles from the edge itself
      dist += (dust.r - 0.5) * 0.05;
      float wide = (0.035 + 0.085 * smoothstep(0.35, 0.7, spill.r)) + grain * 0.6;
      line = smoothstep(vec2(wide), vec2(wide * 0.35), dist) * (0.62 + 0.38 * smoothstep(0.3, 0.6, dust.g)) * mix(0.45 + 0.55 * smoothstep(0.34, 0.5, spill.g), 1.0, far);
      line = max(line, smoothstep(vec2(0.24), vec2(0.0), dist) * smoothstep(0.5, 0.75, dust.b) * 0.35);
      // on land a row of stones marks the edge (borderstones.ts), with only a dusting of dye between them
      if (land > 0.2) line *= mix(0.2 + 0.55 * smoothstep(0.62, 0.95, uMarkUp), 0.8, smoothstep(26.0, 60.0, viewDist));
    }
    line *= up;
    // a faint glow on the inner side, so it reads as the edge of something
    vec2 glow = smoothstep(vec2(0.30), vec2(0.0), f) * step(0.0, f) * 0.2 * up * far;
    vec2 a = clamp(max(line, glow), 0.0, 1.0) * uBorder;
    // deep dye close by (pale blue would look like puddles), brighter from afar
    m = vec4(mix(mix(vec3(0.02, 0.10, 0.50), vec3(0.10, 0.38, 1.0), far), mix(vec3(0.55, 0.05, 0.02), vec3(1.0, 0.20, 0.08), far), a.y / max(a.x + a.y, 1e-4)) * uMarkDay, max(a.x, a.y) * land);
  }
  float a = cursorMark(p, 0.0);
  float over = a + m.a * (1.0 - a);
  if (a > 0.0) m = vec4((uCursorCol * a + m.rgb * m.a * (1.0 - a)) / over, over);
  return m;
}
`;

/**
 * Black & White style borders on the ground: a soft blue line round our land and a red one
 * round the Red tribe's. The lines are the 0 contour of each tribe's influence field (the same
 * discs inInfluence() uses), painted by the ground and water shaders, so they hug every slope.
 */
export class Border {
  visible = true;
  /** Show the lines clearly (while you build or bless). */
  strong = false;
  private sig = ['?', '?']; // not '' (no land at all), so a tribe with nothing still gets its field cleared
  private t = 0;
  private stones: BorderStones;
  /** Set when the ground has changed shape, so the stones settle onto it. */
  shaken = false;
  private trod = -1;
  private crossings = [0, 0];
  private job = new Spread();

  constructor(scene: Scene, private maps: GroundMaps) {
    this.stones = new BorderStones(scene);
  }

  /** How many edges of the map each border crosses, or 0 while hidden: [ours, theirs] (for the smoke test). */
  get counts(): number[] {
    const b = markUniforms.uBorder.value;
    return [b.x > 0 ? this.crossings[0]! : 0, b.y > 0 ? this.crossings[1]! : 0];
  }

  /** Re-read a tribe's influence if its homes or buildings changed (checked twice a second). */
  private *refresh(S: State, t: Tribe, moved: boolean): Generator<void, void> {
    const src = influenceSources(S, t), sig = src.map((s) => s.join(',')).join(';');
    if (sig === this.sig[t]) {
      if (moved) yield* this.stones.lay(S, t, influenceField(S, t), this.maps);
      return;
    }
    this.sig[t] = sig;
    yield;
    const f = influenceField(S, t), half = new Uint16Array(N * N);
    yield;
    let n = 0;
    if (src.length) {
      for (let i = 0; i < N * N; i++) {
        half[i] = DataUtils.toHalfFloat(Math.max(-60, Math.min(60, f[i]!)));
        if (i % N && f[i]! > 0 !== f[i - 1]! > 0) n++;
      }
    } else half.fill(DataUtils.toHalfFloat(-60));
    for (let i = 0; i < N * N; i++) field[i * 2 + t] = half[i]!;
    this.crossings[t] = n;
    tex.needsUpdate = true;
    yield* this.stones.lay(S, t, f, this.maps);
  }

  update(S: State, time: number, rdt: number, night: number, fx: number, fz: number, vis: Uint8Array, dist: number): void {
    const show = [this.visible, this.visible && !!S.rival && !S.rival.united];
    if ((this.t -= rdt) <= 0 && !this.job.busy) {
      this.t = 0.5;
      const moved = this.shaken || this.trod !== this.maps.trodAnew, both = ([0, 1] as const).filter((t) => show[t]).map((t) => this.refresh(S, t, moved));
      this.job.start((function* () { for (const g of both) yield* g; })());
      this.shaken = false;
      this.trod = this.maps.trodAnew;
    }
    this.job.run(1.2);
    this.stones.update(fx, fz, show, vis, dist);
    const up = markUniforms.uMarkUp;
    up.value += ((this.strong ? 0.95 : 0.62) - up.value) * Math.min(1, rdt * 6);
    markUniforms.uMarkDay.value = 1 - night * 0.72;
    const b = markUniforms.uBorder.value;
    b.set(show[0] ? 0.8 + Math.sin(time * 1.8) * 0.1 : 0, show[1] ? 0.8 + Math.sin(time * 1.8 + 1) * 0.1 : 0);
  }

  /** Show the area a blessing will touch: a ring of radius r, or Level's 4×4 square. `warn`: a jagged red ring instead, round what is about to be lost. `plot`: half the width of the ground a building would take. */
  cursor(at: { vx: number; vz: number } | null, r: number, square: boolean, ok: boolean, wisps = false, warn?: { x: number; z: number; r: number } | null, plot = 0): void {
    const c = markUniforms.uCursor.value;
    if (warn) {
      c.set(warn.x, warn.z, warn.r, 3);
      markUniforms.uCursorCol.value.set('#ff4a30');
      return;
    }
    if (!at || (!square && r <= 0)) {
      c.w = 0;
      return;
    }
    c.set(at.vx, at.vz, plot || (square ? 2 : r), square ? 2 : wisps ? 0.75 : 1);
    markUniforms.uCursorCol.value.set(ok ? '#ffd873' : '#ff6a4a');
  }
}
