#!/usr/bin/env bash
# Applies this branch's pending Prisma migrations to the prod database.
#
#   scripts/migrate-prod.sh [check-script]
#
# Run it from a checkout of the branch that holds the migration, in a
# terminal of your own (it asks for the connection string without echoing
# it; the string never reaches the shell history or a file). It refuses the
# nonprod string from .env, shows `prisma migrate status` and applies
# nothing until you type "deploy". A check script, if given, runs with
# "before" ahead of the status and "after" once the deploy is done (for the
# recipes migration: scripts/check-recipes-migration.cjs). The steps around
# it (creating and deleting the connection string) are in CLAUDE.md.
set -euo pipefail
cd "$(dirname "$0")/.."

check=${1:-}
if [[ -n $check && ! -f $check ]]; then
  echo "No check script at $check." >&2
  exit 1
fi
if [[ -n $(git status --porcelain -- prisma) ]]; then
  echo "prisma/ has uncommitted changes; commit or stash them first." >&2
  exit 1
fi

read -rsp 'prod connection string: ' url
echo
if [[ -z $url ]]; then
  echo 'Nothing entered.' >&2
  exit 1
fi
# The nonprod strings in .env, either variable, quotes and CR stripped. A
# missing line is no match, not a silent exit.
env_value() {
  { grep -m1 -E "^(export +)?$1=" .env || true; } | cut -d= -f2- |
    tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}
if [[ -f .env ]]; then
  for name in DATABASE_URL DIRECT_URL; do
    local_url=$(env_value "$name")
    if [[ -n $local_url && $url == "$local_url" ]]; then
      echo "That is .env's $name (nonprod). Nothing applied." >&2
      exit 1
    fi
  done
  unset local_url
else
  echo 'No .env here, so the nonprod check is skipped.'
fi
# Set variables win over .env for Prisma (checked 2026-11-14).
export DATABASE_URL=$url DIRECT_URL=$url
unset url

echo "Branch $(git rev-parse --abbrev-ref HEAD) at $(git rev-parse --short HEAD)"
if [[ -n $check ]]; then
  echo '== check before'
  node -- "$check" before
fi

echo '== migrate status'
# Exits 1 while a migration is pending, and when it cannot connect.
yarn -s prisma migrate status || true

echo
echo 'Both databases report the same host: type deploy only if the pending'
echo 'migrations above are the ones this branch adds.'
read -rp 'Type deploy to apply: ' answer
if [[ $answer != deploy ]]; then
  echo 'Nothing applied.'
  exit 0
fi

yarn -s prisma migrate deploy
yarn -s prisma migrate status
if [[ -n $check ]]; then
  echo '== check after'
  node -- "$check" after
fi
echo 'Done. Delete the connection string in the Prisma console.'
