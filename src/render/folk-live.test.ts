import { describe, expect, it } from 'vitest';
import { Rig, type FolkBone, type HandShape } from './folk-rig';
import { Living, type Stand } from './folk-live';

const f = Object.values(import.meta.glob<{ bones: FolkBone[]; hand: HandShape }>('../assets/folk/man.rig.json', { import: 'default', eager: true }))[0]!, rig = new Rig(f.bones, f.hand);
const at = (x: number, z: number): Stand => ({ x, y: 0, z, yaw: 0.4, size: 1, look: null, ground: () => 0, loose: true }) as unknown as Stand;
const M = { v: 0, kid: 0, old: 0, fem: 0 }, row = new Float32Array(4096);
const ankles = (l: Living): number[] => rig.legs.flatMap((g) => { const p = l.bones.p[g.foot]!; return [p.x, p.y, p.z]; });

describe('somebody who comes back into view', () => {
  it('stands on their feet where they are now, not reaching back for where they were last seen', () => {
    const old = new Living(rig, 7), fresh = new Living(rig, 7);
    for (let i = 0; i < 30; i++) old.update(0.03, 'stand', 0, M, at(3, 3), row);
    old.reset();
    old.update(0.016, 'stand', 0, M, at(9, 5), row);
    fresh.update(0.016, 'stand', 0, M, at(9, 5), row);
    ankles(old).forEach((x, i) => expect(x).toBeCloseTo(ankles(fresh)[i]!, 1));
    // and the first time of all, they stand upright too
    for (let i = 0; i < 30; i++) fresh.update(0.03, 'stand', 0, M, at(9, 5), row);
    ankles(old).forEach((x, i) => expect(x).toBeCloseTo(ankles(fresh)[i]!, 1));
  });
});

describe('how somebody walks who loves you, and who dreads you', () => {
  const walk = (clip: 'walk' | 'glad' | 'creep') => {
    const one = new Living(rig, 7), m = { ...M, v: 1.1 }, arms = rig.arms.map((a) => a.hand), sum = { head: 0, hands: 0 };
    for (let i = 0; i < 90; i++) {
      one.update(0.03, clip, (i * 0.03) % 1, m, at(3, 3), row);
      if (i < 30) continue;
      sum.head += one.bones.p[rig.b.head!]!.y / 60;
      for (const h of arms) sum.hands += one.bones.p[h]!.y / 120;
    }
    return sum;
  };
  it('has the one tall and the other stooped, with their hands held up to their chest', () => {
    const plain = walk('walk'), glad = walk('glad'), creep = walk('creep');
    expect(glad.head).toBeGreaterThan(plain.head);
    expect(creep.head).toBeLessThan(plain.head - 0.03);
    expect(creep.hands).toBeGreaterThan(plain.hands + 0.1);
  });
});

describe('how somebody close by carries what they feel about you', () => {
  const held = (dread: number, love = 0) => {
    const one = new Living(rig, 7);
    for (let i = 0; i < 60; i++) one.update(0.03, 'stand', 0, M, { ...at(3, 3), yaw: 0, dread, love }, row);
    const face = (rig.n + 1) * 12;
    return { smile: row[face + 1]!, frown: row[face + 4]!, head: one.bones.p[rig.b.head!]!.clone() };
  };
  it('wipes the smile off and bows the head of those who dread you', () => {
    const calm = held(0), afraid = held(1);
    expect(calm.frown).toBeLessThan(0.1);
    expect(afraid.smile).toBeLessThan(calm.smile - 0.4);
    expect(afraid.frown).toBeGreaterThan(0.35);
    expect(afraid.head.y).toBeLessThan(calm.head.y);
  });
  it('lifts the chin and brightens the face of those who love you', () => {
    const calm = held(0), loves = held(0, 1);
    expect(loves.smile).toBeGreaterThan(calm.smile + 0.1);
    expect(loves.head.z).toBeLessThan(calm.head.z);
  });
});
