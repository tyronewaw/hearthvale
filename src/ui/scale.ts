/** How big the panels are drawn: they are laid out for a screen of 1080 lines or fewer, and too small to read on one with more. */
export function panelScale(want: string, w: number, h: number): number {
  const fits = Math.min(w / 1240, h / 700), k = want === 'auto' ? Math.min(w / 2040, h / 1150) : Number(want) || 1;
  return Math.max(1, Math.min(k, fits));
}
