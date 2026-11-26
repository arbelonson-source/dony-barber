// QA: load the site, wait for the intro, then capture screenshots at given scroll fractions/positions.
// usage: node scripts/shoot.mjs <url> <outdir> <w> <h> <spec...>   spec = name:selector[:offsetVh] | name:y=<px> | name:p=<fraction of doc>
import { chromium } from 'playwright';
const [url, out, w, h, ...specs] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, reducedMotion: process.env.RM ? 'reduce' : 'no-preference' });
page.setDefaultTimeout(120000);
const errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('preloader'), null, { timeout: 40000 });
await page.waitForTimeout(400);
for (const spec of specs) {
  const [name, target, extra] = spec.split(':');
  const y = await page.evaluate(([t, e]) => {
    const vh = innerHeight;
    if (t.startsWith('y=')) return +t.slice(2);
    if (t.startsWith('p=')) return (document.documentElement.scrollHeight - vh) * +t.slice(2);
    const el = document.querySelector(t);
    return el.getBoundingClientRect().top + scrollY + (e ? +e * vh / 100 : 0);
  }, [target, extra]);
  await page.evaluate((y) => window.__dony.lenis.scrollTo(y, { immediate: true, force: true }), y);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${out}/${name}.png` });
  const info = await page.evaluate(() => { const p = window.__dony.scissors?.pose; return { sx: scrollX, sy: Math.round(scrollY), pose: p && { x: Math.round(p.x), y: Math.round(p.y), h: +p.heading.toFixed(2), len: Math.round(p.lengthPx) } }; });
  console.log(name, JSON.stringify(info));
}
console.log(errors.length ? errors.join('\n') : 'no console errors');
await browser.close();
