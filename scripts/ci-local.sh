#!/usr/bin/env bash
# Run the CI workflow's jobs on Linux in Docker, to check a branch before pushing it.
#
#   scripts/ci-local.sh              both jobs, as CI runs them
#   scripts/ci-local.sh checks       lint, Sodium lint, typecheck and unit tests
#   scripts/ci-local.sh e2e [args]   browser tests; extra arguments go to Playwright,
#                                    e.g. --repeat-each=3 --retries=0
#
# Each job runs in a fresh container on a copy of the working tree: committed,
# changed and untracked files, without ignored ones. The image is the Playwright
# image for the version in bun.lock, with the Node and Bun versions ci.yml names.
# Browser test reports land in .audit/ci-local/e2e. Containers get 4 CPUs, like
# GitHub's runners; set CI_LOCAL_CPUS to change that. Set CI_LOCAL_PLATFORM=linux/amd64
# to match the runners' x86 processors too; it runs emulated, so slower.
set -euo pipefail

cd "$(dirname "$0")/.."

usage() {
  sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//' >&2
}

job=${1:-all}
[ $# -gt 0 ] && shift
case $job in
  all | checks) [ $# -eq 0 ] || { usage; exit 2; } ;;
  e2e) ;;
  *) usage; exit 2 ;;
esac

if ! command -v docker >/dev/null; then
  echo "Docker isn't installed." >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker isn't running. With OrbStack, run: orb start" >&2
  exit 1
fi

workflow=.github/workflows/ci.yml
playwright=$(sed -n 's/.*"@playwright\/test@\([0-9.]*\)".*/\1/p' bun.lock | head -1)
node=$(sed -n 's/.*node-version: *\([0-9][0-9]*\).*/\1/p' "$workflow" | head -1)
bun=$(sed -n 's/.*bun-version: *\([0-9.]*[0-9]\).*/\1/p' "$workflow" | head -1)
if [ -z "$playwright" ] || [ -z "$node" ] || [ -z "$bun" ]; then
  echo "Couldn't read the Playwright, Node or Bun version from bun.lock and $workflow." >&2
  exit 1
fi

platform=()
tag="monotes-ci:pw$playwright-node$node-bun$bun"
if [ -n "${CI_LOCAL_PLATFORM:-}" ]; then
  platform=(--platform "$CI_LOCAL_PLATFORM")
  tag="$tag-${CI_LOCAL_PLATFORM//\//-}"
fi

if ! docker image inspect "$tag" >/dev/null 2>&1; then
  echo "Building $tag"
  docker build ${platform[@]+"${platform[@]}"} -t "$tag" - <<EOF
FROM node:$node-bookworm-slim AS node
FROM oven/bun:$bun AS bun
FROM mcr.microsoft.com/playwright:v$playwright-noble
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx && node --version && bun --version
EOF
fi

# The working tree as a tar stream, like a fresh checkout plus local changes.
tree() {
  git ls-files -z --cached --others --exclude-standard |
    while IFS= read -r -d '' file; do
      [ -e "$file" ] || [ -L "$file" ] && printf '%s\0' "$file"
    done |
    COPYFILE_DISABLE=1 tar -c --null -T - -f -
}

out=$PWD/.audit/ci-local
mkdir -p "$out"

# Runs one job's steps in a fresh container. Extra arguments reach the steps as "$@".
run() {
  local steps=$1
  shift
  tree | docker run --rm -i --init --ipc=host --cpus "${CI_LOCAL_CPUS:-4}" ${platform[@]+"${platform[@]}"} \
    -e CI=true \
    -v monotes-ci-bun-cache:/root/.bun/install/cache \
    -v "$out:/out" \
    "$tag" bash -euo pipefail -c "
      mkdir /work && cd /work && tar -x --no-same-owner --warning=no-unknown-keyword
      bun install --frozen-lockfile
      $steps" bash "$@"
}

checks() {
  run '
    bun run lint
    bun run lint:sodium
    bun run typecheck
    bun run test:unit'
}

e2e() {
  rm -rf "$out/e2e"
  # The image holds the browsers CI installs with `playwright install`.
  run '
    export NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 MONOTES_EVIDENCE_DIR=/out/e2e
    bun run test:e2e -- --retries=1 "$@"' "$@"
}

results=()
failed=0
for name in checks e2e; do
  [ "$job" = all ] || [ "$job" = "$name" ] || continue
  echo "== $name"
  if "$name" "$@"; then
    results+=("$name: passed")
  else
    results+=("$name: failed")
    failed=1
  fi
done

echo
printf '%s\n' "${results[@]}"
[ "$job" = checks ] || echo "Browser test report: .audit/ci-local/e2e/html/index.html"
exit "$failed"
