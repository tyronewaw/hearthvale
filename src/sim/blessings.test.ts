import { describe, expect, it } from 'vitest';
import { TOOL } from './defs';
import { Sim } from './sim';

describe('paying for a thrown blessing', () => {
  const world = () => {
    const sim = Sim.newWorld(42), [x, y] = sim.S.start;
    sim.S.best = TOOL.bloom!.need;
    sim.S.faith = TOOL.bloom!.cost;
    return { sim, x, y };
  };

  it('is paid once, as it leaves the hand, and still lands with nothing left', () => {
    const { sim, x, y } = world();
    expect(sim.payFor('bloom')).toBe(true);
    expect(sim.S.faith).toBe(0);
    expect(sim.payFor('bloom')).toBe(false); // no second throw on the same faith
    expect(sim.useTool('bloom', x, y, true)).toBe(true);
    expect(sim.S.faith).toBe(0);
    expect(sim.useTool('bloom', x, y)).toBe(false);
  });

  it('cannot be thrown before it unlocks', () => {
    const { sim } = world();
    sim.S.best = 0;
    expect(sim.payFor('bloom')).toBe(false);
    expect(sim.S.faith).toBe(TOOL.bloom!.cost);
  });
});
