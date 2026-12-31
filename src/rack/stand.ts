import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial, CircleGeometry, Quaternion,
  OctahedronGeometry, Ray, SphereGeometry, TorusGeometry, Vector2, Vector3, Color, type PerspectiveCamera, type Scene,
} from 'three';
import { extendShader, worldMat } from '../render/materials';
import { Hand } from '../render/hand';
import { Particles, type ParticleKind } from '../render/particles';
import { PetView } from '../render/pets';
import { surfaceY, WATER_Y } from '../render/scale';
import { BALANCE } from '../sim/balance';
import { PET_STAGE_SCALE, mkPet, type Pet, type PetAct, type PetKind } from '../sim/pet';
import { emptyState } from '../sim/worldgen';
import { wrap, type State } from '../sim/world';
import { LEAD, movesOf, paceOf, startOf, type Move, type Take } from './moves';

export type Show = 'all' | 'skin' | 'bones';
/** The middle of its little flat world. */
const HOME = 64;
const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** The turntable's top: beaten earth with a measure drawn on it, one tile to a square. It runs along under the feet like a treadmill. */
function topMaterial(gone: Vector2): MeshStandardMaterial {
  return extendShader(worldMat(new MeshStandardMaterial({ color: '#a8916c', roughness: 0.96 })), 'rack', (sh) => {
    sh.uniforms.uGone = { value: gone };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = (modelMatrix * vec4(position, 1.0)).xz - vec2(modelMatrix[3].x, modelMatrix[3].z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vOn;
uniform vec2 uGone;
float rkHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rkNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rkHash(i), rkHash(i + vec2(1, 0)), f.x), mix(rkHash(i + vec2(0, 1)), rkHash(i + vec2(1, 1)), f.x), f.y); }
float rkLine(vec2 p, float w) { vec2 d = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), 1e-4); vec2 l = 1.0 - smoothstep(vec2(w), vec2(w + 1.2), d); return max(l.x, l.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 on = vOn + uGone;
float grain = rkNoise(on * 3.1) * 0.5 + rkNoise(on * 9.7) * 0.3 + rkNoise(on * 31.0) * 0.2;
diffuseColor.rgb *= 0.84 + 0.32 * grain;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.08, 0.04), rkLine(on * 4.0, 0.2) * 0.16);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.70, 0.52), rkLine(on, 1.0) * 0.6);`);
  });
}

/** One bone: a long thin crystal from joint to joint, a little fatter near the joint it turns about. */
function boneGeo(): BufferGeometry {
  const g = new OctahedronGeometry(1, 0), P = g.getAttribute('position');
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i);
    P.setXYZ(i, P.getX(i) * 0.075, y > 0.5 ? 1 : y < -0.5 ? 0 : 0.16, P.getZ(i) * 0.075);
  }
  g.computeVertexNormals();
  return g;
}

/** A villager's height of straw, tied at the neck, waist and wrists. */
function strawMan(scene: Scene): Group {
  const g = new Group(), straw = worldMat(new MeshLambertMaterial({ color: '#d9b866' })), rope = worldMat(new MeshLambertMaterial({ color: '#8a5f35' })), blue = worldMat(new MeshLambertMaterial({ color: '#4a74b8' }));
  const add = (geo: BufferGeometry, m: MeshLambertMaterial, x = 0, y = 0, z = 0) => {
    const o = new Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    return o;
  };
  const turned = (pts: number[][]) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), 20);
  for (const s of [-1, 1]) {
    add(turned([[0, 0], [0.036, 0.003], [0.03, 0.05], [0.026, 0.1], [0.034, 0.19]]), straw, s * 0.032, 0, 0);
    add(turned([[0, -0.125], [0.027, -0.12], [0.018, -0.09], [0.02, -0.03], [0.022, 0], [0, 0.012]]), straw, s * 0.055, 0.325, 0).rotation.z = s * 0.85;
    add(new TorusGeometry(0.02, 0.0045, 6, 16).rotateX(Math.PI / 2), rope, s * 0.03, 0.042, 0);
  }
  add(turned([[0, 0.16], [0.06, 0.165], [0.052, 0.21], [0.05, 0.26], [0.052, 0.31], [0.022, 0.345], [0.02, 0.36]]), blue);
  add(new SphereGeometry(0.055, 22, 16).scale(1, 1.08, 0.96), straw, 0, 0.405, 0);
  add(turned([[0.02, 0.45], [0.012, 0.47], [0.03, 0.5], [0, 0.49]]), straw);
  for (const [r, y] of [[0.027, 0.352], [0.054, 0.225]] as const) add(new TorusGeometry(r, 0.006, 6, 24).rotateX(Math.PI / 2), rope, 0, y, 0);
  for (const s of [-1, 1]) add(new SphereGeometry(0.0085, 10, 8), rope, s * 0.02, 0.413, 0.05);
  scene.add(g);
  return g;
}

/** A little plank door on its posts, for the hen to peck at. */
function plankDoor(on: Group, k: number): Group {
  const g = new Group(), woods = ['#8a5a30', '#7a4e2a', '#94683c', '#83552d'].map((c) => worldMat(new MeshLambertMaterial({ color: c }))), dark = worldMat(new MeshLambertMaterial({ color: '#5a3a20' }));
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: MeshLambertMaterial, tilt = 0) => {
    const o = new Mesh(new BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.rotation.z = tilt;
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  };
  for (let i = 0; i < 4; i++) box(0.092, 0.6 + (i % 2) * 0.02, 0.022, (i - 1.5) * 0.096, 0.32, 0, woods[i]!, (i - 1.5) * 0.004);
  for (const s of [-1, 1]) box(0.045, 0.74, 0.05, s * 0.222, 0.35, 0, dark);
  box(0.56, 0.05, 0.06, 0, 0.7, 0, dark, 0.02);
  for (const y of [0.17, 0.5]) box(0.37, 0.045, 0.014, 0, y, 0.018, dark);
  g.scale.setScalar(k);
  g.position.z = 0.5 * k;
  on.add(g);
  return g;
}

const UP = new Vector3(0, 1, 0), a = new Vector3(), b = new Vector3(), s3 = new Vector3(), q4 = new Quaternion(), m4 = new Matrix4();

/** How wide a stand is for each age: a monkey's has room for its tail. */
export const radiusOf = (stage: number, kind: PetKind): number => (kind === 'monkey' ? 0.88 : 0.62) * PET_STAGE_SCALE[stage]! + 0.1;

/** One creature on a turntable, in a little flat world of its own, played by the same code that plays it in the game. */
export class Stand {
  readonly view: PetView;
  readonly radius: number;
  /** How high its head is above the stand, and where the stand's top is. */
  tall: number;
  readonly y: number;
  dressed = false;
  private S: State;
  private P: Pet;
  private act: PetAct | null = null;
  private move: Move | null = null;
  private t = 0;
  private from = 0;
  private group = new Group();
  private gone = new Vector2();
  private sand: Mesh;
  private pool = new Group();
  private hand: Hand | null = null;
  private bones: { rods: InstancedMesh; balls: InstancedMesh; of: { name: string; to: string | null }[] } | null = null;
  private look: Show = 'all';
  private put = new Vector3();
  private bits: Particles;
  private dummy: Group | null = null;
  private door: Group | null = null;
  private flung = new Vector3();

  constructor(private scene: Scene, readonly kind: PetKind, readonly stage: number, layers: number, private x: number, private z: number) {
    const k = PET_STAGE_SCALE[stage]!;
    this.S = emptyState(1);
    this.S.h.fill(1);
    this.P = this.S.pet = mkPet(kind, kind, HOME, HOME);
    this.P.xp = [0, BALANCE.petYoung, BALANCE.petGrand][stage]!;
    this.y = surfaceY(this.S, HOME, HOME);
    this.tall = 0.95 * k;
    this.radius = radiusOf(stage, kind);
    this.view = new PetView(scene, layers);
    this.bits = new Particles(scene, 200);
    // what falls from its hands is told in its own world, like everything else about it
    const off = (p: Vector3) => a.copy(p).sub(b.set(this.P.x - this.x, this.move?.wet ? WATER_Y - this.y : 0, this.P.y - this.z));
    this.view.onSpill = (what, p, n) => this.bits.emit(what, wrap(off(p).x), a.y, wrap(a.z), n);
    this.view.onStep = (x, y, z, st, wet) => {
      if (wet || st) this.bits.emit(wet ? 'splash' : 'puff', wrap(off(b.set(x, y + 0.03, z).clone()).x), a.y, wrap(a.z), wet ? 3 : st);
    };

    // the turntable: a hoop of timber round beaten earth, bound with rope
    const R = this.radius, h = 0.12 + 0.05 * k, wood = worldMat(new MeshLambertMaterial({ color: '#6d4a2e' })), rope = worldMat(new MeshLambertMaterial({ color: '#c9a86c' }));
    const hoop = new Mesh(new LatheGeometry([[0, -h - 0.02], [R + 0.03, -h - 0.02], [R + 0.075, -h], [R + 0.075, 0], [R + 0.05, 0.018], [R, 0.018], [R - 0.03, 0]].map(([x0, y0]) => new Vector2(x0, y0)), 96), wood);
    const band = new Mesh(new TorusGeometry(R + 0.078, 0.014, 8, 96).rotateX(Math.PI / 2), rope), band2 = band.clone();
    band.position.y = -h * 0.4;
    band2.position.y = -h * 0.55;
    this.sand = new Mesh(new CircleGeometry(R, 96).rotateX(-Math.PI / 2), topMaterial(this.gone));
    // out of its depth: the same hoop, full of water
    const deep = 0.62 * k, wall = new Mesh(new CylinderGeometry(R - 0.02, R - 0.1, deep, 72, 1, true).translate(0, -deep / 2, 0), worldMat(new MeshLambertMaterial({ color: '#3f5f63', side: DoubleSide })));
    const bed = new Mesh(new CircleGeometry(R, 72).rotateX(-Math.PI / 2).translate(0, -deep, 0), topMaterial(this.gone)), water = new Mesh(new CircleGeometry(R - 0.02, 72).rotateX(-Math.PI / 2), worldMat(new MeshStandardMaterial({ color: '#3c93a6', roughness: 0.12, transparent: true, opacity: 0.55, depthWrite: false })));
    this.pool.add(wall, bed, water);
    this.pool.visible = false;
    for (const m of [hoop, band, band2, this.sand, bed]) m.receiveShadow = true;
    hoop.castShadow = true;
    this.group.add(hoop, band, band2, this.sand, this.pool);
    this.group.position.set(x, this.y, z);
    scene.add(this.group);
  }

  get ready(): boolean {
    return this.view.ready(this.kind, this.stage);
  }

  does(m: Move): boolean {
    return movesOf(this.kind, this.stage).includes(m);
  }

  /** The creature has arrived: measure it, and build its skeleton to look at. */
  dress(shared: boolean): void {
    const c = this.view.creature!, of: { name: string; to: string | null }[] = [];
    if (shared) c.shareStage();
    this.tall = c.rig.top * PET_STAGE_SCALE[this.stage]!;
    const kids = new Map<number, number[]>();
    c.rig.bones.forEach(([, p], i) => kids.set(p, [...(kids.get(p) ?? []), i]));
    c.rig.bones.forEach(([name], i) => {
      const mine = (kids.get(i) ?? []).map((j) => c.rig.bones[j]![0]).filter((n) => !/^(brow|grin|cheek|lid|lip)/.test(n));
      if (/^(brow|grin|cheek|lid|lip)/.test(name)) return;
      if (mine.length) for (const to of mine) of.push({ name, to });
      else of.push({ name, to: null });
    });
    const mat = worldMat(new MeshLambertMaterial({ color: '#ffffff', emissive: '#30343c' })), rods = new InstancedMesh(boneGeo(), mat, of.length), balls = new InstancedMesh(new SphereGeometry(0.0135, 14, 10), mat, of.length);
    of.forEach(({ name }, i) => {
      const col = new Color(/L$/.test(name) ? '#5aa2e6' : /R$/.test(name) ? '#eea044' : '#f1ead8');
      rods.setColorAt(i, col);
      balls.setColorAt(i, col);
    });
    for (const m of [rods, balls]) {
      m.frustumCulled = m.visible = false;
      this.scene.add(m);
    }
    this.bones = { rods, balls, of };
    this.dressed = true;
  }

  show(look: Show): void {
    this.look = look;
    this.view.creature?.show(look === 'bones' ? 'ghost' : look);
    if (this.bones) this.bones.rods.visible = this.bones.balls.visible = look === 'bones';
  }

  /** Its habits decide its nature: make them those of a creature this kind (−1 to 1). */
  feel(nature: number): void {
    for (const h of ['help', 'plant', 'dance'] as const) this.P.w[h] = 1 + Math.max(0, nature) * 1.6;
    this.P.w.mischief = 1 + Math.max(0, -nature) * 1.6;
  }

  begin(m: Move): void {
    this.move = this.does(m) ? m : null;
    this.t = 0;
    this.act = null;
    this.from = startOf(m, this.kind, this.stage);
    this.S.h.fill(this.move?.wet ? 0 : 1);
    this.P.need = { food: 100, fun: 100, energy: this.move?.tired ? 0 : 100 };
    this.P.carry = null;
    this.flung.set(0, 0, 0);
    this.bits.clear();
    this.pool.visible = !!this.move?.wet;
    this.sand.visible = !this.pool.visible;
    this.view.restart();
    this.hand?.update(0, 0, null, 0, 'open');
    this.take(0);
  }

  private now(t: number): Take {
    const m = this.move, u = t - LEAD;
    if (!m?.at) return {};
    const on = u >= 0 && u < m.secs, w = m.at(u, paceOf(this.kind, this.stage), PET_STAGE_SCALE[this.stage]!, this.stage);
    return on ? w : { path: w.path };
  }

  private take(dt: number): Take {
    const w = this.now(this.t), P = this.P, [x, z, turn, walks] = w.path ?? [0, 0, 0, false];
    P.x = P.px = HOME + x;
    P.y = P.py = HOME + z;
    P.face = Math.PI / 2 - turn;
    P.mv = walks;
    this.act = w.act ? (this.act?.id === w.act && this.act.step === w.step ? this.act : { id: w.act, step: w.step, ph: 'do', tx: P.x, ty: P.y, t: 9, go: 0, tile: [HOME, HOME] }) : null;
    P.carry = w.carry ? 1 : null;
    P.act = this.act;
    const T = this.view.touch;
    // it feels a touch as in the game: joy grows while the hand is on it, a slap is felt at once, and both fade
    T.joy = dt ? T.joy + ((w.joy ? 1 : 0) - T.joy) * (1 - Math.exp(-dt * (w.joy ? 5 : 1.6))) : 0;
    T.hurt = w.hurt && this.t - dt - LEAD <= 0.05 ? 1 : dt ? T.hurt * Math.exp(-dt * 1.5) : 0;
    this.gone.set(x, z);
    return w;
  }

  /** Everything `dt` seconds on. */
  step(dt: number, eye: { dist: number; yaw: number }, cam: PerspectiveCamera, day: number): void {
    this.t += dt;
    const w = this.take(dt), time = this.from + this.t, V = this.view, G = V.group.position;
    // the hand is where it was seen last, told in the creature's own world
    if (V.touch.hand) V.touch.hand.add(this.put);
    V.update(this.S, this.P.x, this.P.y, time, 1, eye.dist, day, cam.position);
    // and back from its own world to the stand
    this.put.set(this.P.x - this.x, this.move?.wet ? WATER_Y - this.y : 0, this.P.y - this.z);
    G.sub(this.put);
    V.group.updateMatrixWorld(true);
    for (const p of [V.headAt, V.handAt, V.neckAt]) p.sub(this.put);
    V.bubbleAt(this.put);
    if (V.creature) this.touchIt(w, dt, time, eye);
    if (this.move?.dummy && V.creature) this.throwIt(dt);
    if (this.door) this.door.visible = this.move?.id === 'peck' && this.kind === 'chicken';
    else if (this.move?.id === 'peck' && this.kind === 'chicken') this.door = plankDoor(this.group, PET_STAGE_SCALE[this.stage]!);
    this.glitter(w, dt);
    this.bits.update(dt, 0, 0, day);
  }

  /** The little signs that rise from it in the game: notes, hearts, sleepy z's and the sparkle of a miracle. */
  private glitter(w: Take, dt: number): void {
    const u = this.t - LEAD, at = (x: number) => u - dt < x && u >= x, k = PET_STAGE_SCALE[this.stage]!, y = this.y + this.tall, every = (rate: number) => Math.random() < dt * rate;
    const emit = (what: ParticleKind, n = 1, up = 0) => this.bits.emit(what, wrap(this.x + (what === 'note' ? (Math.random() - 0.5) * k : 0)), y + up, wrap(this.z), n);
    if (w.act === 'dance' && every(3)) emit('note');
    if (w.act === 'play' && every(2)) emit('heart');
    if (w.act === 'sleep' && !w.step && u > 1.4 && every(0.8)) emit('zzz', 1, -this.tall * 0.62);
    if (w.act === 'trick' && at(1.45)) emit('spark', 14, 0.12 * k);
    if (w.joy && every(1.6)) emit('heart');
    if (w.act === 'help' && this.kind !== 'chicken' && at(this.move!.secs - 0.3)) emit('spark', 6);
  }

  /** The straw man: waiting, in its fist, and away. */
  private throwIt(dt: number): void {
    const D = (this.dummy ??= strawMan(this.scene)), u = this.t - LEAD, k = PET_STAGE_SCALE[this.stage]!, V = this.view, L = V.creature!.rest.hips!.y;
    D.visible = u < 2.5 + 1.1;
    D.scale.setScalar(Math.min(1, Math.max(0.001, (2.5 + 1.1 - u) * 5)));
    if (u < 0.75) {
      D.position.set(this.x - 0.07 * k, this.y, this.z + (L + 0.12) * k);
      // it sees what's coming
      D.rotation.set(0, Math.PI, u > 0.2 ? Math.sin(this.t * 40) * 0.05 : 0);
    } else if (u < 2.5) {
      D.quaternion.copy(V.held);
      D.position.copy(a.set(0, -V.grasp, 0).applyQuaternion(V.held).add(V.handAt));
      this.flung.set(0, 4, 5);
    } else if (dt) {
      this.flung.y -= 14 * dt;
      D.position.addScaledVector(this.flung, dt);
      D.rotateX(dt * 9);
    }
  }

  /** The god hand over it: laid on the crown of its head, swung at it, or going round for it to watch. */
  private touchIt(w: Take, dt: number, time: number, eye: { yaw: number }): void {
    const V = this.view, k = PET_STAGE_SCALE[this.stage]!, m = this.move, u = this.t - LEAD, does = m?.at?.(0, 1, 1, this.stage).hand;
    if (!does) {
      V.touch.hand = null;
      return;
    }
    this.hand ??= new Hand(this.scene);
    const size = 0.5 + k * 0.27, far = 1 - smooth(-0.55, 0.05, u) + smooth(m!.secs - 0.1, m!.secs + 0.8, u), head = V.headAt, right = a.set(Math.cos(eye.yaw), 0, -Math.sin(eye.yaw)), at = b;
    let normal: Vector3 | null = null;
    if (does === 'watch') {
      const c = u * 1.25;
      // wide of it and over it, so that it never hides what it is there to show
      at.set(this.x + Math.sin(c) * 0.72 * k, this.y + this.tall * (1.0 - 0.2 * Math.cos(c * 2)), this.z + 0.3 * k);
      at.y += far * 0.6 * k;
    } else {
      const ray = new Ray(new Vector3(head.x + Math.sin(eye.yaw) * 2 * k, head.y + 1.2 * k, head.z + Math.cos(eye.yaw) * 2 * k)), on = (ray.lookAt(head), V.hit(ray, 0.1));
      const skull = on?.head ?? { at: head, r: 0.15 * k };
      normal = s3.set(Math.sin(eye.yaw) * 0.25, 1, Math.cos(eye.yaw) * 0.25).normalize().clone();
      at.copy(skull.at).addScaledVector(normal, skull.r * (this.kind === 'sheep' && this.stage === 2 ? 0.86 : 1.12));
      if (does === 'stroke') at.addScaledVector(right, Math.sin(u * 4.2) * 0.1 * k).addScaledVector(normal, 0.05 * size);
      else {
        const v = Math.max(0, Math.min(1, u / 0.45 + 0.5));
        at.addScaledVector(right, Math.cos((1 - v) * Math.PI) * 0.9 * size);
        at.y += 0.12 + Math.abs(Math.cos(v * Math.PI)) * 0.25;
      }
      at.y += far * 0.9 * k;
      at.addScaledVector(right, far * 0.5 * k);
    }
    const gone = u < -0.6 || u > m!.secs + 0.75;
    this.hand.update(dt, time, gone ? null : at, eye.yaw + (does === 'slap' ? 0.7 : 0), does === 'slap' && u < 0.7 ? 'slap' : does === 'stroke' && w.joy ? 'stroke' : 'open', size, normal, does === 'stroke');
    V.touch.hand = gone ? null : at.clone();
  }

  /** Before drawing: lay the bones where the joints are. */
  place(_cam: PerspectiveCamera): void {
    const B = this.bones, c = this.view.creature;
    if (!B || !c || this.look !== 'bones') return;
    const k = PET_STAGE_SCALE[this.stage]!;
    B.of.forEach(({ name, to }, i) => {
      a.setFromMatrixPosition(c.bone[name]!.matrixWorld);
      B.balls.setMatrixAt(i, m4.compose(a, q4.identity(), s3.setScalar(k * (/^(fing|tips|thumb|toes|jaw|ear|tail)/.test(name) ? 0.55 : 1))));
      const len = to ? b.setFromMatrixPosition(c.bone[to]!.matrixWorld).sub(a).length() : 0;
      if (len > 1e-3) q4.setFromUnitVectors(UP, b.divideScalar(len));
      B.rods.setMatrixAt(i, m4.compose(a, q4, s3.set(Math.min(len, 0.28 * k), len, Math.min(len, 0.28 * k))));
    });
    B.rods.instanceMatrix.needsUpdate = B.balls.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.view.dispose();
    this.hand?.root.removeFromParent();
    this.dummy?.removeFromParent();
    this.bits.dispose();
    this.group.removeFromParent();
    this.group.traverse((o) => (o as Mesh).geometry?.dispose());
    for (const m of this.bones ? [this.bones.rods, this.bones.balls] : []) {
      m.removeFromParent();
      m.dispose();
    }
  }
}
