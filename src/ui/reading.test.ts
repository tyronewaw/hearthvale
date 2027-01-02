import { describe, expect, it } from 'vitest';
import type { Grave, State } from '../sim/world';
import { emptyState } from '../sim/worldgen';
import { reading } from './reading';

const S: State = emptyState(1);
const g = (more: Partial<Grave>): Grave => ({ id: 31, x: 1, y: 1, t: 0, sex: 1, age: 83, kids: 4, tribe: 0, ...more });

describe('what is read at a grave', () => {
  it('says who they were, and ends with their last wish and how it went', () => {
    const r = reading(S, g({ job: 'farmer', wish: { k: 'sea', got: 'kept' } }));
    expect(r.name).toMatch(/^\w+, 83$/);
    expect(r.life).toBe('Farmer. Four children.');
    expect(r.words).toBe("She wanted to see the sea again. You took her. She sat and looked at it for a long time.");
  });
  it('the same life, treated kindly, forgotten or cruelly, reads three different ways', () => {
    const w = (['kept', 'late', 'cruel'] as const).map((got) => reading(S, g({ wish: { k: 'tree', got, ...(got === 'cruel' && { by: 'thrown' as const }) } })).words);
    expect(new Set(w).size).toBe(3);
  });
  it('without a wish it is what you did for them, or what the village remembers', () => {
    expect(reading(S, g({ did: [{ k: 'heal', t: 0 }] })).words).toMatch(/healed her once|took her pain/);
    expect(reading(S, g({ kids: 0 })).life).toBe('No children.');
    expect(reading(S, g({})).words.length).toBeGreaterThan(10);
  });
});
