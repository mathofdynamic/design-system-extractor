# From captures to a design spec

The goal of this phase is `analysis/design-rules.md`: a spec precise enough that someone who never saw the site could rebuild its look, written in general terms so it applies to any brand.

## 1. Evidence → rule
`analyze.py` gives frequencies. A value becomes a rule only when it is **frequent across pages** (`on N/M pages`), **visible** (confirmed in a screenshot), and **consistent** (the same role always looks the same).

One-off values come from campaign art, embeds or third-party widgets. Ignore them, or file them under "signature art" if they define the brand's look.

## 2. Look at pixels, not only styles
Computed styles miss a lot. For every component, zoom in with:

`python3 <S>/scripts/judge_prep.py zoom cap/<page>.hero.png <x> <y> <w> <h> notes/zoom-<name>.png --scale 8`
(below the fold: capture with `--png` and zoom into `cap/<page>.full.png`)

Read the image and the printed colour profile. Check each item:
- **Buttons:** flat or gradient? An inner light line at the top? A darker bottom edge? A text-shadow under the label? A focus ring? (The Cloudflare run first shipped flat buttons and missed exactly this.)
- **Cards and panels:** hairline colour, corner radius, shadow layers, inner highlight, noise or dot texture, glow, masks that fade a pattern at the edges.
- **Headings:** weight and tracking at large sizes, optical size, a subtle glow or gradient fill on text.
- **Dividers:** solid, dashed or dotted? What dash length? Full-bleed or inside a frame? Are there corner nodes where lines cross?
- **Backgrounds:** dot or grid fields, gradients, vignettes, and where they stop.
- **Icons:** line or filled, stroke width, size, corner style, and whether they sit in a tile.
- **Imagery:** product UI, illustration, photography or 3D? How is it framed?

## 3. Spec structure (`analysis/design-rules.md`)
1. **One-paragraph essence:** the five things that make the site recognisable.
2. **Tokens:** background(s), text colours (primary, secondary, muted), hairline colours, the accent and its derived shades, category colours, radii, shadows, spacing unit, container width(s), breakpoints.
3. **Typography:**
   - families and their roles (display, text, mono)
   - a scale table: role → size / line-height / weight / letter-spacing / colour
   - casing rules
   - how headlines wrap: line length in characters, balanced or not
4. **Layout:** the frame (container width, rails, gutters), the grid system, section vertical rhythm (padding values), how sections are separated, alignment rules (centred heads vs left-aligned cells).
5. **Components:** one block each, with exact values and the zoom file you checked. At minimum:
   - header (height, sticky, blur, border, nav item style, CTA style)
   - buttons (every variant and state)
   - links
   - tags/chips
   - cards/cells
   - feature blocks, stats, logo walls, testimonials, pricing plans, tables, tabs, accordions/FAQ
   - forms (inputs, selects, checkbox, submit)
   - code blocks
   - CTA panels
   - footer
6. **Signature motifs:** the decorative system (patterns, textures, glows, artwork style) and how to generate it in CSS/SVG without copying the site's files.
7. **Page anatomy per template:** the section sequence of each captured template, as roles (hero → proof → features → …). These become the skill's page recipes.
8. **Voice:** headline length, sentence style, CTA wording patterns, use of numbers. Describe patterns, never collect slogans.
9. **Motion:** hover/transition durations, scroll reveals, marquee/ticker speed. Keep this short.
10. **Responsive:** what changes at 390px: nav, grid columns, type scale, padding.
11. **Dashboard** (if captured):
    - shell (sidebar width, topbar height, theme)
    - density (row heights)
    - cards, tables, toolbars, filters, charts (colours, gridlines)
    - status colours, badges, empty states, modals, settings layout
    - the action colour vs the logo colour

## 4. Fonts
- Identify each family from `summary.md` → Fonts (loaded faces) and `@font-face` names. If it is free (Google Fonts, Fontshare, open source), use it directly.
- If it is proprietary, never ship it. Shortlist 3–4 open fonts with similar shapes: x-height, width, terminals, the shape of "a g R".
- Run a **blind font A/B**:
  1. Render each candidate with `templates/font-ab.html` (`shoot.mjs "file:///…/font-ab.html?d=<display>&t=<text>&w=<weight>&ls=<tracking>&h=<reference H1 text>&bg=…&fg=…"`).
  2. Show 2 judges each candidate next to the reference hero.
  3. Ask them to rank the candidates by closeness for display and for body text.
- Use the winners. Record the choice and the reason in VERIFICATION.md.
- Load fonts from a public CDN (Google Fonts or Fontshare) so generated pages work anywhere.

## 5. Generalise as you write
Write "the accent panel", not "the orange panel". Write "a product UI cell", not "the Workers dashboard". Wherever the reference's content shows through (products, slogans, industry imagery), write the rule about its **role**.

Example: "a signature visual that explains the product: Cloudflare uses a dotted globe because it is a network company. A clinic would use a calm photo or a simple diagram of the visit."
