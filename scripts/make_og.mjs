// Social share card (1200x630) rendered from real site fonts + the final Blender frame.
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const [frame, out] = process.argv.slice(2);
const b64 = (p) => readFileSync(p).toString('base64');
const fk = b64('node_modules/@fontsource/karantina/files/karantina-hebrew-700-normal.woff2');
const fr = b64('node_modules/@fontsource/rubik/files/rubik-hebrew-500-normal.woff2');
const fu = b64('node_modules/@fontsource/unifrakturmaguntia/files/unifrakturmaguntia-latin-400-normal.woff2');
const img = b64(frame);
const html = `<html dir="rtl"><head><style>
@font-face{font-family:K;src:url(data:font/woff2;base64,${fk})}
@font-face{font-family:R;src:url(data:font/woff2;base64,${fr})}
@font-face{font-family:U;src:url(data:font/woff2;base64,${fu})}
body{margin:0;width:1200px;height:630px;overflow:hidden;background:#0b0b0c;color:#f5f1e8;overflow:hidden;position:relative;font-family:R}
.bg{position:absolute;left:0;top:-30px;width:680px;height:680px;background:url(data:image/webp;base64,${img}) center/contain no-repeat}
.t{position:absolute;right:64px;top:120px;font-family:K;font-size:150px;line-height:.82}
.t em{font-style:normal;color:#e3262c}
.s{position:absolute;right:66px;bottom:84px;font-size:26px;opacity:.85}
.m{position:absolute;right:64px;top:52px;font-family:U;font-size:40px;direction:ltr;color:#efe5d6}
.pole{position:absolute;left:0;right:0;bottom:0;height:12px;background:repeating-linear-gradient(-45deg,#e3262c 0 14px,#fff 14px 28px,#1d40d8 28px 42px,#fff 42px 56px)}
</style></head><body><div class="bg"></div><div class="m">Dony Barber</div>
<div class="t">כל חתך<br>הוא <em>חתימה.</em></div>
<div class="s">💈 תל אביב / גבול רמת גן · לקביעת תור בפרטי</div><div class="pole"></div></body></html>`;
const br = await chromium.launch();
const p = await br.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: out, type: 'jpeg', quality: 88 });
await br.close();
console.log('og done');
