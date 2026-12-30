import { beforeAll, describe, expect, it } from 'vitest';
import { BIG, SMALL, setSize } from './world';

// the size is settled before the rest of the game loads, as in src/boot.ts
let W: typeof import('./world'), G: typeof import('./worldgen'), T: typeof import('./terrain'), V: typeof import('./save'), M: typeof import('./sim'), P: typeof import('./village');
let small = '';
beforeAll(async () => {
  M = await import('./sim');
  V = await import('./save');
  small = V.serialize(M.Sim.newWorld(9).S);
  setSize(BIG);
  [W, G, T, P] = await Promise.all([import('./world'), import('./worldgen'), import('./terrain'), import('./village')]);
});

describe('a big planet', () => {
  for (const seed of [1, 42, 7, 0xbeef]) {
    it(`seed ${seed}: broad continents, much of them level, with hills and mountains too`, () => {
      const S = G.generateWorld(seed), land = T.landTiles(S);
      expect(S.h.length).toBe(BIG * BIG);
      expect(T.slopeOk(S)).toBe(true);
      expect(land / BIG ** 2).toBeGreaterThan(0.35);
      expect(land / BIG ** 2).toBeLessThan(0.65);
      // the land we start on is as big as all the land of a small planet
      const home = G.landmasses(S)[0]!;
      expect(home.length).toBeGreaterThan(SMALL * SMALL * 0.5);
      let flat = 0, high = 0;
      for (let t = 0; t < BIG * BIG; t++) {
        if (S.h[t]! > 0 && T.tileFlat(S, t % BIG, (t / BIG) | 0)) flat++;
        if (S.h[t]! >= 6) high++;
      }
      expect(flat / land).toBeGreaterThan(0.45);
      expect(flat / land).toBeLessThan(0.9);
      expect(high).toBeGreaterThan(300);
    });
  }

  it('gives the Red tribe a home a good walk away', () => {
    const { Sim } = M;
    for (const seed of [3, 42]) {
      const S = Sim.newWorld(seed).S, h = P.rivalHearth(S)!, d = W.tdist(h.x, h.y, S.start[0], S.start[1]);
      expect(d).toBeGreaterThan(50);
      expect(d).toBeLessThan(95);
    }
  });

  it('always has a wood near the first homes, and room beside it', () => {
    for (let s = 1; s <= 24; s++) {
      const S = M.Sim.newWorld(s * 7919).S, [sx, sy] = S.start;
      let trees = 0, close = 0;
      S.tree.forEach((k, t) => { if (k) { const d = W.tdist(W.ix(t), W.iy(t), sx, sy); if (d < 20) trees++; if (d < 6) close++; } });
      expect(trees).toBeGreaterThan(34);
      expect(close).toBeLessThan(12);
    }
  });

  it('comes back from a save just as it was, and the save is small', () => {
    const sim = M.Sim.newWorld(42);
    for (let i = 0; i < 300; i++) sim.tick();
    const raw = V.serialize(sim.S), S = V.deserialize(raw)!;
    for (const k of ['h', 'land', 'tree', 'flower', 'rock'] as const) expect(Buffer.from(S[k].buffer as ArrayBuffer).equals(Buffer.from(sim.S[k].buffer as ArrayBuffer))).toBe(true);
    // (there is room in the browser for about five million characters, and up to four copies are kept)
    expect(raw.length).toBeLessThan(260_000);
  });

  it('can look at, check and write down a world of another size, but not play it', () => {
    const S = V.deserialize(small)!;
    const was = JSON.parse(small), now = JSON.parse(V.serialize(S));
    for (const k of ['n', 'h', 'tree', 'flower', 'rock', 'start']) expect(JSON.stringify(now[k]) === JSON.stringify(was[k])).toBe(true);
    expect(now.vills.length).toBe(was.vills.length);
    expect(V.starts(S, (s) => { const sim = new M.Sim(s); for (let i = 0; i < 50; i++) sim.tick(); return T.slopeOk(s); })).toBe(true);
    expect(W.N).toBe(BIG);
    expect(V.deserialize(small)!.h.length).toBe(SMALL * SMALL);
    const at = new Map([['hearthvale-v3', small]]), shelf = { getItem: (k: string) => at.get(k) ?? null, setItem: (k: string, v: string) => void at.set(k, v), removeItem: (k: string) => void at.delete(k) };
    expect(V.openSave(shelf)).toEqual({ S: null, was: 'other size', safe: true });
    at.set('hearthvale-v3-good', small);
    expect(V.lastGood(shelf)).toBeNull();
    expect(V.goodOfOtherSize(shelf)).toBe(SMALL);
  });
});
