// Low-end simulation: CPU throttled, wheel-scroll through hero, a cut and the gallery; report frame stats.
// usage: node scripts/perf.mjs <url> <w> <h> <cpuRate> [label]
import { chromium } from 'playwright';
const [url, w, h, rate = '4', label = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const mobile = +w < 720;
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: false });
page.setDefaultTimeout(180000);
await page.goto(url, { waitUntil: 'load' });
const t0 = Date.now();
await page.waitForFunction(() => !document.getElementById('preloader'));
const readyMs = Date.now() - t0;
if (process.env.WAIT_GL) { await page.waitForFunction(() => window.__dony.scissors, null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(3000); }
if (process.env.CSS) await page.addStyleTag({ content: process.env.CSS });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: +rate });
async function segment(name, startSel, offsetVh, steps) {
  await page.evaluate(([s, o]) => {
    const el = s === 'top' ? null : document.querySelector(s);
    const y = el ? el.getBoundingClientRect().top + scrollY + (o * innerHeight) / 100 : 0;
    window.__dony.lenis.scrollTo(y, { immediate: true, force: true });
  }, [startSel, offsetVh]);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    window.__ft = []; window.__rec = true; let last = performance.now();
    const loop = (t) => { window.__ft.push(t - last); last = t; if (window.__rec) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  });
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, 90); await page.waitForTimeout(45); }
  await page.waitForTimeout(600);
  const ft = await page.evaluate(() => { window.__rec = false; return window.__ft.slice(2); });
  ft.sort((a, b) => a - b);
  const avg = ft.reduce((a, b) => a + b, 0) / ft.length;
  const p95 = ft[Math.floor(ft.length * 0.95)];
  const jank = ft.filter((x) => x > 50).length / ft.length;
  console.log(`${label.padEnd(10)} ${name.padEnd(8)} fps ${(1000 / avg).toFixed(1).padStart(5)}  p95 ${p95.toFixed(0).padStart(4)}ms  >50ms ${(jank * 100).toFixed(0).padStart(3)}%`);
}
if (!process.env.GAL_ONLY && !process.env.CUT_ONLY) await segment('hero', 'top', 0, 38); // stays inside the scroll video (no 3D)
if (!process.env.HERO_ONLY && !process.env.GAL_ONLY) await segment('cut', '#styles', -110, 60);
if (!process.env.HERO_ONLY && !process.env.CUT_ONLY) await segment('gallery', '#work', 30, 60);
const mem = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : -1);
console.log(`${label.padEnd(10)} ready ${readyMs}ms  jsHeap ${mem}MB`);
await browser.close();
