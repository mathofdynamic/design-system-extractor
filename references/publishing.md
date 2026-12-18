# Packaging and publishing

## Before publishing
1. Fill `README.md` (from `templates/skill/README.md.tmpl`):
   - examples table with the 3 screenshots in `examples/`
   - the final score and a link to VERIFICATION.md
   - install command
   - adapt table
   - contents
   - "not affiliated" disclaimer
2. Fill `VERIFICATION.md` and `LICENSE` (replace `{{YEAR}}` and `{{OWNER}}`).
3. Run `python3 <S>/scripts/check_skill.py <skill-dir> --forbid "<Brand>,<Product names>,<Slogans>"`. Fix every error.
4. Privacy pass:
   - nothing from `cap-app/`, `auth/` or user screenshots is in the repo
   - no real people's names, emails or account IDs
   - no absolute home paths
   - no API keys
   - no internal hostnames or VPN addresses
5. Keep the repo small. Optimise example JPEGs to ~1440px wide at quality ~75 (< 600 KB each). Never commit full capture sets or reference screenshots of the target site.

## Publish (GitHub CLI)
```bash
cd <skill-dir>
git init -b main && git add -A && git commit -m "Initial release: <name> design direction skill"
gh repo create <owner>/<skill-name> --public --source . --push --description "<one line: X-style design direction skill for AI agents (landing pages + dashboards), any brand>"
gh repo edit <owner>/<skill-name> --add-topic claude-skill --add-topic design-system --add-topic agent-skills
gh repo view <owner>/<skill-name> --json url,visibility      # must say PUBLIC
```
- If the repo name exists already, ask the user before overwriting or pushing to it.
- Commit and push only what the user asked to publish.

## Verify the published artefact
```bash
tmp=$(mktemp -d) && git clone -q https://github.com/<owner>/<skill-name> "$tmp/<skill-name>"
python3 <S>/scripts/check_skill.py "$tmp/<skill-name>" --forbid "<terms>"
cp "$tmp/<skill-name>/assets/template-home.html" "$tmp/t.html" && python3 "$tmp/<skill-name>/scripts/build.py" "$tmp/t.html" && node <S>/scripts/shoot.mjs "$tmp/t.html" --out "$tmp"
```
Look at the screenshot. If the clone renders correctly, the release is good.

## Install locally
`ln -s <skill-dir> ~/.claude/skills/<skill-name>`. A symlink means later fixes apply immediately.
For other users: `git clone https://github.com/<owner>/<skill-name> ~/.claude/skills/<skill-name>`.

## Updating later
When the user asks for a change (for example "buttons have a subtle gradient"):
1. Zoom into the reference to confirm it.
2. Change the foundation CSS, deriving any new shades from the accent.
3. Update the rules and SKILL.md.
4. Render a quick check.
5. Commit with a clear message and push.

Mention in VERIFICATION.md if the change affects fidelity.
