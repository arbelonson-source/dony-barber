import gsap from 'gsap';
import { css } from './css.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const CUT_START = 0.9; // seam at 90% of the viewport height -> cut begins
const CUT_END = 0.3; // seam at 30% -> cut is complete
const APPROACH = 0.38; // progress (before 0) the scissors spends flying in
const EXIT = 0.32;

/**
 * Each section ends in a "flap": a strip of that section's paper hanging over the next section,
 * marked with a dashed "cut here" line. Scrolling drives the scissors along the line; the cut part
 * droops from the blades and, once the cut is through, falls off the page like paper.
 *
 * Everything here is transform-only (no clip-path / filter animation): each piece is an
 * overflow window sliding one way while its content slides the other, so the compositor
 * does all the work and nothing is repainted while cutting.
 */
export class Cuts {
  constructor(flapEls, { onSnip, onCut, settings } = {}) {
    this.onSnip = onSnip;
    this.onCut = onCut;
    this.settings = settings;
    this.flaps = flapEls.map((el, i) => this.#build(el, i));
  }

  #build(el, index) {
    const dir = el.dataset.dir === 'ltr' ? 'ltr' : 'rtl';
    const label = el.querySelector('.flap-label');
    label.remove();
    const piece = (cls, withShade) => {
      const root = document.createElement('div');
      root.className = cls;
      if (withShade) root.innerHTML = '<div class="flap-shade"></div>';
      const win = document.createElement('div');
      win.className = 'flap-win';
      const face = document.createElement('div');
      face.className = 'flap-face';
      face.innerHTML = `<div class="flap-dash"></div><div class="flap-hint"><span>✂</span><span>גזרו כאן — המשיכו לגלול</span></div>`;
      face.append(label.cloneNode(true));
      win.append(face);
      root.append(win);
      return { root, win, face, shade: root.querySelector('.flap-shade') };
    };
    const stay = piece('flap-stay', false);
    const drop = piece('flap-drop', true);
    const glint = document.createElement('div');
    glint.className = 'flap-glint';
    el.append(stay.root, drop.root, glint);
    const f = { el, index, dir, chapter: el.parentElement, stay, drop, glint, fall: { v: 0 }, goal: 0, snipIdx: null, seamPage: 0, w: 0, seed: Math.random() * 10 };
    css(glint, 'transformOrigin', dir === 'rtl' ? '100% 50%' : '0% 50%');
    return f;
  }

  setSettings(settings) {
    this.settings = settings;
  }

  measure() {
    for (const f of this.flaps) {
      f.seamPage = f.chapter.offsetTop + f.chapter.offsetHeight;
      f.w = f.el.clientWidth || window.innerWidth;
    }
  }

  /**
   * Updates the flaps and returns the scissors target pose.
   * ctx: { scrollY, vw, vh, time, velocity, mobile }
   */
  update(ctx) {
    const { scrollY, vh, mobile } = ctx;
    let active = null;
    let activeP = 0;
    const span = (CUT_START - CUT_END) * vh;
    const shadows = this.settings?.shadows !== false;

    for (const f of this.flaps) {
      const seamY = f.seamPage - scrollY;
      const p = (CUT_START * vh - seamY) / span;
      f.p = p;
      f.seamY = seamY;
      const W = f.w;
      const cut = clamp(p);
      const cutX = f.dir === 'rtl' ? W * (1 - cut) : W * cut;
      const sign = f.dir === 'rtl' ? 1 : -1;

      const goal = p >= 1 ? 1 : 0;
      if (goal !== f.goal) {
        f.goal = goal;
        gsap.killTweensOf(f.fall);
        // crossed by a jump (anchor link / fast fling) rather than a scroll: snap, don't animate
        const jumped = goal ? p > 1.6 : p < -0.6;
        if (jumped) {
          f.fall.v = goal;
        } else if (goal) {
          gsap.to(f.fall, { v: 1, duration: 1.35, ease: 'power2.in' });
          this.#glint(f);
          this.onCut?.(f.dir === 'rtl' ? -1 : 1);
        } else {
          gsap.to(f.fall, { v: 0, duration: 0.6, ease: 'power3.out' });
        }
      }

      const offscreen = seamY > vh * 1.15 || seamY < -vh * 1.4;
      const settled = f.fall.v === goal;
      if (offscreen && settled) {
        css(f.el, 'visibility', 'hidden');
        continue;
      }
      css(f.el, 'visibility', 'visible');

      // windows: the stay piece shows the uncut part, the drop piece the cut part
      // rtl: stay = [0, cutX] (left-anchored), drop = [cutX, W]; ltr is the mirror
      this.#slide(f.stay, f.dir === 'rtl', cutX, W);
      this.#slide(f.drop, f.dir !== 'rtl', cutX, W);
      css(f.stay.root, 'display', cut >= 1 ? 'none' : 'block');
      const fallE = f.fall.v;
      css(f.drop.root, 'display', cut <= 0 || fallE >= 1 ? 'none' : 'block');

      // the cut piece droops from the blades, then falls like paper: tilts back, flutters, drifts
      const droop = (mobile ? 9 : 6.5) * Math.pow(cut, 0.85);
      const flutter = Math.sin(fallE * Math.PI * 2.2 + f.seed) * 14 * fallE;
      const rot = sign * (droop + fallE * 20);
      const rx = cut * 4 + fallE * 58;
      const ty = fallE * vh * 1.25;
      const tx = sign * fallE * W * 0.06;
      css(f.drop.root, 'transformOrigin', `${cutX.toFixed(1)}px 0px`);
      css(f.drop.root, 'transform', `translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg) rotateX(${rx.toFixed(1)}deg) rotateY(${flutter.toFixed(1)}deg)`);
      if (f.drop.shade) {
        const frac = f.dir === 'rtl' ? (W - cutX) / W : cutX / W;
        css(f.drop.shade, 'display', shadows && frac > 0 ? 'block' : 'none');
        css(f.drop.shade, 'transformOrigin', f.dir === 'rtl' ? '100% 0' : '0 0');
        css(f.drop.shade, 'transform', `scaleX(${frac.toFixed(4)})`);
        css(f.drop.shade, 'opacity', (0.55 + fallE * 0.45).toFixed(2));
      }

      if (p > -APPROACH && p < 1 + EXIT && !active) {
        active = f;
        activeP = p;
      }
    }

    return this.#pose(active, activeP, ctx);
  }

  #slide(part, leftAnchored, x, W) {
    // fixed-width window: [0, x] or [x, W] is visible; the face is counter-shifted so it stays put
    const winX = leftAnchored ? x - W : x;
    css(part.win, 'transform', `translate3d(${winX.toFixed(1)}px,0,0)`);
    css(part.face, 'transform', `translate3d(${(-winX).toFixed(1)}px,0,0)`);
  }

  #glint(f) {
    gsap.killTweensOf(f.glint);
    gsap.fromTo(f.glint, { scaleX: 0, opacity: 1 }, { scaleX: 1, duration: 0.32, ease: 'power2.out' });
    gsap.to(f.glint, { opacity: 0, duration: 0.5, delay: 0.3, ease: 'power1.out' });
  }

  #restPose(side, ctx) {
    const { vw, vh, time, velocity, scrollY, mobile } = ctx;
    const bob = this.settings?.bob !== false;
    const inset = mobile ? -4 : Math.max(26, ((vw - 1440) / 2 + 72) * 0.5);
    const speed = clamp(Math.abs(velocity) / 2600);
    const t = bob ? time : 0;
    return {
      visible: true,
      x: side === 'left' ? inset : vw - inset,
      y: vh * 0.56 + Math.sin(t * 0.9) * 10,
      heading: -Math.PI / 2 + Math.sin(t * 0.6) * 0.1 + clamp(velocity / 4000, -0.3, 0.3) * (side === 'left' ? 1 : -1),
      roll: 0.75 + Math.sin(t * 0.45) * 0.5 + scrollY * 0.0012,
      theta: 0.05 + speed * 0.3 * (0.5 + 0.5 * Math.sin(scrollY * 0.018)),
      lengthPx: mobile ? 120 : clamp(vw * 0.12, 150, 230),
      offset: 0,
      snap: 7,
      mode: 'rest',
    };
  }

  #cutPose(f, p, ctx) {
    const { mobile, time } = ctx;
    const c = clamp(p);
    const W = f.w;
    const sign = f.dir === 'rtl' ? -1 : 1;
    const n = mobile ? 5 : 7;
    const open = Math.abs(Math.cos(Math.PI * n * c));
    const close = 1 - open;
    return {
      visible: true,
      // each close pushes the blades forward a touch, like a real cutting stroke
      x: (f.dir === 'rtl' ? W * (1 - c) : W * c) + sign * close * (mobile ? 6 : 11),
      y: f.seamY + close * 2,
      heading: (f.dir === 'rtl' ? Math.PI : 0) - sign * close * 0.05,
      // the roll axis flips with the cut direction; mirror it so both directions catch the key light
      roll: (f.dir === 'rtl' ? 1 : -1) * (0.3 + Math.sin(time * 1.3) * 0.05 + close * 0.13),
      theta: 0.02 + open * 0.3,
      lengthPx: mobile ? 170 : clamp(W * 0.2, 240, 340),
      offset: undefined,
      snap: 16,
    };
  }

  #pose(f, p, ctx) {
    if (!f) {
      let last = null;
      for (const fl of this.flaps) if (fl.p > 1) last = fl;
      if (!last) return { visible: false };
      return this.#restPose(last.dir === 'rtl' ? 'left' : 'right', ctx);
    }
    const startSide = f.dir === 'rtl' ? 'right' : 'left';
    const endSide = f.dir === 'rtl' ? 'left' : 'right';

    if (p >= 0 && p <= 1) {
      const n = ctx.mobile ? 5 : 7;
      const idx = Math.floor(n * p + 0.5);
      if (f.snipIdx !== null && idx !== f.snipIdx) this.onSnip?.(f.dir === 'rtl' ? -1 : 1);
      f.snipIdx = idx;
    } else {
      f.snipIdx = null;
    }

    if (p < 0) {
      const e = smooth(-APPROACH, 0, p);
      const from = f.index === 0 ? this.#offscreen(startSide, ctx, f) : this.#restPose(startSide, ctx);
      return mix(from, this.#cutPose(f, 0, ctx), e);
    }
    if (p <= 1) return this.#cutPose(f, p, ctx);
    const e = smooth(1, 1 + EXIT, p);
    return mix(this.#cutPose(f, 1, ctx), this.#restPose(endSide, ctx), e);
  }

  #offscreen(side, ctx, f) {
    const base = this.#cutPose(f, 0, ctx);
    return { ...base, x: side === 'right' ? ctx.vw * 1.25 : -ctx.vw * 0.25, y: base.y + ctx.vh * 0.25, heading: base.heading + 1.2, theta: 0.35 };
  }
}

function mix(a, b, t) {
  let dh = (b.heading - a.heading) % (Math.PI * 2);
  if (dh > Math.PI) dh -= Math.PI * 2;
  if (dh < -Math.PI) dh += Math.PI * 2;
  return {
    visible: true,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    heading: a.heading + dh * t,
    roll: lerp(a.roll, b.roll, t),
    theta: lerp(a.theta, b.theta, t),
    lengthPx: lerp(a.lengthPx, b.lengthPx, t),
    offset: lerp(a.offset ?? 0.42, b.offset ?? 0.42, t),
    snap: lerp(a.snap, b.snap, t),
  };
}
