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
    return this.on ? 0.625 * this.loud : 0;
  }
  get volume(): number {
    return this.loud;
  }
  set volume(v: number) {
    this.loud = Math.min(1, Math.max(0, v || 0));
    remember('hearthvale-volume', String(this.loud));
    this.fade();
  }
  /** Bring the master fader to where it should be: right down when sound is off, or wind, surf and fire would play on. */
  private fade(): void {
    if (this.master && this.ac) this.master.gain.setTargetAtTime(this.gain, this.ac.currentTime, 0.05);
  }
  /** The game is out of sight (another tab, or minimised), where it stands still: so does its sound. */
  away(hidden: boolean): void {
    if (!this.ac) return;
    (hidden ? this.ac.suspend() : this.ac.resume()).catch(() => {});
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
    this.fade();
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

  /** The prayer banner as it is pulled: the rope ticks over the wood, `u` (0..1) the way up. */
  hoist(u: number): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime, f = 210 + u * 120;
    this.slide(f * 1.12, f, t, 0.07, 'triangle', 0.07);
    this.noise(t, 0.035, 1500 + u * 900, 0.12);
  }

  /** The prayer banner runs up (or down) its pole: the rope through the ring, then a call on the horn that climbs with it, or two notes falling. */
  banner(level: number, was: number, vol: number): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime, up = level > was;
    for (let i = 0; i < 6; i++) this.noise(t + i * 0.055, 0.05, (up ? 900 : 1300) + (up ? 1 : -1) * i * 90, 0.1 * vol);
    this.noise(t + 0.36, 0.22, 420, 0.22 * vol);
    const horn = (f: number, at: number, d: number, v: number) => {
      const o = ac.createOscillator(), o2 = ac.createOscillator(), f1 = ac.createBiquadFilter(), g = ac.createGain();
      o.type = o2.type = 'sawtooth';
      for (const [x, k] of [[o, 1], [o2, 1.004]] as const) {
        x.frequency.setValueAtTime(f * 0.94 * k, at);
        x.frequency.exponentialRampToValueAtTime(f * k, at + 0.12);
        x.connect(f1);
        x.start(at);
        x.stop(at + d + 0.1);
      }
      f1.type = 'lowpass';
      f1.frequency.setValueAtTime(260, at);
      f1.frequency.linearRampToValueAtTime(980, at + 0.2);
      f1.frequency.linearRampToValueAtTime(420, at + d);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * vol, at + 0.1);
      g.gain.setValueAtTime(v * vol, at + d * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, at + d);
      f1.connect(g).connect(this.master!);
    };
    if (!up) {
      horn(196, t + 0.3, 0.45, 0.07);
      return horn(147, t + 0.7, 0.8, 0.07);
    }
    horn(147, t + 0.35, 0.5, 0.1);
    horn(220, t + 0.8, level > 1 ? 0.5 : 1.3, 0.11);
    if (level > 1) horn(294, t + 1.25, 1.5, 0.11);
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

  // ----- miracles
  private pours: Record<string, { g: GainNode; f: BiquadFilterNode } | null> = {};
  private spill = 0;
  /** A miracle pouring from the hand: water falls, fire roars, the kind ones shimmer. Null when nothing pours. */
  pour(id: string | null): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime, sway = 1 + 0.12 * Math.sin(t * 5.3) + 0.08 * Math.sin(t * 13.1);
    this.stream('water', id === 'water', 0.13 * sway, 1700, 0.5);
    this.stream('drum', id === 'water', 0.07, 420, 0.8);
    this.stream('fire', id === 'fire', 0.3 * sway, 210 * sway, 0.6);
    this.stream('spit', id === 'fire', 0.035 * sway, 2600, 0.9);
    this.stream('air', id === 'heal' || id === 'shield' || id === 'verdant' || id === 'fest', 0.022, 3200, 2.2);
    if (!id || t < this.spill) return;
    if (id === 'fire') {
      this.noise(t, 0.03, 1400 + Math.random() * 2600, 0.12); // a crackle
      this.spill = t + 0.05 + Math.random() * 0.14;
    } else if (id === 'heal' || id === 'verdant' || id === 'fest' || id === 'shield') {
      const S = id === 'shield' ? [392, 587, 784] : id === 'verdant' ? [330, 392, 494, 587] : id === 'heal' ? [523, 659, 784, 988, 1175] : SCALE;
      this.note(S[Math.floor(Math.random() * S.length)]! * (id === 'fest' ? 2 : 1), t, id === 'shield' ? 1.4 : 0.8, 'sine', 0.032);
      this.spill = t + (id === 'fest' ? 0.09 : 0.14) + Math.random() * 0.1;
    }
  }
  private stream(k: string, on: boolean, vol: number, freq: number, q: number): void {
    this.pours[k] = this.hiss(this.pours[k] ?? null, on ? 1 : 0, vol, freq, q);
  }

  /** Noise whose pitch falls away as it dies, rounder than `noise`: thunder, a blast, a gust. */
  private boom(t0: number, d: number, f0: number, f1: number, vol: number, rise = 0.004): void {
    const ac = this.ac!, n = Math.floor(ac.sampleRate * Math.min(d, 2)), buf = ac.createBuffer(1, n, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf;
    src.loop = true;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(f1, t0 + d);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t0);
    src.stop(t0 + d + 0.05);
  }

  private struck: Record<string, number> = {};
  /** Something a miracle does to the world. `vol` is how near it is, 0..1. */
  strike(what: string, vol: number): void {
    const ac = this.ready();
    if (!ac || vol < 0.04) return;
    const t = ac.currentTime, v = vol;
    // (a dozen of the same at once is one sound)
    if (t - (this.struck[what] ?? -9) < 0.07) return;
    this.struck[what] = t;
    if (what === 'bolt' || what === 'link') {
      const k = what === 'bolt' ? v : v * 0.45;
      this.noise(t, 0.05, 5200, 0.5 * k); // the crack
      this.noise(t + 0.03, 0.12, 2300, 0.4 * k);
      this.boom(t + 0.02, what === 'bolt' ? 0.5 : 0.25, 1500, 180, 0.5 * k);
      if (what === 'bolt') this.boom(t + 0.16, 2.6, 260, 48, 0.55 * k, 0.12); // and the sky answers
    } else if (what === 'crackle') {
      for (let i = 0; i < 4; i++) this.noise(t + Math.random() * 0.25, 0.02, 3000 + Math.random() * 3000, 0.16 * v);
    } else if (what === 'meteor') {
      this.boom(t, 1.8, 900, 42, 0.95 * v);
      this.slide(95, 26, t, 1.1, 'sine', 0.6 * v);
      for (let i = 0; i < 9; i++) this.noise(t + 0.35 + Math.random() * 1.1, 0.05, 500 + Math.random() * 1500, 0.14 * v); // stones coming down
    } else if (what === 'blaze') {
      this.boom(t, 0.9, 1100, 140, 0.55 * v, 0.03);
      this.slide(130, 45, t, 0.4, 'sine', 0.3 * v);
    } else if (what === 'splash') {
      this.noise(t, 0.5, 850, 0.42 * v);
      this.boom(t, 0.35, 700, 160, 0.35 * v);
      this.noise(t + 0.3, 0.8, 2600, 0.12 * v);
    } else if (what === 'gust') {
      this.boom(t, 0.9, 380, 1500, 0.4 * v, 0.28);
      [196, 294, 392].forEach((f, i) => this.note(f, t + i * 0.05, 1.5, 'sine', 0.07 * v));
    } else if (what === 'heal') {
      [523, 659, 784, 1047, 1319].forEach((f, i) => this.note(f, t + i * 0.075, 1.6, 'sine', 0.06 * v));
      this.note(262, t, 1.9, 'triangle', 0.05 * v);
    } else if (what === 'wood') {
      for (let i = 0; i < 14; i++) this.noise(t + i * 0.07 + Math.random() * 0.05, 0.05, 420 + i * 60, 0.13 * v);
      this.noise(t + 0.3, 1.1, 2200, 0.14 * v);
      [294, 370, 440, 587].forEach((f, i) => this.note(f, t + 0.15 + i * 0.13, 1.3, 'triangle', 0.045 * v));
    } else if (what === 'firework') {
      this.boom(t, 0.55, 1300, 90, 0.5 * v);
      for (let i = 0; i < 10; i++) this.noise(t + 0.25 + Math.random() * 0.9, 0.018, 3600 + Math.random() * 2600, 0.09 * v);
    } else if (what === 'cheer') {
      [392, 523, 659, 784, 1047].forEach((f, i) => this.note(f, t + i * 0.09, 0.6, 'triangle', 0.08 * v));
      this.noise(t, 0.35, 3000, 0.12 * v);
    } else if (what === 'douse' || what === 'snuff') {
      this.noise(t, 0.9, 5200, 0.16 * v);
      this.noise(t, 0.4, 2400, 0.1 * v);
    } else if (what === 'fizzle') {
      this.slide(1180, 780, t, 0.4, 'sine', 0.07 * v);
      this.noise(t, 0.3, 3200, 0.12 * v);
    }
  }

  /** A last wish: a small bell as the lantern is lit, a tune that climbs away with it, the candle going out, or paper tearing. */
  wish(what: 'asked' | 'kept' | 'late' | 'cruel', vol: number): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime, v = Math.max(0.45, vol);
    if (what === 'asked') [587, 880].forEach((f, i) => this.note(f, t + i * 0.34, 2.6, 'sine', 0.07 * v));
    else if (what === 'kept') {
      [294, 440, 587, 740, 880, 1175].forEach((f, i) => this.note(f, t + i * 0.24, 2.8, 'sine', 0.065 * v));
      this.note(147, t, 3.6, 'triangle', 0.06 * v);
    } else if (what === 'late') {
      [587, 440, 349].forEach((f, i) => this.note(f, t + i * 0.55, 2.6, 'sine', 0.05 * v));
      this.noise(t + 1.2, 0.5, 2600, 0.03 * v);
    } else {
      for (let i = 0; i < 9; i++) this.noise(t + i * 0.035 + Math.random() * 0.02, 0.045, 2600 + i * 330, 0.17 * v); // paper, all the way down
      [233, 220].forEach((f) => this.note(f, t + 0.25, 2.4, 'triangle', 0.05 * v));
    }
  }

  /** The Red tribe on the move: their horn, a basket going over, them leaving, and a friend at the gate. */
  raid(ev: 'horn' | 'drop' | 'away' | 'gift', vol: number): void {
    const ac = this.ready();
    if (!ac) return;
    const t = ac.currentTime, v = Math.max(ev === 'drop' ? 0 : 0.5, vol);
    if (ev === 'horn') this.blow([[131, 1.1], [196, 1.9]], t, 0.2 * v);
    else if (ev === 'away') this.blow([[196, 0.5], [147, 1.3]], t, 0.09 * v);
    else if (ev === 'gift') {
      this.blow([[196, 0.3], [247, 0.3], [294, 0.9]], t, 0.07 * v);
      [587, 740, 880].forEach((f, i) => this.note(f, t + 0.7 + i * 0.12, 1.4, 'triangle', 0.04 * v));
    } else {
      this.slide(170, 90, t, 0.12, 'sine', 0.25 * v); // the basket
      for (let i = 0; i < 16; i++) this.noise(t + 0.05 + i * 0.028 + Math.random() * 0.02, 0.03, 2400 + Math.random() * 1800, 0.07 * v * (1 - i / 20)); // the grain
    }
  }
  /** A great horn: breath first, then the note swelling and sagging, a little out of tune with its own echo. */
  private blow(notes: [number, number][], t0: number, vol: number): void {
    const ac = this.ac!;
    let t = t0;
    for (const [f, d] of notes) {
      for (const [k, much, late] of [[1, 1, 0], [1.007, 0.6, 0.03], [0.997, 0.22, 0.34], [1.004, 0.1, 0.7]] as const) {
        const o = ac.createOscillator(), b = ac.createBiquadFilter(), g = ac.createGain(), s = t + late, e = s + d;
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f * k * 0.94, s);
        o.frequency.exponentialRampToValueAtTime(f * k, s + 0.09);
        o.frequency.setValueAtTime(f * k, e - 0.12);
        o.frequency.exponentialRampToValueAtTime(f * k * 0.965, e + 0.12);
        b.type = 'lowpass';
        b.Q.value = 1.1;
        b.frequency.setValueAtTime(f * 1.4, s);
        b.frequency.linearRampToValueAtTime(f * 5.2, s + Math.min(0.35, d * 0.5));
        b.frequency.linearRampToValueAtTime(f * 2, e);
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(vol * much, s + 0.1);
        g.gain.setValueAtTime(vol * much * 0.85, Math.max(s + 0.11, e - 0.14));
        g.gain.exponentialRampToValueAtTime(0.0001, e + 0.16);
        o.connect(b).connect(g).connect(this.master!);
        o.start(s);
        o.stop(e + 0.2);
      }
      this.noise(t, 0.12, f * 6, vol * 0.25);
      t += d * 0.96;
    }
  }

  /** The whistle of something coming down out of the sky, or a rocket going up. */
  whistle(up: boolean, vol: number): void {
    const ac = this.ready();
    if (!ac || vol < 0.05) return;
    const t = ac.currentTime;
    if (up) this.slide(620, 1900, t, 0.75, 'sine', 0.028 * vol);
    else {
      this.slide(1500, 210, t, 0.95, 'sine', 0.05 * vol);
      this.boom(t, 0.95, 300, 2200, 0.28 * vol, 0.8);
    }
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
    } else if (k === 'hiss') this.noise(t, 0.7, 5000, 0.12);
    else if (k === 'gift') {
      // something new comes to the hand
      [196, 294, 392, 587, 784, 1175].forEach((f, i) => this.note(f, t + i * 0.11, 2.4, 'sine', 0.07));
      this.slide(98, 196, t, 1.6, 'triangle', 0.07);
    } else if (k === 'pit') {
      // it opens its throat, and shuts it
      this.noise(t, 1.3, 260, 0.32);
      this.slide(150, 38, t, 1.5, 'sawtooth', 0.07);
      this.slide(76, 29, t + 0.15, 1.9, 'sine', 0.22);
      this.noise(t + 0.75, 0.9, 1500, 0.05);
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
