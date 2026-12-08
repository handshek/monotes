# Verification tour

- Server: http://localhost:3606 (signed-in)
- Commit: 915ccc1
- Result: 17/17 checks passed

| Section | Check | Result |
| --- | --- | --- |
| vim | /new opens an empty note in Insert mode | ok: note JV2sUaqZuT |
| vim | Insert mode types every character | ok |
| vim | Escape enters Normal mode and motions edit (ggwcw) | ok |
| vim | Ex :s/Checked/Verified/ substitutes | ok |
| vim | Ex :w saves and says so | ok |
| chrome | status line shows mode, words, cursor and sync state | ok: Normal 18 words 1:3 Local only Edited just now |
| chrome | status line mutes while typing and returns on Escape | ok |
| chrome | hovering shows the note's actions | ok: Preview Markdown, Open Agent access, Sign in to sync |
| palette | Cmd/Ctrl+K opens the palette with the note's actions | ok |
| palette | Escape closes it and gives the keys back to the note | ok |
| preview | Ex :prev renders the note as Markdown | ok |
| preview | Escape returns to the editor | ok |
| matrix | note at 1440 and 390, light and dark | ok: 4 screenshots |
| video | short recording of typing, Normal mode, preview and the palette | ok |
| signed-in | alice@test.local signs in on the private backend | ok |
| signed-in | Ex :sync uploads a note and the status line says Synced | ok |
| signed-in | a second device signed in as alice lists the note | ok |

## Evidence

- vim-normal-after-w.png
- chrome-hover-actions.png
- palette-preview.png
- preview.png
- note-1440-light.png
- note-1440-dark.png
- note-390-light.png
- note-390-dark.png
- video.webm
- signed-in-synced.png
- signed-in-second-device.png
