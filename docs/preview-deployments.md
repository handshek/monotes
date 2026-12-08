# Preview deployments

Every push to a pull request's branch gets a Vercel preview, backed by one Convex preview deployment that all previews share. Open it from the Vercel check or the Vercel bot's comment on the pull request. Previews sit behind Vercel's login, so only members of the Vercel team can open them.

## What a preview has

- The pull request's frontend, built by Vercel.
- The shared Convex preview deployment, `shared-preview`, with the functions and schema of whichever branch built last. Previews share its data, so a preview can break when another branch changes the schema; push the branch again to put its own functions back. Convex deletes it 5 days after creation on the free plan (14 days on paid plans), and the next preview build makes a new one.
- Password sign-in with test accounts, because Google sign-in can't work here. Each preview has its own `.convex.site` callback host, and Google accepts only the redirect URIs listed in advance. The sign-in page offers `alice@test.local` and `bob@test.local`, and takes any other email. Every account uses the password `test-password-1234` and is created on first use.

## How it's set up

`vercel.json` sets the build command to `scripts/vercel-build.sh`, which overrides the command in Vercel's dashboard. In Production it runs `bunx convex deploy --cmd 'bun run build'` with the production key. In Preview it adds `--preview-create shared-preview`, so the preview key updates the one shared deployment instead of creating one per branch.

| Where | Variable | Environments | Value |
| --- | --- | --- | --- |
| Vercel | `CONVEX_DEPLOY_KEY` | Production | The production deploy key |
| Vercel | `CONVEX_DEPLOY_KEY` | Preview | A Preview Deploy Key, from the Convex project's settings |
| Vercel | `NEXT_PUBLIC_MONOTES_PREVIEW_SIGNIN` | Preview | `true` |
| Convex, default variables for preview deployments | `MONOTES_PREVIEW_SIGNIN` | Preview | `true` |
| Convex, default variables for preview deployments | `JWT_PRIVATE_KEY`, `JWKS` | Preview | A key pair used only by previews, from `node tests/collab-e2e/generate-auth-keys.mjs` |
| Convex, default variables for preview deployments | `SITE_URL` | Preview | Any https address; password sign-in doesn't redirect |

Set the Convex defaults with `npx convex@latest env default set --type preview NAME value`, run from the repo, or in the dashboard under Project Settings. A preview deployment copies them when Convex creates it, so a change reaches only previews created afterwards.

## Keep test sign-in off production

Password sign-in needs both flags, and production has neither:

- `convex/lib/authProviders.ts` adds the password provider only when the deployment's `MONOTES_PREVIEW_SIGNIN` is exactly `true`. Never set it on the production deployment. Without it, the production backend refuses password sign-in even if someone calls the API directly.
- The sign-in page shows the test accounts only when the build had `NEXT_PUBLIC_MONOTES_PREVIEW_SIGNIN=true`, which Vercel sets for Preview builds only.

## Limits

- The free Convex plan allows 40 deployments per team, counting every project's production and dev deployments. One deployment per branch used them all up in December 2026, and preview builds failed with `DeploymentQuotaReached`, so all previews now share one.
- The agent API needs `MONOTES_AGENT_PROXY_SECRET` on both sides once that check lands. Set a preview-only value in Vercel's Preview environment and in the Convex preview defaults, or leave it unset and the agent API answers 503 on previews.
