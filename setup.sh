#!/bin/sh
# Mac or Linux: run ./setup.sh to put LEO online (or update it). Uses Cloudflare's free plan only.
set -e
cd "$(dirname "$0")/backend"
command -v node >/dev/null 2>&1 || { echo "LEO needs Node.js first: install the LTS version from https://nodejs.org"; exit 1; }
echo "Getting LEO's tools ready. This takes a minute the first time..."
npm install --no-fund --no-audit --loglevel=error
node scripts/setup.mjs
