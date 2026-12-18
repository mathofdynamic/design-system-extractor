# Blueprint of the generated skill

## Layout
```
<skill-name>/
  SKILL.md                   mode router, brand brief, workflow, recipes, adapt/never-change, imagery, restraint, rules, checklist
  README.md                  what it is, 3 example screenshots, score, install, adapt table, disclaimer
  VERIFICATION.md            the evidence (rounds, controls, examples, gaps)
  LICENSE
  assets/
    <prefix>.css             marketing foundation (tokens + components)       e.g. cf.css
    <prefix>.js              optional runtime (decorations, tabs, tickers)
    template-home.html       homepage anatomy, placeholder copy, ROLE comments, PASTE markers, BRAND block
    dash.css / dash.js       dashboard foundation (if dashboards are in scope)
    template-dashboard.html  app shell + overview/list
    template-settings.html   settings / modal patterns
    *.svg                    signature artwork you generated (never the site's files)
  references/
    design-rules.md          the measured spec ("the reference's colour" = the brand accent)
    sections.md              every section pattern: role, when to use, snippet with neutral copy
    dashboard.md             dashboard rules, recipes, snippets
  scripts/build.py           inlines assets into a page (copy from templates/skill/scripts/build.py)
  examples/                  the 3 generalisation pages (.html + .jpg)
```
A skill is read by other agents: keep `SKILL.md` under ~150 lines of rules and push detail into `references/`. Every file SKILL.md mentions must exist (`check_skill.py` verifies this).

## Principles (these decide whether the skill is good)
1. **Direction, not clone.** The skill must make *any* brand look like it was designed by the reference's team. Write every rule about structure and style. All copy in templates and snippets belongs to an invented, neutral brand ("Acme", a work-management or generic SaaS product). It must not be the reference's product.
2. **One brand variable.** Hard-code exactly one brand colour, the accent, and derive everything else from it with `color-mix(in oklab, var(--accent) N%, white|black)`: tints, glows, hover and active states, button gradients, focus rings, chart colours. Changing one line in the BRAND block then re-skins the whole page correctly. The Cloudflare run's version: `--cf-accent` plus derived `--cf-accent-2`, `-dark`, `--cf-glow`, `--cf-tint`.
3. **Foundation, not instructions.** Agents follow CSS far more reliably than prose. Encode every measured value in the foundation CSS as classes and tokens. The prose then tells agents which class to use and which rules not to break.
4. **Templates carry the anatomy.** `template-home.html` is a full, correct page. Its section *structure* comes from the reference, because that rhythm is part of the direction. Its *content* belongs to an invented brand in an unrelated domain, and every ROLE comment says when to drop or swap the section. Every section carries `<!-- ROLE: what this section does; when to drop it -->`, and agents rewrite the copy. Never nest an HTML comment inside another one: it ends the outer comment and leaks text onto the page.
5. **Markers, not copy-paste.** Templates contain `/* >>> PASTE assets/x.css HERE (whole file, unchanged) <<< */` inside `<style>`, `/* >>> PASTE assets/x.js HERE <<< */` inside `<script>`, and `<!-- INLINE:assets/art.svg -->` for artwork. `scripts/build.py` replaces them. This prevents agents from "improving" the CSS while copying it.
6. **Mode router first.** If dashboards are in scope, Step 0 decides Marketing vs Dashboard, and each mode has its own stylesheet. Never mix the two.
7. **Brand brief second.** The agent writes down the brand, accent, domain, audience/voice and IA before building, and states the choices it made.
8. **Recipes by role.** Page recipes are sequences of roles (promise → proof → how it works → pricing → CTA), so an agent can build a page type the reference never had.
9. **Say what never changes.** List the invariants that make the style recognisable (frame, grid, type, colour discipline, motifs). Also list what changes per brand.
10. **Restraint section.** Write down what the reference avoids. Agents add gradients, shadows, emoji and extra colours by default, and banning them explicitly does more for fidelity than any extra component.
11. **Imagery per domain.** Explain the role of the reference's visuals, and say what to use for other domains: photos for local businesses, the product's own UI for software, diagrams for processes.
12. **Self-check.** End SKILL.md with a checklist that ends "screenshot at 1440 and 390, fix anything that breaks a rule".

## Signature artwork
If the look depends on multi-hue art (mesh gradients, colourful illustrations), its palette must also follow the brand. Derive 2–4 art colours from the accent with hue shifts:
`--art-1: oklch(from var(--accent) l c calc(h + 40));`
Add `color-mix` fallbacks for older browsers. Keep the reference's *shape language* (soft waves, diagonal bands, blur), never its exact colours.

If the look depends on artwork (globes, isometric illustrations, gradients, 3D), recreate its *style* with your own SVG/CSS:
- generate it with a script (for example d3-geo + an open world atlas for a dotted globe),
- colour it with `currentColor` or the accent variable,
- ship it in `assets/` and reference it via `<!-- INLINE:... -->`.

Never download or embed the site's images, logos, videos or icon files.

## Dashboards
- Use the same principles: a shell (sidebar, topbar, content width), density tokens, and components (cards, tables, toolbars, badges, charts, modals, settings rows).
- Keep the action colour separate from the logo colour, and say when the brand colour can be the action colour (it must stay readable on the theme).
- Templates use an invented product with generic entities (projects, members, invoices), never the reference's product areas.

## Writing style for the skill
Short imperative rules with numbers, e.g. "H2 48px/1.0, weight 450, −0.025em". Avoid adjectives like "clean" or "modern" without a value behind them. Put tables where they help (type scale, component variants).
