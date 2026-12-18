#!/usr/bin/env python3
"""Aggregate capture JSON files into a measured design summary.

usage: python3 -I analyze.py <cap-dir> [<cap-dir> ...] --out analysis/marketing

Writes:
  summary.md   human/agent-readable: fonts, type scale by role, colours, radii, shadows, gradients,
               text-shadows, button variants, inputs, surfaces, layout widths, header, CSS variables, page list
  tokens.json  the same numbers, machine-readable
The numbers are evidence for references/design-rules.md, not the rules themselves: always check them
against the screenshots (zoom in) before writing a rule.
"""
import json, re, sys, pathlib, collections

def parse_args(argv):
    dirs, out = [], "analysis"
    i = 0
    while i < len(argv):
        if argv[i] == "--out": out = argv[i + 1]; i += 2
        else: dirs.append(argv[i]); i += 1
    if not dirs: sys.exit(__doc__)
    return dirs, pathlib.Path(out)

def hexify(c):
    m = re.match(r"rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)", c or "")
    if not m: return c
    r, g, b = (int(m.group(i)) for i in (1, 2, 3)); al = m.group(4)
    h = f"#{r:02x}{g:02x}{b:02x}"
    return h if al in (None, "1") else f"{h}/{float(al):.2f}"

def hexall(s):
    return re.sub(r"rgba?\([^)]*\)", lambda m: hexify(m.group(0)), s or "")

ROLE = {"h1": "h1", "h2": "h2", "h3": "h3", "h4": "h4", "h5": "h5", "h6": "h6", "p": "body", "li": "body", "td": "table", "th": "table",
        "button": "button", "label": "label", "small": "small", "code": "code", "pre": "code", "blockquote": "quote", "figcaption": "caption"}

def main():
    dirs, out = parse_args(sys.argv[1:])
    files = [f for d in dirs for f in sorted(pathlib.Path(d).glob("*.json"))]
    pages = []
    for f in files:
        try: pages.append((f.stem, json.loads(f.read_text())))
        except Exception: pass
    if not pages: sys.exit("no capture JSON found")
    n = len(pages)
    T = collections.defaultdict(collections.Counter)   # merged tallies
    roles = collections.defaultdict(collections.Counter)
    role_pages = collections.defaultdict(set)
    buttons = collections.Counter(); btn_examples = collections.defaultdict(set); btn_pages = collections.defaultdict(set)
    inputs = collections.Counter(); surfaces = collections.Counter(); surf_pages = collections.defaultdict(set)
    sect_pad = collections.Counter(); sect_maxw = collections.Counter(); sect_bg = collections.Counter()
    navs = collections.Counter(); vars_ = collections.defaultdict(collections.Counter); fonts = collections.Counter(); icons = collections.Counter()
    plist = []
    for name, d in pages:
        for k, lst in (d.get("tally") or {}).items():
            for v, c in lst:
                T[k][hexall(v) if k != "fontFamily" else v] += c
        for t in d.get("text", []):
            role = ROLE.get(t["tag"]) or ("link" if t["tag"] == "a" else "text")
            fam = t["fontFamily"].split(",")[0].strip('" ')
            key = f'{fam} | {t["fontSize"]} / {t["lineHeight"]} | {t["fontWeight"]} | ls {t["letterSpacing"]} | {hexify(t["color"])}' + (f' | {t["textTransform"]}' if t.get("textTransform") not in (None, "none") else "") + (f' | shadow {hexall(t["textShadow"])}' if t.get("textShadow") not in (None, "none") else "")
            roles[role][key] += 1; role_pages[(role, key)].add(name)
        for b in d.get("buttons", []):
            key = f'{hexify(b["bg"])} | text {hexify(b["color"])} | h{b["h"]} | r {b["borderRadius"]} | pad {b["padding"]} | {b["fontSize"]}/{b["fontWeight"]} | border {hexall(b["border"])}'
            extra = [f'grad {hexall(b["backgroundImage"])[:140]}' if b.get("backgroundImage") not in (None, "none") else "",
                     f'shadow {hexall(b["boxShadow"])[:260]}' if b.get("boxShadow") not in (None, "none") else "",
                     f'text-shadow {hexall(b["textShadow"])}' if b.get("textShadow") not in (None, "none") else ""]
            key += "".join(" | " + e for e in extra if e)
            buttons[key] += 1; btn_pages[key].add(name)
            lbl = " ".join((b["t"] or "").split())[:30]
            if len(btn_examples[key]) < 4 and lbl: btn_examples[key].add(lbl)
        for x in d.get("inputs", []):
            inputs[f'{x["type"]} | h{x["h"]} | {hexify(x["bg"])} | border {hexall(x["border"])} | r {x["borderRadius"]} | {x["fontSize"]} | shadow {hexall(x["boxShadow"])[:80]}'] += 1
        for s in d.get("surfaces", []):
            key = f'{hexify(s["bg"])} | border {hexall(s["border"])} | r {s["borderRadius"]} | shadow {hexall(s["boxShadow"])[:90]} | pad {s["padding"]}' + (f' | img {hexall(s["bgImg"])[:90]}' if s.get("bgImg") not in (None, "none") else "")
            surfaces[key] += 1; surf_pages[key].add(name)
        for s in d.get("sections", []):
            if s["depth"] <= 1:
                sect_pad[s["pad"]] += 1; sect_bg[hexify(s["bg"])] += 1
            if s.get("maxW") not in (None, "none"): sect_maxw[s["maxW"]] += 1
        nv = d.get("nav")
        if nv: navs[f'h{nv["h"]} | {hexify(nv["bg"])} | pos {nv["pos"]} | border {hexall(nv["border"])} | backdrop {nv.get("backdrop")} | shadow {hexall(nv.get("shadow",""))[:60]}'] += 1
        for k, v in (d.get("vars") or {}).items(): vars_[k][v] += 1
        for f in d.get("fonts", []): fonts[f] += 1
        for ic in d.get("icons", []): icons[f'{ic["w"]}x{ic["h"]} stroke {ic.get("stroke")} sw {ic.get("strokeWidth")} fill {ic.get("fill")}'] += 1
        plist.append((name, d.get("title", "")[:60], d.get("height"), len(d.get("sections", [])), d.get("images"), d.get("svgs"), d.get("url", "")))

    def top(counter, k=15, pages_map=None):
        rows = []
        for v, c in counter.most_common(k):
            extra = f" · on {len(pages_map[v])}/{n} pages" if pages_map is not None else ""
            rows.append(f"- `{v}` ×{c}{extra}")
        return "\n".join(rows) or "- (none)"

    md = [f"# Measured design summary\n\n{n} pages from {', '.join(dirs)}. Counts are element counts across all pages. "
          "Values are computed styles at 1440px. Treat as evidence: confirm each against screenshots before it becomes a rule.\n"]
    md.append("## Fonts\nLoaded font faces (pages using them):\n" + top(fonts, 20))
    md.append("Most used families (element count):\n" + top(T["fontFamily"], 10))
    md.append("## Type by role\nFormat: family | size / line-height | weight | letter-spacing | colour.")
    for role in ["h1", "h2", "h3", "h4", "h5", "body", "text", "link", "button", "label", "small", "table", "code", "quote", "caption"]:
        if roles[role]:
            pm = {k: role_pages[(role, k)] for k in roles[role]}
            md.append(f"### {role}\n" + top(roles[role], 8, pm))
    md.append("## Font sizes (all text elements)\n" + top(T["fontSize"], 20))
    md.append("## Colours\n### Text\n" + top(T["textColor"], 16) + "\n### Backgrounds\n" + top(T["bgColor"], 20) + "\n### Borders\n" + top(T["border"], 16))
    md.append("## Radii\n" + top(T["radius"], 14) + "\n## Box shadows\n" + top(T["boxShadow"], 14) + "\n## Text shadows\n" + top(T["textShadow"], 8)
              + "\n## Gradients and background images\n" + top(T["bgImage"], 16) + "\n## Backdrop filters\n" + top(T["backdrop"], 6))
    md.append("## Buttons (variants)\nFormat: bg | text | height | radius | padding | size/weight | border | gradient | shadow | text-shadow. Example labels in brackets.")
    md.append("\n".join(f"- `{k}` ×{c} · on {len(btn_pages[k])}/{n} pages · [{', '.join(sorted(btn_examples[k]))}]" for k, c in buttons.most_common(20)) or "- (none)")
    md.append("## Inputs\n" + top(inputs, 10))
    md.append("## Surfaces (cards, panels, wells)\n" + top(surfaces, 20, surf_pages))
    md.append("## Layout\n### max-width values\n" + top(sect_maxw, 10) + "\n### Section padding (top-level blocks)\n" + top(sect_pad, 12)
              + "\n### Section backgrounds\n" + top(sect_bg, 10) + "\n### Gaps\n" + top(T["gap"], 12))
    md.append("## Header\n" + top(navs, 6))
    md.append("## Icons (small svg: size, stroke, fill)\n" + top(icons, 10))
    common_vars = sorted(((k, v.most_common(1)[0]) for k, v in vars_.items()), key=lambda x: -x[1][1])[:120]
    md.append("## CSS custom properties (most widespread first, max 120)\n" + "\n".join(f"- `{k}: {v}` (on {c} pages)" for k, (v, c) in common_vars))
    md.append("## Pages\n| page | title | height | blocks | images | svgs |\n|---|---|---|---|---|---|\n" + "\n".join(f"| {p[0]} | {p[1]} | {p[2]} | {p[3]} | {p[4]} | {p[5]} |" for p in plist))
    out.mkdir(parents=True, exist_ok=True)
    (out / "summary.md").write_text("\n\n".join(md) + "\n")
    tokens = {"pages": n, "fonts": fonts.most_common(30), "families": T["fontFamily"].most_common(10),
              "type": {r: roles[r].most_common(8) for r in roles}, "fontSizes": T["fontSize"].most_common(30),
              "textColors": T["textColor"].most_common(20), "bgColors": T["bgColor"].most_common(25), "borders": T["border"].most_common(20),
              "radii": T["radius"].most_common(20), "boxShadows": T["boxShadow"].most_common(20), "textShadows": T["textShadow"].most_common(10),
              "gradients": T["bgImage"].most_common(20), "buttons": buttons.most_common(25), "surfaces": surfaces.most_common(25),
              "maxWidths": sect_maxw.most_common(10), "sectionPadding": sect_pad.most_common(15), "header": navs.most_common(5),
              "vars": {k: v for k, (v, c) in common_vars}}
    (out / "tokens.json").write_text(json.dumps(tokens, indent=1))
    print(f"{n} pages -> {out}/summary.md, {out}/tokens.json")

if __name__ == "__main__":
    main()
