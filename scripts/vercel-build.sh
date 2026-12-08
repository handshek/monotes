#!/usr/bin/env bash
# Vercel's build command (vercel.json). Production pushes convex/ to the production deployment. Every preview
# shares one Convex preview deployment, "shared-preview", instead of one per branch: the free plan allows 40
# deployments per team, and a busy week of pull requests used them all up.
set -euo pipefail

if [ "${VERCEL_ENV:-}" = "preview" ]; then
  exec bunx convex deploy --preview-create shared-preview --cmd 'bun run build'
fi
exec bunx convex deploy --cmd 'bun run build'
