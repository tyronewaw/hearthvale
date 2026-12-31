import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { landGoal, mark, stepLand } from './land';
import { bornAgo } from './people';
import { deserialize, serialize } from './save';
import { Sim } from './sim';
import { feeling } from './belief';
import { influenceField, newHome, placeStruct } from './village';
import { DAY, N, TICK, idx, tdist, wd, type State, type Vill } from './world';
import { emptyState } from './worldgen';

/** A level world with a Hearth and two homes: one of them across the seam. */
function village() {
  const S = emptyState(4);
  S.h.fill(2);
  const sim = new Sim(S);
  placeStruct(sim, 'hearth', 20, 20, 1);
  S.food = S.wood = 300;
  S.newIn = 1e9;
  S.t = DAY * 0.4;
  const a = newHome(sim, 0, 60, 2), b = newHome(sim, 14, 60, 2);
  sim.drain();
  const feel = (h: { id: number }, bel: number, lean: number) => S.vills.filter((v) => v.home === h.id).forEach((v) => Object.assign(v, { bel, lean }));
  return { sim, S, a, b, feel };
}

/** The same sum done the long way round, tile by tile, with nothing remembered: what `landGoal` must always come to. */
function longWay(S: State): Float32Array {
  const love = new Float32Array(N * N), dread = new Float32Array(N * N), red = influenceField(S, 1), ours = S.vills.filter((v) => v.tribe === 0), mean = (l: Vill[]) => l.reduce((n, v) => n + feeling(v), 0) / l.length;
  const put = (cx: number, cy: number, r: number, f: number) => {
    for (let t = 0; t < N * N; t++) {
      const k = Math.abs(f) * 100 * Math.min(1, Math.max(0, (1 - Math.hypot(wd(cx, (t % N) + 0.5), wd(cy, Math.floor(t / N) + 0.5)) / r) * 2.2)), to = f > 0 ? love : dread;
      if (k > to[t]!) to[t] = k;
    }
  };
  for (const b of S.homes) { const l = ours.filter((v) => v.home === b.id); if (b.tribe === 0 && l.length) put(b.x + 0.5, b.y + 0.5, 3.5 + b.lv, mean(l)); }
  for (const s of S.structs) if (s.tribe === 0) put(s.x + (s.sz ?? 1) / 2, s.y + (s.sz ?? 1) / 2, s.k === 'hearth' ? 7 : 4, mean(ours));
  return love.map((l, t) => (red[t]! > -1 || Math.abs(l - dread[t]!) < 12 ? 0 : l > dread[t]! ? l : -dread[t]!));
}

describe('the land', () => {
  it('comes out the same however it is worked out, with homes of every size, both tribes and the seam in it', () => {
    const { sim, S } = village();
    for (const [x, y, lv, red] of [[N - 2, N - 3, 6, 0], [24, 26, 4, 0], [30, 24, 5, 1], [18, 27, 3, 0], [90, 90, 1, 0]] as const) {
      const h = newHome(sim, x, y, 2);
      h.lv = lv;
      if (red) { h.tribe = 1; S.vills.forEach((v) => { if (v.home === h.id) v.tribe = 1; }); }
    }
    placeStruct(sim, 'shrine', 28, 16, 1);
    S.rival = { ...(S.rival ?? {}) } as State['rival'];
    S.vills.forEach((v, i) => Object.assign(v, { bel: 60 + ((i * 37) % 40), lean: S.homes.findIndex((h) => h.id === v.home) % 2 ? -0.9 : 0.8 }));
    const a = landGoal(S), b = longWay(S);
    expect(b.some((x) => x > 20) && b.some((x) => x < -20)).toBe(true);
    let worst = 0;
    for (let t = 0; t < a.length; t++) worst = Math.max(worst, Math.abs(a[t]! - b[t]!));
    expect(worst).toBeLessThan(1e-3);
    // and again, so nothing left over from the last time gets in
    S.vills.forEach((v) => (v.lean = -v.lean));
    const c = landGoal(S), d = longWay(S);
    expect(c.every((x, t) => Math.abs(x - d[t]!) < 1e-3)).toBe(true);
  });

  it('stays plain while nobody has made up their mind, or hardly believes', () => {
    const { S, a, feel } = village();
    expect(landGoal(S).every((x) => x === 0)).toBe(true);
    feel(a, BALANCE.doubt, 1);
    expect(landGoal(S).every((x) => x === 0)).toBe(true);
  });

  it('takes on the feeling of the home it lies round, across the seam too, with plain ground between', () => {
    const { S, a, b, feel } = village();
    feel(a, 80, 0.8);
    feel(b, 80, -0.8);
    const g = landGoal(S);
    expect(g[idx(0, 60)]).toBeGreaterThan(50);
    expect(g[idx(-2, 60)]).toBeGreaterThan(20);
    expect(g[idx(14, 60)]).toBeLessThan(-50);
    expect(g[idx(7, 90)]).toBe(0);
  });

  it('changes a point at a time, forgets slowly, and turns quickly', () => {
    const { sim, S, a, feel } = village(), t = idx(0, 60);
    feel(a, 100, 1);
    for (let i = 0; i < 20; i++) stepLand(sim, 1);
    expect(S.land[t]).toBe(20);
    feel(a, 0, 1);
    for (let i = 0; i < 20; i++) { S.t += 1; stepLand(sim, 1); }
    expect(S.land[t]).toBe(20 - 20 / BALANCE.land.fade);
    feel(a, 100, -1);
    for (let i = 0; i < 40; i++) stepLand(sim, 1);
    expect(S.land[t]).toBeLessThan(-15);
  });

  it('is marked by deeds, and kept in the save; older saves start plain', () => {
    const { sim, S } = village();
    mark(sim, 70, 70, 2, -1);
    expect(S.land[idx(70, 70)]).toBeLessThan(-20);
    expect(deserialize(serialize(S))!.land).toEqual(S.land);
    const old = JSON.parse(serialize(S));
    delete old.land;
    for (const v of old.vills) delete v.lean;
    const o = deserialize(JSON.stringify(old))!;
    expect(o.land.every((x) => x === 0)).toBe(true);
    expect(o.vills.every((v) => v.lean === 0)).toBe(true);
  });
});

describe('breaking a home', () => {
  const raised = (sure: boolean) => {
    const v = village();
    v.sim.sandbox = true;
    v.feel(v.a, 80, 0);
    return { ...v, folk: v.S.vills.filter((o) => o.home === v.a.id), did: v.sim.useTool('raise', 0, 60, false, sure) };
  };

  it('is foreseen without touching the land, and a held button never does it', () => {
    const { sim, S, a } = village(), was = S.h.slice();
    expect(sim.wouldWreck('raise', 0, 60)).toEqual([a]);
    expect(sim.wouldWreck('raise', 40, 90)).toEqual([]);
    expect(S.h).toEqual(was);
    const r = raised(false);
    expect(r.did).toBe(false);
    expect(r.S.homes).toContain(r.a);
  });

  it('costs you dearly with the family, and leaves its mark', () => {
    const { S, a, folk, did } = raised(true);
    expect(did).toBe(true);
    expect(S.homes).not.toContain(a);
    expect(folk.length).toBeGreaterThan(0);
    for (const v of folk) {
      expect(v.bel).toBe(80 - BALANCE.harm.wreck);
      expect(v.lean).toBeLessThan(0);
    }
    expect(S.nature).toBeLessThan(0);
    expect(S.land[idx(0, 60)]).toBeLessThan(0);
  });
});

describe('the hand among them', () => {
  const watch = (lean: number) => {
    const { sim, S, a, feel } = village(), v = S.vills.find((o) => o.home === a.id)!;
    feel(a, 95, lean);
    Object.assign(v, { in: false, x: 1.5, y: 62.5, born: bornAgo(S, 30) });
    sim.handGround = [2.6, 63.4];
    let greeted = false;
    for (let i = 0; i < 12 / TICK; i++) {
      v.in = false;
      sim.tick();
      greeted ||= v.hail > 0;
    }
    return { greeted, d: tdist(v.x, v.y, 2.6, 63.4) };
  };
  it('those who love you greet it and gather round; those who fear you keep back', () => {
    const love = watch(1), dread = watch(-1);
    expect(love.greeted && dread.greeted).toBe(true);
    expect(love.d).toBeLessThan(2.6);
    expect(dread.d).toBeGreaterThan(2.9);
  });
});
