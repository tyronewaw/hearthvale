import { Quaternion, Vector3 } from 'three';
import type { Creature } from './creature';
import { type Mood, PI, hash, max, min, mix, sin, smooth } from './creature-pose';

/** How many places along a tail its shape is told at; between them it bends smoothly. */
const AT = 5;
/**
 * The way a tail wants to lie. `th` is which way it points at each fifth of its length: 0 hangs straight down, a quarter turn
 * is level out behind, half a turn is up, and more than that comes over forwards. `off` turns it to its left (or, below 0, right).
 * `body` is how far it goes along with a tip of the hips (0: it is held as the ground sees it). `sway` and `pace` are how wide and
 * how fast it swings, and `firm` how smartly it gets there.
 */
export interface Lie { th: number[]; off: number[]; body: number; sway: number; pace: number; firm: number }

const lie = (th: number[], off: number[] = [0, 0, 0, 0, 0], body = 0.6, sway = 0.16, pace = 1.1, firm = 1): Lie => ({ th, off, body, sway, pace, firm });

/** What the monkey does with its tail, whatever else it is doing. All at home in its own space, for the baby, the young one and the old one. */
export function tailOf(act: string, m: Mood, stage: number): Lie {
  const t = m.t, old = stage === 2 ? 1 : 0, baby = stage === 0 ? 1 : 0;
  switch (act) {
    // held up out of the way of its heels, and the tip carried like a hook
    case 'walk': return lie(old ? [1.2, 0.95, 1.4, 2.5, 4.2] : [1.35, 1.05, 1.6, 2.9, 4.8], [0.15, 0.45, 0.7, 0.8, 0.65], 0.35, 0, 0);
    case 'swim': return lie([1.5, 1.55, 1.6, 1.65, 1.8], undefined, 0, 0.34, 3.2, 0.8);
    // laid along the ground and brought round its feet, the tip stirring now and then
    case 'sleep': return lie([1.5, 1.5, 1.53, 1.55, 1.6], [0.2, 0.75, 1.55, 2.3, 3.1 + twitchy(m.time, 0.16) * 0.5], 0, 0.015, 0.8, 0.45);
    case 'rise': return lie([1.5, 1.15, 1.35, 2.0, 3.3], [0, 0.1, 0.3, 0.5, 0.5], 0.3, 0.1, 2);
    // laid down beside it in a lazy bend while it chews, the end stirring
    case 'eat': return lie([1.3, 1.35, 1.5, 1.65, 2.5], [0.1, 0.4, 0.95, 1.5, 1.8], 0.1, 0.12, 1.3);
    case 'dance': return lie([1.9, 1.95, 2.3, 3.3, 5.0], undefined, 0.3, 0.55, [6.6, 5.6, 4.6][stage]!, 1.3);
    case 'play': case 'stick': case 'gloat': return lie([1.8, 1.8, 2.2, 3.3, 5.0], undefined, 0.3, 0.4, 5.5, 1.2);
    // stiff with the strain of it, and whipping up as it lets go
    case 'trick': {
      const go = smooth(1.25, 1.5, t) * (1 - smooth(2.2, 3, t));
      return lie([mix(1.3, 2.4, go), mix(1.3, 2.6, go), mix(1.7, 2.9, go), mix(2.4, 3.3, go), mix(3.6, 4.2, go)], undefined, 0.3, 0.1 + 0.15 * go, 3, 1.4);
    }
    case 'hurl': {
      const wind = smooth(1.45, 1.95, t) * (1 - smooth(2.24, 2.44, t)), go = smooth(2.24, 2.5, t) * (1 - smooth(2.8, 3.3, t));
      const o = wind * 0.8 - go * 0.9;
      return lie([1.6, 1.5 + go * 0.3, 1.7 + go * 0.4, 2.3 + go * 0.3, 3.4], [o * 0.4, o * 0.7, o, o, o], 0.3, 0.12, 2.5, 1.4);
    }
    case 'tug': return lie([1.35, 1.3, 1.5, 1.8, 2.6], undefined, 0.4, 0.22, 7.5, 1.3);
    case 'plant': case 'unload': return lie([1.45, 1.3, 1.5, 2.3, 3.6], [0, 0.1, 0.2, 0.2, 0.1], 0.2, 0.14, 1.8);
    // cocked well up and to one side
    case 'poop': return lie([2.4, 2.5, 2.7, 3.1, 4.2], [0, 0.2, 0.4, 0.5, 0.5], 0.2, 0.06, 2.4);
    // being made a fuss of: right up, curling and uncurling
    case 'joy': return lie([1.7, 1.75, 2.15, 3.2 + 0.25 * sin(t * 2.6), 4.8 + 0.45 * sin(t * 2.6 - 0.7)], baby ? [0.6, 1, 1.2, 1.1, 1] : [0.3, 0.6, 0.8, 0.8, 0.8], 0.25, 0.32, 3.4);
    // tucked away between its feet
    case 'hurt': return lie([0.5, 0.05, -0.6, -1.15, -1.35], [0, 0, 0, 0, 0], 0.2, 0.03, 9, 2.2);
    default: {
      // standing about: it hangs, sweeps out behind and turns up at the tip, and every so often it thinks better of it
      const k = Math.floor(m.time / 9), u = (m.time / 9) % 1, was = moods(k - 1, stage), now = moods(k, stage), w = smooth(0, 0.3, u);
      const low = m.sleepy * 0.6;
      const th = was.th.map((x, i) => mix(x, now.th[i]!, w) - low * [0.2, 0.1, 0.1, 0.5, 1.2][i]!), tip = twitchy(m.time, 0.3);
      th[4]! += tip * 0.7;
      return lie(th, was.off.map((x, i) => mix(x, now.off[i]!, w)), old ? 0.3 : 0.55, baby ? 0.2 : old ? 0.1 : 0.15, baby ? 1.5 : old ? 0.75 : 1.05);
    }
  }
}

/**
 * The few ways it carries its tail while it stands about: mostly swept round to one side with the end curling up beside it, as in its
 * drawing, because straight behind it is hidden from anyone who looks it in the face.
 */
function moods(k: number, stage: number): { th: number[]; off: number[] } {
  const h = hash(k * 1.3 + 11), to = (...off: number[]): number[] => off;
  if (stage === 0) return h < 0.7 ? { th: [1.3, 1.15, 1.8, 3.2, 5.1], off: to(0.45, 0.95, 1.2, 1.2, 0.95) } : { th: [1.5, 1.5, 2.0, 3.2, 5.0], off: to(0.5, 1.0, 1.25, 1.3, 1.2) };
  if (stage === 2) return h < 0.6 ? { th: [1.2, 1.05, 1.6, 2.8, 4.6], off: to(0.45, 0.9, 1.25, 1.35, 1.2) } : { th: [1.3, 1.2, 1.7, 3.0, 4.8], off: to(0.35, 0.75, 1.1, 1.3, 1.2) };
  return h < 0.5 ? { th: [1.1, 0.85, 1.55, 3.0, 4.9], off: to(0.45, 0.95, 1.25, 1.3, 1.1) } : h < 0.8 ? { th: [1.25, 1.05, 1.75, 3.2, 5.1], off: to(0.35, 0.8, 1.15, 1.2, 1.0) } : { th: [1.7, 1.8, 2.2, 3.3, 5.0], off: to(0.3, 0.6, 0.85, 0.95, 0.9) };
}

/** A quick flick now and then: nothing for most of the time, then up and back in half a second. */
function twitchy(time: number, often: number): number {
  const u = time / 2.3, k = Math.floor(u), f = (u - k) * 2.3;
  return hash(k * 1.9 + 3) < often ? smooth(0, 0.14, f) * (1 - smooth(0.2, 0.7, f)) : 0;
}

/** How much of a turn aside each part takes: little at the root, or it would go through its own hip. */
const swung = (s: number): number => min(1, 0.3 + 1.4 * s);

/** Between the places a shape is told at. */
function along(v: number[], s: number): number {
  const x = s * (AT - 1), i = min(AT - 2, Math.floor(x)), u = x - i, a = v[max(0, i - 1)]!, b = v[i]!, c = v[i + 1]!, d = v[min(AT - 1, i + 2)]!;
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), q0 = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion();

/**
 * A long tail. Each joint has a way it would like to point, and is drawn there by a spring that is slacker the nearer the tip,
 * so a swing set off at the root runs down it, it trails when the body turns or sets off, and swings on when it stops.
 * Which way each part points is remembered as the world sees it, never where it is, so the planet's seam means nothing to it.
 */
export class Tail {
  private n: number;
  private long: number[] = [];
  private at0: Vector3[] = [];
  private dir: Vector3[] = [];
  private vel: Vector3[] = [];
  private was = new Vector3(1e9, 0, 0);
  private go = new Vector3();
  private push = new Vector3();
  private set = false;
  /** How far it is turned aside to keep out of a wall, and which way. */
  private aside = 0;
  private way = 1;
  /** Which side it carries it on (1 its left, -1 its right), how far over it has come, and how long since it last changed its mind. */
  private side = 1;
  private over = 1;
  private kept = 9;

  constructor(private c: Creature, private stage: number) {
    let n = 0;
    while (c.rest['tail' + (n + 1)]) n++;
    this.n = n;
    for (let i = 0; i < n; i++) {
      const d = c.rest['tail' + (i + 1)]!.clone().sub(c.rest['tail' + i]!);
      this.long.push(d.length());
      this.at0.push(d.normalize());
      this.dir.push(d.clone());
      this.vel.push(new Vector3());
    }
  }

  /** Whether a creature has one of these: nine joints or more (a bird's fan and a lamb's stub are moved by their poses). */
  static on(c: Creature): boolean {
    return !!c.rest.tail8;
  }

  /** Bends the tail for this frame. `acts` are the things it is doing and how much of each. The hips must be in place. */
  update(acts: { act: string; t: number; w: number }[], m: Mood, phase: number): void {
    const { bone, root } = this.c, n = this.n, G: Lie = { th: [0, 0, 0, 0, 0], off: [0, 0, 0, 0, 0], body: 0, sway: 0, pace: 0, firm: 0 };
    let all = 0, stepping = 0, about = 0;
    for (const { act, w } of acts) {
      all += w;
      if (act === 'walk' || act === 'idle' || !act) about += w;
    }
    this.choose(m, about > all * 0.6);
    for (const { act, t, w: w0 } of acts) {
      const w = w0 / all, L = tailOf(act, { ...m, t }, this.stage);
      for (let i = 0; i < AT; i++) {
        G.th[i]! += L.th[i]! * w;
        G.off[i]! += L.off[i]! * w * this.over;
      }
      G.body += L.body * w;
      G.firm += L.firm * w;
      if (act === 'walk') stepping += w;
      // (paces are never blended, or a swing would race while one act gives way to the next)
      if (L.sway) for (let i = 0; i < AT; i++) G.off[i]! += w * L.sway * (0.25 + (0.75 * i) / (AT - 1)) * 1.3 * sin(m.time * L.pace - i * 0.75);
    }
    // it swings against the hips, a step at a time, and the swing travels out along it
    if (stepping) for (let i = 0; i < AT; i++) {
      G.off[i]! -= stepping * [0.26, 0.3, 0.26][this.stage]! * (0.35 + 0.2 * i) * sin(phase * PI * 2 - 0.4 - i * 0.7);
      G.th[i]! += stepping * 0.13 * (1 + i * 0.5) * sin(phase * PI * 4 - 1.2 - i * 0.8);
    }

    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(q0);
    const hips = bone.hips!, roll = q1.copy(hips.quaternion), k = m.scale, dt = m.dt;
    // how its root is being thrown about, in the world
    const seat = v4.copy(bone.tail0!.position).applyQuaternion(roll).add(hips.position);
    const w = v1.copy(seat).applyQuaternion(q0).multiplyScalar(k).add(v2.setFromMatrixPosition(root.matrixWorld));
    const fresh = !this.set || dt > 0.25, jumped = w.distanceTo(this.was) > 1.5 * k; // (across the seam, or put somewhere else: it keeps its shape)
    if (fresh || jumped || dt <= 0) {
      if (fresh) this.go.set(0, 0, 0);
      this.push.set(0, 0, 0);
    } else {
      v2.copy(w).sub(this.was).divideScalar(dt * k);
      const e = 1 - Math.exp(-dt * 14);
      v3.copy(this.go).lerp(v2, e);
      this.push.lerp(this.go.sub(v3).divideScalar(dt), e);
      this.push.clampLength(0, 9);
      this.go.copy(v3);
    }
    this.was.copy(w);
    this.set = true;

    if (m.walls?.length || this.aside) this.keepOut(m, seat, G, fresh);
    const inv = q2.copy(q0).invert(), at = seat, slow = [1.15, 1, 0.8][this.stage]!;
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1), th = along(G.th, s), off = along(G.off, s) + this.aside * swung(s), thin = this.thick(s);
      // where it would point, as its own body sees it, and then as the world does
      const to = v1.set(Math.sin(off) * Math.sin(th), -Math.cos(th), -Math.cos(off) * Math.sin(th));
      const along0 = G.body * (1 - s) ** 1.5;
      if (along0 > 0.01) to.lerp(v2.copy(to).applyQuaternion(roll), along0).normalize();
      to.applyQuaternion(q0);
      const d = this.dir[i]!, v = this.vel[i]!;
      if (fresh) {
        d.copy(to);
        v.set(0, 0, 0);
      } else {
        const stiff = mix(190, 52, s ** 0.7) * slow * G.firm, damp = 2 * Math.sqrt(stiff) * mix(0.85, 0.52, s);
        for (let left = dt; left > 1e-5; left -= 0.012) {
          const h = min(0.012, left);
          v.addScaledVector(v2.copy(to).sub(d), stiff * h).addScaledVector(this.push, 2.4 * (0.3 + s) * h).multiplyScalar(Math.exp(-damp * h));
          d.addScaledVector(v, h).normalize();
          v.addScaledVector(d, -v.dot(d));
        }
      }
      const e = v2.copy(d).applyQuaternion(inv);
      // it never bends so sharply that the skin would pinch
      if (i) {
        const a = v3.copy(this.dir[i - 1]!).applyQuaternion(inv), c = a.dot(e), most = 0.6;
        if (c < Math.cos(most)) {
          const side = e.addScaledVector(a, -c);
          if (side.lengthSq() < 1e-8) side.set(0, 1, 0).addScaledVector(a, -a.y);
          e.copy(side.normalize().multiplyScalar(Math.sin(most)).addScaledVector(a, Math.cos(most)));
        }
      }
      // it lies on the ground and never goes into it: coming down, it levels out in good time, as a rope does, with no kink
      if (!m.swim) {
        const L = this.long[i]!, high = max(0, at.y - thin - m.ground(at.x, at.z)), c = 1 - (0.45 * high) / L;
        const floor = m.ground(at.x + e.x * L, at.z + e.z * L) + thin, least = max(c > 0 ? -Math.sqrt(1 - c * c) : -1, min(0.95, (floor - at.y) / L));
        if (e.y < least) {
          const r = Math.hypot(e.x, e.z), flat = Math.sqrt(1 - least * least);
          if (r > 1e-4) e.set((e.x / r) * flat, least, (e.z / r) * flat);
          else e.set(0, least, -flat);
        }
      }
      d.copy(e).applyQuaternion(q0);
      at.addScaledVector(e, this.long[i]!);
      this.point(i, e, roll);
    }
  }

  /** It carries its tail on the side it is watched from, or behind its own back nobody would see it has one. Lying down or busy, it leaves it be. */
  private choose(m: Mood, free: boolean): void {
    this.kept += m.dt;
    if (!this.set || (free && this.kept > 2.5)) {
      const a = m.eye;
      // (watched from behind either side will do; with nobody there it changes over now and then)
      const to = a === undefined ? (hash(Math.floor(m.time / 18) * 2.1 + 5) > 0.5 ? 1 : -1) : Math.abs(a) > 0.2 && Math.abs(a) < 2 ? Math.sign(a) : this.side;
      if (to !== this.side) this.kept = 0;
      this.side = to;
      if (!this.set) this.over = to;
    }
    this.over += max(-1.8 * m.dt, min(1.8 * m.dt, this.side - this.over));
  }

  /** Swings the whole of it aside while the way it would lie goes through a wall, and lets it back once there is room to spare. */
  private keepOut(m: Mood, seat: Vector3, G: Lie, fresh: boolean): void {
    const walls = m.walls ?? [];
    /** How much of it would be inside a wall, turned aside by `a`, with so much room to spare. */
    const inside = (a: number, spare: number): number => {
      let x = seat.x, z = seat.z, got = 0;
      for (let i = 0; i < this.n; i++) {
        const s = i / (this.n - 1), off = along(G.off, s) + a * swung(s), out = Math.sin(along(G.th, s)) * this.long[i]!;
        x += Math.sin(off) * out;
        z -= Math.cos(off) * out;
        for (const w of walls) got = max(got, w.r + spare - Math.hypot(x - w.x, z - w.z));
      }
      return got;
    };
    if (inside(this.aside, 0.03) > 0) {
      // (it picks the clearer side; with a wall there too, it goes back and tries the other)
      if (Math.abs(this.aside) >= 2) this.way = -Math.sign(this.aside);
      else if (Math.abs(this.aside) < 0.05) this.way = inside(0.9, 0.03) + inside(1.7, 0.03) <= inside(-0.9, 0.03) + inside(-1.7, 0.03) ? 1 : -1;
      for (let k = 0; k < (fresh ? 40 : 1) && inside(this.aside, 0.03) > 0; k++) this.aside = max(-2, min(2, this.aside + this.way * (fresh ? 0.06 : 2.4 * m.dt)));
    } else if (this.aside && inside(this.aside - Math.sign(this.aside) * 0.15, 0.08) <= 0) this.aside -= Math.sign(this.aside) * min(Math.abs(this.aside), 1.1 * m.dt);
  }

  /** Turns joint `i` so that its part of the tail points along `e` (creature space), without twisting; `up` is how its parent is turned, and becomes how it is. */
  private point(i: number, e: Vector3, up: Quaternion): void {
    const now = v3.copy(this.at0[i]!).applyQuaternion(up), turn = q3.setFromUnitVectors(now, e);
    turn.multiply(up);
    this.c.bone['tail' + i]!.quaternion.copy(up).invert().multiply(turn);
    up.copy(turn);
  }

  /** How thick it is, hair and all: what it rests on the ground by. */
  private thick(s: number): number {
    return [mix(0.026, 0.022, s), mix(0.036, 0.027, s), mix(0.042, 0.032, s)][this.stage]!;
  }

  /** Where each joint is (creature space), for tests. */
  joints(): Vector3[] {
    this.c.root.updateMatrixWorld(true);
    return Array.from({ length: this.n + 1 }, (_, i) => this.c.root.worldToLocal(this.c.bone['tail' + i]!.getWorldPosition(new Vector3())));
  }
}
