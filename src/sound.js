/**
 * Subtle synthesized sound effects using Web Audio API (no external audio assets needed).
 */
class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureCtx() {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone(freq, duration = 0.08, type = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  cardPlay() {
    this.playTone(260, 0.06, 'triangle', 0.07);
    this.playTone(170, 0.05, 'sine', 0.05, 0.02);
  }

  deal() {
    for (let i = 0; i < 4; i++) {
      this.playTone(220 + i * 25, 0.04, 'triangle', 0.04, i * 0.045);
    }
  }

  bid() {
    this.playTone(440, 0.07, 'sine', 0.06);
  }

  trickCollect() {
    this.playTone(330, 0.08, 'sine', 0.06);
    this.playTone(440, 0.1, 'sine', 0.06, 0.06);
  }

  belote() {
    this.playTone(523.25, 0.12, 'triangle', 0.09, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.09, 0.09);
    this.playTone(783.99, 0.22, 'triangle', 0.1, 0.18);
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.09, idx * 0.1);
    });
  }

  sip() {
    // Soft liquid gulp/clink
    this.playTone(340, 0.07, 'sine', 0.06, 0);
    this.playTone(460, 0.08, 'sine', 0.05, 0.06);
  }

  pour() {
    // Quick refill glug
    for (let i = 0; i < 4; i++) {
      this.playTone(280 + i * 55, 0.06, 'sine', 0.05, i * 0.055);
    }
  }

  crunch() {
    // Crisp chips crunch using short filtered noise bursts
    const ctx = this.ensureCtx();
    if (!ctx) return;
    for (let burst = 0; burst < 2; burst++) {
      const start = ctx.currentTime + burst * 0.09;
      const bufferSize = Math.floor(ctx.sampleRate * 0.07);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800 + burst * 400;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.07);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(start);
    }
  }

  praise() {
    this.playTone(523.25, 0.09, 'triangle', 0.08, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.09, 0.07);
  }

  roast() {
    this.playTone(310, 0.11, 'sawtooth', 0.05, 0);
    this.playTone(235, 0.16, 'sawtooth', 0.05, 0.09);
  }

  highFive() {
    // Crisp high-five hand slap + upbeat victory chord!
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufLen = Math.floor(ctx.sampleRate * 0.06);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 1.8);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);

    this.playTone(587.33, 0.14, 'triangle', 0.09, 0.05);
    this.playTone(880.0, 0.22, 'triangle', 0.1, 0.12);
  }

  scribble() {
    // Pen writing on paper notebook
    const ctx = this.ensureCtx();
    if (!ctx) return;
    for (let i = 0; i < 3; i++) {
      const start = ctx.currentTime + i * 0.13;
      const bufLen = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let j = 0; j < bufLen; j++) {
        data[j] = (Math.random() * 2 - 1) * 0.35;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 2600;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.05, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(start);
    }
  }

  slipperWhoosh() {
    this.playTone(220, 0.14, 'sine', 0.06, 0);
    this.playTone(340, 0.12, 'sine', 0.05, 0.06);
  }

  slipperBonk() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Funny hollow cartoon bonk!
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.14);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  puff() {
    // Soft realistic drag + exhale puff
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.28);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.3;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.28);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  lighter() {
    // Crisp metallic flint flick + brief flame whoosh when lighting a fresh smoke
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(1850, 0.03, 'square', 0.05, 0);
    this.playTone(1320, 0.03, 'triangle', 0.05, 0.025);
    const len = Math.floor(ctx.sampleRate * 0.14);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len) * 0.35;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 750;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now + 0.04);
  }

  chatNotify() {
    // Gentle crisp two-tone chat chime
    this.playTone(660, 0.08, 'sine', 0.07, 0);
    this.playTone(880, 0.12, 'sine', 0.08, 0.075);
  }
}

export const sound = new SoundManager();
