import { describe, expect, it } from 'vitest';
import { doorstep } from './doorstep';

const said = (soul: number): string => [...new Set(Array.from({ length: 200 }, (_, id) => doorstep(id, soul)))].join();

describe('what is said at the door of a home', () => {
  it('is always the same at the same door while they feel the same', () => expect(doorstep(7, 0.6)).toBe(doorstep(7, 0.7)));
  it('tells love, doubt and dread apart', () => {
    expect(said(0.6)).toMatch(/flowers/);
    expect(said(-0.5)).toMatch(/lamp/);
    expect(said(0.03)).toMatch(/themselves/);
    expect(said(0.6)).not.toBe(said(-0.5));
  });
  it('says nothing where they simply believe', () => expect(said(0.25)).toBe(''));
});
