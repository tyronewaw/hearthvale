import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { BULK, feedPet, lesson, lessonLeft, petStage, startAct, teach, wronged, type PetKind } from './pet';
import { Sim } from './sim';
import { girthOf, newHome } from './village';
import { emptyState } from './worldgen';
import { TICK, tdist } from './world';

function sims(kind: PetKind = 'sheep', x = 20, y = 20): Sim {
  const S = emptyState(9);
  S.h.fill(2);
  const sim = new Sim(S);
  sim.choosePet(kind, 'Testy', x, y);
  sim.drain();
  return sim;
}
const run = (sim: Sim, seconds: number, each?: (i: number) => void) => {
  for (let i = 0; i < seconds / TICK; i++) {
    sim.tick();
    each?.(i);
  }
};

describe('growing up takes about two hours', () => {
  it('no amount of fuss, food or lessons hurries it', () => {
    const sim = sims(), P = sim.S.pet!;
    sim.S.food = 1e6;
    for (let i = 0; i < 300; i++) {
      sim.stroke(1.5);
      feedPet(sim);
      sim.landed({ k: 'tree', tree: 1, at: 0 } as never, P.x, P.y, false);
    }
    expect(petStage(P)).toBe(0);
    expect(P.xp).toBeLessThan(BALANCE.petYoung / 3);
  });
  it('one that is looked after is fully grown in about two hours, one left alone takes twice as long', () => {
    const lives = [true, false].map((cared) => {
      const sim = sims(), P = sim.S.pet!;
      let young = 0, grand = 0;
      for (let m = 1; m < 300 && !grand; m++) {
        run(sim, 60);
        if (cared) sim.stroke(1.5);
        P.need.food = Math.max(P.need.food, 60);
        if (!young && petStage(P) === 1) young = m;
        if (petStage(P) === 2) grand = m;
      }
      return { young, grand };
    });
    expect(lives[0]!.young).toBeGreaterThan(20);
    expect(lives[0]!.young).toBeLessThan(45);
    expect(lives[0]!.grand).toBeGreaterThan(100);
    expect(lives[0]!.grand).toBeLessThan(140);
    expect(lives[1]!.grand).toBeGreaterThan(190);
  }, 60_000);
});

describe('one lesson for one act', () => {
  it('teaches it once, however often you rub while it is still at it', () => {
    const sim = sims(), P = sim.S.pet!;
    newHome(sim, 25, 20, 1);
    startAct(sim, 'dance');
    P.act!.ph = 'do';
    expect(lesson(sim.S)).toBe('dance');
    expect(teach(sim, true)).toBe('dance');
    const w = P.w.dance;
    expect(lesson(sim.S)).toBeNull();
    expect(teach(sim, true)).toBeNull();
    expect(P.w.dance).toBe(w);
    // nor again when it has finished
    P.act!.t = 0;
    run(sim, 1);
    expect(teach(sim, true)).toBeNull();
    expect(P.w.dance).toBe(w);
  });
  it('a bare pat is friendly but teaches nothing', () => {
    const sim = sims(), P = sim.S.pet!, love = P.love;
    P.last = { id: 'dance', t: sim.S.t };
    expect(teach(sim, true, BALANCE.petPat)).toBeNull();
    expect(P.w.dance).toBe(1);
    expect(P.love).toBeGreaterThan(love);
    expect(lesson(sim.S)).toBe('dance');
  });
  it('a second scold for the same thing does not say it did nothing wrong', () => {
    const sim = sims(), P = sim.S.pet!;
    P.last = { id: 'mischief', t: sim.S.t };
    teach(sim, false);
    sim.drain();
    teach(sim, false);
    expect(sim.drain().some((e) => e.k === 'toast' && /wasn't doing anything wrong/.test(e.msg))).toBe(false);
  });
});

describe('what it takes for itself', () => {
  const tree = (sim: Sim, dx: number) => {
    const before = sim.S.pet!.need.food;
    sim.landed({ k: 'tree', tree: 1, at: 0 } as never, sim.S.pet!.x + dx, sim.S.pet!.y, false);
    return sim.S.pet!.need.food > before;
  };
  it('only what touches it, at every age', () => {
    for (const xp of [0, BALANCE.petYoung, BALANCE.petGrand]) {
      const sim = sims(), P = sim.S.pet!;
      P.xp = xp;
      P.need.food = 30;
      expect(tree(sim, BULK[petStage(P)]! + 1.2)).toBe(false);
      expect(tree(sim, BULK[petStage(P)]! * 0.8)).toBe(true);
    }
  });
  it('nothing when it is full', () => {
    const sim = sims();
    sim.S.pet!.need.food = 97;
    expect(tree(sim, 0)).toBe(false);
  });
});

describe('Stay means stay', () => {
  it('never goes further than its rope, whatever it does there', () => {
    for (const kind of ['sheep', 'monkey', 'chicken'] as const) {
      const sim = sims(kind, 20, 20), S = sim.S, P = S.pet!;
      P.xp = BALANCE.petYoung;
      // a Hearth, a finished farm and homes well outside the circle
      S.structs.push({ id: S.uid++, kind: 'struct', k: 'hearth', x: 38, y: 20, prog: 1, tribe: 0 } as never, { id: S.uid++, kind: 'struct', k: 'farm', x: 20, y: 36, prog: 1, tribe: 0 } as never);
      sim.sendPet(20.5, 20.5);
      P.tricks = ['fest', 'water', 'build'];
      let far = 0;
      run(sim, 1, () => 0);
      run(sim, 900, () => (far = Math.max(far, tdist(P.x, P.y, 20.5, 20.5))));
      expect(far, kind).toBeLessThan(9);
    }
  }, 30_000);
});

describe('its body keeps out of the walls', () => {
  it('stands about clear of a home, at every age', () => {
    for (const xp of [0, BALANCE.petYoung, BALANCE.petGrand]) {
      const sim = sims('monkey', 20, 20), S = sim.S, P = S.pet!;
      for (const [x, y] of [[22, 20], [20, 23], [16, 19], [24, 25]] as const) newHome(sim, x, y, 1);
      P.xp = xp;
      let still = 0, inside = 0;
      run(sim, 600, () => {
        P.xp = xp;
        if (P.act || P.mv) return;
        still++;
        if (S.homes.some((b) => { const [bx, by, g] = girthOf(b); return tdist(P.x, P.y, bx, by) < g + BULK[petStage(P)]! - 0.02; })) inside++;
      });
      expect(still).toBeGreaterThan(200);
      expect(inside / still, `stage ${petStage(P)}`).toBeLessThan(0.05);
    }
  }, 30_000);
});

describe('how long is left to teach', () => {
  it('is all of it while it is at it, runs down afterwards, and is gone once taught', () => {
    const sim = sims(), P = sim.S.pet!;
    expect(lessonLeft(sim.S)).toBe(0);
    P.act = { id: 'mischief', ph: 'do', tx: P.x, ty: P.y, t: 5, tile: [20, 20], go: 0 };
    expect(lessonLeft(sim.S)).toBe(1);
    P.act = null;
    P.last = { id: 'mischief', t: sim.S.t - BALANCE.teachWindow / 4 };
    expect(lessonLeft(sim.S)).toBeCloseTo(0.75);
    teach(sim, false);
    expect(lessonLeft(sim.S)).toBe(0);
    expect(wronged(sim.S)).toBe(false);
    sim.S.t += BALANCE.teachWindow + 1;
    expect(wronged(sim.S)).toBe(true);
  });
});
