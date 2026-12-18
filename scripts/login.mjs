// Get a logged-in browser session (Playwright storageState) with the user's help, without the agent ever seeing a password.
//
// A) Remote-assist (the user is on another computer; nothing to install):
//    node login.mjs https://app.example.com/login --out auth/state.json --mode remote --bind <ip-the-user-can-reach> [--port 9222]
//    The user opens chrome://inspect on their own Chrome -> "Configure..." -> adds <ip>:<port> -> clicks "inspect" under
//    the login page, then logs in inside the live screencast (passwords, 2FA, captchas are all typed by the user).
//    Bind only to a private address (VPN/Tailscale/LAN IP) or 127.0.0.1 + an SSH tunnel: the debug port has no password.
// B) Local (the user sits at this machine with a display):
//    node login.mjs https://app.example.com/login --out auth/state.json --mode local
// C) Cookie import (the user exports cookies from their own logged-in browser with a cookie-export extension, JSON):
//    node login.mjs --import-cookies <cookies.json> --out auth/state.json [--check https://app.example.com/]
//
// A and B save the session when the URL matches --until <regex> (e.g. "/dashboard|/home"), or when the file
// <out>.done is created (the agent creates it after the user says "I'm in"), or on Ctrl-C. Then the browser closes.
// The state file holds live session cookies: keep it out of every repo (auth/ is chmod 700 and git-ignored),
// and delete it when capture is finished.
import fs from 'fs';
import path from 'path';
import net from 'net';
import { args, launch, UA } from './lib/pw.mjs';

const a = args(process.argv.slice(2), { out: 'auth/state.json', mode: 'remote', port: '9222', bind: '127.0.0.1', timeout: '1800' });
fs.mkdirSync(path.dirname(a.out), { recursive: true });
const save = (state) => { fs.writeFileSync(a.out, JSON.stringify(state)); fs.chmodSync(a.out, 0o600); console.log('session saved ->', a.out, `(${state.cookies.length} cookies)`); };

async function check(statePath, url) {
  const b = await launch(); const ctx = await b.newContext({ storageState: statePath, userAgent: UA });
  const p = await ctx.newPage(); await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const final = p.url(); const login = /log-?in|sign-?in|auth|sso/i.test(new URL(final).pathname);
  console.log(login ? `CHECK FAILED: redirected to ${final} (session not accepted)` : `check ok: ${final} — ${await p.title()}`);
  await b.close(); return !login;
}

if (a['import-cookies']) {
  const raw = JSON.parse(fs.readFileSync(a['import-cookies'], 'utf8'));
  const list = Array.isArray(raw) ? raw : (raw.cookies || []);
  const ss = { 'no_restriction': 'None', 'none': 'None', 'lax': 'Lax', 'strict': 'Strict', 'unspecified': 'Lax' };
  const cookies = list.map(c => ({
    name: c.name, value: c.value, domain: c.domain || c.host, path: c.path || '/',
    expires: (() => { const v = c.expirationDate ?? c.expires ?? c.expiry; const n = typeof v === 'string' && !/^\d+(\.\d+)?$/.test(v) ? Date.parse(v) / 1000 : Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : -1; })(), httpOnly: !!c.httpOnly, secure: !!c.secure,
    sameSite: ss[String(c.sameSite || 'lax').toLowerCase()] || 'Lax',
  })).filter(c => c.name && c.domain);
  save({ cookies, origins: [] });
  if (a.check) process.exit((await check(a.out, a.check)) ? 0 : 3);
  process.exit(0);
}

const loginUrl = a._[0];
if (!loginUrl) { console.error('usage: node login.mjs <login-url> --out auth/state.json --mode remote|local [--until regex]'); process.exit(1); }
const remote = a.mode === 'remote';
// Chrome binds its debug port to 127.0.0.1 only; a tiny TCP relay exposes it on --bind (closed when we exit).
const inner = +a.port + 1000;
const browser = await launch({
  headed: !remote,
  args: remote ? [`--remote-debugging-port=${inner}`, '--remote-allow-origins=*'] : [],
});
let relay = null;
if (remote) {
  relay = net.createServer(c => { const up = net.connect(inner, '127.0.0.1'); c.pipe(up).pipe(c); c.on('error', () => up.destroy()); up.on('error', () => c.destroy()); });
  await new Promise((res, rej) => relay.once('error', rej).listen(+a.port, a.bind, res));
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA });
const page = await ctx.newPage();
await page.goto(loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => console.log('load warning:', e.message.split('\n')[0]));

if (remote) {
  let ok = false;
  try { const r = await fetch(`http://${a.bind === '0.0.0.0' ? '127.0.0.1' : a.bind}:${a.port}/json/version`); ok = r.ok; } catch { /* reported below */ }
  console.log(ok ? `remote browser is listening on ${a.bind}:${a.port}` : `WARNING: debug endpoint not reachable on ${a.bind}:${a.port}`);
  console.log(`\nTell the user:\n  1. In Chrome on your computer open  chrome://inspect/#devices\n  2. Click "Configure…", add  ${a.bind}:${a.port}  and press Done\n  3. Under "Remote Target", click "inspect" below the login page\n  4. Log in inside that window (you type the password/2FA yourself), then say "I'm in"\n`);
}
console.log(`waiting for login: URL matching ${a.until || '(none set)'} or the file ${a.out}.done (timeout ${a.timeout}s)…`);

const doneFile = a.out + '.done';
const until = a.until ? new RegExp(a.until) : null;
let finished = false;
const finish = async (why) => {
  if (finished) return; finished = true;
  console.log('login detected:', why);
  await new Promise(r => setTimeout(r, 1500));
  try { save(await ctx.storageState()); }
  catch (e) { console.log('could not read the session (browser closed?):', e.message.split('\n')[0]); relay?.close(); process.exit(5); }
  if (fs.existsSync(doneFile)) fs.unlinkSync(doneFile);
  await browser.close(); relay?.close();
  if (a.check) process.exit((await check(a.out, a.check)) ? 0 : 3);
  process.exit(0);
};
process.on('SIGINT', () => finish('Ctrl-C'));
const t0 = Date.now();
while (!finished) {
  await new Promise(r => setTimeout(r, 2000));
  const pages = ctx.pages();
  if (until && pages.some(p => until.test(p.url()))) await finish('url ' + pages.map(p => p.url()).find(u => until.test(u)));
  else if (fs.existsSync(doneFile)) await finish('done file');
  else if (Date.now() - t0 > +a.timeout * 1000) { console.log('timed out; nothing saved'); await browser.close(); relay?.close(); process.exit(4); }
}
