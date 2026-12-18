// Shared helpers: resolve Playwright from the workspace, find a Chromium binary, small utils.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';

export function loadPlaywright() {
  const tries = [process.env.DSE_WORK, process.cwd(), path.dirname(new URL(import.meta.url).pathname)].filter(Boolean);
  for (const dir of tries) {
    try { return createRequire(path.join(path.resolve(dir), 'package.json'))('playwright'); } catch (e) { /* next */ }
  }
  console.error('Playwright not found. Run scripts/setup.sh <workspace> and run these scripts from inside the workspace (or set DSE_WORK).');
  process.exit(2);
}

// Prefer an already-downloaded browser: Playwright's own download can be blocked in some regions.
export function findChrome({ headed = false } = {}) {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
  const c = [];
  if (fs.existsSync(root)) {
    const dirs = fs.readdirSync(root).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    for (const d of dirs) {
      if (/^chromium-\d+$/.test(d)) c.push(
        path.join(root, d, 'chrome-linux64/chrome'), path.join(root, d, 'chrome-linux/chrome'),
        path.join(root, d, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'),
        path.join(root, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        path.join(root, d, 'chrome-win/chrome.exe'), path.join(root, d, 'chrome-win64/chrome.exe'));
    }
    if (!headed) for (const d of dirs) if (/^chromium_headless_shell-\d+$/.test(d)) c.push(
      path.join(root, d, 'chrome-headless-shell-linux64/chrome-headless-shell'),
      path.join(root, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'),
      path.join(root, d, 'chrome-headless-shell-mac-x64/chrome-headless-shell'));
  }
  c.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  return c.find(f => fs.existsSync(f)); // undefined -> Playwright's default
}

export async function launch(opts = {}) {
  const { chromium } = loadPlaywright();
  const exe = findChrome({ headed: !!opts.headed });
  return chromium.launch({ executablePath: exe, headless: !opts.headed, args: opts.args || [] });
}

// Flags that never take a value (so `--mobile page.html` keeps page.html as a positional argument).
const BOOL = new Set(['mobile', 'force', 'locales', 'crawl-only', 'png', 'help']);
export function args(argv, defaults = {}) {
  const out = { _: [], ...defaults };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) out[k] = v;
      else if (!BOOL.has(k) && i + 1 < argv.length && !argv[i + 1].startsWith('--')) out[k] = argv[++i];
      else out[k] = true;
    } else out._.push(a);
  }
  return out;
}

export const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

export function slug(u) {
  const x = new URL(u);
  const p = (x.pathname.replace(/^\/|\/$/g, '') || 'home') + (x.search ? '_' + x.search.slice(1) : '');
  return p.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 120);
}

// Remove common cookie/consent layers instead of clicking them (no consent is given on anyone's behalf).
export const REMOVE_OVERLAYS = () => {
  const sel = ['#onetrust-consent-sdk', '#CybotCookiebotDialog', '#didomi-host', '#usercentrics-root', '#truste-consent-track',
    '.cc-window', '.cky-consent-container', '#cookie-law-info-bar', '[id*="cookie-banner" i]', '[class*="cookie-banner" i]',
    '[id*="consent" i][role="dialog"]', '[aria-label*="cookie" i][role="dialog"]', '#hs-eu-cookie-confirmation', '.osano-cm-window'];
  sel.forEach(s => document.querySelectorAll(s).forEach(e => e.remove()));
  document.documentElement.style.overflow = ''; document.body.style.overflow = '';
};
