import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, RepeatWrapping, Vector2, Vector4 } from 'three';
import { influenceField, influenceSources } from '../sim/village';
import { N, type State, type Tribe } from '../sim/world';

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
  /** The blessing cursor: x, z, radius, and 1 for a ring, 2 for a square, 0 for none. */
  uCursor: { value: new Vector4() },
  uCursorCol: { value: new Color() },
};

/** GLSL: the marks' colour and strength at a point. Expects uNoise and uTime. */
export const MARKS_GLSL = /* glsl */ `
uniform sampler2D uField;
uniform vec2 uBorder;
uniform float uMarkDay, uMarkUp;
uniform vec4 uCursor;
uniform vec3 uCursorCol;
// a smooth (B-spline) reading of the influence field, so borders curve
vec2 smoothField(vec2 p) {
  vec2 q = p + 0.5, i = floor(q - 0.5) + 0.5, f = q - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = i - 1.0 + w1 / g0, b = i + 1.0 + w3 / g1;
  const float S = ${N}.0;
  return (textureLod(uField, vec2(a.x, a.y) / S, 0.0).rg * g0.x + textureLod(uField, vec2(b.x, a.y) / S, 0.0).rg * g1.x) * g0.y
       + (textureLod(uField, vec2(a.x, b.y) / S, 0.0).rg * g0.x + textureLod(uField, vec2(b.x, b.y) / S, 0.0).rg * g1.x) * g1.y;
}
vec4 groundMarks(vec2 p, float viewDist) {
  vec4 m = vec4(0.0);
  if (uBorder.x + uBorder.y > 0.0) {
    vec2 f = smoothField(p);
    // a little fainter while you just look around than when you build or bless
    float far = smoothstep(14.0, 40.0, viewDist), up = mix(uMarkUp, max(uMarkUp, 0.6), far);
    // daubs of paint set along the edge, a hand's breadth apart (a solid line would read as a stream)
    vec2 px = max(fwidth(f), vec2(1e-4)), line = vec2(0.0);
    if (min(abs(f.x), abs(f.y)) < 0.5) {
      vec2 gx = (smoothField(p + vec2(0.1, 0.0)) - f) * 10.0, gz = (smoothField(p + vec2(0.0, 0.1)) - f) * 10.0;
      float grain = max(length(dFdx(p)), length(dFdy(p))), size = max(0.055, grain * 1.3);
      for (int t = 0; t < 2; t++) {
        if (abs(f[t]) > 0.5) continue;
        vec2 g = vec2(gx[t], gz[t]), c0 = floor(p / 0.5);
        float gg = max(dot(g, g), 0.04);
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
          // each cell the edge runs through owns one daub: its centre, slid onto the edge
          vec2 c = (c0 + vec2(i, j) + 0.5) * 0.5, off = -g * (f[t] + dot(g, c - p)) / gg;
          if (max(abs(off.x), abs(off.y)) < 0.25) line[t] = max(line[t], smoothstep(size + grain, size - grain * 0.5, distance(p, c + off)));
        }
      }
      // from far off the daubs run together, so let them fade to a soft line
      line = mix(line, smoothstep(vec2(0.05) + px, vec2(0.0), abs(f)) * 0.7, smoothstep(0.06, 0.16, grain));
    }
    line *= up;
    // a faint glow on the inner side, so it reads as the edge of something
    vec2 glow = smoothstep(vec2(0.30), vec2(0.0), f) * step(0.0, f) * 0.2 * up * far;
    vec2 a = clamp(max(line, glow), 0.0, 1.0) * uBorder;
    // deep dye close by (pale blue would look like puddles), brighter from afar
    m = vec4(mix(mix(vec3(0.02, 0.10, 0.50), vec3(0.10, 0.38, 1.0), far), mix(vec3(0.55, 0.05, 0.02), vec3(1.0, 0.20, 0.08), far), a.y / max(a.x + a.y, 1e-4)) * uMarkDay, max(a.x, a.y));
  }
  if (uCursor.w > 0.5) {
    vec2 d = mod(p - uCursor.xy + ${N / 2}.0, ${N}.0) - ${N / 2}.0;
    float r = uCursor.w > 1.5 ? max(abs(d.x), abs(d.y)) : length(d), e = max(fwidth(r), 0.01);
    float rim = smoothstep(0.045 + e, 0.03, abs(r - uCursor.z)), inside = smoothstep(uCursor.z + e, uCursor.z - e, r);
    // light wells up just inside the edge, and motes of it travel round
    float halo = inside * pow(smoothstep(uCursor.z * 0.45, uCursor.z, r), 3.0) * (0.24 + 0.05 * sin(uTime * 3.0));
    float turn = 0.75 + 0.25 * sin(atan(d.y, d.x) * 10.0 - uTime * 2.5);
    float a = max(rim * 0.9 * turn, halo);
    float over = a + m.a * (1.0 - a);
    m = vec4((uCursorCol * a + m.rgb * m.a * (1.0 - a)) / max(over, 1e-4), over);
  }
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
  private crossings = [0, 0];

  /** How many edges of the map each border crosses, or 0 while hidden: [ours, theirs] (for the smoke test). */
  get counts(): number[] {
    const b = markUniforms.uBorder.value;
    return [b.x > 0 ? this.crossings[0]! : 0, b.y > 0 ? this.crossings[1]! : 0];
  }

  /** Re-read a tribe's influence if its homes or buildings changed (checked twice a second). */
  private refresh(S: State, t: Tribe): void {
    const src = influenceSources(S, t), sig = src.map((s) => s.join(',')).join(';');
    if (sig === this.sig[t]) return;
    this.sig[t] = sig;
    let n = 0;
    if (src.length) {
      const f = influenceField(S, t);
      for (let i = 0; i < N * N; i++) {
        field[i * 2 + t] = DataUtils.toHalfFloat(Math.max(-60, Math.min(60, f[i]!)));
        if (i % N && f[i]! > 0 !== f[i - 1]! > 0) n++;
      }
    } else for (let i = 0; i < N * N; i++) field[i * 2 + t] = DataUtils.toHalfFloat(-60);
    this.crossings[t] = n;
    tex.needsUpdate = true;
  }

  update(S: State, time: number, rdt: number, night: number): void {
    const show = [this.visible, this.visible && !!S.rival && !S.rival.united];
    if ((this.t -= rdt) <= 0) {
      this.t = 0.5;
      for (const t of [0, 1] as const) if (show[t]) this.refresh(S, t);
    }
    const up = markUniforms.uMarkUp;
    up.value += ((this.strong ? 0.95 : 0.62) - up.value) * Math.min(1, rdt * 6);
    markUniforms.uMarkDay.value = 1 - night * 0.72;
    const b = markUniforms.uBorder.value;
    b.set(show[0] ? 0.8 + Math.sin(time * 1.8) * 0.1 : 0, show[1] ? 0.8 + Math.sin(time * 1.8 + 1) * 0.1 : 0);
  }

  /** Show the area a blessing will touch: a ring of radius r, or Level's 4×4 square. */
  cursor(at: { vx: number; vz: number } | null, r: number, square: boolean, ok: boolean): void {
    const c = markUniforms.uCursor.value;
    if (!at || (!square && r <= 0)) {
      c.w = 0;
      return;
    }
    c.set(at.vx, at.vz, square ? 2 : r, square ? 2 : 1);
    markUniforms.uCursorCol.value.set(ok ? '#ffd873' : '#ff6a4a');
  }
}
