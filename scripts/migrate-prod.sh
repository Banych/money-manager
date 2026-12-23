#!/usr/bin/env bash
# Applies this branch's pending Prisma migrations to the prod database and
# runs their checks, in one command:
#
#   scripts/migrate-prod.sh
#
# Run it from a checkout of the branch that holds the migration, in a
# terminal of your own (it asks for the connection string without echoing
# it; the string never reaches the shell history or a file). It cleans a
# pasted env line (DATABASE_URL="…") down to the string, refuses one that is
# not postgres://, the pooled one and the known nonprod ones (by fingerprint,
# and .env's strings), shows `prisma migrate status` and applies
# nothing until you type "deploy". Each migration this branch adds (new
# against origin/master) that has a check at
# scripts/migration-checks/<migration name>.cjs gets it run with "before"
# ahead of the status and "after" once the deploy is done. The steps around
# it (creating and deleting the connection string) are in docs/databases.md.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -n $(git status --porcelain -- prisma scripts/migration-checks) ]]; then
  echo 'prisma/ or scripts/migration-checks/ has uncommitted changes;' \
    'commit or stash them first.' >&2
  exit 1
fi

# The checks of the migrations this branch adds.
git fetch -q origin master
checks=()
while IFS= read -r dir; do
  name=$(basename "$dir")
  if [[ -f scripts/migration-checks/$name.cjs ]]; then
    checks+=("scripts/migration-checks/$name.cjs")
  else
    echo "Migration $name has no check script; it is applied unchecked."
  fi
done < <(git diff --name-only origin/master...HEAD -- prisma/migrations |
  { grep -E '/migration[.]sql$' || true; } | xargs -r -n1 dirname | sort -u)
if [[ ${#checks[@]} -eq 0 ]]; then
  echo 'This branch adds no migration with a check script.'
fi

run_checks() {
  local check
  for check in "${checks[@]}"; do
    echo "== $check $1"
    node -- "$check" "$1"
  done
}

read -rsp 'prod connection string: ' pasted
echo
# Cleans what copying adds (a DATABASE_URL= prefix, quotes) and refuses a
# string that is not postgres://, the pooled one and a known nonprod one
# (by fingerprint, so also where there is no .env). Through stdin: never on a
# command line.
if ! url=$(printf '%s' "$pasted" | node scripts/check-connection-string.cjs); then
  echo 'Nothing applied.' >&2
  exit 1
fi
unset pasted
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
  echo "No .env here: only the known nonprod fingerprints were checked."
fi
# Set variables win over .env for Prisma (checked 2026-11-14).
export DATABASE_URL=$url DIRECT_URL=$url
unset url

echo "Branch $(git rev-parse --abbrev-ref HEAD) at $(git rev-parse --short HEAD)"
run_checks before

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
run_checks after
echo 'Done. Delete the connection string in the Prisma console.'
