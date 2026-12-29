import { AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector3, type Scene } from 'three';
import { bent } from './bend';
import { extendShader } from './materials';

const a = new Vector3(), b = new Vector3(), side = new Vector3(), look = new Vector3();

/** Bands of light that always turn their face to the camera: lightning, the tail of a falling stone. Drawn afresh each frame. */
export class Ribbons {
  private pos: Float32Array;
  private col: Float32Array;
  private across: Float32Array;
  private geo = new BufferGeometry();
  readonly mesh: Mesh;
  private n = 0;

  constructor(scene: Scene, private cap: number, order = 7) {
    const at = (size: number) => new BufferAttribute(new Float32Array(cap * size), size).setUsage(DynamicDrawUsage) as BufferAttribute;
    this.geo.setAttribute('position', at(3));
    this.geo.setAttribute('hue', at(3));
    this.geo.setAttribute('across', at(3));
    this.pos = this.geo.getAttribute('position').array as Float32Array;
    this.col = this.geo.getAttribute('hue').array as Float32Array;
    this.across = this.geo.getAttribute('across').array as Float32Array;
    const m = extendShader(bent(new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: DoubleSide, fog: false })), 'ribbon', (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 hue;\nattribute vec3 across;\nvarying vec3 vHue;\nvarying vec3 vAcross;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHue = hue;\n  vAcross = across;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHue;\nvarying vec3 vAcross;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  // a white-hot thread in a wide, soft sheath of its own colour
  float edge = max(0.0, 1.0 - abs(vAcross.x)), core = smoothstep(0.80, 0.93, edge) * vAcross.y;
  diffuseColor.rgb = max(vHue, vec3(0.0)) * edge * edge * edge * 0.75 + max(vHue, vec3(0.0)) * core * 5.0 + vec3(dot(max(vHue, vec3(0.0)), vec3(0.33))) * core * 4.0;
  // (fire hides what is behind it, so it stays orange against the sky; lightning only adds light)
  diffuseColor.a = vAcross.z * clamp(max(vHue.r, 0.0) * edge * edge * 1.1, 0.0, 1.0);`);
    });
    this.mesh = new Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /** One band through these points (drawn coordinates), this wide at each, this bright at each. `thread` 0..1 is how clear its white core is, `over` how much it hides what is behind it. */
  add(pts: readonly Vector3[], wide: (u: number) => number, colour: Color, bright: (u: number) => number, eye: Vector3, thread = 1, over = 0): void {
    const P = this.pos, C = this.col, X = this.across, last = pts.length - 1;
    const put = (p: Vector3, s: number, k: number): void => {
      const i = this.n++;
      P[i * 3] = p.x + side.x * s;
      P[i * 3 + 1] = p.y + side.y * s;
      P[i * 3 + 2] = p.z + side.z * s;
      C[i * 3] = colour.r * k;
      C[i * 3 + 1] = colour.g * k;
      C[i * 3 + 2] = colour.b * k;
      X[i * 3] = Math.sign(s);
      X[i * 3 + 1] = thread;
      X[i * 3 + 2] = over;
    };
    const turn = (i: number): number => {
      a.copy(pts[Math.min(last, i + 1)]!).sub(pts[Math.max(0, i - 1)]!);
      look.copy(eye).sub(pts[i]!);
      side.crossVectors(a, look).normalize();
      // (never thinner than can be seen from here)
      return Math.max(wide(i / last), look.length() * 0.0035);
    };
    for (let i = 0; i < last; i++) {
      if (this.n + 6 > this.cap) return;
      const k0 = bright(i / last), k1 = bright((i + 1) / last), w0 = turn(i);
      const s0 = b.copy(side).clone();
      put(pts[i]!, -w0, k0);
      put(pts[i]!, w0, k0);
      const w1 = turn(i + 1), s1 = side.clone();
      put(pts[i + 1]!, w1, k1);
      side.copy(s0);
      put(pts[i]!, -w0, k0);
      side.copy(s1);
      put(pts[i + 1]!, w1, k1);
      put(pts[i + 1]!, -w1, k1);
    }
  }

  end(): void {
    this.geo.setDrawRange(0, this.n);
    this.mesh.visible = this.n > 0;
    for (const k of ['position', 'hue', 'across']) {
      const at = this.geo.getAttribute(k) as BufferAttribute;
      at.clearUpdateRanges();
      at.addUpdateRange(0, this.n * at.itemSize);
      at.needsUpdate = true;
    }
  }
}

/** A jagged way from one point to another: broken in half again and again, each half thrown a little to the side. */
export function jagged(from: Vector3, to: Vector3, wild: number, depth: number, rnd: () => number): Vector3[] {
  let pts = [from.clone(), to.clone()], amp = from.distanceTo(to) * wild;
  for (let d = 0; d < depth; d++) {
    const next: Vector3[] = [pts[0]!];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1]!, q = pts[i]!;
      next.push(new Vector3().addVectors(p, q).multiplyScalar(0.5).add(a.set(rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.5).multiplyScalar(amp)), q);
    }
    pts = next;
    amp *= 0.52;
  }
  return pts;
}
