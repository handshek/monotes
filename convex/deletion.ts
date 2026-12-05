import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { batchBytes, removeGrantsForNote } from "./lib/history";
import { patchNote } from "./lib/noteListing";

const DAY_MS = 24 * 60 * 60 * 1000;

/* How long a deleted note's content stays in the cloud before it is erased. See docs/adr/0003. */
export const DELETED_NOTE_GRACE_MS = 30 * DAY_MS;

/* Spread into a write that may reuse a deleted note, so it becomes an ordinary live note again. */
export const UNDELETED = { deletedAt: undefined, purgeAt: undefined, purgedAt: undefined } as const;

/*
 * Delete a note now: it leaves every list, its agent grants end, and its
 * content and history are erased once the grace window passes. Deleting a
 * deleted note changes nothing, so its erasure date never moves.
 */
export async function markDeleted(ctx: MutationCtx, note: Doc<"notes">, now = Date.now()) {
  if (!note.deletedAt) await patchNote(ctx, note, { deletedAt: now, purgeAt: now + DELETED_NOTE_GRACE_MS });
  await removeGrantsForNote(ctx, note._id);
}

/* Erase every note whose grace window has passed, starting now rather than at the next hourly run. */
export async function purgeSoon(ctx: MutationCtx) {
  await ctx.scheduler.runAfter(0, internal.deletion.purgeDueNotes, {});
}

/*
 * How much one purge transaction may read and delete. Well inside Convex's
 * per-transaction limits, so a note with a long history is erased over
 * several transactions instead of failing in one.
 */
const PURGE_ROWS = 1_000;
const PURGE_BYTES = 4 * 1024 * 1024;
// A string's stored size is at most three bytes per UTF-16 unit.
const textBytes = (length: number) => length * 3;

class Budget {
  private rows = 0;
  private bytes = 0;
  get spent() {
    return this.rows >= PURGE_ROWS || this.bytes >= PURGE_BYTES;
  }
  spend(bytes: number) {
    this.rows++;
    this.bytes += bytes;
  }
}

/* Delete rows a page at a time until none are left (true) or the budget runs out (false). */
async function eraseAll<T>(budget: Budget, page: () => Promise<T[]>, erase: (row: T) => Promise<number>) {
  while (!budget.spent) {
    const rows = await page();
    if (!rows.length) return true;
    for (const row of rows) budget.spend(await erase(row));
  }
  return false;
}

/* Delete everything stored about a note except the note itself. True once nothing is left. */
async function eraseHistory(ctx: MutationCtx, note: Id<"notes">, budget: Budget) {
  return (
    // A batch of steps can be close to a megabyte, and a checkpoint up to a
    // note's full length, so those are read a few at a time.
    (await eraseAll(
      budget,
      () => ctx.db.query("noteSteps").withIndex("by_note_to", (q) => q.eq("note", note)).take(4),
      async (step) => {
        await ctx.db.delete(step._id);
        return batchBytes(step);
      },
    )) &&
    (await eraseAll(
      budget,
      () => ctx.db.query("noteCheckpoints").withIndex("by_note", (q) => q.eq("note", note)).take(4),
      async (checkpoint) => {
        await ctx.db.delete(checkpoint.body);
        await ctx.db.delete(checkpoint._id);
        return textBytes(checkpoint.textLength);
      },
    )) &&
    (await eraseAll(
      budget,
      () => ctx.db.query("noteActivity").withIndex("by_note", (q) => q.eq("note", note)).take(200),
      async (activity) => {
        await ctx.db.delete(activity._id);
        return 0;
      },
    )) &&
    (await eraseAll(
      budget,
      () => ctx.db.query("collabClients").withIndex("by_note_client", (q) => q.eq("note", note)).take(200),
      async (client) => {
        await ctx.db.delete(client._id);
        return 0;
      },
    )) &&
    (await eraseAll(
      budget,
      () => ctx.db.query("agentGrants").withIndex("by_note", (q) => q.eq("note", note)).take(200),
      async (grant) => {
        await ctx.db.delete(grant._id);
        return 0;
      },
    ))
  );
}

/*
 * Erase the content and history of every deleted note past its grace window.
 * Each note keeps a tombstone with no text: a connected note's collaboration
 * marker stops late agent or old-tab writes from bringing it back, and an
 * ordinary note's tells a device that still holds a copy that it was deleted
 * rather than new. Runs hourly and continues itself until nothing is due.
 */
export const purgeDueNotes = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const budget = new Budget();
    while (!budget.spent) {
      const note = await ctx.db
        .query("notes")
        .withIndex("by_purge_at", (q) => q.gte("purgeAt", 0).lte("purgeAt", now))
        .first();
      if (!note) return;
      budget.spend(textBytes(note.content.length));
      if (!(await eraseHistory(ctx, note._id, budget))) break;
      await patchNote(ctx, note, { content: "", purgeAt: undefined, purgedAt: now });
    }
    await purgeSoon(ctx);
  },
});

/*
 * Give notes deleted before erasure existed their erasure date, counted from
 * when they were deleted. Run once per deployment with
 * `bunx convex run deletion:backfillPurgeDates`; running it again changes nothing.
 */
export const backfillPurgeDates = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    // Small pages, since each note is read whole.
    const page = await ctx.db.query("notes").paginate({ cursor: cursor ?? null, numItems: 10 });
    for (const note of page.page) {
      if (note.deletedAt && note.purgeAt === undefined && note.purgedAt === undefined) {
        await ctx.db.patch(note._id, { purgeAt: note.deletedAt + DELETED_NOTE_GRACE_MS });
      }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.deletion.backfillPurgeDates, { cursor: page.continueCursor });
    } else {
      await purgeSoon(ctx);
    }
  },
});
