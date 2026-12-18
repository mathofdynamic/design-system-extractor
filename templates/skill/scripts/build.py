#!/usr/bin/env python3
"""Inline this skill's CSS/JS/SVG assets into a page built from one of its templates.

usage:  python3 <skill-dir>/scripts/build.py <your-page.html> [out.html]

Markers the templates use (keep them untouched while editing the page):
  /* >>> PASTE assets/<file>.css HERE (whole file, unchanged) <<< */   inside a <style> tag
  /* >>> PASTE assets/<file>.js HERE <<< */                             inside a <script> tag
  <!-- INLINE:assets/<file>.svg -->                                     anywhere in the body (signature artwork)
With no out path the page is rewritten in place.
"""
import pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MARK = re.compile(r"/\*\s*>>> PASTE (assets/[\w./-]+) HERE[^*]*<<<\s*\*/|<!--\s*INLINE:(assets/[\w./-]+)\s*-->")

def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    src = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else src
    html = src.read_text(encoding="utf-8"); n = 0
    def sub(m):
        nonlocal n
        f = ROOT / (m.group(1) or m.group(2))
        if not f.exists(): sys.exit(f"missing asset: {f}")
        n += 1
        return f.read_text(encoding="utf-8").replace("</script", "<\\/script") if f.suffix == ".js" else f.read_text(encoding="utf-8")
    html = MARK.sub(sub, html)
    if n == 0: sys.exit("No placeholders found. Start from one of the assets/template-*.html files.")
    out.write_text(html, encoding="utf-8")
    print(f"inlined {n} asset(s) -> {out}")

if __name__ == "__main__":
    main()
