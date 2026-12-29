import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Audio } from './audio';

/** Just enough of a sound card to see how loud the last fader is asked to be. */
class Card {
  static last: Card;
  state = 'running';
  currentTime = 0;
  destination = {};
  fader = { value: 1, setTargetAtTime(v: number) { this.value = v; } };
  constructor() { Card.last = this; }
  createGain() { return { gain: this.fader, connect() {} }; }
  async suspend() { this.state = 'suspended'; }
  async resume() { this.state = 'running'; }
}

describe('sound on and off', () => {
  beforeEach(() => vi.stubGlobal('window', { AudioContext: Card }));
  afterEach(() => vi.unstubAllGlobals());

  it('turning it off silences what is already playing (wind, surf, the fire)', () => {
    const a = new Audio();
    a.unlock();
    const loud = Card.last.fader.value;
    expect(loud).toBeGreaterThan(0);
    a.toggle();
    expect(Card.last.fader.value).toBe(0);
    a.volume = 1; // (moving the slider doesn't bring it back)
    expect(Card.last.fader.value).toBe(0);
    a.toggle();
    expect(Card.last.fader.value).toBeGreaterThanOrEqual(loud);
  });
  it('it rests while the game is out of sight, and comes back after', async () => {
    const a = new Audio();
    a.unlock();
    a.away(true);
    expect(Card.last.state).toBe('suspended');
    a.away(false);
    expect(Card.last.state).toBe('running');
  });
});
