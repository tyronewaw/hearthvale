import { describe, expect, it } from 'vitest';
import type { Grave } from '../sim/world';
import { epitaph } from './epitaph';

const grave = (id: number, o: Partial<Grave>): Grave => ({ id, x: 0, y: 0, t: 0, sex: 0, age: 80, kids: 2, tribe: 0, ...o });
const said = (o: Partial<Grave>): Set<string> => new Set(Array.from({ length: 200 }, (_, id) => epitaph(grave(id, o))));

describe('what a gravestone says', () => {
  it('is always the same for the same person', () => expect(epitaph(grave(7, { job: 'farmer' }))).toBe(epitaph(grave(7, { job: 'farmer' }))));
  it('never says something untrue of them', () => {
    expect([...said({ kids: 0 })].join()).not.toMatch(/children|youngest/);
    expect([...said({ kids: 3, soul: 0.8 })].join()).not.toMatch(/facing away|against the door/);
    expect([...said({ kids: 3, soul: -0.8 })].join()).not.toMatch(/moon|set\./);
    expect([...said({})].join()).not.toMatch(/wheat|boat|candles/);
  });
});
