import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Scene } from 'three';
import type { LoadKind, Taken } from '../sim/gather';
import { Rng, hash2 } from '../sim/rng';
import { idx, wd, wrap } from '../sim/world';
import { leafColours } from './particles';
import { bent } from './bend';
import { CELL, Sprites } from './sprites';

/** Something on its way up into the hand. */
interface Flight extends Taken {
  /** World height it left from. */
  h: number;
  t: number;
  len: number;
  /** How far round the hand it swings on the way, and how it tumbles. */
  turn: number;
  spin: number;
  burst: boolean;
}

/** A speck in the whirl. */
interface Mote {
  x: number;
  y: number;
  z: number;
  t: number;
  len: number;
  turn: number;
  /** How far out from the line of the whirl it strays. */
  wide: number;
  s: number;
  cell: number;
  c: Color;
  a: number;
  glow: number;
  spin: number;
}

/** What the wind lifts with each kind: what the specks look like, their colours, how big and how strong. `glow` 0 is lit by the day. */
const LIFT: Record<LoadKind, { cell: number; cols: Color[]; s: number; a: number }[]> = {
  grain: [
    { cell: CELL.leaf, cols: ['#e8c052', '#f4dc8e', '#c99a3a'].map((c) => new Color(c)), s: 0.05, a: 1 },
    { cell: CELL.puff, cols: [new Color('#e2c98c')], s: 0.13, a: 0.3 },
  ],
  tree: [
    { cell: CELL.leaf, cols: leafColours, s: 0.07, a: 1 },
    { cell: CELL.puff, cols: [new Color('#b89a72')], s: 0.12, a: 0.28 },
  ],
  rock: [
    { cell: CELL.leaf, cols: ['#8d8474', '#6f675b', '#a89c88'].map((c) => new Color(c)), s: 0.036, a: 1 },
    { cell: CELL.puff, cols: [new Color('#cdbda2')], s: 0.17, a: 0.42 },
  ],
  food: [{ cell: CELL.leaf, cols: ['#e8c052', '#d9763c', '#a4bf52'].map((c) => new Color(c)), s: 0.03, a: 1 }, { cell: CELL.puff, cols: [new Color('#e2c98c')], s: 0.1, a: 0.25 }],
  v: [{ cell: CELL.leaf, cols: leafColours, s: 0.045, a: 0.9 }, { cell: CELL.puff, cols: [new Color('#d9c6a2')], s: 0.12, a: 0.26 }],
  wood: [{ cell: CELL.leaf, cols: ['#c89a62', '#9c7040', '#e2c08c'].map((c) => new Color(c)), s: 0.028, a: 1 }, { cell: CELL.puff, cols: [new Color('#d8bc94')], s: 0.1, a: 0.28 }],
};
const GOLD = new Color('#ffd98a'), EMBER = new Color('#ff7a3c'), AIR = new Color('#fff6e2');
const STREAKS = 16, SEG = 26, MOTES = 900, UP = new Vector3(0, 1, 0);
const p = new Vector3(), q = new Vector3(), side = new Vector3(), dir = new Vector3(), tint = new Color(), q1 = new Quaternion(), lean4 = new Quaternion();
/** How many sheaves a tile of wheat makes in the hand. */
export const SHEAVES = 3;
const ease = (u: number): number => u * u * (3 - 2 * u);

/** One thing in the hand: its kind, and the tile it came from. */
export interface Kept {
  v: number;
  at?: number;
}

/** Where one piece of an armful is drawn. */
export interface Piece extends Kept {
  k: LoadKind;
  p: Vector3;
  q: Quaternion;
  s: number;
  /** Still on its way up, and how far it has come, 0..1. */
  air: boolean;
  u: number;
}

/**
 * Gathering: a whirl of wind round the hand that lifts things off the land and winds them up into the palm,
 * and the heap they make there.
 */
export class Whirl {
  /** How hard the wind blows, 0..1. */
  power = 0;
  private flights: Flight[] = [];
  private motes: Mote[] = [];
  private sprites: Sprites;
  private air: Mesh;
  private pos = new BufferAttribute(new Float32Array(STREAKS * SEG * 9), 3).setUsage(DynamicDrawUsage);
  private col = new BufferAttribute(new Float32Array(STREAKS * SEG * 12), 4).setUsage(DynamicDrawUsage);
  private R = new Rng(41);
  private k: LoadKind = 'grain';
  /** The heap's middle: it follows the palm a little late, and leans as it goes. */
  private mid = new Vector3();
  private vel = new Vector3();
  private live = false;
  /** 0: the first thing is still held as a single thing is; 1: it lies in the heap. */
  private heap = 0;
  readonly pieces: Piece[] = [];
  /** Where people stand in the palm. */
  seat: ((i: number, n: number, out: Vector3) => Vector3) | null = null;

  constructor(scene: Scene) {
    this.sprites = new Sprites(scene, MOTES + 40, 5);
    const g = new BufferGeometry(), ix: number[] = [];
    for (let s = 0; s < STREAKS; s++)
      for (let i = 0; i < SEG - 1; i++) for (const j of [0, 1]) {
        const a = (s * SEG + i) * 3 + j;
        ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    g.setIndex(ix);
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.col);
    this.air = new Mesh(g, bent(new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, fog: false })));
    this.air.frustumCulled = false;
    this.air.renderOrder = 4;
    this.air.visible = false;
    scene.add(this.air);
  }

  /** What the wind is lifting, before there is a heap. */
  set kind(k: LoadKind) {
    this.k = k;
  }

  /** Something leaves the ground (its height there is `y`). */
  lift(o: Taken, y: number, size: number): void {
    const R = this.R;
    // a tile of wheat comes up as a few sheaves
    for (let i = 0; i < (o.k === 'grain' ? SHEAVES : 1); i++) this.flights.push({ ...o, x: wrap(o.x + (o.k === 'grain' ? R.next() * 0.8 - 0.4 : 0)), y: wrap(o.y + (o.k === 'grain' ? R.next() * 0.8 - 0.4 : 0)), h: y, t: -i * 0.07, len: 0.72 + R.next() * 0.3 + Math.min(0.25, size * 0.03), turn: 3.4 + R.next() * 1.6, spin: (R.next() - 0.5) * 9, burst: false });
  }

  /** Forget everything in the air (the hand has let go). */
  clear(): void {
    this.flights.length = 0;
    this.heap = 0;
    this.live = false;
  }

  /** Where something that left (x, y, z) is, a share `u` of the way: up, inwards and round. */
  private path(x: number, y: number, z: number, u: number, turn: number, wide: number, out: Vector3): Vector3 {
    const M = this.mid, dx = x - M.x, dz = z - M.z, e = u * u * (1.6 - 0.6 * u), a = turn * u * u * 1.15, r = 1 - e * (1 - wide * (1 - u)), c = Math.cos(a) * r, s = Math.sin(a) * r;
    // it lifts slowly, is caught by the wind and is flung up the middle
    return out.set(M.x + dx * c - dz * s, y + (M.y - y) * Math.pow(u, 2.1) * (1.35 - 0.35 * u) + Math.sin(u * Math.PI) * 0.22, M.z + dx * s + dz * c);
  }

  /**
   * One frame. `kinds` is what the hand holds (oldest first), or null; `on` is the wind,
   * blowing over a circle of radius r round (x, z). `from` is where a single held thing hangs. Fills `pieces`.
   */
  update(dt: number, time: number, fx: number, fz: number, cam: Vector3, palm: Vector3, size: number, k: LoadKind | null, kinds: readonly Kept[], on: { x: number; z: number; r: number } | null, ground: (x: number, z: number) => number, from: { p: Vector3; q: Quaternion } | null, day: number, nature: number, dust: (f: Taken, y: number) => void): void {
    if (k) this.k = k;
    this.power += ((on ? 1 : 0) - this.power) * (1 - Math.exp(-dt * (on ? 9 : 4.5)));
    if (!this.live || this.mid.distanceTo(palm) > 14) {
      this.mid.copy(palm);
      this.vel.set(0, 0, 0);
      this.live = true;
    }
    q.copy(this.mid);
    this.mid.lerp(palm, 1 - Math.exp(-dt * 24));
    if (dt > 0) this.vel.lerp(q.subVectors(this.mid, q).divideScalar(dt), 1 - Math.exp(-dt * 8));
    this.heapUp(dt, time, fx, fz, size, k, kinds, from, dust);
    if (on) this.breathe(dt, on, ground, size, nature);
    this.drawMotes(dt, fx, fz, day);
    this.drawAir(time, on, fx, fz, cam, ground, size, day);
  }

  private heapUp(dt: number, time: number, fx: number, fz: number, size: number, k: LoadKind | null, kinds: readonly Kept[], from: { p: Vector3; q: Quaternion } | null, dust: (f: Taken, y: number) => void): void {
    const F = this.flights, out = this.pieces;
    out.length = 0;
    for (const f of F) {
      f.t += dt;
      if (!f.burst && f.t > 0.06) {
        f.burst = true;
        dust(f, f.h);
      }
    }
    this.flights = F.filter((f) => f.t < f.len);
    if (!k) return void this.clear();
    const flying = Math.min(this.flights.length, kinds.length), still = kinds.length - flying, small = k === 'v' ? Math.min(1, 0.56 * size * Math.pow(Math.max(1, kinds.length / 3), -0.2)) : Math.min(1, (k === 'tree' ? 0.4 : k === 'rock' ? 0.54 : k === 'grain' ? 0.62 : 0.5) * size) * Math.pow(Math.max(1, still / 9), -0.22);
    this.heap = Math.min(1, this.heap + dt / 0.3);
    // it leans back as the hand carries it off
    const tilt = Math.min(0.4, Math.hypot(this.vel.x, this.vel.z) * 0.035);
    lean4.setFromAxisAngle(side.set(-this.vel.z, 0, this.vel.x).normalize(), side.lengthSq() ? tilt : 0);
    for (let i = 0; i < still; i++) {
      const P = this.spot(k, i, still, small, time);
      P.v = kinds[i]!.v;
      P.at = kinds[i]!.at;
      if (k === 'v') this.seat?.(i, kinds.length, P.p);
      else {
        P.p.applyQuaternion(lean4).add(this.mid);
        P.q.premultiply(lean4);
      }
      if (i === 0 && from && this.heap < 1) {
        const e = ease(this.heap);
        P.p.lerpVectors(from.p, P.p, e);
        P.q.slerp(from.q, 1 - e);
        P.s += (1 - P.s) * (1 - e);
      }
      out.push(P);
    }
    let place = still;
    for (const f of this.flights.slice(-flying || this.flights.length)) {
      if (!flying) break;
      const u = Math.max(0, f.t / f.len), x = fx + wd(fx, f.x), z = fz + wd(fz, f.y), P: Piece = { k, v: f.v, at: idx(Math.floor(f.x), Math.floor(f.y)), p: new Vector3(), q: new Quaternion(), s: 1 + (small - 1) * ease(Math.max(0, (u - 0.5) / 0.5)), air: true, u };
      this.path(x, f.h, z, u, f.turn, 0.45, P.p);
      // people come down on their feet, each in their own place
      if (k === 'v' && this.seat) {
        this.seat(place++, kinds.length, q).y += 0.25 * P.s;
        P.p.lerp(q, ease(Math.max(0, (u - 0.55) / 0.45)));
      }
      // it strains and shivers before it comes free
      if (f.t < 0.14 && k !== 'grain') P.p.x += Math.sin(f.t * 90) * 0.03;
      // roots first, crown trailing in the wind; other things just tumble
      dir.set(this.mid.x - P.p.x, 0, this.mid.z - P.p.z).normalize();
      P.q.setFromAxisAngle(side.set(-dir.z, 0, dir.x), Math.pow(Math.sin(Math.min(1, u * 1.15) * Math.PI), 0.8) * (k === 'tree' ? 1.15 : k === 'grain' || k === 'v' ? 0.6 : 1.6)).multiply(q1.setFromAxisAngle(UP, f.spin * u * (k === 'v' ? 1 - u : 1)));
      out.push(P);
    }
  }

  /** The i-th thing's place in a heap of n, round the palm. */
  private spot(k: LoadKind, i: number, n: number, s: number, time: number): Piece {
    const P: Piece = { k, v: 0, p: new Vector3(), q: new Quaternion(), s, air: false, u: 1 }, h = hash2(i, 77), a = i * 2.39996 + 0.4, j = ((h >>> 8) % 100) / 100;
    if (k === 'v') return P;
    if (k === 'tree' || k === 'grain') {
      // a bouquet: stems together in the palm, heads fanned out
      const out = Math.sqrt((i + 0.35) / Math.max(n, 5)), lean = out * (k === 'tree' ? 0.95 : 1.05);
      const w = (k === 'tree' ? 0.1 : 0.05) * out * s * (1 + n * 0.05);
      P.p.set(Math.cos(a) * w, -0.12 * s + (1 - out) * 0.1 * s, Math.sin(a) * w);
      P.q.setFromAxisAngle(side.set(Math.sin(a), 0, -Math.cos(a)), -lean - Math.sin(time * 2.2 + i) * 0.02).multiply(q1.setFromAxisAngle(UP, j * 6.28));
      return P;
    }
    // a pile: rings on rings, each layer smaller than the last
    let layer = 0, left = i;
    const base = Math.max(1, Math.ceil(Math.pow(n, 0.62) * 1.35)), room = (l: number) => Math.max(1, Math.round(base * Math.pow(0.58, l)));
    while (left >= room(layer)) left -= room(layer++);
    const c = room(layer), gap = (k === 'rock' ? 0.36 : k === 'food' ? 0.3 : 0.17) * s;
    if (k === 'wood') {
      // logs lie side by side, each layer across the last
      const x = (left - (c - 1) / 2) * gap, turn = layer % 2 ? Math.PI / 2 : 0;
      P.p.set(turn ? 0 : x, layer * gap * 0.92 - 0.02, turn ? x : 0);
      P.q.setFromAxisAngle(UP, (turn ? 0 : Math.PI / 2) + (j - 0.5) * 0.22);
      return P;
    }
    const ring = c < 4 ? (c === 1 ? 0 : 0.6) : Math.sqrt((left + 0.3) / c) * Math.sqrt(c) * 0.56, b = c < 4 ? (left / c) * 6.28 + layer : left * 2.39996 + layer;
    P.p.set(Math.cos(b) * ring * gap, layer * gap * 0.72 - 0.05 * s, Math.sin(b) * ring * gap);
    if (k === 'rock') P.q.set(j - 0.5, ((h >>> 3) % 97) / 97, ((h >>> 5) % 89) / 89 - 0.5, 0.6).normalize();
    else P.q.setFromAxisAngle(UP, j * 6.28);
    return P;
  }

  /** Specks rise from all over the circle. */
  private breathe(dt: number, on: { x: number; z: number; r: number }, ground: (x: number, z: number) => number, size: number, nature: number): void {
    const R = this.R, L = LIFT[this.k], fine = 0.75 + size * 0.4;
    for (let n = Math.floor(dt * this.power * (200 + on.r * 110) + R.next()); n > 0 && this.motes.length < MOTES; n--) {
      const a = R.next() * 6.283, d = Math.sqrt(0.05 + R.next() * 0.95) * on.r, x = on.x + Math.cos(a) * d, z = on.z + Math.sin(a) * d, m = R.next() < 0.7 ? 0 : 1;
      // now and then a spark of the god's own light
      const own = d < on.r * 0.75 && R.next() < 0.13, l = L[m]!;
      this.motes.push({
        x: wrap(x), y: ground(x, z) + 0.05, z: wrap(z), t: 0, len: 0.7 + R.next() * 0.7, turn: 3 + R.next() * 2.6, wide: (R.next() - 0.3) * 0.7, spin: (R.next() - 0.5) * 14,
        s: (own ? 0.036 : l.s) * (0.7 + R.next() * 0.7) * fine, cell: own ? CELL.glint : l.cell, c: own ? (nature < -0.25 ? EMBER : GOLD) : l.cols[R.int(l.cols.length)]!, a: own ? 1 : l.a, glow: own ? 2.2 : 0,
      });
    }
  }

  private drawMotes(dt: number, fx: number, fz: number, day: number): void {
    const S = this.sprites;
    S.begin();
    this.motes = this.motes.filter((m) => (m.t += dt) < m.len);
    for (const m of this.motes) {
      const u = m.t / m.len, soft = m.cell === CELL.puff;
      this.path(fx + wd(fx, m.x), m.y, fz + wd(fz, m.z), u, m.turn, m.wide, p);
      const a = Math.min(1, u * 7) * Math.min(1, (1 - u) * (soft ? 1.6 : 5));
      S.put(m.cell, p.x, p.y, p.z, m.s * (soft ? 0.6 + u * 1.2 : 1 - u * 0.4), m.c, m.a * a, m.spin * m.t, 1, m.glow || 0.2 + 0.8 * day);
    }
    S.end();
  }

  /** Streaks of wind, winding up from the land into the hand. */
  private drawAir(time: number, on: { x: number; z: number; r: number } | null, fx: number, fz: number, cam: Vector3, ground: (x: number, z: number) => number, size: number, day: number): void {
    if (on) this.last = { ...on };
    const at = this.last;
    this.air.visible = this.power > 0.02 && !!at;
    if (!this.air.visible || !at) return;
    const cx = fx + wd(fx, wrap(at.x)), cz = fz + wd(fz, wrap(at.z));
    // the wind carries a little of whatever it lifts
    tint.copy(AIR).lerp(LIFT[this.k][1]!.cols[0]!, 0.3).multiplyScalar(0.35 + 0.75 * day);
    for (let s = 0; s < STREAKS; s++) {
      // each streak runs up its own path over and over, starting somewhere new each time
      const speed = 0.62 + (s % 3) * 0.13, run = time * speed + s * 0.37, n = Math.floor(run), head = (run - n) * 1.5, h = hash2(s, n), a = ((h >>> 4) % 628) / 100, d = at.r * (0.45 + ((h >>> 12) % 55) / 100);
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = ground(x, z) + 0.12, turn = 4.2 + ((h >>> 20) % 20) / 10;
      for (let i = 0; i < SEG; i++) {
        const f = i / (SEG - 1), u = Math.min(1, Math.max(0, head - (1 - f) * 0.5));
        this.path(x, y, z, u, turn, 0.3, p);
        p.y += Math.sin(u * 9 + s) * 0.05;
        this.path(x, y, z, Math.min(1, u + 0.02), turn, 0.3, q).sub(p);
        side.crossVectors(q, dir.copy(cam).sub(p)).normalize();
        const w = (0.03 + 0.075 * Math.sin(f * f * Math.PI)) * size * (0.6 + (s % 4) * 0.25) * (1 - u * 0.5), o = Math.sin(f * f * Math.PI) * Math.min(1, u * 5) * Math.min(1, (1 - u) * 5) * this.power * (0.24 + 0.2 * (s % 3)), v = (s * SEG + i) * 3;
        this.pos.setXYZ(v, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
        this.pos.setXYZ(v + 1, p.x, p.y, p.z);
        this.pos.setXYZ(v + 2, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
        for (const j of [0, 1, 2]) this.col.setXYZW(v + j, tint.r, tint.g, tint.b, j === 1 ? o : 0);
      }
    }
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }

  /** Where the wind blows, or blew last. */
  last: { x: number; z: number; r: number } | null = null;
}
