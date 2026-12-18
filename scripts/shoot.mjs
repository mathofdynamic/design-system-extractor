// Screenshot generated pages (local HTML files or URLs) the same way the reference was captured.
//
// usage: node shoot.mjs <page.html|url> [more...] --out <dir> [--width 1440] [--mobile] [--scale 1]
// Writes <name>.full.jpg (full page), <name>.hero.png (first 1440x900 viewport), <name>.m.jpg (390px, with --mobile).
// --width lets you match the reference's scale (e.g. dashboards captured on a big screen: render at that CSS width).
import fs from 'fs';
import path from 'path';
import { args, launch } from './lib/pw.mjs';

const a = args(process.argv.slice(2), { out: '.', width: '1440', scale: '1' });
if (!a._.length) { console.error('usage: node shoot.mjs <file.html|url> ... --out <dir> [--width 1440] [--mobile]'); process.exit(1); }
fs.mkdirSync(a.out, { recursive: true });
const browser = await launch();
const used = new Set();
for (const src of a._) {
  const url = /^https?:|^file:/.test(src) ? src : 'file://' + path.resolve(src);
  let name = path.basename(src.split('?')[0]).replace(/\.html?$/, '').replace(/[^\w.-]+/g, '_') || 'page';
  if (src.includes('?')) name += '_' + src.split('?')[1].replace(/[^\w-]+/g, '_').slice(0, 60);
  while (used.has(name)) name += '_2';
  used.add(name);
  const views = [{ w: +a.width, h: 900, suffix: '' }, ...(a.mobile ? [{ w: 390, h: 844, suffix: '.m', mobile: true }] : [])];
  for (const v of views) {
    const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.mobile ? 2 : +a.scale, isMobile: !!v.mobile });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await p.evaluate(async () => { await document.fonts.ready; for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } scrollTo(0, 0); });
    await p.waitForTimeout(700);
    if (v.mobile) await p.screenshot({ path: path.join(a.out, name + '.m.jpg'), fullPage: true, type: 'jpeg', quality: 75 });
    else {
      await p.screenshot({ path: path.join(a.out, name + '.full.jpg'), fullPage: true, type: 'jpeg', quality: 78 });
      await p.screenshot({ path: path.join(a.out, name + '.hero.png'), type: 'png' });
      const info = await p.evaluate(() => ({ h: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth > innerWidth + 1, fonts: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family).filter((x, i, s) => s.indexOf(x) === i).join(', ') }));
      console.log(`${name}: ${info.h}px${info.overflowX ? ' HORIZONTAL OVERFLOW' : ''} · fonts: ${info.fonts || 'none loaded'}${errors.length ? ' · JS errors: ' + errors.slice(0, 2).join(' | ') : ''}`);
    }
    await ctx.close();
  }
}
await browser.close();
