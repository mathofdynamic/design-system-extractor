#!/usr/bin/env python3
"""Lint a generated design skill before publishing.

usage: python3 check_skill.py <skill-dir> [--forbid "Brand,Distinctive Product,Slogan"] [--warn-terms "Billing,Payments"]
                              [--forbid-colors "#635bff,#0a2540"] [--allow-email a@b.c]

--forbid: distinctive names and slogans (errors in assets). --warn-terms: reference product names that are also
ordinary words (warnings only). --forbid-colors: the reference's signature colours; outside the BRAND default block
they suggest hard-coded reference art instead of colours derived from the accent (warnings).

Errors (exit 1):
  - SKILL.md missing, no frontmatter, name != folder name, description missing or > 1024 chars
  - a path mentioned in SKILL.md / references (assets/..., references/..., scripts/...) does not exist
  - templates: nested HTML comments, unknown PASTE/INLINE markers, or build.py fails on them
  - private data: e-mail addresses, absolute home paths, long hex account ids, tokens/keys
  - --forbid terms (the reference's brand and product names, slogans) inside assets/ (copy that would leak into pages)
Warnings:
  - forbidden terms elsewhere (allowed in "modeled on X" sentences, but keep them rare)
  - SKILL.md longer than 500 lines, single files over 1 MB, README without example images
"""
import re, sys, json, pathlib, subprocess, tempfile, shutil

def opt(args, name, default):
    if name in args:
        i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return v
    return default

def main():
    args = sys.argv[1:]
    forbid = [t.strip() for t in opt(args, "--forbid", "").split(",") if t.strip()]
    soft = [t.strip() for t in opt(args, "--warn-terms", "").split(",") if t.strip()]
    colors = [c.strip().lower() for c in opt(args, "--forbid-colors", "").split(",") if c.strip()]
    allow_email = {e.strip().lower() for e in opt(args, "--allow-email", "").split(",") if e.strip()}
    if not args: sys.exit(__doc__)
    root = pathlib.Path(args[0]).resolve()
    errors, warns = [], []
    sk = root / "SKILL.md"
    if not sk.exists(): sys.exit(f"ERROR: {sk} missing")
    text = sk.read_text()
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if not m: errors.append("SKILL.md has no YAML frontmatter")
    else:
        fm = m.group(1)
        name = re.search(r"^name:\s*(.+)$", fm, re.M); desc = re.search(r"^description:\s*(.+)$", fm, re.M)
        if not name or name.group(1).strip() != root.name: errors.append(f"frontmatter name must equal folder name '{root.name}'")
        if not desc: errors.append("frontmatter description missing")
        elif len(desc.group(1)) > 1024: errors.append(f"description is {len(desc.group(1))} chars (max 1024)")
        elif not re.search(r"\b[Uu]se (when|for|it)\b", desc.group(1)): warns.append("description should say when to use the skill")
    if text.count("\n") > 500: warns.append(f"SKILL.md has {text.count(chr(10))} lines; move detail into references/")

    texts = {p: p.read_text(errors="ignore") for p in root.rglob("*") if p.is_file() and p.suffix in (".md", ".html", ".css", ".js", ".py", ".txt", ".json", ".svg") and ".git" not in p.parts}
    for p in [sk] + sorted(root.glob("references/*.md")):
        for ref in set(re.findall(r"`?((?:assets|references|scripts)/[\w./-]+\.\w+)`?", texts.get(p, ""))):
            if not (root / ref).exists(): errors.append(f"{p.relative_to(root)} mentions missing file {ref}")

    marker_re = re.compile(r"/\*\s*>>> PASTE (assets/[\w./-]+) HERE[^*]*<<<\s*\*/|<!--\s*INLINE:(assets/[\w./-]+)\s*-->")
    for p in sorted(root.glob("assets/*.html")):
        h = texts[p]
        for c in re.findall(r"<!--(.*?)-->", h, re.S):
            if "<!--" in c: errors.append(f"{p.name}: nested HTML comment (breaks the page)")
        for a, b in marker_re.findall(h):
            if not (root / (a or b)).exists(): errors.append(f"{p.name}: marker points to missing {(a or b)}")
        build = root / "scripts/build.py"
        if build.exists() and marker_re.search(h):
            tmp = pathlib.Path(tempfile.mkdtemp()) / p.name; shutil.copy(p, tmp)
            r = subprocess.run([sys.executable, str(build), str(tmp)], capture_output=True, text=True)
            if r.returncode != 0: errors.append(f"build.py failed on {p.name}: {r.stderr.strip()[:200]}")
            elif marker_re.search(tmp.read_text()): errors.append(f"build.py left markers in {p.name}")

    priv = [(r"\b[\w.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b", "e-mail"), (r"/(home|Users)/[\w.-]+/", "home path"), (r"\b[0-9a-f]{32}\b", "32-hex account id"),
            (r"\b(sk|pk|ghp|gho|xox[bp]|AKIA)[-_][A-Za-z0-9]{16,}", "token/key"), (r"\b100\.\d{1,3}\.\d{1,3}\.\d{1,3}\b", "private VPN address")]
    for p, t in texts.items():
        for rx, what in priv:
            for hit in set(re.findall(rx, t)):
                hit = hit if isinstance(hit, str) else hit[0]
                if what == "e-mail" and (hit.lower() in allow_email or re.search(r"@(example\.(com|org)|acme\.\w+|noreply)", hit, re.I) or "@" not in hit): continue
                if what == "e-mail" and re.search(r"\.(png|jpe?g|svg|webp|css|js)$", hit): continue
                errors.append(f"{p.relative_to(root)}: possible {what}: {hit[:40]}")
    for term in forbid:
        rx = re.compile(r"\b" + re.escape(term) + r"\b", re.I)
        for p, t in texts.items():
            n = len(rx.findall(t))
            if not n: continue
            rel = p.relative_to(root)
            if rel.parts[0] == "assets":
                code = re.sub(r"/\*.*?\*/|<!--.*?-->", "", t, flags=re.S); code = re.sub(r"(?m)^\s*//.*$", "", code)
                k = len(rx.findall(code))
                if k: errors.append(f"{rel}: reference term '{term}' ×{k} in asset content (would show up in generated pages)")
                else: warns.append(f"{rel}: '{term}' ×{n} in comments only")
            else: warns.append(f"{rel}: '{term}' ×{n}")
    for term in soft:
        rx = re.compile(r"\b" + re.escape(term) + r"\b", re.I)
        for p, t in texts.items():
            if p.parts and "assets" in p.relative_to(root).parts[:1] and rx.search(t): warns.append(f"{p.relative_to(root)}: '{term}' ×{len(rx.findall(t))} (check it is generic here)")
    for c in colors:
        for p, t in texts.items():
            if p.relative_to(root).parts[0] != "assets": continue
            n = t.lower().count(c)
            if n > 1: warns.append(f"{p.relative_to(root)}: reference colour {c} ×{n}; derive from the accent unless it is the BRAND default")
    for p in root.glob("assets/**/*"):
        if p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".woff", ".woff2", ".ttf", ".otf"):
            warns.append(f"{p.relative_to(root)}: binary asset — make sure it is your own work, not a file from the reference site")
    for p in root.rglob("*"):
        if p.is_file() and ".git" not in p.parts and p.stat().st_size > 1_000_000: warns.append(f"{p.relative_to(root)} is {p.stat().st_size // 1024} KB")
    readme = root / "README.md"
    if not readme.exists(): errors.append("README.md missing")
    elif not re.search(r"!\[[^\]]*\]\([^)]+\.(png|jpe?g|webp)\)", readme.read_text()): warns.append("README has no example images")
    if not (root / "LICENSE").exists(): warns.append("LICENSE missing")
    if not (root / "VERIFICATION.md").exists(): warns.append("VERIFICATION.md missing (publish the evidence)")

    for w in warns: print("warn ", w)
    for e in errors: print("ERROR", e)
    print(f"\n{len(errors)} error(s), {len(warns)} warning(s)")
    sys.exit(1 if errors else 0)

if __name__ == "__main__":
    main()
