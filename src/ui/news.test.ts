import { describe, expect, it } from 'vitest';
import { News } from './news';

const all = (n: News) => {
  const out: string[] = [];
  for (let o; (o = n.next()); ) out.push(o.m);
  return out;
};

describe('news waiting to be said', () => {
  it('the same news with new numbers replaces the old', () => {
    const n = new News();
    n.add('12 wood for the store');
    n.add('A baby!');
    n.add('20 wood for the store');
    expect(all(n)).toEqual(['20 wood for the store', 'A baby!']);
  });
  it('small news is dropped when a lot is waiting, but never big news, which goes first', () => {
    const n = new News();
    for (const w of 'abcdefgh') n.add(`small ${w}`);
    n.add('One people!', true);
    n.add('A gift', true);
    const said = all(n);
    expect(said.slice(0, 2)).toEqual(['One people!', 'A gift']);
    expect(said.length).toBeLessThan(8);
  });
  it('news of somebody carries who it is about, so a click on it can go to them', () => {
    const n = new News();
    n.add('A gift');
    n.add('Fern has had a girl, Ilsa', true, 7);
    n.add('Bram has had a boy, Cael', true, 8);
    expect([n.next(), n.next(), n.next()].map((o) => o?.who)).toEqual([7, 8, undefined]);
  });
  it('at a fast speed the family news keeps up: the oldest of it gives way, and never other big news', () => {
    const n = new News();
    n.add('One people!', true);
    for (let i = 0; i < 9; i++) n.add(`Child ${'abcdefghi'[i]}`, true, i + 1);
    expect(all(n)).toEqual(['One people!', 'Child f', 'Child g', 'Child h', 'Child i']);
  });
});
