# Note chrome

The note's chrome is a status line along the bottom of the note column and a row of action icons at the note's top right. Both go quiet while someone types and come back on a two-second pause, Escape, or a pointer move. The design was settled with the owner; verify it, don't restyle it.

## Sub-features

- `hud-content` the status line shows the Vim mode (or `Preview`), pending keys, word count (or `N selected`), `line:col`, sync state, and `Edited …`.
- `hud-mute` while typing it carries `data-muted="true"` and stays readable; it returns after a pause, Escape or a pointer move.
- `hud-a11y` sync state and Vim mode are `status` roles named `Sync status` (or `Connection status` on a connected note) and `Vim mode` (or `View`); the line has no buttons.
- `actions-hover` the toolbar `Note actions` shows **Preview Markdown** (or **Back to editing**), **Open Agent access**, the sync action (**Sign in to sync**, **Sync to cloud** or **Stop syncing**), and **Show changes** on a connected note.
- `actions-tooltip` hovering an icon shows a tooltip with its name and shortcut.
- `chrome-phone` at 390 the status line fits the screen, has no Vim mode, and the icons are 44px tap targets.

## How to get to it (user POV)

- Open any note; the status line is always at the bottom.
- Move the pointer over the note's top right, or Escape then Shift+Tab from the note, to reach the icons.

## Driving it with Playwright

Preconditions: a fresh profile, a note open with text, in Normal mode.

- **Read the line.** `await hud(page).innerText()`. Contains `Normal`, `N words`, `line:col`, `Local only` and `Edited just now`. `syncStatus(page)` reads `Local only` signed out.
- **Mute.** Type `Go` then some text. `hud(page)` has `data-muted="true"`; after Escape it doesn't.
- **Hover.** `const names = await hoverActions(page)`. The names include `Preview Markdown` and `Open Agent access`; the icons' opacity is 1.
- **Tooltip.** `await actions(page).getByRole("button", { name: "Open Agent access" }).hover()`. `[data-slot="tooltip-content"]` contains the name.
- **Phone.** `open(url, { width: 390 })`, open a note, `editor(page).fill(...)`. `vimMode(page)` has count 0 and `document.documentElement.scrollWidth` is at most 390.
- **Proof.** `shoot` with the pointer over the icons, and `shootMatrix` for 1440/390 light/dark.

## Gotchas

- The icons fade to opacity 0 while typing; a screenshot right after typing shows no icons. Hover first.
- The `line:col` and `Edited` parts hide when the column is under 36rem wide.
- A Saved toast can cover the right end of the status line for a few seconds after `:w`.
