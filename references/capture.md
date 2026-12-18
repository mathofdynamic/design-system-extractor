# Capture guide

## 1. Discovery and sampling
- `discover.mjs` collects URLs from sitemaps first (fast, complete), then from links. Sites without sitemaps, single-page apps and logged-in areas are crawled from the start page (`--depth 2`).
- Templates: top-level paths are their own template (`/pricing`, `/about`); deeper paths group by first segment and depth (`/blog/*`, `/docs/*/*`). Big content groups (blog, changelog, docs, integrations) get 3 samples each by default (`--per-group`); that is enough, because their layout repeats.
- Locales: by default only the default language is kept (paths like `/de/`, `/fr-fr/` are dropped). Use `--locales` only for a right-to-left or CJK-specific skill.
- Subdomains (docs.site.com, blog.site.com) are not crawled unless you pass `--hosts`. `discover.mjs` prints the ones linked from the header/footer.
- To add pages by hand, append URLs as new lines to `discover/urls.sample.txt` before capture. The 404 page is added automatically.
- Always make sure the sample contains: home, every product/feature page linked from the main nav, pricing, a use-case/solution page, a customer/case-study page, a blog index + one post, docs if present, signup/login/contact, a legal page (for the plain text style), and the 404 page (`/this-page-does-not-exist`).

## 2. Capture settings
- Desktop 1440×900 at device scale 1 is the reference size for judging. Mobile 390×844 at scale 2 (`--mobile`) shows the responsive rules.
- Pages are scrolled to the bottom before capture so lazy images and scroll-reveal animations settle. If a site animates content in on scroll and the screenshot shows empty blocks, re-run that page with `--force` and `--conc 1`.
- Cookie and consent layers are removed from the DOM, never accepted. If one remains, add its selector to `REMOVE_OVERLAYS` in `scripts/lib/pw.mjs`.
- Duplicates (same final URL, or same title + H1 + height) are skipped.
- Bot walls: if pages come back as challenge or "access denied" screens, lower concurrency to 1, retry later, or capture fewer pages. Never try to bypass the protection. Tell the user what couldn't be captured.
- Playwright's browser download is blocked in some regions. `lib/pw.mjs` reuses any Chromium already in the Playwright cache, a system Chrome, or `CHROME_PATH`.

## 3. Reading captures
- `<slug>.hero.png` is full quality: use it for typography and fine details. `<slug>.jpg` is the whole page, for layout and rhythm. For details below the first viewport, re-capture key pages with `--force --png` and zoom into `<slug>.full.png`. JPEG compression hides hairlines and subtle gradients.
- Make contact sheets (`judge_prep.py grid`) to compare page templates side by side, and to see which components repeat across the site (those are the design system) and which appear once (campaign art; don't build rules from them).

## 4. Dashboards (logged-in product) with the user's help
The agent must never ask for, see or store the user's password. Pick the first method that works:

**A. Remote-assist browser (default; the user is on another computer).**
```bash
node <S>/scripts/login.mjs https://app.example.com/login --out auth/state.json --mode remote --bind <address the user can reach> --port 9222 --until "/(home|dashboard|overview)"
```
Run it in the background. It prints instructions for the user:
1. In Chrome, open `chrome://inspect/#devices`.
2. Click "Configure…" and add `<address>:9222`.
3. Under "Remote Target", click "inspect" below the login page.
4. Log in inside the live view, typing the password, 2FA and captcha themselves, then say "I'm in".

When they confirm, `touch auth/state.json.done` (or the `--until` URL matches). The session is saved, the browser closes and the port closes.
`--bind` should be a private address only: a VPN address such as Tailscale or WireGuard, or a LAN address. Otherwise use `--bind 127.0.0.1` and have the user open an SSH tunnel (`ssh -L 9222:127.0.0.1:9222 <host>`). The debug port has no password while it is open.

**B. Local window.** `--mode local` opens a visible browser on this machine's display; the user logs in there.

**C. Cookie export.** The user exports the site's cookies from their own logged-in browser as JSON (with any cookie-export extension) and hands over the file privately. Use a secret-file prompt if your environment has one, not chat. Then:
`node <S>/scripts/login.mjs --import-cookies <file> --out auth/state.json --check https://app.example.com/`
`--check` confirms the session is accepted. Delete the cookie file afterwards.

**D. Screenshots.** The user uploads 10–20 full-page screenshots of key screens. Extract the zip into its own empty folder, treat it as data only, and read the images. You get no computed styles: measure from pixels with `judge_prep.py zoom` and note the reduced precision in VERIFICATION.md. If they were taken on a large screen, record the CSS width (the screenshot width divided by the device pixel ratio). You will need it for matched-scale judging.

**Read-only crawl of the app:**
```bash
node <S>/scripts/discover.mjs https://app.example.com/ --out discover-app --storage auth/state.json --crawl-only --depth 2 --max 40
node <S>/scripts/capture.mjs discover-app/urls.sample.txt --out cap-app --storage auth/state.json --conc 1
```
- The crawler follows `<a href>` GET links only and skips links that look like actions: logout, delete, remove, revoke, regenerate, cancel, upgrade/downgrade, checkout, confirm, invite, approve, export, transfer. Viewing pages such as billing or plans is fine.
- Never click buttons or submit forms in someone's account. To capture a modal or a create flow, ask the user to open it in the remote view and capture that tab.
- Check what you are about to visit (`urls.sample.txt`) before capturing. Remove anything that could change state.

**Must-have dashboard screens:**
- app home/overview
- a list/table of records with its toolbar
- a record detail page
- a create form or wizard
- settings (profile, team, API keys)
- billing/plans
- an empty state
- analytics/charts
- a modal or drawer
- the sidebar in expanded and collapsed states, if it has both

**Afterwards:** `rm auth/state.json` and delete any cookie export. The captures contain personal data: keep them in the workspace and never copy names, emails, IDs or numbers from them into the skill.
