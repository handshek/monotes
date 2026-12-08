---
name: verify-monotes
description: Start Monotes' dev server and drive it in a real browser the way a person does, to prove a change works. Use when asked to run, start or screenshot the app, to check a UI or editor change in the real app (Vim modes, Ex commands, status line, hover actions, Cmd+K palette, Markdown preview), to capture 1440/390 light/dark screenshots or a video for a PR, or to try signed-in sync with test accounts.
---

# Verify Monotes

Monotes is a web app: a local-first note editor with Vim keys, at `/new` and `/<note id>`. You verify it by running `next dev` on a port of your own and driving Chromium with Playwright. Unit and spec tests are not proof that a change works for a person; a run of the real app is.

Every path below is relative to the checkout root. The scripts are in `.agents/skills/verify-monotes/scripts/`; call that `$S`.

## 1. Launch

```sh
S=.agents/skills/verify-monotes/scripts
$S/start.sh --port 3606             # plain: signed out, local notes only
$S/start.sh --port 3606 --signed-in # with test sign-in and a private Convex backend
```

Use the port your task gives you; without `--port` it takes the first free one from 3600. It returns once `GET /new` answers, printing the URL, the PID and the log path. Run state (PIDs, logs, the signed-in copy) lives in `$TMPDIR/verify-monotes/<port>/`.

- **Plain** runs in this checkout against its `.env.local`. A fresh worktree has none, so start.sh copies the main checkout's (found with `git worktree list`). The file is gitignored and holds deployment settings: never print, edit or commit it. next dev serves one server per directory, so one plain run per checkout.
- **Signed-in** copies the checkout, overlays the test-only password sign-in from `tests/collab-e2e/overlay`, and starts a throwaway anonymous Convex backend with `HOME` pointed inside the run directory. The owner's Convex login, their cloud deployment, the backend of `scripts/dev-signed-in.sh` and other agents' runs are never touched. Accounts are `alice@test.local` and `bob@test.local` (any other email works too), password `test-password-1234`, created on first sign-in. The copy is taken at start: restart after editing source.

Reach for signed-in only when the change touches sign-in, sync, agent access or anything behind an account; it takes about a minute longer.

## 2. Doctor

```sh
$S/doctor.sh            # or --port N when this checkout has several runs
```

Read-only. Passes when the recorded next dev PID is alive, the port is held by that PID's own process tree, `/new` answers 200, and (signed-in) the private backend answers and the overlay is in place. Run it first whenever anything looks off; a `FAIL` on ownership means some other process holds the port, so pick another port rather than driving it.

## 3. Drive

Write a short Playwright script for the change, built on `$S/monotes.ts`, and run it with Bun. Keep it in `.audit/verify/` with an `.mts` extension, so it stays out of git and out of `bun run typecheck`:

```ts
// .audit/verify/my-check.mts
import { expect } from "@playwright/test";
import { open, openNew, insert, normal, ex, hud, vimMode, evidenceDir, shoot } from "../../.agents/skills/verify-monotes/scripts/monotes";

const dir = evidenceDir("my-check");
const { page, finish } = await open("http://localhost:3606", { videoDir: dir });
await openNew(page);                       // empty note, Insert mode
await insert(page, "hello world");
await normal(page, "0dw");                 // Escape, then Normal-mode keys
await expect(page.locator(".cm-line").first()).toHaveText("world");
await ex(page, "w");                       // :w
await shoot(page, dir, "after-save");
await finish("my-check.webm");
```

```sh
bun .audit/verify/my-check.mts
```

`monotes.ts` exports, each documented in the file: `open` (fresh profile at 1440 or 390, light or dark, optional video), `openNew`, `insert`, `normal`, `ex`, `hoverActions`, `openPalette`, `signIn`, `shoot`, `shootMatrix` (one state at 1440/390 x light/dark), `evidenceDir`, and locators for the editor, status line (`hud`, `vimMode`, `syncStatus`, `viewStatus`), `actions`, `palette`, `preview` and `toast`. Its locators are the ones the app's specs use; prefer roles and accessible names for anything new.

To check the whole app at once, or to see every helper in use, run the tour:

```sh
bun $S/tour.ts                                # all sections the server's mode supports
bun $S/tour.ts --only vim,preview,matrix      # vim, chrome, palette, preview, matrix, video, signed-in
```

It prints `ok`/`FAIL` per check, exits 1 on any failure, and writes screenshots, `video.webm` and `report.md` to a new `.audit/verify/<time>-tour/`.

Before driving a feature, read its entry in [`features/README.md`](features/README.md): each file lists the feature's entry points, the exact keys and selectors, and the observable end state that proves it.

## 4. Evidence

Everything goes under `.audit/verify/` (gitignored; cleanup never touches it). A proof:

- drives the user's path: keys, clicks, Ex commands. Setting state through IndexedDB, React internals or test-only endpoints proves nothing about the UI.
- captures the action and the resulting state: assert the exact text or status after each step, and screenshot the moments a reviewer needs to see.
- checks the side effect beside the screen: a saved note survives a reload; a synced note shows up in a second, empty profile signed in as the same account (the tour's `signed-in` section does this).
- looks at its own screenshots before calling a change done. An assertion like `toContainText` can pass on doubled text that a glance catches.

For a pull request with UI changes, include the 1440 and 390 screenshots in light and dark (`shootMatrix`). Upload them to the `pr-assets` branch under a folder named after your branch, and link them with raw.githubusercontent.com URLs.

## 5. Cleanup

```sh
$S/stop.sh              # or --port N
```

It kills exactly the PIDs start.sh recorded and their children (TERM, then KILL after ten seconds), reports anything still on the port, removes the block next dev writes into `AGENTS.md`, and deletes the run directory, including the signed-in copy and its private backend. Run it after every run, failed ones included. Never stop servers with `pkill`, `killall` or by port alone: other agents run their own servers on this machine.

## Gotchas

- **next dev rewrites AGENTS.md.** Every start appends `<!-- BEGIN:nextjs-agent-rules -->` and `nextjs-agent-upgrade` blocks, and the block's text says to commit them. Don't: stop.sh strips them and leaves your own edits. If you commit while a server runs, check `git diff AGENTS.md` first.
- **Enter continues Markdown lists.** After `- [x] done`, Enter inserts `- [ ] `. Type the rest of the line without the marker, or use `editor(page).fill(text)` when exact content matters more than the keystrokes.
- **Insert mode on a new note.** `/new` lands in Insert mode, so Escape goes to Vim first. Dialogs take Escape only once they have focus; wait for focus before pressing it.
- **Phones have no Vim.** At 390 the profile is an iPhone 13 with touch: no Vim mode in the status line, no Ex commands, ordinary typing. Use `fill` or `tap` there.
- **The welcome dialog and landing page.** `open` dismisses the welcome dialog and sets the returning-visitor cookie so `/` lists notes. Pass `returning: false` to see the landing page.
- **Dev indicator.** `open` hides next dev's floating "N" button, which covers the sidebar footer. It isn't part of the app.
- **Dev versus production.** Offline start and the service worker work only in a production build: use `bunx playwright test tests/offline-start.spec.ts` for those, not this skill.
