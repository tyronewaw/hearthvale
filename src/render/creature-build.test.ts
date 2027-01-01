import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BufferAttribute, type BufferGeometry } from 'three';
import rigs from '../assets/creatures/rig.json';
import { Build, type BoneRow } from './creature-build';
import { PAUNCH, unpack } from './creature';

const NAMES = Object.keys(rigs) as (keyof typeof rigs)[];
const read = (name: string): { g: BufferGeometry; bones: BoneRow[] } => {
  const f = readFileSync(`src/assets/creatures/${name}.bin`), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, [nv, ni] = new Uint32Array(buf, 0, 2) as unknown as [number, number];
  return { g: unpack(buf, 16, nv, ni)[0], bones: (rigs as unknown as Record<string, { bones: BoneRow[] }>)[name]!.bones };
};
/** The bone each point mostly follows. */
const owner = (g: BufferGeometry, bones: BoneRow[], i: number): string => {
  const I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight');
  let k = 0;
  for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j;
  return W.getComponent(i, k) > 0.97 ? bones[I.getComponent(i, k)]![0] : '';
};
/** How much of a point's following is of the trunk. */
const trunk = (g: BufferGeometry, bones: BoneRow[], i: number): number => {
  const I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight');
  let s = 0;
  for (let j = 0; j < 4; j++) if (/^(hips|spine|chest)$/.test(bones[I.getComponent(i, j)]![0])) s += W.getComponent(i, j);
  return s;
};

describe.each(NAMES)('the body of %s', (name) => {
  const { g, bones } = read(name), P0 = (g.getAttribute('position').array as Float32Array).slice(), N0 = (g.getAttribute('normal').array as Float32Array).slice(), n = P0.length / 3;
  const build = new Build(bones, PAUNCH[name]);
  build.take(g);
  const P = () => (g.getAttribute('position') as BufferAttribute).array as Float32Array;
  const who = Array.from({ length: n }, (_, i) => owner(g, bones, i));
  /** How wide the trunk is, a little above the hips, front to back and side to side. */
  const waist = () => {
    const y0 = bones[1]![3];
    let x = 0, front = 0;
    for (let i = 0; i < n; i++) if (Math.abs(P0[i * 3 + 1]! - y0) < 0.03 && trunk(g, bones, i) > 0.7) {
      x = Math.max(x, P()[i * 3]!);
      front = Math.max(front, P()[i * 3 + 2]!);
    }
    return { x, front };
  };

  /** How far out the trunk reaches at each tenth of the way from its hips to its chest: to the side, in front and behind. */
  const outline = () => {
    const H = bones.find((b) => b[0] === 'hips')![3], long = bones.find((b) => b[0] === 'chest')![3] - H;
    return Array.from({ length: 16 }, (_, j) => {
      const h = -0.4 + j * 0.1, o = { h, side: 0, front: 0, back: 0 };
      for (let i = 0; i < n; i++) {
        if (Math.abs((P()[i * 3 + 1]! - H) / long - h) > 0.08 || trunk(g, bones, i) < 0.8) continue;
        o.side = Math.max(o.side, P()[i * 3]!);
        o.front = Math.max(o.front, P()[i * 3 + 2]!);
        o.back = Math.max(o.back, -P()[i * 3 + 2]!);
      }
      return o;
    });
  };
  it('is an egg when it is fat: widest in the middle of the belly, drawn in below and towards the chest', () => {
    build.set(1, 0);
    const o = outline();
    for (const k of ['side', 'front'] as const) {
      const most = Math.max(...o.map((q) => q[k])), at = o.find((q) => q[k] === most)!.h, of = (h: number) => o.find((q) => Math.abs(q.h - h) < 0.01)![k] / most;
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(0.75);
      // (a bird's body goes on down past its hips)
      expect(of(name.startsWith('chicken') ? -0.4 : -0.1)).toBeLessThan(0.8);
      expect(of(1)).toBeLessThan(0.9);
    }
    build.set(0, 0);
  });
  it('is fat from behind too', () => {
    build.set(0, 0);
    const a = outline()[8]!;
    build.set(1, 0);
    const b = outline()[8]!;
    expect(b.side / a.side).toBeGreaterThan(1.3);
    expect(b.back / a.back).toBeGreaterThan(1.15);
    build.set(0, 0);
  });

  it('is as it was made when it is neither fat nor thin, strong nor soft', () => {
    build.set(1, 1);
    build.set(0, 0);
    expect(P()).toEqual(P0);
    expect(g.getAttribute('normal').array).toEqual(N0);
  });
  it('is rounder fat and narrower thin', () => {
    build.set(0, 0);
    const mid = waist();
    build.set(1, 0);
    const fat = waist();
    build.set(-1, 0);
    const thin = waist();
    expect(fat.x).toBeGreaterThan(mid.x * 1.2);
    expect(fat.front).toBeGreaterThan(mid.front * 1.2);
    expect(thin.x).toBeLessThan(mid.x * 0.9);
  });
  it('has its shoulders further apart strong, and closer together thin', () => {
    build.set(0, 1);
    const [l] = build.joint('armL'), [r] = build.joint('armR');
    expect(l).toBeGreaterThan(0.01);
    expect(r).toBeCloseTo(-l, 5);
    build.set(-1, 0);
    expect(build.joint('armL')[0]).toBeLessThan(-0.005);
    build.set(0, 0);
    expect(build.joint('armL')).toEqual([0, 0, 0]);
  });
  it('keeps its face, hands and feet', () => {
    for (const [f, b] of [[1, 1], [-1, -1], [1, -1]] as const) {
      build.set(f, b);
      for (let i = 0; i < n; i++)
        if (/^(head|jaw|grin|brow|cheek|hand|fing|tips|thumb|foot|toes|ear)/.test(who[i]!))
          for (let k = 0; k < 3; k++) if (Math.abs(P()[i * 3 + k]! - P0[i * 3 + k]!) > 0.004) throw new Error(`${who[i]} moved`);
    }
  });
  it('stays the same on both sides, never turns inside out and has unit normals', () => {
    for (const [f, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      build.set(f, b);
      const p = P(), N = g.getAttribute('normal').array as Float32Array;
      let l = 0, r = 0;
      for (let i = 0; i < n; i++) {
        const x = p[i * 3]!;
        if (x > l) l = x;
        if (-x > r) r = -x;
        if (Math.abs(P0[i * 3]!) > 0.02) expect(Math.sign(x)).toBe(Math.sign(P0[i * 3]!));
        const len = Math.hypot(N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!);
        if (Math.abs(len - 1) > 0.02) throw new Error(`normal ${len}`);
      }
      expect(Math.abs(l - r)).toBeLessThan(0.02);
    }
  });
});
