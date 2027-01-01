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

describe('how somebody close by carries what they feel about you', () => {
  const held = (dread: number) => {
    const one = new Living(rig, 7);
    for (let i = 0; i < 60; i++) one.update(0.03, 'stand', 0, M, { ...at(3, 3), dread }, row);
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
});
