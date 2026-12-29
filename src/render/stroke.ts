import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3, type Scene } from 'three';
import type { ToolId } from '../sim/defs';
import { wd, wrap } from '../sim/world';
import { bent } from './bend';
import { groundUniforms } from './ground';
import { extendShader } from './materials';
import { CELL, Sprites } from './sprites';

const MAX = 420, GOLD = new Color('#ffb648'), 
  /** The line's colour for each miracle: deeper than the ball's, since light laid over light goes white. */
  HUES: Partial<Record<ToolId, Color>> = {
    water: new Color('#4aa8ff'), fest: new Color('#ff4fae'), heal: new Color('#ffd45a'), shield: new Color('#a79cff'), verdant: new Color('#8ef03c'), fire: new Color('#ff5a14'), bolt: new Color('#7f7bff'), meteor: new Color('#ff8a2c'), flat: new Color('#ffc23c'),
  }, PALE = new Color('#fff1c8'), ASH = new Color('#ff6a2a');
const a = new Vector3(), b = new Vector3(), eye = new Vector3(), side = new Vector3();

interface Ember {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  max: number;
  s: number;
  c: Color;
}

/** What the line is doing: being drawn, folding up into the palm as a miracle, or falling to embers. */
type Phase = 'none' | 'draw' | 'fold' | 'fall';
const FOLD = 0.55, FALL = 0.8;

/** The line of light the fingertip leaves on the land while you draw a miracle. */
export class LightStroke {
  phase: Phase = 'none';
  private t = 0;
  /** What was drawn, on the torus. */
  private raw: { x: number; y: number; z: number }[] = [];
  private pts: Vector3[] = [];
  private was: Vector3[] = [];
  private mesh: Mesh;
  private pos = new BufferAttribute(new Float32Array(MAX * 6), 3).setUsage(DynamicDrawUsage);
  private uv = new BufferAttribute(new Float32Array(MAX * 6), 3).setUsage(DynamicDrawUsage);
  private motes: Sprites;
  private embers: Ember[] = [];
  private hue = GOLD.clone();
  private want = GOLD;
  private u = { uHue: { value: this.hue }, uFade: { value: 1 }, uFall: { value: 0 } };

  constructor(scene: Scene) {
    const g = new BufferGeometry(), ix: number[] = [];
    for (let i = 0; i < MAX - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(ix);
    g.setAttribute('position', this.pos);
    g.setAttribute('ink', this.uv);
    // seen through whatever stands in its way, like the pointer that draws it, but never over the hand
    const m = extendShader(bent(new MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, fog: false, side: DoubleSide })), 'stroke', (sh) => {
      Object.assign(sh.uniforms, this.u, { uTime: groundUniforms.uTime });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 ink;\nvarying vec3 vInk;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vInk = ink;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vInk;\nuniform vec3 uHue;\nuniform float uTime, uFade, uFall;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  // a white-hot thread in a soft glow, with light running along it towards the finger
  float across = abs(vInk.y), run = 0.5 + 0.5 * sin(vInk.x * 5.0 - uTime * 9.0), waver = 0.5 + 0.5 * sin(vInk.x * 13.0 + uTime * 4.0);
  float core = 1.0 - smoothstep(0.10 + 0.05 * waver, 0.24 + 0.05 * waver, across);
  float glow = pow(max(0.0, 1.0 - across), 2.4);
  // as it dies it burns through unevenly, thinning to threads before it goes
  float burn = 0.5 + 0.2 * sin(vInk.x * 2.3 + 1.7) + 0.16 * sin(vInk.x * 6.1 + vInk.y * 2.0) + 0.12 * sin(vInk.x * 17.0 - vInk.y * 3.0);
  float left = clamp(1.0 + (burn - 0.5) * uFall * 2.2 - uFall, 0.0, 1.0);
  core *= smoothstep(0.0, 0.5, left);
  glow *= left * left;
  float there = uFade * vInk.z;
  diffuseColor.rgb = uHue * glow * (0.55 + 0.3 * run) + mix(mix(uHue, vec3(1.0), 0.6), uHue * vec3(1.0, 0.45, 0.3), min(1.0, uFall * 1.6)) * core * (1.2 + 0.7 * run);
  diffuseColor.a = there;`);
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2.6;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.motes = new Sprites(scene, 320, 6);
  }

  /** How far the line has wound into the palm; 1 when none is. */
  get gathered(): number {
    return this.phase === 'fold' ? Math.min(0.999, this.t / FOLD) : 1;
  }

  begin(): void {
    this.phase = 'draw';
    this.t = 0;
    this.raw.length = 0;
    this.want = GOLD;
    this.hue.copy(GOLD);
  }

  /** The finger is here now (torus x/z, world y of the ground). */
  add(x: number, y: number, z: number): void {
    const l = this.raw[this.raw.length - 1];
    if (this.phase === 'draw' && this.raw.length < 900 && !(l && Math.hypot(wd(l.x, x), wd(l.z, z)) < 0.01)) this.raw.push({ x: wrap(x), y, z: wrap(z) });
  }

  /** The line takes the colour of the miracle it has begun to look like. */
  tint(id: ToolId | null): void {
    this.want = (id && HUES[id]) || GOLD;
  }

  /** Lift the finger: the line folds into the hand as this miracle, or falls to embers. */
  end(id: ToolId | null): void {
    this.want = (id && HUES[id]) || ASH;
    this.phase = this.raw.length > 1 ? (id ? 'fold' : 'fall') : 'none';
    this.t = 0;
  }

  private ember(p: Vector3, c: Color, up: number, spread: number, s: number, max: number): void {
    if (this.embers.length < 300) this.embers.push({ x: wrap(p.x), y: p.y, z: wrap(p.z), vx: (Math.random() - 0.5) * spread, vy: up * (0.4 + Math.random()), vz: (Math.random() - 0.5) * spread, t: 0, max: max * (0.6 + Math.random() * 0.8), s, c });
  }

  /** `palm` is where a miracle floats over the hand; `size` is the hand's, so the line keeps its weight on screen. */
  update(dt: number, fx: number, fz: number, cam: Vector3, palm: Vector3, size: number): void {
    this.t += dt;
    if ((this.phase === 'fold' && this.t > FOLD) || (this.phase === 'fall' && this.t > FALL)) this.phase = 'none';
    this.hue.lerp(this.want, 1 - Math.exp(-dt * 9));
    const n = this.phase === 'none' ? 0 : this.lay(fx, fz, size);
    this.mesh.visible = n > 1;
    if (n > 1) {
      const P = this.pts, w = 0.075 * size, fold = this.phase === 'fold' ? this.t / FOLD : 0, fall = this.phase === 'fall' ? this.t / FALL : 0;
      this.u.uFade.value = 1 - fall * fall;
      this.u.uFall.value = fall * 1.3;
      if (fold) {
        // the hand reels it in like a thread: it runs back along the way it was drawn, and up into the palm
        const left = 1 - fold * fold * (3 - 2 * fold), reach = 0.25 + 0.75 * fold;
        for (let i = n - 1; i >= 0; i--) (this.was[i] ??= new Vector3()).copy(P[i]!);
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1), at = u * left * (n - 1), k = Math.min(n - 2, Math.floor(at)), p = P[i]!.lerpVectors(this.was[k]!, this.was[k + 1]!, at - k), w = Math.max(0, (u - 1 + reach) / reach), e = w * w * (3 - 2 * w) * Math.min(1, fold * 5);
          p.lerp(palm, e).y += Math.sin(e * Math.PI) * 0.3 * size;
        }
      }
      if (fold) this.smooth(n, 6);
      let run = 0;
      for (let i = 0; i < n; i++) {
        const p = P[i]!;
        a.copy(P[Math.min(n - 1, i + 1)]!).sub(P[Math.max(0, i - 1)]!);
        side.crossVectors(a, eye.copy(cam).sub(p)).normalize();
        if (i) run += b.copy(p).distanceTo(P[i - 1]!);
        // it tapers in where it began and swells under the finger
        const u = i / (n - 1), wide = w * (0.45 + 0.55 * Math.min(1, i / 9)) * (1 + 0.5 * Math.exp(-(n - 1 - i) / 5) * (this.phase === 'draw' ? 1 : 0)) * (1 - fold * 0.55), dim = 0.72 + 0.28 * u;
        this.pos.setXYZ(i * 2, p.x + side.x * wide, p.y + side.y * wide, p.z + side.z * wide);
        this.pos.setXYZ(i * 2 + 1, p.x - side.x * wide, p.y - side.y * wide, p.z - side.z * wide);
        this.uv.setXYZ(i * 2, run / size, 1, dim);
        this.uv.setXYZ(i * 2 + 1, run / size, -1, dim);
      }
      this.pos.needsUpdate = this.uv.needsUpdate = true;
      this.mesh.geometry.setDrawRange(0, (n - 1) * 6);
      const spray = (rate: number) => Math.floor(rate * dt + Math.random());
      if (this.phase === 'draw') for (let i = spray(26); i > 0; i--) this.ember(P[n - 1]!, Math.random() < 0.5 ? PALE : this.hue, 0.55 * size, 0.7 * size, 0.02 * size, 0.6);
      if (this.phase === 'fold') for (let i = spray(90); i > 0; i--) this.ember(P[Math.floor(Math.random() * n)]!, this.want, 0.2 * size, 0.3 * size, 0.022 * size, 0.4);
      if (this.phase === 'fall') for (let i = spray(160 * (1 - fall)); i > 0; i--) this.ember(P[Math.floor(Math.random() * n)]!, ASH, 0.5 * size, 0.45 * size, 0.034 * size, 0.9);
    }
    const S = this.motes;
    S.begin();
    if (this.phase === 'draw' && n > 1) {
      const p = this.pts[n - 1]!;
      S.put(CELL.star, p.x, p.y, p.z, 0.2 * size, this.hue, 0.7, 0, 1, 1.5);
      S.put(CELL.star, p.x, p.y, p.z, 0.08 * size, PALE, 1, 0, 1, 2.2);
    }
    this.embers = this.embers.filter((m) => (m.t += dt) < m.max);
    for (const m of this.embers) {
      m.vy -= 1.1 * size * dt;
      m.x = wrap(m.x + m.vx * dt);
      m.y += m.vy * dt;
      m.z = wrap(m.z + m.vz * dt);
      const u = m.t / m.max;
      S.put(CELL.star, fx + wd(fx, m.x), m.y, fz + wd(fz, m.z), m.s * (1.6 - u), m.c, 1 - u * u, 0, 1, 2);
    }
    S.end();
  }

  /** The drawn points with a quick mouse's gaps rounded out (Catmull-Rom), but sharp corners left sharp. */
  private curve(): { x: number; y: number; z: number }[] {
    const R = this.raw, n = R.length, out = R.slice(0, 1);
    const bends = (i: number) => {
      if (i < 1 || i > n - 2) return false;
      const p = R[i - 1]!, q = R[i]!, r = R[i + 1]!, ax = wd(p.x, q.x), az = wd(p.z, q.z), bx = wd(q.x, r.x), bz = wd(q.z, r.z);
      return ax * bx + az * bz < 0.6 * Math.hypot(ax, az) * Math.hypot(bx, bz);
    };
    for (let i = 1; i < n; i++) {
      const q = R[i - 1]!, r = R[i]!;
      if (n > 3 && n < 300 && !bends(i - 1) && !bends(i)) {
        const p = R[Math.max(0, i - 2)]!, s = R[Math.min(n - 1, i + 1)]!;
        for (const t of [0.25, 0.5, 0.75]) {
          // relative to q, so that it works across the seam of the world
          const f = (a0: number, c: number, d: number) => 0.5 * ((c - a0) * t + (2 * a0 + 4 * c - d) * t * t + (-a0 - 3 * c + d) * t * t * t);
          out.push({ x: q.x + f(wd(q.x, p.x), wd(q.x, r.x), wd(q.x, s.x)), y: q.y + f(p.y - q.y, r.y - q.y, s.y - q.y), z: q.z + f(wd(q.z, p.z), wd(q.z, r.z), wd(q.z, s.z)) });
        }
      }
      out.push(r);
    }
    return out;
  }

  /** Lay the drawn line out by the camera, evenly spaced and with the shake of the mouse smoothed out. */
  private lay(fx: number, fz: number, size: number): number {
    const P = this.pts, R = this.curve();
    if (R.length < 2) return 0;
    let n = 0, sum = 0;
    const put = (x: number, y: number, z: number) => (P[n++] ??= new Vector3()).set(x, y, z);
    const lift = 0.05 * size, at = (i: number, v: Vector3) => v.set(fx + wd(fx, R[i]!.x), R[i]!.y + lift, fz + wd(fz, R[i]!.z));
    at(0, a);
    for (let i = 1; i < R.length; i++) {
      sum += at(i, b).distanceTo(a);
      a.copy(b);
    }
    const gap = Math.max(0.035 * size, sum / (MAX - 4));
    at(0, a);
    put(a.x, a.y, a.z);
    let need = gap;
    for (let i = 1; i < R.length && n < MAX - 1; i++) {
      at(i, b);
      const d = a.distanceTo(b);
      let s = 0;
      while (d - s >= need && n < MAX - 1) {
        s += need;
        eye.lerpVectors(a, b, s / d);
        put(eye.x, eye.y, eye.z);
        need = gap;
      }
      need -= d - s;
      a.copy(b);
    }
    at(R.length - 1, b);
    put(b.x, b.y, b.z);
    this.smooth(n, 8);
    return n;
  }

  private smooth(n: number, passes: number): void {
    const P = this.pts;
    for (let pass = 0; pass < passes; pass++) {
      a.copy(P[0]!);
      for (let i = 1; i < n - 1; i++) {
        b.copy(P[i]!);
        P[i]!.multiplyScalar(2).add(a).add(P[i + 1]!).multiplyScalar(0.25);
        a.copy(b);
      }
    }
  }
}
