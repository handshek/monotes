# Monotes verification map

The maintained list of what a person can do in Monotes and how to prove each works. Read this index, then use the matching feature file as the recipe. When a change adds or renames a user-facing path, update its file in the same pull request.

## Baseline

- A server from `start.sh` answers and `doctor.sh` reports `healthy`. Never drive a server this run didn't start.
- Each recipe starts in a fresh profile from `open()` in `scripts/monotes.ts`: empty IndexedDB, welcome dialog dismissed, returning-visitor cookie set, 1440x900, light theme.
- Notes created by a recipe live only in that profile and vanish with it. Signed-in data lives in the private backend, which `stop.sh` deletes.

## Conventions

- Find controls by role and accessible name; the few CSS handles used (`.cm-content`, `.cm-line`, `[data-slot="note-hud"]`) are the ones the app's own specs use.
- Keys are literal: `ggwcw` is typed as five keys in Normal mode; `:prev` means Escape, then `:prev`, then Enter.
- After each step assert the exact resulting text or status, then screenshot the states a reviewer needs.
- Report a path you couldn't reach as unverified, with the command tried and what was missing. Never report one entry point as verified through another.

## Feature file shape

An H1 and one paragraph on what the person sees, then four H2s in order: `Sub-features` (short IDs), `How to get to it (user POV)` (every entry point), `Driving it with Playwright` (preconditions, then each action paired with the helper call and the observable result), and `Gotchas`.

## Features

- [Vim editing](./vim-editing.md): Insert and Normal mode typing, motions, Visual mode, undo, `/` search.
- [Ex commands](./ex-commands.md): `:w`, `:s`, `:prev`, `:sync`, `:agents`, `:changes`.
- [Note chrome](./note-chrome.md): the status line and the hover actions.
- [Command palette](./command-palette.md): Cmd/Ctrl+K search over notes and the open note's actions.
- [Markdown preview](./markdown-preview.md): the read-only rendered view and the ways back.
- [Signed-in sync](./signed-in-sync.md): test sign-in, syncing a note, a second device.
