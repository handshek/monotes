# Signed-in sync

A signed-in person can sync a note to their account, and it follows them to another device. Verification uses test password accounts on a private local backend, never Google sign-in or a deployed backend.

## Sub-features

- `signin-test` `/signin` offers **Sign in as alice@test.local** and **Sign in as bob@test.local**, and a **Test email** field with **Test sign in** for any other address. All share the password `test-password-1234`; accounts are created on first use.
- `sync-note` `:sync`, then **Sync to cloud** in the `Sync note to cloud` dialog, turns `Local only` into `Synced` with a **Note synced to cloud** toast.
- `sync-second-device` a second, empty profile signed in as the same account lists the note under **Your Notes** and can open it.
- `signout` **Sign out** in the sidebar footer returns to the signed-out state.

## How to get to it (user POV)

- **Sign in** in the sidebar footer, or `/signin`.
- With a note open: `:sync`, Cmd/Ctrl+Alt+S, the sync icon, or the palette's sync row.

## Driving it with Playwright

Preconditions: a server from `start.sh --signed-in`, with `doctor.sh` reporting the private backend and the overlay. `serverMode(url)` returns `signed-in`.

- **Sign in.** `await signIn(page)` (alice) or `await signIn(page, "carol@test.local")`. The URL is `/` and a **Sign out** button is attached.
- **Sync.** `openNew`, `insert`, `await ex(page, "sync")`, click **Sync to cloud** in the dialog. `syncStatus(page)` reads `Synced` within 30 seconds.
- **Second device.** A new `open(url)`, `signIn` as the same account. `page.getByRole("region", { name: "Your Notes", exact: true })` has a link with the note's first words.
- **Proof.** Screenshot both devices. The second profile's IndexedDB started empty, so the note in its list came from the backend: that is the side effect.
- The tour's `signed-in` section runs all of this: `bun $S/tour.ts --only signed-in`.

## Gotchas

- Plain mode has no password sign-in; the real sign-in page offers only Google. Start with `--signed-in`.
- The signed-in server runs a copy of the checkout taken at start; restart after source edits.
- Accounts and notes persist until `stop.sh`, so reuse an email only when you mean the same account; a fresh address gives a fresh account.
- Vercel previews offer the same test accounts but sit behind Vercel's login and share one Convex preview deployment across branches; a local run is the default.
