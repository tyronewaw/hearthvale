import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Scene } from 'three';
import { hash2 } from '../sim/rng';
import { season, wd, wrap, type State } from '../sim/world';
import { sent } from './casters';
import { flowerGeo, foliageMaterials } from './foliage';
import { surfaceY } from './scale';

/** What springs up, or is burnt, where the creature has set its foot: anyone can see what it has become without being told. */

/** Seconds a flower stands, from first shoot to last petal. */
export const FLOWER_LIFE = 30;
/** The most at once, and how close two may stand. */
const CAP = 700, APART = 0.1;

export interface Bloom { x: number; z: number; t: number; hue: number; s: number; turn: number }

/** What a creature of this nature (`alignment`) leaves behind it: the card calls the same ones kind and cheeky. */
export const leaves = (nature: number): 'flowers' | 'scorch' | '' => (nature > 0.6 ? 'flowers' : nature < -0.4 ? 'scorch' : '');

/** How far up a flower is, this long after the foot came down: it pushes up, stands, and sinks back. */
export function bloomAt(age: number): number {
  if (age <= 0.25 || age >= FLOWER_LIFE) return 0;
  const u = Math.min(1, (age - 0.25) / 1.1), down = Math.min(1, (FLOWER_LIFE - age) / 5);
  // (a little past its height and back, like something let go)
  const up = u >= 1 ? 1 : 1 - (1 - u) ** 3 + Math.sin(u * Math.PI) * 0.12;
  return up * down * (2 - down);
}

const PETALS = ['#fbfaf2', '#f7cf4a', '#f0809f', '#a98be0'].map((c) => new Color(c)), SNOWDROP = PETALS[0]!;
const m4 = new Matrix4(), q4 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), lean = new Vector3();

export class Treads {
  flowers: Bloom[] = [];
  private mesh: InstancedMesh | null = null;
  private n = 0;

  /** A foot of a creature `size` times life size came down: a few flowers round it, where `on` says one may stand. */
  plant(x: number, z: number, size: number, t: number, on: (x: number, z: number) => boolean): void {
    for (let c = 0; c < 3; c++) {
      // (a clump of one kind: the tallest in the middle, smaller ones leaning out round it)
      const g = hash2(++this.n, 77), ga = (g % 6283) / 1000, gr = (0.04 + 0.13 * Math.sqrt(((g >>> 13) % 1000) / 1000)) * size, k = (g >>> 23) % 16, hue = k < 7 ? 0 : k < 10 ? 1 : k < 13 ? 2 : 3;
      for (let i = 0; i < 4 && this.flowers.length < CAP; i++) {
        const h = hash2(++this.n, 78), a = ga + i * 2.1 + (h % 1000) / 1000, r = i ? APART * (1.02 + ((h >>> 11) % 100) / 160) : 0;
        const fx = wrap(x + Math.cos(ga) * gr + Math.cos(a) * r), fz = wrap(z + Math.sin(ga) * gr + Math.sin(a) * r);
        if (!on(fx, fz) || this.flowers.some((f) => Math.abs(wd(f.x, fx)) < APART && Math.abs(wd(f.z, fz)) < APART && Math.hypot(wd(f.x, fx), wd(f.z, fz)) < APART)) continue;
        this.flowers.push({ x: fx, z: fz, t: t + c * 0.15 + i * 0.12, hue, s: (i ? 0.55 + 0.35 * (((h >>> 5) % 97) / 97) : 1.05) * (0.85 + 0.12 * size), turn: a });
      }
    }
  }

  /** Those whose time is up go (all of them, if the clock has gone back: another world). */
  wilt(t: number): void {
    if (this.flowers.length) this.flowers = this.flowers.filter((f) => t - f.t < FLOWER_LIFE && t - f.t > -2);
  }

  /** Made at the start, so that no shader has to be built in play. */
  show(scene: Scene): void {
    const m = (this.mesh = new InstancedMesh(flowerGeo(), foliageMaterials().flower, CAP));
    m.setColorAt(0, SNOWDROP);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.count = 0;
    m.visible = false;
    scene.add(m);
  }

  update(S: State, fx: number, fz: number, reach: number): void {
    const m = this.mesh!;
    this.wilt(S.t);
    const snow = season(S.t) === 3;
    let n = 0;
    if (reach < 40)
      for (const f of this.flowers) {
        const k = bloomAt(S.t - f.t), dx = wd(fx, f.x), dz = wd(fz, f.z);
        if (k <= 0 || dx * dx + dz * dz > (16 + reach) ** 2) continue;
        q4.setFromAxisAngle(lean.set(Math.sin(f.turn), 2.6, -Math.cos(f.turn)).normalize(), f.turn);
        m.setMatrixAt(n, m4.compose(v3.set(fx + dx, surfaceY(S, f.x, f.z) - 0.01, fz + dz), q4, s3.set(f.s * (0.4 + 0.6 * k), f.s * k, f.s * (0.4 + 0.6 * k))));
        m.setColorAt(n++, snow ? SNOWDROP : PETALS[f.hue]!);
      }
    m.count = n;
    m.visible = n > 0;
    if (n) sent(m, n);
  }
}
