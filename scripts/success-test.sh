#!/usr/bin/env bash
# Runs the trial's success test (scripts/success-test.cjs) against prod:
#
#   scripts/success-test.sh --start 2026-12-09 --tz Europe/Berlin [--weeks 4]
#
# In a terminal of your own: it asks for the connection string without
# echoing it (nothing reaches the shell history or a file) and refuses the
# nonprod strings in .env. Read-only: every query runs in one read-only
# REPEATABLE READ transaction. Create the string in the Prisma
# console first and delete it afterwards, as for scripts/migrate-prod.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
# Also after a failed run, when a live string is likeliest to be forgotten.
trap 'echo "Delete the connection string in the Prisma console."' EXIT

read -rsp 'prod connection string: ' url
echo
if [[ -z $url ]]; then
  echo 'Nothing entered.' >&2
  exit 1
fi
# The nonprod strings in .env, either variable, quotes and CR stripped, as
# scripts/migrate-prod.sh reads them.
env_value() {
  { grep -m1 -E "^(export +)?$1=" .env || true; } | cut -d= -f2- |
    tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}
if [[ -f .env ]]; then
  for name in DATABASE_URL DIRECT_URL; do
    local_url=$(env_value "$name")
    if [[ -n $local_url && $url == "$local_url" ]]; then
      echo "That is .env's $name (nonprod). Nothing run." >&2
      exit 1
    fi
  done
  unset local_url
else
  echo 'No .env here, so the nonprod check is skipped.'
fi
export DATABASE_URL=$url DIRECT_URL=$url
unset url

node scripts/success-test.cjs "$@"
