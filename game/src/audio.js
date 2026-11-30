// All sound is synthesised here: a low surf bed, a thump when a block breaks, a click when one is set,
// a chime for a pearl, and short fanfares. No audio files, nothing loaded from the network.

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.waveGain = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.startSurf();
  }

  startSurf() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.97 + white * 0.03;
      data[i] = last;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    // A slow swell in the surf's volume keeps the bed from sounding like static.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.07;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    lfo.start();
    this.waveGain = gain;
  }

  tone(freq, duration, { type = 'sine', volume = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  noise(duration, { cutoff = 900, volume = 0.25, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(ctx.currentTime + delay);
  }

  mine() {
    this.noise(0.14, { cutoff: 700, volume: 0.4 });
    this.tone(120, 0.1, { type: 'square', volume: 0.1, slideTo: 70 });
  }

  place() {
    this.tone(240, 0.08, { type: 'triangle', volume: 0.18, slideTo: 170 });
  }

  pearl() {
    this.tone(880, 0.16, { type: 'sine', volume: 0.22 });
    this.tone(1320, 0.24, { type: 'sine', volume: 0.16, delay: 0.08 });
  }

  deny() {
    this.tone(96, 0.16, { type: 'sawtooth', volume: 0.08, slideTo: 70 });
  }

  hurt() {
    this.noise(0.3, { cutoff: 500, volume: 0.5 });
    this.tone(180, 0.35, { type: 'sawtooth', volume: 0.12, slideTo: 60 });
  }

  tide(incoming) {
    this.noise(1.6, { cutoff: incoming ? 1100 : 600, volume: 0.22 });
    this.tone(incoming ? 140 : 260, 1.2, { type: 'sine', volume: 0.07, slideTo: incoming ? 260 : 120 });
  }

  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.55, { type: 'triangle', volume: 0.18, delay: i * 0.16 });
    });
  }

  lose() {
    [392, 311, 233, 155].forEach((f, i) => {
      this.tone(f, 0.5, { type: 'sawtooth', volume: 0.12, delay: i * 0.18 });
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
