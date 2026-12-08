# Markdown preview

Preview renders the open note as Markdown, read-only: headings, tables, task lists, code, and safe links. Unsafe links, images and scripts are dropped. Its ways back return focus to the editor.

## Sub-features

- `preview-open` `:prev`, Cmd/Ctrl+Alt+P, the **Preview Markdown** icon or palette row open an `article` named `Note preview`; the editor hides and the status line reads `Preview`.
- `preview-render` headings, GFM tables, task checkboxes (`Done`, `To do`), code blocks and links render; links open in a new tab with `rel="noopener noreferrer"`.
- `preview-safe` `javascript:` links, `<img>` and `<script>` don't render or run.
- `preview-close` Escape, Cmd/Ctrl+Alt+P or **Back to editing** return to the focused editor with the text unchanged.

## How to get to it (user POV)

- From Normal mode, `:prev` or `:preview`.
- Cmd/Ctrl+Alt+P from either mode.
- The eye icon (**Preview Markdown**) at the note's top right, or the palette row.

## Driving it with Playwright

Preconditions: a fresh profile, a note with a heading, a task list and a link (`openNew`, then `insert` or `editor(page).fill`).

- **Open.** `await ex(page, "prev")`. `preview(page).getByRole("heading", { level: 1 })` shows the heading; `viewStatus(page)` reads `Preview`.
- **Render.** `preview(page).getByRole("checkbox", { name: "Done" })` is checked; the link's `href`, `target` and `rel` are as above.
- **Close.** `await page.keyboard.press("Escape")`. `preview(page)` is hidden and `editor(page)` is focused.
- **Icon path.** `await actions(page).getByRole("button", { name: "Preview Markdown" }).click()`, then `Back to editing`.
- **Proof.** `shoot` with the preview open; `shootMatrix` if its styling changed.

## Gotchas

- Cmd/Ctrl+S still saves while the preview is open.
- The preview is focusable and takes focus when opened by shortcut; Escape needs that focus.
- On a phone, tap the icon; there's no Vim and no shortcut.
