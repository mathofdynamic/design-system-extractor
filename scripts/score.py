#!/usr/bin/env python3
"""Collect blind-judge verdicts and decide whether a round passes.

usage: python3 score.py <judge-round-dir> [--target 90] [--cal-target 95] [--floor 85] [--page-min 82] [--dim-min 80]
                        [--min-judges 2] [--min-pages 3] [--md report.md]

Every judge reply is saved as <dir>/<page>__<judge>.txt. Its first line must be:
    SCORES T=88 C=91 L=86 Comp=87 D=80 G=86
(T typography, C colour & surfaces, L layout & spacing, Comp components, D decorative details, G overall gestalt).
Special page names:
    calib__*   two real pages of the SAME template from the reference site (e.g. two product pages):
               the ceiling, i.e. how similar the site is to itself in the judges' eyes (expect >= 85)
    neg__*     a deliberately generic page (negative control; expect <= 60)
    alt__*     optional: a real page of a DIFFERENT well-designed site (harder negative; expect <= 75)
Weighted score = 0.15 T + 0.15 C + 0.20 L + 0.20 Comp + 0.10 D + 0.20 G.

Judges never give real pages 100: on linear.app two customer stories scored 90.4, a pricing page vs the
homepage 84.3, a generic page 7.1. So the target is met by EITHER
    raw mean >= target (90), OR
    calibrated = 100 * raw mean / calibration >= cal-target (95) with raw mean >= floor (85)
plus: every page >= page-min, every dimension mean >= dim-min, calibration >= 85, negative <= 60.
If the controls fail, the judges are not trustworthy: fix the judge brief, not the skill.
Exit code 0 = pass, 1 = fail.
"""
import re, sys, pathlib, statistics, collections

W = {"T": .15, "C": .15, "L": .20, "Comp": .20, "D": .10, "G": .20}

def opt(args, name, default):
    if name in args:
        i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return type(default)(v)
    return default

def main():
    args = sys.argv[1:]
    target = opt(args, "--target", 90.0); page_min = opt(args, "--page-min", 82.0); dim_min = opt(args, "--dim-min", 80.0)
    cal_target = opt(args, "--cal-target", 95.0); floor = opt(args, "--floor", 85.0)
    min_judges = opt(args, "--min-judges", 2); min_pages = opt(args, "--min-pages", 3)
    md_out = opt(args, "--md", "")
    if not args: sys.exit(__doc__)
    d = pathlib.Path(args[0])
    pages = collections.defaultdict(list); bad = []
    for f in sorted(d.glob("*.txt")):
        txt = f.read_text(errors="ignore")
        m = re.search(r"SCORES\s+(.*)", txt)
        if not m: bad.append(f.name); continue
        vals = dict(re.findall(r"(T|C|L|Comp|D|G)\s*=\s*(\d+(?:\.\d+)?)", m.group(1)))
        if set(vals) != set(W): bad.append(f.name); continue
        v = {k: float(x) for k, x in vals.items()}
        v["W"] = sum(W[k] * v[k] for k in W)
        pages[f.stem.split("__")[0] if "__" in f.stem else f.stem].append(v)
    if not pages: sys.exit(f"no parsable judge files in {d} (bad: {bad})")
    cand = {p: v for p, v in pages.items() if not p.startswith(("calib", "neg", "alt"))}
    calib = [x["W"] for p, v in pages.items() if p.startswith("calib") for x in v]
    neg = [x["W"] for p, v in pages.items() if p.startswith("neg") for x in v]
    alt = [x["W"] for p, v in pages.items() if p.startswith("alt") for x in v]
    rows = ["| page | judges | T | C | L | Comp | D | G | weighted |", "|---|---|---|---|---|---|---|---|---|"]
    page_means = {}; dims = collections.defaultdict(list)
    for p, vs in sorted(pages.items()):
        mean = {k: statistics.mean(x[k] for x in vs) for k in list(W) + ["W"]}
        rows.append(f"| {p} | {len(vs)} | " + " | ".join(f"{mean[k]:.0f}" for k in W) + f" | **{mean['W']:.1f}** |")
        if p in cand:
            page_means[p] = mean["W"]
            for k in W: dims[k].extend(x[k] for x in vs)
    overall = statistics.mean(page_means.values()) if page_means else 0
    dim_means = {k: statistics.mean(v) for k, v in dims.items()}
    cal = statistics.mean(calib) if calib else None
    calibrated = min(100.0, 100 * overall / cal) if cal else 0
    raw_ok = overall >= target; cal_ok = bool(cal) and calibrated >= cal_target and overall >= floor
    checks = [
        (f"similarity: raw {overall:.1f} >= {target}" + (f"  OR  calibrated {calibrated:.1f} >= {cal_target} with raw >= {floor}" if cal else ""), raw_ok or cal_ok),
        (f"lowest page {min(page_means.values()):.1f} >= {page_min}" if page_means else "no candidate pages", bool(page_means) and min(page_means.values()) >= page_min),
        ("lowest dimension " + (f"{min(dim_means, key=dim_means.get)}={min(dim_means.values()):.1f}" if dim_means else "-") + f" >= {dim_min}", bool(dim_means) and min(dim_means.values()) >= dim_min),
    ]
    if calib: checks.append((f"calibration {cal:.1f} >= 85 (judges recognise the site's own pages)", cal >= 85))
    else: checks.append(("calibration control missing", False))
    if neg: checks.append((f"negative control {statistics.mean(neg):.1f} <= 60 (judges can tell a generic page apart)", statistics.mean(neg) <= 60))
    else: checks.append(("negative control missing", False))
    if alt: checks.append((f"different-site control {statistics.mean(alt):.1f} <= 75 (judges reject good design that is not this style)", statistics.mean(alt) <= 75))
    checks.append((f"{len(cand)} candidate pages >= {min_pages}", len(cand) >= min_pages))
    thin = [p for p, v in pages.items() if len(v) < min_judges]
    checks.append(("every page and control has >= %d judges" % min_judges + (f" (missing: {', '.join(thin)})" if thin else ""), not thin))
    spread = [f"{p} ({min(x['W'] for x in v):.0f}–{max(x['W'] for x in v):.0f})" for p, v in pages.items() if len(v) > 1 and max(x['W'] for x in v) - min(x['W'] for x in v) > 12]
    ok = all(c for _, c in checks)
    rel = f"\nRaw {overall:.1f} · calibration {cal:.1f} · calibrated {calibrated:.1f}" + (" (passed on raw)" if raw_ok else " (passed on calibrated)" if cal_ok else "") if cal and page_means else ""
    report = "\n".join(rows) + "\n\n" + "\n".join(("- PASS " if c else "- FAIL ") + t for t, c in checks) + rel + \
             (f"\n\nUnparsable judge files: {', '.join(bad)}" if bad else "") + \
             (f"\n\nJudges disagree by > 12 points on: {', '.join(spread)}. Add a third judge for these pages." if spread else "") + f"\n\n**Verdict: {'PASS' if ok else 'NOT YET'}**\n"
    print(report)
    if md_out: pathlib.Path(md_out).write_text(report)
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
