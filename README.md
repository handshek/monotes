# Monotes

Monotes is a minimal Markdown notes app for desktop and mobile. Notes save automatically in your browser, and you can create, edit, and search local notes without signing in.

## Write and find notes

- Create a note from the sidebar and start writing in the Markdown editor.
- Open **Search Notes** or press **Cmd+K** on macOS or **Ctrl+K** on Windows and Linux. Search opens over the current note and matches local note content without regard to case.
- Use **Up**, **Down**, and **Enter** to open a search result. Press **Esc** to close search.
- Adjust the theme, font size, line numbers, tab size, and Vim keybindings in **Settings**.
- On mobile, open the navigation drawer to create, search, or switch notes.

Vim mode is enabled by default on devices without touch input. Press `i` to start typing, or disable Vim mode in **Settings > Editor**. Touch devices use ordinary text input.

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Open or close note search | Cmd+K | Ctrl+K |
| Save the current note while editing | Cmd+S | Ctrl+S |
| Toggle the sidebar | Cmd+B | Ctrl+B |
| Preview the current note, or go back to editing | Cmd+Option+P | Ctrl+Alt+P |
| Show the current note's changes | Cmd+Option+Y | Ctrl+Alt+Y |
| Open Agent access for the current note | Cmd+Option+A | Ctrl+Alt+A |
| Sync the current note, or stop syncing it | Cmd+Option+S | Ctrl+Alt+S |

In Vim mode, `:w` also saves the current note, and `:preview`, `:changes`, `:agents` and `:sync` do what the last four shortcuts do. Note search (Cmd/Ctrl+K) lists the same four actions under **This note**, after the notes.

A note has two pieces of chrome. Its **actions** (Preview, Changes, Agent access and the sync action) are icon buttons at the top right of the note; each has a tooltip naming its shortcut. Its **status line** sits at the bottom of the window, as wide as the note, and shows the Vim mode, the word count, the cursor position, the sync state and when the note was last edited. Vim's command line and search open in the same place. While you type, the top bar and the action icons fade out and the status line dims; they return when you pause for two seconds, press Esc or Tab, move the pointer or touch the screen. With reduced motion set, they change without a transition.

The **Preview** action shows the note as formatted Markdown: headings, lists, task lists, tables and code blocks. The preview is read-only; press **Esc** or **Back to editing** to go back. It ignores raw HTML, opens only `http`, `https` and `mailto` links, and shows images as links rather than loading them.

## Storage and sync

Notes live in IndexedDB in the current browser. Pending drafts use sessionStorage for recovery when you reload the same tab. Browser storage is specific to the browser profile and site address, so notes at `localhost:3000` are separate from notes at `127.0.0.1:3000`. Clearing site data removes local notes.

You can edit and search local notes without a network connection. After one visit online, Monotes also starts and reloads offline: a service worker keeps the signed-out pages for `/`, `/new` and note addresses, plus the build's static files. Page loads try the network first and use the saved copy only when it fails. The worker never stores pages rendered for a signed-in request, `/api`, sign-in or Convex traffic. It runs in production builds only. When a new version deploys, an open tab shows **Monotes was updated** with a **Reload** button; any reload while online gets the new version. A signed-in account that started offline syncs again after you reload online.

Cloud sync is optional for each note. Sign in with Google, choose the note's **Sync to cloud** action, and confirm **Sync to Cloud** to upload it and enable background sync. Signing in does not upload every local note.

A Synced note follows your account across devices. Once you sign in, a device lists every Synced and connected note in your account, including ones it has never opened, and copies a note's text over when you first open it. Each device uploads your edits in the background, including after you leave the note, reload or reconnect, and brings in newer text when you open the note or while it stays open. If two devices change the same note, your typing stays in the editor and the other text is saved under **Kept text** on that device. Notes don't merge unless they're connected for agents. A note deleted on another device becomes Local only here, and **Sync to Cloud** can bring it back.

To make a Synced note Local only again, choose its **Stop syncing** action and confirm. The note stays on this device, any upload still waiting is dropped, and its cloud copy is erased at once instead of waiting in Trash. Another device that holds the note keeps its copy as Local only, with a notice, the next time it learns the cloud copy is gone: at once if the note is open there, otherwise when it next opens or uploads the note. It never uploads the note back. Stopping needs a connection; offline, nothing changes. A note connected for agents on another device is left alone.

Deleting a note moves it to **Trash**, and the toast that confirms it offers **Undo**. A Local only note waits in this device's Trash with any **Kept text** for it, and its owner sees it there. Deleting a Synced or connected note needs a connection and a current session, and removes it from your account and this device as soon as the server confirms; it waits in the account's Trash, which every signed-in device lists. Trash keeps a note for 30 days, with **Restore** and **Delete forever**. After that its text, edit history and saved versions are erased; only a record that the note was deleted, with no text, stays in the cloud. A restored connected note comes back connected, but agents need access granted again. A device that already holds a copy of a deleted Synced note keeps it as Local only. See [ADR 0003](docs/adr/0003-erase-deleted-notes-after-a-grace-window.md).

To delete your account, open **Settings → Account → Delete my account** and type your email address. Export your notes first if you want a copy. Every device is signed out and your agent keys stop working at once. Within minutes, Monotes erases every note in the account (Trash and deleted-note records included) with its history and saved versions, along with your agent connections, setup codes, sign-in methods and sessions. Signing in again starts a new, empty account. You choose whether this device removes its copies of the account's notes or keeps them as Local only.

Each signed-in account and the signed-out Local user have separate notes on a device. Signing out hides your notes without deleting them. The note's status line shows **Synced** only when the cloud holds its text, and otherwise **Syncing**, **Waiting to upload**, **Sign in to sync**, **Too long to sync** or **Cloud storage full**. Sync across two signed-in devices is covered by the collaboration browser tests against a local backend, not against a deployed one.

## Work on a note with your coding agent

You can let a coding agent you already use, such as Claude Code or Codex, read and edit chosen notes while you keep typing. Monotes doesn't run, sign in to, or message your agent. You keep giving it instructions in its own window, and it reaches Monotes through its own key.

Connecting works with coding agents that can follow written instructions and make web requests from a terminal, such as Codex (desktop or CLI), Claude Code and Cursor. It doesn't work with ordinary chat apps.

1. Sign in, open the note, and choose the note's **Agent access** action.
2. Choose **Allow agents on this note**. This stores that note in your Monotes cloud account and switches it to live editing. If the cloud already has a different copy, Monotes shows both, and the copy you don't choose is kept as a saved version.
3. Pick your agent and whether it **Can read** or **Can edit** this note, then choose **Create setup message**.
4. Copy the message and paste it into your agent. It contains a one-time code that works for 10 minutes. The agent uses the code to save its own private access file in `~/.config/monotes/` and then reads the note. You don't set environment variables, install anything or restart anything. Your agent may ask permission to contact Monotes or save the file.
5. Monotes shows **Code accepted** when the agent has used the code, and **connected** only once the agent has actually read the note.

Connect each agent once. To let it work on another note, open that note's **Agent access** and give it access there; there's no new code. **Copy request** gives you a message for your agent with the note's link, the instructions link and the name of its access file, so a new chat can find its setup. It never contains a code or key.

The access file is plain data. The skill saves it only when Monotes's response has exactly the expected fields for the address the agent used, reads the address and key from it without running it, and sends the key only to that address.

If a setup stalls, use **New code** (it keeps the same agent, and never more access than the agent currently has) or **Cancel**. Either removes any connection that setup made but never used. A connected agent keeps its access until you remove it.

**Set up manually with a key instead**, collapsed under the setup, creates a key you store yourself as `MONOTES_URL` and `MONOTES_AGENT_KEY` environment variables. Keys created this way keep working. Monotes can't show a key again, so an unused key offers **Set up a new connection** instead.

Agents edit with exact replacements or appends based on the version they read. If an edit doesn't touch anything changed since that read, it merges with your typing. If it does, it's refused with a conflict, and the agent reads again. The server can't check typing it hasn't received yet, such as text written offline. When such typing lands in text an agent changed, Monotes flags it and keeps your pre-merge text for comparison. Agents learn about your edits only when they read the note again.

The agent's changes appear in the editor briefly highlighted under its name. **Changes** lists agent edits and saved versions. You can compare any version with the current note and restore it as a new version; Monotes saves the current text first. Text that couldn't be merged automatically, such as typing from an older window, appears under **Kept text** on that device.

Remove an agent's access per note in **Agent access**, or remove an agent entirely on the **Agent access** page at `/agent-access`. Deleting a shared note requires a connection, ends agent access at once, and blocks late writes from bringing it back.

To end agent access but keep the note, select **Stop live editing** in **Agent access**. Every agent loses access at once and later agent edits are refused. The note stays in your cloud account as a Synced note with its current text, and its change history and saved versions are deleted. Typing not yet sent stays in the editor, or under **Kept text** if an agent's change arrived first. Your other devices switch to the ordinary editor the next time they reach the note. Stopping needs a connection. You can connect the note for agents again later. See [ADR 0005](docs/adr/0005-stopping-live-editing-keeps-a-synced-note.md).

Shared notes are stored on Monotes's Convex backend and aren't end-to-end encrypted. A shared note can hold up to 200,000 characters in any script, and each key is limited to 120 requests a minute. An account can have 20 connected agents, 5 setup codes waiting at once and 30 setup codes an hour. Agents list shared notes ten at a time, following a cursor for more. If a note goes over that length, for example after a large paste, its changes wait on the device and the editor says so. Sending resumes by itself once an undo or deletion brings the note back under the limit. A single change too large to ever send, or a run of changes that only fits again past what one request can carry, stops sending. The editor explains which, keeps a copy under **Kept text**, and offers to start again from the shared note. If the server keeps refusing a tab's changes, sending stops and the editor offers **Try again**, also keeping a copy.

Cloud storage is limited per account to 1,000 notes and 10 million characters of note text, counting Synced and connected notes. A note in Trash still counts, because its text is still stored, and stops counting once its text is erased. A Synced note, like a connected one, can hold up to 200,000 characters. When an upload would go over a limit, the note stays on the device and its status line says **Too long to sync** or **Cloud storage full**. The next edit tries again. Connecting a note for agents and agent edits that would grow a full account are refused. Edits that shorten a note always go through, and typing in a connected note or restoring a saved version is never refused.

A connected note keeps its full edit history, saved versions and activity for 30 days. A daily job then removes older edits, keeping the newest saved version from before that point so every later version can still be rebuilt. Older saved versions are thinned to one per day, and removed after a year. A device or agent working from a version older than that point starts again from the current text. Any unsent typing on that device is kept under **Kept text**. An agent saves a version before it edits, but a run of small agent edits within 10 minutes shares one saved version. A deleted note's history and saved versions are erased with its text, 30 days after it's deleted. Receipts for agent edit requests are removed after a day. A retry after that is refused as a conflict rather than applied twice.

The pairing endpoint (`POST /api/agent/v1/pair`) is public by design: the code is the credential. Codes have 160 random bits, last 10 minutes and work once. Request bodies are capped, and issuing codes is limited per account. None of that limits a flood of requests from one address. In production, rate-limit `/api/agent/v1/*`, and especially the pairing endpoint, at the hosting edge, keyed on a client identity the platform sets and clients can't forge. The app doesn't trust forwarded-address headers itself.

The agent API lives at `/api/agent/v1` on the Monotes site. Its route forwards to the Convex deployment's HTTP actions. It derives the backend from `NEXT_PUBLIC_CONVEX_URL` (`*.convex.cloud` becomes `*.convex.site`). Set `MONOTES_AGENT_API_ORIGIN` for other deployments. Set `MONOTES_SITE_URL` to the public address (for example `https://monotes.example`) so social cards, `robots.txt` and the sitemap use absolute links to it; on Vercel the production domain is used when it is unset. Push the Convex functions in `convex/` before using agent access.

The HTTP actions answer only requests from that route, so the public `*.convex.site` address can't be used to skip edge rate limits. The route sends a shared secret in a header the HTTP actions check before any other work, and never forwards a copy sent by a client. Set the same random value of at least 32 characters as `MONOTES_AGENT_PROXY_SECRET` on the app's host (not as a `NEXT_PUBLIC_` variable) and on the Convex deployment (`npx convex env set --prod MONOTES_AGENT_PROXY_SECRET -- <value>`, or the dashboard). `openssl rand -base64 32` makes a suitable value. Until both have it, the agent API answers 503. A request straight to the backend without the secret gets 403, and so does every request through the route while the two values differ. `scripts/collab-e2e.sh` and `bun run dev:signed-in` set it for their local backends.

## Run locally

Install Node.js 20.9 or newer and Bun. Use Bun to install the locked dependencies.

```sh
bun install --frozen-lockfile
```

The app requires a valid Convex deployment URL even when you use notes without signing in. To connect a development deployment and run the backend, use a separate terminal.

```sh
bunx convex dev
```

Follow the CLI prompts to select or create your development deployment. The CLI writes `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` to `.env.local`. Keep that file out of Git.

A deployment that stored notes before note listings existed lists them on other devices only after one backfill. Run it once after pushing the functions; running it again changes nothing. Add `--prod` to run it on the production deployment.

```sh
bunx convex run notes:backfillListings
```

Notes deleted before erasure existed are erased only after one more backfill, which gives each its erasure date 30 days after its deletion. Run it once the same way.

```sh
bunx convex run deletion:backfillPurgeDates
```

For Google sign-in, configure the development deployment with the [Convex Auth setup guide](https://github.com/get-convex/convex-auth/blob/main/docs/pages/setup/manual.mdx) and [Google OAuth guide](https://github.com/get-convex/convex-auth/blob/main/docs/pages/config/oauth/google.mdx). The app's providers and auth routes are already implemented. Set `SITE_URL`, `JWT_PRIVATE_KEY`, `JWKS`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET` in the Convex deployment, not in public client variables. For the default local server, `SITE_URL` is `http://localhost:3000`.

Start the frontend in another terminal.

```sh
bun run dev
```

Open [Monotes locally](http://localhost:3000).

Each pull request also gets a Vercel preview with its own empty backend and test accounts. See [Preview deployments](docs/preview-deployments.md).

To run a production build locally, stop the development server first.

```sh
bun run build
bun run start
```

## Report errors

Error reporting is off unless you set a Sentry DSN. Without one, the build leaves the browser SDK out entirely, the server never loads it and nothing is sent, so development, tests and CI need no setup.

| Variable | When | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SENTRY_DSN` | At build time | Turns on reporting for the browser, the Next.js server and the agent API route. Next.js inlines it into the build, so set it before `bun run build`. |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | At build time, optional | Sentry's environment name. Defaults to `production`. |

Events never carry note text, titles, agent keys, pairing codes or emails. The SDK collects no user, IP, header, cookie, body, query string or local-variable data. Each event is scrubbed again before it leaves: query strings and fragments are cut from URLs, and typing, click and console breadcrumbs are dropped. The browser SDK loads in its own chunk after startup, about 27 KB gzipped.

The page's Content-Security-Policy adds the DSN's origin to `connect-src` automatically. The SDK chunk is loaded by Next.js's own scripts, so the nonce policy with `'strict-dynamic'` needs no `script-src` change.

Convex functions report through Convex's built-in Sentry integration rather than the SDK. Set it up under the deployment's Settings → Integrations in the Convex dashboard; it needs the Convex Pro plan. Create that Sentry project with the Node.js platform.

## Feedback and the agent-setup funnel

The sidebar's **Send feedback** link opens an email prefilled with the app version, the build commit and the browser. It never includes note text or the page address. The address is the `CONTACT_EMAIL` placeholder in `src/config/site.ts`; set it before launch.

To see how many people get an agent working, run the funnel report against a deployment. It reads only tables the app already keeps, so the browser tracks nothing:

```sh
npx convex run funnel:agentSetupFunnel '{"weeks": 8}'          # development deployment
npx convex run --prod funnel:agentSetupFunnel '{"weeks": 8}'   # production
```

`funnel:agentSetupFunnel` is an internal query, so only the Convex CLI or dashboard can run it. It returns one row per UTC week (Monday first, up to 52) plus a `totals` row. Each setup code counts in the week it was created and in every stage it reached:

| Field | Counts setup codes that |
| --- | --- |
| `created` | an owner made |
| `accepted` | an agent redeemed, getting its own connection |
| `firstRead` | led to that connection reading the note |
| `firstEdit` | led to that connection editing the note |
| `usedAfter7Days` | led to that connection being used 7 days or more after it was accepted |
| `returnPending` | were accepted less than 7 days ago and not yet used again, so the last stage can't be judged yet |

## Deploy to production

[Deploy Monotes to production](docs/deploy.md) covers the Convex production deployment, Vercel, every environment variable, the Google OAuth client, edge rate limits and a launch checklist. `scripts/deploy-wizard.sh` walks you through the steps that need your accounts.

## Try signed-in features without Google

```sh
bun run dev:signed-in
```

This starts the dev server at http://localhost:3109 against a private local Convex backend with test-only password sign-in. The sign-in page has one-click buttons for `alice@test.local` and `bob@test.local`, and accepts any other email. Every test account uses the password `test-password-1234`, which is filled in for you, and is created the first time it signs in. Use two accounts, or two browser profiles, to try owner spaces and sync between devices.

The app runs from a copy in `~/.cache/monotes-dev-signed-in` with the overlay from `tests/collab-e2e/overlay`, so your `.env.local`, Convex login and cloud deployment are never touched. Source edits are copied into it every second, so hot reload works as usual. Accounts and cloud notes are kept between runs; `bun run dev:signed-in --fresh` starts over with an empty backend. The script prints the command to read the backend's notes table.

## Verify changes

Install the browser engines, then run the checks with the local Convex configuration available.

```sh
bunx playwright install chromium webkit
bun run lint
bun run lint:sodium
bun run test:unit
bun run test:e2e
bun run typecheck
```

GitHub Actions runs the same checks and the browser suite on every pull request and on each push to `master` (`.github/workflows/ci.yml`). Neither job needs a Convex deployment. The browser job builds against an unused local address, because local notes work without a backend.

Run both CI jobs on Linux in Docker before pushing. Some failures, such as WebKit's download names, only show on Linux.

```sh
scripts/ci-local.sh                                 # both jobs, as CI runs them
scripts/ci-local.sh checks                          # lint, Sodium lint, typecheck and unit tests
scripts/ci-local.sh e2e --repeat-each=3 --retries=0 # browser tests, hunting flaky ones
```

The script uses the Playwright image for the version in `bun.lock`, with the Node and Bun versions from `ci.yml`, and 4 CPUs like GitHub's runners. It tests a copy of the working tree, including uncommitted files, and needs a running Docker (with OrbStack, `orb start`). The browser report is `.audit/ci-local/e2e/html/index.html`.

Unit tests that schedule Convex functions must fake `setTimeout` (`vi.useFakeTimers({ toFake: ["setTimeout"] })`). convex-test runs scheduled work on a real timer, which would fire after the test ends and fail a later one, so `tests/unit/scheduled-functions-guard.ts` fails the test that schedules instead.

`bun run lint:sodium` checks the UI against the Sodium design system's rules: its tokens and type roles only, no raw colours or sizes, square corners and one primary action per group.

`bun run test:unit` runs the collaboration protocol, Convex backend, agent pairing, browser session and agent proxy tests without a deployment. It also runs the skill's connect command against a throwaway local server, to check the saved access file's permissions and that an existing file is never replaced.

Run the collaboration browser tests against a fresh local Convex backend.

```sh
scripts/collab-e2e.sh
```

The script builds a temporary copy of the app with test-only password sign-in and runs `tests/collab-e2e` in desktop Chromium. It doesn't use your `.env.local` or Convex login. See the [verification guide](tests/README.md#collaboration-browser-tests) for details.

The browser suite builds the app and starts a production server on port 3107. Run type checking after the build so Next.js has generated its route types. Each test uses an isolated browser context with empty storage.

The suite covers note creation, editing, reload persistence, offline edits after loading, search shortcuts, search layout, multiple-tab conflicts, and mobile navigation. It runs in desktop Chromium and mobile WebKit. It does not verify authenticated cloud sync.

Repeat every case to check reproducibility.

```sh
bun run test:e2e -- --repeat-each=2
```

The default HTML report is `.audit/overnight/latest/html/index.html`. See the [verification guide](tests/README.md) for custom server URLs, evidence directories, and focused checks.

## Code layout

Monotes uses Next.js 16, React 19, TypeScript, and Tailwind CSS. The interface is built with [Sodium](https://design.how/systems/sodium), a design system of Base UI components installed into the repo; its rules for coding agents are in `.agents/skills/sodium/SKILL.md`. Unlike stock Sodium, every type role is set in Commit Mono, because Vim's motions and block cursor need equal-width characters. Themes imported from tweakcn are translated onto Sodium's colour roles. CodeMirror provides the Markdown editor. Dexie manages IndexedDB, and Convex provides the backend and authentication.

| Path | Contents |
| --- | --- |
| `src/app/` | Routes, layouts, and providers |
| `src/components/sodium/`, `src/lib/sodium/` | Sodium's tokens, styles and components, installed from its registry |
| `src/lib/theme-bridge.ts` | Translates imported themes onto Sodium's colour roles |
| `src/components/notes/` | Editors, sidebar, search dialog, sync controls, and change history |
| `src/components/agents/` | Agent access dialog and key setup |
| `src/lib/collab/` | Live editing session, local queues, tab identity, and agent highlights |
| `src/components/settings/` | Editor and appearance settings |
| `src/hooks/` | Local note persistence and note search |
| `src/lib/` | Local database, draft recovery, and sync functions |
| `convex/` | Backend schema, note and collaboration functions, agent API, and Google authentication |
| `public/agent-skill/` | Instructions agents read to use Monotes |
| `tests/` | Playwright browser checks |
| `tests/unit/` | Vitest protocol, backend, session, and proxy tests |
| `tests/collab-e2e/` | Collaboration browser tests and their test-only sign-in overlay |
