# Verification protocol

The skill is finished when it **measurably** reproduces the direction, which is decided by blind judges with controls, not by your impression. You built the skill, so you are biased; the protocol exists to remove that bias.

## 1. Reference set
Choose the pages to imitate: the homepage plus 2–3 other marketing templates (product/feature, pricing or use-case, a lead-gen or content page), plus 2 dashboard screens if in scope. Put them in `ref/` as judge slices:
```bash
python3 <S>/scripts/judge_prep.py chunks cap/home.jpg ref/home      # ref/home_part1.jpg ... (full width, ≤ 2000px each)
cp cap/home.hero.png ref/home.hero.png
```
Slices are never downscaled, so a long page gets more parts, not smaller ones. Reference and candidate are always seen at the same scale.
Also pick the **calibration pair** now: two real pages of the same template (two product pages, two case studies). Keep it fixed across rounds.

**Matched scale.** Judges compare what they see, so a reference captured on a 2560px-wide screen must be compared with a candidate rendered at the same CSS width and resized the same way. Example:
1. Render the candidate with `shoot.mjs --width 2140`.
2. Resize both to the same pixel width with `judge_prep.py match`.

A mismatch here alone cost the Cloudflare run 5–8 points on dashboards.

## 2. Generator brief (one fresh agent per page)
Give the brief verbatim, with the variables filled in. Use a different invented brand in each round, so the skill is tested rather than memorised.
```
Use the skill at <skill-dir> (read its SKILL.md first and follow it exactly).
Build: <role of the reference page, e.g. "the homepage"> for <invented brand>, <one-line product>, for <audience>.
Accent colour: <hex or "choose one">. Facts you may use: <3–5 invented facts, plan names, numbers>.
Write the page to <round-dir>/<id>.html and run the skill's build step. Do not read anything outside the skill
folder and your output folder, do not search the web for the reference site, do not use task trackers, do not publish.
When done, reply with the file path and one line on the choices you made.
```
- Briefs mirror the *role* of each reference page, not its content.
- Never paste rules into the brief: everything must come from the skill. Otherwise you're testing your brief, not the skill.

## 3. Render and stage
```bash
node <S>/scripts/shoot.mjs gen/rN/*.html --out gen/rN      # .full.jpg + .hero.png, logs fonts/overflow/JS errors
python3 <S>/scripts/judge_prep.py chunks gen/rN/A.full.jpg gen/rN/A
# the negative control: copy templates/negative-control.html, put the round's brand in, shoot + chunk it the same way
python3 <S>/scripts/judge_prep.py stage blind rN_A_ref='ref/home_part*.jpg' rN_A_ref_hero=ref/home.hero.png rN_A_cand='gen/rN/A_part*.jpg' rN_A_cand_hero=gen/rN/A.hero.png
```
`stage` prints the neutral paths to give the judges. The mapping goes to `_blind_map.jsonl`, next to `blind/` and not inside it.
- If a page has horizontal overflow, JS errors or missing fonts, that is a skill defect: fix it in the skill.
- Don't patch the page by hand.

## 4. Judge brief (2 fresh agents per page, plus controls)
```
You are a strict visual design reviewer. Do not create or edit files and do not use any task-tracking tools. Just look and report.
Reference screenshots (top to bottom): <ref parts> — plus the first viewport at full resolution: <ref hero>
Candidate screenshots (top to bottom): <cand parts> — plus first viewport: <cand hero>
The candidate may be for a different brand with different copy and colours. Ignore brand name, logo, wording, accent hue,
specific illustrations, photos and customer logos. Judge only whether it looks designed by the same team with the same
design system. Use the full-resolution viewports to judge typography and fine details.
Score 0–100 (100 = indistinguishable in style): T Typography, C Colour & surfaces (structure of colour use, not hue),
L Layout grid & spacing rhythm, Comp Components, D Decorative details, G Overall gestalt.
First line exactly:  SCORES T=<n> C=<n> L=<n> Comp=<n> D=<n> G=<n>
Then the 6 most important visual differences, most important first, each with a precise fix
(e.g. "section headings ~20% too small", "cards have 12px radius, reference has none"). Be honest; don't inflate. Under 300 words.
```
- Save each reply as `judge/rN/<page>__j<k>.txt`.
- Judges never learn the round number, earlier scores or what you changed.
- Don't reuse a judge agent across rounds.

**Controls, every round:**
- `calib__j1.txt`: the same judge brief, with two **real pages of the same template** from the site (two product pages, two case studies, two docs pages) as reference and "candidate". This is the ceiling: how alike the site's own pages look to these judges. Measured on linear.app: same template 90.4, different templates (pricing vs home) 84.3. Expect ≥ 85. If it scores lower, your judge brief is too strict or confusing: fix the brief, not the skill. Use the same pair in every round so rounds are comparable.
- `alt__j1.txt` (recommended): a real page from a *different* well-designed site in a similar category as the candidate. Expect ≤ 75. This is the hard negative: it catches judges who reward any polished page.
- Every control gets **2 judges** (`calib__j1`, `calib__j2`, …). `score.py` requires ≥ 2 judges per page and ≥ 3 candidate pages, and flags judges who disagree by > 12 points. Add a third judge there.
- `neg__j1.txt`: a deliberately generic page as the candidate: `templates/negative-control.html` with BRAND and copy set to the round's invented brand. Expect ≤ 60. If it scores higher, the judges aren't discriminating: make the brief more specific about which details matter.

## 5. Score and decide
```bash
python3 <S>/scripts/score.py judge/rN --md judge/rN/report.md
```
**Pass:**
- similarity: raw mean ≥ 90, **or** calibrated (raw ÷ calibration × 100) ≥ 95 with raw ≥ 85
- every page ≥ 82
- every dimension mean ≥ 80
- calibration ≥ 85
- negative control ≤ 60

Why calibrated: the judges score even the site's own pages at ~90 against each other, so "90% similar" is measured relative to that ceiling. Always report both numbers, and say which one passed.

## 6. Improve between rounds
1. Collect every difference from every judge into `notes/rounds.md` and cluster them. Fix those that ≥ 2 judges or ≥ 2 pages mention. One-off complaints are noise.
2. Diagnose each cluster with the reference: `judge_prep.py pair` for layout, `zoom` for details.
3. Fix at the right layer, in this order: foundation CSS → template → rules prose. Prose fixes are the weakest because agents skip prose.
4. Re-render the template yourself before the next round to confirm the fix is visible.
5. Typical biggest wins:
   - typeface choice and heading weight/tracking
   - the frame/container and section rhythm
   - the signature decoration
   - button and card fine details
   - density of illustrations
   - banning things agents add by default

**Stop rules:**
- Pass → go to the generalisation test.
- Two consecutive rounds each gain < 2 points (judge noise is about ±3) → plateau. Report the raw and calibrated scores and the remaining gaps to the user, and let them decide whether to accept or continue.
- The round budget is used up → same as a plateau.

## 7. Generalisation test (the 3 examples)
- Three fresh agents, three invented brands in **different domains from each other and from the reference**, each with a different accent hue, each building one landing page with the generator brief. Good spreads:
  - local service (clinic, café, gym)
  - consumer app (finance, learning)
  - B2B/industrial or non-profit
- 2 judges each with the same rubric (target ≥ 85; different content costs a few points). The originality judge (below) must answer "yes" for every page.
- If an example misses: the skill is at fault, either too generic or tied to the reference's content. Fix the skill and rebuild that example with a new fresh agent. Never hand-edit examples.
- Run `check_skill.py`'s `--forbid` terms over each page with `grep -i`: there must be zero hits.
- Ask one judge, per page: "Is this clearly its own brand rather than a copy of <site>? yes/no + why".
- Screenshot at 1440 and add them to `examples/`. These three images become the README's proof.

## 8. Report
Fill `VERIFICATION.md` from the template:
- what was captured
- the method
- every round in one table (mean, lowest page, calibration, negative, main fixes)
- the final score table from `score.py`
- the three examples
- honest known gaps

Report the plateau if there was one. Never round up.
