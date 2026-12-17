#!/usr/bin/env bash
# Runs the web app's Playwright tests inside the official Playwright image, so screenshots
# render with the same browser build and fonts as CI. Extra arguments go to `playwright test`
# (e.g. --update-snapshots). Set BASE_URL to test an already-running server.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT/apps/web/node_modules/@playwright/test/package.json').version")"
exec docker run --rm --network host --ipc host \
  -u "$(id -u):$(id -g)" -e HOME=/tmp -e BASE_URL -e CI -e MAILPIT_URL -e MOCK_GATEWAY_URL -e E2E_DATABASE_URL -e ROUTY_INTERNAL_TOKEN \
  -e ROUTY_E2E_TESTS -e ROUTY_ALLOW_PRIVATE_UPSTREAMS \
  -v "$ROOT:$ROOT" -w "$ROOT/apps/web" \
  "mcr.microsoft.com/playwright:v${VERSION}-noble" \
  npx playwright test "$@"
