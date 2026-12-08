#!/usr/bin/env bash
# Stop a verification server started by start.sh, by the PIDs it recorded, and remove its run state.
#
#   stop.sh [--port N]
#
# Without --port it stops this checkout's only run. It also removes the block `next dev` writes into AGENTS.md
# (leaving any edits of your own), and for a signed-in run deletes the app copy and the private Convex backend.
# Evidence under .audit/verify is never touched.
set -euo pipefail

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
  if [[ ${#mine[@]} -eq 0 ]]; then echo "No verification run from this checkout."; exit 0; fi
  if [[ ${#mine[@]} -gt 1 ]]; then echo "Several runs from this checkout (${mine[*]}); pass --port." >&2; exit 2; fi
  PORT="${mine[0]}"
fi
RUN="$RUNS/$PORT"
[[ -d "$RUN" ]] || { echo "No run on port $PORT."; exit 0; }

# A PID and all its descendants, children first.
tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null); do tree "$child"; done
  echo "$1"
}

pids=()
for file in next.pid convex.pid backend.pid; do
  [[ -s "$RUN/$file" ]] || continue
  pid="$(cat "$RUN/$file")"
  kill -0 "$pid" 2>/dev/null || continue
  for p in $(tree "$pid"); do pids+=("$p"); done
done
if [[ ${#pids[@]} -gt 0 ]]; then
  # The backend is also a descendant of convex dev; list each PID once.
  read -r -a pids <<<"$(printf '%s\n' "${pids[@]}" | awk '!seen[$0]++' | tr '\n' ' ')"
  kill "${pids[@]}" 2>/dev/null || true
  for _ in $(seq 1 20); do
    alive=()
    for p in "${pids[@]}"; do kill -0 "$p" 2>/dev/null && alive+=("$p"); done
    [[ ${#alive[@]} -eq 0 ]] && break
    sleep 0.5
  done
  if [[ ${#alive[@]} -gt 0 ]]; then kill -9 "${alive[@]}" 2>/dev/null || true; fi
  echo "Stopped PIDs ${pids[*]}"
fi

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is still taken by a process this run didn't record:" >&2
  lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >&2
fi

# next dev appends these blocks to AGENTS.md on every start; they must never be committed.
if [[ -f "$ROOT/AGENTS.md" ]] && grep -q 'BEGIN:nextjs-agent-' "$ROOT/AGENTS.md"; then
  perl -0pi -e 's/\n*<!-- BEGIN:(nextjs-agent-[a-z-]+) -->.*?<!-- END:\1 -->\n?//gs; s/\n*\z/\n/' "$ROOT/AGENTS.md"
  echo "Removed the next dev block from AGENTS.md"
fi

rm -rf "$RUN"
echo "Removed $RUN"
