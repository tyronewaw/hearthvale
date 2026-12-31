/**
 * What the hand does on the creature, as in Black & White 2: moved gently it strokes, moved swiftly it slaps, whether that is one swing
 * or smacking it to and fro. Everything is measured against the creature's size on the screen (`r`, half its width in pixels), so it
 * means the same from high up as nose to nose.
 */
export type Meaning = 'slap' | 'rub' | 'pat';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Pixels: less than this in all is only a click. */
const PAT = 24;
/** A swing goes at least this far one way (in `r`, and in pixels): a rub, however lively, turns back sooner. */
const RUN = 1, RUN_PX = 44;
/** Once it has turned back without a slap it is most likely rubbing (people rub fast, on a small creature as on a big one), so a swing must go further. */
const RUN_ON = 1.5, RUN_ON_PX = 80;
/** How fast it goes at its fastest: `r` a second, but never less or more than this many pixels a millisecond. */
const SWIFT = 6, SWIFT_PX = [0.4, 1.25] as const;
/** After stroking it for this long (ms), it takes that much more to be taken for a slap. */
const SETTLED = 450, SURER = 1.35;
/** One straight pass that ends beside it is a slap at a more ordinary speed than that. */
const PASS = 3.5, PASS_PX = [0.1, 0.35] as const, STRAIGHT = 0.88;
/** The speed is measured over this long (ms). */
const OVER = 64;

export interface Pt {
  x: number;
  y: number;
  t: number;
}

export class Touch {
  /** Slaps landed since the button went down. Once there is one, it is not a stroke any more. */
  slaps = 0;
  private long = 0;
  private path: Pt[];
  /** Where this swing set out (the last turn), the furthest it has got, and whether it has met the creature and landed. */
  private from: Pt;
  private far: Pt;
  private met: boolean;
  private landed = false;
  private turned = false;
  private readonly start: Pt;

  constructor(x: number, y: number, t: number, private r: number, over = true) {
    this.start = this.from = this.far = { x, y, t };
    this.path = [this.start];
    this.met = over;
  }

  /** The pointer is here now, and on the way passed over the creature or not. Returns the swing (from, to) if it has just become a slap. */
  add(x: number, y: number, t: number, over: boolean): [Pt, Pt] | null {
    const p = { x, y, t }, last = this.path[this.path.length - 1]!, D = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    this.long += D(p, last);
    this.path.push(p);
    while (this.path.length > 2 && t - this.path[1]!.t >= OVER) this.path.shift();
    if (D(p, this.from) >= D(this.far, this.from)) this.far = p;
    else if (D(p, this.far) > Math.max(6, this.r * 0.12)) {
      // it has turned back: a new swing, from there
      this.from = this.far;
      this.far = p;
      this.met = this.landed = false;
      this.turned = true;
    }
    this.met ||= over;
    const rubbing = this.turned && !this.slaps;
    if (this.landed || !this.met || D(p, this.from) < (rubbing ? Math.max(RUN_ON * this.r, RUN_ON_PX) : Math.max(RUN * this.r, RUN_PX))) return null;
    const a = this.path[0]!, fast = D(a, p) / Math.max(12, t - a.t), swift = clamp((SWIFT * this.r) / 1000, ...SWIFT_PX) * (!this.slaps && t - this.start.t > SETTLED && this.long > 2 * this.r ? SURER : 1);
    if (fast < swift) return null;
    this.landed = true;
    this.slaps++;
    return [this.from, p];
  }

  /** The button is up, `off` past the edge of the creature's body. */
  means(off: boolean): Meaning {
    if (this.slaps) return 'slap';
    const p = this.path[this.path.length - 1]!, far = Math.hypot(p.x - this.start.x, p.y - this.start.y), fast = this.long / Math.max(8, p.t - this.start.t);
    if (off && far >= Math.max(this.r, 30) && far >= this.long * STRAIGHT && fast >= clamp((PASS * this.r) / 1000, ...PASS_PX)) return 'slap';
    return this.long < PAT ? 'pat' : 'rub';
  }
}
