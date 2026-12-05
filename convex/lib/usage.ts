/*
 * Each account's cloud storage quota: how many Synced and connected notes it
 * holds and how many characters of note text they store. A note deleted
 * from the cloud still counts while its text is still stored. Checkpoints and edit history
 * don't count; retention bounds them instead.
 *
 * Writes that a person or agent chooses to make (uploading a note,
 * connecting one, an agent edit) are refused when they would grow an
 * account past its quota. Typing into a connected note and restoring a
 * saved version are never refused, but still count, so the next upload,
 * connection or agent edit that grows the account is refused.
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export const MAX_ACCOUNT_NOTES = 1_000;
export const MAX_ACCOUNT_CHARS = 10_000_000;

export interface StorageChange {
  notes: number;
  chars: number;
}

async function usageRow(ctx: MutationCtx, userId: Id<"users">) {
  const row = await ctx.db
    .query("accountUsage")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
  if (row) return row;
  // An account from before the quota is counted once, the first time.
  // Unbounded, so it relies on accounts from before launch being small.
  const usage = { userId, notes: 0, chars: 0 };
  for await (const note of ctx.db.query("notes").withIndex("by_user", (q) => q.eq("userId", userId))) {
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

/* Count a write made in this transaction. */
export async function recordStorage(ctx: MutationCtx, userId: Id<"users">, change: StorageChange): Promise<void> {
  if (change.notes === 0 && change.chars === 0) return;
  const usage = await usageRow(ctx, userId);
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
