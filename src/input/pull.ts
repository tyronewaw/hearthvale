/** How many of your people the banner calls: nobody, some, or as many as can come. */
export type Call = 0 | 1 | 2;

/** From the lowest height to the top is at least this many pixels of pulling: from far off the pole is only a few pixels tall. */
const LEAST = 110;
/** Past the ends it gives this much (world units), and then holds. */
const GIVE = 0.07;
/** Let go while flicking up or down this fast (view heights a second), it runs on to the next height by itself. */
const FLICK = 0.9;

type Px = readonly [number, number];
const clamp = (v: number): Call => Math.max(0, Math.min(2, v)) as Call;

/** The one height nearest to `y`. */
export const nearest = (y: number, heights: readonly number[]): Call =>
  heights.reduce((best, h, i) => (Math.abs(h - y) < Math.abs(heights[best]! - y) ? i : best), 0) as Call;

/** One pull on the banner, from taking hold of it to letting it go. It goes up and down with the hand, whichever way the pole leans on the screen. */
export class Pull {
  /** Where the hand has pulled it to, had the pole no ends. */
  private want: number;

  constructor(readonly from: Call, y: number, readonly heights: readonly [number, number, number]) {
    this.want = y;
  }

  /** The pointer has gone this far (pixels, down is more). `low` and `top` are where the ends of its way are on the screen. */
  move(dx: number, dy: number, low: Px, top: Px): void {
    let ax = top[0] - low[0], ay = top[1] - low[1];
    const len = Math.max(LEAST, Math.hypot(ax, ay));
    // (looked down on from right above, the pole is a dot: up is still up)
    ay -= Math.max(0, 24 - Math.hypot(ax, ay));
    const d = Math.hypot(ax, ay) || 1;
    this.want += ((dx * ax + dy * ay) / d / len) * (this.heights[2] - this.heights[0]);
  }

  /** How high the cloth is now. */
  get y(): number {
    const [lo, , hi] = this.heights, w = this.want, soft = (over: number) => GIVE * (1 - Math.exp(-over / GIVE));
    return w > hi ? hi + soft(w - hi) : w < lo ? lo - soft(lo - w) : w;
  }

  /** The height it would settle at if it were let go now. */
  get near(): Call {
    return nearest(this.want, this.heights);
  }

  /** Let go, the pointer going `flick` view heights a second (down is more). */
  settle(flick: number): Call {
    const n = this.near;
    return n === this.from && Math.abs(flick) > FLICK ? clamp(n - Math.sign(flick)) : n;
  }

  /** Only clicked: on to the next height, and from the top down again. */
  step(): Call {
    return ((this.from + 1) % 3) as Call;
  }
}
