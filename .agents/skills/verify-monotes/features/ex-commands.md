# Ex commands

From Normal mode, `:` opens Vim's command line. Besides Vim's own commands (`:s`, `:w`), Monotes adds one per note action, so every action has a keyboard path that doesn't depend on where the chrome puts its icons.

## Sub-features

- `ex-write` `:w` saves now and shows a **Saved** toast.
- `ex-substitute` `:s/old/new/` replaces on the current line and keeps focus in the note.
- `ex-preview` `:prev` (or `:preview`) opens the Markdown preview.
- `ex-sync` `:sync` runs the sync action: the **Sign in to sync** dialog when signed out, the **Sync note to cloud** dialog when signed in.
- `ex-agents` `:agents` opens the **Agent access** dialog.
- `ex-changes` `:changes` shows changes on a connected note; on any other note a toast says `Changes are kept for connected notes. Connect this note from Agent access.`

## How to get to it (user POV)

- In a note, press Escape, type `:` and the command, press Enter.
- The same actions have Cmd/Ctrl+Alt shortcuts (`P` preview, `S` sync, `A` agents, `Y` changes), the hover icons, and palette rows.

## Driving it with Playwright

Preconditions: a fresh profile, a note open with some text (`openNew` then `insert`).

- **Write.** `await ex(page, "w")`. `toast(page, "Saved")` is visible.
- **Substitute.** `await ex(page, "s/beta/BETA/")`. The current line reads with `BETA`; `editor(page)` is still focused.
- **Preview.** `await ex(page, "prev")`. `preview(page)` is visible and `viewStatus(page)` reads `Preview`.
- **Sync, signed out.** `await ex(page, "sync")`. `page.getByRole("dialog", { name: "Sign in to sync", exact: true })` is visible.
- **Agents.** `await ex(page, "agents")`. `page.getByRole("dialog", { name: "Agent access", exact: true })` is visible.
- **Changes.** `await ex(page, "changes")`. The toast above is visible.
- **Proof.** Screenshot the dialog or toast each command opens; for `:s`, assert the line's exact text.

## Gotchas

- Close a dialog with Escape only after it has focus (`await expect(dialog.locator(":focus")).toHaveCount(1)`); earlier, the key still goes to Vim.
- `:sync` signed in opens a confirmation; click **Sync to cloud** in it (see [Signed-in sync](./signed-in-sync.md)).
- No Ex commands on a 390 touch profile.
