import {
  BufferAttribute, CanvasTexture, CatmullRomCurve3, Group, IcosahedronGeometry, Mesh, Quaternion, SRGBColorSpace, Sphere, Sprite, SpriteMaterial,
  TubeGeometry, Vector3, type Bone, type Object3D, type Ray, type Scene,
  type Material,
} from 'three';
import { alignment, lesson, lessonLeft, petHolds, petStage, type Pet, type PetKind } from '../sim/pet';
import { petSize } from '../sim/raise';
import { isWater } from '../sim/terrain';
import { wd, wrap, type State } from '../sim/world';
import { bendDrop } from './bend';
import { Creature, creatureUniforms } from './creature';
import { Animator, playOf } from './creature-anim';
import type { TreeLook } from './flora';
import { ropeMaterial } from './leash';
import { castsShadow } from './materials';
import { PetProps, type Spill } from './pet-props';
import { WATER_Y, surfaceY } from './scale';

const UP = new Vector3(0, 1, 0), v1 = new Vector3(), v2 = new Vector3(), q4 = new Quaternion(), q5 = new Quaternion();

/** The little paintings in the pet's thought bubble, in a box from −1 to 1. */
const THOUGHTS: Record<string, (x: CanvasRenderingContext2D) => void> = {
  // a rosy apple
  eat: (x) => {
    blot(x, '#d8503c', [[-0.28, 0.14, 0.52], [0.28, 0.14, 0.52], [0, 0.3, 0.55]]);
    blot(x, '#f0937a', [[-0.34, -0.06, 0.15]]);
    stroke(x, '#6b4630', 0.13, [[0, -0.3], [0.04, -0.62], [0.16, -0.8]]);
    leaf(x, '#6aa852', 0.12, -0.55, 0.5, -0.5);
  },
  sleep: (x) => {
    for (const [cx, cy, r] of [[-0.5, 0.55, 0.26], [0.3, -0.22, 0.48]] as const) stroke(x, '#4f6fa8', r * 0.42, [[cx - r, cy - r], [cx + r, cy - r], [cx - r, cy + r], [cx + r, cy + r]]);
  },
  // a stitched ball
  play: (x) => {
    blot(x, '#4f8fd1', [[0, 0, 0.8]]);
    x.save();
    x.beginPath();
    x.arc(0, 0, 0.8, 0, 7);
    x.clip();
    stroke(x, '#f6c84c', 0.36, [[-0.9, 0.42], [0, 0.12], [0.9, 0.42]]);
    blot(x, '#ffffff66', [[-0.3, -0.38, 0.2]]);
    x.restore();
  },
  // a helping star
  help: (x) => star(x, '#f2b632', 5, 0.92, 0.45),
  // a sapling
  plant: (x) => {
    stroke(x, '#7a4b2a', 0.16, [[0, 0.85], [0, 0.1]]);
    leaf(x, '#5c9c48', 0, 0.3, 0.8, -0.45);
    leaf(x, '#76b659', 0, 0.12, -0.8, -0.7);
  },
  dance: (x) => {
    stroke(x, '#4a3226', 0.15, [[-0.36, 0.5], [-0.36, -0.62], [0.55, -0.8], [0.55, 0.32]]);
    blot(x, '#4a3226', [[-0.56, 0.54, 0.26], [0.35, 0.36, 0.26]]);
  },
  mischief: (x) => {
    stroke(x, '#d9533c', 0.34, [[0.04, -0.72], [0, 0.18]]);
    blot(x, '#d9533c', [[0, 0.7, 0.21]]);
  },
  love: (x) => {
    x.fillStyle = '#ee6f96';
    x.beginPath();
    x.moveTo(0, 0.85);
    x.bezierCurveTo(-1.5, -0.2, -0.62, -1.15, 0, -0.42);
    x.bezierCurveTo(0.62, -1.15, 1.5, -0.2, 0, 0.85);
    x.fill();
    blot(x, '#ffc2d2', [[-0.42, -0.32, 0.14]]);
  },
  // a sparkle of magic
  trick: (x) => {
    star(x, '#a86fd6', 4, 0.95, 0.26);
    blot(x, '#e9d2fa', [[0, 0, 0.17]]);
  },
};

function blot(x: CanvasRenderingContext2D, col: string, at: number[][]): void {
  x.fillStyle = col;
  for (const [cx, cy, r] of at) {
    x.beginPath();
    x.arc(cx!, cy!, r!, 0, 7);
    x.fill();
  }
}

function stroke(x: CanvasRenderingContext2D, col: string, w: number, at: number[][]): void {
  x.strokeStyle = col;
  x.lineWidth = w;
  x.lineCap = x.lineJoin = 'round';
  x.beginPath();
  for (const [px, py] of at) x.lineTo(px!, py!);
  x.stroke();
}

function leaf(x: CanvasRenderingContext2D, col: string, ax: number, ay: number, bx: number, by: number): void {
  const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = (by - ay) * 0.42, ny = (ax - bx) * 0.42;
  x.fillStyle = col;
  x.beginPath();
  x.moveTo(ax, ay);
  x.quadraticCurveTo(mx + nx, my + ny, bx, by);
  x.quadraticCurveTo(mx - nx, my - ny, ax, ay);
  x.fill();
}

function star(x: CanvasRenderingContext2D, col: string, points: number, R: number, r: number): void {
  x.fillStyle = x.strokeStyle = col;
  x.lineWidth = 0.12;
  x.lineJoin = 'round';
  x.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / points) * Math.PI - Math.PI / 2, d = i % 2 ? r : R;
    x.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  x.closePath();
  x.fill();
  x.stroke();
}

/** A soft thought cloud with a painting in it, and two puffs trailing down to the pet. */
/** Steps the rim of a deed's disc runs down in. */
const RIM = 20;
/** How solid the disc of a deed is: it says its piece without hiding what is behind it (the user: "2d sprites for that work well, less opacity"). */
const FAINT = 0.7;
function bubbleTexture(key: string, left = 0): CanvasTexture {
  const S = 256, c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = S;
  x.scale(S / 2, S / 2);
  x.translate(1, 1);
  if (left > 0) {
    // what it has just done, on a disc whose gold rim runs down while it can still be taught
    blot(x, '#6b4a3a', [[0, 0, 0.92]]);
    blot(x, '#d9c8a8', [[0, 0, 0.87]]);
    x.lineWidth = 0.17;
    x.strokeStyle = '#f0a92c';
    x.beginPath();
    x.arc(0, 0, 0.785, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, left));
    x.stroke();
    blot(x, '#fffaf0', [[0, 0, 0.7]]);
    x.scale(0.46, 0.46);
    THOUGHTS[key]!(x);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  }
  const puffs = [[-0.42, -0.2, 0.42], [0.02, -0.38, 0.46], [0.46, -0.22, 0.42], [0.34, 0.12, 0.4], [-0.28, 0.14, 0.42], [0.02, -0.1, 0.5], [-0.55, 0.66, 0.13], [-0.74, 0.86, 0.075]];
  blot(x, '#6b4a3a', puffs.map(([a, b, r]) => [a!, b!, r! + 0.045]));
  blot(x, '#fffaf0', puffs);
  x.translate(0.02, -0.12);
  x.scale(0.42, 0.42);
  THOUGHTS[key]!(x);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** What the hand is doing to the pet, for it to feel. */
export interface Touch {
  joy: number;
  hurt: number;
  /** World position of the hand (undrawn bend), for the pet to watch, or null. */
  hand: Vector3 | null;
}

/**
 * The god pet in 3D: a sculpted creature (creature.ts) brought to life by its animator
 * (creature-anim.ts), its coat coloured by its nature, and a thought bubble with what it wants.
 */
export class PetView {
  readonly group = new Group();
  readonly touch: Touch = { joy: 0, hurt: 0, hand: null };
  private bubble: Sprite;
  private bubbleTex: Record<string, CanvasTexture> = {};
  creature: Creature | null = null;
  private anim: Animator | null = null;
  /** A foot has come down here (torus x/z): dust, sound. */
  onStep: ((x: number, y: number, z: number, stage: number, wet: boolean) => void) | null = null;
  /** Words are showing over its head: no bubble as well. */
  quiet = false;
  /** Stand still, for portraits. */
  calm = false;
  private want = '';
  private have = '';
  private face = 0;
  private faceV = 0;
  private way = 0;
  private speed = 0;
  private at = new Vector3();
  private actKey: unknown = null;
  private actT = 0;
  private seen = false;
  private drag = new Vector3();
  private lastTime = 0;
  /** World position of the pet's middle (for hand picking), how wide it is, and where its head is. */
  /** The buildings within `reach` of a place: how far off each is, and how wide. */
  walls: ((x: number, z: number, reach: number) => { x: number; z: number; r: number }[]) | null = null;
  centre = { x: 0, y: 0, z: 0, r: 0.4, visible: false };
  readonly headAt = new Vector3();
  /** The middle of its right hand's grip, and how somebody held in it hangs. */
  readonly handAt = new Vector3();
  readonly held = new Quaternion();
  /** How far up somebody it takes hold: round the middle, or by the legs in an old ape's great fist, or there'd be nothing of them to see. */
  get grasp(): number {
    return this.have === 'monkey2' ? 0.12 : 0.26;
  }
  private handV = new Vector3();
  private handWas = new Vector3();
  /** Who is in that hand (a villager's id). */
  holds: number | null = null;
  /** What it eats, plants, carries and lays. */
  readonly props: PetProps;
  /** Just which tree stands on a tile of the sim's map (none on the test rack). */
  treeOn: ((x: number, y: number) => TreeLook) | null = null;
  /** The front of its neck, where the leash ties on. */
  readonly neckAt = new Vector3();

  /** `layers`: how many shells of fur (0 = none, for weak graphics cards). */
  constructor(scene: Scene, private layers = 14) {
    // (with a picture from the start, or its shader is built the first time it thinks of something)
    this.bubble = new Sprite(new SpriteMaterial({ map: (this.bubbleTex.eat0 = bubbleTexture('eat')), transparent: true, fog: false, depthTest: false }));
    this.bubble.renderOrder = 5;
    this.group.visible = false;
    this.props = new PetProps(this.group);
    scene.add(this.group, this.bubble);
    this.bubble.frustumCulled = false;
  }

  /** Settles once the creature last asked for is here. */
  loaded: Promise<void> = Promise.resolve();
  /** Gets a new creature's shaders built before it's shown, so that growing up doesn't hold the game up. */
  prepare: ((o: Object3D) => Promise<unknown>) | null = null;

  /** Fetch the look for this species and age; the old one stays until the new one is ready. */
  private build(kind: PetKind, stage: number): void {
    const key = kind + stage;
    if (key === this.want) return;
    this.want = key;
    this.loaded = Creature.load(kind, stage, this.layers).then(async (c) => {
      if (c) await this.prepare?.(c.root);
      if (!c || this.want !== key) return c?.dispose();
      const old = this.creature;
      this.creature = c;
      this.have = key;
      this.anim = new Animator(c, kind, stage);
      this.felt = null;
      this.group.add(c.root);
      old?.dispose();
    }).catch((e) => console.warn('The pet could not be loaded', e));
  }

  /** Round lumps of its body for the hand to feel: a bone, a middle in the bone's space, a radius (model units). */
  private lumps: { b: Bone; at: Vector3; r: number; head: boolean; trunk: boolean }[] = [];
  /** A loop of rope round its neck while it's on the leash, and how far out it lies all the way round. */
  private noose: { mesh: Mesh; out: number[]; mid: Vector3; turn: Quaternion } | null = null;
  leashed = false;
  private hemp: Material | null = null;

  /** How fat and how strong it looks: a moment behind what it is. */
  private body = { fat: 0, brawn: 0 };
  /** How fat and how strong it was when its lumps were last measured. */
  private felt: [number, number] | null = null;
  /** Its body follows how it is fed and worked, a hair's breadth at a time; the hand and the rope feel for it again when it has changed enough. */
  private shape(c: Creature, fat: number, brawn: number): void {
    if (c.clay.off(fat, brawn) > (this.felt ? 0.025 : 0)) c.shape(fat, brawn);
    if (this.felt && Math.max(Math.abs(fat - this.felt[0]), Math.abs(brawn - this.felt[1])) < 0.2) return;
    this.felt = [fat, brawn];
    this.feel(c);
  }

  /** Measure the lumps from the skin: what each bone mostly moves. */
  private feel(c: Creature): void {
    const by = new Map<number, Vector3[]>(), g = c.skin.geometry, P = g.getAttribute('position'), I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight');
    for (let i = 0; i < P.count; i += 3) {
      let k = 0;
      for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j;
      const b = I.getComponent(i, k);
      if (!by.has(b)) by.set(b, []);
      by.get(b)!.push(new Vector3().fromBufferAttribute(P, i));
    }
    this.lumps = [];
    for (const [i, pts] of by) {
      const [name] = c.rig.bones[i]!;
      if (pts.length < 20) continue;
      const mid = pts.reduce((a, p) => a.add(p), new Vector3()).multiplyScalar(1 / pts.length), ds = pts.map((p) => p.distanceTo(mid)).sort((a, b) => a - b);
      this.lumps.push({ b: c.bone[name]!, at: mid.clone().sub(c.rest[name]!), r: ds[Math.floor(ds.length * 0.7)]! + (c.rig.plume ? 0.01 : c.rig.coat * 0.45), head: /^(head|jaw|ear)/.test(name), trunk: /^(hips|spine|chest|neck|head)/.test(name) });
    }
    this.tieNeck(c);
  }

  /** Lay the loop snugly round the neck: outside the skin and most of the coat, all the way round. */
  private tieNeck(c: Creature): void {
    this.noose?.mesh.removeFromParent();
    this.noose?.mesh.traverse((o) => (o as Mesh).geometry?.dispose());
    const neck = c.rest.neck!, up = c.rest.head!.clone().sub(neck), long = up.length(), turn = new Quaternion().setFromUnitVectors(UP, up.normalize()), back = turn.clone().invert();
    const mid = up.clone().multiplyScalar(long * 0.3), P = c.skin.geometry.getAttribute('position'), p = new Vector3(), N = 24, near = Array.from({ length: N }, () => [] as number[]);
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).sub(neck).sub(mid).applyQuaternion(back);
      const r = Math.hypot(p.x, p.z);
      if (Math.abs(p.y) > long * 0.16 || r > long * 2.2) continue;
      const k = Math.floor(((Math.atan2(p.z, p.x) / (Math.PI * 2) + 1) % 1) * N);
      near[k]!.push(r);
    }
    // the neck itself, not the shoulders or the jaw that come close to it
    const at0 = (a: number[], u: number) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * u)] ?? 0, lean = near.map((a) => at0(a, 0.3)), mean = at0(lean.filter((r) => r > 0), 0.4);
    let ring = lean.map((r) => Math.min(Math.max(r, mean * 0.8), mean * 1.25));
    for (let n = 0; n < 3; n++) ring = ring.map((r, i) => Math.max(r, (ring[(i + 1) % N]! + r + ring[(i + N - 1) % N]!) / 3));
    ring = ring.map((r) => r + (c.rig.plume ? 0.006 : c.rig.coat * 0.45));
    const at = ring.map((r, i) => {
      const a = ((i + 0.5) / N) * Math.PI * 2;
      return new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r).applyQuaternion(turn).add(mid);
    });
    const thick = 0.011, tube = new TubeGeometry(new CatmullRomCurve3(at, true), 72, thick, 7, true), knot = new IcosahedronGeometry(thick * 1.9, 2);
    const mesh = new Mesh(tube, (this.hemp ??= ropeMaterial()));
    const uv = tube.getAttribute('uv'), along = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) along.set([uv.getX(i) * mean * 6.3 / thick, uv.getY(i)], i * 2);
    tube.setAttribute('along', new BufferAttribute(along, 2));
    knot.setAttribute('along', new BufferAttribute(new Float32Array(knot.getAttribute('position').count * 2), 2));
    mesh.frustumCulled = false;
    castsShadow(mesh);
    mesh.receiveShadow = true;
    const tie = new Mesh(knot, mesh.material);
    tie.frustumCulled = false;
    mesh.add(tie);
    c.bone.neck!.add(mesh);
    mesh.visible = false;
    this.noose = { mesh, out: ring, mid, turn };
  }

  /** Turn the knot to face `to` (world) and say where it is: the leash ties on there. */
  tie(to: Vector3): Vector3 {
    const K = this.noose, neck = this.creature?.bone.neck;
    if (!K || !neck) return this.neckAt;
    const p = neck.worldToLocal(this.neckAt.copy(to)).sub(K.mid).applyQuaternion(K.turn.clone().invert()), a = Math.atan2(p.z, p.x), N = K.out.length, u = ((a / (Math.PI * 2) + 1) % 1) * N - 0.5;
    const i = Math.floor(u), f = u - i, r = K.out[(i + N) % N]! * (1 - f) + K.out[(i + 1) % N]! * f + 0.008;
    p.set(Math.cos(a) * r, -0.004, Math.sin(a) * r).applyQuaternion(K.turn).add(K.mid);
    K.mesh.children[0]!.position.copy(p);
    return neck.localToWorld(this.neckAt.copy(p));
  }

  /** Its trunk as balls (world, unbent), for the rope to lie against. */
  trunk(): { at: Vector3; r: number }[] {
    const k = this.group.scale.x;
    return this.lumps.filter((l) => l.trunk).map((l) => ({ at: l.at.clone().applyMatrix4(l.b.matrixWorld), r: l.r * k }));
  }

  /** Where a ray from the eye (in the bent, drawn world) meets the pet: the point, which way its skin faces there, and for the head its middle and size. */
  hit(ray: Ray, pad = 0): { p: Vector3; n: Vector3; head?: { at: Vector3; r: number } } | null {
    if (!this.centre.visible || !this.creature) return null;
    const k = this.group.scale.x, drop = bendDrop(this.group.position.x, this.group.position.z), at = new Vector3(), p = new Vector3(), s = new Sphere();
    let best: { p: Vector3; n: Vector3; head?: { at: Vector3; r: number } } | null = null, bd = Infinity;
    for (const l of this.lumps) {
      at.copy(l.at).applyMatrix4(l.b.matrixWorld);
      at.y -= drop;
      if (!ray.intersectSphere(s.set(at, l.r * k + pad), p)) continue;
      const d = p.distanceToSquared(ray.origin);
      if (d < bd) {
        bd = d;
        best = { p: p.clone().sub(at).setLength(l.r * k).add(at), n: p.clone().sub(at).normalize(), head: l.head ? this.skull() : undefined };
      }
    }
    if (best) best.p.y += drop;
    return best;
  }

  /** The middle of the head, and how big it is. */
  private skull(): { at: Vector3; r: number } | undefined {
    const c = this.creature, l = this.lumps.find((o) => o.b === c?.bone.head);
    return l && { at: l.at.clone().applyMatrix4(l.b.matrixWorld), r: l.r * this.group.scale.x };
  }

  /** Is the creature for this pet on stage yet? */
  ready(kind: PetKind, stage: number): boolean {
    return this.have === kind + stage;
  }

  /** Forget how it was moving, and begin again from standing (the test rack winds back). */
  restart(): void {
    this.seen = false;
    this.speed = this.way = this.faceV = this.actT = 0;
    this.actKey = null;
    this.drag.set(0, 0, 0);
    this.props.clear();
    if (this.creature) this.anim = new Animator(this.creature, this.have.slice(0, -1) as PetKind, +this.have.slice(-1));
  }

  /** Move the thought bubble along with a creature shown somewhere other than where it stands (the test rack). */
  bubbleAt(off: Vector3): void {
    this.bubble.position.sub(off);
  }

  /** Crumbs, clods and leaves that fall from what it handles. */
  set onSpill(f: Spill) {
    this.props.onSpill = f;
  }

  dispose(): void {
    this.want = '';
    this.creature?.dispose();
    this.group.removeFromParent();
    this.bubble.removeFromParent();
  }

  /** The view has passed the planet's seam: everything laid out round it moves over with it. */
  shift(dx: number, dz: number): void {
    this.centre.x += dx;
    this.centre.z += dz;
    this.headAt.x += dx;
    this.headAt.z += dz;
    this.group.position.x += dx;
    this.group.position.z += dz;
    this.group.updateMatrixWorld(true);
  }

  update(S: State, fx: number, fz: number, time: number, alpha: number, camDist = 10, day = 1, eye = this.headAt): void {
    const P: Pet | null = S.pet, dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.group.visible = this.bubble.visible = this.centre.visible = !!P;
    if (!P) {
      this.seen = false;
      this.holds = null;
      return;
    }
    const st = petStage(P), A = P.act;
    this.build(P.kind, st);
    // (until the looks of its next age are here it keeps the size of this one, or it would shrink just as it has grown)
    const sc = petSize(P, this.have === P.kind + (st - 1) ? st - 1 : st);
    const x = P.px + wd(P.px, P.x) * alpha, z = P.py + wd(P.py, P.y) * alpha;
    const wx = fx + wd(fx, x), wz = fz + wd(fz, z), wet = isWater(S, Math.floor(x), Math.floor(z));
    const top = (this.creature?.rig.top ?? 0.95) * sc, y = wet ? WATER_Y - top * 0.42 : surfaceY(S, x, z);
    const doing = A && A.ph === 'do' ? A.id : null, sleep = doing === 'sleep' && !A!.step;

    // it turns as a heavy body does, and its speed is what it really covers
    const jump = !this.seen || Math.hypot(wd(this.at.x, x), wd(this.at.z, z)) > 3;
    const moved = jump ? 0 : Math.hypot(wd(this.at.x, x), wd(this.at.z, z)) / Math.max(dt, 1e-3);
    const wayTo = moved > 0.05 ? Math.atan2(wd(this.at.x, x), wd(this.at.z, z)) : null;
    this.at.set(x, y, z);
    this.speed = jump || !P.mv ? (jump ? 0 : this.speed * Math.exp(-dt * 12)) : this.speed + (moved - this.speed) * (1 - Math.exp(-dt * 10));
    let to = P.face;
    if (doing === 'dance') to = P.face + Math.sin(this.actT * 0.8) * 0.9;
    let d = to - this.face;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    // a heavy body takes a moment to start turning, and to stop
    const q = (P.mv ? [15, 11, 7.5] : [10, 6.5, 4.2])[st]!, j = this.faceV - q * d, turn = jump ? d : d - (d - j * dt) * Math.exp(-q * dt);
    this.faceV = jump ? 0 : (this.faceV - q * j * dt) * Math.exp(-q * dt);
    this.face += turn;
    this.seen = true;
    if (A !== this.actKey) {
      // the same act going on (a new object each phase) keeps its clock
      this.actKey = A;
      this.actT = 0;
    } else if (doing) this.actT += dt;
    else this.actT = 0;

    this.group.position.set(wx, y, wz);
    this.group.rotation.y = Math.PI / 2 - this.face;
    const off = wayTo === null ? 0 : wayTo - this.group.rotation.y;
    this.way += (off - Math.round(off / (Math.PI * 2)) * Math.PI * 2 - this.way) * (1 - Math.exp(-dt * 20));
    this.group.scale.setScalar(sc);
    this.group.updateMatrixWorld();
    const c = this.creature;
    if (c && this.anim) {
      // (a big meal shows over a second or two, not in one frame)
      const ease = jump || !this.felt ? 1 : 1 - Math.exp(-dt * 1.5), b = this.body;
      b.fat += ((P.fat ?? 0) - b.fat) * ease;
      b.brawn += ((P.brawn ?? 0) - b.brawn) * ease;
      this.shape(c, (this.anim.fat = b.fat), (this.anim.brawn = b.brawn));
      const T = this.touch, s = Math.sin(this.group.rotation.y), cs = Math.cos(this.group.rotation.y);
      const look = T.hand && T.hand.distanceTo(this.group.position) < 5 * sc + 3 ? this.group.worldToLocal(T.hand.clone()) : null;
      this.anim.calm = this.calm;
      this.anim.update({
        dt, time, speed: this.speed, scale: sc, act: doing ? playOf(P.kind, st, A!) : '', t: this.actT, carry: !!P.carry, swim: wet, joy: T.joy, hurt: T.hurt, look: sleep ? null : look,
        ground: wet ? () => 0 : (lx, lz) => (surfaceY(S, wrap(x + (lx * cs + lz * s) * sc), wrap(z + (-lx * s + lz * cs) * sc)) - y) / sc,
        eye: Math.atan2((eye.x - wx) * cs - (eye.z - wz) * s, (eye.x - wx) * s + (eye.z - wz) * cs),
        walls: this.walls?.(x, z, 1.2 * sc).map((w) => ({ x: (w.x * cs - w.z * s) / sc, z: (w.x * s + w.z * cs) / sc, r: w.r / sc })),
        sleepy: Math.max(0, 1 - P.need.energy / 30), nature: creatureUniforms.uNature.value, turn: turn / Math.max(dt, 1e-3),
        at: { x: wx, z: wz, yaw: this.group.rotation.y }, way: this.way, ahead: turn - d,
      });
      this.drag.lerp(new Vector3(-Math.sin(turn * 8) * 0.3, 0, -Math.min(0.5, this.speed * 0.16)), 1 - Math.exp(-dt * 5));
      if (this.anim.step) {
        const f = c.bone['foot' + this.anim.step]!.getWorldPosition(new Vector3());
        this.onStep?.(wrap(f.x), y, wrap(f.z), st, wet);
      }
      const al = alignment(P);
      creatureUniforms.uNature.value += (Math.max(-1, Math.min(1, al / 1.6)) - creatureUniforms.uNature.value) * Math.min(1, dt * 0.5);
      creatureUniforms.uWet.value += ((wet ? 1 : S.rains.some((r) => Math.hypot(wd(r.x, x), wd(r.y, z)) < 0.7 * (r.r ?? 5)) ? 0.8 : 0) - creatureUniforms.uWet.value) * Math.min(1, dt * (wet ? 3 : 0.4));
      c.dress(sc, day, camDist, this.drag, eye);
      c.bone.head!.getWorldPosition(this.headAt);
      const tile = A?.tile, old = v1.copy(this.handWas);
      this.props.rootOf = (T) => ({ p: this.group.worldToLocal(new Vector3(fx + wd(fx, T.px), T.y, fz + wd(fz, T.pz))), q: this.group.quaternion.clone().invert().multiply(T.q) });
      this.props.update(c, {
        play: doing ? playOf(P.kind, st, A!) : '', t: this.actT, dt, kind: P.kind, stage: st, carry: !!P.carry, scale: sc,
        ground: wet ? () => 0 : (lx, lz) => (surfaceY(S, wrap(x + (lx * cs + lz * s) * sc), wrap(z + (-lx * s + lz * cs) * sc)) - y) / sc,
      }, () => (tile && this.treeOn ? this.treeOn(tile[0], tile[1]) : null));
      this.handWas.copy(this.group.localToWorld(this.props.grip(c, 'R', this.handAt)));
      // somebody in its fist hangs by the waist, legs trailing after the hand
      this.handV.lerp(jump || dt <= 0 ? v2.set(0, 0, 0) : v2.copy(this.handAt).sub(old).divideScalar(dt), 1 - Math.exp(-dt * 14));
      this.held.setFromUnitVectors(UP, v2.copy(this.handV).multiplyScalar(0.14).add(UP).normalize()).multiply(q4.copy(this.group.quaternion).multiply(q5.setFromAxisAngle(UP, Math.PI)));
      this.holds = petHolds(S);
      c.bone.neck!.localToWorld(this.neckAt.set(0, 0.02, 0.06));
      if (this.noose) this.noose.mesh.visible = this.leashed;
    }

    const crown = c ? this.headAt.y + top * 0.2 : y + top, hx = c ? this.headAt.x : wx, hz = c ? this.headAt.z : wz;

    // thought bubble: what it wants, or what it's doing
    const n = P.need, want = A && A.ph !== 'go' ? null : n.food < 30 ? 'eat' : n.energy < 22 ? 'sleep' : n.fun < 25 ? 'play' : A ? (A.id === 'follow' ? 'love' : A.id) : null;
    // what it has just done comes first, for as long as it can be taught
    const deed = lesson(S), left = deed && THOUGHTS[deed] ? Math.max(1, Math.ceil(lessonLeft(S) * RIM)) : 0, key = left ? deed : want && THOUGHTS[want] ? want : null;
    this.bubble.visible = !!key && !sleep && !this.quiet;
    if (key) {
      this.bubble.material.map = this.bubbleTex[key + left] ??= bubbleTexture(key, left / RIM);
      this.bubble.material.needsUpdate = true;
      this.bubble.material.opacity = left ? FAINT : 1;
      const bx = hx + 0.3 * sc, bz = hz, by = crown + 0.14 * sc;
      this.bubble.position.set(bx, by - bendDrop(bx, bz), bz);
      this.bubble.scale.setScalar(0.46 * Math.max(1, sc * 0.75));
    }
    this.centre = { x: wx, y: y + (sleep ? top * 0.18 : top * 0.5) - bendDrop(wx, wz), z: wz, r: 0.4 * sc, visible: true };
  }
}
