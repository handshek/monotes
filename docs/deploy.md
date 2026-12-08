# Deploy Monotes to production

This guide puts Monotes on Vercel with a Convex production deployment and Google sign-in. Other hosts work too; see [Use another host](#use-another-host).

The steps that need your accounts are also a script. Run it from the repository root after `bun install`:

```sh
scripts/deploy-wizard.sh
```

The wizard opens each dashboard, says what to click, and sets the Convex variables for you. You type secrets hidden. The wizard sends them straight to Convex or Vercel and never prints them or writes them to a file. It keeps only public values (the site address, the Convex URL and the Google client ID) in `.env.deploy`, which Git ignores, so a second run can reuse them. It never deploys. You start the deployment in Vercel.

## Know where each variable lives

The Next.js app reads its variables from Vercel. Secrets live on the Convex deployment, except the agent proxy secret, which both sides hold.

| Variable | Where | Value |
| --- | --- | --- |
| `CONVEX_DEPLOY_KEY` | Vercel, Production only | The Convex production deploy key. The build uses it to push `convex/`. |
| `NEXT_PUBLIC_CONVEX_URL` | Vercel, Production | `https://<deployment>.convex.cloud`. Public. `npx convex deploy` also sets it during the build. |
| `MONOTES_SITE_URL` | Vercel, Production | The public address, such as `https://monotes.app`. Social cards, `robots.txt` and the sitemap link to it. When unset on Vercel, the production domain is used. |
| `MONOTES_AGENT_PROXY_SECRET` | Vercel, Production, and Convex production | The same random value of at least 32 characters on both. The agent API route sends it, and the Convex HTTP actions refuse requests without it, so the public `*.convex.site` address can't skip the edge rate limit. Until both have it, the agent API answers 503. Make one with `openssl rand -base64 32`. Never prefix it with `NEXT_PUBLIC_`. |
| `NEXT_PUBLIC_SENTRY_DSN` | Vercel, Production, optional | Turns on error reports from the browser, the Next.js server and the agent API route. Next.js inlines it at build time, so redeploy after setting it. The page's Content-Security-Policy allows the DSN's host automatically. |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | Vercel, optional | Sentry's environment name. Defaults to `production`. |
| `MONOTES_AGENT_API_ORIGIN` | Vercel, optional | The backend origin for the agent API. Set it only when the backend isn't a `*.convex.cloud` deployment, for example a self-hosted Convex. By default the app turns `*.convex.cloud` into `*.convex.site`. |
| `SITE_URL` | Convex production | The site address, such as `https://monotes.app`. Convex Auth sends people back here after Google sign-in. |
| `JWT_PRIVATE_KEY`, `JWKS` | Convex production | A signing key pair for sessions. Replacing it signs every user out. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Convex production | The production Google OAuth client. |

Convex sets `CONVEX_SITE_URL` on every deployment itself. `convex/auth.config.ts` reads it.

## Set up Convex

1. In the [Convex dashboard](https://dashboard.convex.dev), open the Monotes project and switch to **Production**.
2. Open **Settings**, then **General**, and click **Generate Production Deploy Key**. Keep the key for Vercel.
3. Copy the **Deployment URL** from the deployment's settings. It looks like `https://<deployment>.convex.cloud`.
4. Set the variables. With the deploy key in the environment, the CLI acts on that deployment, even if `.env.local` names your development deployment.

	```sh
	export CONVEX_DEPLOY_KEY='prod:...'
	npx convex env set SITE_URL -- https://monotes.app
	npx convex env set AUTH_GOOGLE_ID -- <client id>
	npx convex env set AUTH_GOOGLE_SECRET -- <client secret>
	unset CONVEX_DEPLOY_KEY
	```

	`npx convex env set` prints the value it set, so run these where nobody can read your screen.

5. Generate the signing keys and set them the same way. `tests/collab-e2e/generate-auth-keys.mjs` prints the private key on its first line and `JWKS` on its second. Skip this step if the deployment already has keys, because new keys sign everyone out.

Values passed as arguments show up in your shell history, and in the process list while each command runs. The wizard reads them hidden and hides the CLI output, so they stay out of your history and off the screen. The process list still shows them while each command runs.

## Create the Google OAuth client

Use a separate client for production, so that a change to development settings can't break sign-in.

1. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), choose **Create credentials**, then **OAuth client ID**, then **Web application**.
2. Under **Authorized JavaScript origins**, add the site address, for example `https://monotes.app`.
3. Under **Authorized redirect URIs**, add the deployment URL with `.convex.cloud` changed to `.convex.site`, followed by `/api/auth/callback/google`. For example, `https://happy-otter-123.convex.site/api/auth/callback/google`.
4. Copy the client ID and secret into `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` on Convex.
5. In **Google Auth Platform**, open **Audience** and publish the app. Until you do, only listed test users can sign in. Monotes asks only for the basic profile and email scopes.
6. Under **Branding**, add the app name, a support email and the privacy policy link.

## Deploy on Vercel

1. Import the repository at [vercel.com/new](https://vercel.com/new). Vercel detects Next.js and Bun.
2. Leave **Build Command** alone: `vercel.json` sets it to `scripts/vercel-build.sh`, which runs:

	```sh
	npx convex deploy --cmd 'bun run build'
	```

	The command runs the build with `NEXT_PUBLIC_CONVEX_URL` set to the deployment that `CONVEX_DEPLOY_KEY` names, then pushes `convex/` to that deployment.
3. Add `CONVEX_DEPLOY_KEY`, `NEXT_PUBLIC_CONVEX_URL`, `MONOTES_SITE_URL` and `MONOTES_AGENT_PROXY_SECRET` as Production environment variables, and `NEXT_PUBLIC_SENTRY_DSN` if you use Sentry. Set the proxy secret on Convex too: `npx convex env set MONOTES_AGENT_PROXY_SECRET -- <value>` with the production deploy key exported.
4. Deploy. If you add a custom domain later, update `SITE_URL` on Convex, `MONOTES_SITE_URL` on Vercel and the Google client's origin to match.

## Run the one-time data steps

A deployment that already holds notes from before account note lists and permanent deletion needs two jobs run once after the first deploy that includes them. Both are safe to run again, and a new deployment doesn't need them.

```sh
export CONVEX_DEPLOY_KEY='prod:...'
npx convex run notes:backfillListings
npx convex run deletion:backfillPurgeDates
unset CONVEX_DEPLOY_KEY
```

The first lists each Synced note on its owner's other devices. The second gives notes already in the trash their purge date.

Vercel sends `Strict-Transport-Security: max-age=63072000` on every domain, so the app doesn't set it.

## Rate-limit the agent API at the edge

Each agent key is limited to 120 requests a minute in Convex. Nothing limits a flood from one address, and the pairing endpoint `POST /api/agent/v1/pair` is public by design. Add a Vercel Firewall rule:

1. Open the project, then **Firewall**, then **Configure**, then **New Rule**.
2. Set the condition to **Request Path** starts with `/api/agent/v1/`.
3. Choose **Rate Limit** with a fixed 60-second window, 300 requests, keyed on IP, and the **Too Many Requests** (429) action.
4. Click **Save Rule**, then **Review Changes**, then **Publish**.

The Hobby plan allows one rate limit rule per project. On Pro, add a stricter rule for `/api/agent/v1/pair`, such as 20 requests a minute per IP.

The same agent API is also reachable at `https://<deployment>.convex.site/agent/v1/`, which the Vercel rule doesn't cover. `MONOTES_AGENT_PROXY_SECRET` closes that route: requests there without the secret get 403.

## Set up preview deployments

Each pull request can get a Vercel preview with its own empty Convex backend and test accounts, because Google sign-in can't work on previews. Keep the production deploy key on Vercel's Production environment only, add a **Preview Deploy Key** from the Convex project settings as `CONVEX_DEPLOY_KEY` for Preview, and set the preview defaults listed in [Preview deployments](preview-deployments.md). Without a preview key, preview builds fail, because Convex refuses to deploy production from a preview build.

## Use another host

Any host that runs Node.js works. In its build step, set `CONVEX_DEPLOY_KEY` and run `npx convex deploy --cmd 'bun run build'`. Start the app with `bun run start`. Set `NEXT_PUBLIC_CONVEX_URL` at build time. Add a `Strict-Transport-Security` header at the host or proxy, and add the edge rate limit with the host's own tool, such as Cloudflare rate limiting rules. Convex documents Netlify as well.

## Check the launch

Run these checks on the production address after each deploy that touches sign-in, sync or agents. The wizard asks most of them in its last stage and lists any failures.

- [ ] `curl -sI https://<site>/` shows `strict-transport-security`, and `content-security-policy` with `frame-ancestors 'none'`.
- [ ] Signed out, a new note keeps its text after a reload.
- [ ] **Continue with Google** returns you to Monotes, signed in.
- [ ] After **Sync to cloud** on one device, the note opens with the same text on a second device signed in to the same account.
- [ ] An edit on one device shows on the other after it opens or reloads the note.
- [ ] **Agent access** with Claude Code shows **connected** after you paste the setup message, and a line the agent appends appears highlighted under its name.
- [ ] **Changes** restores the text from before the agent's edit.
- [ ] The same pairing and edit work with Codex.
- [ ] After **Remove access** on `/agent-access`, the agent's next request is refused.
- [ ] `curl -s -o /dev/null -w '%{http_code}' https://<deployment>.convex.site/agent/v1/me` prints 403.
- [ ] Quick repeated requests to `/api/agent/v1/pair` from one address get 429 once they pass the Firewall limit.
