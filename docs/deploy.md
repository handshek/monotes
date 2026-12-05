# Deploy Monotes to production

This guide puts Monotes on Vercel with a Convex production deployment and Google sign-in. Other hosts work too; see [Use another host](#use-another-host).

The steps that need your accounts are also a script. Run it from the repository root after `bun install`:

```sh
scripts/deploy-wizard.sh
```

The wizard opens each dashboard, says what to click, and sets the Convex variables for you. You type secrets hidden. The wizard sends them straight to Convex or Vercel and never prints them or writes them to a file. It keeps only public values (the site address, the Convex URL and the Google client ID) in `.env.deploy`, which Git ignores, so a second run can reuse them. It never deploys. You start the deployment in Vercel.

## Know where each variable lives

The Next.js app reads two variables from Vercel. Everything secret lives on the Convex deployment.

| Variable | Where | Value |
| --- | --- | --- |
| `CONVEX_DEPLOY_KEY` | Vercel, Production only | The Convex production deploy key. The build uses it to push `convex/`. |
| `NEXT_PUBLIC_CONVEX_URL` | Vercel, Production | `https://<deployment>.convex.cloud`. Public. `npx convex deploy` also sets it during the build. |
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
2. Set **Build Command** to:

	```sh
	npx convex deploy --cmd 'bun run build'
	```

	The command runs the build with `NEXT_PUBLIC_CONVEX_URL` set to the deployment that `CONVEX_DEPLOY_KEY` names, then pushes `convex/` to that deployment.
3. Add `CONVEX_DEPLOY_KEY` and `NEXT_PUBLIC_CONVEX_URL` as Production environment variables.
4. Deploy. If you add a custom domain later, update `SITE_URL` on Convex and the Google client's origin to match.

Vercel sends `Strict-Transport-Security: max-age=63072000` on every domain, so the app doesn't set it.

## Rate-limit the agent API at the edge

Each agent key is limited to 120 requests a minute in Convex. Nothing limits a flood from one address, and the pairing endpoint `POST /api/agent/v1/pair` is public by design. Add a Vercel Firewall rule:

1. Open the project, then **Firewall**, then **Configure**, then **New Rule**.
2. Set the condition to **Request Path** starts with `/api/agent/v1/`.
3. Choose **Rate Limit** with a fixed 60-second window, 300 requests, keyed on IP, and the **Too Many Requests** (429) action.
4. Click **Save Rule**, then **Review Changes**, then **Publish**.

The Hobby plan allows one rate limit rule per project. On Pro, add a stricter rule for `/api/agent/v1/pair`, such as 20 requests a minute per IP.

The same agent API is also reachable at `https://<deployment>.convex.site/agent/v1/`, which the Vercel rule doesn't cover. Until the HTTP actions require a secret that only the Vercel proxy sends, a client can go around the edge limit that way.

## Know what preview deployments can't do

With only a production deploy key, Vercel preview builds fail, because `npx convex deploy` refuses to run in a Vercel build without a key. You have two choices:

- Turn off preview deployments for the project, and try branches locally with `bun run dev:signed-in`.
- Generate a **Preview Deploy Key** in the Convex project settings and add it to Vercel for the Preview environment. Each branch then gets its own empty Convex deployment. Set default environment variables for preview deployments in the Convex project settings.

Google sign-in doesn't work on previews either way. Each preview has its own Vercel address and its own `.convex.site` host, while `SITE_URL` holds one address and Google accepts only the redirect URIs you list. Use previews for signed-out checks.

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
- [ ] Quick repeated requests to `/api/agent/v1/pair` from one address get 429 once they pass the Firewall limit.
