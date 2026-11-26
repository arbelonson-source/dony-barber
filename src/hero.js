const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const FRAME_COUNT = 150;
const SNIP_FRAME = 95; // blades close on the lock (Blender timeline)

/** Scroll-scrubbed Blender render ("scroll video") + text beats locked to frames. */
export class Hero {
  constructor(section, { onSnip } = {}) {
    this.section = section;
    this.canvas = section.querySelector('#heroCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.frames = new Array(FRAME_COUNT).fill(null);
    this.current = -1;
    this.onSnip = onSnip;
    this.snipped = false;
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
    this.size = window.innerWidth * (window.devicePixelRatio || 1) > 1100 ? 1080 : 640;
  }

  src(i) {
    return `frames/${this.size}/f${String(i + 1).padStart(4, '0')}.webp`;
  }

  /** Loads frames: a priority subset first (resolves the returned promise), the rest in the background. */
  load(onProgress) {
    const order = [];
    const seen = new Set();
    const add = (i) => { if (i >= 0 && i < FRAME_COUNT && !seen.has(i)) { seen.add(i); order.push(i); } };
    for (let i = 0; i < 12; i++) add(i);
    for (let step of [10, 5, 2, 1]) for (let i = 0; i < FRAME_COUNT; i += step) add(i);
    const critical = 40;
    let done = 0;
    let criticalResolve;
    const criticalDone = new Promise((r) => (criticalResolve = r));
    let next = 0;
    const worker = async () => {
      while (next < order.length) {
        const i = order[next++];
        try {
          const img = new Image();
          img.decoding = 'async';
          img.src = this.src(i);
          await img.decode();
          this.frames[i] = img;
          if (this.current === -1 || Math.abs(i - this.wanted) < Math.abs(this.current - this.wanted)) this.current = -2; // force redraw
        } catch (e) { /* missing frame: nearest loaded frame is used */ }
        done++;
        if (done <= critical) onProgress?.(done / critical);
        if (done === critical) criticalResolve();
      }
    };
    for (let k = 0; k < 6; k++) worker();
    return criticalDone;
  }

  measure() {
    this.top = this.section.offsetTop;
    this.height = this.section.offsetHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = this.section.querySelector('.hero-sticky').clientHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.cw = w;
    this.ch = h;
    this.dpr = dpr;
    this.current = -2;
  }

  setPointer(x, y) {
    this.mx = x;
    this.my = y;
  }

  nearestLoaded(i) {
    for (let d = 0; d < FRAME_COUNT; d++) {
      if (this.frames[i - d]) return i - d;
      if (this.frames[i + d]) return i + d;
    }
    return -1;
  }

  draw(i) {
    const k = this.nearestLoaded(i);
    if (k < 0 || k === this.current) return;
    this.current = k;
    const img = this.frames[k];
    const { ctx, cw, ch, dpr } = this;
    const landscape = cw > ch;
    const size = landscape ? Math.max(ch * 1.12, cw * 0.72) : Math.min(cw * 1.22, ch * 0.92);
    const x = (cw - size) / 2;
    const y = landscape ? (ch - size) / 2 : ch - size * 0.97;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x, y, size, size);
  }

  update(scrollY, vh) {
    const span = this.height - vh;
    const p = clamp((scrollY - this.top) / span);
    const f = Math.round(p * (FRAME_COUNT - 1));
    this.wanted = f;
    this.draw(f);
    if (this.el.frameNo) this.el.frameNo.textContent = String(f + 1).padStart(3, '0');

    const e = this.el;
    // beat 1 — intro
    const out1 = smooth(0.05, 0.16, p);
    if (!this.introLocked) {
      e.intro.style.opacity = 1 - out1;
      e.intro.style.transform = `translate3d(0, ${-out1 * 90}px, 0)`;
      e.intro.style.visibility = out1 >= 1 ? 'hidden' : '';
    }
    e.hint.style.opacity = 1 - smooth(0, 0.03, p);

    // beat 2 — "millimetre after millimetre"
    const out2 = smooth(0.5, 0.56, p);
    e.words.forEach((w, i) => {
      const a = 0.2 + i * 0.065;
      const inn = smooth(a, a + 0.06, p);
      w.style.opacity = inn * (1 - out2);
      w.style.transform = `translate3d(0, ${(1 - inn) * 60 - out2 * 40}%, 0)`;
    });
    e.aside.style.opacity = smooth(0.3, 0.36, p) * (1 - out2);

    // beat 3 — the snip
    const snipP = (SNIP_FRAME - 1) / (FRAME_COUNT - 1);
    const chikIn = smooth(snipP - 0.05, snipP - 0.012, p);
    const chikOut = smooth(snipP + 0.05, snipP + 0.1, p);
    const cut = smooth(snipP - 0.006, snipP + 0.01, p);
    e.chik.style.opacity = chikIn * (1 - chikOut);
    const sc = 1.25 - chikIn * 0.25 + chikOut * 0.1;
    e.chikTop.style.transform = `translate3d(${cut * 2.2}%, ${-cut * 2 - chikOut * 30}%, 0) scale(${sc}) rotate(${-cut * 2}deg)`;
    e.chikBot.style.transform = `translate3d(${-cut * 2.2}%, ${cut * 3 + chikOut * 30}%, 0) scale(${sc}) rotate(${cut * 1.5}deg)`;
    e.chikLine.style.transform = `rotate(-2.2deg) scaleX(${cut * (1 - chikOut)})`;
    if (p >= snipP && !this.snipped) { this.snipped = true; this.onSnip?.(); }
    if (p < snipP - 0.02) this.snipped = false;

    // beat 4 — outro
    const o4 = smooth(0.74, 0.8, p);
    e.outro.style.opacity = o4;
    e.outro.style.transform = `translate3d(0, ${(1 - o4) * 50}px, 0)`;

    // depth: words behind the render drift with scroll, everything shifts a touch with the pointer
    this.px = (this.px ?? 0) + ((this.mx ?? 0) - (this.px ?? 0)) * 0.06;
    this.py = (this.py ?? 0) + ((this.my ?? 0) - (this.py ?? 0)) * 0.06;
    this.canvas.style.transform = `translate3d(${-this.px * 14}px, ${-this.py * 10}px, 0)`;
    this.canvas.style.opacity = 1 - smooth(0.95, 1, p) * 0.9; // hand over to the real-time scissors
    e.bgA.style.transform = `translate3d(calc(${-p * 22}vw + ${this.px * 26}px), ${this.py * 14}px, 0)`;
    e.bgB.style.transform = `translate3d(calc(${p * 22}vw + ${this.px * 26}px), ${this.py * 14}px, 0)`;
    return p;
  }
}
