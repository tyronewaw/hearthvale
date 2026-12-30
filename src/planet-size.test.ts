import { describe, expect, it } from 'vitest';
import { sizeOfWorld } from './planet-size';

const shelf = (o: Record<string, unknown>) => ({ getItem: (k: string) => (k in o ? (typeof o[k] === 'string' ? (o[k] as string) : JSON.stringify(o[k])) : null) });
const old = { v: 3, n: 128 }, big = { v: 3, n: 256 };

describe('how big the planet is', () => {
  it('is big for a new world', () => {
    expect(sizeOfWorld('', shelf({}), shelf({}))).toBe(256);
    expect(sizeOfWorld('', null, null)).toBe(256);
    expect(sizeOfWorld('?seed=42', shelf({}), shelf({ 'hearthvale-v3': old }))).toBe(256);
    expect(sizeOfWorld('?fresh', null, shelf({ 'hearthvale-v3': old }))).toBe(256);
  });
  it('is what it was for a saved one', () => {
    expect(sizeOfWorld('', shelf({}), shelf({ 'hearthvale-v3': old }))).toBe(128);
    expect(sizeOfWorld('', shelf({}), shelf({ 'hearthvale-v3': big, 'hearthvale-v3-good': old }))).toBe(256);
  });
  it('comes from a good copy if the save itself is broken', () => {
    expect(sizeOfWorld('', null, shelf({ 'hearthvale-v3': '{"v":3,"n":', 'hearthvale-v3-good': old }))).toBe(128);
    expect(sizeOfWorld('', null, shelf({ 'hearthvale-v3': { n: 7 }, 'hearthvale-v3-good-2': old }))).toBe(128);
  });
  it('follows what the page was opened again for', () => {
    const local = shelf({ 'hearthvale-v3': old });
    expect(sizeOfWorld('', shelf({ 'hearthvale-go': { fresh: '' } }), local)).toBe(256);
    expect(sizeOfWorld('?seed=4', shelf({ 'hearthvale-go': { play: true } }), local)).toBe(128);
    expect(sizeOfWorld('', shelf({ 'hearthvale-go': { size: 128 } }), shelf({ 'hearthvale-v3': big }))).toBe(128);
  });
  it('can be asked for, but only a size that works', () => {
    expect(sizeOfWorld('?seed=1&n=128', null, null)).toBe(128);
    for (const n of ['100', '192', '64', '4096', 'x', '']) expect(sizeOfWorld(`?seed=1&n=${n}`, null, null)).toBe(256);
  });
  it('gets by when storage throws', () => {
    const bad = { getItem: () => { throw new Error('blocked'); } };
    expect(sizeOfWorld('', bad, bad)).toBe(256);
  });
});
