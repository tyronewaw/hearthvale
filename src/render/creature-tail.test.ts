import { Group, Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Creature } from './creature';
import type { Mood } from './creature-pose';
import { Tail } from './creature-tail';

type Bone = [string, number, number, number, number];
const rigs = Object.values(import.meta.glob<Record<string, { bones: Bone[] }>>('../assets/creatures/rig.json', { import: 'default', eager: true }))[0]!;

/** Just the bones of a creature: all a tail needs of it. */
function body(name: string): Creature {
  const root = new Group(), bone: Record<string, Object3D> = {}, rest: Record<string, Vector3> = {}, list = rigs[name]!.bones;
  for (const [n, up, x, y, z] of list) {
    const b = (bone[n] = new Object3D());
    rest[n] = new Vector3(x, y, z);
    b.position.copy(rest[n]!);
    if (up >= 0) b.position.sub(rest[list[up]![0]]!);
    (up < 0 ? root : bone[list[up]![0]]!).add(b);
  }
  return { root, bone, rest } as unknown as Creature;
}
const mood = (o: Partial<Mood> = {}): Mood => ({ dt: 1 / 60, time: 0, speed: 0, scale: 1, act: '', t: 0, carry: false, swim: false, joy: 0, hurt: 0, look: null, ground: () => 0, sleepy: 0, nature: 0, turn: 0, ...o }) as Mood;
/** Plays one act for so long; `each` sees every frame. */
function play(c: Creature, tail: Tail, act: string, secs: number, from = 0, each?: (j: Vector3[], t: number) => void): void {
  for (let i = 0; i * (1 / 60) < secs; i++) {
    tail.update([{ act, t: i / 60, w: 1 }], mood({ time: from + i / 60, act }), (i / 40) % 1);
    each?.(tail.joints(), i / 60);
  }
  void c;
}
const MONKEYS = ['monkey0', 'monkey1', 'monkey2'], ACTS = ['', 'walk', 'sleep', 'rise', 'eat', 'dance', 'play', 'trick', 'hurl', 'tug', 'plant', 'poop', 'joy', 'hurt'];

describe('a tail', () => {
  it('belongs to the monkey at every age, and to nobody else', () => {
    for (const n of Object.keys(rigs)) expect(Tail.on(body(n)), n).toBe(n.startsWith('monkey'));
  });

  it.each(MONKEYS)('of %s keeps its length, never bends sharply and never goes into the ground', (n) => {
    const c = body(n), tail = new Tail(c, +n.slice(-1)), long = Array.from({ length: 14 }, (_, i) => c.rest['tail' + (i + 1)]!.distanceTo(c.rest['tail' + i]!));
    let low = 1, bend = 0, off = 0, from = 0;
    for (const act of ACTS) {
      play(c, tail, act, 4, from, (j) => {
        for (let i = 1; i < j.length; i++) {
          low = Math.min(low, j[i]!.y);
          off = Math.max(off, Math.abs(j[i]!.distanceTo(j[i - 1]!) - long[i - 1]!));
          if (i > 1) bend = Math.max(bend, j[i]!.clone().sub(j[i - 1]!).angleTo(j[i - 1]!.clone().sub(j[i - 2]!)));
        }
      });
      from += 4;
    }
    expect(low).toBeGreaterThan(0.015);
    expect(off).toBeLessThan(1e-4);
    expect(bend).toBeLessThan(1.0);
  });

  it.each(MONKEYS)('of %s never jumps from one frame to the next, whatever it goes on to do', (n) => {
    const c = body(n), tail = new Tail(c, +n.slice(-1));
    let was: Vector3 | null = null, most = 0, worst = '', from = 0;
    for (const act of ACTS) {
      play(c, tail, act, 3, from, (j) => {
        const tip = j[j.length - 1]!;
        if (was && tip.distanceTo(was) > most) { most = tip.distanceTo(was); worst = act; }
        was = tip;
      });
      from += 3;
    }
    expect(most, worst).toBeLessThan(0.11); // (of a body about one high)
  });

  it('is left behind when the body turns, and catches up', () => {
    const c = body('monkey1'), tail = new Tail(c, 1);
    play(c, tail, 'walk', 2);
    const tip = (): Vector3 => c.root.localToWorld(tail.joints().pop()!), a = tip();
    c.root.rotation.y = Math.PI / 2;
    play(c, tail, 'walk', 0.05);
    expect(tip().distanceTo(a)).toBeLessThan(0.45);
    play(c, tail, 'walk', 2);
    expect(tip().distanceTo(a)).toBeGreaterThan(0.5);
  });

  it('keeps its shape when the planet comes round and everything moves over', () => {
    const c = body('monkey1'), tail = new Tail(c, 1);
    play(c, tail, 'dance', 1.3);
    const a = tail.joints();
    c.root.position.x += 256;
    tail.update([{ act: 'dance', t: 1.3, w: 1 }], mood({ time: 1.3, act: 'dance' }), 0);
    tail.joints().forEach((p, i) => expect(p.distanceTo(a[i]!)).toBeLessThan(0.06));
  });

  it('is carried on the side it is watched from, standing and walking, and changes over smoothly', () => {
    for (const n of MONKEYS)
      for (const act of ['idle', 'walk']) {
        const c = body(n), tail = new Tail(c, +n.slice(-1));
        let was: Vector3 | null = null, most = 0, time = 0;
        // how far out to the side of its body the tail shows, to somebody looking from `eye` (more than half its hips' width is in plain sight)
        const shows = (eye: number, secs: number): number => {
          let j: Vector3[] = [];
          for (let i = 0; i < secs * 60; i++) {
            tail.update([{ act, t: time, w: 1 }], mood({ time, act, eye }), (time * 1.5) % 1);
            time += 1 / 60;
            j = tail.joints();
            const tip = j[14]!;
            if (was) most = Math.max(most, tip.distanceTo(was));
            was = tip;
          }
          return Math.max(...j.map((p) => Math.sign(eye) * (p.x * Math.cos(eye) - p.z * Math.sin(eye))));
        };
        for (const eye of [0.5, -0.5, 0.9, -0.9]) expect(shows(eye, 6), `${n} ${act} from ${eye}`).toBeGreaterThan(0.25);
        expect(most, `${n} ${act}`).toBeLessThan(0.06);
      }
  });

  it('swings aside to keep out of the wall behind it, without a jerk, and comes back when there is room', () => {
    const c = body('monkey1'), tail = new Tail(c, 1), wall = { x: 0, z: -1.15, r: 0.75 };
    let was: Vector3 | null = null, most = 0;
    const run = (secs: number, from: number, walls: (typeof wall)[]): Vector3[] => {
      for (let i = 0; i < secs * 60; i++) {
        tail.update([{ act: 'walk', t: i / 60, w: 1 }], mood({ time: from + i / 60, act: 'walk', walls }), 0.2);
        const tip = tail.joints().pop()!;
        if (was) most = Math.max(most, tip.distanceTo(was));
        was = tip;
      }
      return tail.joints();
    };
    const free = run(2, 0, []).pop()!, inside = Math.min(...run(3, 2, [wall]).map((p) => Math.hypot(p.x - wall.x, p.z - wall.z)));
    expect(inside).toBeGreaterThan(wall.r - 0.02);
    expect(run(4, 5, []).pop()!.distanceTo(free)).toBeLessThan(0.05);
    expect(most).toBeLessThan(0.06);
  });
});
