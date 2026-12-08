# Vim editing

A note is edited with Vim keys on a keyboard. A new, empty note opens in Insert mode, where every key types; Escape gives Normal mode with motions, operators, Visual mode, undo and `/` search. On a touch screen Vim is off and typing is ordinary.

## Sub-features

- `vim-insert` types every character, including symbols, in Insert mode.
- `vim-normal` runs motions and operators (`gg`, `0`, `w`, `dw`, `cw`, `dd`).
- `vim-visual` selects with `v` and deletes with `d`; the status line says `Visual`.
- `vim-undo` undoes with `u`.
- `vim-search` searches with `/` from the command line at the bottom of the note column.

## How to get to it (user POV)

- Open `/new` (or **New note** in the sidebar, or `+` in the navbar) and type.
- Open any note from the sidebar's **Notes** list and press `i`, `a`, `A` or `o`.

## Driving it with Playwright

Preconditions: a fresh `open()` profile at 1440.

- **Open.** `await openNew(page)`. The URL becomes `/<id>`, the editor is focused, and `vimMode(page)` reads `Insert`.
- **Insert.** `await insert(page, "alpha beta gamma")`. `editor(page)` has exactly that text.
- **Normal.** `await normal(page, "gg0dw")`. `vimMode(page)` reads `Normal`; the text is `beta gamma`.
- **Visual.** `await page.keyboard.type("v")`. `vimMode(page)` reads `Visual`; `ed` deletes to the end of the word.
- **Undo.** `await page.keyboard.type("uu")`. The text is back to `alpha beta gamma`.
- **Search.** `await page.keyboard.type("/gamma")`, then Enter. `.cm-vim-panel` shows during typing; after Enter the cursor sits on `gamma` and `x` deletes its first letter.
- **Proof.** `shoot(page, dir, "vim")` after the last step, showing the text and `Normal` in the status line.

## Gotchas

- Enter on a list line continues the list (`- [ ] ` after a task). Type the next line without the marker.
- Typing an Ex command in Insert mode types its letters: always Escape first (`ex()` does).
- At 390 the profile is a touch phone: `vimMode` is absent and `insert()` just types. Use `editor(page).fill()` there.
- The status line mutes while typing; that's expected, not a hidden status.
