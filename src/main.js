import '@fontsource/karantina/400.css';
import '@fontsource/karantina/700.css';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/600.css';
import '@fontsource/rubik/700.css';
import '@fontsource/unifrakturmaguntia/400.css';
import './style.css';

import gsap from 'gsap';
import Lenis from 'lenis';
import { Hero } from './hero.js';
import { Cuts } from './cuts.js';
import { Snipper } from './sound.js';
import { PRICE } from './content.js';
import { detectTier, TIER_SETTINGS, Governor, softwareGL, lower as lowerTier } from './tier.js';
import { css } from './css.js';
import { buildStyles, buildWork, initPointer, makeNoise, makeGrainBg, Work, Fade, Scrolly, splitLines } from './ui.js';

const root = document.documentElement;
// startup runs as several short tasks instead of one long one (keeps slow phones responsive)
const yieldTask = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise((r) => setTimeout(r, 0)));
document.fonts.ready.then(() => root.classList.add('fonts-ready'));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const isMobile = () => window.innerWidth <= 720;
if (!reduced) root.classList.add('cuts');

await yieldTask(); // let the browser paint the preloader before any of our setup runs

/* ---------------------------------------------------------------- quality tier */
let tier = detectTier();
let settings = TIER_SETTINGS[tier];
// CPU-emulated WebGL (no/blocklisted GPU): keep the 3D canvas tiny — no flying hair, which needs full screen
const SOFT_GL = softwareGL();
const tierSettings = (t) => (SOFT_GL ? { ...TIER_SETTINGS[t], hair: 0, glDpr: 1 } : TIER_SETTINGS[t]);
settings = tierSettings(tier);
const fsOverride = +new URLSearchParams(location.search).get('fs');
if (fsOverride === 640 || fsOverride === 1080) settings = { ...settings, frameSize: fsOverride }; // QA override
const applyTierClass = () => {
  root.classList.remove('tier-high', 'tier-mid', 'tier-low');
  root.classList.add(`tier-${tier}`);
};
applyTierClass();
await yieldTask();

/* ---------------------------------------------------------------- static setup */
document.querySelectorAll('[data-price]').forEach((el) => (el.textContent = PRICE));
document.getElementById('year').textContent = String(new Date().getFullYear());
// grain textures are decoration: generate them once the browser is idle, not on the startup path
(window.requestIdleCallback || ((f) => setTimeout(f, 200)))(() => {
  const noise = makeNoise(96);
  document.querySelector('.grain').style.backgroundImage = `url(${noise})`;
  root.style.setProperty('--noise', `url(${noise})`);
  root.style.setProperty('--grain-bg', `url(${makeGrainBg(128)})`);
});
buildStyles(document.getElementById('styleList'));
buildWork(document.getElementById('workTrack'));
document.querySelectorAll('[data-split]').forEach(splitLines);

const chapters = [...document.querySelectorAll('[data-chapter]')];
chapters.forEach((c, i) => (c.style.zIndex = String(chapters.length - i + 1)));
await yieldTask();

/* ---------------------------------------------------------------- modules */
const snipper = new Snipper();
const hero = new Hero(document.getElementById('hero'), settings, { onSnip: () => snipper.snip(1.25) });
const work = new Work(document.getElementById('work'), settings);
const fade = new Fade(document.getElementById('fade'));
const scrolly = new Scrolly();
const pointer = initPointer();
await yieldTask();

let scissors = null; // Three.js + model are lazy-loaded after the page opens
const cuts = reduced ? null : new Cuts([...document.querySelectorAll('[data-flap]')], {
  settings,
  onSnip: (dir) => {
    scissors?.burst(isMobile() ? Math.ceil(settings.hair * 0.6) : settings.hair, dir);
    snipper.snip(0.85);
  },
  onCut: (dir) => {
    scissors?.burst(settings.hair * 2, dir);
    snipper.snip(1.15);
  },
});

const governor = new Governor(tier, (next) => {
  tier = next;
  settings = tierSettings(tier);
  applyTierClass();
  hero.applySettings(settings);
  work.setSettings(settings);
  cuts?.setSettings(settings);
  scissors?.setSettings(settings);
  console.info(`[dony] quality → ${tier}`);
});

/* ---------------------------------------------------------------- smooth scroll */
const lenis = new Lenis({ lerp: 0.095, smoothWheel: !reduced, wheelMultiplier: 0.9 });
lenis.stop();
gsap.ticker.add((t) => lenis.raf(t * 1000));
gsap.ticker.lagSmoothing(0);

document.querySelectorAll('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    const target = id === '#top' ? 0 : document.querySelector(id);
    if (target === null) return;
    e.preventDefault();
    lenis.scrollTo(target, { duration: 2.4, easing: (t) => 1 - Math.pow(1 - t, 4) });
  });
});

const soundBtn = document.getElementById('soundToggle');
soundBtn.addEventListener('click', () => {
  const on = soundBtn.getAttribute('aria-pressed') !== 'true';
  soundBtn.setAttribute('aria-pressed', String(on));
  snipper.enable(on);
  if (on) snipper.snip(1);
});

if (finePointer) {
  addEventListener('pointermove', (e) => hero.setPointer(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });
}

/* ---------------------------------------------------------------- layout */
let vw = innerWidth;
let vh = innerHeight;
let docH = 1;
const nav = document.getElementById('nav');
const pole = document.getElementById('poleProgress');
let navZones = [];

function measure() {
  vw = innerWidth;
  vh = innerHeight;
  work.measure(vw, vh);
  hero.measure();
  fade.measure();
  scrolly.measure();
  cuts?.measure();
  scissors?.resize();
  docH = document.documentElement.scrollHeight;
  navZones = chapters.map((c) => ({ top: c.offsetTop, bottom: c.offsetTop + c.offsetHeight, light: c.classList.contains('chapter--paper') }));
}
let resizeT;
let lastW = innerWidth;
let lastH = innerHeight;
addEventListener('resize', () => {
  // mobile URL bars change the height while scrolling; re-measuring then would jolt the page
  const dw = Math.abs(innerWidth - lastW);
  const dh = Math.abs(innerHeight - lastH);
  if (!finePointer && dw === 0 && dh < 160) return;
  lastW = innerWidth;
  lastH = innerHeight;
  clearTimeout(resizeT);
  resizeT = setTimeout(measure, 150);
});
new ResizeObserver(() => {
  if (Math.abs(document.documentElement.scrollHeight - docH) > 2) measure();
}).observe(document.body);

/* ---------------------------------------------------------------- frame loop */
let lastY = scrollY;
let vel = 0;
let lastT = performance.now();
let lightNav = null;

function frame() {
  const now = performance.now();
  const rawDt = (now - lastT) / 1000;
  const dt = Math.min(0.05, rawDt) || 0.016;
  lastT = now;
  const y = window.scrollY;
  vel += ((y - lastY) / dt - vel) * Math.min(1, dt * 10);
  const moving = y !== lastY || Math.abs(vel) > 20;
  lastY = y;
  governor.sample(Math.min(rawDt, 0.2), moving);

  hero.update(y, vh, dt, vel);
  work.update(y, vw, vh, vel, dt);
  fade.update(y, vh);
  scrolly.update(y, vh);
  pointer.update(dt);

  if (cuts) {
    const pose = cuts.update({ scrollY: y, vw, vh, time: now / 1000, velocity: vel, mobile: isMobile() });
    const mid = y + vh * 0.56;
    pose.light = !!navZones.find((z) => mid >= z.top && mid < z.bottom)?.light;
    scissors?.update(pose, dt);
  }

  css(pole, 'transform', `scaleX(${Math.min(1, y / Math.max(1, docH - vh)).toFixed(4)})`);
  // nav colour follows the paper under it
  const probe = y + 36;
  const zone = navZones.find((z) => probe >= z.top && probe < z.bottom);
  const light = !!zone?.light;
  if (light !== lightNav) {
    nav.classList.toggle('is-light', light);
    lightNav = light;
  }
}

let scissorsRequested = false;
async function loadScissors() {
  if (reduced || scissorsRequested) return;
  scissorsRequested = true;
  try {
    const { Scissors3D } = await import('./scissors3d.js');
    const s = new Scissors3D(document.getElementById('scissors3d'), settings);
    await s.load('models/scissors.glb');
    scissors = s;
  } catch (e) {
    console.warn('3D scissors unavailable — the cuts still work without them', e);
  }
}

/* ---------------------------------------------------------------- preloader */
const pre = document.getElementById('preloader');
const counters = pre.querySelectorAll('[data-count]');
const bars = pre.querySelectorAll('[data-bar]');
const shown = { v: 0 };
const progress = { frames: 0, fonts: 0 };
const total = () => progress.frames * 0.85 + progress.fonts * 0.15;
const renderCount = () => {
  const v = Math.round(shown.v * 100);
  counters.forEach((c) => (c.textContent = String(v).padStart(2, '0')));
  bars.forEach((b) => (b.style.transform = `scaleX(${shown.v})`));
};
const tick = () => {
  shown.v += (total() - shown.v) * 0.12;
  renderCount();
};
gsap.ticker.add(tick);

const timeout = new Promise((r) => setTimeout(r, 8000));
const loads = Promise.all([
  hero.load((p) => (progress.frames = p)).then(() => (progress.frames = 1)),
  document.fonts.ready.then(() => (progress.fonts = 1)),
  new Promise((r) => setTimeout(r, 500)),
]);

Promise.race([loads, timeout]).then(() => {
  measure();
  gsap.ticker.add(frame);
  gsap.ticker.remove(tick);
  hero.introLocked = true;
  gsap.timeline({
    onComplete: () => {
      pre.remove();
      hero.introLocked = false;
      lenis.start();
      // background work only after the opening animation: remaining video frames, then the 3D scissors
      hero.streamRest().then(() => (window.requestIdleCallback || setTimeout)(loadScissors));
      setTimeout(loadScissors, 9000); // don't let a slow network starve the 3D forever
    },
  })
    .to(shown, { v: 1, duration: 0.3, ease: 'power2.out', onUpdate: renderCount })
    .to('.pl-cut', { scaleX: 1, duration: 0.45, ease: 'power3.inOut' })
    .add(() => snipper.snip(1.2))
    .to('.pl-top', { yPercent: -101, rotate: -1.5, duration: 0.95, ease: 'power4.inOut' }, '+=0.03')
    .to('.pl-bottom', { yPercent: 101, rotate: 1.5, duration: 0.95, ease: 'power4.inOut' }, '<')
    .to('.pl-cut', { opacity: 0, duration: 0.2 }, '<')
    .from('.hero-title .line-in', { yPercent: 115, duration: 1.15, stagger: 0.1, ease: 'power4.out' }, '-=0.5')
    .from(['.hero-intro .eyebrow', '.hero-sub', '.hero-ctas', '.scroll-hint', '.hero-frame-count'], { y: 26, opacity: 0, duration: 1, stagger: 0.07, ease: 'power3.out' }, '<0.15');
});

// Debug/QA hook: lets automated checks jump the page without smooth scrolling.
window.__dony = { lenis, measure, downgrade: () => governor.tier !== 'low' && (governor.tier = lowerTier(governor.tier), governor.onDowngrade(governor.tier)), get navZones() { return navZones; }, get scissors() { return scissors; }, get tier() { return tier; } };
