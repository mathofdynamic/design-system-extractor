// Find every page of a site, group pages by template, and pick a representative sample to capture.
//
// usage: node discover.mjs <site-url> --out discover [--per-group 3] [--max 150] [--locales] [--hosts docs.example.com,blog.example.com]
//        node discover.mjs <app-start-url> --out discover-app --storage auth/state.json --crawl-only [--depth 2]
//
// Sources, in order: robots.txt sitemaps -> /sitemap.xml (+ index files, .gz) -> link crawl from the start page.
// With --storage (a logged-in session), only links are crawled (no sitemaps), read-only: it only follows <a href>
// GET links and skips anything that looks destructive (logout, delete, cancel, checkout, invite...).
// robots.txt Disallow rules for all user agents are respected. --hosts adds subdomains (docs, blog) to the crawl.
// The sample also gets a non-existent URL so the site's 404 page is captured.
//
// Writes: urls.all.txt, groups.json (template -> count + samples), urls.sample.txt (what to capture).
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { args, launch, UA, REMOVE_OVERLAYS } from './lib/pw.mjs';

const a = args(process.argv.slice(2), { out: 'discover', 'per-group': '3', max: '150', depth: '2' });
const start = a._[0];
if (!start) { console.error('usage: node discover.mjs <url> --out <dir> [--per-group 3] [--max 150]'); process.exit(1); }
const base = new URL(start);
const strip = h => h.replace(/^www\./, '');
const hosts = new Set([strip(base.host), ...String(a.hosts || '').split(',').map(h => strip(h.trim())).filter(Boolean)]);
fs.mkdirSync(a.out, { recursive: true });

const DESTRUCTIVE = /(log-?out|sign-?out|logoff|delete|destroy|remove|revoke|regenerate|roll|rotate|cancel|unsubscribe|deactivate|disable|purge|reset|downgrade|upgrade|terminate|close-account|\/pay\b|checkout|confirm|invite|approve|accept|decline|export|transfer|leave)/i;
const SKIP_EXT = /\.(png|jpe?g|gif|webp|avif|svg|ico|pdf|zip|gz|mp4|webm|mp3|woff2?|ttf|otf|css|js|json|xml|txt|rss|atom)(\?|$)/i;
// Locale folders: a language code (optionally with region) that prefixes many URLs, e.g. /de/, /fr-fr/, /ja/.
const LANG = 'en|de|fr|es|it|ja|ko|zh|pt|nl|sv|da|fi|nb|no|pl|ru|tr|ar|he|id|th|vi|cs|hu|ro|uk|el|bg|hr|sk|sl|lt|lv|et|ms|hi|bn|fa';
const LOCALE = new RegExp(`^/((${LANG})([-_][a-z]{2,4})?)(/|$)`, 'i');

const sameSite = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && hosts.has(strip(x.host)); } catch { return false; } };
const disallow = []; // robots.txt Disallow prefixes for User-agent: *
const allowed = u => { const p = new URL(u).pathname; return !disallow.some(d => p.startsWith(d)); };
const norm = u => { const x = new URL(u, base); x.hash = ''; for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref$|gclid|fbclid|mc_)/.test(k)) x.searchParams.delete(k); return x.toString(); };

async function get(url) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    let buf = Buffer.from(await r.arrayBuffer());
    if (url.endsWith('.gz') || (buf[0] === 0x1f && buf[1] === 0x8b)) buf = zlib.gunzipSync(buf);
    return buf.toString('utf8');
  } catch { return null; }
}

const found = new Set();
async function sitemaps() {
  const queue = [];
  const robots = await get(new URL('/robots.txt', base).toString());
  if (robots) {
    for (const m of robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)) queue.push(m[1]);
    let star = false;
    for (const line of robots.split('\n')) {
      const [k, ...rest] = line.split(':'); const v = rest.join(':').trim(); const key = k.trim().toLowerCase();
      if (key === 'user-agent') star = v === '*';
      else if (star && key === 'disallow' && v && v !== '/') disallow.push(v.replace(/\*.*$/, ''));
    }
  }
  if (!queue.length) queue.push(new URL('/sitemap.xml', base).toString(), new URL('/sitemap_index.xml', base).toString());
  const seen = new Set();
  while (queue.length && seen.size < 200) {
    const sm = queue.shift(); if (seen.has(sm)) continue; seen.add(sm);
    const xml = await get(sm); if (!xml) continue;
    const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/g)].map(m => m[1].replace(/&amp;/g, '&'));
    if (/<sitemapindex/i.test(xml)) queue.push(...locs);
    else for (const l of locs) if (sameSite(l) && !SKIP_EXT.test(l)) found.add(norm(l));
  }
  return seen.size;
}

async function crawl(depth, storage) {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, ...(storage ? { storageState: storage } : {}) });
  const page = await ctx.newPage();
  let frontier = [norm(start)]; const visited = new Set();
  for (let d = 0; d <= depth && frontier.length; d++) {
    const next = [];
    for (const u of frontier.slice(0, 60)) {
      if (visited.has(u)) continue; visited.add(u);
      try {
        await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
        await page.evaluate(REMOVE_OVERLAYS).catch(() => {});
        const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map(e => e.href));
        found.add(norm(page.url()));
        for (const l of links) {
          if (!sameSite(l) || SKIP_EXT.test(l) || DESTRUCTIVE.test(l)) continue;
          const n = norm(l); if (!found.has(n)) { found.add(n); next.push(n); }
        }
      } catch (e) { console.log('skip', u, e.message.split('\n')[0].slice(0, 80)); }
    }
    frontier = next;
  }
  await browser.close();
}

// Template key: top-level pages are their own template (/pricing, /about); deeper pages group by their first
// segment and depth (/blog/a-post and /blog/b-post are one template; /docs/x/y is another).
function templateKey(u) {
  const segs = new URL(u).pathname.split('/').filter(Boolean);
  if (!segs.length) return '/';
  if (segs.length === 1) return '/' + segs[0];
  return '/' + segs[0] + '/*'.repeat(segs.length - 1);
}

// Pages linked from the start page's header, nav and footer are the ones the site itself treats as important.
async function navLinks(storage) {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA, ...(storage ? { storageState: storage } : {}) });
  const page = await ctx.newPage(); let links = [];
  try {
    await page.goto(start, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    links = await page.evaluate(() => [...document.querySelectorAll('header a[href], nav a[href], footer a[href], [role=navigation] a[href]')].map(e => e.href));
  } catch (e) { console.log('nav read failed:', e.message.split('\n')[0]); }
  await browser.close();
  const sub = [...new Set(links.map(l => { try { return strip(new URL(l).host); } catch { return ''; } }))]
    .filter(h => h && !hosts.has(h) && h.endsWith('.' + [...hosts][0].split('.').slice(-2).join('.')));
  if (sub.length) console.log('subdomains linked from header/footer (add with --hosts if they are part of the site):', sub.join(', '));
  return links.filter(l => sameSite(l) && !SKIP_EXT.test(l) && !DESTRUCTIVE.test(l)).map(norm);
}

if (!a['crawl-only'] && !a.storage) {
  const n = await sitemaps();  // also reads robots.txt Disallow rules
  console.log(`sitemaps read: ${n}, urls: ${found.size}`);
}
if (found.size < 10 || a['crawl-only'] || a.storage) await crawl(+a.depth, a.storage);
found.add(norm(start));

const priority = await navLinks(a.storage);
priority.forEach(u => found.add(u));

let all = [...found].filter(u => sameSite(u) && allowed(u));
if (!a.locales) {
  // Only treat a folder as a locale if it prefixes at least 5 URLs (so /ai, /id, /os pages survive).
  const counts = {};
  for (const u of all) { const m = new URL(u).pathname.match(LOCALE); if (m) counts[m[1].toLowerCase()] = (counts[m[1].toLowerCase()] || 0) + 1; }
  const loc = new Set(Object.keys(counts).filter(k => counts[k] >= 5));
  const nonLoc = all.filter(u => { const m = new URL(u).pathname.match(LOCALE); return !(m && loc.has(m[1].toLowerCase())); });
  if (loc.size) console.log('locale folders skipped (use --locales to keep):', [...loc].join(', '));
  if (nonLoc.length > 5) all = nonLoc;
}
all.sort();
fs.writeFileSync(path.join(a.out, 'urls.all.txt'), all.join('\n') + '\n');

const groups = {};
for (const u of all) (groups[templateKey(u)] ||= []).push(u);
const keys = Object.keys(groups).sort((x, y) => groups[y].length - groups[x].length);
const per = +a['per-group'], max = +a.max;
const inAll = new Set(all);
// Order: start page -> up to a third of the budget from header/nav/footer -> one page per template -> the rest of
// the nav/footer pages -> more pages per deep template. Every template gets in before the budget runs out.
const navPages = [...new Set(priority.filter(u => inAll.has(u)))];
const navCap = Math.max(10, Math.floor(max / 3));
const order = [norm(start), ...navPages.slice(0, navCap)];
for (const k of keys) order.push(groups[k][0]);
order.push(...navPages.slice(navCap));
for (let r = 1; r < per; r++) for (const k of keys) {
  const g = groups[k]; if (g.length > r) order.push(g[Math.floor((r * (g.length - 1)) / Math.max(1, per - 1))]);
}
const sampled = [...new Set(order)].slice(0, max);
const missing = keys.filter(k => !groups[k].some(u => sampled.includes(u)));
if (missing.length) console.log(`WARNING: ${missing.length} templates not in the sample (raise --max): ${missing.slice(0, 12).join(' ')}`);
sampled.push(new URL('/this-page-does-not-exist-dse-404', base).toString()); // the 404 page
fs.writeFileSync(path.join(a.out, 'groups.json'), JSON.stringify(Object.fromEntries(keys.map(k => [k, { count: groups[k].length, samples: groups[k].slice(0, 5) }])), null, 1));
fs.writeFileSync(path.join(a.out, 'priority.txt'), [...new Set(priority)].join('\n') + '\n');
fs.writeFileSync(path.join(a.out, 'urls.sample.txt'), sampled.join('\n') + '\n');
console.log(`all urls: ${all.length}, templates: ${keys.length}, nav/footer pages: ${new Set(priority).size}, sample: ${sampled.length} -> ${a.out}/urls.sample.txt`);
