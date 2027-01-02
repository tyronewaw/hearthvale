import { describe, expect, it } from 'vitest';
import { newRival } from '../sim/rival';
import type { State, Trip, Vill } from '../sim/world';
import { alarm, badge, redCount, redLabel, redMood, redPerson } from './redtalk';

const S = (temper: number, o: object = {}) => ({ rival: newRival({ temper, ...o }), vills: [] as Vill[], below: [], flying: [], held: null, homes: [], t: 0 }) as unknown as State;
const who = (trip?: Partial<Trip>) => ({ tribe: 1, type: 'settler', trip }) as unknown as Vill;

describe('the horn on the screen', () => {
  it('sounds when they set out, is quiet on the long road, and comes back as they near your store', () => {
    const s = S(-90, { raid: { t: 2, n: 1, from: -1, turned: 0, said: false } }), v = Object.assign(who({ why: 'raid', st: 'go', got: 0 }), { x: 90, y: 20 });
    s.vills.push(v);
    s.structs = [{ k: 'hearth', x: 20, y: 20, tribe: 0 }] as never;
    expect(alarm(s)).toEqual([v]);
    s.rival!.raid!.t = 30;
    expect(alarm(s)).toEqual([]);
    v.x = 34;
    expect(alarm(s)).toEqual([v]);
  });
});

describe('words about the Red tribe', () => {
  it('the row says how they feel, and raiders come before all else', () => {
    expect(redLabel(S(-5))).toBe('Red tribe');
    expect(redLabel(S(-20))).toBe('Red tribe, envious');
    expect(redLabel(S(-40))).toBe('Red tribe, angry');
    expect(redLabel(S(-90))).toBe('Red tribe, full of hate');
    expect(redLabel(S(60))).toBe('Red tribe, friends');
    expect(redLabel(S(-5, { fest: 9 }))).toBe('Red tribe, celebrating');
    const war = S(-90, { raid: { t: 0, n: 4, from: 4, turned: 0, said: false } });
    expect(redLabel(war)).toBe('Red tribe, full of hate');
    war.vills.push(who({ why: 'raid', st: 'go' }));
    expect(redLabel(war)).toBe('Raiders are coming');
    expect(redCount(war)).toBe(1);
    expect(redCount(S(0))).toBe(0); // (nobody at all lives in this world)
  });
  it('the badge points at those still coming, then at those with your food, then at nobody', () => {
    const s = S(-90), [a, b, c] = [who({ why: 'raid', st: 'go', got: 0 }), who({ why: 'raid', st: 'home', got: 6 }), who({ why: 'raid', st: 'home', got: 0 })];
    s.vills.push(a, b, c);
    expect(badge(s)).toEqual([a]);
    expect(redLabel(s)).toBe('Raiders, 1 with your food');
    expect(redCount(s)).toBe(2);
    a.trip!.st = 'home';
    expect(badge(s)).toEqual([b]);
    expect(redLabel(s)).toBe('Raiders have your food');
    b.trip!.got = 0;
    expect(badge(s)).toEqual([]);
  });
  it('tells every kind of Red tribe temper apart, and says what it means for you', () => {
    const all = [-90, -40, -20, 0, 60].map((t) => redMood(S(t)));
    expect(new Set(all).size).toBe(5);
    expect(all[0]).toMatch(/hate/i);
    expect(all[4]).toMatch(/gift|food/i);
  });
  it('a raider, a raider with your food, a guest and the elder are not just wanderers', () => {
    const lines = [who({ why: 'raid', st: 'go', got: 0 }), who({ why: 'raid', st: 'home', got: 9 }), who({ why: 'raid', st: 'home', got: 0 }), who({ why: 'gift', st: 'go', got: 8 }), who({ why: 'talk', st: 'stay', got: 0 })].map((v) => redPerson(v, true)!);
    expect(new Set(lines).size).toBe(5);
    expect(lines[1]).toContain('9 of your food');
    expect(redPerson(who(), true)).toBeNull();
    expect(redPerson(who({ why: 'back', got: 0 }), true)).toMatch(/way home/);
    expect(redPerson(who({ why: 'back', got: 8 }), true)).toMatch(/you gave/);
  });
  it('only says you can pick them up where your hand reaches', () => {
    const laden = who({ why: 'raid', st: 'home', got: 9 }), coming = who({ why: 'raid', st: 'go' });
    expect(redPerson(laden, true)).toMatch(/Pick them up/);
    expect(redPerson(laden, false)).not.toMatch(/Pick them up/);
    expect(redPerson(coming, true)).toMatch(/pick them up/i);
    expect(redPerson(coming, false)).not.toMatch(/pick them up/i);
  });
});
