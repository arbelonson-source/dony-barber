// Trace a wheel-scroll segment (CPU-throttled) and aggregate main-thread time by event type.
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const [url, w, h, startSel = 'top', offVh = '0'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
page.setDefaultTimeout(180000);
await page.goto(url);
await page.waitForFunction(() => !document.getElementById('preloader'));
if (process.env.WAIT_GL) { await page.waitForFunction(() => window.__dony.scissors, null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(3000); }
await page.evaluate(([s, o]) => {
  const el = s === 'top' ? null : document.querySelector(s);
  window.__dony.lenis.scrollTo(el ? el.getBoundingClientRect().top + scrollY + (o * innerHeight) / 100 : 0, { immediate: true, force: true });
}, [startSel, +offVh]);
await page.waitForTimeout(1500);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await browser.startTracing(page, { path: '/tmp/trace.json', categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, 90); await page.waitForTimeout(45); }
await page.waitForTimeout(400);
await browser.stopTracing();
await browser.close();
const ev = JSON.parse(readFileSync('/tmp/trace.json')).traceEvents;
const names = {};
for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') names[e.pid + ':' + e.tid] = e.args.name;
const agg = {};
for (const e of ev) {
  if (e.ph !== 'X' || !e.dur) continue;
  const th = names[e.pid + ':' + e.tid] || '?';
  if (!/CrRendererMain|Compositor|Raster|VizCompositor|CrGpuMain/.test(th)) continue;
  if (process.env.DETAIL && /CrGpuMain/.test(th) && e.args?.data) {}
  const k = th.replace(/\d+/g, '') + ' | ' + e.name;
  agg[k] = (agg[k] || 0) + e.dur / 1000;
}
Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 22).forEach(([k, v]) => console.log(v.toFixed(0).padStart(7) + 'ms  ' + k));
