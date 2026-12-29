import { Color, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type Scene } from 'three';
import type { ToolId } from '../sim/defs';
import { wd, wrap } from '../sim/world';
import { bent } from './bend';
import { groundUniforms } from './ground';
import { extendShader } from './materials';
import { CELL, Sprites } from './sprites';

/** Each blessing's own light: its deep colour, its bright colour, and what whirls round it. */
export const LOOK: Partial<Record<ToolId, { deep: Color; hot: Color; cell: number; mote: Color[]; glow: number }>> = {
  bloom: { deep: new Color('#1f7a2c'), hot: new Color('#d8ff8a'), cell: CELL.leaf, mote: ['#ff9ec4', '#fff0b0', '#9be36a'].map((c) => new Color(c)), glow: 1.1 },
  flat: { deep: new Color('#8a5410'), hot: new Color('#ffe08a'), cell: CELL.star, mote: [new Color('#ffd070')], glow: 2 },
  rain: { deep: new Color('#174a9c'), hot: new Color('#bfe9ff'), cell: CELL.drop, mote: [new Color('#cfeeff')], glow: 1.3 },
  isle: { deep: new Color('#7c2c0c'), hot: new Color('#ffb060'), cell: CELL.puff, mote: ['#caa070', '#8a6a48'].map((c) => new Color(c)), glow: 0.9 },
  fest: { deep: new Color('#8c1a5e'), hot: new Color('#ffd0f0'), cell: CELL.star, mote: ['#ff6a8c', '#ffd35a', '#7ac8ff', '#a6f07a'].map((c) => new Color(c)), glow: 2.4 },
};
export const isMiracle = (id: ToolId): boolean => !!LOOK[id];

const uDeep = { value: new Color() }, uHot = { value: new Color() };
/** A ball of living light: two colours folding through each other, bright at the rim. */
function orbMaterial(): MeshBasicMaterial {
  return extendShader(bent(new MeshBasicMaterial({ transparent: true, depthWrite: false })), 'orb', (sh) => {
    Object.assign(sh.uniforms, { uTime: groundUniforms.uTime, uDeep, uHot });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;\nvarying float vRim;').replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
  vO = position;
  vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;\nvarying float vRim;\nuniform float uTime;\nuniform vec3 uDeep, uHot;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 q = vO * 3.2;
  for (int i = 0; i < 4; i++) q += sin(q.yzx * 1.7 + uTime * vec3(1.1, -0.8, 0.9)) * 0.55;
  float veil = pow(max(0.0, 0.5 + 0.5 * sin(q.x + q.y + q.z)), 2.2);
  diffuseColor.rgb = mix(uDeep, uHot, veil) * (0.55 + 1.9 * veil) + uHot * pow(max(vRim, 0.0), 2.6) * 1.6;
  diffuseColor.a = 0.5 + 0.35 * veil + 0.4 * pow(max(vRim, 0.0), 2.0);`);
  });
}

interface Shot {
  id: ToolId;
  /** Torus x/z, world y, and velocity. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}
interface Mote {
  id: ToolId;
  i: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  max: number;
  size: number;
  g: number;
}
const G = 13;

/**
 * Blessings you can hold: a ball of light in the open hand, poured out over the land or thrown,
 * trailing motes and bursting where it falls.
 */
export class Miracles {
  private group = new Group();
  private orbs: Mesh[] = [];
  private motes: Sprites;
  private ms: Mote[] = [];
  private shots: Shot[] = [];
  private grown = 0;
  private held: ToolId | null = null;
  private spill = 0;
  /** Light the orb throws on the hand and the ground: colour and strength, for the hand's lamp. */
  readonly light = { color: new Color(), power: 0 };

  constructor(scene: Scene) {
    const mat = orbMaterial(), geo = new SphereGeometry(1, 32, 24);
    for (let i = 0; i < 4; i++) {
      const m = new Mesh(geo, mat);
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 6;
      this.orbs.push(m);
      this.group.add(m);
    }
    this.motes = new Sprites(scene, 900, 7);
    scene.add(this.group);
  }

  private mote(id: ToolId, x: number, y: number, z: number, vx: number, vy: number, vz: number, max: number, size: number, g = 0): void {
    if (this.ms.length < 700) this.ms.push({ id, i: (Math.random() * 64) | 0, x: wrap(x), y, z: wrap(z), vx, vy, vz, t: 0, max, size, g });
  }

  /** Pour it out of the hand: a shower from one point to another. */
  pour(id: ToolId, from: Vector3, to: Vector3): void {
    if (!LOOK[id]) return;
    this.grown = 0;
    for (let i = 0; i < 70; i++) {
      const T = 0.35 + Math.random() * 0.35, a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 1.1;
      this.mote(id, from.x, from.y, from.z, (to.x + Math.cos(a) * r - from.x) / T, (to.y - from.y) / T + 0.5 * 6 * T, (to.z + Math.sin(a) * r - from.z) / T, T, 0.05 + Math.random() * 0.05, 6);
    }
    this.burst(id, to.x, to.y, to.z, 40);
  }

  /** How much of a drawn line has wound into the hand yet: the ball swells with it. 1 when nothing is being drawn in. */
  gather = 1;

  /** Is there room in the air for one more? */
  get canThrow(): boolean {
    return this.shots.length < 3;
  }

  /** Throw it. */
  throw(id: ToolId, from: Vector3, vx: number, vy: number, vz: number): void {
    this.grown = 0;
    if (this.canThrow) this.shots.push({ id, x: wrap(from.x), y: from.y, z: wrap(from.z), vx, vy, vz });
  }

  /** It breaks open: a ring rolling out over the ground and a fountain above it. */
  burst(id: ToolId, x: number, y: number, z: number, n = 110): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 * 7 + Math.random() * 0.4, ring = i % 2 === 0, v = ring ? 3.4 + Math.random() : Math.random() * 1.8;
      this.mote(id, x, y + 0.12, z, Math.cos(a) * v, ring ? 0.5 + Math.random() * 0.5 : 2.4 + Math.random() * 3, Math.sin(a) * v, 0.7 + Math.random() * 0.7, 0.05 + Math.random() * 0.07, ring ? 1 : 5);
    }
  }

  /**
   * `held` is the blessing in the hand (at `palm`, sized for a hand of this scale), dimmed when it
   * can't be cast yet. Returns the throws that landed, for the game to cast there.
   */
  update(dt: number, time: number, fx: number, fz: number, held: ToolId | null, ready: boolean, palm: Vector3, scale: number, ground: (x: number, z: number) => number): { id: ToolId; x: number; z: number }[] {
    const landed: { id: ToolId; x: number; z: number }[] = [], S = this.motes;
    S.begin();
    let n = 0;
    const show = (id: ToolId, x: number, y: number, z: number, r: number, dim = 1) => {
      const L = LOOK[id]!, o = this.orbs[n++];
      if (!o) return;
      if (n === 1) {
        uDeep.value.copy(L.deep).multiplyScalar(dim);
        uHot.value.copy(L.hot).multiplyScalar(dim);
        this.light.color.copy(L.hot).lerp(L.deep, 0.4);
        this.light.power = dim;
      }
      o.visible = true;
      o.position.set(x, y, z);
      o.scale.setScalar(r * (1 + Math.sin(time * 5) * 0.03));
      S.put(CELL.star, x, y, z, r * 3.4, L.hot, 0.42 * dim, 0, 1, 1.1); // its glow
    };
    if (held !== this.held) {
      this.held = held;
      this.grown = 0;
    }
    this.light.power = 0;
    for (const s of this.shots) {
      s.vy -= G * dt;
      s.x = wrap(s.x + s.vx * dt);
      s.y += s.vy * dt;
      s.z = wrap(s.z + s.vz * dt);
      const x = fx + wd(fx, s.x), z = fz + wd(fz, s.z), g = ground(s.x, s.z);
      if (s.y <= g + 0.15) {
        this.burst(s.id, s.x, g, s.z);
        landed.push({ id: s.id, x: s.x, z: s.z });
        s.y = -1e9;
        continue;
      }
      show(s.id, x, s.y, z, 0.24);
      for (let i = 0; i < 3; i++) this.mote(s.id, s.x, s.y, s.z, s.vx * 0.15 + (Math.random() - 0.5), s.vy * 0.15 + (Math.random() - 0.5), s.vz * 0.15 + (Math.random() - 0.5), 0.5 + Math.random() * 0.4, 0.05 + Math.random() * 0.05, 1);
    }
    this.shots = this.shots.filter((s) => s.y > -1e8);
    if (held && LOOK[held]) {
      this.grown = this.gather < 1 ? this.gather * this.gather * 0.4 : Math.min(1, this.grown + dt * 3.2);
      const k = 1 - Math.pow(1 - this.grown, 3), dim = ready ? 1 : 0.3, r = 0.17 * scale * k * (ready ? 1 : 0.72), L = LOOK[held]!;
      show(held, palm.x, palm.y, palm.z, r, dim);
      // motes ride round it on tilted rings
      for (let i = 0; i < 14; i++) {
        const a = time * (1.5 + (i % 3) * 0.5) + i * 0.9, t = i * 1.3, R = r * (1.5 + 0.35 * Math.sin(time * 1.3 + i)), c = Math.cos(a) * R, s = Math.sin(a) * R;
        S.put(L.cell, palm.x + c, palm.y + s * Math.sin(t), palm.z + s * Math.cos(t), r * 0.24, L.mote[i % L.mote.length]!, 0.95 * dim, a, 1, L.glow);
      }
      if ((this.spill -= dt) <= 0 && ready) {
        this.spill = 0.07;
        this.mote(held, palm.x, palm.y, palm.z, (Math.random() - 0.5) * 0.5 * scale, 0.35 * scale, (Math.random() - 0.5) * 0.5 * scale, 0.9, 0.022 * scale, -0.2);
      }
    }
    for (let i = n; i < this.orbs.length; i++) this.orbs[i]!.visible = false;
    this.ms = this.ms.filter((m) => (m.t += dt) < m.max);
    for (const m of this.ms) {
      m.vy -= m.g * dt;
      m.x = wrap(m.x + m.vx * dt);
      m.y += m.vy * dt;
      m.z = wrap(m.z + m.vz * dt);
      const L = LOOK[m.id]!, u = m.t / m.max;
      if (L.cell === CELL.leaf || L.cell === CELL.puff) {
        m.vx *= 1 - dt * 1.6;
        m.vz *= 1 - dt * 1.6;
      }
      S.put(L.cell, fx + wd(fx, m.x), m.y, fz + wd(fz, m.z), m.size * (L.cell === CELL.puff ? 1 + u * 2.4 : 1), L.mote[m.i % L.mote.length]!, Math.min(1, (1 - u) * 2.2) * (L.cell === CELL.puff ? 0.6 : 1), m.i + m.t * 3, 1, L.glow);
    }
    S.end();
    return landed;
  }
}
