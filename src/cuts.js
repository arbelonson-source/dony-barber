import gsap from 'gsap';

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
 * droops from the blades and, once the cut is through, falls off the page revealing what's under it.
 */
export class Cuts {
  constructor(flapEls, { onSnip } = {}) {
    this.onSnip = onSnip;
    this.flaps = flapEls.map((el, i) => this.#build(el, i));
  }

  #build(el, index) {
    const dir = el.dataset.dir === 'ltr' ? 'ltr' : 'rtl';
    const label = el.querySelector('.flap-label');
    label.remove();
    const face = () => {
      const f = document.createElement('div');
      f.className = 'flap-face';
      f.innerHTML = `<div class="flap-dash"></div><div class="flap-hint"><span>✂</span><span>גזרו כאן — המשיכו לגלול</span></div>`;
      f.append(label.cloneNode(true));
      return f;
    };
    const stay = document.createElement('div');
    stay.className = 'flap-stay';
    const stayFace = face();
    stay.append(stayFace);
    const drop = document.createElement('div');
    drop.className = 'flap-drop';
    const dropFace = face();
    drop.append(dropFace);
    el.append(stay, drop);
    return { el, index, dir, chapter: el.parentElement, stay, stayFace, drop, dropFace, fall: { v: 0 }, goal: 0, snipIdx: null, seamPage: 0 };
  }

  measure() {
    for (const f of this.flaps) f.seamPage = f.chapter.offsetTop + f.chapter.offsetHeight;
  }

  /**
   * Updates the flaps and returns the scissors target pose.
   * ctx: { scrollY, vw, vh, time, velocity, mobile }
   */
  update(ctx) {
    const { scrollY, vw, vh, mobile } = ctx;
    let active = null;
    let activeP = 0;
    const span = (CUT_START - CUT_END) * vh;

    for (const f of this.flaps) {
      const seamY = f.seamPage - scrollY;
      const p = (CUT_START * vh - seamY) / span;
      f.p = p;
      f.seamY = seamY;
      const cut = clamp(p);
      const cutX = f.dir === 'rtl' ? vw * (1 - cut) : vw * cut;
      const sign = f.dir === 'rtl' ? 1 : -1;

      // fall state
      const goal = p >= 1 ? 1 : 0;
      if (goal !== f.goal) {
        f.goal = goal;
        gsap.killTweensOf(f.fall);
        gsap.to(f.fall, goal ? { v: 1, duration: 1.25, ease: 'power2.in' } : { v: 0, duration: 0.55, ease: 'power3.out' });
      }

      const offscreen = seamY > vh * 1.15 || seamY < -vh * 1.4;
      if (offscreen && f.fall.v === (p >= 1 ? 1 : 0)) {
        f.el.style.visibility = 'hidden';
        continue;
      }
      f.el.style.visibility = '';

      // the uncut part stays put, the cut part droops from the blades and finally falls away
      const fallE = f.fall.v;
      const droop = (mobile ? 9 : 6.5) * Math.pow(cut, 0.85);
      const rot = sign * (droop + fallE * 24);
      const ty = fallE * vh * 1.2;
      const stayClip = f.dir === 'rtl' ? `inset(0 ${vw - cutX}px 0 0)` : `inset(0 0 0 ${cutX}px)`;
      const dropClip = f.dir === 'rtl' ? `inset(-2px 0 0 ${cutX}px)` : `inset(-2px ${vw - cutX}px 0 0)`;
      f.stayFace.style.clipPath = stayClip;
      f.stay.style.display = cut >= 1 ? 'none' : '';
      f.dropFace.style.clipPath = dropClip;
      f.drop.style.display = cut <= 0 || fallE >= 1 ? 'none' : '';
      f.drop.style.transformOrigin = `${cutX}px 0px`;
      f.drop.style.transform = `translate3d(0, ${ty}px, 0) rotate(${rot}deg)`;
      if (!mobile) f.drop.style.filter = cut > 0 ? `drop-shadow(0 ${14 + fallE * 30}px ${22 + fallE * 20}px rgba(0,0,0,${0.32 + fallE * 0.15}))` : '';

      if (p > -APPROACH && p < 1 + EXIT && !active) {
        active = f;
        activeP = p;
      }
    }

    return this.#pose(active, activeP, ctx);
  }

  #restPose(side, ctx) {
    const { vw, vh, time, velocity, scrollY, mobile } = ctx;
    const inset = mobile ? -4 : Math.max(26, ((vw - 1440) / 2 + 72) * 0.5);
    const speed = clamp(Math.abs(velocity) / 2600);
    return {
      visible: true,
      x: side === 'left' ? inset : vw - inset,
      y: vh * 0.56 + Math.sin(time * 0.9) * 10,
      heading: -Math.PI / 2 + Math.sin(time * 0.6) * 0.1 + clamp(velocity / 4000, -0.3, 0.3) * (side === 'left' ? 1 : -1),
      roll: 0.75 + Math.sin(time * 0.45) * 0.5,
      theta: 0.05 + speed * 0.3 * (0.5 + 0.5 * Math.sin(scrollY * 0.018)),
      lengthPx: mobile ? 120 : clamp(vw * 0.12, 150, 230),
      offset: 0,
      snap: 7,
    };
  }

  #cutPose(f, p, ctx) {
    const { vw, mobile, time } = ctx;
    const c = clamp(p);
    const x = f.dir === 'rtl' ? vw * (1 - c) : vw * c;
    const n = mobile ? 5 : 7;
    const open = Math.abs(Math.cos(Math.PI * n * c));
    return {
      visible: true,
      x,
      y: f.seamY,
      heading: f.dir === 'rtl' ? Math.PI : 0,
      roll: 0.38 + Math.sin(time * 1.3) * 0.06,
      theta: 0.02 + open * 0.3,
      lengthPx: mobile ? 170 : clamp(vw * 0.2, 240, 340),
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

    // snip events while cutting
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
    if (p <= 1) {
      return this.#cutPose(f, p, ctx);
    }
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
