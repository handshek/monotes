import { getAuthUserId } from "@convex-dev/auth/server";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { removeGrantsForNote } from "./lib/history";
import { insertNote, patchNote, writeListing } from "./lib/noteListing";

// Connected notes accept changes only through versioned collaboration
// updates. A whole-note write, for example from an older open tab, must
// never replace that history. The client recognises this message.
export const COLLABORATIVE_NOTE_ERROR = "note_is_collaborative";

/*
 * Sync a local note to the cloud
 * Creates a new note document in the cloud
 */
export const syncNote = mutation({
  args: {
    noteId: v.string(),
    content: v.string(),
    updatedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Not authenticated");
    }

    // Check if note already exists
    const existing = await ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", args.noteId)
      )
      .first();

    if (existing?.collab) {
      throw new Error(COLLABORATIVE_NOTE_ERROR);
    }

    if (existing) {
      return await patchNote(ctx, existing, {
        content: args.content,
        updatedAt: args.updatedAt,
        revision: (existing.revision ?? 0) + 1,
        deletedAt: undefined, // Clear soft delete if exists
      });
    }

    // Create new note
    return await insertNote(ctx, {
      userId,
      noteId: args.noteId,
      content: args.content,
      updatedAt: args.updatedAt,
      revision: 1,
    });
  },
});

/*
 * Upload an ordinary note, checking it was edited from the latest cloud text.
 * Tabs loaded before this mutation existed still use syncNote; a later
 * release removes it. A null baseRevision means this device has never seen
 * the cloud copy. Only an explicit Sync to cloud may reuse a deleted note;
 * a background upload must never bring one back.
 */
export const uploadNote = mutation({
  args: {
    noteId: v.string(),
    content: v.string(),
    updatedAt: v.number(),
    baseRevision: v.union(v.number(), v.null()),
    explicit: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return { status: "signed_out" as const };

    const existing = await ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", args.noteId)
      )
      .first();

    if (!existing) {
      await insertNote(ctx, {
        userId,
        noteId: args.noteId,
        content: args.content,
        updatedAt: args.updatedAt,
        revision: 1,
      });
      return { status: "ok" as const, revision: 1 };
    }

    if (existing.collab) return { status: "connected" as const };
    if (existing.deletedAt && !args.explicit) return { status: "deleted" as const };

    const revision = existing.revision ?? 0;
    if (!existing.deletedAt) {
      if (existing.content === args.content) return { status: "ok" as const, revision };
      if (args.baseRevision !== revision) {
        return {
          status: "conflict" as const,
          cloud: { content: existing.content, updatedAt: existing.updatedAt, revision },
        };
      }
    }

    await patchNote(ctx, existing, {
      content: args.content,
      updatedAt: args.updatedAt,
      revision: revision + 1,
      deletedAt: undefined,
    });
    return { status: "ok" as const, revision: revision + 1 };
  },
});

/*
 * Get a single note by noteId
 */
export const getNote = query({
  args: {
    noteId: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return null;
    }

    const note = await ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", args.noteId)
      )
      .first();

    if (!note || note.deletedAt) {
      return null;
    }

    return note;
  },
});

/*
 * The signed-in account's notes, newest first, so a device can list notes it
 * doesn't hold yet. Each carries only the start of its text, read from its
 * listing rather than the note; the whole text comes once, from openContent,
 * when the note is opened. Deleted notes are left out, and connected notes
 * are included. The account comes back with them so the device can check
 * they belong to the owner it is showing.
 */
export const listUserNotes = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return null;
    }

    const listings = await ctx.db
      .query("noteListings")
      .withIndex("by_user_updated", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();

    return {
      account: userId,
      notes: listings.map(({ noteId, head, words, updatedAt }) => ({ noteId, head, words, updatedAt })),
    };
  },
});

/*
 * Write a listing for every note stored before listings existed. Run once
 * per deployment with `bunx convex run notes:backfillListings`; running it
 * again changes nothing.
 */
export const backfillListings = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    // Small pages, since each note is read whole.
    const page = await ctx.db.query("notes").paginate({ cursor: cursor ?? null, numItems: 10 });
    for (const note of page.page) await writeListing(ctx, note);
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.notes.backfillListings, { cursor: page.continueCursor });
    }
  },
});

/*
 * Search user's notes by content (case-insensitive)
 */
export const searchNotes = query({
  args: {
    searchQuery: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const query = args.searchQuery.toLowerCase();

    return notes
      .filter((note) => !note.deletedAt)
      .filter((note) => note.content.toLowerCase().includes(query))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

/*
 * Update an existing note's content
 */

export const updateNote = mutation({
  args: {
    noteId: v.string(),
    content: v.string(),
    updatedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", args.noteId)
      )
      .first();

    if (!note) {
      throw new Error("Note not found");
    }

    if (note.collab) {
      throw new Error(COLLABORATIVE_NOTE_ERROR);
    }

    return await patchNote(ctx, note, {
      content: args.content,
      updatedAt: args.updatedAt,
      revision: (note.revision ?? 0) + 1,
    });
  },
});

/*
 * Soft delete a note (sets deletedAt timestamp)
 */
export const deleteNote = mutation({
  args: {
    noteId: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", args.noteId)
      )
      .first();

    if (!note) {
      throw new Error("Note not found");
    }

    await removeGrantsForNote(ctx, note._id);
    return await patchNote(ctx, note, {
      deletedAt: note.deletedAt ?? Date.now(),
    });
  },
});
