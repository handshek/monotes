/*
 * Each account's cloud storage quota: how many Synced and connected notes it
 * holds and how many characters of note text they store. A deleted note
 * still counts while its text is still stored, in the Trash; once the purge
 * erases it, its tombstone no longer counts. Checkpoints and edit history
 * don't count; retention bounds them instead.
 *
 * Writes that a person or agent chooses to make (uploading a note,
 * connecting one, an agent edit) are refused when they would grow an
 * account past its quota. Typing into a connected note and restoring a
 * saved version are never refused, but still count, so the next upload,
 * connection or agent edit that grows the account is refused.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export const MAX_ACCOUNT_NOTES = 1_000;
export const MAX_ACCOUNT_CHARS = 10_000_000;

export interface StorageChange {
  notes: number;
  chars: number;
}

/* Whether a stored note counts against the quota: an erased note's tombstone holds no text and doesn't. */
const isStored = (note: Doc<"notes">) => !note.purgedAt;

/* How storage changes when a note's text becomes `content`, from `existing` (null for a new note). */
export function storageChange(existing: Doc<"notes"> | null, content: string): StorageChange {
  const stored = existing !== null && isStored(existing);
  return { notes: stored ? 0 : 1, chars: content.length - (stored ? existing.content.length : 0) };
}

/* The storage an erased note gave back. */
export function erasedStorage(note: Doc<"notes">): StorageChange {
  return isStored(note) ? { notes: -1, chars: -note.content.length } : { notes: 0, chars: 0 };
}

const findUsageRow = (ctx: MutationCtx, userId: Id<"users">) =>
  ctx.db
    .query("accountUsage")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();

async function usageRow(ctx: MutationCtx, userId: Id<"users">) {
  const row = await findUsageRow(ctx, userId);
  if (row) return row;
  // An account from before the quota is counted once, the first time.
  // Unbounded, so it relies on accounts from before launch being small.
  const usage = { userId, notes: 0, chars: 0 };
  for await (const note of ctx.db.query("notes").withIndex("by_user", (q) => q.eq("userId", userId))) {
    if (!isStored(note)) continue;
    usage.notes++;
    usage.chars += note.content.length;
  }
  const id = await ctx.db.insert("accountUsage", usage);
  return { _id: id, ...usage };
}

/* Whether a write that changes storage this much keeps the account within its quota. Shrinking always fits. */
export async function fitsStorage(ctx: MutationCtx, userId: Id<"users">, change: StorageChange): Promise<boolean> {
  if (change.notes <= 0 && change.chars <= 0) return true;
  const usage = await usageRow(ctx, userId);
  return (
    (change.notes <= 0 || usage.notes + change.notes <= MAX_ACCOUNT_NOTES) &&
    (change.chars <= 0 || usage.chars + change.chars <= MAX_ACCOUNT_CHARS)
  );
}

/*
 * Count a write about to be made in this transaction. Call it before the
 * write. An account not counted yet is left alone: its first count reads the
 * notes as they stand then, this write included.
 */
export async function recordStorage(ctx: MutationCtx, userId: Id<"users">, change: StorageChange): Promise<void> {
  if (change.notes === 0 && change.chars === 0) return;
  const usage = await findUsageRow(ctx, userId);
  if (!usage) return;
  await ctx.db.patch(usage._id, {
    notes: Math.max(0, usage.notes + change.notes),
    chars: Math.max(0, usage.chars + change.chars),
  });
}

/* Count a write about to happen in this transaction if it fits; false means nothing was counted. */
export async function reserveStorage(ctx: MutationCtx, userId: Id<"users">, change: StorageChange): Promise<boolean> {
  if (!(await fitsStorage(ctx, userId, change))) return false;
  await recordStorage(ctx, userId, change);
  return true;
}

/* Forget an account's count, when the account itself is erased. */
export async function deleteStorageCount(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const usage = await findUsageRow(ctx, userId);
  if (usage) await ctx.db.delete(usage._id);
}
