import { Quaternion, Vector3 } from 'three';

const prev = new Vector3(), up = new Vector3(0, 1, 0), t = new Vector3();

/** Something hanging from the hand: a weight on a short string, so it lags, swings and settles. */
export class Swing {
  /** The weight's own place, and the turn that makes "up" point from it to the hand. */
  readonly at = new Vector3();
  readonly q = new Quaternion();
  private v = new Vector3();
  private live = false;

  drop(): void {
    this.live = false;
  }

  /** `anchor` is the grip; `len` the string; `loose` how long it keeps swinging (seconds). */
  update(dt: number, anchor: Vector3, len: number, loose = 0.9): void {
    if (!this.live || this.at.distanceTo(anchor) > 12) {
      this.at.copy(anchor).y -= len;
      this.v.set(0, 0, 0);
      this.live = true;
    }
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      prev.copy(this.at);
      this.v.y -= 26 * h;
      this.v.multiplyScalar(Math.exp(-h / loose));
      this.at.addScaledVector(this.v, h);
      t.subVectors(this.at, anchor);
      // never swing right over the top
      if (t.y > -len * 0.12) t.y = -len * 0.12;
      this.at.copy(anchor).add(t.setLength(len));
      this.v.subVectors(this.at, prev).divideScalar(h);
    }
    if (this.v.length() > 24) this.v.setLength(24);
    this.q.setFromUnitVectors(up, t.subVectors(anchor, this.at).normalize());
  }
}
