# Preview deployments

Every push to a pull request's branch gets a Vercel preview with its own Convex backend. Open it from the Vercel check or the Vercel bot's comment on the pull request. Previews sit behind Vercel's login, so only members of the Vercel team can open them.

## What a preview has

- The pull request's frontend, built by Vercel.
- A Convex preview deployment named after the branch, with the branch's functions and schema. It starts empty and keeps its data across pushes to the same branch. Convex deletes it 5 days after creation on the free plan (14 days on paid plans). The next push makes a new one.
- Password sign-in with test accounts, because Google sign-in can't work here. Each preview has its own `.convex.site` callback host, and Google accepts only the redirect URIs listed in advance. The sign-in page offers `alice@test.local` and `bob@test.local`, and takes any other email. Every account uses the password `test-password-1234` and is created on first use.

## How it's set up

The build command stays `bunx convex deploy --cmd 'bun run build'`. Convex reads which kind of key `CONVEX_DEPLOY_KEY` holds: a production key deploys production, and a preview key creates or updates the preview deployment for the branch Vercel is building.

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

- The free Convex plan allows 40 deployments per team, and each open branch that Vercel builds holds one until it expires. With many open pull requests, older previews may need deleting in the Convex dashboard before new ones build.
- The agent API needs `MONOTES_AGENT_PROXY_SECRET` on both sides once that check lands. Set a preview-only value in Vercel's Preview environment and in the Convex preview defaults, or leave it unset and the agent API answers 503 on previews.
