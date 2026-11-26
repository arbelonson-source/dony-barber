// Renders the DB monogram (same blackletter webfont as the site) to PNG icons.
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const out = process.argv[2];
const font = readFileSync('node_modules/@fontsource/unifrakturmaguntia/files/unifrakturmaguntia-latin-400-normal.woff2').toString('base64');
const html = (size, round) => `<html><head><style>
@font-face{font-family:UF;src:url(data:font/woff2;base64,${font}) format('woff2');}
html,body{margin:0;background:transparent}
.i{width:${size}px;height:${size}px;display:grid;place-items:center;background:#efe5d6;border-radius:${round ? '50%' : '0'};
font-family:UF;color:#141210;font-size:${size * 0.56}px;line-height:1;padding-top:${size * 0.06}px;box-sizing:border-box}
</style></head><body><div class="i">DB</div></body></html>`;
const b = await chromium.launch();
for (const [name, size, round] of [['favicon-64.png', 64, true], ['apple-touch-icon.png', 180, false], ['icon-512.png', 512, true]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(html(size, round));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: `${out}/${name}`, omitBackground: true });
  await p.close();
}
await b.close();
console.log('icons done');
