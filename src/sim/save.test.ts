import { describe, expect, it } from 'vitest';
import { GOOD_2, GOOD_KEY, LOST_KEY, OLD_KEY, SAVE_KEY, deserialize, keepSave, lastGood, openSave, serialize } from './save';
import { Sim } from './sim';
import { DAY, TICK } from './world';

describe('save / load', () => {
  it('round-trips a living village', () => {
    const sim = Sim.newWorld(21);
    sim.sandbox = true;
    const [sx, sy] = sim.S.start;
    sim.useTool('raise', sx + 8, sy + 8);
    for (let i = 0; i < 900 / TICK / 10; i++) sim.tick();
    const json = serialize(sim.S);
    const S2 = deserialize(json)!;
    expect(S2).not.toBeNull();
    expect(Buffer.from(S2.h.buffer).equals(Buffer.from(sim.S.h.buffer))).toBe(true);
    expect(Buffer.from(S2.tree).equals(Buffer.from(sim.S.tree))).toBe(true);
    expect(S2.homes).toEqual(sim.S.homes);
    expect(S2.structs).toEqual(sim.S.structs);
    expect(S2.vills.map((v) => v.id)).toEqual(sim.S.vills.map((v) => v.id));
    expect(S2.t).toBe(sim.S.t);
    expect(S2.rngState).toBe(sim.S.rngState);
    // and it plays on
    const sim2 = new Sim(S2);
    for (let i = 0; i < 50; i++) sim2.tick();
    expect(sim2.S.t).toBeGreaterThan(sim.S.t);
  });

  it('puts a held villager back down', () => {
    const sim = Sim.newWorld(3);
    const v = sim.S.vills[0]!;
    sim.grab(v.id);
    const S2 = deserialize(serialize(sim.S))!;
    expect(S2.held).toBeNull();
    expect(S2.vills.some((o) => o.id === v.id)).toBe(true);
  });

  it('rejects other saves', () => {
    expect(deserialize('nope')).toBeNull();
    expect(deserialize(JSON.stringify({ v: 2, h: [] }))).toBeNull();
  });
});

describe('older and broken saves', () => {
  const shelf = (raw: string | null, room = Infinity) => {
    const m = new Map<string, string>(raw === null ? [] : [[SAVE_KEY, raw]]);
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (m.size >= room) throw new Error('full'); m.set(k, v); }, removeItem: (k: string) => void m.delete(k) };
  };
  const older = (food = 5) => {
    const o = JSON.parse(serialize(Sim.newWorld(3).S)) as Record<string, unknown>;
    delete o.fam;
    return JSON.stringify({ ...o, food });
  };

  it('today\'s save opens with nothing copied', () => {
    const at = shelf(serialize(Sim.newWorld(3).S)), got = openSave(at);
    expect(got).toMatchObject({ was: 'ours', safe: true });
    expect(got.S).not.toBeNull();
    expect(at.m.size).toBe(1);
    expect(openSave(shelf(null))).toEqual({ S: null, was: 'none', safe: true });
  });

  it('an older world is copied word for word before this version saves over it, once', () => {
    const raw = older(), at = shelf(raw), got = openSave(at);
    expect(got).toMatchObject({ was: 'older', safe: true });
    expect(got.S!.food).toBe(5);
    expect(at.m.get(OLD_KEY)).toBe(raw);
    openSave(at); // closed again before anything was saved
    expect(at.m.size).toBe(2);
    at.m.set(SAVE_KEY, older(9)); // another old world later: neither copy is lost
    openSave(at);
    expect(at.m.get(OLD_KEY)).toBe(raw);
    expect(at.m.get(`${OLD_KEY}-2`)).toBe(older(9));
  });

  it('a save it cannot read is kept, and never written over if there was no room to copy it', () => {
    const raw = older().slice(0, 900), at = shelf(raw);
    expect(openSave(at)).toEqual({ S: null, was: 'unreadable', safe: true });
    expect(at.m.get(LOST_KEY)).toBe(raw);
    const full = shelf(raw, 1);
    expect(openSave(full)).toEqual({ S: null, was: 'unreadable', safe: false });
    expect(full.m.get(SAVE_KEY)).toBe(raw);
    expect(openSave(shelf(older(), 1))).toMatchObject({ was: 'older', safe: false });
  });
});

describe('good copies', () => {
  /** A browser's store: so many characters in all, and no more. */
  const store = (room = Infinity) => {
    const m = new Map<string, string>();
    return { m, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k),
      setItem: (k: string, v: string) => {
        let n = v.length;
        for (const [q, x] of m) if (q !== k) n += x.length;
        if (n > room) throw new Error('full');
        m.set(k, v);
      } };
  };
  const days = (at: ReturnType<typeof store>, sim: Sim, ...list: number[]) => { for (const d of list) { sim.S.t = d * DAY; keepSave(at, sim.S); } };
  const day = (raw: string | undefined) => Math.round(deserialize(raw!)!.t / DAY);

  it('the last two are kept as the days go by', () => {
    const at = store(), sim = Sim.newWorld(3);
    days(at, sim, 1, 1.5, 2);
    expect([day(at.m.get(GOOD_KEY)), at.m.get(GOOD_2)]).toEqual([1, undefined]);
    days(at, sim, 3, 4, 5, 6);
    expect([day(at.m.get(GOOD_KEY)), day(at.m.get(GOOD_2)), day(at.m.get(SAVE_KEY))]).toEqual([5, 3, 6]);
  });

  it('a damaged world is never written over, and the last good one is there to go back to', () => {
    const at = store(), sim = Sim.newWorld(3);
    days(at, sim, 1, 3, 5);
    const torn = at.m.get(SAVE_KEY)!.slice(0, 5000);
    at.m.set(SAVE_KEY, torn);
    expect(openSave(at)).toEqual({ S: null, was: 'unreadable', safe: true });
    expect(at.m.get(LOST_KEY)).toBe(torn);
    expect(Math.round(lastGood(at)!.t / DAY)).toBe(5);
    at.m.set(GOOD_KEY, torn); // even if the copy is hurt too
    expect(Math.round(lastGood(at)!.t / DAY)).toBe(3);
    expect(lastGood(store())).toBeNull();
  });

  it('a world that reads but will not start counts as damaged', () => {
    const at = store(), sim = Sim.newWorld(3);
    days(at, sim, 1);
    expect(openSave(at, () => { throw new Error('no'); })).toMatchObject({ S: null, was: 'unreadable', safe: true });
  });

  it('where room is short the world itself is saved, and the copies go', () => {
    const sim = Sim.newWorld(3), one = serialize(sim.S).length, at = store(one * 2.5);
    days(at, sim, 1, 3);
    expect([day(at.m.get(SAVE_KEY)), at.m.has(GOOD_2)]).toEqual([3, false]);
    const tight = store(one * 1.5);
    days(tight, sim, 5, 7);
    expect(day(tight.m.get(SAVE_KEY))).toBe(7);
    expect(keepSave(store(100), sim.S)).toBe(false);
  });
});

describe('flying villagers', () => {
  it('count towards the population while airborne, and are kept by a save', () => {
    const sim = Sim.newWorld(5);
    const ours = sim.S.vills.filter((o) => o.tribe === 0), v = ours[0]!;
    const pop = ours.length;
    sim.grab(v.id);
    const obj = sim.release()!;
    expect(sim.S.flying).toHaveLength(1);
    sim.tick();
    expect(sim.S.popNow).toBe(pop);
    const S2 = deserialize(serialize(sim.S))!;
    expect(S2.vills.some((o) => o.id === v.id)).toBe(true);
    sim.landed(obj, 10, 10, true);
    expect(sim.S.flying).toHaveLength(0);
    expect(sim.S.vills.includes(v)).toBe(true);
  });
});
