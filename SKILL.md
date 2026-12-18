---
name: design-system-extractor
description: Turns any target website into a verified, publishable design-direction skill. It discovers and captures every page template of the site (and, with the user's help logging in, its dashboard screens), measures the design system from computed styles and pixel-level inspection, writes a brand-agnostic skill (SKILL.md, CSS/JS foundations, page templates, measured rules) that makes AI agents build landing pages and dashboards in that style for any brand, then proves it with blind judges (target ≥ 90% similarity, with calibration and negative controls) and three example landing pages for unrelated brands, and publishes it as a public GitHub repo. Use when the user gives a website and asks to extract its design system, "make a skill that designs like <site>", clone a site's design language into a reusable skill, or names this skill.
---

# Design system extractor

Input: a target website. Output: a public GitHub repo containing a skill named `<site>-design` (or the name the user gives) that makes any AI agent produce **the user's own brand** in **the target's design direction**. You also deliver evidence that it works: a scored verification report and three example pages.

What this skill exists for: a **design direction** that guarantees good design for any brand. A Cloudflare-style skill should make a dental clinic's landing page look as well-crafted as Cloudflare's, and still be about the dental clinic. It must not produce a second Cloudflare. Keep that goal in mind at every phase.

The method below is the one that produced `cloudflare-design-landing` (133 pages captured, 19 dashboard screens, 9 judged rounds). `references/lessons.md` lists what went wrong there; read it once before you start.

## Phase 0: scope (ask once, then work)
Ask these together in one message and default anything the user doesn't answer:
1. **Target URL** (required) and the **skill name** (default `<site>-design`, lowercase-hyphenated).
2. **Dashboards?** If the site has a logged-in product, should it be included? If yes, how will the user help log in: remote browser (default), local browser window, cookie export, or uploading their own screenshots. See `references/capture.md` §4.
3. **GitHub owner** for the public repo (default: the `gh` account) and licence (default MIT).
4. **Budget:** max pages to capture (default 150), max fidelity rounds (default 8). Each round costs roughly 4–6 generator agents and 8–12 judge agents.

Then set up a workspace outside any repo you publish:
```bash
bash <this-skill>/scripts/setup.sh <work>/<site>      # folders, Playwright, a working Chromium
cd <work>/<site>                                     # run all scripts from here
```
Workspace folders: `discover/ cap/ cap-app/ auth/ analysis/ ref/ gen/ judge/ examples/ notes/`, plus the skill itself in `<work>/<site>/<skill-name>/` (its own git repo). `auth/` holds session cookies: never copy it anywhere.

## Phase 1: discover every page
`node <S>/scripts/discover.mjs <url> --out discover --max 150` (`<S>` = this skill's folder)
Reads robots.txt sitemaps (index files and .gz included), falls back to crawling links, groups URLs into **templates** (`/pricing`, `/blog/*`, `/products/*`…), puts the header/nav/footer pages first, and writes `discover/urls.sample.txt`.
It respects robots.txt, adds the 404 page, and prints any subdomains linked from the header/footer (docs, blog). Re-run with `--hosts docs.site.com,…` for the ones that belong to the site.
**Gate 1:** no "templates not in the sample" warning (raise `--max` if needed), and every nav/footer page is in. Read `groups.json` yourself and append any key page the heuristics missed (pricing, product pages, signup/contact, a blog post, docs) as new lines in `discover/urls.sample.txt`.

## Phase 2: capture the marketing site
`node <S>/scripts/capture.mjs discover/urls.sample.txt --out cap --mobile --conc 3`
Per page: computed-style JSON (text roles, buttons with gradients/shadows/text-shadows, inputs, surfaces, sections, header, CSS variables, loaded fonts, colour/radius/shadow tallies), a full-page JPEG, a 1440×900 PNG viewport and a 390px mobile JPEG. Re-run the same command to retry failures; captured pages are skipped.
Then **look**: `python3 <S>/scripts/judge_prep.py grid notes/overview cap/*.hero.png` writes contact sheets of 12 pages each. Read every sheet, then read at least the full screenshots of the home page and one page of each major template. For the 5–10 key pages, re-capture with `--force --png` to get lossless full pages for zooming below the fold.
**Gate 2:** ≥ 90% of sampled pages captured, no blank or cookie-wall screenshots (fix with `--force` re-runs), and at least one example of every template.

## Phase 3: capture the dashboard (if in scope)
Follow `references/capture.md` §4: get a session with `scripts/login.mjs` (the user types their own password; you never see it), discover in-app pages read-only with `discover.mjs --storage auth/state.json --crawl-only`, capture them with `capture.mjs --storage auth/state.json --out cap-app`. If login is impossible, ask the user to upload screenshots of 10–20 key screens (home, list, detail, settings, billing, a form, an empty state).
**Privacy gate:** dashboard captures contain the user's personal data (emails, account names, IDs, billing). They stay in the workspace. Nothing from them is copied into the skill: every name, email and number in templates is invented. Delete `auth/state.json` when capture is done.

## Phase 4: measure and write the spec
1. `python3 -I <S>/scripts/analyze.py cap --out analysis/marketing` (and `cap-app --out analysis/dashboard`). Read `summary.md`.
2. Check the numbers against pixels. Zoom into every component type with `judge_prep.py zoom` (buttons, cards, inputs, headings, panels, dividers, backgrounds) and look for what computed styles miss: gradients, inner highlights, text-shadows, dot/line textures, masks, noise, glows, borders drawn by pseudo-elements, images used as backgrounds.
3. Write `analysis/design-rules.md` with the structure in `references/analysis.md`: tokens, type scale, layout frame, spacing rhythm, every component with exact values, signature motifs, page anatomy per template, voice, motion, responsive behaviour, and dashboard rules.
4. Fonts: identify them (`summary.md` → Fonts). Proprietary fonts are not shipped; pick open substitutes with a blind A/B test using `templates/font-ab.html` (`references/analysis.md` §4).
**Gate 4:** every component in the spec has measured values *and* a zoomed crop you looked at. Every rule is general (about structure and style, never about the reference's content).

## Phase 5: build the skill
Follow `references/skill-blueprint.md`. Start from `templates/skill/` (SKILL.md.tmpl, README.md.tmpl, VERIFICATION.md.tmpl, LICENSE.tmpl, scripts/build.py). Build, in this order:
1. The CSS foundation (`assets/<x>.css`): tokens with **one brand accent variable** from which every tint, glow and button shade is derived (`color-mix`), then the components. If the signature art is multi-coloured (mesh gradients, illustrations), derive its palette from the accent too: hue-shifted relatives via `oklch(from var(--accent) …)` with `color-mix` fallbacks. Never hard-code the reference's palette. Add a small JS runtime only if the reference needs one (generated decorations, tabs, tickers).
2. `assets/template-home.html`: the reference's homepage *structure* (section types, order, rhythm; this is part of the direction) filled with neutral placeholder copy for an invented brand in an unrelated domain. Add a ROLE comment on every section, saying what it does and when to drop or swap it, plus PASTE markers and a BRAND block. Dashboard: `template-dashboard.html` and `template-settings.html`.
3. `references/sections.md` (every section pattern with role, when to use, snippet), `references/design-rules.md` (the measured spec, with a note that the reference's colour means "the brand accent"), `references/dashboard.md`.
4. `SKILL.md`: mode router, brand brief, workflow, page recipes by role, what adapts vs what never changes, imagery, restraint ("don't clone"), non-negotiable rules, checklist.
Render the templates yourself (`node <S>/scripts/shoot.mjs …`) and compare with the reference before any judging (`judge_prep.py pair`).

## Phase 6: prove fidelity (blind judging until ≥ 90)
Follow `references/verification.md` exactly. Each round:
1. **Generate:** 3+ marketing pages (homepage + two other templates) and, if in scope, 2 dashboard screens, each by a **fresh agent** that gets only the skill path and a brief for an invented brand matching the role of a reference page. The agent never sees the reference. The brand may be in an adjacent domain, but must never be the reference's own company or product. Use new brands every round.
2. **Render** at the reference's width and scale (`shoot.mjs`), slice both sides at full width (`judge_prep.py chunks`), and copy everything judges will see to random names with `judge_prep.py stage blind …`, so paths reveal neither round nor side.
3. **Judge:** 2 fresh judge agents per page, unlabeled reference vs candidate, the fixed rubric, first line `SCORES T= C= L= Comp= D= G=`. Every round also includes, with 2 judges each: a **calibration** pair (two real pages of the *same template*, which is the ceiling), a **negative control** (`templates/negative-control.html`), and ideally an **alt** control (a real page from a different well-designed site).
4. **Score:** `python3 <S>/scripts/score.py judge/rN --md judge/rN/report.md`.
5. **Fix the skill, not the pages:** cluster the judges' differences, fix the CSS/templates/rules, and note what changed in `notes/rounds.md`. Never tune toward one judge's taste; fix what two or more judges or pages agree on.
**Gate 6 (pass):** similarity is **raw mean ≥ 90**, or **calibrated ≥ 95** (raw ÷ same-template calibration × 100) with raw ≥ 85. Judges never give a real site 100 against itself: on linear.app, two customer stories scored 90.4. In addition: every page ≥ 82, every dimension ≥ 80, calibration ≥ 85, negative ≤ 60. Judge noise is about ±3 points. If two consecutive rounds each improve by less than 2 points, stop: report the plateau and the remaining gaps, and ask the user whether to accept. Never inflate or skip controls.

## Phase 7: prove it generalises (3 examples)
Three fresh agents each build **one landing page** for an unrelated, invented brand in a different domain with its own accent colour (for example a dental clinic in teal, a budgeting app in purple, a coffee roaster in a warm brown; never the reference's industry). Then:
- 2 judges each against the reference with the same rubric: target ≥ 85, because different content lowers scores a little,
- 1 originality judge each: "Is this clearly its own brand rather than a copy of <site>?" Every page must get "yes",
- grep each page for the `--forbid` terms: zero allowed.
If an example fails, the skill is at fault: it is too generic or too tied to the reference. Fix the skill, then rebuild that example with a new fresh agent. Never hand-edit an example.
Put the HTML and a 1440px screenshot of each in `<skill>/examples/`.

## Phase 8: package and publish
1. Fill `README.md`, `VERIFICATION.md` (all rounds, controls, final table, examples, known gaps) and `LICENSE` from the templates.
2. `python3 <S>/scripts/check_skill.py <skill-dir> --forbid "<Brand>,<distinctive product names>,<slogans>" --warn-terms "<product names that are ordinary words>" --forbid-colors "<reference signature hexes>"` must exit 0, and every warning must be read. It checks for missing files, private data and reference terms in assets. It cannot recognise copied images, so the binary-asset warnings are yours to confirm.
3. Publish: see `references/publishing.md` (`gh repo create <owner>/<name> --public --source <skill-dir> --push`), then verify with `gh repo view --json visibility,url` and a fresh clone + install test.
4. Install locally (symlink into `~/.claude/skills/`) and tell the user the repo URL, the final score, the examples and the known gaps.

## Rules for every agent you start
- Generators: get the skill path and a brief; must not read the workspace (`cap/`, `ref/`, `analysis/`), must write only into their output folder, must not use task trackers or publish anything.
- Judges: read-only; get file paths of unlabeled screenshots; never told which round or what changed; reply under 300 words, scores on the first line.
- Run independent agents in parallel. Don't give a judge your hypothesis.

## Ethics and limits
Capture only what a normal visitor (or the logged-in user, with their consent) can see, slowly (`--conc` ≤ 4). Respect a site's terms if they forbid automated access, and tell the user. The published skill contains original code and invented copy only: no logos, images, copy or proprietary font files from the target, and the README says it is not affiliated.

## Files
- `scripts/`: `setup.sh`, `discover.mjs`, `capture.mjs`, `login.mjs`, `analyze.py`, `shoot.mjs`, `judge_prep.py`, `score.py`, `check_skill.py`, `lib/pw.mjs`
- `references/`: `capture.md`, `analysis.md`, `skill-blueprint.md`, `verification.md`, `publishing.md`, `lessons.md`
- `templates/skill/`: starting files for the generated skill; `templates/negative-control.html`; `templates/font-ab.html`
