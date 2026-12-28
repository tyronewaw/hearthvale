import {
  BufferAttribute, Color, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial, Quaternion,
  SphereGeometry, Vector2, Vector3, DoubleSide, BufferGeometry, Float32BufferAttribute, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PetKind } from '../sim/pet';
import type { Creature } from './creature';
import { MEAL, raps } from './creature-anim';
import { wheatGeo } from './crops';
import type { TreeLook } from './flora';
import { castsLeafShadow, foliageMaterials, treeShapes } from './foliage';
import { castsShadow, worldMat } from './materials';
import type { ParticleKind } from './particles';

/** Something came off what the pet is handling: crumbs, clods, leaves (world position, unbent). */
export type Spill = (what: ParticleKind, at: Vector3, n: number) => void;

/** What the pet is doing, for its props. */
export interface Doing {
  /** The movement being played (`playOf`), and how long it has gone on. */
  play: string;
  t: number;
  dt: number;
  kind: PetKind;
  stage: number;
  /** Carrying a tree home. */
  carry: boolean;
  /** Its size: props live in the creature's own space, where it is about one unit tall. */
  scale: number;
  ground(x: number, z: number): number;
}

type Name = 'fruit' | 'tuft' | 'wheat' | 'sapling' | 'stick' | 'egg' | 'tree' | 'seed';

const smooth = (a: number, b: number, x: number): number => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const UP = new Vector3(0, 1, 0), NONE = new Quaternion(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), m4 = new Matrix4();
const lying = (x: number, y: number, z: number): Quaternion => new Quaternion().setFromUnitVectors(UP, new Vector3(x, y, z).normalize());

/** Paint a shape from a function of place, and drop what it doesn't need. */
function painted(g: BufferGeometry, col: (p: Vector3) => Color | string): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g, P = out.getAttribute('position'), c = new Float32Array(P.count * 3), k = new Color(), p = new Vector3();
  for (let i = 0; i < P.count; i++) k.set(col(p.fromBufferAttribute(P, i))).toArray(c, i * 3);
  for (const n of Object.keys(out.attributes)) if (n !== 'position' && n !== 'normal') out.deleteAttribute(n);
  out.setAttribute('color', new BufferAttribute(c, 3));
  return out;
}

/** A rosy fruit, dimpled at both ends, with its stalk and a leaf. */
function fruitGeo(): BufferGeometry {
  const body = new SphereGeometry(0.046, 28, 20), P = body.getAttribute('position');
  for (let i = 0; i < P.count; i++) {
    v1.fromBufferAttribute(P, i);
    const u = v1.y / 0.046, r = Math.hypot(v1.x, v1.z) / 0.046, a = Math.atan2(v1.z, v1.x), dip = Math.exp(-r * r * 9);
    P.setXYZ(i, v1.x * (1 + 0.07 * u + 0.025 * Math.cos(a * 5)), v1.y * 0.94 - Math.sign(u) * dip * 0.012, v1.z * (1 + 0.07 * u + 0.025 * Math.cos(a * 5)));
  }
  body.computeVertexNormals();
  const a = new Color('#e2a834'), b = new Color('#cf4030'), c = new Color();
  const stalk = new CylinderGeometry(0.0022, 0.0032, 0.03, 6).translate(0, 0.045, 0).rotateZ(-0.12), leaf = blade(0.05, 0.013, 0.5).rotateZ(-1.1).translate(0.002, 0.052, 0);
  return mergeGeometries([
    painted(body, (p) => c.copy(b).lerp(a, Math.max(0, Math.min(1, 0.45 - p.y * 11 + Math.sin(p.x * 90) * 0.12 + Math.cos(p.z * 70) * 0.1)))),
    painted(stalk, () => '#5b4026'), painted(leaf, () => '#6f9c3c'),
  ])!;
}

/** A blade of grass or a leaf: upright, folded along its rib, bending over by `bend`. */
function blade(h: number, w: number, bend: number): BufferGeometry {
  const pos: number[] = [], ix: number[] = [], n = 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = bend * t * t, half = w * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.82)) ** 0.8, x = Math.sin(a) * h * t, y = Math.cos(a) * h * t;
    pos.push(x, y, -half, x + half * 0.35, y, 0, x, y, half);
    if (i < n) for (const k of [0, 1]) ix.push(i * 3 + k, i * 3 + k + 1, i * 3 + k + 3, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

/** A handful of meadow: long grass and a few daisies, torn up by the roots. */
function tuftGeo(): BufferGeometry {
  const parts: BufferGeometry[] = [], greens = ['#7fa640', '#8fb44c', '#6b9438', '#a3bd5e'];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, r = 0.021 * Math.sqrt(i / 26), h = 0.1 + ((i * 37) % 11) * 0.007, root = new Color('#d9d8a4'), leaf = new Color(greens[i % 4]!), c = new Color();
    parts.push(painted(blade(h, 0.0055, 0.5 + ((i * 13) % 7) * 0.12).rotateY(-a).translate(Math.cos(a) * r, 0, Math.sin(a) * r), (p) => c.copy(root).lerp(leaf, smooth(0, 0.05, p.y)).multiplyScalar(0.72 + p.y * 2.6)));
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.5, h = 0.13 + (i % 3) * 0.013, tilt = 0.24, at = m4.makeRotationZ(-tilt).premultiply(new Matrix4().makeRotationY(-a)).clone();
    const petals = Array.from({ length: 11 }, (_, k) => painted(blade(0.017, 0.0036, 0.3).rotateZ(-1.25).rotateY((k / 11) * Math.PI * 2).translate(0, h, 0), () => '#fbf7ec'));
    for (const g of [painted(new CylinderGeometry(0.0014, 0.002, h, 5).translate(0, h / 2, 0), () => '#7c9c44'), ...petals, painted(new SphereGeometry(0.0062, 10, 7).scale(1, 0.6, 1).translate(0, h + 0.002, 0), () => '#f0b92e')]) parts.push(g.applyMatrix4(at));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
}

/** A few ears of wheat, bitten off and lying loose. */
function ears(): BufferGeometry {
  const g = wheatGeo(7, true), E = g.getAttribute('ear'), S = g.getAttribute('color'), straw = new Color('#c9a94f'), ear = new Color('#e6b64a'), c = new Color();
  for (let i = 0; i < E.count; i++) c.copy(E.getX(i) > 0.5 ? ear : straw).multiplyScalar(0.85 + S.getX(i) * 0.55).toArray(S.array as Float32Array, i * 3);
  g.deleteAttribute('ear');
  return g;
}

/** A clod of earth with rootlets hanging from it. */
function clodGeo(r: number): BufferGeometry {
  const g = new IcosahedronGeometry(r, 3), P = g.getAttribute('position');
  for (let i = 0; i < P.count; i++) {
    v1.fromBufferAttribute(P, i);
    const u = v1.clone().divideScalar(r), k = 1 + Math.sin(u.x * 5 + u.y * 3) * 0.1 + Math.sin(u.z * 8 - u.y * 5) * 0.08 + Math.sin(u.x * 17 + u.z * 13) * 0.04;
    P.setXYZ(i, v1.x * k, v1.y * k * (v1.y > 0 ? 0.35 : 0.9), v1.z * k);
  }
  g.computeVertexNormals();
  const roots = Array.from({ length: 7 }, (_, i) => painted(blade(r * (0.7 + (i % 3) * 0.2), r * 0.05, 0.7).rotateX(Math.PI).rotateY(i * 0.9).translate(Math.cos(i * 0.9) * r * 0.3, -r * 0.6, Math.sin(i * 0.9) * r * 0.3), () => '#8d6b45'));
  return mergeGeometries([painted(g, (p) => new Color('#5d4029').multiplyScalar(0.85 + 0.3 * Math.sin(p.x * 210 + p.z * 170) ** 2)), ...roots])!;
}

/** A crooked stick, with a twig and two leaves still on it. */
function stickGeo(): BufferGeometry {
  const bark = (p: Vector3) => new Color('#7d5a38').multiplyScalar(0.8 + 0.3 * Math.sin(p.y * 160 + p.x * 90) ** 2);
  const main = new CylinderGeometry(0.0062, 0.0105, 0.34, 9, 10), P = main.getAttribute('position');
  for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) + 0.012 * Math.sin(P.getY(i) * 17 + 0.5));
  main.computeVertexNormals();
  return mergeGeometries([
    painted(main, bark), painted(new CylinderGeometry(0.003, 0.0055, 0.085, 7).translate(0, 0.04, 0).rotateZ(-0.85).translate(0.01, 0.06, 0), bark),
    painted(blade(0.05, 0.012, 0.4).rotateZ(-0.7).translate(0.066, 0.112, 0), () => '#7ba244'), painted(blade(0.042, 0.011, 0.5).rotateZ(0.5).translate(0.06, 0.112, 0), () => '#90b255'),
  ])!;
}

/** An egg, pointed end up. */
const eggGeo = (r: number): BufferGeometry => new LatheGeometry(Array.from({ length: 25 }, (_, i) => {
  const a = (i / 24) * Math.PI, y = -Math.cos(a);
  return new Vector2(Math.sin(a) * r * (1 - 0.16 * y), (y + 1) * r * 1.28);
}), 32);

interface Thing {
  root: Object3D;
  /** How much of it there is (it grows in and shrinks away), and whether it's wanted this frame. */
  k: number;
  want: boolean;
  /** Where it is, and where it was when it last changed hands. */
  p: Vector3;
  q: Quaternion;
  from: { p: Vector3; q: Quaternion; t: number } | null;
  mode: string;
}

/** The things a pet handles: what it eats, plants, carries, lays. They live in its own space and hang from its hands. */
export class PetProps {
  readonly group = new Group();
  onSpill: Spill | null = null;
  private things: Partial<Record<Name, Thing>> = {};
  private last = 0;
  private lastPlay = '';
  private treeKey = '';
  private looked: TreeLook | null = null;

  constructor(private root: Group) {
    root.add(this.group);
  }

  /** Nothing in its hands (the test rack winds back). */
  clear(): void {
    for (const T of Object.values(this.things)) {
      T.k = 0;
      T.root.visible = false;
      T.mode = '';
      T.from = null;
    }
    this.last = 0;
    this.lastPlay = '';
  }

  dispose(): void {
    this.group.removeFromParent();
  }

  private thing(n: Name): Thing {
    return (this.things[n] ??= (() => {
      const root = this.make(n);
      this.group.add(root);
      return { root, k: 0, want: false, p: new Vector3(), q: new Quaternion(), from: null, mode: '' };
    })());
  }

  private make(n: Name): Object3D {
    const lambert = () => worldMat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })), solid = (g: BufferGeometry, m: MeshLambertMaterial | MeshStandardMaterial = lambert()) => {
      const o = new Mesh(g, m);
      o.frustumCulled = false;
      o.receiveShadow = true;
      castsShadow(o);
      return o;
    };
    if (n === 'fruit') return solid(fruitGeo());
    if (n === 'tuft') return solid(tuftGeo());
    if (n === 'wheat') return solid(ears().scale(0.78, 0.78, 0.78));
    if (n === 'stick') return solid(stickGeo());
    if (n === 'seed') return solid(painted(new IcosahedronGeometry(0.03, 2).scale(1.1, 0.7, 1), (p) => new Color('#5f452c').multiplyScalar(0.8 + 0.5 * Math.sin(p.x * 300 + p.z * 240) ** 2)));
    if (n === 'egg') return solid(eggGeo(0.036), worldMat(new MeshStandardMaterial({ color: '#f0b52c', roughness: 0.3, metalness: 0.35, emissive: '#7a4a08', emissiveIntensity: 0.55 })));
    const g = new Group();
    if (n === 'sapling') {
      // a whole little tree with a ball of earth to its roots
      const T = treeShapes()[0]![1]!;
      g.add(this.leafy(T.crown, T.trunk, false, new Color('#86ab46'), 0.2), solid(clodGeo(0.03)));
    }
    return g;
  }

  /** A tree that never melts out of the way: a crown and its trunk, each one instance, as the shader wants them. */
  private leafy(crown: BufferGeometry, trunk: BufferGeometry, pine: boolean, leaf: Color, k: number): Group {
    const F = foliageMaterials().held, g = new Group(), c = new InstancedMesh(crown, pine ? F.pine : F.leaf, 1), t = new InstancedMesh(trunk, F.bark, 1);
    for (const m of [c, t]) {
      m.setMatrixAt(0, m4.makeScale(k, k, k));
      m.frustumCulled = false;
      m.receiveShadow = true;
      g.add(m);
    }
    c.setColorAt(0, leaf);
    castsLeafShadow(c, pine);
    castsShadow(t);
    return g;
  }

  /** Make the tree in its arms the very one that stood on that tile. */
  private treeLike(L: TreeLook | null, scale: number): Thing {
    const T = this.thing('tree'), key = L ? `${L.k},${L.pick},${L.sc},${L.tall}` : 'oak';
    if (this.treeKey !== key || !T.root.children.length) {
      this.treeKey = key;
      T.root.clear();
      const P = treeShapes()[L?.k ?? 0]![L?.pick ?? 0]!, tree = this.leafy(P.crown, P.trunk, P.pine, L?.leaf ?? new Color('#6c933a'), 1);
      tree.scale.set(L?.sc ?? 1, L?.tall ?? 1, L?.sc ?? 1);
      const clod = new Mesh(clodGeo(0.2), worldMat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })));
      clod.frustumCulled = false;
      castsShadow(clod);
      clod.position.y = -0.02;
      T.root.add(tree, clod);
      this.looked = L;
    }
    // it keeps its own size in the world, whatever the size of the pet
    T.root.userData.k = 1 / scale;
    return T;
  }

  /** Put a thing here, held in this `mode`: when it changes hands it glides across. */
  private put(T: Thing, mode: string, p: Vector3, q: Quaternion, dt: number, glide = 0.3): void {
    T.want = true;
    if (T.mode !== mode) {
      T.from = T.mode && T.k > 0.3 && glide ? { p: T.p.clone(), q: T.q.clone(), t: -glide } : null;
      T.mode = mode;
    }
    T.p.copy(p);
    T.q.copy(q);
    if (!T.from) return;
    T.from.t += dt;
    const u = smooth(-glide, 0, T.from.t);
    T.p.lerpVectors(T.from.p, p, u);
    T.q.slerpQuaternions(T.from.q, q, u);
    if (u >= 1) T.from = null;
  }

  /** The middle of a hand's grip in the creature's space, and which way a stick held in it points (out by the thumb). */
  grip(c: Creature, s: 'L' | 'R', out: Vector3, dir?: Vector3): Vector3 {
    const at = (b: string, v: Vector3) => this.root.worldToLocal(c.bone[b + s]!.getWorldPosition(v)), hand = at('hand', v1), fing = at('fing', v2), thumb = at('thumb', v3);
    if (dir) {
      const f = fing.clone().sub(hand).normalize();
      dir.copy(thumb).sub(hand).addScaledVector(f, -thumb.clone().sub(hand).dot(f)).normalize();
    }
    const tips = at('tips', new Vector3());
    return out.copy(fing).add(tips).add(thumb).divideScalar(3);
  }

  update(c: Creature, m: Doing, treeOf: () => TreeLook | null): void {
    const { play, t, dt, stage, ground } = m, was = play === this.lastPlay ? this.last : -1, at = (x: number) => was < x && t >= x;
    this.last = t;
    this.lastPlay = play;
    for (const T of Object.values(this.things)) T.want = false;
    const L = c.rest.hips!.y, R = new Vector3(), Lh = new Vector3(), dir = new Vector3(), bird = m.kind === 'chicken';
    const spill = (what: ParticleKind, p: Vector3, n: number) => {
      // leaves come away here and there, not all from one place
      for (let i = 0; i < (what === 'leaf' ? n : 1); i++) this.onSpill?.(what, this.root.localToWorld(what === 'leaf' ? p.clone().add(new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3)) : p.clone()), what === 'leaf' ? 1 : n);
    };
    const chew = (p: Vector3) => this.root.worldToLocal(c.bone.jaw!.getWorldPosition(p)).add(v1.set(0, -0.01, 0.07));

    if (play === 'eat' && !bird) {
      const long = MEAL[stage]!, u = (t / long) % 1, k = Math.floor(t / long), T = this.thing(m.kind === 'monkey' ? 'fruit' : 'tuft'), z = L * 0.95 + 0.05, x = -c.rest.armR!.x * -0.5;
      if (u < 0.19) this.put(T, 'lies' + k, R.set(x, ground(x, z) + (m.kind === 'monkey' ? 0.043 : 0), z), NONE, dt, 0);
      else if (u < 0.65) {
        this.grip(c, 'R', R, dir);
        this.put(T, 'held' + k, m.kind === 'monkey' ? R : R.addScaledVector(dir, -0.045), m.kind === 'monkey' ? lying(0.3, 1, 0.2) : lying(dir.x, dir.y, dir.z), dt, 0.12);
      }
      if (at((k + 0.19) * long) && m.kind === 'sheep') spill('crumb', R, 5);
      for (const b of [0.41, 0.49, 0.65, 0.76, 0.86]) if (at((k + b) * long)) spill('crumb', chew(R), b === 0.41 || b === 0.65 ? 3 : 1);
    } else if (play === 'grain') {
      const z = L * 0.5 + 0.24 * (stage ? 1 : 0.8), T = this.thing('wheat');
      if (t % 2.4 < 1.9) this.put(T, 'lies', R.set(0.03, ground(0, z) + 0.012, z - 0.12), lying(0.12, 0.09, 1), dt, 0);
      for (let k = Math.floor(t / 2.4), i = 0; i < 3; i++) if (at((k + 0.17 + i * 0.105) * 2.4)) spill('crumb', R.set(0, ground(0, z) + 0.03, z), 4);
    } else if (play === 'nibble') {
      const u = (t / 1.2) % 1, k = Math.floor(t / 1.2), T = this.thing('wheat');
      if (u > 0.2 && u < 0.56) {
        this.grip(c, 'R', R);
        this.grip(c, 'L', Lh);
        this.put(T, 'held' + k, R.lerp(Lh, 0.5).add(v1.set(0, -0.06, 0)), lying(0.05, 1, 0.25), dt, 0);
      }
      if (at((k + 0.24) * 1.2)) spill('dirt', R.set(0, ground(0, L + 0.09) + 0.03, L + 0.09), 5);
      for (const b of [0.58, 0.7, 0.82]) if (at((k + b) * 1.2)) spill('crumb', chew(R), 2);
    } else if (play === 'plant') {
      const z = L * 0.9 + 0.05, g = ground(0, z), T = this.thing('sapling');
      if (t < 1.86) {
        this.grip(c, 'L', Lh, dir);
        this.put(T, 'held', Lh.add(v1.set(0, -0.03, 0)), lying(dir.x * 0.25, 1, 0.12), dt, 0);
      } else this.put(T, 'set', R.set(0, g + 0.012, z), NONE, dt, 0.2);
      if (t > 0.5) this.put(this.thing('seed'), 'heap', R.set(-0.07 + 0.07 * smooth(1.7, 2.3, t), g + 0.004 + 0.012 * smooth(0.5, 1.4, t), z + 0.03 - 0.03 * smooth(1.7, 2.3, t)), NONE, dt, 0);
      for (const b of [0.55, 0.85, 1.1, 1.35]) if (at(b)) spill('dirt', R.set(0, g + 0.02, z), 6);
      for (const b of [2.15, 2.36, 2.57, 2.78]) if (at(b)) spill('crumb', R.set(0, g + 0.03, z), 2);
      if (at(3.0)) spill('spark', R.set(0, g + 0.12, z), 5);
    } else if (play === 'tug') {
      const T = this.treeLike(t < 0.1 || this.treeKey === '' ? treeOf() : this.looked, m.scale), rock = Math.sin(t * 7.5) * smooth(0, 0.35, t) * (1 - smooth(1.7, 2.1, t)), heave = smooth(1.9, 2.75, t), out = smooth(2.68, 2.9, t), z = 0.3;
      const stood = this.stood(), hug = smooth(0.05, 0.6, t), x = stood ? stood.p.x * (1 - hug) : 0, zz = stood ? stood.p.z + (z - stood.p.z) * hug : z, y = stood ? stood.p.y : ground(0, z) - 0.02;
      this.put(T, 'stands', R.set(x + rock * 0.018, y + heave * 0.025 + out * 0.14, zz - heave * 0.03), new Quaternion().setFromAxisAngle(v1.set(0, 0, 1), -rock * 0.09).multiply(new Quaternion().setFromAxisAngle(v2.set(1, 0, 0), -heave * 0.1 - out * 0.12)).multiply(stood?.q ?? NONE), dt, 0);
      if (dt && Math.random() < dt * 9 && t > 0.4) spill('crumb', R.set(0, y + 0.03, z), 1);
      for (const b of [0.5, 0.92, 1.34, 1.75]) if (at(b)) (spill('leaf', R.set(0, y + 0.8 / m.scale, z), 2), spill('dirt', R.set(0, y + 0.02, z), 3));
      if (at(2.72)) (spill('dirt', R.set(0, y + 0.03, z), 26), spill('puff', R, 6), spill('leaf', R.set(0, y + 0.8 / m.scale, z), 9));
    } else if (play === 'unload') {
      const T = this.treeLike(this.looked, m.scale);
      if (t < 0.32) this.shoulder(c, T, dt);
      else if (t < 1.12) {
        // across its arms, crown to the right
        this.grip(c, 'R', R);
        this.grip(c, 'L', Lh);
        dir.copy(R).sub(Lh).normalize();
        this.put(T, 'arms', Lh.addScaledVector(dir, -0.1), new Quaternion().setFromUnitVectors(UP, dir), dt, 0.34);
      } else {
        const x = c.rest.armR!.x * 1.15, z = L * 0.95 + 0.06;
        this.put(T, 'down', R.set(-x + 0.1, ground(0, z) + 0.05 / m.scale, z), lying(-1, 0.03, 0), dt, 0.12);
      }
      if (at(1.12)) (spill('puff', R.set(0, ground(0, L) + 0.03, L), 5), spill('leaf', R, 6));
    } else if (m.carry) this.shoulder(c, this.treeLike(this.treeKey ? this.looked : null, m.scale), dt);
    else if (play === 'stick') {
      const z = L + 0.08, T = this.thing('stick');
      if (t < 0.6) this.put(T, 'lies', R.set(0, ground(0, z) + 0.012, z), lying(-1, 0.02, 0.25), dt, 0);
      else {
        this.grip(c, 'R', R, dir);
        this.put(T, 'held', R, lying(dir.x, dir.y, dir.z), dt, 0.12);
      }
      if (at(1.45)) spill('spark', this.grip(c, 'R', R), 4);
    } else if (play === 'sow') {
      const u = (t / 1.05) % 1;
      if (u > 0.36 && u < 0.72 && Math.random() < dt * 40) spill(Math.random() < 0.45 ? 'spark' : 'crumb', this.grip(c, 'R', R), 1);
    } else if (play === 'egg') {
      const T = this.thing('egg');
      if (t > 1.7) {
        // out from under her it rolls, end over end, rocks once and comes to rest
        const u = Math.min(1, (t - 1.7) / 0.6), z = -0.1 + 0.27 * (1 - (1 - u) ** 2.2), rock = Math.sin((t - 2.3) * 13) * Math.exp(-(t - 2.3) * 5) * (u >= 1 ? 0.16 : 0);
        this.put(T, 'laid', R.set(0.012, ground(0, z), z), new Quaternion().setFromAxisAngle(v1.set(1, 0, 0), ((1 - u) ** 2.2) * -3.4 + rock).multiply(lying(0.12, 1, 0.1)), dt, 0);
      }
      if (at(1.86)) (spill('puff', R.set(0, 0.05, 0.05), 3), spill('spark', R.set(0, 0.08, 0.13), 6));
    } else if (play === 'peck') for (const b of raps(stage)) if (at(b)) spill('crumb', this.root.worldToLocal(c.bone.jaw!.getWorldPosition(R)).add(v1.set(0, 0, stage ? 0.1 : 0.06)), 3);

    for (const [n, T] of Object.entries(this.things) as [Name, Thing][]) {
      // things come in and go out by growing and shrinking; food goes down in one
      T.k += Math.sign((T.want ? 1 : 0) - T.k) * Math.min(Math.abs((T.want ? 1 : 0) - T.k), dt * (n === 'fruit' || n === 'tuft' || n === 'wheat' || n === 'stick' ? 11 : n === 'tree' ? (T.want ? 60 : 3.4) : 5));
      if (T.want && n === 'tree') T.k = 1;
      T.root.visible = T.k > 0.01;
      if (T.k <= 0.01 && !T.want) T.mode = '';
      const e = smooth(0, 1, T.k) * ((T.root.userData.k as number | undefined) ?? (n === 'egg' && stage === 0 ? 0.72 : 1));
      T.root.position.copy(T.p);
      T.root.quaternion.copy(T.q);
      T.root.scale.setScalar(Math.max(1e-3, e));
    }
  }

  /** Where the tree stood before it was pulled, in the pet's own space. */
  private stood(): { p: Vector3; q: Quaternion } | null {
    const T = this.looked;
    return T && this.rootOf ? this.rootOf(T) : null;
  }
  /** Set by PetView: turns a tree's place in the world into the pet's space. */
  rootOf: ((T: TreeLook) => { p: Vector3; q: Quaternion }) | null = null;

  /** Over its right shoulder, the crown bobbing behind. */
  private shoulder(c: Creature, T: Thing, dt: number): void {
    const R = new Vector3();
    this.grip(c, 'R', R);
    // along its back, whichever way that leans
    const back = c.bone.chest!.getWorldQuaternion(new Quaternion()).premultiply(this.root.getWorldQuaternion(new Quaternion()).invert()), dir = new Vector3(-0.16, 0.42, -1).normalize().applyQuaternion(back.slerp(NONE, 0.35));
    this.put(T, 'shoulder', R.addScaledVector(dir, -0.16), new Quaternion().setFromUnitVectors(UP, dir), dt, 0.45);
  }
}
