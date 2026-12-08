#!/usr/bin/env bash
# Read-only health check for a verification server: is it ours, alive, answering, and in which mode.
#
#   doctor.sh [--port N]
#
# Without --port it checks this checkout's only run. Exits non-zero when the instance isn't worth driving.
set -uo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
RUNS="${TMPDIR:-/tmp}"; RUNS="${RUNS%/}/verify-monotes"
PORT=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) PORT="$2"; shift 2 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$PORT" ]]; then
  mine=()
  for dir in "$RUNS"/*/; do
    [[ -f "$dir/root" && "$(cat "$dir/root")" == "$ROOT" ]] && mine+=("$(basename "$dir")")
  done
  if [[ ${#mine[@]} -eq 0 ]]; then echo "FAIL no verification run from this checkout; run start.sh"; exit 1; fi
  if [[ ${#mine[@]} -gt 1 ]]; then echo "FAIL several runs from this checkout (${mine[*]}); pass --port"; exit 2; fi
  PORT="${mine[0]}"
fi
RUN="$RUNS/$PORT"
ok=1
pass() { echo "ok   $1"; }
bad() { echo "FAIL $1"; ok=0; }

[[ -d "$RUN" ]] || { echo "FAIL no run state at $RUN; this port wasn't started by start.sh"; exit 1; }
MODE="$(cat "$RUN/mode")"
echo "run  port $PORT, mode $MODE, checkout $(cat "$RUN/root")"
[[ "$(cat "$RUN/root")" == "$ROOT" ]] || bad "the run belongs to another checkout"

PID="$(cat "$RUN/next.pid" 2>/dev/null)"
if [[ -n "$PID" ]] && kill -0 "$PID" 2>/dev/null; then pass "next dev PID $PID is alive"; else bad "next dev PID ${PID:-?} is gone"; fi

# The listener is next dev's own child (next-server); check it descends from our PID.
LISTENER="$(lsof -nP -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1)"
owned=0
p="$LISTENER"
while [[ -n "$p" && "$p" != 1 && "$p" != 0 ]]; do
  [[ "$p" == "$PID" ]] && { owned=1; break; }
  p="$(ps -o ppid= -p "$p" 2>/dev/null | tr -d ' ')"
done
if [[ "$owned" == 1 ]]; then pass "port $PORT is held by our process tree (PID $LISTENER)"; else bad "port $PORT is held by ${LISTENER:-nothing}, not by our server"; fi

CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 60 "http://localhost:$PORT/new")"
if [[ "$CODE" == 200 ]]; then pass "GET /new answers 200"; else bad "GET /new answers $CODE"; fi

if [[ "$MODE" == "signed-in" ]]; then
  URL="$(cat "$RUN/convex-url" 2>/dev/null)"
  if curl -s -o /dev/null --max-time 5 "$URL/version"; then pass "private Convex backend answers at $URL"; else bad "private Convex backend at ${URL:-?} is down"; fi
  if grep -q 'Test sign in' "$RUN/app/src/app/(auth)/signin/signin-form.tsx" 2>/dev/null; then pass "test sign-in overlay is in place"; else bad "test sign-in overlay is missing"; fi
else
  if [[ -f "$ROOT/.env.local" ]]; then pass ".env.local is present (not printed)"; else bad ".env.local is missing"; fi
fi

if grep -q 'BEGIN:nextjs-agent-' "$ROOT/AGENTS.md" 2>/dev/null; then
  echo "note AGENTS.md holds the block next dev writes; stop.sh removes it. Never commit it."
fi

[[ "$ok" == 1 ]] && echo "healthy: http://localhost:$PORT" || exit 1
