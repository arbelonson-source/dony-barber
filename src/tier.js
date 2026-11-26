/**
 * Device quality tier + a runtime governor that steps quality down if frames get slow.
 * Override for testing: ?q=low | ?q=mid | ?q=high
 */
const RANK = { low: 0, mid: 1, high: 2 };

/** True when WebGL is CPU-emulated (no/blocklisted GPU): heavy GPU paths must be avoided. */
let softGL;
export function softwareGL() {
  if (softGL !== undefined) return softGL;
  // probing needs a throwaway WebGL context (~tens of ms on weak phones): remember the answer
  const KEY = 'dony.softgl';
  try {
    const cached = localStorage.getItem(KEY);
    if (cached === '0' || cached === '1') return (softGL = cached === '1');
  } catch (e) { /* storage blocked */ }
  softGL = false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return (softGL = true);
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    softGL = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(r);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch (e) { /* assume hardware */ }
  try { localStorage.setItem(KEY, softGL ? '1' : '0'); } catch (e) { /* storage blocked */ }
  return softGL;
}

export function detectTier() {
  const forced = new URLSearchParams(location.search).get('q');
  if (forced in RANK) return forced;
  if (softwareGL()) return 'low';
  const nav = navigator;
  const mem = nav.deviceMemory ?? 8; // Chrome only; others assume capable
  const cores = nav.hardwareConcurrency ?? 8;
  const conn = nav.connection;
  const saveData = !!conn?.saveData;
  const slowNet = /2g|3g/.test(conn?.effectiveType || '');
  const phone = Math.min(screen.width, screen.height) < 520;
  if (saveData || slowNet || mem <= 2 || cores <= 2) return 'low';
  if (phone || mem <= 4 || cores <= 4) return 'mid';
  return 'high';
}

export const TIER_SETTINGS = {
  high: { frameSize: 1080, frameStep: 1, window: 8, heroGL: true, glDpr: 1.5, physical: true, grain: 'live', bob: true, shadows: true, hair: 14, parallax: true, depthLayers: true },
  mid: { frameSize: 640, frameStep: 1, window: 10, heroGL: false, glDpr: 1.25, physical: false, grain: 'baked', bob: true, shadows: false, hair: 9, parallax: true, depthLayers: true },
  low: { frameSize: 640, frameStep: 2, window: 6, heroGL: false, glDpr: 1, physical: false, grain: 'baked', bob: false, shadows: false, hair: 5, parallax: false, depthLayers: false },
};

export function lower(tier) {
  return tier === 'high' ? 'mid' : 'low';
}

/**
 * Watches frame times while the page is actually moving. If the median frame stays slow,
 * calls onDowngrade(newTier). Each step is tried once; never upgrades (avoids flapping).
 */
export class Governor {
  constructor(tier, onDowngrade) {
    this.tier = tier;
    this.onDowngrade = onDowngrade;
    this.samples = [];
    this.cooldown = 4; // seconds of grace after start / after each change
  }

  sample(dt, moving) {
    if (this.tier === 'low') return;
    this.cooldown -= dt;
    if (!moving || this.cooldown > 0 || document.hidden) return;
    this.samples.push(dt);
    if (dt > 0.12) this.stalls = (this.stalls || 0) + 1; // visible hitch while the page is moving
    if (this.samples.length < 90 && (this.stalls || 0) < 4) return;
    const s = this.samples.sort((a, b) => a - b);
    const median = s[s.length >> 1];
    const stalled = (this.stalls || 0) >= 4;
    this.samples = [];
    this.stalls = 0;
    if (median > 1 / 34 || stalled) {
      this.tier = lower(this.tier);
      this.cooldown = 5;
      this.onDowngrade(this.tier);
    }
  }
}

export const tierRank = (t) => RANK[t];
