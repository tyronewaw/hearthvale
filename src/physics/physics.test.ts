import { beforeAll, describe, expect, it } from 'vitest';
import { surfaceY } from '../render/scale';
import { mkV } from '../sim/village';
import { Sim } from '../sim/sim';
import { generateWorld } from '../sim/worldgen';
import { N, idx } from '../sim/world';
import { Physics } from './physics';

// These use the real Rapier WASM in node.
beforeAll(async () => {
  await Physics.load(generateWorld(6)); // warm up the WASM once
});

describe('Rapier terrain matches the drawn terrain', () => {
  it('heightfield surface equals surfaceY at sample points, across chunk edges and the seam', async () => {
    const S = generateWorld(6), P = await Physics.load(S);
    for (const [x, z] of [[10.5, 10.5], [16, 16], [31.25, 47.75], [127.5, 0.5], [0.3, 127.9], [64.7, 3.2]] as const) {
      expect(P.surfaceAt(x, z)!).toBeCloseTo(surfaceY(S, x % N, z % N), 1);
    }
  });

  it('rebuilds only the edited chunk after a terrain change', async () => {
    const S = generateWorld(6), P = await Physics.load(S);
    const sim = new Sim(S);
    sim.sandbox = true;
    sim.useTool('raise', 40, 40);
    for (const e of sim.drain()) if (e.k === 'terrain') P.terrainChanged(e.tiles);
    expect(P.surfaceAt(40, 40)!).toBeCloseTo(surfaceY(S, 40, 40), 2);
  });
});

describe('throws', () => {
  it('a thrown villager arcs, lands safely on the planet and is handed back', async () => {
    const S = generateWorld(6);
    S.h.fill(2);
    const P = await Physics.load(S), sim = new Sim(S);
    const v = mkV(sim, 'settler', 20, 20);
    P.launch({ k: 'v', v }, 20, 2.5, 20, 6, 4, 0, true, 1);
    let landed = null;
    for (let i = 0; i < 600 && !landed; i++) landed = P.step(1 / 60, 20, 20)[0] ?? null;
    expect(landed).not.toBeNull();
    expect(landed!.thrown).toBe(true);
    expect(landed!.x).toBeGreaterThan(22);
    expect(landed!.x).toBeLessThan(N);
    expect(P.flyers).toHaveLength(0);
  });

  it('a tree thrown into the sea splashes and floats', async () => {
    const S = generateWorld(6);
    S.h.fill(0);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) S.h[idx(x, y)] = 1;
    const P = await Physics.load(S);
    P.launch({ k: 'tree', tree: 1 }, 5, 2, 5, 8, 3, 0, true);
    let landed = null;
    for (let i = 0; i < 900 && !landed; i++) landed = P.step(1 / 60, 5, 5)[0] ?? null;
    expect(P.splashes.length).toBeGreaterThan(0);
    expect(landed).not.toBeNull();
  });

  it('works across the wrap seam', async () => {
    const S = generateWorld(6);
    S.h.fill(2);
    const P = await Physics.load(S), sim = new Sim(S);
    P.launch({ k: 'v', v: mkV(sim, 'settler', N - 1, 5) }, N - 1, 2.5, 5, 6, 3, 0, true);
    let landed = null;
    for (let i = 0; i < 600 && !landed; i++) landed = P.step(1 / 60, N - 1, 5)[0] ?? null;
    expect(landed!.x).toBeLessThan(20); // came out the other side
  });
});


describe('putting down and coming to rest', () => {
  const flat = () => {
    const S = generateWorld(6);
    S.h.fill(2);
    return S;
  };
  const land = (P: Physics, secs = 9) => {
    for (let t = 0; t < secs; t += 1 / 60) {
      const l = P.step(1 / 60, 40, 40)[0];
      if (l) return { ...l, t };
    }
    throw new Error('it never came to rest');
  };
  it('a gift counts as landing where it was meant to, a throw where it falls', async () => {
    const P = await Physics.load(flat());
    P.launch({ k: 'food', n: 10 }, 40, 3, 40, 0.9, 0, 0, false, 0, undefined, { x: 38.5, z: 40.5 });
    expect(land(P)).toMatchObject({ x: 38.5, z: 40.5 });
    P.launch({ k: 'food', n: 10 }, 40, 3, 40, 6, 3, 0, true, 0, undefined, { x: 38.5, z: 40.5 });
    expect(land(P).x).toBeGreaterThan(42);
  });
  it('nothing rolls on for ever, and baskets hardly roll at all', async () => {
    const P = await Physics.load(flat());
    P.launch({ k: 'food', n: 10 }, 40, 2, 40, 6, 0, 0, true);
    const food = land(P);
    P.launch({ k: 'rock', rock: 1 }, 40, 2, 40, 6, 0, 0, true, 1);
    const rock = land(P);
    expect(food.t).toBeLessThan(2.5);
    expect(rock.t).toBeLessThan(5);
    expect(rock.x).toBeGreaterThan(food.x);
  });
});
