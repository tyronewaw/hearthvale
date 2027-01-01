import type { Audio } from './audio';

/** What the camera is near, for the sound of the place (all 0..1 but dist). */
export interface Place {
  /** Camera distance: close in you hear leaves and birds, high up only wind. */
  dist: number;
  sea: number;
  trees: number;
  fire: number;
  rain: number;
  /** How many are praying together near here: they hum. */
  prayer: number;
  /** Somebody is reading at a grave: the wind drops, and the birds with it (0 to 1). */
  hush: number;
  night: number;
  /** 0 spring, 1 summer, 2 autumn, 3 winter. */
  season: number;
}

interface Bed {
  g: GainNode;
  f: BiquadFilterNode;
}

/**
 * The sound of the place, all synthesised: wind that grows as you rise, surf on the shore, leaves in
 * the woods, the Hearth crackling, rain, birds by day and crickets on warm nights.
 */
export class Ambient {
  private beds: Record<'wind' | 'surf' | 'leaves' | 'rain', Bed> | null = null;
  private bus: GainNode | null = null;
  private hum: { g: GainNode; swell: GainNode } | null = null;
  private birdT = 2;
  private cricketT = 1;
  private crackT = 0;
  private t = 0;

  constructor(private audio: Audio) {}

  private start(ac: AudioContext, out: AudioNode): void {
    // seven seconds of soft noise, looped without a seam
    const n = ac.sampleRate * 7, buf = ac.createBuffer(2, n, ac.sampleRate), fade = ac.sampleRate;
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c), raw = new Float32Array(n + fade);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < raw.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        raw[i] = b0 + b1 + b2 + w * 0.05;
      }
      for (let i = 0; i < n; i++) {
        const k = i < fade ? i / fade : 1;
        d[i] = raw[i]! * Math.sqrt(k) + (i < fade ? raw[n + i]! * Math.sqrt(1 - k) : 0);
      }
    }
    this.bus = ac.createGain();
    this.bus.gain.value = 1;
    this.bus.connect(out);
    const bed = (type: BiquadFilterType, freq: number, q: number, offset: number): Bed => {
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = buf;
      s.loop = true;
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      g.gain.value = 0;
      s.connect(f).connect(g).connect(this.bus!);
      s.start(0, offset);
      return { g, f };
    };
    this.hum = this.choir(ac);
    this.beds = { wind: bed('bandpass', 380, 0.6, 0), surf: bed('lowpass', 800, 0.3, 2.1), leaves: bed('bandpass', 2600, 0.5, 4.3), rain: bed('highpass', 1500, 0.2, 5.6) };
  }

  /** Call every frame with what's near; `quiet` when paused. */
  update(rdt: number, p: Place, quiet: boolean): void {
    const o = this.audio.out();
    if (!o) return;
    if (!this.beds) this.start(o.ac, o.bus);
    const now = o.ac.currentTime, B = this.beds!, near = Math.max(0, 1 - (p.dist - 7) / 34), high = Math.min(1, p.dist / 70);
    this.t += rdt;
    const gust = 0.5 + 0.3 * Math.sin(this.t * 0.37) + 0.2 * Math.sin(this.t * 0.91 + 1), wash = Math.pow(0.5 + 0.5 * Math.sin(this.t * 0.62), 1.6) * 0.7 + Math.pow(0.5 + 0.5 * Math.sin(this.t * 0.41 + 2), 2) * 0.5;
    const set = (a: AudioParam, v: number, tc = 0.35) => a.setTargetAtTime(v, now, tc);
    const on = quiet ? 0 : 1, calm = 1 - 0.85 * p.hush;
    set(B.wind.g.gain, on * calm * (0.05 + high * 0.3) * (0.55 + gust * 0.7));
    set(B.wind.f.frequency, 240 + gust * 260 + high * 160);
    set(B.surf.g.gain, on * p.sea * (0.12 + near * 0.3) * (0.25 + wash));
    set(B.surf.f.frequency, 380 + wash * 1300);
    set(B.leaves.g.gain, on * calm * p.trees * near * (p.season === 3 ? 0.06 : 0.2) * (0.25 + gust * 0.9));
    set(B.rain.g.gain, on * p.rain * (0.15 + near * 0.35));
    // the hum swells and sinks with the wave of the prayer
    set(this.hum!.g.gain, on * Math.min(1, p.prayer) * (0.25 + near * 0.75) * 0.16, 1.4);
    set(this.hum!.swell.gain, 0.62 + 0.38 * Math.sin((this.t / 6.4) * Math.PI * 2), 0.5);
    if (quiet) return;
    if ((this.birdT -= rdt) <= 0) {
      this.birdT = 1.2 + Math.random() * 5;
      const day = 1 - p.night, v = (1 - p.hush) * day * p.trees * Math.max(0.15, near) * (p.season === 3 ? 0.25 : 1);
      if (v > 0.08 && p.rain < 0.3) this.bird(o.ac, now, v);
    }
    if ((this.cricketT -= rdt) <= 0) {
      this.cricketT = 0.5 + Math.random() * 0.9;
      if (p.night > 0.4 && p.season < 3 && near > 0.1) this.cricket(o.ac, now, p.night * near * (1 - p.sea * 0.6));
    }
    if ((this.crackT -= rdt) <= 0) {
      this.crackT = 0.05 + Math.random() * 0.3;
      if (p.fire * near > 0.1) this.crackle(o.ac, now, p.fire * near);
    }
  }

  /** A crowd humming with their mouths closed: four low notes, two voices to each and never quite in tune, through the shape of a throat. */
  private choir(ac: AudioContext): { g: GainNode; swell: GainNode } {
    const g = ac.createGain(), swell = ac.createGain(), low = ac.createBiquadFilter(), throat = ac.createBiquadFilter();
    g.gain.value = 0;
    low.type = 'lowpass';
    low.frequency.value = 520;
    low.Q.value = 0.5;
    throat.type = 'peaking';
    throat.frequency.value = 290;
    throat.Q.value = 1.1;
    throat.gain.value = 8;
    low.connect(throat).connect(swell).connect(g).connect(this.bus!);
    for (const [f, v] of [[98, 0.3], [146.8, 0.26], [196, 0.2], [293.7, 0.07]] as const) for (const [off, rate] of [[-5, 0.19], [6, 0.27]] as const) {
      const o = ac.createOscillator(), a = ac.createGain(), sway = ac.createOscillator(), deep = ac.createGain();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = off;
      sway.frequency.value = rate + f / 900;
      deep.gain.value = 9;
      sway.connect(deep).connect(o.detune);
      a.gain.value = v;
      o.connect(a).connect(low);
      o.start();
      sway.start();
    }
    return { g, swell };
  }

  private pan(ac: AudioContext, at: number): AudioNode {
    const s = ac.createStereoPanner();
    s.pan.value = at;
    s.connect(this.bus!);
    return s;
  }

  /** A small phrase of whistled notes; every bird has its own tune. */
  private bird(ac: AudioContext, t: number, vol: number): void {
    const kind = Math.floor(Math.random() * 4), out = this.pan(ac, Math.random() * 1.6 - 0.8), base = [2900, 3700, 2300, 4300][kind]! * (0.92 + Math.random() * 0.16), n = [3, 6, 2, 9][kind]!;
    const far = 0.35 + Math.random() * 0.65;
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator(), g = ac.createGain(), at = t + i * [0.2, 0.11, 0.34, 0.065][kind]! + Math.random() * 0.012, d = [0.13, 0.07, 0.26, 0.045][kind]!, f = base * (1 + (kind === 0 ? [0, 0.18, -0.1][i]! : kind === 2 ? -i * 0.2 : (i % 2) * 0.12));
      o.frequency.setValueAtTime(f * (kind === 2 ? 1.05 : 0.86), at);
      o.frequency.exponentialRampToValueAtTime(f * (kind === 2 ? 0.96 : 1.12), at + d * 0.45);
      o.frequency.exponentialRampToValueAtTime(f * 0.92, at + d);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(vol * 0.035 * far, at + d * 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, at + d);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + d + 0.02);
    }
  }

  private cricket(ac: AudioContext, t: number, vol: number): void {
    const o = ac.createOscillator(), g = ac.createGain(), pulses = 3 + Math.floor(Math.random() * 3);
    o.frequency.value = 4100 + Math.random() * 700;
    g.gain.setValueAtTime(0, t);
    for (let i = 0; i < pulses; i++) {
      g.gain.linearRampToValueAtTime(vol * 0.012, t + i * 0.052 + 0.01);
      g.gain.linearRampToValueAtTime(0, t + i * 0.052 + 0.036);
    }
    o.connect(g).connect(this.pan(ac, Math.random() * 1.8 - 0.9));
    o.start(t);
    o.stop(t + pulses * 0.052 + 0.05);
  }

  private crackle(ac: AudioContext, t: number, vol: number): void {
    const n = Math.floor(ac.sampleRate * (0.004 + Math.random() * 0.018)), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = b;
    f.type = 'bandpass';
    f.frequency.value = 900 + Math.random() * 2600;
    f.Q.value = 0.8;
    g.gain.value = vol * (0.05 + Math.random() * 0.14);
    s.connect(f).connect(g).connect(this.bus!);
    s.start(t);
  }
}
