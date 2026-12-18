#!/usr/bin/env bash
# Prepare a workspace for one extraction run.
# usage: setup.sh <workspace-dir>
# Creates the folder layout, installs Playwright there, and makes sure a Chromium binary is available.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
W=${1:?usage: setup.sh <workspace-dir>}
mkdir -p "$W"/{discover,cap,cap-app,auth,analysis,ref,gen,judge,examples,notes}
chmod 700 "$W/auth"
cd "$W"
[ -f package.json ] || echo '{ "name": "dse-workspace", "private": true, "type": "module" }' > package.json
if ! node -e "require.resolve('playwright')" 2>/dev/null; then npm i -s playwright >/dev/null; fi
python3 -c "import PIL" 2>/dev/null || python3 -m pip install --user -q pillow 2>/dev/null || python3 -m pip install --user -q --break-system-packages pillow 2>/dev/null || echo "WARNING: install Pillow (python3-pil) for the image tools"
if node "$HERE/lib/check-browser.mjs"; then :; else
  echo "No Chromium found; trying: npx playwright install chromium"
  npx -y playwright install chromium || { echo "Browser download failed (it is blocked in some regions). Install Google Chrome/Chromium and set CHROME_PATH."; exit 1; }
fi
cat > .gitignore <<'G'
auth/
node_modules/
G
echo "workspace ready: $W"
