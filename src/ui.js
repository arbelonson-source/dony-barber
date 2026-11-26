import gsap from 'gsap';
import { STYLES, WORK, BOOK_URL } from './content.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ------------------------------------------------------------------ builders */
export function buildStyles(list) {
  list.innerHTML = STYLES.map((s, i) => `
    <li class="style-row" data-img="${s.img}">
      <a href="${BOOK_URL}" target="_blank" rel="noopener" aria-label="${s.he} — לקביעת תור">
        <span class="sr-num sr-reveal">${String(i + 1).padStart(2, '0')}</span>
        <span class="sr-name sr-reveal">${s.he}<span class="sr-en">${s.en}</span></span>
        <span class="sr-desc sr-reveal">${s.desc}</span>
        <span class="sr-arr sr-reveal" aria-hidden="true">←</span>
        <img class="sr-thumb" src="${s.img}" alt="" loading="lazy" width="840" height="1050" />
      </a>
    </li>`).join('');
}

export function buildWork(track) {
  const cards = WORK.map((w, i) => `
    <figure class="card">
      <div class="card-media">
        <span class="card-n">${String(i + 1).padStart(2, '0')}</span>
        <img src="${w.img}" alt="${w.he} — עבודה של Dony Barber" loading="lazy" width="840" height="1050" />
      </div>
      <figcaption class="card-cap"><b>${w.he}</b><span>${w.en}</span></figcaption>
    </figure>`).join('');
  track.innerHTML = cards + `
    <figure class="card card--cta">
      <div class="card-media">
        <div>
          <b>הבא<br />בתור?</b>
          <p>המקום הבא בגלריה שמור לך.</p>
          <a class="btn btn-ink" href="${BOOK_URL}" target="_blank" rel="noopener">לקביעת תור <span class="arr">←</span></a>
        </div>
      </div>
      <figcaption class="card-cap"><b>אתה.</b><span>NEXT UP</span></figcaption>
    </figure>`;
  document.getElementById('workTotal').textContent = String(WORK.length + 1).padStart(2, '0');
}

export function splitWords(el) {
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = words.map((w) => `<span class="w">${w}</span>`).join(' ');
  return [...el.querySelectorAll('.w')];
}

export function makeNoise(size = 140) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const d = x.createImageData(size, size);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = Math.random() * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}

/* ------------------------------------------------------------------ cursor + hover previews */
export function initPointer() {
  if (!finePointer) return { update() {} };
  document.documentElement.classList.add('has-cursor');
  const cur = document.getElementById('cursor');
  const dot = cur.querySelector('.cursor-dot');
  const ring = cur.querySelector('.cursor-ring');
  const prev = document.getElementById('hoverPreview');
  const prevImg = prev.querySelector('img');
  const m = { x: innerWidth / 2, y: innerHeight / 2 };
  const r = { x: m.x, y: m.y };
  const pv = { x: m.x, y: m.y, rot: 0 };
  addEventListener('pointermove', (e) => { m.x = e.clientX; m.y = e.clientY; }, { passive: true });
  document.addEventListener('pointerover', (e) => {
    const a = e.target.closest('a, button');
    cur.classList.toggle('is-hover', !!a);
    const row = e.target.closest('.style-row');
    if (row) {
      if (prevImg.getAttribute('src') !== row.dataset.img) prevImg.src = row.dataset.img;
      prev.classList.add('is-on');
      cur.classList.add('is-view');
    } else {
      prev.classList.remove('is-on');
      cur.classList.remove('is-view');
    }
  });
  // magnetic buttons
  document.querySelectorAll('[data-magnetic]').forEach((b) => {
    b.addEventListener('pointermove', (e) => {
      const rc = b.getBoundingClientRect();
      gsap.to(b, { x: (e.clientX - rc.left - rc.width / 2) * 0.25, y: (e.clientY - rc.top - rc.height / 2) * 0.35, duration: 0.5, ease: 'power3.out' });
    });
    b.addEventListener('pointerleave', () => gsap.to(b, { x: 0, y: 0, duration: 0.8, ease: 'elastic.out(1, 0.4)' }));
  });
  return {
    update(dt) {
      const k = 1 - Math.exp(-dt * 14);
      r.x += (m.x - r.x) * k;
      r.y += (m.y - r.y) * k;
      dot.style.transform = `translate3d(${m.x}px, ${m.y}px, 0) translate(-50%, -50%)`;
      ring.style.transform = `translate3d(${r.x}px, ${r.y}px, 0) translate(-50%, -50%)`;
      const k2 = 1 - Math.exp(-dt * 7);
      const dx = m.x - pv.x;
      pv.x += dx * k2;
      pv.y += (m.y - pv.y) * k2;
      pv.rot += (clamp(dx * 0.08, -12, 12) - pv.rot) * k2;
      prev.style.transform = `translate3d(${pv.x - prev.offsetWidth / 2}px, ${pv.y - prev.offsetHeight / 2}px, 0) rotate(${pv.rot}deg)`;
    },
  };
}

/* ------------------------------------------------------------------ horizontal work gallery */
export class Work {
  constructor(section) {
    this.section = section;
    this.track = section.querySelector('#workTrack');
    this.bg = section.querySelector('.work-bgword');
    this.bar = section.querySelector('#workBar');
    this.idx = section.querySelector('#workIdx');
    this.head = section.querySelector('.work-head');
    this.cards = [...this.track.children];
    this.active = -1;
    this.skew = 0;
  }

  measure(vw, vh) {
    this.track.style.transform = 'none';
    this.trackW = this.track.scrollWidth;
    this.travel = Math.max(0, this.trackW - vw);
    this.section.style.height = `${this.travel + vh * 1.15}px`;
    this.centers = this.cards.map((c) => {
      const r = c.getBoundingClientRect();
      return r.left + r.width / 2;
    });
    this.imgs = this.cards.map((c) => c.querySelector('img'));
    this.top = this.section.offsetTop;
    this.height = this.section.offsetHeight;
  }

  update(y, vw, vh, vel, dt) {
    const p = clamp((y - this.top) / (this.height - vh));
    const tx = p * this.travel;
    const k = 1 - Math.exp(-dt * 6);
    this.skew += (clamp(vel * 0.0012, -5, 5) - this.skew) * k;
    this.track.style.transform = `translate3d(${tx}px, 0, 0) skewX(${this.skew.toFixed(2)}deg)`;
    this.bg.style.transform = `translate3d(${p * 35}vw, -50%, 0)`;
    this.bar.style.transform = `scaleX(${p})`;
    this.head.style.opacity = 1 - smooth(0.03, 0.12, p);
    let best = 0;
    let bestD = Infinity;
    this.centers.forEach((c, i) => {
      const x = c + tx;
      const d = Math.abs(x - vw * 0.5);
      if (d < bestD) { bestD = d; best = i; }
      const img = this.imgs[i];
      if (img && x > -vw * 0.5 && x < vw * 1.5) img.style.transform = `translate3d(${((x - vw / 2) / vw) * -9}%, 0, 0) scale(1.14)`;
    });
    if (best !== this.active) {
      this.cards[this.active]?.classList.remove('is-active');
      this.cards[best].classList.add('is-active');
      this.active = best;
      this.idx.textContent = String(best + 1).padStart(2, '0');
    }
  }
}

/* ------------------------------------------------------------------ fade demo */
export class Fade {
  constructor(section) {
    this.section = section;
    this.smoothEl = section.querySelector('.fade-smooth');
    this.blade = section.querySelector('.fade-blade');
    this.guards = [...section.querySelectorAll('.fade-guards li')];
  }

  measure() {
    this.top = this.section.offsetTop;
    this.height = this.section.offsetHeight;
  }

  update(y, vh) {
    const p = clamp((y - this.top) / (this.height - vh));
    const b = smooth(0.08, 0.82, p); // clipper pass from top to bottom
    this.blade.style.top = `${b * 100}%`;
    this.blade.style.opacity = b > 0 && b < 1 ? 1 : 0;
    this.smoothEl.style.opacity = 1;
    this.smoothEl.style.clipPath = `inset(0 0 ${(1 - b) * 100}% 0)`;
    const band = Math.min(5, Math.floor(b * 6));
    this.guards.forEach((g, i) => g.classList.toggle('is-on', b > 0 && b < 1 ? i === band : false));
    this.section.classList.toggle('is-smooth', b >= 0.98);
  }
}

/* ------------------------------------------------------------------ word reveal + parallax + reveals */
export class Scrolly {
  constructor() {
    this.statements = [...document.querySelectorAll('[data-words]')].map((el) => ({ el, words: splitWords(el), lit: -1 }));
    this.parallax = [...document.querySelectorAll('[data-parallax]')].map((el) => ({ el, k: parseFloat(el.dataset.parallax) }));
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
    }, { rootMargin: '0px 0px -12% 0px' });
    document.querySelectorAll('[data-reveal], .style-row').forEach((el) => io.observe(el));
    const book = document.querySelector('.book-title');
    gsap.set(book.querySelectorAll('.line-in'), { yPercent: 105 });
    const io2 = new IntersectionObserver(([en]) => {
      if (en.isIntersecting) {
        gsap.to(book.querySelectorAll('.line-in'), { yPercent: 0, duration: 1.3, stagger: 0.12, ease: 'power4.out' });
        io2.disconnect();
      }
    }, { threshold: 0.3 });
    io2.observe(book);
    // stagger the per-row reveals
    document.querySelectorAll('.style-row').forEach((row) => {
      row.querySelectorAll('.sr-reveal').forEach((el, i) => (el.style.transitionDelay = `${i * 0.06}s`));
    });
  }

  measure() {
    for (const s of this.statements) {
      const r = s.el.getBoundingClientRect();
      s.top = r.top + scrollY;
      s.h = r.height;
    }
    for (const p of this.parallax) {
      p.el.style.translate = '0 0';
      const r = p.el.getBoundingClientRect();
      p.center = r.top + scrollY + r.height / 2;
    }
  }

  update(y, vh) {
    for (const s of this.statements) {
      const p = clamp((y + vh * 0.88 - s.top) / (s.h + vh * 0.35));
      const lit = Math.round(p * s.words.length);
      if (lit !== s.lit) {
        s.words.forEach((w, i) => (w.style.opacity = i < lit ? 1 : 0.13));
        s.lit = lit;
      }
    }
    for (const p of this.parallax) {
      const d = p.center - (y + vh / 2);
      if (Math.abs(d) < vh * 1.5) p.el.style.translate = `0 ${(d * p.k).toFixed(1)}px`;
    }
  }
}
