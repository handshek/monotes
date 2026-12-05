import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { MAX_NOTE_CHARS, isNoteId } from "./lib/collabCore";
import { removeGrantsForNote } from "./lib/history";
import { reserveStorage } from "./lib/usage";

// Connected notes accept changes only through versioned collaboration
// updates. A whole-note write, for example from an older open tab, must
// never replace that history. The client recognises this message.
export const COLLABORATIVE_NOTE_ERROR = "note_is_collaborative";

/*
 * Whole-note writes from tabs that predate uploadNote get the same size, id
 * and storage checks, so calling them directly can't get around the quota.
 * They report refusals by throwing, as their callers expect.
 */
async function reserveLegacyWrite(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { noteId: string; content: string },
  existing: Doc<"notes"> | null,
) {
  if (!isNoteId(args.noteId)) throw new Error("Invalid note id");
  if (args.content.length > MAX_NOTE_CHARS) throw new Error("Note too long to sync");
  const change = { notes: existing ? 0 : 1, chars: args.content.length - (existing?.content.length ?? 0) };
  if (!(await reserveStorage(ctx, userId, change))) throw new Error("Cloud storage full");
}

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
    await reserveLegacyWrite(ctx, userId, args, existing);

    if (existing) {
      return await ctx.db.patch(existing._id, {
        content: args.content,
        updatedAt: args.updatedAt,
        revision: (existing.revision ?? 0) + 1,
        deletedAt: undefined, // Clear soft delete if exists
      });
    }

    // Create new note
    return await ctx.db.insert("notes", {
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
    if (!isNoteId(args.noteId)) return { status: "invalid" as const };
    // The same limit as a connected note, so any Synced note can be connected.
    if (args.content.length > MAX_NOTE_CHARS) return { status: "too_large" as const };

    const existing = await ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", args.noteId)
      )
      .first();

    if (!existing) {
      if (!(await reserveStorage(ctx, userId, { notes: 1, chars: args.content.length }))) {
        return { status: "storage_full" as const };
      }
      await ctx.db.insert("notes", {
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

    if (!(await reserveStorage(ctx, userId, { notes: 0, chars: args.content.length - existing.content.length }))) {
      return { status: "storage_full" as const };
    }
    await ctx.db.patch(existing._id, {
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
 * List all user's notes (excluding soft-deleted)
 */
export const listUserNotes = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    // Filter out soft-deleted notes and sort by updatedAt descending
    return notes
      .filter((notes) => !notes.deletedAt)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

/*
 * The ids of a user's notes, without their text
 */
export const listNoteIds = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    return notes.filter((note) => !note.deletedAt).map((note) => note.noteId);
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
    await reserveLegacyWrite(ctx, userId, args, note);

    return await ctx.db.patch(note._id, {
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
    return await ctx.db.patch(note._id, {
      deletedAt: note.deletedAt ?? Date.now(),
    });
  },
});
