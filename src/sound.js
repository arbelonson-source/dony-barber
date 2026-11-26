/** Tiny synthesized scissor "snip" — no audio files, off until the visitor turns it on. */
export class Snipper {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.last = 0;
  }

  enable(on) {
    this.enabled = on;
    if (on && !this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
    }
    if (on) this.ctx?.resume();
  }

  snip(strength = 1) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.last < 0.05) return;
    this.last = now;
    const c = this.ctx;
    // blade slide: band-passed noise sweeping up
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.2;
    bp.frequency.setValueAtTime(2600, now);
    bp.frequency.exponentialRampToValueAtTime(7800, now + 0.07);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.5 * strength, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    src.connect(bp).connect(g).connect(this.master);
    src.start(now, Math.random() * 0.1, 0.1);
    // metallic click when the blades meet
    for (const [f, a] of [[3150, 0.22], [4870, 0.14], [7300, 0.08]]) {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f * (0.97 + Math.random() * 0.06);
      const og = c.createGain();
      const t0 = now + 0.055;
      og.gain.setValueAtTime(0.0001, t0);
      og.gain.exponentialRampToValueAtTime(a * strength, t0 + 0.002);
      og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);
      o.connect(og).connect(this.master);
      o.start(t0);
      o.stop(t0 + 0.08);
    }
  }
}
