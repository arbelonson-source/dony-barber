import { FrameStore } from './frames.js';
import { HeroGL } from './herogl.js';
import { css } from './css.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const FRAME_COUNT = 150;
const SNIP_FRAME = 95; // blades close on the lock (Blender timeline)

/** Scroll-scrubbed Blender render ("scroll video") + text beats locked to frames. */
export class Hero {
  constructor(section, settings, { onSnip } = {}) {
    this.section = section;
    this.settings = settings;
    this.canvas = section.querySelector('#heroCanvas');
    this.gl = null;
    const glParam = new URLSearchParams(location.search).get('gl');
    if (glParam === '1' || (glParam !== '0' && settings.heroGL)) {
      try {
        this.gl = new HeroGL(this.canvas);
        this.gl.onLost = () => this.#fallbackTo2D();
      } catch (e) { this.gl = null; }
    }
    if (!this.gl) this.ctx = this.canvas.getContext('2d', { alpha: true });
    this.onSnip = onSnip;
    this.snipped = false;
    this.lastDraw = { f: -1 };
    const q = (s) => section.querySelector(s);
    this.el = {
      intro: q('[data-beat="intro"]'),
      hint: q('[data-beat="hint"]'),
      words: [...section.querySelectorAll('.hw')],
      aside: q('[data-beat="aside"]'),
      chik: q('[data-beat="chik"]'),
      chikTop: q('.chik-top'),
      chikBot: q('.chik-bot'),
      chikLine: q('.chik-line'),
      outro: q('[data-beat="outro"]'),
      bgA: q('.hero-bgword--a'),
      bgB: q('.hero-bgword--b'),
      frameNo: q('#frameNo'),
    };
    this.size = settings.frameSize;
    this.store = this.#makeStore(settings);
    this.px = this.py = this.mx = this.my = 0;
  }

  load(onProgress) {
    return this.store.load(onProgress);
  }

  streamRest() {
    return this.store.streamRest();
  }

  #fallbackTo2D() {
    // WebGL context lost: swap in a fresh canvas and keep playing through the 2D path
    this.store.dispose(); // releases GPU frames through the sink while it still exists
    this.store.sink = null;
    this.gl = null;
    const fresh = this.canvas.cloneNode(false);
    this.canvas.replaceWith(fresh);
    this.canvas = fresh;
    this.ctx = fresh.getContext('2d', { alpha: true });
    this.lastDraw.f = -1;
    this.measure();
  }

  applySettings(settings) {
    this.settings = settings;
    if (this.gl && !settings.heroGL) this.#fallbackTo2D();
    if (settings.frameSize !== this.size) {
      // lighter frames: rebuild the store and stream the smaller set in (last image stays up meanwhile)
      this.size = settings.frameSize;
      const old = this.store;
      this.store = this.#makeStore(settings);
      old.dispose();
      this.store.load().then(() => this.store.streamRest());
      this.measure();
    }
    this.store.window = settings.window;
    if (settings.frameStep !== this.store.step) this.store.setStep(settings.frameStep);
    this.lastDraw.f = -1;
  }

  #makeStore(settings) {
    const store = new FrameStore({
      count: FRAME_COUNT,
      src: (i) => `frames/${this.size}/f${String(i + 1).padStart(4, '0')}.webp`,
      step: settings.frameStep,
      window: settings.window,
      concurrency: 2,
      sink: this.gl ? { upload: (i, b) => this.gl.upload(i, b), drop: (i) => this.gl.drop(i) } : null,
    });
    store.onFrameReady = () => (this.lastDraw.f = -1); // redraw when a better frame lands
    return store;
  }

  measure() {
    this.top = this.section.offsetTop;
    this.height = this.section.offsetHeight;
    const w = window.innerWidth;
    const h = this.section.querySelector('.hero-sticky').clientHeight;
    const landscape = w > h;
    this.drawSize = landscape ? Math.max(h * 1.12, w * 0.72) : Math.min(w * 1.22, h * 0.92);
    // never rasterise the canvas finer than the frames themselves: retina gets ~4x fewer pixels to fill
    this.dpr = Math.min(window.devicePixelRatio || 1, Math.max(1, this.size / this.drawSize));
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.cw = w;
    this.ch = h;
    this.landscape = landscape;
    this.lastDraw.f = -1;
    if (this.ctx) {
      // vignette lives in the canvas (one less full-screen compositing layer)
      const g = this.ctx.createRadialGradient(0, 0, 0.5, 0, 0, 1);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.55, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.55)');
      this.vignette = g;
    }
  }

  setPointer(x, y) {
    this.mx = x;
    this.my = y;
  }

  draw(f, ab = 0) {
    if (Math.abs(f - this.lastDraw.f) < 0.01 && Math.abs(ab - (this.lastDraw.ab ?? 0)) < 0.0001) return;
    const pair = this.store.pair(f);
    if (!pair) return;
    this.lastDraw.f = f;
    this.lastDraw.ab = ab;
    const [ia, ib, t] = pair;
    const { cw, ch, dpr, drawSize: size } = this;
    const x = (cw - size) / 2;
    const y = this.landscape ? (ch - size) / 2 : ch - size * 0.97;
    if (this.gl) {
      this.gl.draw(ia, ib, t, { x: x * dpr, y: y * dpr, s: size * dpr }, ab);
      return;
    }
    const ctx = this.ctx;
    const A = this.store.get(ia);
    const B = ib >= 0 ? this.store.get(ib) : null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, cw, ch);
    if (!B || t < 0.03) {
      ctx.drawImage(A, x, y, size, size);
    } else if (t > 0.97) {
      ctx.drawImage(B, x, y, size, size);
    } else {
      // exact premultiplied blend: (1-t)·A + t·B — smooth sub-frame scrubbing
      ctx.globalAlpha = 1 - t;
      ctx.drawImage(A, x, y, size, size);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = t;
      ctx.drawImage(B, x, y, size, size);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(dpr * cw * 0.62, 0, 0, dpr * ch * 0.6, (dpr * cw) / 2, (dpr * ch) / 2);
    ctx.fillStyle = this.vignette;
    ctx.fillRect(-1.7, -1.7, 3.4, 3.4);
  }

  update(scrollY, vh, dt = 0.016, vel = 0) {
    const span = this.height - vh;
    const p = clamp((scrollY - this.top) / span);
    const f = p * (FRAME_COUNT - 1);
    const inView = scrollY < this.top + this.height;
    if (!inView) {
      if (this.wasInView) this.store.dispose(); // free decoded frames while far away
      this.wasInView = false;
      return p;
    }
    this.wasInView = true;
    this.store.seek(f);
    // RGB split: a sharp pulse on the snip + a hint that grows with scroll speed (WebGL path only)
    const snipAt = (SNIP_FRAME - 1) / (FRAME_COUNT - 1);
    const dd = (p - snipAt) / 0.045;
    const pulse = dd > -0.15 && dd < 1 ? Math.exp(-Math.max(0, dd) * 4) * (dd < 0 ? (dd + 0.15) / 0.15 : 1) : 0;
    const ab = this.settings.parallax ? pulse * 0.007 + clamp(Math.abs(vel) / 9000) * 0.0022 : 0;
    this.draw(f, Math.round(ab * 20000) / 20000);
    const e = this.el;
    const fi = Math.round(f);
    if (fi !== this.lastFi) {
      e.frameNo.textContent = String(fi + 1).padStart(3, '0');
      this.lastFi = fi;
    }

    // beat 1 — intro
    const out1 = smooth(0.05, 0.16, p);
    if (!this.introLocked) {
      css(e.intro, 'opacity', (1 - out1).toFixed(3));
      css(e.intro, 'transform', `translate3d(0,${(-out1 * 90).toFixed(1)}px,0)`);
      css(e.intro, 'visibility', out1 >= 1 ? 'hidden' : 'visible');
    }
    css(e.hint, 'opacity', (1 - smooth(0, 0.03, p)).toFixed(3));

    // beat 2 — "millimetre after millimetre"
    const out2 = smooth(0.5, 0.56, p);
    e.words.forEach((w, i) => {
      const a = 0.2 + i * 0.065;
      const inn = smooth(a, a + 0.06, p);
      css(w, 'opacity', (inn * (1 - out2)).toFixed(3));
      css(w, 'transform', `translate3d(0,${((1 - inn) * 60 - out2 * 40).toFixed(1)}%,0)`);
    });
    css(e.aside, 'opacity', (smooth(0.3, 0.36, p) * (1 - out2)).toFixed(3));

    // beat 3 — the snip, with a short scroll-driven impact shake
    const snipP = (SNIP_FRAME - 1) / (FRAME_COUNT - 1);
    const chikIn = smooth(snipP - 0.05, snipP - 0.012, p);
    const chikOut = smooth(snipP + 0.05, snipP + 0.1, p);
    const cut = smooth(snipP - 0.006, snipP + 0.01, p);
    css(e.chik, 'opacity', (chikIn * (1 - chikOut)).toFixed(3));
    const sc = (1.25 - chikIn * 0.25 + chikOut * 0.1).toFixed(3);
    css(e.chikTop, 'transform', `translate3d(${(cut * 2.2).toFixed(2)}%,${(-cut * 2 - chikOut * 30).toFixed(2)}%,0) scale(${sc}) rotate(${(-cut * 2).toFixed(2)}deg)`);
    css(e.chikBot, 'transform', `translate3d(${(-cut * 2.2).toFixed(2)}%,${(cut * 3 + chikOut * 30).toFixed(2)}%,0) scale(${sc}) rotate(${(cut * 1.5).toFixed(2)}deg)`);
    css(e.chikLine, 'transform', `rotate(-2.2deg) scaleX(${(cut * (1 - chikOut)).toFixed(3)})`);
    if (p >= snipP && !this.snipped) { this.snipped = true; this.onSnip?.(); }
    if (p < snipP - 0.02) this.snipped = false;
    const d = (p - snipP) / 0.03;
    const shake = d > 0 && d < 1 ? Math.sin(d * 40) * (1 - d) * 7 : 0;

    // beat 4 — outro
    const o4 = smooth(0.74, 0.8, p);
    css(e.outro, 'opacity', o4.toFixed(3));
    css(e.outro, 'transform', `translate3d(0,${((1 - o4) * 50).toFixed(1)}px,0)`);

    // depth: words drift with scroll; the render follows the pointer a touch
    const k = 1 - Math.exp(-dt * 4);
    this.px += (this.mx - this.px) * k;
    this.py += (this.my - this.py) * k;
    const par = this.settings.parallax ? 1 : 0;
    css(this.canvas, 'transform', `translate3d(${(-this.px * 14 * par + shake).toFixed(1)}px,${(-this.py * 10 * par + shake * 0.6).toFixed(1)}px,0)`);
    css(this.canvas, 'opacity', (1 - smooth(0.95, 1, p) * 0.9).toFixed(3));
    if (!this.settings.depthLayers) return p;
    css(e.bgA, 'transform', `translate3d(calc(${(-p * 22).toFixed(2)}vw + ${(this.px * 26 * par).toFixed(1)}px),${(this.py * 14 * par).toFixed(1)}px,0)`);
    css(e.bgB, 'transform', `translate3d(calc(${(p * 22).toFixed(2)}vw + ${(this.px * 26 * par).toFixed(1)}px),${(this.py * 14 * par).toFixed(1)}px,0)`);
    return p;
  }
}
