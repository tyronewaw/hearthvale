import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { feedPet, type Pet, type PetKind } from './pet';
import { bodyWord, grown, petSize } from './raise';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { newHome } from './village';
import { emptyState } from './worldgen';
import { TICK, tdist } from './world';

function sims(kind: PetKind = 'monkey', seed = 9): Sim {
  const S = emptyState(seed);
  S.h.fill(2);
  S.food = 1e6;
  const sim = new Sim(S);
  sim.choosePet(kind, 'Testy', 20, 20);
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number, each?: (P: Pet) => void) => {
  for (let i = 0; i < seconds / TICK; i++) {
    each?.(sim.S.pet!);
    sim.tick();
    sim.drain();
  }
};

describe('it grows a little all the time', () => {
  const at = (xp: number) => petSize({ xp } as Pet);
  it('never shrinks but for the change of shape, and is always a bit bigger later', () => {
    for (let xp = 0; xp < BALANCE.petGrand * 2 - 4; xp += 4) {
      const crosses = [BALANCE.petYoung, BALANCE.petGrand].some((g) => xp < g && xp + 4 >= g);
      if (!crosses) expect(at(xp + 4), `at ${xp}`).toBeGreaterThan(at(xp));
    }
  });
  it('is tiny at first, and stops at its full size', () => {
    expect(at(0)).toBe(1);
    expect(at(BALANCE.petGrand * 2)).toBe(at(1e6));
    expect(at(1e6)).toBeGreaterThan(3);
  });
  it('waits at the size of the age it still looks, until its new looks are here', () => {
    expect(petSize({ xp: BALANCE.petYoung + 5 }, 0)).toBeCloseTo(at(BALANCE.petYoung - 1e-6), 5);
    expect(petSize({ xp: BALANCE.petGrand + 5 }, 1)).toBeCloseTo(at(BALANCE.petGrand - 1e-6), 5);
  });
  it('says how far its age has come, and is not done at the start of the last one', () => {
    expect([0, BALANCE.petYoung / 2, BALANCE.petYoung].map((xp) => grown({ xp }))).toEqual([0, 0.5, BALANCE.petYoung / BALANCE.petGrand]);
    expect(grown({ xp: BALANCE.petGrand })).toBeLessThan(1);
    expect(grown({ xp: BALANCE.petGrand * 2 })).toBe(1);
    expect(grown({ xp: 1e6 })).toBe(1);
  });
  it('changes height by little when its shape changes', () => {
    // (how tall the models stand at a scale of 1: src/assets/creatures/rig.json)
    for (const tall of [[0.76, 0.979, 1.025], [0.815, 0.927, 1.003], [0.755, 1.033, 1.159]])
      [BALANCE.petYoung, BALANCE.petGrand].forEach((g, i) => {
        const step = (at(g) * tall[i + 1]!) / (at(g - 0.001) * tall[i]!);
        expect(step).toBeGreaterThan(1);
        expect(step).toBeLessThan(1.26);
      });
  });
});

describe('its body shows how it is fed', () => {
  it('gets fat when it is fed though it is not hungry', () => {
    const sim = sims(), P = sim.S.pet!;
    for (let m = 0; m < 12; m++) {
      P.need.food = Math.min(P.need.food, 85);
      feedPet(sim);
      run(sim, 60);
    }
    expect(P.fat).toBeGreaterThan(0.5);
    expect(bodyWord(P)).toMatch(/plump|fat/i);
  });
  it('does not when it is fed because it is hungry', () => {
    const sim = sims(), P = sim.S.pet!;
    for (let m = 0; m < 12; m++) {
      if (P.need.food < 45) feedPet(sim);
      run(sim, 60);
    }
    expect(Math.abs(P.fat ?? 0)).toBeLessThan(0.15);
  });
  it('gets thin when it goes hungry, and fills out in minutes once it is fed', () => {
    const sim = sims(), P = sim.S.pet!;
    run(sim, 900, (p) => { p.need.food = 0; });
    expect(P.fat).toBeLessThan(-0.6);
    expect(bodyWord(P)).toMatch(/thin|starved/i);
    run(sim, 480, (p) => { p.need.food = 60; });
    expect(P.fat).toBeGreaterThan(-0.15);
  });
  it('burns fat off, sooner when it is kept busy', () => {
    const left = (busy: boolean) => {
      const sim = sims(), P = sim.S.pet!;
      P.fat = 1;
      P.mode = busy ? 'follow' : 'stay';
      P.post = [P.x, P.y];
      let k = 0;
      run(sim, 400, (p) => {
        p.need = { food: 60, energy: 90, fun: 90 };
        if (busy) sim.handGround = [20 + Math.cos((k += 0.02)) * 9, 20 + Math.sin(k) * 9];
      });
      return P.fat!;
    };
    expect(left(true)).toBeLessThan(left(false) - 0.15);
  });
});

describe('its body shows how it is worked', () => {
  it('gets strong when it is walked, and soft tied to a stake', () => {
    const walked = sims(), tied = sims();
    let k = 0;
    walked.S.pet!.mode = 'follow';
    run(walked, 1200, () => { walked.handGround = [20 + Math.cos((k += 0.02)) * 9, 20 + Math.sin(k) * 9]; });
    tied.S.pet!.mode = 'stay';
    tied.S.pet!.post = [20, 20];
    run(tied, 1200, (p) => { p.act = null; p.calm = 5; });
    expect(walked.S.pet!.brawn).toBeGreaterThan(0.45);
    expect(tied.S.pet!.brawn).toBeLessThan(-0.3);
    expect(bodyWord(walked.S.pet!)).toMatch(/strong/i);
    expect(bodyWord(tied.S.pet!)).toMatch(/soft/i);
  });
  it('does not get strong from being stroked in the middle of a dance', () => {
    const sim = sims(), P = sim.S.pet!;
    P.act = { id: 'dance', tx: P.x, ty: P.y, go: 0, ph: 'do', t: 5 } as Pet['act'];
    run(sim, 60, () => { sim.petting = 0.35; });
    expect(P.act?.id).toBe('dance');
    expect(P.brawn ?? 0).toBeLessThanOrEqual(0);
  });
  it('left to itself it stays much as it was', () => {
    const ends = (['sheep', 'monkey', 'chicken'] as const).map((kind, i) => {
      const sim = sims(kind, 9 + i);
      for (let h = 0; h < 5; h++) newHome(sim, 24 + h * 3, 24, 1); // (somebody to help, dance for and tease)
      run(sim, 2400);
      return sim.S.pet!;
    });
    for (const P of ends) {
      expect(Math.abs(P.brawn ?? 0), P.kind).toBeLessThan(0.3);
      expect(Math.abs(P.fat ?? 0), P.kind).toBeLessThan(0.2);
    }
  }, 30_000);
});

describe('what its body changes', () => {
  it('a strong one covers more ground than a fat one', () => {
    const far = (fat: number, brawn: number) => {
      const sim = sims(), P = sim.S.pet!;
      P.mode = 'follow';
      P.xp = 100;
      P.act = null;
      P.calm = 0;
      const x = P.x;
      run(sim, 3, (p) => { p.fat = fat; p.brawn = brawn; sim.handGround = [60, 20]; });
      return tdist(P.x, P.y, x, 20);
    };
    expect(far(0, 1)).toBeGreaterThan(far(0, 0) * 1.05);
    expect(far(1, 0)).toBeLessThan(far(0, 0) * 0.9);
  });
  it('is saved, and an older save has an ordinary body', () => {
    const sim = sims(), P = sim.S.pet!;
    P.fat = 0.7;
    P.brawn = -0.4;
    expect(deserialize(serialize(sim.S))!.pet).toMatchObject({ fat: 0.7, brawn: -0.4 });
    delete P.fat;
    delete P.brawn;
    expect(bodyWord(deserialize(serialize(sim.S))!.pet!)).toBe('');
  });
});
