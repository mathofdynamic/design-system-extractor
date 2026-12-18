#!/usr/bin/env python3
"""Image tools for blind judging and for checking fine details.

  chunks <img> <prefix> [--parts auto|N] [--max-h 2000] [--width 1440]
        Split a full-page screenshot into parts at FULL width (never downscaled), each at most --max-h tall
        -> <prefix>_part1.jpg ... With --parts auto (default) a long page simply gets more parts, so reference and
        candidate are always shown at the same scale (downscaling only long pages would make type look smaller).
  match <img> <out> --width W
        Resize to width W (match the reference's scale before comparing, e.g. a dashboard captured on a large screen).
  pair <ref> <cand> <out> [--maxh 2000]
        Side-by-side image (reference left, candidate right) for your own diagnosis. Never give pairs to judges:
        they must not know which side is which (use separate, unlabeled files).
  zoom <img> <x> <y> <w> <h> <out> [--scale 8]
        Crop and enlarge a region (nearest-neighbour) and print a vertical colour profile through its
        left third, middle and right third. Use it on buttons, cards, borders and headings to see gradients,
        inner highlights, text shadows, hairlines and dot textures that computed styles can miss.
  grid <out-prefix> <img> [<img> ...] [--cols 4] [--width 480] [--per 12]
        Contact sheets of many screenshots, 12 per sheet by default -> <out-prefix>_1.jpg, _2.jpg ... (readable size).
  stage <blind-dir> <name>=<img-or-glob> ...
        Copy judge inputs to random file names in one neutral folder (no round numbers, no "ref"/"gen" in paths)
        and append the mapping to _map.jsonl outside that folder (judges must not see it). Example:
        stage blind r3_A_ref=ref/home_part*.jpg r3_A_ref_hero=ref/home.hero.png r3_A_cand=gen/r3/A_part*.jpg
"""
import sys
from PIL import Image

def opt(args, name, default):
    if name in args:
        i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return type(default)(v)
    return default

def chunks(args):
    parts = opt(args, "--parts", "auto"); width = opt(args, "--width", 1440); maxh = opt(args, "--max-h", 2000)
    src, prefix = args
    im = Image.open(src).convert("RGB")
    if im.size[0] != width: im = im.resize((width, round(im.size[1] * width / im.size[0])), Image.LANCZOS)
    h = im.size[1]
    n = max(1, -(-h // maxh)) if parts == "auto" else max(int(parts), -(-h // maxh))
    step = -(-h // n)
    for i in range(n):
        c = im.crop((0, i * step, width, min(h, (i + 1) * step)))
        if c.size[1] >= 2: c.save(f"{prefix}_part{i + 1}.jpg", quality=82)
    print(f"{src}: {h}px -> {n} parts at {width}px")

def match(args):
    width = opt(args, "--width", 1440); src, out = args
    im = Image.open(src).convert("RGB"); im.resize((width, round(im.size[1] * width / im.size[0])), Image.LANCZOS).save(out, quality=85)

def pair(args):
    maxh = opt(args, "--maxh", 2000); a, b, out = args
    A = Image.open(a).convert("RGB"); B = Image.open(b).convert("RGB")
    w = max(A.size[0], B.size[0]); h = max(A.size[1], B.size[1])
    im = Image.new("RGB", (w * 2 + 20, h), "#888"); im.paste(A, (0, 0)); im.paste(B, (w + 20, 0))
    if h > maxh: im = im.resize((round(im.size[0] * maxh / h), maxh))
    im.save(out, quality=82)

def zoom(args):
    scale = opt(args, "--scale", 8); src, x, y, w, h, out = args
    x, y, w, h = int(x), int(y), int(w), int(h)
    im = Image.open(src).convert("RGB"); c = im.crop((x, y, x + w, y + h))
    c.resize((w * scale, h * scale), Image.NEAREST).save(out)
    cols = [w // 6, w // 2, w - w // 6]
    print(f"vertical profile at x+{cols} (hex per row):")
    for yy in range(0, h, max(1, h // 24)):
        print(f"  y+{yy:3d} " + "  ".join("#%02x%02x%02x" % c.getpixel((cx, yy)) for cx in cols))

def grid(args):
    cols = opt(args, "--cols", 4); width = opt(args, "--width", 480); per = opt(args, "--per", 12); out, *imgs = args
    if not imgs: sys.exit("grid: no images matched")
    out = out[:-4] if out.endswith((".jpg", ".png")) else out
    for b, start in enumerate(range(0, len(imgs), per), 1):
        ims = []
        for p in imgs[start:start + per]:
            im = Image.open(p).convert("RGB"); ims.append(im.resize((width, round(im.size[1] * width / im.size[0]))))
        rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
        H = sum(max(i.size[1] for i in r) + 10 for r in rows)
        sheet = Image.new("RGB", (cols * (width + 10), H), "#777"); y = 0
        for r in rows:
            for j, im in enumerate(r): sheet.paste(im, (j * (width + 10), y))
            y += max(i.size[1] for i in r) + 10
        sheet.save(f"{out}_{b}.jpg", quality=80)
        print(f"{out}_{b}.jpg: {len(ims)} images")

def stage(args):
    import glob, json, os, random, shutil, string
    out, *pairs = args
    os.makedirs(out, exist_ok=True)
    nat = lambda f: [int(t) if t.isdigit() else t for t in __import__("re").split(r"(\d+)", f)]
    log = open(os.path.join(os.path.dirname(os.path.abspath(out)), "_blind_map.jsonl"), "a")
    for pair in pairs:
        name, pat = pair.split("=", 1)
        files = sorted(glob.glob(pat), key=nat) or sys.exit(f"stage: nothing matches {pat}")
        tag = "".join(random.choice(string.ascii_lowercase) for _ in range(6))
        new = []
        for i, f in enumerate(files, 1):
            dst = f"{out}/{tag}_{i}{os.path.splitext(f)[1]}"; shutil.copy(f, dst); new.append(dst)
        log.write(json.dumps({"name": name, "files": files, "staged": new}) + "\n")
        print(f"{name}: " + ", ".join(os.path.abspath(x) for x in new))

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in ("chunks", "match", "pair", "zoom", "grid", "stage"): sys.exit(__doc__)
    globals()[sys.argv[1]](sys.argv[2:])
