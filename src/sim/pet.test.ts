import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { HABITS, SNATCH, alignment, mkPet, petHolds, petPulls, petStage, roomOf, startAct, teach, watchLearn, type Habit } from './pet';
import { petSize } from './raise';
import { Sim } from './sim';
import { centreX, centreY, girthOf, mkV, newHome } from './village';
import { emptyState } from './worldgen';
import { N, TICK, idx, tdist, wd } from './world';

function petSim(kind: 'sheep' | 'monkey' | 'chicken' = 'sheep', x = 20, y = 20): Sim {
  const S = emptyState(9);
  S.h.fill(2);
  const sim = new Sim(S);
  sim.choosePet(kind, 'Testy', x, y);
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number) => {
  for (let i = 0; i < seconds / TICK; i++) sim.tick();
};

describe('teaching (stroke / scold within 20 s)', () => {
  it('a stroke straight after a habit strengthens it', () => {
    const sim = petSim(), P = sim.S.pet!;
    P.last = { id: 'dance', t: sim.S.t - 5 };
    const w0 = P.w.dance;
    expect(teach(sim, true)).toBe('dance');
    expect(P.w.dance).toBeCloseTo(w0 * (1 + 0.4 * 1.3)); // baby learns 30% faster
    expect(sim.S.stat.taught).toBe(1);
  });

  it('too late (over 20 s) teaches nothing', () => {
    const sim = petSim(), P = sim.S.pet!;
    P.last = { id: 'dance', t: sim.S.t - BALANCE.teachWindow - 1 };
    const before = { ...P.w };
    expect(teach(sim, true)).toBeNull();
    expect(P.w).toEqual(before);
  });

  it('a scold after mischief weakens it (never below 0.1), and a scold for nothing hurts its feelings', () => {
    const sim = petSim(), P = sim.S.pet!;
    for (let i = 0; i < 20; i++) {
      P.last = { id: 'mischief', t: sim.S.t };
      teach(sim, false);
    }
    expect(P.w.mischief).toBeCloseTo(0.1);
    const love = P.love;
    sim.S.t += BALANCE.teachWindow + 1; // (a good while later)
    teach(sim, false);
    expect(P.love).toBeLessThan(love);
    expect(sim.drain().some((e) => e.k === 'toast' && /hurt/.test(e.msg))).toBe(true);
  });

  it('habits cap at 5 and the monkey learns 50% faster', () => {
    const a = petSim('sheep'), b = petSim('monkey');
    for (const sim of [a, b]) {
      sim.S.pet!.xp = BALANCE.petYoung; // not a baby
      sim.S.pet!.last = { id: 'help', t: sim.S.t };
      teach(sim, true);
    }
    expect(a.S.pet!.w.help).toBeCloseTo(1.4);
    expect(b.S.pet!.w.help).toBeCloseTo(1.6);
    for (let i = 0; i < 30; i++) {
      b.S.pet!.last = { id: 'help', t: b.S.t };
      teach(b, true);
    }
    expect(b.S.pet!.w.help).toBe(5);
  });

  it('alignment: kind when helpful habits outweigh mischief', () => {
    const P = mkPet('sheep', 'x', 0, 0);
    expect(alignment(P)).toBeCloseTo(0);
    for (const h of ['help', 'plant', 'dance'] as Habit[]) P.w[h] = 3;
    expect(alignment(P)).toBeGreaterThan(0.6);
  });
});

describe('learning tricks by watching', () => {
  it('two sightings within 10 tiles teach a trick; far away it sees nothing', () => {
    const sim = petSim('sheep', 5, 5), P = sim.S.pet!;
    watchLearn(sim, 'water', 40, 40);
    expect(P.seen.water).toBe(0);
    watchLearn(sim, 'water', N - 2, 5); // 7 tiles away, across the seam
    expect(P.seen.water).toBe(1);
    expect(P.tricks).toEqual([]);
    watchLearn(sim, 'water', 8, 5);
    expect(P.tricks).toEqual(['water']);
  });
});

describe('growth and needs', () => {
  it('grows from baby to young at 40 xp and to grand at 160', () => {
    const P = mkPet('chicken', 'x', 0, 0);
    expect(petStage(P)).toBe(0);
    P.xp = BALANCE.petYoung - 0.01;
    expect(petStage(P)).toBe(0);
    P.xp = BALANCE.petYoung;
    expect(petStage(P)).toBe(1);
    P.xp = BALANCE.petGrand;
    expect(petStage(P)).toBe(2);
  });

  it('gets hungry and bored over time but nothing ever drops below zero (nobody dies)', () => {
    const sim = petSim(), P = sim.S.pet!;
    const f0 = P.need.food;
    run(sim, 10);
    expect(P.need.food).toBeLessThan(f0);
    P.need.food = P.need.fun = P.need.energy = 0;
    run(sim, 30);
    for (const v of Object.values(P.need)) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('habit weights only ever stay within 0.1..5', () => {
    const sim = petSim();
    run(sim, 300);
    for (const h of HABITS) {
      expect(sim.S.pet!.w[h]).toBeGreaterThanOrEqual(0.1);
      expect(sim.S.pet!.w[h]).toBeLessThanOrEqual(5);
    }
  });
});

describe('leash', () => {
  it('Follow walks to the hand, the short way round the planet', () => {
    const sim = petSim('monkey', N - 3, 30), P = sim.S.pet!;
    sim.setLeash('follow');
    sim.handGround = [2, 30];
    run(sim, 6);
    expect(P.x).toBeLessThan(5); // crossed the seam instead of walking 120 tiles back
  });

  it('Send makes it go to a spot and stay there', () => {
    const sim = petSim('chicken', 10, 10), P = sim.S.pet!;
    sim.sendPet(16, 12);
    expect(P.mode).toBe('stay');
    run(sim, 8);
    expect(Math.hypot(P.x - 16, P.y - 12)).toBeLessThan(6);
  });
});

describe('taking its time', () => {
  it('stands about for a good while between one thing and the next, and is busy for less than half its day', () => {
    for (const kind of ['sheep', 'monkey', 'chicken'] as const) {
      const sim = petSim(kind), P = sim.S.pet!;
      sim.S.food = 500;
      let still = 0, calm = 0, starts = 0, was: unknown = null, n = 0;
      for (let i = 0; i < 600 / TICK; i++) {
        sim.tick();
        n++;
        if (!P.act) calm++;
        if (!P.mv) still++;
        if (P.act && P.act !== was) starts++;
        was = P.act;
      }
      expect(calm / n).toBeGreaterThan(0.3);
      expect(still / n).toBeGreaterThan(0.55);
      expect(starts).toBeLessThan(600 / 9);
    }
  });

  it('comes at once when the leash calls, rest or no rest', () => {
    const sim = petSim('monkey', 20, 20), P = sim.S.pet!;
    P.act = null;
    P.calm = 60;
    sim.setLeash('follow');
    sim.handGround = [28, 20];
    run(sim, 3);
    expect(P.x).toBeGreaterThan(21.5);
  });

  it('lies down and dances clear of the walls, whole body and all', () => {
    for (const [stage, xp] of [[0, 0], [1, 60], [2, 200]] as const) {
      const sim = petSim('monkey', 20, 20), P = sim.S.pet!;
      P.xp = xp;
      P.stage = stage;
      newHome(sim, 20, 20, 0);
      newHome(sim, 22, 20, 0);
      for (const id of ['sleep', 'dance', 'wander'] as const) {
        startAct(sim, id);
        for (const b of sim.S.homes) {
          const [bx, by, g] = girthOf(b);
          expect(tdist(P.act!.tx, P.act!.ty, bx, by)).toBeGreaterThanOrEqual(g + roomOf(P));
        }
      }
    }
  });
});

describe('walking round buildings', () => {
  const shed = (sim: Sim, x: number, y: number) => {
    expect(sim.build('hearth', x, y)).toBe(true);
    const s = sim.S.structs.at(-1)!;
    return [centreX(s), centreY(s)] as const;
  };

  it('goes round a building in its way, at every size, and still gets there', () => {
    for (const [stage, xp] of [[0, 0], [1, 60], [2, 200]] as const) {
      const sim = petSim('sheep', 20, 24), P = sim.S.pet!, [cx, cy] = shed(sim, 25, 23);
      P.xp = xp;
      P.stage = stage;
      sim.sendPet(32, 24);
      let near = 99;
      for (let i = 0; i < 400 && tdist(P.x, P.y, 32.5, 24.5) > 1; i++) {
        sim.tick();
        near = Math.min(near, tdist(P.x, P.y, cx, cy));
      }
      expect(near).toBeGreaterThan(1.1);
      expect(tdist(P.x, P.y, 32.5, 24.5)).toBeLessThan(1.1);
    }
  });

  it('stops at the wall when what it wants is inside', () => {
    const sim = petSim('sheep', 20, 24), P = sim.S.pet!, [cx, cy] = shed(sim, 25, 23);
    P.xp = 200;
    P.stage = 2;
    P.act = { id: 'eat', ph: 'go', tx: cx, ty: cy, t: 5, go: 0, tile: [25, 23], store: true };
    let near = 99;
    for (let i = 0; i < 100 && P.act?.ph === 'go'; i++) {
      sim.tick();
      near = Math.min(near, tdist(P.x, P.y, cx, cy));
    }
    expect(near).toBeGreaterThan(1.3);
    expect(P.act?.ph).toBe('do');
  });
});

describe('what it does, step by step', () => {
  const until = (sim: Sim, done: () => boolean, seconds = 40) => {
    for (let i = 0; i < seconds / TICK && !done(); i++) sim.tick();
    expect(done()).toBe(true);
  };

  it('the monkey takes hold of somebody, throws them the way it faces, and laughs about it', () => {
    const sim = petSim('monkey', 20, 20), S = sim.S, P = S.pet!, v = mkV(sim, 'settler', 23, 20);
    S.vills.push(v);
    startAct(sim, 'mischief');
    expect(P.act).toMatchObject({ id: 'mischief', v: v.id });
    until(sim, () => P.act?.ph === 'do');
    expect(petHolds(S)).toBeNull(); // still bending down for them
    until(sim, () => petHolds(S) === v.id);
    expect(P.act!.t).toBeLessThanOrEqual(SNATCH);
    expect(tdist(v.x, v.y, P.x, P.y)).toBeLessThan(1e-6);
    let launch: { vx: number; vz: number } | undefined;
    until(sim, () => {
      launch ??= sim.drain().find((e) => e.k === 'launch') as typeof launch;
      return !!launch;
    });
    expect(Math.cos(Math.atan2(launch!.vz, launch!.vx) - P.face)).toBeGreaterThan(Math.cos(0.41));
    expect(petHolds(S)).toBeNull();
    // it's done, and can be scolded for it, while it holds its belly
    expect(P.act).toMatchObject({ id: 'mischief', step: 1 });
    expect(P.last?.id).toBe('mischief');
    const act = P.act;
    run(sim, BALANCE.petGloat + 0.2);
    expect(P.act).not.toBe(act);
  });

  it('a monkey big enough pulls up the very tree it walked to', () => {
    const sim = petSim('monkey', 20, 20), S = sim.S, P = S.pet!, t = idx(23, 20);
    S.tree[t] = 1;
    P.xp = BALANCE.petYoung + 1;
    P.stage = 1;
    startAct(sim, 'help');
    expect(petPulls(S)).toBe(-1);
    until(sim, () => P.act?.ph === 'do');
    expect(petPulls(S)).toBe(t);
    until(sim, () => petPulls(S) === -1, 6);
    expect(S.tree[t]).toBe(0);
  });

  it('gets to its feet before it does anything else after a sleep, and when it is woken', () => {
    const sim = petSim('sheep'), P = sim.S.pet!;
    startAct(sim, 'sleep');
    until(sim, () => P.act?.id === 'sleep' && P.act.ph === 'do');
    P.need.energy = 99.5;
    sim.tick();
    expect(P.act).toMatchObject({ id: 'sleep', step: 1 });
    run(sim, BALANCE.petRise[2]! + 0.2);
    expect(P.act?.id === 'sleep' && !!P.act.step).toBe(false);
    P.act = { id: 'sleep', ph: 'do', tx: P.x, ty: P.y, t: 999, go: 0, tile: [20, 20] };
    sim.scold();
    expect(P.act).toMatchObject({ id: 'sleep', step: 1 });
  });

  it('the hen walks right up to the wall of the home it pecks, and faces it', () => {
    for (const [stage, xp] of [[0, 0], [1, BALANCE.petYoung + 1], [2, BALANCE.petGrand + 1]] as const) {
      const sim = petSim('chicken', 20, 20), S = sim.S, P = S.pet!, b = newHome(sim, 25, 21, 6), [cx, cy, girth] = girthOf(b);
      P.xp = xp;
      P.stage = stage;
      startAct(sim, 'mischief');
      expect(P.act).toMatchObject({ id: 'mischief', b: b.id });
      until(sim, () => P.act?.ph === 'do');
      const k = petSize(P);
      expect(tdist(P.x, P.y, cx, cy) - girth).toBeLessThan(0.62 * k);
      expect(Math.cos(P.face - Math.atan2(wd(P.y, cy), wd(P.x, cx)))).toBeGreaterThan(0.97);
    }
  });
});
