import { getSignedInUserId } from "./lib/auth";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { batchBytes, findOwnedNote, removeGrantsForNote } from "./lib/history";
import { listingOf, patchNote } from "./lib/noteListing";
import { erasedStorage, recordStorage } from "./lib/usage";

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
export async function markDeleted(ctx: MutationCtx, note: Doc<"notes">, now = Date.now(), graceMs = DELETED_NOTE_GRACE_MS) {
  if (!note.deletedAt) await patchNote(ctx, note, { deletedAt: now, purgeAt: now + graceMs });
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

export class Budget {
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
export async function eraseAll<T>(budget: Budget, page: () => Promise<T[]>, erase: (row: T) => Promise<number>) {
  while (!budget.spent) {
    const rows = await page();
    if (!rows.length) return true;
    for (const row of rows) budget.spend(await erase(row));
  }
  return false;
}

/* Delete everything stored about a note except the note itself. True once nothing is left. */
export async function eraseHistory(ctx: MutationCtx, note: Id<"notes">, budget: Budget) {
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
      // Erasing the text gives back its storage; the tombstone doesn't count.
      await recordStorage(ctx, note.userId, erasedStorage(note));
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

/* How many deleted notes the Trash lists, most recently deleted first. */
export const TRASH_LIMIT = 100;

/* Whether a deleted note can still be restored: its content isn't erased and its erasure date hasn't passed. */
export function inGraceWindow(note: Doc<"notes">, now: number) {
  return !!note.deletedAt && !note.purgedAt && note.purgeAt !== undefined && note.purgeAt > now;
}

/*
 * The account's deleted notes that still have their content, most recently
 * deleted first, with the start of their text. A note whose erasure date has
 * passed but which the hourly job hasn't reached yet is listed too; the
 * client hides it, since a query can't watch the clock.
 */
export const listDeletedNotes = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getSignedInUserId(ctx);
    if (userId === null) return null;
    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user_and_purge_at", (q) => q.eq("userId", userId).gte("purgeAt", 0))
      .order("desc")
      .take(TRASH_LIMIT);
    return {
      account: userId as string,
      notes: notes.flatMap((note) =>
        note.deletedAt && note.purgeAt !== undefined && !note.purgedAt
          ? [
              {
                noteId: note.noteId,
                deletedAt: note.deletedAt,
                purgeAt: note.purgeAt,
                connected: !!note.collab,
                head: listingOf(note.content).head,
              },
            ]
          : [],
      ),
    };
  },
});

/*
 * Bring a deleted note back into the account during its grace window, with its
 * text and history. A connected note comes back connected, but agents lost
 * access when it was deleted and need it granted again.
 */
export const restoreNote = mutation({
  args: { noteId: v.string() },
  handler: async (ctx, { noteId }) => {
    const userId = await getSignedInUserId(ctx);
    if (userId === null) return { status: "signed_out" as const };
    const note = await findOwnedNote(ctx, userId, noteId);
    if (!note) return { status: "missing" as const };
    if (!note.deletedAt) return { status: "restored" as const, connected: !!note.collab };
    if (!inGraceWindow(note, Date.now())) return { status: "erased" as const };
    await patchNote(ctx, note, UNDELETED);
    return { status: "restored" as const, connected: !!note.collab };
  },
});

/* Erase a deleted note now instead of at the end of its grace window. A live note is refused. */
export const deleteForever = mutation({
  args: { noteId: v.string() },
  handler: async (ctx, { noteId }) => {
    const userId = await getSignedInUserId(ctx);
    if (userId === null) return { status: "signed_out" as const };
    const note = await findOwnedNote(ctx, userId, noteId);
    if (!note || !note.deletedAt) return { status: "missing" as const };
    if (!note.purgedAt) {
      await patchNote(ctx, note, { purgeAt: Math.min(note.purgeAt ?? Infinity, Date.now()) });
      await purgeSoon(ctx);
    }
    return { status: "erasing" as const };
  },
});
