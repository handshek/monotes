# Erase a deleted note's cloud content after a 30-day grace window

Deleting a Synced or connected note takes it out of every list and ends agent access at once, but its cloud text, edit history and saved versions stay for 30 days and are then erased by an hourly job. We chose a grace window over erasing at once so that a mistaken delete, often a misclick in a menu, can be undone from a Trash, and so that one person's delete is never the only copy of a plan an agent spent hours on. Thirty days is long enough to notice a mistake and short enough that "deleted" stays an honest word.

Erasing leaves a tombstone: the note's row with no text, its id, owner and timestamps. A connected note's tombstone keeps its collaboration marker, so late agent requests and old tabs are refused instead of bringing it back. An ordinary note's tombstone tells a device that still holds a Synced copy that the note was deleted, so the copy becomes Local only instead of being uploaded back as new. Deleting an account removes tombstones too.

## Considered Options

- **Erase at once.** Simplest, and the strongest privacy claim, but a misclick loses a note for good and no Trash is possible.
- **Erase ordinary notes completely, keep tombstones only for connected notes.** Saves a small row per deleted note, but a device that held a Synced copy could no longer tell a deleted note from a new one without extra rules in the upload path.
- **Keep content until the person empties a Trash.** Never erases anything for people who don't, which turns "delete" into "hide".

## Consequences

- Copy that describes deletion must say the cloud copy is erased after 30 days, not that it is gone immediately.
- "Delete forever" erases at once by moving the erasure date to now; restoring is possible only before the erasure date.
- Erasure runs in batches sized well inside Convex's per-transaction limits, continuing itself until nothing is due, because one connected note can hold thousands of history rows.
- Pairing codes and agent request receipts aren't per-note content and aren't erased with a note; they go with the account or expire on their own.
