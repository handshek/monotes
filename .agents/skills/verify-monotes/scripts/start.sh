#!/usr/bin/env bash
# Start a Monotes dev server for verification, in the background, and wait until it answers.
#
#   start.sh [--port N] [--signed-in]
#
# Without --port it takes the first free port from 3600. Plain mode runs `next dev` in this checkout against its
# .env.local, copying the main checkout's .env.local in first when this worktree has none. --signed-in runs a copy
# of the checkout with the test-only password sign-in overlay against a private, throwaway local Convex backend
# whose state lives under the run directory, so neither the owner's Convex login, their cloud deployment, nor the
# backend of scripts/dev-signed-in.sh is touched.
#
# State for the run (PIDs, logs, the signed-in copy) lives in $TMPDIR/verify-monotes/<port>. Stop it with stop.sh.
set -euo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
RUNS="${TMPDIR:-/tmp}"; RUNS="${RUNS%/}/verify-monotes"
PORT=""
MODE="plain"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    --signed-in) MODE="signed-in"; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
if [[ -z "$PORT" ]]; then
  PORT=3600
  while port_busy "$PORT" || [[ -d "$RUNS/$PORT" ]]; do PORT=$((PORT + 1)); done
fi
if port_busy "$PORT"; then echo "Port $PORT is already in use; pick another with --port." >&2; exit 1; fi
if [[ -d "$RUNS/$PORT" ]]; then echo "$RUNS/$PORT exists from an earlier run; run stop.sh --port $PORT first." >&2; exit 1; fi

# next dev allows one server per directory; plain mode runs in this checkout.
if [[ "$MODE" == "plain" ]]; then
  for dir in "$RUNS"/*/; do
    [[ -f "$dir/root" && -f "$dir/mode" ]] || continue
    if [[ "$(cat "$dir/root")" == "$ROOT" && "$(cat "$dir/mode")" == "plain" ]]; then
      echo "A plain verification server already runs from this checkout: $(basename "$dir"). Reuse it or stop it." >&2
      exit 1
    fi
  done
fi

RUN="$RUNS/$PORT"
mkdir -p "$RUN"
printf '%s\n' "$ROOT" >"$RUN/root"
printf '%s\n' "$MODE" >"$RUN/mode"
printf '%s\n' "$PORT" >"$RUN/port"

fail() {
  echo "$1" >&2
  echo "Logs are in $RUN. Run $(dirname "$0")/stop.sh --port $PORT to clean up." >&2
  exit 1
}

# Waits until the URL answers with a status matching the pattern (default 2xx or 3xx).
wait_for() {
  local url="$1" tries="${2:-180}" want="${3:-^[23]}"
  until [[ "$(curl -s -o /dev/null -w '%{http_code}' "$url")" =~ $want ]]; do
    tries=$((tries - 1))
    (( tries > 0 )) || return 1
    sleep 1
  done
}

if [[ "$MODE" == "plain" ]]; then
  APP="$ROOT"
  if [[ ! -f "$ROOT/.env.local" ]]; then
    MAIN="$(git -C "$ROOT" worktree list --porcelain | sed -n 's/^worktree //p' | head -1)"
    if [[ -n "$MAIN" && "$MAIN" != "$ROOT" && -f "$MAIN/.env.local" ]]; then
      cp "$MAIN/.env.local" "$ROOT/.env.local"
      echo "Copied .env.local from the main checkout (gitignored; never print or commit it)."
    else
      fail "No .env.local here or in the main checkout; the app needs NEXT_PUBLIC_CONVEX_URL."
    fi
  fi
  grep -q '^NEXT_PUBLIC_CONVEX_URL=' "$ROOT/.env.local" || fail ".env.local has no NEXT_PUBLIC_CONVEX_URL."
else
  APP="$RUN/app"
  # The Convex CLI keeps its credentials, deployment state and backend process under $HOME; a private HOME keeps
  # all of it inside this run. The backend binary is linked from the shared cache, so nothing is downloaded.
  CHOME="$RUN/home"
  mkdir -p "$APP" "$CHOME/.cache/convex-test-443"
  [[ -d "$HOME/.cache/convex-test-443/binaries" ]] && ln -s "$HOME/.cache/convex-test-443/binaries" "$CHOME/.cache/convex-test-443/binaries"
  echo "Copying the checkout to $APP"
  rsync -a \
    --exclude /node_modules --exclude /.next --exclude '/.env*' --exclude /.git --exclude /.audit \
    --exclude /docs --exclude /test-results --exclude /playwright-report --exclude '*.tsbuildinfo' \
    "$ROOT/" "$APP/"
  # APFS clone when available; a plain copy otherwise.
  cp -cR "$ROOT/node_modules" "$APP/node_modules" 2>/dev/null || cp -R "$ROOT/node_modules" "$APP/node_modules"
  cp -R "$ROOT/tests/collab-e2e/overlay/." "$APP/"
  cd "$APP"
  convex() {
    HOME="$CHOME" CONVEX_PROVISION_HOST="https://api.convex.dev:443" CONVEX_AGENT_MODE=anonymous \
      node_modules/.bin/convex "$@"
  }
  echo "Starting a private local Convex backend"
  convex dev --once --typecheck disable >"$RUN/convex-setup.log" 2>&1 || fail "convex dev --once failed; see $RUN/convex-setup.log."
  convex dev --typecheck disable >"$RUN/convex.log" 2>&1 &
  echo $! >"$RUN/convex.pid"
  CONVEX_URL="$(sed -n 's/^NEXT_PUBLIC_CONVEX_URL=//p' .env.local)"
  [[ -n "$CONVEX_URL" ]] || fail "The Convex CLI wrote no NEXT_PUBLIC_CONVEX_URL."
  printf '%s\n' "$CONVEX_URL" >"$RUN/convex-url"
  wait_for "$CONVEX_URL/version" 120 || fail "The local backend at $CONVEX_URL never answered."
  # The CLI starts the backend detached; record it by the port it listens on, so stop.sh kills it by PID.
  lsof -nP -t -iTCP:"${CONVEX_URL##*:}" -sTCP:LISTEN | head -1 >"$RUN/backend.pid"
  SITE_URL="$(node -e 'const u = new URL(process.argv[1]); u.port = String(Number(u.port) + 1); console.log(u.origin)' "$CONVEX_URL")"

  # Set a deployment variable without logging its value.
  set_env() {
    local name="$1" value="$2" output
    if ! output="$(convex env set "$name" -- "$value" 2>&1)"; then
      printf '%s\n' "$output" | grep -vF -- "$value" | sed -E 's/( to ).*/\1[value hidden]/' >&2 || true
      fail "Couldn't set $name on the private backend."
    fi
  }
  KEYS="$(node tests/collab-e2e/generate-auth-keys.mjs)"
  set_env JWT_PRIVATE_KEY "$(printf '%s\n' "$KEYS" | sed -n 1p)"
  set_env JWKS "$(printf '%s\n' "$KEYS" | sed -n 2p)"
  unset KEYS
  set_env SITE_URL "http://localhost:$PORT"
  PROXY_SECRET="$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))')"
  set_env MONOTES_AGENT_PROXY_SECRET "$PROXY_SECRET"
  printf 'MONOTES_AGENT_API_ORIGIN=%s\nMONOTES_AGENT_PROXY_SECRET=%s\n' "$SITE_URL" "$PROXY_SECRET" >>.env.local
  unset PROXY_SECRET
  # Without a key the agent API refuses with 403, which proves the HTTP actions are deployed.
  wait_for "$SITE_URL/agent/v1/me" 120 "^[1-5]" || fail "The backend's HTTP actions at $SITE_URL never answered."
fi

cd "$APP"
echo "Starting next dev on port $PORT"
nohup node_modules/.bin/next dev --turbopack --port "$PORT" >"$RUN/next.log" 2>&1 &
echo $! >"$RUN/next.pid"
# The first request compiles the route; give it time.
wait_for "http://localhost:$PORT/new" 180 || fail "next dev never answered on port $PORT; see $RUN/next.log."

cat <<EOF

  Monotes ($MODE) is up: http://localhost:$PORT
  next dev PID $(cat "$RUN/next.pid"), log $RUN/next.log
EOF
if [[ "$MODE" == "signed-in" ]]; then
  echo "  Private Convex backend: $(cat "$RUN/convex-url") (backend PID $(cat "$RUN/backend.pid"))"
  echo "  Sign in at /signin as alice@test.local or bob@test.local (password test-password-1234)."
  echo "  This is a copy of the checkout made just now: restart to pick up later edits."
fi
echo "  Stop with: $(dirname "$0")/stop.sh --port $PORT"
