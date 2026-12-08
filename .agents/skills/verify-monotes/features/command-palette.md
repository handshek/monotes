# Command palette

Cmd+K (Ctrl+K elsewhere) opens one dialog that searches notes by content and lists the open note's actions. It works from the editor in any Vim mode, and Escape returns focus to the note.

## Sub-features

- `palette-open` Cmd/Ctrl+K opens the dialog `Search notes` with its combobox focused, without changing the note or the URL; pressing it again closes it.
- `palette-actions` with a note open, the rows include the note's actions (**Preview Markdown**, **Open Agent access**, the sync action).
- `palette-filter` typing filters notes and actions; the best match is selected (`aria-selected="true"`).
- `palette-run` Enter runs the selected action or opens the selected note; arrow keys move the selection.
- `palette-close` Escape closes it and focuses the editor; the note's text is unchanged.
- `palette-modal` it doesn't open over another modal (Settings, a delete confirmation).

## How to get to it (user POV)

- Cmd/Ctrl+K anywhere in the notes app.
- **Search** in the sidebar (on a phone, open the sidebar with **Toggle sidebar** first).

## Driving it with Playwright

Preconditions: a fresh profile with one note open and typed in.

- **Open.** `const input = await openPalette(page)`. `palette(page)` is visible and `input` is focused.
- **Actions.** `palette(page).getByRole("option", { name: "Preview Markdown" })` is visible.
- **Filter.** `await input.fill("preview")`. That option has `aria-selected="true"`.
- **Run.** `await input.press("Enter")`. `preview(page)` is visible.
- **Close.** Reopen, press Escape. `palette(page)` is hidden and `editor(page)` is focused with its text unchanged.
- **Proof.** `shoot` with the filtered palette open.

## Gotchas

- `ControlOrMeta+k` follows the host: Meta on macOS.
- The palette's search input is a `combobox` named `Search notes`; the home page's search field is a `textbox` with the same name.
- Notes match on content, so a note needs saved text to appear.
