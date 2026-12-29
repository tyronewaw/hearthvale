import { describe, expect, it } from 'vitest';
import { News } from './news';

const all = (n: News) => {
  const out: string[] = [];
  for (let m; (m = n.next()) !== undefined; ) out.push(m);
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
});
