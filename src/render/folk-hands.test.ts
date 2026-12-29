import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { AT, Bones, Rig, solve, type FolkBone, type HandShape } from './folk-rig';
import { Pose, poseOf, type ClipId, type Mover } from './folk-clips';

interface File { bones: FolkBone[]; hand: HandShape; head: [number, number, number, number] }
const FILES = import.meta.glob<File>('../assets/folk/*.rig.json', { import: 'default', eager: true });
const MOVER: Record<string, Mover> = { man: { v: 1.2, kid: 0, old: 0, fem: 0 }, woman: { v: 1.2, kid: 0, old: 0, fem: 1 }, elder: { v: 0.9, kid: 0, old: 1, fem: 0 }, granny: { v: 0.9, kid: 0, old: 1, fem: 1 } };
/** The tool used in each movement, how far it reaches below and above the fist (scripts/creatures/gear.py), and whether the worker wears a wide straw hat. */
const JOBS: [ClipId, string, number, number, boolean][] = [
  ['till', 'hoe', -0.14, 0.53, true], ['chop', 'axe', -0.13, 0.27, false], ['hammer', 'mallet', -0.075, 0.2, false], ['fish', 'rod', -0.16, 0.86, false], ['pray', 'staff', -0.14, 1.03, false],
  ['tote', 'hoe', -0.14, 0.53, true], ['staff', 'staff', -0.14, 1.03, false], ['lean', 'hoe', -0.14, 0.53, true],
];

const a = new Vector3(), b = new Vector3(), c = new Vector3(), way = new Vector3();
/** How near the handle comes to a point. */
const near = (p: Vector3, lo: number, hi: number): number => {
  const t = Math.min(hi, Math.max(lo, c.subVectors(p, a).dot(way)));
  return c.copy(a).addScaledVector(way, t).distanceTo(p);
};

describe.each(Object.keys(MOVER))('the %s', (kind) => {
  const f = Object.entries(FILES).find(([k]) => k.endsWith(`/${kind}.rig.json`))![1], rig = new Rig(f.bones, f.hand), bones = new Bones(rig), pose = new Pose();
  const head = rig.b.head!, skull = new Vector3(f.head[0], f.head[1], f.head[2]).sub(rig.rest[head]!), size = f.head[3];

  it.each(JOBS)('holds what they work with: %s (%s)', (clip, _tool, lo, hi, hat) => {
    let slant = 0, gap = 0, twist = 0, clear = 1, brim = 1;
    for (let i = 0; i < 40; i++) {
      poseOf(clip, pose, i / 40, { ...MOVER[kind]! });
      solve(rig, pose.a, bones);
      a.copy(bones.p[rig.n]!);
      way.set(0, 1, 0).applyQuaternion(bones.q[rig.n]!);
      for (const s of [0, 1] as const) {
        if (!s && pose.a[AT.lw!]! < 0.5) continue;
        const A = rig.arms[s], q = bones.q[A.hand]!;
        slant = Math.max(slant, c.copy(A.along).applyQuaternion(q).angleTo(way));
        gap = Math.max(gap, near(b.copy(A.rod).applyQuaternion(q).add(bones.p[A.hand]!), lo - 0.2, hi));
        twist = Math.max(twist, Math.abs(bones.twist[s]));
      }
      b.copy(skull).applyQuaternion(bones.q[head]!).add(bones.p[head]!);
      clear = Math.min(clear, near(b, lo, hi) - size);
      const back = bones.q[head]!.clone().invert();
      for (let t = lo; hat && t <= hi; t += 0.02) {
        c.copy(a).addScaledVector(way, t).sub(b).applyQuaternion(back);
        brim = Math.min(brim, Math.hypot(Math.max(0, Math.hypot(c.x, c.z) - 1.87 * size), c.y - 0.2 * size));
      }
    }
    // the handle runs through the closed fingers of both hands, no wrist is wrung, and it stays out of the face and the hat
    expect(gap, 'the hands are on the handle').toBeLessThan(0.012);
    expect(slant, 'the handle lies along the grip').toBeLessThan(0.36);
    expect(twist, 'the forearm can turn that far').toBeLessThan(2.4);
    expect(clear, 'the handle misses the head').toBeGreaterThan(0.015);
    expect(brim, 'the handle misses the hat').toBeGreaterThan(0.012);
  });
});
