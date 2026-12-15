#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
umask 077
tmp=$(mktemp -d /tmp/u1-harbor.XXXXXX)
trap 'pg_ctl -D "$tmp/db" -m fast -w stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
export PGPORT=$((49152 + RANDOM % 16000)) PGDATABASE=harbor_check
export HARBOR_TEST_PASSWORD
HARBOR_TEST_PASSWORD=$(openssl rand -hex 20)
echo "$HARBOR_TEST_PASSWORD" >"$tmp/password"
initdb -D "$tmp/db" -U postgres --auth-host=scram-sha-256 --auth-local=trust --pwfile="$tmp/password" --no-locale -E UTF8 >/dev/null
pg_ctl -D "$tmp/db" -o "-p $PGPORT -h 127.0.0.1 -k $tmp -c shared_buffers=16MB -c fsync=off" -l "$tmp/postgres.log" -w start
createdb -h "$tmp" -p "$PGPORT" -U postgres harbor_check
node -r esbuild-register external/harbor/scripts/check.ts
