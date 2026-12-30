import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALANCE } from './balance';
import { STRUCTS, TOOLS } from './defs';
import { QUESTS } from './quests';
import { Sim } from './sim';

/** What the player reads says "creature" and "miracle" (the user's words), never the old "pet" and "bless". */
const OLD = /\bpets?\b|\bbless/i;
const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('words the player reads', () => {
  it('quests, buildings and tools', () => {
    for (const q of QUESTS) expect(`${q.t} ${q.x}`).not.toMatch(OLD);
    for (const s of Object.values(STRUCTS)) expect(`${s.name} ${s.desc}`).not.toMatch(OLD);
    for (const t of TOOLS) expect(`${t.name} ${t.desc}`).not.toMatch(OLD);
  });
  it('the page itself: help, cards and buttons', () => {
    const page = read('../../index.html').replace(/<[^>]*>/g, (tag) => (/(?:title|aria-label|placeholder)="([^"]*)"/.exec(tag)?.[1] ?? ''));
    expect(page).not.toMatch(OLD);
  });
  it('toasts, tooltips and advice', () => {
    for (const f of ['./sim.ts', './pet.ts', './rival.ts', './village.ts', './building.ts', './miracles.ts', './belief.ts', '../main.ts', '../ui/petcard.ts', '../ui/hud.ts', '../ui/conscience.ts', '../ui/epitaph.ts']) {
      const code = read(f).replace(/^\s*(?:\/\/|\/?\*).*$/gm, '').replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '');
      // whole sentences only: ids and event names are one word
      for (const [, , text] of code.matchAll(/(['`])((?:\\.|(?!\1)[^\\\n])* (?:\\.|(?!\1)[^\\\n])*)\1/g)) if (/^[A-Z<]/.test(text!)) expect(text!.replace(/(?:class|id)="[^"]*"/g, ''), f).not.toMatch(OLD);
    }
  });
});

describe('the goal', () => {
  const at = (pop: number) => {
    const sim = Sim.newWorld(7);
    sim.drain();
    Object.defineProperty(sim.S, 'popNow', { get: () => pop, set: () => {}, configurable: true });
    for (let i = 0; i < 12; i++) sim.tick();
    return sim;
  };
  it('counts when the village gets there, whatever quests are still open', () => {
    const sim = at(BALANCE.goal), wins = sim.drain().filter((e) => e.k === 'win');
    expect(wins).toHaveLength(1);
    expect(sim.S.won).toBe(true);
    expect(sim.S.q).toBeLessThan(QUESTS.length);
    for (let i = 0; i < 12; i++) sim.tick();
    expect(sim.drain().filter((e) => e.k === 'win')).toHaveLength(0);
  });
  it('not before', () => {
    expect(at(BALANCE.goal - 1).drain().some((e) => e.k === 'win')).toBe(false);
  });
});
