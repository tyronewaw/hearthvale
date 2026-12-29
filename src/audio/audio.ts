/**
 * Sound effects and gentle generative music, ported from the prototype's WebAudio code.
 * Everything is synthesised (no audio files). Browsers only allow audio after a user
 * gesture, so `unlock()` is called from the first pointer or key press.
 */
import { recall, remember } from '../prefs';

const SCALE = [262, 294, 330, 392, 440, 523, 587, 659, 784];
const PREF = 'hearthvale-sound';

export class Audio {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private musT = 0;
  private beat = 0;
  private chime = 0;
  on: boolean;
  /** How loud everything is (0..1), and whether the music plays. */
  private loud = Number(recall('hearthvale-volume', '0.8'));
  private tunes = recall('hearthvale-music', 'on') !== 'off';

  constructor() {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(PREF);
    } catch {
      /* storage blocked */
    }
    this.on = saved !== 'off';
  }

  /** Create or resume the audio context (call from a user gesture). */
  unlock(): void {
    if (!this.ac) {
      try {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ac = new Ctor();
        this.master = this.ac.createGain();
        this.master.gain.value = this.gain;
        this.master.connect(this.ac.destination);
      } catch {
        this.ac = null;
      }
    }
    if (this.ac?.state === 'suspended') this.ac.resume().catch(() => {});
  }

  private get gain(): number {
    return 0.625 * this.loud;
  }
  get volume(): number {
    return this.loud;
  }
  set volume(v: number) {
    this.loud = Math.min(1, Math.max(0, v || 0));
    remember('hearthvale-volume', String(this.loud));
    if (this.master && this.ac) this.master.gain.setTargetAtTime(this.gain, this.ac.currentTime, 0.05);
  }
  get musical(): boolean {
    return this.tunes;
  }
  set musical(v: boolean) {
    this.tunes = v;
    remember('hearthvale-music', v ? 'on' : 'off');
  }

  toggle(): boolean {
    this.on = !this.on;
    try {
      localStorage.setItem(PREF, this.on ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    if (this.on) this.unlock();
    return this.on;
  }

  /** The running context and the master bus, for other players (voices); null until unlocked or when muted. */
  out(): { ac: AudioContext; bus: GainNode } | null {
    const ac = this.ready();
    return ac && this.master ? { ac, bus: this.master } : null;
  }

  /** The context once unlocked (even when muted), for decoding ahead of time. */
  context(): AudioContext | null {
    return this.ac;
  }

  private ready(): AudioContext | null {
    return this.on && this.ac && this.ac.state === 'running' ? this.ac : null;
  }

  private note(f: number, t0: number, d: number, type: OscillatorType, vol: number): void {
    const ac = this.ac!, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g);
    g.connect(this.master!);
    o.start(t0);
    o.stop(t0 + d + 0.05);
  }

  private slide(f0: number, f1: number, t0: number, d: number, type: OscillatorType, vol: number): void {
    const ac = this.ac!, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f1, t0 + d);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g);
    g.connect(this.master!);
    o.start(t0);
    o.stop(t0 + d + 0.05);
  }

  /** A short noise burst through a filter (water splash). */
  private noise(t0: number, d: number, freq: number, vol: number): void {
    const ac = this.ac!, n = Math.floor(ac.sampleRate * d), buf = ac.createBuffer(1, n, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf;
    f.type = 'bandpass';
    f.frequency.value = freq;
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.master!);
    src.start(t0);
  }

  /** Something heavy lands: a low thump, with the clatter of stone or the swish of leaves on top. */
  thud(kind: string, force: number, vol = 1): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime, a = Math.min(1, force / 9) * vol;
    if (a < 0.03) return;
    if (kind === 'stone') {
      const f = 700 + Math.random() * 500;
      this.slide(f, f * 0.7, t, 0.05, 'triangle', 0.16 * a);
      return this.noise(t, 0.05, 1800, 0.3 * a);
    }
    const low = kind === 'rock' ? 88 : kind === 'step' ? 62 : kind === 'v' ? 190 : 120;
    this.slide(low * 1.5, low * 0.55, t, kind === 'step' ? 0.16 : 0.26, 'sine', 0.34 * a);
    this.noise(t, kind === 'tree' ? 0.4 : 0.12, kind === 'rock' ? 420 : kind === 'tree' ? 2100 : 260, (kind === 'v' ? 0.1 : 0.34) * a);
  }

  /** Roots tearing: a creak that catches and gives. */
  private uproot(t: number): void {
    for (let i = 0; i < 9; i++) this.noise(t + i * 0.026 + Math.random() * 0.012, 0.03, 380 + i * 90, 0.12 + i * 0.02);
    this.slide(130, 210, t, 0.26, 'sawtooth', 0.025);
    this.noise(t + 0.25, 0.3, 900, 0.28);
    this.slide(120, 48, t + 0.25, 0.2, 'sine', 0.2);
  }

  /** The finger drawing on the land: soft glassy notes climbing as the line grows. */
  scribe(step: number): void {
    const ac = this.ready();
    if (!ac) return;
    const f = 523 * Math.pow(2, [0, 2, 4, 7, 9][step % 5]! / 12 + Math.min(2, Math.floor(step / 5)));
    this.note(f, ac.currentTime, 0.5, 'sine', 0.035);
    this.note(f * 2.01, ac.currentTime, 0.25, 'sine', 0.012);
  }

  /** Knuckles on wood, on a wall, on the earth, and the Hearth's great slow drum. `n` counts the beats. */
  knock(what: string, n: number, vol: number): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime;
    if (what === 'hearth') {
      this.slide(92 - n * 4, 41, t, 0.75, 'sine', 0.5 * vol);
      this.slide(184, 70, t, 0.22, 'triangle', 0.12 * vol);
      this.noise(t, 0.09, 190, 0.5 * vol);
      this.noise(t + 0.03, 0.7, 700, 0.05 * vol); // the fire answers
    } else if (what === 'ground') {
      this.slide(120, 52, t, 0.2, 'sine', 0.32 * vol);
      this.noise(t, 0.08, 240, 0.28 * vol);
    } else {
      // a hollow door: two close notes and the click of bone
      this.slide(265 + n * 18, 205, t, 0.11, 'triangle', 0.3 * vol);
      this.slide(430 + n * 24, 380, t, 0.06, 'sine', 0.16 * vol);
      this.noise(t, 0.03, 1700, 0.3 * vol);
      this.noise(t + 0.015, 0.16, 3400, 0.03 * vol); // straw shivers
    }
  }

  private grass: { g: GainNode; f: BiquadFilterNode } | null = null;
  /** The palm going over the land, 0..1 with its speed: a hush of grass that opens into a rush of air. */
  brush(k: number): void {
    this.grass = this.hiss(this.grass, k, 0.16 * k, 900 + 1500 * k, 0.7);
  }

  private hum: { g: GainNode } | null = null;
  /** The hand's hold wearing thin, 0..1: a high glassy note, as when a wet finger goes round a cup. */
  thin(k: number): void {
    const ac = this.ready();
    if (!ac || (k < 0.02 && !this.hum)) return;
    if (!this.hum) {
      const g = ac.createGain();
      g.gain.value = 0;
      for (const [f, a] of [[1046, 1], [1049.5, 0.8], [2093, 0.25]] as const) {
        const o = ac.createOscillator(), v = ac.createGain();
        o.frequency.value = f;
        v.gain.value = a;
        o.connect(v).connect(g);
        o.start();
      }
      g.connect(this.master!);
      this.hum = { g };
    }
    this.hum.g.gain.setTargetAtTime(k < 0.02 ? 0 : 0.014 * k * k, ac.currentTime, 0.15);
  }

  /** A looped rush of filtered noise, made on first use. */
  private hiss(it: { g: GainNode; f: BiquadFilterNode } | null, k: number, vol: number, freq: number, q: number): { g: GainNode; f: BiquadFilterNode } | null {
    const ac = this.ready();
    if (!ac || (k < 0.01 && !it)) return it;
    if (!it) {
      const n = ac.sampleRate * 2, buf = ac.createBuffer(1, n, ac.sampleRate), ch = buf.getChannelData(0), src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
      src.buffer = buf;
      src.loop = true;
      f.type = 'bandpass';
      f.Q.value = q;
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master!);
      src.start();
      it = { g, f };
    }
    it.g.gain.setTargetAtTime(k < 0.01 ? 0 : vol, ac.currentTime, 0.07);
    it.f.frequency.setTargetAtTime(freq, ac.currentTime, 0.1);
    return it;
  }

  private gale: { g: GainNode; f: BiquadFilterNode } | null = null;
  /** The wind that draws things into the hand, 0..1: a rush of air whose pitch rises and wavers. */
  wind(k: number): void {
    const t = this.ac?.currentTime ?? 0;
    this.gale = this.hiss(this.gale, k, 0.11 * k, 330 + 420 * k + 110 * Math.sin(t * 3.1) + 60 * Math.sin(t * 7.3), 1.4);
  }

  /** One more thing arrives in the hand: each kind has its own sound, and the notes climb as the armful grows. */
  pluck(kind: string, step: number): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime + 0.32, f = 392 * Math.pow(2, [0, 2, 4, 7, 9][step % 5]! / 12 + Math.min(2, Math.floor(step / 5) * 0.5));
    if (kind === 'rock') {
      this.slide(210 + (step % 4) * 25, 120, t, 0.09, 'sine', 0.14);
      this.noise(t, 0.05, 1300 + (step % 3) * 300, 0.1);
    } else if (kind === 'v') this.slide(320 + (step % 4) * 40, 470 + (step % 4) * 40, t, 0.08, 'sine', 0.05);
    else this.noise(t, kind === 'tree' ? 0.16 : 0.09, kind === 'tree' ? 2300 : kind === 'grain' ? 4200 : 800, 0.07);
    this.note(f, t, 0.35, 'sine', 0.03);
  }

  sfx(k: string): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime;
    if (k === 'build') {
      if (performance.now() - this.chime < 300) return;
      this.chime = performance.now();
    }
    if (k === 'up') {
      this.note(520, t, 0.12, 'triangle', 0.12);
      this.note(780, t + 0.04, 0.1, 'triangle', 0.07);
    } else if (k === 'down') {
      this.note(420, t, 0.12, 'triangle', 0.12);
      this.note(300, t + 0.04, 0.12, 'triangle', 0.07);
    } else if (k === 'build') [523, 659, 784].forEach((f, i) => this.note(f, t + i * 0.07, 0.45, 'sine', 0.09));
    else if (k === 'magic') [659, 784, 988, 1319].forEach((f, i) => this.note(f, t + i * 0.06, 0.7, 'sine', 0.07));
    else if (k === 'settle') this.note(660, t, 0.3, 'sine', 0.06);
    else if (k === 'no') this.note(160, t, 0.18, 'square', 0.03);
    else if (k === 'fizzle') {
      this.noise(t, 0.4, 2600, 0.06);
      this.slide(520, 240, t, 0.35, 'sine', 0.04);
    } else if (k === 'uproot') this.uproot(t);
    else if (k === 'charm') [392, 523, 784].forEach((f, i) => this.slide(f, f * 1.5, t + i * 0.05, 0.5, 'sine', 0.035));
    else if (k === 'grab') this.note(880, t, 0.08, 'triangle', 0.08);
    else if (k === 'full') [523, 784].forEach((f, i) => this.note(f, t + 0.35 + i * 0.09, 0.5, 'triangle', 0.06));
    else if (k === 'throw') this.slide(300, 900, t, 0.25, 'triangle', 0.08);
    else if (k === 'land') this.note(150, t, 0.15, 'sine', 0.12);
    else if (k === 'splash') this.noise(t, 0.35, 900, 0.25);
    else if (k === 'pet') {
      this.note(784, t, 0.3, 'sine', 0.06);
      this.note(988, t + 0.08, 0.35, 'sine', 0.05);
    } else if (k === 'scold') this.slide(300, 160, t, 0.18, 'square', 0.04);
    else if (k === 'sheep') {
      this.slide(340, 300, t, 0.45, 'sawtooth', 0.03);
      this.slide(345, 305, t + 0.02, 0.43, 'sawtooth', 0.02);
    } else if (k === 'chicken') {
      this.slide(900, 600, t, 0.07, 'square', 0.03);
      this.slide(950, 650, t + 0.12, 0.08, 'square', 0.03);
    } else if (k === 'monkey') {
      this.slide(420, 900, t, 0.22, 'sine', 0.07);
      this.slide(500, 1000, t + 0.25, 0.15, 'sine', 0.05);
    }
  }

  /** Gentle pentatonic music: a slow drone every 8 beats, scattered notes; lower and sparser at night. */
  music(rdt: number, night: boolean, festival: boolean): void {
    const ac = this.ready();
    if (!ac || !this.tunes || (this.musT -= rdt) > 0) return;
    this.musT = festival ? 0.32 : 0.55;
    this.beat++;
    const t = ac.currentTime;
    if (this.beat % 8 === 0) [131, 196].forEach((f) => this.note(night ? f * 0.75 : f, t, 3.8, 'sine', 0.035));
    if (Math.random() < (festival ? 0.75 : night ? 0.3 : 0.5)) {
      const f = SCALE[Math.floor(Math.random() * SCALE.length)]!;
      this.note(f * (night ? 0.5 : 1), t, 1.4, 'triangle', 0.035);
    }
  }
}
