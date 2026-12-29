import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, type Texture } from 'three';
import { Rng } from '../sim/rng';

/** How many tiles one square of painted turf covers (a whole fraction of the planet, so the seam never shows). */
export const TURF = 2;

/**
 * The ground up close, painted stroke by stroke when the game starts: matted blades of grass in red, and
 * crumbs, grit and small stones for bare earth in green. Both average half, so from afar they fade into plain colour.
 */
export function turfTexture(size: number): Texture {
  const R = new Rng(90210), k = size / 512;
  const sheet = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return [c, c.getContext('2d', { willReadFrequently: true })!];
  };
  /** Draw something at every place its edges wrap round to. */
  const wrapped = (x: CanvasRenderingContext2D, u: number, v: number, r: number, draw: () => void) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (u + ox < -r || u + ox > size + r || v + oy < -r || v + oy > size + r) continue;
      x.setTransform(1, 0, 0, 1, u + ox, v + oy);
      draw();
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
  };
  const grey = (l: number, a = 1) => `rgba(${l * 255 | 0},${l * 255 | 0},${l * 255 | 0},${a})`;

  const [grass, g] = sheet();
  g.fillStyle = grey(0.26);
  g.fillRect(0, 0, size, size);
  // from the thatch at the roots up to the sunlit tips: later blades lie over earlier ones, and are paler
  const BLADES = 9000;
  for (let i = 0; i < BLADES; i++) {
    const up = i / BLADES, u = R.next() * size, v = R.next() * size;
    // blades lie in swirling tufts rather than any which way
    const a = Math.sin((u / size) * 12.566 + 1.3) * 1.5 + Math.cos((v / size) * 12.566) * 1.7 + (R.next() - 0.5) * 2.4;
    const long = (9 + R.next() * 15) * k, wide = (0.75 + R.next() * 0.85) * k, bow = (R.next() - 0.5) * 9 * k, tone = 0.27 + up * 0.3 + (R.next() - 0.5) * 0.24;
    const cx = Math.cos(a), sx = Math.sin(a), at = (l: number, w: number): [number, number] => [cx * l - sx * w, sx * l + cx * w];
    const fill = g.createLinearGradient(0, 0, ...at(long, 0));
    fill.addColorStop(0, grey(Math.max(0, tone - 0.2)));
    fill.addColorStop(0.55, grey(tone));
    fill.addColorStop(1, grey(Math.min(1, tone + 0.13)));
    wrapped(g, u, v, long + 2, () => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(...at(0, -wide));
      g.quadraticCurveTo(...at(long * 0.55, bow - wide), ...at(long, bow));
      g.quadraticCurveTo(...at(long * 0.55, bow + wide), ...at(0, wide));
      g.fill();
    });
  }

  const [, e] = sheet();
  e.fillStyle = grey(0.5);
  e.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i++) {
    const big = R.next() ** 5, r = (1 + big * 8.5) * k, u = R.next() * size, v = R.next() * size, tone = 0.42 + R.next() * 0.2, sq = 0.65 + R.next() * 0.35, turn = R.next() * 3.14;
    wrapped(e, u, v, r * 2 + 3, () => {
      // each lies in its own shadow, with the light on one shoulder
      e.fillStyle = grey(0.2, 0.5);
      e.beginPath();
      e.ellipse(r * 0.22, r * 0.3, r * 1.12, r * 1.12 * sq, turn, 0, 6.3);
      e.fill();
      const f = e.createRadialGradient(-r * 0.4, -r * 0.45, 0, 0, 0, r * 1.1);
      f.addColorStop(0, grey(tone + 0.2));
      f.addColorStop(1, grey(tone - 0.12));
      e.fillStyle = f;
      e.beginPath();
      e.ellipse(0, 0, r, r * sq, turn, 0, 6.3);
      e.fill();
    });
  }

  // grass in red, earth in green, each brought to an average of a half
  const A = g.getImageData(0, 0, size, size), B = e.getImageData(0, 0, size, size), mean = [0, 0];
  for (let i = 0; i < A.data.length; i += 4) {
    mean[0]! += A.data[i]!;
    mean[1]! += B.data[i]!;
  }
  const ka = 127.5 / (mean[0]! / (size * size)), kb = 127.5 / (mean[1]! / (size * size));
  for (let i = 0; i < A.data.length; i += 4) {
    A.data[i] = Math.min(255, A.data[i]! * ka);
    A.data[i + 1] = Math.min(255, B.data[i]! * kb);
    A.data[i + 2] = 0;
    A.data[i + 3] = 255;
  }
  g.putImageData(A, 0, 0);
  const t = new CanvasTexture(grass);
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}
