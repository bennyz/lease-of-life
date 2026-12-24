// Everything you hear is synthesised here with WebAudio: a layered score that
// thickens as the board comes to life, and the sound effects. No audio files.

import { clamp } from './util.js';

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// Two bars per chord. D minor, drifting to its brighter relatives.
const CHORDS = [
  { root: 38, pad: [50, 57, 60, 64, 65], arp: [62, 65, 69, 72, 76, 72, 69, 65] }, // Dm9
  { root: 34, pad: [46, 53, 57, 62, 65], arp: [58, 62, 65, 69, 74, 69, 65, 62] }, // Bbmaj7
  { root: 41, pad: [53, 57, 60, 64, 67], arp: [65, 69, 72, 76, 79, 76, 72, 69] }, // Fmaj9
  { root: 36, pad: [48, 55, 57, 62, 64], arp: [60, 64, 67, 69, 74, 69, 67, 64] }, // C6/9
];
const LEAD_SCALE = [74, 77, 79, 81, 84, 86, 89];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 0.8;
    this.intensity = 0;
    this.over = false; // overclocked: every layer, and faster
    this.step = 0;
    this.nextTime = 0;
    this.leadIdx = 3;
    this._loops = {};
  }

  // Must be called from a click or key handler.
  init() {
    if (this.ctx) {
      this.ctx.resume?.().catch?.(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    this.ctx = ctx;
    ctx.resume?.().catch?.(() => {});

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(2.8, 2.4);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.reverb.connect(wet).connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.7;
    this.musicBus.connect(this.master);
    this.musicSend = ctx.createGain();
    this.musicSend.gain.value = 0.5;
    this.musicBus.connect(this.musicSend).connect(this.reverb);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);
    this.sfxSend = ctx.createGain();
    this.sfxSend.gain.value = 0.22;
    this.sfxBus.connect(this.sfxSend).connect(this.reverb);

    // Echo for the arpeggio and lead.
    this.delay = ctx.createDelay(1.5);
    this.delay.delayTime.value = (60 / 96) * 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.36;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 2600;
    this.delay.connect(dlp).connect(fb).connect(this.delay);
    dlp.connect(this.musicBus);

    this.layers = {};
    for (const name of ['pad', 'bass', 'arp', 'drums', 'lead']) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.musicBus);
      this.layers[name] = g;
    }
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 700;
    this.padFilter.Q.value = 0.6;
    this.padFilter.connect(this.layers.pad);

    this.noiseBuf = this._noise(2);
    this.nextTime = ctx.currentTime + 0.1;
    this._applyIntensity(0.01);
    this._timer = setInterval(() => this._schedule(), 50);
  }

  _impulse(seconds, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  _noise(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  setMuted(m) {
    this.muted = m;
    this.setVolume(this.volume);
  }

  // 0 title, 1 leased, 2 powered, 3 flashing, 4 booting, 5 alive.
  setIntensity(n) {
    if (n === this.intensity) return;
    this.intensity = n;
    this._applyIntensity(1.6);
  }

  setOver(on) {
    if (on === this.over) return;
    this.over = on;
    this._applyIntensity(on ? 0.1 : 0.8);
    if (on) {
      this._tone({ type: 'sawtooth', f0: 80, f1: 960, dur: 0.5, gain: 0.2, attack: 0.05 });
      this._burst({ dur: 0.9, type: 'bandpass', f0: 500, f1: 7000, gain: 0.3, q: 1.4 });
      this._tone({ f0: 140, f1: 30, dur: 0.7, gain: 0.45, delay: 0.05 });
      this.chime([0, 7, 12, 19], 74, 0.05, 0.16);
    } else {
      this._tone({ type: 'sawtooth', f0: 620, f1: 60, dur: 0.6, gain: 0.14 });
    }
  }

  overReady() {
    this.chime([0, 5, 12], 79, 0.06, 0.16);
  }

  get _level() {
    return this.over ? 5 : this.intensity;
  }

  _applyIntensity(tc) {
    if (!this.ctx) return;
    const n = this._level;
    const t = this.ctx.currentTime;
    const set = (name, v) => this.layers[name].gain.setTargetAtTime(v, t, tc);
    set('pad', n >= 5 ? 0.3 : 0.38);
    set('bass', n >= 2 ? 0.5 : 0);
    set('arp', n >= 3 ? 0.2 : 0);
    set('drums', n >= 4 ? 0.5 : 0);
    set('lead', n >= 5 ? 0.22 : 0);
    this.padFilter.frequency.setTargetAtTime(520 + n * 380, t, tc);
  }

  _schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const stepDur = 60 / (this.over ? 126 : 96) / 4;
    if (this.nextTime < ctx.currentTime - 0.5) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.3) {
      this._playStep(this.step, this.nextTime, stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  }

  _playStep(step, t, sd) {
    const n = this._level;
    const chord = CHORDS[Math.floor(step / 32) % CHORDS.length];
    const s16 = step % 16;
    if (step % 32 === 0) {
      for (const note of chord.pad) this._padVoice(midi(note), t, sd * 34);
    }
    if (n >= 2 && (s16 === 0 || s16 === 6 || s16 === 10)) {
      this._bass(midi(chord.root + (s16 === 10 ? 12 : 0)), t, sd * 3.2);
    }
    if (n >= 3) {
      const note = chord.arp[step % chord.arp.length] + (step % 32 >= 24 ? 12 : 0);
      this._pluck(midi(note), t, 0.16, this.layers.arp, step % 4 === 0 ? 1 : 0.6);
    }
    if (n >= 4) {
      if (s16 === 0 || s16 === 8 || (s16 === 11 && step % 32 > 16)) this._kick(t);
      if (s16 === 4 || s16 === 12) this._snare(t);
      if (step % 2 === 1 || s16 === 14) this._hat(t, step % 4 === 3 ? 0.5 : 0.28);
    }
    if (n >= 5 && step % 2 === 0 && Math.random() < 0.42) {
      this.leadIdx = clamp(this.leadIdx + Math.floor(Math.random() * 5) - 2, 0, LEAD_SCALE.length - 1);
      this._bell(midi(LEAD_SCALE[this.leadIdx]), t, 0.5);
    }
  }

  _padVoice(freq, t, dur) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.11, t + 1.6);
    g.gain.setValueAtTime(0.11, t + dur - 1.6);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
    g.connect(this.padFilter);
    for (const det of [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.7);
    }
  }

  _bass(freq, t, dur) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.layers.bass);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _pluck(freq, t, dur, dest, vel = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3200 * vel + 600, t);
    f.frequency.exponentialRampToValueAtTime(400, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f).connect(g);
    g.connect(dest);
    g.connect(this.delay);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _bell(freq, t, dur) {
    const ctx = this.ctx;
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const mg = ctx.createGain();
    car.frequency.value = freq;
    mod.frequency.value = freq * 3.01;
    mg.gain.setValueAtTime(freq * 1.2, t);
    mg.gain.exponentialRampToValueAtTime(1, t + dur);
    mod.connect(mg).connect(car.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    car.connect(g);
    g.connect(this.layers.lead);
    g.connect(this.delay);
    car.start(t);
    mod.start(t);
    car.stop(t + dur + 0.02);
    mod.stop(t + dur + 0.02);
  }

  _kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(g).connect(this.layers.drums);
    o.start(t);
    o.stop(t + 0.3);
  }

  _noiseHit(t, dur, type, freq, gain, dest, q = 0.8) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.02);
    return f;
  }

  _snare(t) {
    this._noiseHit(t, 0.16, 'bandpass', 1900, 0.35, this.layers.drums, 0.7);
  }

  _hat(t, gain) {
    this._noiseHit(t, 0.045, 'highpass', 7500, gain * 0.5, this.layers.drums);
  }

  // ---- sound effects ----

  _tone({ type = 'sine', f0, f1 = f0, dur = 0.15, gain = 0.3, attack = 0.005, delay = 0, dest }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(dest || this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  _burst({ dur = 0.2, type = 'bandpass', f0 = 1200, f1 = f0, gain = 0.3, q = 1, delay = 0 }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const f = this._noiseHit(t, dur, type, f0, gain, this.sfxBus, q);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  }

  jump() {
    this._tone({ type: 'triangle', f0: 320, f1: 640, dur: 0.14, gain: 0.22 });
  }

  doubleJump() {
    this._tone({ type: 'triangle', f0: 480, f1: 1040, dur: 0.16, gain: 0.22 });
    this._burst({ dur: 0.12, f0: 2400, f1: 5000, gain: 0.08 });
  }

  dash(homing = false) {
    this._burst({ dur: 0.26, type: 'bandpass', f0: 600, f1: 4200, gain: 0.34, q: 1.4 });
    this._tone({ type: 'sawtooth', f0: 180, f1: 90, dur: 0.18, gain: 0.1 });
    if (homing) this._tone({ type: 'triangle', f0: 700, f1: 1900, dur: 0.16, gain: 0.14 });
  }

  // ---- the kernel panic ----

  panicStart() {
    for (const [f, d] of [[196, 0], [185, 0], [98, 0.02]]) this._tone({ type: 'sawtooth', f0: f * 1.5, f1: f * 0.5, dur: 1.5, gain: 0.16, delay: d });
    this._burst({ dur: 1.1, type: 'bandpass', f0: 5200, f1: 180, gain: 0.3, q: 1.4 });
    [0, 0.34, 0.68].forEach((d) => this._tone({ type: 'square', f0: 740, f1: 700, dur: 0.16, gain: 0.1, delay: d }));
  }

  panicRoar(k = 1) {
    this._tone({ type: 'sawtooth', f0: 62, f1: 38, dur: 1.7 * k, gain: 0.32 * k, attack: 0.1 });
    this._tone({ type: 'sawtooth', f0: 93, f1: 55, dur: 1.5 * k, gain: 0.2 * k, attack: 0.16 });
    this._tone({ type: 'square', f0: 311, f1: 147, dur: 1.2 * k, gain: 0.07 * k, attack: 0.05 });
    this._burst({ dur: 1.4 * k, type: 'bandpass', f0: 240, f1: 1700, gain: 0.26 * k, q: 1.2 });
  }

  panicWind() {
    this._tone({ type: 'sawtooth', f0: 70, f1: 620, dur: 0.85, gain: 0.16, attack: 0.12 });
    this._tone({ type: 'square', f0: 1320, dur: 0.07, gain: 0.1 });
    this._tone({ type: 'square', f0: 1320, dur: 0.07, gain: 0.1, delay: 0.16 });
  }

  panicCharge() {
    this._burst({ dur: 0.7, type: 'bandpass', f0: 380, f1: 2600, gain: 0.42, q: 1.1 });
    this._tone({ type: 'sawtooth', f0: 120, f1: 46, dur: 0.7, gain: 0.26 });
  }

  panicShort() {
    this._burst({ dur: 0.34, type: 'highpass', f0: 1600, f1: 7000, gain: 0.42 });
    this._tone({ type: 'square', f0: 980, f1: 90, dur: 0.42, gain: 0.18 });
    this.chime([0, 7, 12], 74, 0.05, 0.16);
  }

  panicHit(n = 0) {
    this._tone({ f0: 130, f1: 26, dur: 0.9, gain: 0.5 });
    this._burst({ dur: 0.8, type: 'lowpass', f0: 5200, f1: 120, gain: 0.44 });
    this._tone({ type: 'sawtooth', f0: 520, f1: 70, dur: 0.8, gain: 0.18 });
    [0, 4, 7, 12].forEach((s, i) => this._tone({ type: 'triangle', f0: midi(69 + n * 3 + s), dur: 0.4, gain: 0.16, delay: 0.12 + i * 0.07 }));
  }

  panicShrug() {
    this._tone({ type: 'square', f0: 150, f1: 118, dur: 0.16, gain: 0.14 });
    this._burst({ dur: 0.1, type: 'bandpass', f0: 700, gain: 0.16, q: 3 });
  }

  panicDie() {
    this._tone({ f0: 90, f1: 20, dur: 1.9, gain: 0.55 });
    this._burst({ dur: 1.8, type: 'lowpass', f0: 7000, f1: 90, gain: 0.5 });
    for (let i = 0; i < 7; i++) this._tone({ type: 'square', f0: midi(93 - i * 5), f1: midi(86 - i * 5), dur: 0.09, gain: 0.09, delay: i * 0.055 });
  }

  // a jumper wire flies out, and its plug snaps home
  wireThrow(len = 30) {
    this._burst({ dur: 0.2, type: 'bandpass', f0: 1100, f1: 5600, gain: 0.24, q: 3 });
    this._tone({ type: 'triangle', f0: 260, f1: 1100 + len * 8, dur: 0.17, gain: 0.16 });
  }

  wireLatch() {
    this._burst({ dur: 0.05, type: 'highpass', f0: 3600, gain: 0.3 });
    this._tone({ type: 'square', f0: 1480, f1: 1180, dur: 0.06, gain: 0.08 });
    this._tone({ type: 'triangle', f0: midi(81), dur: 0.2, gain: 0.16, delay: 0.03 });
    this._tone({ type: 'triangle', f0: midi(88), dur: 0.3, gain: 0.13, delay: 0.08 });
  }

  wireMiss() {
    this._tone({ type: 'square', f0: 220, f1: 170, dur: 0.07, gain: 0.08 });
  }

  wireBack() {
    this._tone({ type: 'sine', f0: midi(79), dur: 0.1, gain: 0.07 });
  }

  slamStart() {
    this._tone({ type: 'sawtooth', f0: 900, f1: 160, dur: 0.2, gain: 0.1 });
    this._burst({ dur: 0.2, type: 'bandpass', f0: 3600, f1: 500, gain: 0.14, q: 1.2 });
  }

  slam() {
    this._tone({ f0: 150, f1: 34, dur: 0.42, gain: 0.34 });
    this._burst({ dur: 0.3, type: 'lowpass', f0: 2600, f1: 180, gain: 0.24 });
    this._burst({ dur: 0.07, type: 'highpass', f0: 3000, gain: 0.14 });
  }

  // the multiplier went up: a short rising arpeggio, higher each step
  comboUp(mult = 2) {
    const base = 74 + Math.min(mult, 8) * 2;
    [0, 4, 7].forEach((n, i) => this._tone({ type: 'triangle', f0: midi(base + n), dur: 0.16, gain: 0.13, delay: i * 0.045 }));
  }

  // a surge is coming: a rising whine
  surge() {
    this._tone({ type: 'sawtooth', f0: 90, f1: 520, dur: 1.2, gain: 0.09, attack: 0.3 });
    this._burst({ dur: 1.2, type: 'bandpass', f0: 300, f1: 2600, gain: 0.1, q: 3 });
  }

  land(strength = 1) {
    this._tone({ f0: 150, f1: 60, dur: 0.12, gain: 0.22 * strength });
    this._burst({ dur: 0.07, type: 'lowpass', f0: 500, gain: 0.14 * strength });
  }

  bounce() {
    this._tone({ type: 'sine', f0: 180, f1: 760, dur: 0.3, gain: 0.3 });
    this._tone({ type: 'square', f0: 90, f1: 380, dur: 0.2, gain: 0.07 });
  }

  bit(combo = 0) {
    const f = midi(86 + [0, 2, 4, 7, 9, 12, 14, 16][Math.min(combo, 7)]);
    this._tone({ type: 'sine', f0: f, dur: 0.16, gain: 0.14 });
    this._tone({ type: 'sine', f0: f * 2, dur: 0.1, gain: 0.05 });
  }

  token() {
    [0, 4, 7, 12].forEach((n, i) => this._tone({ type: 'triangle', f0: midi(76 + n), dur: 0.22, gain: 0.18, delay: i * 0.06 }));
  }

  hit() {
    this._tone({ type: 'sawtooth', f0: 220, f1: 55, dur: 0.32, gain: 0.3 });
    this._burst({ dur: 0.22, type: 'bandpass', f0: 900, f1: 200, gain: 0.3, q: 2 });
  }

  fall() {
    this._tone({ type: 'sine', f0: 600, f1: 70, dur: 0.7, gain: 0.25 });
  }

  // `chain`: how many in a row. Each one rings a step higher up a pentatonic scale.
  zap(chain = 1) {
    const step = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(Math.max(chain, 1), 11) - 1];
    // several in the same instant (a slam into a pack): one crack, then only the rising notes
    const now = this.ctx ? this.ctx.currentTime : 0;
    const again = now - (this._zapAt ?? -1) < 0.04;
    this._zapN = again ? this._zapN + 1 : 0;
    this._zapAt = now;
    if (!again) {
      this._burst({ dur: 0.2, type: 'highpass', f0: 2000, f1: 6000, gain: 0.3 });
      this._tone({ type: 'square', f0: 880, f1: 110, dur: 0.18, gain: 0.14 });
    }
    this._tone({ type: 'sine', f0: midi(76 + step), dur: 0.24, gain: again ? 0.09 : 0.16, delay: 0.03 + this._zapN * 0.05 });
    if (!again) this._tone({ type: 'triangle', f0: midi(88 + step), dur: 0.16, gain: 0.07, delay: 0.05 });
  }

  relay() {
    this._burst({ dur: 0.03, type: 'highpass', f0: 3000, gain: 0.6 });
    this._tone({ f0: 110, f1: 50, dur: 0.22, gain: 0.5, delay: 0.01 });
    this._burst({ dur: 0.05, type: 'bandpass', f0: 1400, gain: 0.4, delay: 0.09 });
  }

  powerOn() {
    this._tone({ type: 'sawtooth', f0: 40, f1: 160, dur: 2.2, gain: 0.16, attack: 0.6 });
    this._tone({ type: 'sine', f0: 60, f1: 240, dur: 2.4, gain: 0.3, attack: 0.5 });
    this._burst({ dur: 2.2, type: 'bandpass', f0: 300, f1: 5000, gain: 0.12, q: 3 });
  }

  powerOff() {
    this._tone({ type: 'sine', f0: 220, f1: 36, dur: 0.6, gain: 0.3 });
  }

  tile(pitch = 0) {
    this._tone({ type: 'square', f0: midi(74 + (pitch % 12)), dur: 0.06, gain: 0.09 });
  }

  corrupt() {
    this._tone({ type: 'sawtooth', f0: 140, f1: 100, dur: 0.14, gain: 0.14 });
  }

  chime(notes = [0, 4, 7], base = 74, gap = 0.07, gain = 0.2) {
    notes.forEach((n, i) => {
      this._tone({ type: 'triangle', f0: midi(base + n), dur: 0.5, gain, delay: i * gap });
      this._tone({ type: 'sine', f0: midi(base + n + 12), dur: 0.4, gain: gain * 0.4, delay: i * gap });
    });
  }

  leaseAcquired() {
    this.chime([0, 7, 12], 69, 0.09, 0.22);
  }

  unitOk() {
    this.chime([0, 5, 9], 72, 0.06, 0.18);
  }

  flashDone() {
    this.chime([0, 4, 7, 11, 14], 70, 0.07, 0.18);
  }

  testPass(i = 0) {
    this.chime([0, 4, 7], 72 + [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17][i % 11], 0.05, 0.2);
  }

  testFail() {
    this._tone({ type: 'sawtooth', f0: 196, f1: 185, dur: 0.4, gain: 0.22 });
    this._tone({ type: 'sawtooth', f0: 139, f1: 131, dur: 0.4, gain: 0.22 });
  }

  fanfare() {
    this.chime([0, 4, 7, 12, 16, 19, 24], 62, 0.11, 0.24);
    this._burst({ dur: 1.4, type: 'highpass', f0: 5000, gain: 0.08, delay: 0.5 });
  }

  expired() {
    [0, -1, -3, -7].forEach((n, i) => this._tone({ type: 'sawtooth', f0: midi(57 + n), dur: 0.5, gain: 0.2, delay: i * 0.22 }));
  }

  warn() {
    this._tone({ type: 'square', f0: 880, dur: 0.07, gain: 0.14 });
  }

  click() {
    this._tone({ type: 'square', f0: 660, dur: 0.04, gain: 0.08 });
  }

  // Looping sounds whose pitch follows the game (rail grind, jumpstart charge).
  loop(name, on, amount = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    let L = this._loops[name];
    if (on && !L) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.sfxBus);
      const o = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      f.type = 'bandpass';
      f.Q.value = name === 'rail' ? 2.5 : 6;
      o.type = 'sawtooth';
      const og = ctx.createGain();
      og.gain.value = name === 'rail' ? 0.05 : 0.2;
      o.connect(og).connect(g);
      src.connect(f).connect(g);
      o.start();
      src.start();
      L = this._loops[name] = { g, o, f, src };
    }
    if (!L) return;
    const t = ctx.currentTime;
    if (on) {
      if (name === 'rail') {
        L.g.gain.setTargetAtTime(0.16, t, 0.05);
        L.o.frequency.setTargetAtTime(70 + amount * 4, t, 0.05);
        L.f.frequency.setTargetAtTime(900 + amount * 90, t, 0.05);
      } else {
        L.g.gain.setTargetAtTime(0.12, t, 0.03);
        L.o.frequency.setTargetAtTime(90 + amount * 420, t, 0.03);
        L.f.frequency.setTargetAtTime(500 + amount * 5000, t, 0.03);
      }
    } else {
      L.g.gain.setTargetAtTime(0, t, 0.04);
      const dead = L;
      this._loops[name] = null;
      setTimeout(() => {
        try {
          dead.o.stop();
          dead.src.stop();
          dead.g.disconnect();
        } catch { /* already stopped */ }
      }, 400);
    }
  }
}
