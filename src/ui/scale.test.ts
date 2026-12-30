import { expect, it } from 'vitest';
import { panelScale } from './scale';

it('panels grow by themselves on a big screen, and stay as they are up to 1080p', () => {
  expect(panelScale('auto', 1280, 720)).toBe(1);
  expect(panelScale('auto', 1920, 1080)).toBe(1);
  expect(panelScale('auto', 2560, 1440)).toBeCloseTo(1.25, 1);
  expect(panelScale('auto', 3840, 2160)).toBeGreaterThan(1.7);
  expect(panelScale('auto', 3440, 1440)).toBeCloseTo(1.25, 1); // (a wide screen is no taller)
});
it('as big as asked for, but never too big to fit', () => {
  expect(panelScale('1', 2560, 1440)).toBe(1);
  expect(panelScale('1.5', 2560, 1440)).toBe(1.5);
  expect(panelScale('1.5', 1366, 768)).toBeLessThan(1.15);
  expect(panelScale('rubbish', 1920, 1080)).toBe(1);
});
