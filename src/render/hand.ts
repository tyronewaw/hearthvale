import {
  AdditiveBlending, Bone, CanvasTexture, Sprite, SpriteMaterial, BufferAttribute, Group, Matrix4, Mesh, MeshDepthMaterial, MeshLambertMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3, type BufferGeometry, type Scene,
} from 'three';
import { bent } from './bend';
import { blendGeo } from './blendmodels';
import handFile from '../assets/models/hand.json';
import { groundUniforms } from './ground';
import { extendShader, worldMat } from './materials';

export type HandPose = 'open' | 'reach' | 'point' | 'grip' | 'hold' | 'stroke' | 'slap' | 'cup';

/** Joint angles: four fingers × 3 curls, thumb × 2 curls, spread, thumb swing, palm pitch. */
interface Pose {
  f: [number, number, number][];
  t: [number, number];
  spread: number;
  swing: number;
  pitch: number;
  roll: number;
}

const POSES: Record<HandPose, Pose> = {
  open: { f: [[0.25, 0.2, 0.12], [0.22, 0.18, 0.1], [0.26, 0.2, 0.12], [0.3, 0.24, 0.14]], t: [0.25, 0.15], spread: 0.11, swing: 0.75, pitch: 0.28, roll: 0 },
  reach: { f: [[0.5, 0.4, 0.25], [0.45, 0.38, 0.22], [0.5, 0.4, 0.25], [0.55, 0.45, 0.3]], t: [0.5, 0.35], spread: 0.15, swing: 0.6, pitch: 0.55, roll: 0 },
  point: { f: [[0.02, 0, 0], [1.5, 1.6, 1.1], [1.5, 1.6, 1.1], [1.45, 1.6, 1.1]], t: [0.9, 0.8], spread: 0.02, swing: 0.25, pitch: 0.65, roll: 0 },
  grip: { f: [[1.45, 1.6, 1.15], [1.45, 1.6, 1.15], [1.45, 1.6, 1.15], [1.4, 1.55, 1.1]], t: [1.0, 1.0], spread: 0, swing: 0.2, pitch: 0.4, roll: 0 },
  hold: { f: [[0.95, 0.95, 0.6], [0.9, 0.95, 0.6], [0.95, 0.95, 0.6], [1, 1, 0.65]], t: [0.75, 0.6], spread: 0.05, swing: 0.4, pitch: 0.35, roll: 0 },
  stroke: { f: [[0.06, 0.04, 0.02], [0.05, 0.04, 0.02], [0.06, 0.04, 0.02], [0.08, 0.05, 0.03]], t: [0.1, 0.05], spread: 0.03, swing: 0.5, pitch: 0.12, roll: 0 },
  cup: { f: [[0.34, 0.42, 0.3], [0.28, 0.38, 0.28], [0.32, 0.4, 0.3], [0.42, 0.46, 0.32]], t: [0.35, 0.3], spread: 0.2, swing: 0.75, pitch: -0.12, roll: 2.85 },
  slap: { f: [[0.05, 0.02, 0], [0.05, 0.02, 0], [0.05, 0.02, 0], [0.06, 0.03, 0]], t: [0.1, 0.05], spread: 0.02, swing: 0.45, pitch: 0.05, roll: 1.2 },
};

/** Each finger's knuckle, fan angle and segment lengths, then the thumb's, as in scripts/blender/hand.py. */
const CHAINS: { at: [number, number, number]; yaw: number; lens: number[] }[] = [
  { at: [-0.15, 0.012, -0.2], yaw: 0.15, lens: [0.2, 0.13, 0.1] },
  { at: [-0.05, 0.022, -0.232], yaw: 0.045, lens: [0.22, 0.15, 0.105] },
  { at: [0.05, 0.016, -0.218], yaw: -0.065, lens: [0.205, 0.138, 0.1] },
  { at: [0.142, 0, -0.17], yaw: -0.2, lens: [0.155, 0.105, 0.085] },
  { at: [-0.135, -0.03, 0.095], yaw: 0.78, lens: [0.2, 0.155] },
];
const THUMB = 4;
const UP = new Vector3(0, 1, 0), tq = new Quaternion();
/** First bone of each chain (bone 0 is the wrist). */
const FIRST = [1, 4, 7, 10, 13];

/**
 * Skin weights for a piece of the hand in its rest pose: each vertex follows the finger it lies
 * on, blending smoothly from one bone to the next across every joint, and into the palm.
 */
function weigh(g: BufferGeometry): BufferGeometry {
  const pos = g.getAttribute('position'), n = pos.count, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
  const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let best = 0, bt = 0, bd = Infinity;
    CHAINS.forEach((c, f) => {
      const dx = x - c.at[0], dz = z - c.at[2], L = c.lens.reduce((a, b) => a + b, 0);
      const t = -Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz, k = Math.min(L, Math.max(0, t));
      const d = Math.hypot(dx + Math.sin(c.yaw) * k, y - c.at[1], dz + Math.cos(c.yaw) * k);
      if (d < bd) { bd = d; best = f; bt = t; }
    });
    const c = CHAINS[best]!, first = FIRST[best]!, thumb = best === THUMB;
    // how far each bone has taken over by here
    let from = 0, over = ease((bt + (thumb ? 0.1 : 0.05)) / (thumb ? 0.16 : 0.09)), at = 0;
    let bone = first;
    if (over >= 1)
      for (let s = 0; s < c.lens.length - 1; s++) {
        at += c.lens[s]!;
        const o = ease((bt - at + 0.032) / 0.064);
        if (o <= 0) break;
        from = first + s;
        bone = first + s + 1;
        over = o;
      }
    idx.set([from, bone, 0, 0], i * 4);
    w.set([1 - over, over, 0, 0], i * 4);
  }
  g.setAttribute('skinIndex', new BufferAttribute(idx, 4));
  g.setAttribute('skinWeight', new BufferAttribute(w, 4));
  return g;
}

function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = 64;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255,255,255,${(Math.pow(1 - i / 8, 2.2)).toFixed(3)})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** What kind of god the hand belongs to, −1 (mischievous: ruddy, dark-nailed) to 1 (kind: pale gold and glowing). */
export const uGod = { value: 0 };

/** Living skin: rosy at the fingertips and knuckles, a sun painted on the back of the hand in
 * the tribe's blue, and an arm that melts into golden light where it leaves the world. */
function skinMaterial(unwrist: { value: Matrix4 }): MeshLambertMaterial {
  return extendShader(worldMat(new MeshLambertMaterial({ vertexColors: true, transparent: true })), 'godhand', (sh) => {
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.uniforms.uGod = uGod;
    sh.uniforms.uUnwrist = unwrist;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying float vUp;\nvarying vec2 vInk;\nuniform mat4 uUnwrist;')
      // the sun is painted on the posed hand, so it stays round when the palm bends
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  vInk = (uUnwrist * vec4(transformed, 1.0)).xz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position;\n  vUp = normal.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nvarying float vUp;\nvarying vec2 vInk;\nuniform float uTime, uGod;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 p = vRest;
    float tips = smoothstep(-0.36, -0.66, p.z + p.x * p.x * 3.0) + smoothstep(0.2, 0.34, -p.x) * smoothstep(0.1, -0.1, p.z);
    float knuckle = smoothstep(0.07, 0.0, abs(p.z + 0.21 - p.x * p.x * 2.2)) * smoothstep(0.2, 0.8, vUp);
    float palm = smoothstep(0.1, -0.6, vUp);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.30, 0.20), clamp(tips * 0.3 + knuckle * 0.16 + palm * 0.12, 0.0, 0.4));
    // kindness lightens the skin to warm gold; mischief darkens it, with scorched fingertips and glowing cracks
    float bad = max(-uGod, 0.0), good = max(uGod, 0.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.72, 0.50), good * 0.42);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.30, 0.25), bad * 0.85);
    diffuseColor.rgb *= 1.0 - bad * 0.72 * smoothstep(0.2, 1.0, tips);
    // the painted sun
    vec2 s = vInk - vec2(0.0, -0.01);
    float r = length(s), a = atan(s.y, s.x), aa = fwidth(r) + 0.0015;
    float ray = 0.0125 * (1.0 - smoothstep(0.075, 0.118, r));
    float side = abs(sin(a * 4.0)) * r / 4.0;
    float ink = 1.0 - smoothstep(0.0, aa, abs(r - 0.052) - 0.0065);
    ink = max(ink, 1.0 - smoothstep(0.0, aa, r - 0.02));
    ink = max(ink, (1.0 - smoothstep(0.0, aa, side - ray)) * step(0.074, r) * step(r, 0.118));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.13, 0.42), ink * smoothstep(0.1, 0.4, vUp) * 0.85);
    // the arm breaks up into rising streaks of light
    float wisp = 0.5 + 0.28 * sin(p.x * 34.0 + p.z * 9.0 - uTime * 2.2) + 0.22 * sin(p.x * 61.0 + p.y * 40.0 + uTime * 3.1);
    diffuseColor.a = pow(1.0 - smoothstep(0.40, 0.70, p.z + (wisp - 0.5) * 0.035), 1.4);
  }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.32) * pow(smoothstep(0.40, 0.72, vRest.z), 1.2) * 0.9;
  totalEmissiveRadiance += vec3(1.0, 0.78, 0.42) * max(uGod, 0.0) * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.2) * 0.55;
  {
    vec3 k = vRest * 17.0;
    k += sin(k.yzx * 1.3) * 0.7;
    float crack = smoothstep(0.10, 0.0, abs(sin(k.x) * sin(k.z) + 0.25 * sin(k.y * 2.0)));
    totalEmissiveRadiance += vec3(1.0, 0.22, 0.04) * crack * max(-uGod - 0.35, 0.0) * (0.9 + 0.3 * sin(uTime * 2.0));
  }
  // light through skin at the edges
  totalEmissiveRadiance += vec3(0.42, 0.12, 0.06) * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0) * 0.35;`);
  });
}

/**
 * The god hand, Black & White style: a big friendly right hand, one smooth skin over a skeleton,
 * hovering over the world under the pointer. It blends between poses (open, reach, point,
 * grip while you pan the world, hold, stroke, slap), leans as it moves and casts a shadow.
 */
export class Hand {
  readonly root = new Group();
  /** World position of the palm's grip point, where held things hang. */
  readonly grip = new Vector3();
  private wrist = new Bone();
  private joints: Bone[][] = [];
  private cur: Pose = structuredClone(POSES.open);
  private pos = new Vector3();
  private vel = new Vector3();
  private ready = false;
  private gripLocal = new Vector3(0, -0.34, -0.14);
  /** Where a ball of light floats over the upturned palm. */
  readonly palm = new Vector3();
  private lean = new Quaternion();
  /** From the hand's own space back to the wrist's, whatever the pose. */
  private unwrist = { value: new Matrix4() };
  private glow: SpriteMaterial | null = null;
  private glows: Sprite[] = [];

  constructor(scene: Scene) {
    const bones: Bone[] = [this.wrist];
    for (const c of CHAINS) {
      let parent = this.wrist;
      this.joints.push(c.lens.map((_, i) => {
        const j = new Bone();
        if (i === 0) {
          j.position.set(...c.at);
          j.rotation.set(0, c.yaw, 0);
        } else j.position.set(0, 0, -c.lens[i - 1]!);
        parent.add(j);
        bones.push(j);
        return (parent = j);
      }));
    }
    this.root.add(this.wrist);
    this.root.updateMatrixWorld(true);
    const skeleton = new Skeleton(bones), depth = bent(new MeshDepthMaterial());
    const plain = worldMat(new MeshLambertMaterial({ vertexColors: true })), nails = worldMat(new MeshLambertMaterial({ vertexColors: true, color: 0xf0bfae })), skin = skinMaterial(this.unwrist);
    for (const name of ['band', 'nails', 'skin'] as const) {
      const g = blendGeo(handFile, name);
      if (!g) continue;
      const m = new SkinnedMesh(weigh(g), name === 'skin' ? skin : name === 'nails' ? nails : plain);
      m.bind(skeleton, new Matrix4());
      m.castShadow = true;
      m.customDepthMaterial = depth;
      m.frustumCulled = false;
      if (name === 'skin') m.renderOrder = 3; // after the water, as the arm fades away
      this.root.add(m as Mesh);
    }
    // the arm ends in a soft light, so there's never an empty sleeve to see into
    for (const [z, size, a] of [[0.42, 0.4, 0.42], [0.54, 0.6, 0.26]] as const) {
      const g = new Sprite(this.glow ??= new SpriteMaterial({ map: glowTexture(), blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false, color: 0xffd79a }));
      g.material = g.material.clone();
      g.material.opacity = a;
      g.position.set(0, -0.02, z);
      g.scale.setScalar(size);
      g.renderOrder = 4;
      this.wrist.add(g);
      this.glows.push(g);
    }
    this.root.scale.setScalar(1.35);
    this.root.visible = false;
    scene.add(this.root);
  }

  /**
   * Move toward `target` (world position, already placed near the camera focus) facing
   * along `yaw`, blending into `pose`. `scale` keeps it a steady size on screen.
   */
  update(dt: number, time: number, target: Vector3 | null, yaw: number, pose: HandPose, scale = 1.35, normal: Vector3 | null = null): void {
    this.root.scale.setScalar(scale);
    this.root.visible = !!target;
    if (!target) {
      this.ready = false;
      return;
    }
    if (!this.ready) {
      this.pos.copy(target);
      this.vel.set(0, 0, 0);
      this.ready = true;
    }
    const k = 1 - Math.exp(-dt * 22);
    const prev = this.pos.clone();
    this.pos.lerp(target, k);
    this.vel.lerp(prev.sub(this.pos).multiplyScalar(-1 / Math.max(dt, 1e-3)), 1 - Math.exp(-dt * 8));

    // blend joint angles toward the pose
    const P = POSES[pose], b = 1 - Math.exp(-dt * 14), C = this.cur;
    for (let f = 0; f < 4; f++) for (let s = 0; s < 3; s++) C.f[f]![s]! += (P.f[f]![s]! - C.f[f]![s]!) * b;
    for (let s = 0; s < 2; s++) C.t[s]! += (P.t[s]! - C.t[s]!) * b;
    for (const key of ['spread', 'swing', 'pitch', 'roll'] as const) C[key] += (P[key] - C[key]) * b;

    for (let f = 0; f < 4; f++)
      this.joints[f]!.forEach((j, s) => j.rotation.set(-C.f[f]![s]!, s === 0 ? CHAINS[f]!.yaw * (C.spread / 0.11) : 0, 0, 'YXZ'));
    const [t0, t1] = this.joints[THUMB]!;
    t0!.rotation.set(-C.t[0]! * 0.6, C.swing, -C.t[0]! * 0.9, 'YXZ');
    t1!.rotation.set(-C.t[1]!, 0, 0);

    // place and lean into the motion
    const wob = pose === 'stroke' ? Math.sin(time * 16) * 0.12 : 0;
    this.root.position.copy(this.pos);
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const fwdV = -(this.vel.x * -s + this.vel.z * -c), sideV = this.vel.x * c - this.vel.z * s;
    // lie along whatever it's over: the slope of a hill, or the curve of a pet's back
    this.lean.slerp(tq.setFromUnitVectors(UP, normal ?? UP), 1 - Math.exp(-dt * 12));
    this.root.quaternion.setFromAxisAngle(UP, yaw).premultiply(this.lean);
    this.wrist.rotation.set(C.pitch + Math.max(-0.4, Math.min(0.4, fwdV * 0.03)), 0, C.roll - Math.max(-0.5, Math.min(0.5, sideV * 0.04)) + wob, 'XYZ');
    this.wrist.position.x = wob * 0.6;
    this.root.updateMatrixWorld(true);
    this.unwrist.value.copy(this.wrist.matrixWorld).invert().multiply(this.root.matrixWorld);
    this.grip.copy(this.gripLocal).applyMatrix4(this.wrist.matrixWorld);
    this.palm.set(0, -0.27, -0.14).applyMatrix4(this.wrist.matrixWorld);
  }
}
