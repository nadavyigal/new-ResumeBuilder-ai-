#!/usr/bin/env bash
# One command to run before saying "done". Mirrors the build-test job in
# .github/workflows/ci.yml: lint, typecheck, full Jest suite.
#
#   scripts/check.sh           lint + typecheck + jest
#   scripts/check.sh --build   also runs `npm run build` (CLAUDE.md asks for it
#                              before done on anything that ships to Vercel)
#
# The Playwright E2E job is not run here; CI runs it on every PR.
set -euo pipefail

cd "$(dirname "$0")/.."

run_build=0
for arg in "$@"; do
  case "$arg" in
    --build) run_build=1 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [ ! -d node_modules ]; then
  echo "node_modules is missing. Run: npm ci" >&2
  exit 1
fi

step() { printf '\n==> %s\n' "$1"; }
start=$(date +%s)

step "Lint (npm run lint)"
npm run lint

step "Typecheck (npx tsc --noEmit)"
npx tsc --noEmit

step "Unit tests (npx jest --ci)"
npx jest --ci

if [ "$run_build" -eq 1 ]; then
  step "Build (npm run build)"
  npm run build
fi

printf '\ncheck.sh: all steps passed in %ss\n' "$(( $(date +%s) - start ))"
