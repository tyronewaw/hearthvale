/**
 * What the hand did on the creature: one straight pass across and off it is a slap, to and fro (or a slow
 * pass along its back) is a stroke, and a click is only a pat.
 */
export type Meaning = 'slap' | 'rub' | 'pat';

/** Pixels: less than `pat` in all is a click, and a slap goes at least `slap` from where it began. */
const PAT = 24, SLAP = 80;
/** Pixels a millisecond: an ordinary slap's least speed, and one so hard that there is no doubt. */
const SWIPE = 0.3, HARD = 2.4;
/** Quick and long enough to be a slap even when the creature is so near that the swipe never leaves it. */
const QUICK = 1.1, LONG = 160;
/** How straight a slap is: as the crow flies, over the way it went. */
const STRAIGHT = 0.88;

export class Touch {
  private long = 0;
  private x: number;
  private y: number;
  private t: number;
  constructor(private x0: number, private y0: number, private t0: number) {
    this.x = x0;
    this.y = y0;
    this.t = t0;
  }

  add(x: number, y: number, t: number): void {
    this.long += Math.hypot(x - this.x, y - this.y);
    this.x = x;
    this.y = y;
    this.t = t;
  }

  private get far(): number {
    return Math.hypot(this.x - this.x0, this.y - this.y0);
  }
  private get speed(): number {
    return this.long / Math.max(8, this.t - this.t0);
  }
  private get straight(): boolean {
    return this.far >= SLAP && this.far >= this.long * STRAIGHT;
  }

  /** A swipe nobody could take for a stroke. */
  get hard(): boolean {
    return this.straight && this.speed >= HARD;
  }

  /** `off`: it ended past the edge of the creature's body. */
  means(off: boolean): Meaning {
    if (this.hard || (this.straight && this.speed >= (off ? SWIPE : QUICK) && (off || this.far >= LONG))) return 'slap';
    return this.long < PAT ? 'pat' : 'rub';
  }
}
