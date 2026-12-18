// Capture screenshots + computed-style data for a list of URLs (public pages or, with --storage, logged-in pages).
//
// usage: node capture.mjs <urls-file> --out cap [--conc 3] [--mobile] [--png] [--storage auth/state.json] [--force]
//
// Per page writes:
//   <slug>.json      computed styles: text roles, buttons (incl. gradients, text-shadow, box-shadow), inputs,
//                    cards/surfaces, sections, header, CSS custom properties, fonts, colour/radius/shadow tallies
//   <slug>.jpg       full page at 1440px (JPEG)
//   <slug>.hero.png  first viewport 1440x900 at full quality (for typography and fine details)
//   <slug>.m.jpg     full page at 390px (with --mobile)
//   <slug>.full.png  lossless full page (with --png; use for zooming below the fold)
// Already-captured pages are skipped unless --force, so the command can be re-run after failures.
import fs from 'fs';
import path from 'path';
import { args, launch, slug, UA, REMOVE_OVERLAYS } from './lib/pw.mjs';

const a = args(process.argv.slice(2), { out: 'cap', conc: '3' });
const urls = fs.readFileSync(a._[0], 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
fs.mkdirSync(a.out, { recursive: true });

const extract = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0'; };
  const pick = (cs, keys) => Object.fromEntries(keys.map(k => [k, cs[k]]));
  const tally = {}; const bump = (k, v) => { if (!v || v === 'none' || v === 'normal' || v === 'rgba(0, 0, 0, 0)' || v === '0px') return; (tally[k] ||= {})[v] = (tally[k][v] || 0) + 1; };
  const out = { title: document.title, lang: document.documentElement.lang, vars: {}, fonts: [], text: [], buttons: [], inputs: [], surfaces: [], sections: [], icons: [], images: 0, svgs: 0, height: document.documentElement.scrollHeight, width: innerWidth };

  // CSS custom properties on :root/html/body/theme selectors
  for (const sh of document.styleSheets) {
    let rules; try { rules = sh.cssRules; } catch (e) { continue; }
    const walk = rs => { for (const r of rs) {
      if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
      if (!r.selectorText || !/(^|,)\s*(:root|html|body|\[data-theme[^\]]*\]|\.(dark|light|theme-[\w-]+))\s*(,|$)/.test(r.selectorText)) continue;
      for (const p of r.style) if (p.startsWith('--') && Object.keys(out.vars).length < 800) out.vars[p] = r.style.getPropertyValue(p).trim().slice(0, 160);
    } };
    walk(rules);
  }
  out.fonts = [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family.replace(/"/g, '')} ${f.weight} ${f.style}`))].slice(0, 60);

  // Text roles
  const TXT = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'color', 'textTransform', 'fontFeatureSettings', 'fontVariationSettings', 'textShadow'];
  for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,a,button,span,label,small,strong,em,figcaption,td,th,dt,dd,blockquote,code,pre,div')) {
    if (!vis(el)) continue;
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
    if (!own) continue;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (out.text.length < 1500) out.text.push({ tag: el.tagName.toLowerCase(), t: own.slice(0, 80), y: Math.round(r.top + scrollY), w: Math.round(r.width), ...pick(cs, TXT) });
    bump('textColor', cs.color); bump('fontFamily', cs.fontFamily.split(',')[0].replace(/"/g, '').trim()); bump('fontSize', cs.fontSize);
  }

  // Every visible element: colour, border, radius, shadow, gradient tallies
  const all = document.querySelectorAll('body *');
  for (let i = 0; i < all.length && i < 12000; i++) {
    const el = all[i]; const cs = getComputedStyle(el);
    if (cs.display === 'none') continue;
    bump('bgColor', cs.backgroundColor);
    if (cs.borderTopStyle !== 'none' && cs.borderTopWidth !== '0px') bump('border', `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`);
    bump('radius', cs.borderRadius); bump('boxShadow', cs.boxShadow); bump('textShadow', cs.textShadow);
    if (cs.backgroundImage !== 'none') bump('bgImage', cs.backgroundImage.slice(0, 220));
    bump('backdrop', cs.backdropFilter); bump('maxWidth', cs.maxWidth !== 'none' ? cs.maxWidth : '');
    bump('gap', cs.gap !== 'normal' ? cs.gap : '');
  }

  // Buttons and button-like links (kept even when transparent if they have a border, shadow or gradient)
  const BTN = ['borderRadius', 'padding', 'color', 'fontSize', 'fontWeight', 'fontFamily', 'letterSpacing', 'textTransform', 'boxShadow', 'textShadow', 'backgroundImage', 'lineHeight'];
  for (const el of document.querySelectorAll('a,button,[role=button],input[type=submit],input[type=button]')) {
    if (!vis(el) || out.buttons.length >= 250) continue;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    const plain = cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.borderTopStyle === 'none' && cs.backgroundImage === 'none' && cs.boxShadow === 'none';
    if (plain || r.height < 20 || r.height > 90) continue;
    out.buttons.push({ t: (el.innerText || el.value || '').trim().slice(0, 40), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundColor, border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, ...pick(cs, BTN) });
  }
  // Form controls
  for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=checkbox]):not([type=radio]),select,textarea')) {
    if (!vis(el) || out.inputs.length >= 30) continue;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    out.inputs.push({ type: el.type || el.tagName.toLowerCase(), h: Math.round(r.height), w: Math.round(r.width), bg: cs.backgroundColor, border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, ...pick(cs, ['borderRadius', 'padding', 'fontSize', 'color', 'boxShadow']) });
  }
  // Surfaces: card-like boxes (border, shadow, radius or a background different from the page)
  const pageBg = getComputedStyle(document.body).backgroundColor;
  for (const el of document.querySelectorAll('body *')) {
    if (out.surfaces.length >= 120) break;
    const r = el.getBoundingClientRect(); if (r.width < 160 || r.height < 100 || r.width > innerWidth * 0.98) continue;
    const cs = getComputedStyle(el);
    const hasBorder = cs.borderTopStyle !== 'none' && cs.borderTopWidth !== '0px';
    const diffBg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== pageBg;
    if (!(hasBorder || cs.boxShadow !== 'none' || diffBg || cs.backgroundImage !== 'none')) continue;
    out.surfaces.push({ tag: el.tagName.toLowerCase(), cls: (typeof el.className === 'string' ? el.className : '').slice(0, 100), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundColor, bgImg: cs.backgroundImage.slice(0, 160), border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, ...pick(cs, ['borderRadius', 'boxShadow', 'padding', 'display', 'gridTemplateColumns', 'gap']) });
  }
  // Sections: big blocks under main/body
  const root = document.querySelector('main') || document.body;
  const walk = (el, depth) => {
    for (const c of el.children) {
      const r = c.getBoundingClientRect();
      if (r.height < 80 || r.width < innerWidth * 0.6) continue;
      const cs = getComputedStyle(c);
      out.sections.push({ depth, tag: c.tagName.toLowerCase(), cls: (typeof c.className === 'string' ? c.className : '').slice(0, 100), y: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width), x: Math.round(r.left), bg: cs.backgroundColor, bgImg: cs.backgroundImage.slice(0, 160), pad: cs.padding, border: cs.borderTop, maxW: cs.maxWidth, display: cs.display, gridCols: cs.gridTemplateColumns.slice(0, 80), gap: cs.gap, heading: (c.querySelector('h1,h2,h3')?.innerText || '').slice(0, 80) });
      if (depth < 3 && out.sections.length < 200) walk(c, depth + 1);
    }
  };
  walk(root, 0);
  // Icons: small svgs (size and stroke tell line vs filled icon styles)
  for (const s of document.querySelectorAll('svg')) {
    if (out.icons.length >= 40) break;
    const r = s.getBoundingClientRect(); if (!vis(s) || r.width > 48 || r.width < 10) continue;
    const p = s.querySelector('path,circle,rect,line,polyline'); const cs = p ? getComputedStyle(p) : null;
    out.icons.push({ w: Math.round(r.width), h: Math.round(r.height), stroke: cs?.stroke, strokeWidth: cs?.strokeWidth, fill: cs?.fill, color: getComputedStyle(s).color });
  }
  out.images = document.querySelectorAll('img,picture,video').length;
  out.svgs = document.querySelectorAll('svg').length;
  out.nav = (() => { const h = document.querySelector('header') || document.querySelector('nav'); if (!h) return null; const cs = getComputedStyle(h); const r = h.getBoundingClientRect(); return { h: Math.round(r.height), bg: cs.backgroundColor, bgImg: cs.backgroundImage.slice(0, 120), backdrop: cs.backdropFilter, pos: cs.position, border: cs.borderBottom, shadow: cs.boxShadow, links: [...h.querySelectorAll('a,button')].filter(vis).slice(0, 30).map(x => x.innerText.trim()).filter(Boolean) }; })();
  out.body = pick(getComputedStyle(document.body), ['backgroundColor', 'backgroundImage', 'color', 'fontFamily', 'fontSize', 'lineHeight']);
  out.tally = Object.fromEntries(Object.entries(tally).map(([k, v]) => [k, Object.entries(v).sort((x, y) => y[1] - x[1]).slice(0, 40)]));
  return out;
};

const browser = await launch();
let i = 0;
const finals = new Set(); // final URLs after redirects, to skip duplicates like /homepage -> /
const canon = u => { const x = new URL(u); x.hash = ''; return x.origin.replace('://www.', '://') + x.pathname.replace(/\/$/, '') + x.search; };
async function shootPage(ctx, u, s, mobile) {
  const page = await ctx.newPage();
  await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  // evaluate can fail while a client-side redirect is still running: retry.
  const ev = async fn => { for (let k = 0; k < 4; k++) { try { return await page.evaluate(fn); } catch (e) { await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(1500); } } throw new Error('evaluate failed'); };
  if (!mobile) {
    // Same final URL, or same title + main heading + height (an alias path serving the same page) -> duplicate.
    const f = canon(page.url());
    const fp = await ev(() => document.title + '|' + (document.querySelector('h1')?.innerText || '').trim() + '|' + Math.round(document.documentElement.scrollHeight / 200));
    // Logged-in app screens often share a title and have no h1: dedupe them by URL only.
    if (finals.has(f) || (!a.storage && finals.has(fp))) { await page.close(); return 'DUP ' + f; }
    finals.add(f); if (!a.storage) finals.add(fp);
  }
  await page.waitForTimeout(1200);
  await ev(REMOVE_OVERLAYS);
  // Scroll through the page so lazy images and scroll animations settle, then return to the top.
  await ev(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise(r => setTimeout(r, 140)); } scrollTo(0, 0); });
  await page.waitForTimeout(1200);
  await ev(async () => { await document.fonts.ready; });
  let data = null;
  if (!mobile) { data = await ev(extract); data.url = page.url(); }
  const full = path.join(a.out, s + (mobile ? '.m.jpg' : '.jpg'));
  await page.screenshot({ path: full, fullPage: true, type: 'jpeg', quality: 72 }).catch(() => page.screenshot({ path: full, type: 'jpeg', quality: 72 }));
  // --png: lossless full page too, for zooming into details below the first viewport (JPEG hides hairlines and gradients).
  if (a.png && !mobile) await page.screenshot({ path: path.join(a.out, s + '.full.png'), fullPage: true, type: 'png' }).catch(() => {});
  if (!mobile) await page.screenshot({ path: path.join(a.out, s + '.hero.png'), type: 'png' });
  await page.close();
  return data;
}
async function worker() {
  while (i < urls.length) {
    const u = urls[i++]; const s = slug(u);
    if (!a.force && fs.existsSync(path.join(a.out, s + '.json'))) continue;
    const ctxOpts = { userAgent: UA, ...(a.storage ? { storageState: a.storage } : {}) };
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...ctxOpts });
    try {
      const data = await shootPage(ctx, u, s, false);
      if (typeof data === 'string') { console.log('dup', u, '->', data.slice(4)); await ctx.close(); continue; }
      fs.writeFileSync(path.join(a.out, s + '.json'), JSON.stringify(data));
      if (a.mobile) {
        const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...ctxOpts });
        await shootPage(m, u, s, true).catch(e => console.log('mobile ERR', u, e.message.split('\n')[0]));
        await m.close();
      }
      console.log('ok ', s, data.height + 'px', data.title.slice(0, 50));
    } catch (e) { console.log('ERR', u, e.message.split('\n')[0].slice(0, 140)); }
    await ctx.close();
  }
}
await Promise.all(Array.from({ length: +a.conc }, worker));
await browser.close();
