/** The lines waiting to be said at the top of the screen, one after another. */
const MOST = 5;
/** So many lines about the people you know may wait: at a fast speed they would fall ever further behind. */
const KIN = 4;
const bare = (s: string): string => s.replace(/\d+/g, '');
/** The same news, whatever its numbers. */
export const same = (a: string | null, b: string): boolean => a !== null && bare(a) === bare(b);

/** `who`: somebody you know whom it is about. */
export interface Line { m: string; big: boolean; who?: number }

export class News {
  private q: Line[] = [];

  /** `big` news goes ahead of the small, and is never dropped. */
  add(m: string, big = false, who?: number): void {
    const line: Line = { m, big, ...(who && { who }) }, i = this.q.findIndex((o) => same(o.m, m));
    if (i >= 0) this.q[i] = { ...line, big: big || this.q[i]!.big };
    else if (big) {
      const kin = this.q.filter((o) => o.who);
      if (who && kin.length >= KIN) this.q.splice(this.q.indexOf(kin[0]!), 1);
      this.q.splice(this.q.filter((o) => o.big).length, 0, line);
    }
    else if (this.q.length < MOST) this.q.push(line);
  }

  /** This one goes before everything else. */
  first(m: string, who?: number): void {
    this.q = this.q.filter((o) => o.m !== m);
    this.q.unshift({ m, big: true, ...(who && { who }) });
  }

  /** How many lines are waiting. */
  get waiting(): number {
    return this.q.length;
  }

  next(): Line | undefined {
    return this.q.shift();
  }
}
