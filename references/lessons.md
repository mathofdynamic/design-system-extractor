# Lessons from the first run (cloudflare-design-landing)

Each lesson is something that cost time or points, and the rule it became.

| What happened | Rule now |
|---|---|
| Playwright's browser download returned 403 (region block). | `lib/pw.mjs` reuses any cached Chromium or system Chrome; `CHROME_PATH` overrides. |
| Two-thirds of captures failed with "Execution context destroyed" (client-side redirects to trailing-slash URLs). | Capture waits for load, retries `evaluate` 4×, and follows the final URL. |
| Web fonts would not load from `file://` pages in some comparisons. | Generated pages load fonts from a public CDN; `shoot.mjs` logs which fonts actually loaded. |
| First rounds scored ~80: right components, wrong *feel*. The biggest jumps came from typeface choice, heading weight/tracking and the page frame (rails, dot field). | Do the font A/B early. Encode the frame in the foundation CSS, not in prose. |
| The judges kept naming the same 3–4 gaps across rounds. | Cluster the differences and fix what ≥ 2 judges agree on, at the CSS/template layer first. |
| Dashboards scored 5–8 points lower until the candidates were rendered at the same CSS width as the user's large-screen screenshots. | Match the scale (`shoot.mjs --width`, `judge_prep.py match`). |
| Scores plateaued at ~86 over three rounds. The remaining gap was proprietary fonts and hand-made illustrations. | Add calibration and negative controls to separate "skill gap" from "judge strictness"; report the calibrated score and let the user decide at a plateau. |
| A generator agent put a script inside a CSS/JS comment because the comment contained a literal `</body>`. | Never write `</body>`, `</script>` or `<!--` inside asset comments; `build.py` escapes `</script` in JS. |
| A template comment contained `<!-- CF:GLOBE -->`, so the nested comment leaked text onto the page. | No nested comments in templates (`check_skill.py` checks this). |
| Text glyphs used as icons (« ✕ ··· ⌁) looked wrong and broke the "line icons only" rule. | Templates use inline SVG icons only. |
| A settings modal scrolled sideways. | `shoot.mjs` reports horizontal overflow; fix it in the CSS. |
| Computed-style capture recorded button colours but not their gradient or text-shadow, so the skill shipped flat buttons and the user had to point it out. | `capture.mjs` records `background-image` and `text-shadow`, and Phase 4 requires a pixel zoom of every component. |
| The first version said "Cloudflare" everywhere, used Cloudflare product names in templates and network/globe themes for every page. It cloned instead of giving a direction. | Neutral invented brand in all templates, a single accent variable, "what changes vs what never changes", a "don't clone" restraint rule, `check_skill.py --forbid`, and a generalisation test with 3 unrelated brands. |
| A real-vs-real calibration test on linear.app: pricing vs home scored 84.3, two customer stories 90.4, a generic page 7.1. | Judges never give a real site 100. Calibrate with two pages of the *same* template, and pass on raw ≥ 90 or calibrated ≥ 95. |
| A subagent created items in the user's task tracker. | Every agent brief says: no task trackers, write only to your output folder. |
| Personal data (an e-mail) was visible in the user's dashboard screenshots. | Captures stay in the workspace; templates use invented data; `check_skill.py` scans for e-mails, IDs and paths. |
