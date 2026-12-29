/**
 * A long piece of work done a little each frame, so that it never holds one up: a generator that yields often.
 * Whatever it makes should only be put on show at its end.
 */
export class Spread {
  private job: Generator<void, void> | null = null;

  get busy(): boolean {
    return this.job !== null;
  }

  start(job: Generator<void, void>): void {
    this.job = job;
  }

  /** Work for about this many milliseconds, or to the end. */
  run(ms = Infinity): void {
    const until = performance.now() + ms;
    while (this.job) {
      if (this.job.next().done) this.job = null;
      else if (performance.now() >= until) return;
    }
  }
}
