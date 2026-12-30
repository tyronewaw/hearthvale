import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial, Quaternion, Vector3, type Scene } from 'three';
import { castsShadow, extendShader, worldMat } from './materials';

const SEG = 40, SIDES = 7;
const t = new Vector3(), n = new Vector3(), b = new Vector3(), p = new Vector3(), up = new Vector3(0, 1, 0), q = new Quaternion();

/** Twisted hemp: `along` is how far along the rope (in rope widths) and how far round. */
export function ropeMaterial(): MeshLambertMaterial {
  return extendShader(worldMat(new MeshLambertMaterial({ color: '#ffffff' })), 'rope', (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 along;\nvarying vec2 vAlong;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlong = along;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAlong;').replace('#include <color_fragment>', `#include <color_fragment>
  // three strands laid together, with loose fibres; from afar only the hemp's own colour is left
  float tw = vAlong.x * 0.42 + vAlong.y * 3.0, st = fract(tw), fade = clamp(1.4 - fwidth(tw) * 2.2, 0.0, 1.0);
  float round3 = sqrt(max(0.0, 1.0 - pow(st * 2.0 - 1.0, 2.0)));
  float fib = 0.5 + 0.5 * sin(vAlong.x * 5.0 + st * 26.0 + sin(vAlong.x * 1.7) * 2.0);
  diffuseColor.rgb = vec3(0.50, 0.34, 0.165) * mix(0.86, (0.42 + 0.62 * round3) * (0.88 + 0.2 * fib), fade);`);
  });
}

/** The rope between your hand (or a stake in the ground) and your pet: it sags, swings and pulls tight. */
export class Leash {
  private mesh: Mesh;
  private pos: BufferAttribute;
  private nor: BufferAttribute;
  private along: BufferAttribute;
  /** The rope's own points, hanging by simple physics. */
  private pts = Array.from({ length: SEG + 1 }, () => new Vector3());
  private old = Array.from({ length: SEG + 1 }, () => new Vector3());
  private live = false;

  constructor(scene: Scene) {
    const g = new BufferGeometry(), nv = (SEG + 1) * (SIDES + 1), ix: number[] = [], along = new Float32Array(nv * 2);
    for (let i = 0; i <= SEG; i++) for (let s = 0; s <= SIDES; s++) {
      const k = i * (SIDES + 1) + s;
      along.set([i / SEG, s / SIDES], k * 2);
      if (i < SEG && s < SIDES) ix.push(k, k + 1, k + SIDES + 1, k + 1, k + SIDES + 2, k + SIDES + 1);
    }
    g.setAttribute('position', (this.pos = new BufferAttribute(new Float32Array(nv * 3), 3)));
    g.setAttribute('normal', (this.nor = new BufferAttribute(new Float32Array(nv * 3), 3)));
    g.setAttribute('along', (this.along = new BufferAttribute(along, 2)));
    g.setIndex(ix);
    const mat = ropeMaterial();
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    castsShadow(this.mesh);
    scene.add(this.mesh);
  }

  /** Move the whole rope, when the view passes the planet's seam. */
  shift(dx: number, dz: number): void {
    for (const v of [...this.pts, ...this.old]) v.set(v.x + dx, v.y, v.z + dz);
  }

  /** Hang between a and c (world points, unbent), or hide when either is missing. `ground` keeps it off the floor, `body` off the pet. */
  update(dt: number, a: Vector3 | null, c: Vector3 | null, thick: number, ground: (x: number, z: number) => number, body: { at: Vector3; r: number }[] = []): void {
    const on = !!a && !!c && a.distanceTo(c) < 40;
    this.mesh.visible = on;
    if (!on) {
      this.live = false;
      return;
    }
    const P = this.pts, O = this.old;
    if (!this.live || P[0]!.distanceTo(a) > 12) {
      P.forEach((v, i) => O[i]!.copy(v.lerpVectors(a, c, i / SEG)));
      this.live = true;
    }
    const len = Math.max(1.4, a.distanceTo(c) * 1.1 + 0.3) / SEG, h = Math.min(0.033, dt);
    for (let i = 1; i < SEG; i++) {
      const v = P[i]!, o = O[i]!;
      p.copy(v);
      v.x += (v.x - o.x) * 0.93;
      v.y += (v.y - o.y) * 0.93 - 11 * h * h;
      v.z += (v.z - o.z) * 0.93;
      o.copy(p);
    }
    for (let k = 0; k < 14; k++) {
      P[0]!.copy(a);
      P[SEG]!.copy(c);
      for (let i = 0; i < SEG; i++) {
        const u = P[i]!, v = P[i + 1]!, d = u.distanceTo(v) || 1e-4, e = ((d - len) / d) * 0.5;
        if (d < len) continue;
        t.subVectors(v, u).multiplyScalar(e);
        if (i > 0) u.add(t);
        else v.sub(t);
        if (i < SEG - 1) v.sub(t);
      }
      // it lies over the pet, not through it
      if (k > 9) for (let i = 1; i < SEG; i++) for (const o of body) {
        t.subVectors(P[i]!, o.at);
        const d = t.length() || 1e-4, r = o.r + thick;
        if (d < r) P[i]!.addScaledVector(t, r / d - 1);
      }
    }
    for (let i = 1; i < SEG; i++) P[i]!.y = Math.max(P[i]!.y, ground(P[i]!.x, P[i]!.z) + thick * 1.2);
    t.subVectors(P[1]!, P[0]!).normalize();
    n.crossVectors(t, Math.abs(t.y) > 0.9 ? b.set(1, 0, 0) : up).normalize();
    const prev = t.clone();
    let run = 0;
    for (let i = 0; i <= SEG; i++) {
      if (i) run += P[i]!.distanceTo(P[i - 1]!) / thick;
      t.subVectors(P[Math.min(SEG, i + 1)]!, P[Math.max(0, i - 1)]!).normalize();
      n.applyQuaternion(q.setFromUnitVectors(prev, t)).normalize();
      prev.copy(t);
      b.crossVectors(t, n);
      for (let s = 0; s <= SIDES; s++) {
        const an = (s / SIDES) * Math.PI * 2, k = i * (SIDES + 1) + s, cs = Math.cos(an), sn = Math.sin(an);
        const nx = n.x * cs + b.x * sn, ny = n.y * cs + b.y * sn, nz = n.z * cs + b.z * sn;
        this.along.setX(k, run);
        this.nor.setXYZ(k, nx, ny, nz);
        this.pos.setXYZ(k, P[i]!.x + nx * thick, P[i]!.y + ny * thick, P[i]!.z + nz * thick);
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = this.along.needsUpdate = true;
  }
}
