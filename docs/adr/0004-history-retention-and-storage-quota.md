# Connected-note history is kept for 30 days, and each account has a storage quota

Before launch, nothing bounded what an account stored in the cloud. Every agent edit saved a full copy of the note, and a connected note kept every update and checkpoint forever. Monotes now bounds storage in two ways. A retention policy bounds history, and a per-account quota bounds the notes themselves. `convex/lib/retention.ts` and `convex/lib/usage.ts` hold the numbers.

## Retention

- A run of agent edits on a note shares one "before agent edit" checkpoint. A new one is saved when the last is 10 minutes old, or when the note has moved on by 500 updates or had a tenth of its text (at least 1,000 characters) inserted or deleted.
- Everything from the last 30 days is kept. A daily cron then removes older updates up to the compaction point, which is the newest base checkpoint older than 30 days. The compaction point is always kept, so every later version can still be rebuilt. Older checkpoints are thinned to one of each kind per UTC day and removed after a year. Older activity entries are removed.
- Stored updates therefore always form one contiguous run that ends at the current version. A request based on an earlier version is answered as too old: `invalid_base` from `stepsSince`, `too_far_behind` from `pushUpdates`, `409 base_too_old` for agents. The browser already handles each of these by keeping unsent typing under Kept text and reloading the current text.

## Quota

An account may hold 1,000 Synced and connected notes, with 10 million characters of note text between them. A row per account counts both, updated by every write that changes stored text. An account from before the quota is counted the first time a write would grow it, from the notes it stores then; until then, writes leave the count alone.

- **Notes and characters, not bytes.** The per-note limit is already counted in characters, and characters are what a person can see and shorten.
- **Deleted notes count until they're erased.** A note in Trash still stores its text, so it counts. Counting only live notes would let repeated create-and-delete store unbounded text, held for 30 days each. Erasing a deleted note ([ADR 0003](0003-erase-deleted-notes-after-a-grace-window.md)) gives back its note and characters; the tombstone it leaves holds no text and doesn't count. **Sync to cloud** reusing an erased note counts it as a new note.
- **History doesn't count.** Retention bounds it, and a person couldn't tell from their notes why they ran out of space.
- **Refused writes.** Uploads, connecting a note and agent edits are refused when they would grow a full account. Typing into a connected note and restoring a saved version are never refused, so the character limit is soft for connected notes.

## Considered Options

- **Keep every checkpoint and compact only updates.** Simpler, but agent checkpoints were most of the growth: 50 MB for 1,000 edits to a 50,000-character note.
- **A byte quota that counts history.** More exact, but it would refuse work because of activity the person can't see or remove.
- **Refuse typing when an account is full.** That turns a storage limit into lost or stuck typing in the editor.

## Consequences

- Any new path that erases or stores note text must update the count in the same transaction, before the write (`recordStorage` with `erasedStorage` or `storageChange`), or the count drifts.
- Restoring a note from Trash changes nothing, since its text never stopped counting.
- Deleting an account removes its count along with its notes.
- A device offline for more than 30 days loses the ability to merge. Its typing is kept as Kept text instead.
